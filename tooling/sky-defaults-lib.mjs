// The banned-defaults check of Sky material (#645, ADR-0064): xomoni.com must not look like the defaults AI tools pick
// for a front end. It finds, in the website's CSS Modules and in its files that call `makeStyles`, the fonts, the glass,
// the pills and the radii Sky material bans. Today's uses sit in a committed baseline, a count per file and rule, which
// may only shrink: a new use fails, and so does a baseline that still counts a use that is gone.
// tooling/check-sky-defaults.mjs runs it as `npm run sky:check` (part of `npm run verify`); tooling/sky-defaults.test.mjs
// tests it. Pure but for reading and writing files under the root it is given.
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The folder the check covers, from the repository's root: the website's source. */
export const SCOPE_DIR = 'apps/web/src';

/** The committed baseline, from the repository's root: `{ "<path>": { "<rule>": count } }`. */
export const BASELINE_FILE = 'tooling/sky-defaults-baseline.json';

/** Each rule: what it finds, and what Sky material uses instead. */
export const RULES = Object.freeze({
  'banned-font': {
    what: 'a banned font (Inter, Geist, Roboto, Fraunces, Instrument Serif or Sans, Space Grotesk)',
    instead: 'Onest, var(--sky-font-ui); Gloock, var(--sky-font-display), only for display text of 32 px and up',
  },
  'backdrop-filter': {
    what: 'glass, a backdrop-filter',
    instead: 'Sky material is matte: a paper or mist fill, and var(--sky-lift) on a floating panel',
  },
  'pill-radius': {
    what: 'a pill radius (9999px, 999px or 50vh)',
    instead: '4 px on controls, var(--sky-radius-control); 28 or 44 px with the squircle on panels and surfaces',
  },
  'banned-radius': {
    what: 'a radius of 8, 12, 16 or 24 px',
    instead: "Sky material's three corners: 4, 28 and 44 px (var(--sky-radius-*))",
  },
});

/** A banned family's name, as a whole word, in any case. `Inter` never matches `interface` or `pointer`. */
const BANNED_FONT = /\b(?:inter|geist|roboto|fraunces|instrument[\s_-]+(?:serif|sans)|space[\s_-]+grotesk)\b/i;

/** A variable that holds a banned family, as `next/font` names them: `var(--font-geist-sans)`. */
const BANNED_FONT_VARIABLE = /--font-(?:inter|geist|roboto|fraunces|instrument|space-grotesk)\b/i;

/** A length in a radius: its number and unit. */
const LENGTH = /(?<![\w.-])(\d+(?:\.\d+)?)(px|vh)\b/g;

/** A call to Griffel that makes styles: what puts a TypeScript file in scope. */
const MAKES_STYLES = /\bmake(?:Reset)?Styles\s*\(/;

/**
 * Whether the file at `path` (repository-relative) with this `text` is in the check's scope: a CSS Module under
 * {@link SCOPE_DIR}, or a TypeScript file there, not a test, that calls `makeStyles` or `makeResetStyles`.
 */
export function inScope(path, text) {
  if (!path.startsWith(`${SCOPE_DIR}/`)) return false;
  if (path.endsWith('.module.css')) return true;
  if (!/\.tsx?$/.test(path) || /\.(?:test|spec)\.tsx?$/.test(path) || path.endsWith('.d.ts')) return false;
  return MAKES_STYLES.test(stripComments(text, 'ts'));
}

/**
 * `text` without its comments, each replaced by spaces of the same length and its line breaks kept, so a line number
 * stays right: `/* … *\/` in CSS (`kind` `css`), and that and `// …` in TypeScript (`ts`), where strings and template
 * literals are skipped so `'https://…'` keeps its slashes.
 */
export function stripComments(text, kind) {
  const blank = (part) => part.replace(/[^\n]/g, ' ');
  if (kind === 'css') return text.replace(/\/\*[\s\S]*?\*\//g, blank);
  let out = '';
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      const stop = end === -1 ? text.length : end + 2;
      out += blank(text.slice(i, stop));
      i = stop;
    } else if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      const stop = end === -1 ? text.length : end;
      out += blank(text.slice(i, stop));
      i = stop;
    } else if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c) j += text[j] === '\\' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/**
 * A CSS property's name from a key as TypeScript writes it: `borderTopLeftRadius` → `border-top-left-radius`,
 * `WebkitBackdropFilter` → `-webkit-backdrop-filter`; a quoted CSS name, `'backdrop-filter'`, stays as it is.
 */
export function cssProperty(key) {
  const name = key.replace(/^['"]|['"]$/g, '');
  if (name.includes('-')) return name.toLowerCase();
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/**
 * The rules one declaration breaks, `property: value`: a banned font in a `font`, `font-family` or custom property's
 * value, or a banned font's variable anywhere; a `backdrop-filter` other than `none`; a pill or a banned length in a
 * radius.
 */
export function declarationRules(property, value) {
  const rules = new Set();
  const prop = property.toLowerCase();
  const fontish = prop === 'font' || prop === 'font-family' || prop.startsWith('--');
  if ((fontish && BANNED_FONT.test(value)) || BANNED_FONT_VARIABLE.test(value)) rules.add('banned-font');
  if (/^(?:-webkit-)?backdrop-filter$/.test(prop) && !/^\s*['"`]?none['"`]?\s*,?\s*$/.test(value))
    rules.add('backdrop-filter');
  if (/(?:^|-)radius$/.test(prop) && prop.startsWith('border')) {
    for (const [, number, unit] of value.matchAll(LENGTH)) {
      const n = Number(number);
      if ((unit === 'px' && (n === 999 || n === 9999)) || (unit === 'vh' && n === 50)) rules.add('pill-radius');
      else if (unit === 'px' && [8, 12, 16, 24].includes(n)) rules.add('banned-radius');
    }
  }
  return rules;
}

/**
 * A style object's `key: value` on one line of TypeScript: the key bare or quoted, the value up to the next comma or
 * brace outside a string, so `{ borderRadius: '8px', backdropFilter: 'blur(4px)' }` is two declarations and a
 * nested object's key (`bar: {`) has an empty value.
 */
const TS_DECLARATION = /(?:^|[\s{,(])(['"]?[-A-Za-z]+['"]?)\s*:\s*((?:'[^']*'|"[^"]*"|`[^`]*`|[^,{}'"`])*)/g;

/** The 1-based line of the character at `index` in `text`. */
const lineAt = (text, index) => text.slice(0, index).split('\n').length;

/**
 * Every banned default in a file's text, as `{ rule, line }`, in order: one per rule a declaration breaks. `kind` is
 * `css` for a CSS Module, `ts` for a TypeScript file; comments are left out.
 */
export function findViolations(text, kind) {
  const code = stripComments(text, kind);
  const found = [];
  const add = (rules, line) => rules.forEach((rule) => found.push({ rule, line }));
  if (kind === 'css') {
    // A feature query (`@supports not (backdrop-filter: blur(1px))`) asks about a property; it doesn't use it.
    const rules = code.replace(/@supports[^{]*/g, (part) => part.replace(/[^\n]/g, ' '));
    for (const match of rules.matchAll(/(-{0,2}[a-z][\w-]*)\s*:\s*([^;{}]*)/gi))
      add(declarationRules(match[1], match[2]), lineAt(rules, match.index));
    return found;
  }
  const lines = code.split('\n');
  lines.forEach((line, i) => {
    const flagged = [];
    for (const match of line.matchAll(TS_DECLARATION)) {
      // A value on the next line, as Prettier breaks a long one: nothing after the colon to the line's end.
      const rest = line.slice(match.index + match[0].length).trim();
      const value = match[2].trim() === '' && rest === '' ? (lines[i + 1] ?? '') : match[2];
      for (const rule of declarationRules(cssProperty(match[1]), value)) flagged.push(rule);
    }
    for (const match of line.matchAll(/\bshorthands\.borderRadius\(([^)]*)\)/g))
      for (const rule of declarationRules('border-radius', match[1])) flagged.push(rule);
    // A banned font's variable outside a declaration, such as a constant's string, counts once for its line.
    if (BANNED_FONT_VARIABLE.test(line) && !flagged.includes('banned-font')) flagged.push('banned-font');
    add(flagged, i + 1);
  });
  return found;
}

/** The repository-relative paths of every file under `dir` (repository-relative), skipping build output. */
function walk(root, dir, out = []) {
  const full = join(root, dir);
  if (!existsSync(full)) return out;
  for (const name of readdirSync(full).sort()) {
    if (['node_modules', '.next', 'dist', 'coverage'].includes(name)) continue;
    const path = `${dir}/${name}`;
    if (statSync(join(root, path)).isDirectory()) walk(root, path, out);
    else out.push(path);
  }
  return out;
}

/**
 * Every banned default in scope under `root`: `{ "<path>": [{ rule, line }] }`, only files that have one, by path.
 */
export function scan(root) {
  const result = {};
  for (const path of walk(root, SCOPE_DIR)) {
    if (!/\.(?:css|tsx?)$/.test(path)) continue;
    const text = readFileSync(join(root, path), 'utf8');
    if (!inScope(path, text)) continue;
    const found = findViolations(text, path.endsWith('.css') ? 'css' : 'ts');
    if (found.length) result[path] = found;
  }
  return result;
}

/** The counts of a {@link scan}: `{ "<path>": { "<rule>": count } }`, paths and rules sorted, as the baseline is. */
export function countViolations(found) {
  const counts = {};
  for (const path of Object.keys(found).sort()) {
    const perRule = {};
    for (const { rule } of found[path]) perRule[rule] = (perRule[rule] ?? 0) + 1;
    counts[path] = Object.fromEntries(Object.entries(perRule).sort(([a], [b]) => a.localeCompare(b)));
  }
  return counts;
}

/**
 * How `counts` differ from `baseline`: `grown`, each file and rule with more uses than the baseline allows (a new
 * violation), and `shrunk`, each the baseline counts more of than there are (a use was removed, or the file is gone),
 * as `{ path, rule, count, allowed }`.
 */
export function compareWithBaseline(counts, baseline) {
  const grown = [];
  const shrunk = [];
  for (const [path, rules] of Object.entries(counts))
    for (const [rule, count] of Object.entries(rules)) {
      const allowed = baseline[path]?.[rule] ?? 0;
      if (count > allowed) grown.push({ path, rule, count, allowed });
    }
  for (const [path, rules] of Object.entries(baseline))
    for (const [rule, allowed] of Object.entries(rules)) {
      const count = counts[path]?.[rule] ?? 0;
      if (count < allowed) shrunk.push({ path, rule, count, allowed });
    }
  return { grown, shrunk };
}

/** The baseline under `root`, or an empty one when there is none. */
export function readBaseline(root) {
  const file = join(root, BASELINE_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
}

/**
 * Runs the check under `root`. Returns `{ ok, problems, counts }`, `problems` as lines to print. With `update`, a
 * baseline that only shrinks is written from the counts; one that would grow is refused and nothing is written.
 */
export function checkSkyDefaults(root, { update = false } = {}) {
  const found = scan(root);
  const counts = countViolations(found);
  const { grown, shrunk } = compareWithBaseline(counts, readBaseline(root));
  const problems = [];
  for (const { path, rule, count, allowed } of grown) {
    const lines = found[path].filter((v) => v.rule === rule).map((v) => v.line);
    problems.push(
      `${path}:${lines.join(',')}: ${RULES[rule].what}, ${count} where the baseline allows ${allowed}. ` +
        `Use ${RULES[rule].instead}.`,
    );
  }
  if (update) {
    if (grown.length) return { ok: false, problems, counts, refused: true };
    writeFileSync(join(root, BASELINE_FILE), `${JSON.stringify(counts, null, 2)}\n`);
    return { ok: true, problems: [], counts, updated: shrunk.length };
  }
  for (const { path, rule, count, allowed } of shrunk)
    problems.push(
      `${path}: the baseline allows ${allowed} of ${rule}, and ${count} ${count === 1 ? 'is' : 'are'} left. ` +
        'The baseline only shrinks: run `node tooling/check-sky-defaults.mjs --update`.',
    );
  return { ok: problems.length === 0, problems, counts };
}
