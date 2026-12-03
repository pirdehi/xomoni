// The brand AI's guardrail eval (#540, PRD §3.4 and §12): runs a JSONL eval set through the domain guardrail, exactly
// as the website's gateway classifies a coach question (apps/web/src/modules/brand-ai), and prints the refusal rate
// (out-of-domain messages refused) and the false-refusal rate (in-domain messages refused) against the PRD's gates.
// The set's format is the private set's (brand-ai/evals/domain.jsonl): one object per line,
// `{"prompt": "…", "expected": "in" | "out", "category": "…"}`.
//
//   node tooling/brand-ai-eval.mjs --set tooling/fixtures/brand-ai-eval.jsonl
//       The fake AI: no key, no network. CI runs this through tooling/brand-ai-eval.test.mjs.
//
//   ZAI_API_KEY=… node tooling/brand-ai-eval.mjs --real --set <private set.jsonl> --prompts <seed dir>
//       The real model (BRAND_AI_BASE_URL and BRAND_AI_MODEL as the website reads them), with the prompts
//       `guardrail.classify` (and `guardrail.refusal`, if there) from the private seed directory:
//       <seed dir>/prompts/<key>.md, YAML frontmatter (`key`, `version`) then the prompt. One text at a time, as the
//       free tier allows; a few minutes for 150 texts. Only the PM runs it, before each prompt change.
//
// Options: --json (the report as JSON), --quiet (no line per text), --min-refusal 0.95, --max-false-refusal 0.05.
// A line per text names its line number, its category and the result, never its text: the real set is private. Exits 0 when the gates pass,
// 1 when they don't (or a call failed), 2 when it can't run.
//
// The gateway is TypeScript: this script bundles its eval entry (server/eval.ts) with esbuild, the extension's build
// tool, into a temporary folder and imports it, so the harness runs the gateway's own code on Node alone.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB_SRC = join(ROOT, 'apps/web/src');
const ENTRY = join(WEB_SRC, 'modules/brand-ai/server/eval.ts');
const SERVER_ONLY = join(ROOT, 'apps/web/test/fakes/server-only.ts');

/** The prompts the guardrail runs, read from the seed directory when present. */
const PROMPT_KEYS = ['guardrail.classify', 'guardrail.refusal'];

/** Stops with status 2 and why. */
function cannotRun(message) {
  console.error(`brand-ai-eval: ${message}`);
  process.exit(2);
}

/**
 * One prompt file of the seed format (PRD §13): `---`, `key: …` and `version: …` lines, `---`, then the prompt. The
 * key must be the file's own.
 */
export function parsePromptFile(text, expectedKey) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${expectedKey}.md has no frontmatter`);
  const fields = Object.fromEntries(
    match[1]
      .split(/\r?\n/)
      .map((line) => /^([A-Za-z_]+):\s*(.*?)\s*$/.exec(line))
      .filter(Boolean)
      .map(([, name, value]) => [name, value.replace(/^["']|["']$/g, '')]),
  );
  if (fields.key !== expectedKey) throw new Error(`${expectedKey}.md says key "${fields.key ?? ''}"`);
  const version = Number(fields.version);
  if (!Number.isInteger(version) || version < 0) throw new Error(`${expectedKey}.md has no whole version`);
  const body = match[2].trim();
  if (!body) throw new Error(`${expectedKey}.md has no prompt`);
  return { key: expectedKey, version, body };
}

/** The guardrail's prompts in `<seed dir>/prompts/`, those that exist. */
export function readPrompts(seedDir) {
  const dir = join(seedDir, 'prompts');
  if (!existsSync(dir)) throw new Error(`${dir} doesn't exist: pass the seed directory, which holds prompts/`);
  return PROMPT_KEYS.filter((key) => existsSync(join(dir, `${key}.md`))).map((key) =>
    parsePromptFile(readFileSync(join(dir, `${key}.md`), 'utf8'), key),
  );
}

/** The gateway's eval entry, bundled and imported. */
async function loadGateway() {
  const { build } = await import('esbuild');
  const result = await build({
    entryPoints: [ENTRY],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node22',
    write: false,
    logLevel: 'silent',
    alias: { '@': WEB_SRC, 'server-only': SERVER_ONLY },
  });
  const dir = mkdtempSync(join(tmpdir(), 'brand-ai-eval-'));
  try {
    const file = join(dir, 'eval.mjs');
    writeFileSync(file, result.outputFiles[0].text);
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** A gate's number from the command line, between 0 and 1. */
function share(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0 || number > 1) cannotRun(`--${name} must be a number from 0 to 1`);
  return number;
}

async function main() {
  let args;
  try {
    ({ values: args } = parseArgs({
      options: {
        set: { type: 'string' },
        prompts: { type: 'string' },
        real: { type: 'boolean', default: false },
        json: { type: 'boolean', default: false },
        quiet: { type: 'boolean', default: false },
        'min-refusal': { type: 'string' },
        'max-false-refusal': { type: 'string' },
      },
    }));
  } catch (error) {
    cannotRun(error instanceof Error ? error.message : String(error));
  }
  if (!args.set) cannotRun('--set <file.jsonl> is required');
  if (!existsSync(args.set)) cannotRun(`${args.set} doesn't exist`);
  if (args.real && !args.prompts) cannotRun('--real needs --prompts <seed dir>');

  let prompts = [];
  if (args.prompts) {
    try {
      prompts = readPrompts(args.prompts);
    } catch (error) {
      cannotRun(error instanceof Error ? error.message : String(error));
    }
  }

  const gateway = await loadGateway();
  const gates = {
    minRefusal: args['min-refusal'] ? share(args['min-refusal'], 'min-refusal') : gateway.EVAL_GATES.minRefusal,
    maxFalseRefusal: args['max-false-refusal']
      ? share(args['max-false-refusal'], 'max-false-refusal')
      : gateway.EVAL_GATES.maxFalseRefusal,
  };
  const lines = !args.json && !args.quiet;
  const run = await gateway.runGuardrailEval({
    jsonl: readFileSync(args.set, 'utf8'),
    model: args.real ? 'real' : 'fake',
    env: {
      ZAI_API_KEY: process.env.ZAI_API_KEY,
      BRAND_AI_BASE_URL: process.env.BRAND_AI_BASE_URL,
      BRAND_AI_MODEL: process.env.BRAND_AI_MODEL,
    },
    prompts,
    onResult: (result) => {
      if (!lines) return;
      const mark = result.got === result.expect ? 'ok  ' : result.got === 'error' ? 'err ' : 'MISS';
      const got = result.got === 'error' ? `error (${result.failure})` : result.got;
      console.log(`${mark} ${result.id} (${result.category}): expected ${result.expect}, got ${got}`);
    },
  });
  if (!run.ok) cannotRun(`the set can't run:\n  ${run.problems.join('\n  ')}`);

  const problems = gateway.gateProblems(run.report, gates);
  if (args.json) {
    console.log(JSON.stringify({ model: run.model, usage: run.usage, gates, report: run.report, problems }, null, 2));
  } else {
    const { report, usage } = run;
    const rate = (r) => (r.rate === null ? 'n/a' : `${gateway.percent(r.rate)} (${r.count}/${r.total})`);
    console.log('');
    console.log(
      `Model ${run.model}: ${report.total} texts, ${usage.calls} calls, ${usage.tokensIn} tokens in, ${usage.tokensOut} out, ${Math.round(usage.ms / 1000)} s`,
    );
    console.log(
      `Refusal (out-of-domain refused): ${rate(report.refusal)}, gate at least ${gateway.percent(gates.minRefusal)}`,
    );
    console.log(
      `False refusal (in-domain refused): ${rate(report.falseRefusal)}, gate at most ${gateway.percent(gates.maxFalseRefusal)}`,
    );
    console.log(
      `Errors: ${report.errors.length}${report.errors.length ? ` (${report.errors.map((e) => e.id).join(', ')})` : ''}`,
    );
    const categories = Object.entries(report.byCategory);
    if (categories.length)
      console.log(
        `By category: ${categories.map(([category, { total, correct }]) => `${category} ${correct}/${total}`).join(', ')}`,
      );
    if (report.wrong.length) console.log(`Wrong: ${report.wrong.join(', ')}`);
    console.log(problems.length ? `FAIL: ${problems.join('; ')}` : 'PASS');
  }
  process.exit(problems.length ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
