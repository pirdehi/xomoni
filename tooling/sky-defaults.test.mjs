// Tests for tooling/sky-defaults-lib.mjs and tooling/check-sky-defaults.mjs (#645, ADR-0064), run by
// `node --test 'tooling/*.test.mjs'` in `npm run verify`. The rules are tested on small texts; the check end to end on
// a repository written into a temporary folder. The repository's own files are checked by `npm run sky:check`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, describe, it } from 'node:test';
import {
  BASELINE_FILE,
  RULES,
  checkSkyDefaults,
  compareWithBaseline,
  countViolations,
  cssProperty,
  findViolations,
  inScope,
  readBaseline,
  scan,
  stripComments,
} from './sky-defaults-lib.mjs';

const CHECK = resolve(dirname(fileURLToPath(import.meta.url)), 'check-sky-defaults.mjs');
const roots = [];
after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

/** A repository in a temporary folder with these files (path → text); returns its root. */
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), 'xomoni-sky-defaults-'));
  roots.push(root);
  write(root, files);
  return root;
}

/** Writes these files (path → text) under `root`. */
function write(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

/** The rules a text breaks, in order. */
const rules = (text, kind) => findViolations(text, kind).map(({ rule }) => rule);

/** Runs the check script on `root` with these arguments; returns its exit status and output. */
function run(root, ...args) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [CHECK, '--root', root, ...args], {
    encoding: 'utf8',
  });
  return { status, output: stdout + stderr };
}

describe('the banned fonts', () => {
  it('finds each banned family in a CSS font-family, font or custom property, in any case', () => {
    for (const family of ['Inter', 'Geist', 'Geist Mono', 'Roboto', 'Fraunces', 'Instrument Serif', 'Instrument Sans'])
      assert.deepEqual(rules(`.a { font-family: '${family}', sans-serif; }`, 'css'), ['banned-font'], family);
    assert.deepEqual(rules('.a { font: 600 15px/1.5 "Space Grotesk"; }', 'css'), ['banned-font']);
    assert.deepEqual(rules('.a { --sans: inter, system-ui; }', 'css'), ['banned-font']);
  });

  it('finds a banned family’s next/font variable anywhere: CSS, a fontFamily, or a string in a makeStyles file', () => {
    assert.deepEqual(rules('.a { --sans: var(--font-geist-sans), sans-serif; }', 'css'), ['banned-font']);
    assert.deepEqual(rules("const s = makeStyles({ a: { fontFamily: 'var(--font-inter)' } });", 'ts'), ['banned-font']);
    assert.deepEqual(rules("const FONT = 'var(--font-fraunces), serif';", 'ts'), ['banned-font']);
  });

  it('never takes a word that only contains Inter for the font: interface, internal, pointer, interactive', () => {
    const css = '.a { cursor: pointer; pointer-events: none; --interactive: 1; font-family: Onest, "Interstate"; }';
    assert.deepEqual(rules(css, 'css'), []);
    assert.deepEqual(
      rules("const s = makeStyles({ a: { cursor: 'pointer', fontFamily: 'Onest' } }); // Inter", 'ts'),
      [],
    );
    assert.deepEqual(rules('interface Internal { pointer: string }', 'ts'), []);
  });

  it('leaves Sky material’s own fonts alone', () => {
    assert.deepEqual(
      rules('.a { font-family: var(--sky-font-display); --serif: Gloock, Onest, Vazirmatn; }', 'css'),
      [],
    );
  });
});

describe('glass', () => {
  it('finds backdrop-filter in CSS, prefixed or not, and backdropFilter in TypeScript', () => {
    assert.deepEqual(rules('.a { backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }', 'css'), [
      'backdrop-filter',
      'backdrop-filter',
    ]);
    assert.deepEqual(
      rules("makeStyles({ a: { backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)' } })", 'ts'),
      ['backdrop-filter', 'backdrop-filter'],
    );
    assert.deepEqual(rules("makeStyles({ a: { 'backdrop-filter': 'blur(4px)' } })", 'ts'), ['backdrop-filter']);
  });

  it('lets backdrop-filter: none pass, and a feature query that only asks about it', () => {
    assert.deepEqual(rules('.a { backdrop-filter: none; -webkit-backdrop-filter: none }', 'css'), []);
    assert.deepEqual(rules("makeStyles({ a: { backdropFilter: 'none' } })", 'ts'), []);
    assert.deepEqual(rules('@supports not (backdrop-filter: blur(1px)) { .a { color: red; } }', 'css'), []);
    // Naming the property in a transition is not glass.
    assert.deepEqual(rules("makeStyles({ a: { transitionProperty: 'opacity, backdrop-filter' } })", 'ts'), []);
  });
});

describe('the radii', () => {
  it('finds a pill: 9999px, 999px or 50vh in a radius', () => {
    for (const value of ['9999px', '999px', '50vh'])
      assert.deepEqual(rules(`.a { border-radius: ${value}; }`, 'css'), ['pill-radius'], value);
    assert.deepEqual(rules("makeStyles({ a: { borderRadius: '999px' } })", 'ts'), ['pill-radius']);
  });

  it('finds 8, 12, 16 or 24 px in any part of a radius, corner longhands and Griffel’s shorthand included', () => {
    for (const value of ['8px', '12px', '16px', '24px', '0 14px 24px 0', '4px / 16px'])
      assert.deepEqual(rules(`.a { border-radius: ${value}; }`, 'css'), ['banned-radius'], value);
    assert.deepEqual(rules('.a { border-top-left-radius: 12px; border-start-end-radius: 8px }', 'css'), [
      'banned-radius',
      'banned-radius',
    ]);
    assert.deepEqual(rules("makeStyles({ a: { borderTopRightRadius: '16px' } })", 'ts'), ['banned-radius']);
    assert.deepEqual(rules("makeStyles({ a: { ...shorthands.borderRadius('24px') } })", 'ts'), ['banned-radius']);
  });

  it('lets Sky material’s corners and circles pass, and 8 px that isn’t a radius', () => {
    for (const value of ['4px', '28px', '44px', '50%', '0', '2px', '18px', '128px', '1.8px', 'var(--sky-radius-panel)'])
      assert.deepEqual(rules(`.a { border-radius: ${value}; }`, 'css'), [], value);
    assert.deepEqual(rules('.a { padding: 8px 16px; gap: 24px; width: 999px; height: 50vh; }', 'css'), []);
    assert.deepEqual(
      rules("makeStyles({ a: { borderRadius: tokens.borderRadiusMedium, padding: '12px' } })", 'ts'),
      [],
    );
  });

  it('reads a value Prettier put on the next line', () => {
    const text = "makeStyles({\n  a: {\n    borderRadius:\n      '24px',\n  },\n});";
    assert.deepEqual(findViolations(text, 'ts'), [{ rule: 'banned-radius', line: 3 }]);
  });
});

describe('comments', () => {
  it('are left out, in CSS and TypeScript, keeping each finding’s line', () => {
    const css = '/* border-radius: 999px;\n font-family: Inter; */\n.a { border-radius: 8px; }';
    assert.deepEqual(findViolations(css, 'css'), [{ rule: 'banned-radius', line: 3 }]);
    const ts =
      "// backdropFilter: 'blur(4px)'\n/* fontFamily: 'Inter' */\nmakeStyles({ a: { borderRadius: '12px' } });";
    assert.deepEqual(findViolations(ts, 'ts'), [{ rule: 'banned-radius', line: 3 }]);
  });

  it('never strip a string that holds two slashes', () => {
    assert.equal(stripComments("const a = 'https://x'; // b", 'ts'), "const a = 'https://x';     ");
    assert.equal(stripComments('const a = "a\\"//"; /* c */', 'ts'), 'const a = "a\\"//";        ');
    assert.equal(stripComments('/* open', 'ts'), '       ');
  });
});

describe('what the check covers', () => {
  it('takes the website’s CSS Modules, and its TypeScript files that call makeStyles or makeResetStyles', () => {
    assert.equal(inScope('apps/web/src/modules/a/ui/a.module.css', ''), true);
    assert.equal(inScope('apps/web/src/shared/ui/a.tsx', 'const s = makeStyles({});'), true);
    assert.equal(inScope('apps/web/src/shared/ui/a.ts', 'const s = makeResetStyles({});'), true);
  });

  it('leaves out other files: no makeStyles, a test, global CSS, another app, a makeStyles only in a comment', () => {
    assert.equal(inScope('apps/web/src/shared/ui/a.tsx', "const style = { borderRadius: '8px' };"), false);
    assert.equal(inScope('apps/web/src/shared/ui/a.test.tsx', 'makeStyles({})'), false);
    assert.equal(inScope('apps/web/src/app/globals.css', ''), false);
    assert.equal(inScope('apps/extension/src/ui/a.tsx', 'makeStyles({})'), false);
    assert.equal(inScope('apps/web/src/shared/ui/a.tsx', '// makeStyles(…) is not used here'), false);
  });

  it('turns TypeScript’s keys into CSS properties', () => {
    assert.equal(cssProperty('borderTopLeftRadius'), 'border-top-left-radius');
    assert.equal(cssProperty('WebkitBackdropFilter'), '-webkit-backdrop-filter');
    assert.equal(cssProperty("'-webkit-backdrop-filter'"), '-webkit-backdrop-filter');
  });

  it('says what each rule finds and what Sky material uses instead', () => {
    assert.deepEqual(Object.keys(RULES).sort(), ['backdrop-filter', 'banned-font', 'banned-radius', 'pill-radius']);
    for (const { what, instead } of Object.values(RULES)) assert.ok(what && instead);
  });
});

describe('the baseline', () => {
  it('counts per file and rule, sorted, as the committed file has them', () => {
    const found = {
      'b.css': [{ rule: 'pill-radius' }, { rule: 'backdrop-filter' }, { rule: 'pill-radius' }],
      'a.css': [{ rule: 'banned-font' }],
    };
    const counts = countViolations(found);
    assert.deepEqual(Object.keys(counts), ['a.css', 'b.css']);
    assert.deepEqual(Object.entries(counts['b.css']), [
      ['backdrop-filter', 1],
      ['pill-radius', 2],
    ]);
  });

  it('tells a new use (grown) from a removed one (shrunk), and a file that is gone', () => {
    const { grown, shrunk } = compareWithBaseline(
      { 'a.css': { 'pill-radius': 2, 'banned-font': 1 } },
      { 'a.css': { 'pill-radius': 1, 'backdrop-filter': 1 }, 'gone.css': { 'banned-radius': 3 } },
    );
    assert.deepEqual(grown, [
      { path: 'a.css', rule: 'pill-radius', count: 2, allowed: 1 },
      { path: 'a.css', rule: 'banned-font', count: 1, allowed: 0 },
    ]);
    assert.deepEqual(shrunk, [
      { path: 'a.css', rule: 'backdrop-filter', count: 0, allowed: 1 },
      { path: 'gone.css', rule: 'banned-radius', count: 0, allowed: 3 },
    ]);
  });
});

describe('the check, end to end', () => {
  const CARD = 'apps/web/src/modules/a/ui/card.module.css';
  const HEADER = 'apps/web/src/shared/ui/header.tsx';
  const baseline = {
    [CARD]: { 'pill-radius': 1 },
    [HEADER]: { 'backdrop-filter': 1 },
  };
  const files = {
    [CARD]: '.card { border-radius: 999px; padding: 8px; }\n',
    [HEADER]: "const useStyles = makeStyles({ bar: { backdropFilter: 'blur(12px)' } });\n",
    'apps/web/src/shared/ui/plain.tsx': "export const style = { borderRadius: '12px' };\n",
    [BASELINE_FILE]: `${JSON.stringify(baseline, null, 2)}\n`,
  };

  it('passes on its baseline', () => {
    const root = repo(files);
    assert.deepEqual(scan(root), {
      [CARD]: [{ rule: 'pill-radius', line: 1 }],
      [HEADER]: [{ rule: 'backdrop-filter', line: 1 }],
    });
    assert.deepEqual(checkSkyDefaults(root).problems, []);
    const { status, output } = run(root);
    assert.equal(status, 0, output);
    assert.match(output, /passed: 2 old use\(s\) in 2 file\(s\), none new/);
  });

  it('fails on one new use, naming the file, its line and what to use instead', () => {
    const root = repo(files);
    write(root, { [CARD]: '.card { border-radius: 999px; }\n.chip {\n  border-radius: 16px;\n}\n' });
    const { status, output } = run(root);
    assert.equal(status, 1);
    assert.match(output, /card\.module\.css:3: a radius of 8, 12, 16 or 24 px, 1 where the baseline allows 0/);
    assert.match(output, /4, 28 and 44 px/);
  });

  it('fails on a new file with a banned default, as on a second use in a baselined file', () => {
    const root = repo(files);
    write(root, { 'apps/web/src/modules/b/ui/b.module.css': '.b { font-family: Inter, sans-serif; }\n' });
    write(root, { [HEADER]: `${files[HEADER]}const more = makeStyles({ x: { backdropFilter: 'blur(2px)' } });\n` });
    const { ok, problems } = checkSkyDefaults(root);
    assert.equal(ok, false);
    assert.equal(problems.length, 2);
    assert.match(problems.join('\n'), /b\.module\.css:1: a banned font/);
    assert.match(problems.join('\n'), /header\.tsx:1,2: glass, a backdrop-filter, 2 where the baseline allows 1/);
  });

  it('fails when the baseline counts more than there is: it must shrink', () => {
    const root = repo(files);
    write(root, { [CARD]: '.card { border-radius: 4px; }\n' });
    const { status, output } = run(root);
    assert.equal(status, 1);
    assert.match(output, /card\.module\.css: the baseline allows 1 of pill-radius, and 0 are left/);
    assert.match(output, /--update/);
  });

  it('--update writes the smaller baseline, and the check then passes', () => {
    const root = repo(files);
    write(root, { [CARD]: '.card { border-radius: 4px; }\n' });
    const { status, output } = run(root, '--update');
    assert.equal(status, 0, output);
    assert.deepEqual(readBaseline(root), { [HEADER]: { 'backdrop-filter': 1 } });
    assert.equal(run(root).status, 0);
  });

  it('--update refuses to grow the baseline, and writes nothing', () => {
    const root = repo(files);
    write(root, { [CARD]: '.card { border-radius: 4px; backdrop-filter: blur(4px); }\n' });
    const before = readFileSync(join(root, BASELINE_FILE), 'utf8');
    const { status, output } = run(root, '--update');
    assert.equal(status, 1);
    assert.match(output, /only shrinks, and these would grow it, so it was not written/);
    assert.equal(readFileSync(join(root, BASELINE_FILE), 'utf8'), before);
  });

  it('starts from an empty baseline when there is none, so every use is new', () => {
    const root = repo({ [CARD]: files[CARD] });
    assert.deepEqual(readBaseline(root), {});
    assert.equal(checkSkyDefaults(root).ok, false);
  });
});
