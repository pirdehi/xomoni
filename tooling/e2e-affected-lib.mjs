// Which browser-test spec files a pull request's change can affect (#664, ADR-0055): the graph the `changes` job of
// .github/workflows/ci.yml reads, so that a pull request runs only those files and main, after the merge, runs them
// all. Functions over a map of each file's path to its text, with no I/O but `readWebTree`'s, so
// tooling/e2e-affected.test.mjs can test them on small trees (tooling/fixtures/e2e-affected/).
//
// A changed file reaches what imports it, directly or not (`import`, `export … from`, `import()`, `require()`, CSS's
// `@import`, with the `@/` and `@test/` aliases and relative paths; packages from node_modules are not followed). It
// reaches a route when it reaches the route's `page`, `route` or a `layout` (and the other files of the App Router
// that wrap pages) above it; a route reaches the spec files that name its path (`page.goto('/brand')`,
// `request.post('/api/rate')`, `toHaveURL(/\/welcome$/)`, a path in the helpers or modules they use, statement by
// statement, so that calling `signIn` doesn't count the home page `signOut` lands on), and a handler
// (`route.ts`) reaches the spec files that visit a page calling it (a form, a `fetch`), one step. Not the pages a page
// links to: a spec file names the pages it goes on to (`toHaveURL`), and one that only clicks its way to a page is
// caught by main's full run after the merge. A spec file reaches itself, and a helper reaches the spec files that
// import it. What the graph can't place runs the whole suite: see `GLOBAL` and `affected`.
import { readFileSync, readdirSync } from 'node:fs';
import { join, posix } from 'node:path';
import { SUITE_DIRS } from './e2e-shards-lib.mjs';

/** The aliases of apps/web/tsconfig.json's `paths`, as repository paths; a test checks they match it. */
export const ALIASES = { '@/': 'apps/web/src/', '@test/': 'apps/web/test/' };

/** The App Router's folder. */
export const APP = 'apps/web/src/app/';

/**
 * Each suite's spec files, as repository paths: under its folder, `.spec.ts`, and outside the folders of another
 * suite or config; the same as tooling/e2e-shards-lib.mjs's `SUITE_DIRS`, which lists them for the parts.
 */
export const SPEC_DIRS = Object.fromEntries(
  Object.entries(SUITE_DIRS).map(([suite, { dir, skip }]) => [
    suite,
    { dir: `apps/web/${dir}/`, skip: skip.map((folder) => `apps/web/${dir}/${folder}/`) },
  ]),
);

/** The extensions an import without one may stand for, tried in this order, then the same after `/index`. */
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs', '.cjs', '.json', '.css'];

/**
 * Files that every page of the website goes through, or that set up a suite: a change that reaches one runs the whole
 * suite (or suites) named. Matched on the file's path; `affected` also counts the root layout's folder (`scope` at
 * the root, see `appEntry`) and a file that reads `process.env`.
 */
export const GLOBAL = [
  { test: (path) => path === 'apps/web/src/proxy.ts', suites: ['website'], why: 'runs before every request' },
  { test: (path) => path === 'apps/web/src/middleware.ts', suites: ['website'], why: 'runs before every request' },
  {
    test: (path) => /^apps\/web\/src\/instrumentation[^/]*$/.test(path),
    suites: ['website'],
    why: 'runs on every page',
  },
  {
    test: (path) => path.startsWith('apps/web/src/shared/') && !isUnitTest(path),
    suites: ['website'],
    why: 'is shared by the whole site (providers, theme, configuration, Supabase)',
  },
  { test: (path) => /^apps\/web\/next\.config\./.test(path), suites: ['website'], why: "is Next.js's configuration" },
  {
    test: (path) => path === 'apps/web/playwright.config.ts',
    suites: ['website'],
    why: "is the website suite's configuration",
  },
  {
    test: (path) => path === 'apps/web/playwright.extension.config.ts',
    suites: ['extension'],
    why: "is the extension suite's configuration",
  },
  {
    test: (path) => /^apps\/web\/playwright\.[^/]*config\.ts$/.test(path),
    suites: ['website'],
    why: 'is a Playwright configuration',
  },
];

/** Whether `path` is a unit test (Vitest's or Node's), which no browser test runs. */
export function isUnitTest(path) {
  return /\.test\.[cm]?[jt]sx?$/.test(path);
}

/** The placeholder a template literal's `${…}` becomes in its text: any one path segment, or more at its end. */
const WILD = '\u0000';

/**
 * The code of `source`, its comments blanked out and its literals emptied but a module's name (after `from`, `import`
 * or `require(`), so that no text in a string reads as an import; and its literals, each with the 40 characters of
 * code before it: strings, template literals (each `${…}` as `WILD`) and regular expressions, in order. A small lexer,
 * enough for imports and paths: it reads `/` as a regular expression after an operator, a bracket or a keyword, and as
 * division after a name, a number or a closing bracket.
 */
export function scanSource(source) {
  const literals = [];
  let code = '';
  let i = 0;
  let previous = '';
  const namesModule = () => /(?:\bfrom|\bimport|\brequire(?:\.resolve)?)\s*\(?\s*$/.test(code);
  const keywordBefore = () => /\b(?:return|typeof|case|in|of|delete|void|throw|new|else|yield|await)$/.test(code);

  const readQuoted = (quote) => {
    let text = '';
    let j = i + 1;
    while (j < source.length && source[j] !== quote && source[j] !== '\n') {
      if (source[j] === '\\') {
        text += source[j + 1] ?? '';
        j += 2;
      } else text += source[j++];
    }
    return { text, end: j + 1 };
  };

  /** Reads code until the `}` that closes a template's `${`, or the end; returns where it stopped. */
  const lex = (stopAtBrace) => {
    let depth = 0;
    while (i < source.length) {
      const c = source[i];
      const next = source[i + 1];
      if (c === '/' && next === '/') {
        while (i < source.length && source[i] !== '\n') i++;
        continue;
      }
      if (c === '/' && next === '*') {
        const end = source.indexOf('*/', i + 2);
        i = end === -1 ? source.length : end + 2;
        code += ' ';
        continue;
      }
      if (c === "'" || c === '"') {
        const { text, end } = readQuoted(c);
        literals.push({ kind: 'string', text, before: code.slice(-40) });
        // Only a module's name stays in the code: any other text could read as an import.
        code += namesModule() ? source.slice(i, end) : `${c}${c}`;
        i = end;
        previous = c;
        continue;
      }
      if (c === '`') {
        const start = i;
        const before = code.slice(-40);
        i++;
        let text = '';
        while (i < source.length && source[i] !== '`') {
          if (source[i] === '\\') {
            text += source[i + 1] ?? '';
            i += 2;
          } else if (source[i] === '$' && source[i + 1] === '{') {
            i += 2;
            const outside = code;
            lex(true);
            code = outside;
            text += WILD;
          } else text += source[i++];
        }
        i++;
        literals.push({ kind: 'template', text, before });
        code += namesModule() && !text.includes(WILD) ? source.slice(start, Math.min(i, source.length)) : '``';
        previous = '`';
        continue;
      }
      if (c === '/' && (previous === '' || /[(,=:[!&|?{};+\-*%~^]/.test(previous) || keywordBefore())) {
        let j = i + 1;
        let body = '';
        let inClass = false;
        while (j < source.length && source[j] !== '\n') {
          const d = source[j];
          if (d === '\\') {
            body += d + (source[j + 1] ?? '');
            j += 2;
            continue;
          }
          if (d === '[') inClass = true;
          else if (d === ']') inClass = false;
          else if (d === '/' && !inClass) break;
          body += d;
          j++;
        }
        j++;
        while (j < source.length && /[a-z]/i.test(source[j])) j++;
        literals.push({ kind: 'regex', text: body, before: code.slice(-40) });
        code += ' ';
        i = j;
        previous = '/';
        continue;
      }
      if (stopAtBrace) {
        if (c === '{') depth++;
        else if (c === '}') {
          if (depth === 0) {
            i++;
            return;
          }
          depth--;
        }
      }
      code += c;
      if (!/\s/.test(c)) previous = /[\w$]/.test(c) ? 'a' : c;
      i++;
    }
  };
  lex(false);
  return { code, literals };
}

/**
 * What `source` imports, as written: the specifiers of `import`/`export … from`, a bare `import '…'` (CSS's
 * `@import` too), `import('…')` and `require('…')`; and whether it loads a module by a name it computes
 * (`import(name)`), which no graph can follow.
 */
export function importsOf(source) {
  const { code } = scanSource(source);
  const found = new Set();
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*(['"])([^'"\n]+)\1/g,
    /(?:^|[^\w$.])@?import\s*(['"])([^'"\n]+)\1/g,
    /\bimport\s*\(\s*(['"`])([^'"`$\n]+)\1\s*\)/g,
    /\brequire(?:\.resolve)?\s*\(\s*(['"`])([^'"`$\n]+)\1\s*\)/g,
  ];
  for (const pattern of patterns) for (const match of code.matchAll(pattern)) found.add(match[2]);
  const computed =
    /\bimport\s*\(\s*(?!(['"`])[^'"`$\n]+\1\s*\))/.test(code) ||
    /\brequire\s*\(\s*(?!(['"`])[^'"`$\n]+\1\s*\))/.test(code);
  return { specifiers: [...found], computed };
}

/**
 * The repository path `specifier`, imported from `from`, stands for, among the paths `has` knows; null for a package
 * (node_modules or a workspace's, whose changes run everything anyway) or a file not in the tree.
 */
export function resolveImport(from, specifier, has) {
  let base;
  if (specifier.startsWith('./') || specifier.startsWith('../')) base = posix.join(posix.dirname(from), specifier);
  else {
    const alias = Object.keys(ALIASES).find((prefix) => specifier.startsWith(prefix));
    if (!alias) return null;
    base = ALIASES[alias] + specifier.slice(alias.length);
  }
  base = base.split(/[?#]/)[0];
  const candidates = [base, ...EXTENSIONS.map((ext) => base + ext), ...EXTENSIONS.map((ext) => `${base}/index${ext}`)];
  // TypeScript's ESM style: `./a.js` for ./a.ts.
  const js = /\.(m?)jsx?$/.exec(base);
  if (js) {
    const stem = base.slice(0, -js[0].length);
    candidates.push(`${stem}.${js[1]}ts`, `${stem}.tsx`);
  }
  return candidates.find((candidate) => has(candidate)) ?? null;
}

/** A folder name the URL leaves out: a route group `(…)`, a slot `@…`, an interception `(.)…`. */
const hidden = (name) => name.startsWith('(') || name.startsWith('@');

/**
 * What a file of the App Router is, for `path` under `APP`: a `page` or a `route` (a handler, or a metadata route such
 * as `sitemap.ts` at `/sitemap.xml`) at `segments`; a `scope`, a file that wraps every page under its `folder` (a
 * layout, template, loading, error, not-found or default, a slot's file, or the icons in their head); or null for a
 * module the routes import, a unit test, or a file outside the router. Each segment is a name or `{ dynamic }`:
 * `one` for `[id]`, `many` for `[...id]`, `optional` for `[[...id]]`.
 */
export function appEntry(path) {
  if (!path.startsWith(APP) || isUnitTest(path)) return null;
  const parts = path.slice(APP.length).split('/');
  const file = parts.pop();
  if (parts.some((name) => name.startsWith('_'))) return null;
  const folder = APP + parts.map((name) => `${name}/`).join('');
  const slot = parts.findIndex((name) => name.startsWith('@'));
  const segments = urlSegments(parts);
  const name = file.replace(/\.[^.]+$/, '');
  const code = /\.(tsx?|jsx?)$/.test(file);
  // A slot's page shows at its address over the page a visitor is on (an intercepting route, `(.)login`); the slot's
  // other files render inside its parent's layout, beside every page under that parent.
  if (slot !== -1 && code && name !== 'page')
    return {
      kind: 'scope',
      folder:
        APP +
        parts
          .slice(0, slot)
          .map((n) => `${n}/`)
          .join(''),
    };
  if (name === 'page' && code) return { kind: 'page', segments, folder };
  if (name === 'route' && code) return { kind: 'route', segments, folder };
  const metadata = { sitemap: 'sitemap.xml', robots: 'robots.txt', manifest: 'manifest.webmanifest' };
  if (name in metadata && code) return { kind: 'route', segments: [...segments, metadata[name]], folder };
  const wraps = ['layout', 'template', 'loading', 'error', 'global-error', 'not-found', 'default', 'forbidden'];
  if (wraps.includes(name) && code) return { kind: 'scope', folder };
  if (/^(icon|apple-icon|opengraph-image|twitter-image)\d*$/.test(name)) return { kind: 'scope', folder };
  return null;
}

/**
 * The path segments of the folders `parts`: route groups and slots left out, an interception's `(.)` (this level),
 * `(..)` (one up) and `(...)` (the root) followed as the address it shows at.
 */
function urlSegments(parts) {
  const segments = [];
  for (const name of parts) {
    const intercept = /^(\(\.{1,3}\))+(.*)$/.exec(name);
    if (intercept) {
      const marker = name.slice(0, name.length - intercept[2].length);
      if (marker === '(...)') segments.length = 0;
      else for (const _ of marker.matchAll(/\(\.\.\)/g)) segments.pop();
      segments.push(segment(intercept[2]));
    } else if (!hidden(name)) segments.push(segment(name));
  }
  return segments;
}

/** A folder's name as a path segment. */
function segment(name) {
  if (/^\[\[\.\.\..+\]\]$/.test(name)) return { dynamic: 'optional' };
  if (/^\[\.\.\..+\]$/.test(name)) return { dynamic: 'many' };
  if (/^\[.+\]$/.test(name)) return { dynamic: 'one' };
  return name;
}

/** A route's path as the summary shows it: `/brand/tests/[…]`. */
export function routePath(segments) {
  const shown = segments.map((part) => (typeof part === 'string' ? part : part.dynamic === 'one' ? '[…]' : '[…path]'));
  return `/${shown.join('/')}`;
}

/** The local site's origin in a test's URL (port 3000, as playwright.config.ts starts it); any other is another's. */
const LOCAL_ORIGIN = /^https?:\/\/(?:localhost|127\.0\.0\.1):3000(?=\/|$)/;

/**
 * Code before a literal that says it is no address the test visits, for a bare `/` (the home page): a default
 * (`?? '/'`), a string method's argument (`split('/')`, `replace(/\/$/, '')`), a cookie's `path`.
 */
const NOT_VISITED =
  /(?:\?\?|\|\|)\s*$|\.(?:split|join|endsWith|startsWith|includes|indexOf|lastIndexOf|match|search)\(\s*$|\.(?:replace|replaceAll)\([^)]*$|\bpath:\s*$/;

/**
 * The paths a literal of a spec or a page names, as patterns `{ segments, anchored, open }`: `segments` a list of
 * names, `WILD` (any one) or names ending in `*` (that prefix, for an open end); `anchored` when the path starts the
 * URL's path (a string, `${origin}/…`) rather than anywhere in it (a regular expression); `open` when more may follow
 * (an unanchored regular expression's end, a template's last `${…}`). A `?next=` path counts as visited too, since
 * signing in goes on to it. Nothing for a literal that names no path of this site.
 */
export function urlPatterns({ kind, text, before = '' }) {
  const texts = kind === 'regex' ? regexTexts(text) : [{ text, open: false, anchored: true }];
  const patterns = [];
  for (const candidate of texts) {
    let value = candidate.text;
    let { anchored, open } = candidate;
    const origin = LOCAL_ORIGIN.exec(value);
    if (origin) {
      // The bare origin is a base URL, not a page.
      if (value.length === origin[0].length) continue;
      value = value.slice(origin[0].length);
      anchored = true;
    } else if (/^[a-z][a-z+.-]*:\/\//i.test(value) || value.startsWith('//')) continue;
    else if (value.startsWith('**/')) {
      value = value.slice(2);
      anchored = false;
    } else if (kind === 'template' && value.startsWith(WILD)) {
      // `${origin}/brand` or `${prefix}/results`: what comes before is unknown.
      while (value.startsWith(WILD)) value = value.slice(WILD.length);
      anchored = false;
    }
    if (!value.startsWith('/')) continue;
    const cut = value.search(/[?#]/);
    const path = cut === -1 ? value : value.slice(0, cut);
    if (cut !== -1) open = false;
    else if (kind === 'template' && path.endsWith(WILD)) open = true;
    const next = /[?&]next=([^&#$]*)/.exec(cut === -1 ? '' : value.slice(cut));
    if (next) {
      let decoded;
      try {
        decoded = decodeURIComponent(next[1].split(WILD).join(''));
      } catch {
        decoded = '';
      }
      if (decoded.startsWith('/') && !decoded.startsWith('//'))
        patterns.push(...urlPatterns({ kind: 'string', text: decoded }));
    }
    const segments = path
      .split('/')
      .slice(1)
      // `x-${id}` is `x-` and more; `${id}` any one segment.
      .map((part) =>
        part.startsWith(WILD) ? WILD : part.includes(WILD) ? `${part.slice(0, part.indexOf(WILD))}*` : part,
      );
    // A trailing slash: `/brand/tests/` is the folder, what follows unknown.
    if (segments.at(-1) === '') segments.pop();
    if (segments.some((part) => part === '')) continue;
    if (open && segments.length > 0 && segments.at(-1) !== WILD && !segments.at(-1).endsWith('*'))
      segments[segments.length - 1] += '*';
    // An open pattern with nothing in it names every path, which says nothing of what a test visits; a bare `/` counts
    // only where it can be an address.
    if (segments.length === 0 && (open || NOT_VISITED.test(before))) continue;
    if (!anchored && segments.length > 0 && segments.every((part) => part === WILD)) continue;
    patterns.push({ segments, anchored, open });
  }
  return patterns;
}

/**
 * A regular expression's source read as the literal URL texts it can match, at most 16: its escapes as the characters
 * they stand for, a group of plain alternatives `(a|b)` as each, and its end at `$` (closed) or the first other
 * operator (open: more may follow).
 */
function regexTexts(source) {
  let results = [{ text: '', done: false, open: true }];
  let body = source;
  const anchored = body.startsWith('^');
  if (anchored) body = body.slice(1);
  let i = 0;
  const finish = (open) => {
    for (const result of results) if (!result.done) Object.assign(result, { done: true, open });
  };
  const append = (text) => {
    for (const result of results) if (!result.done) result.text += text;
  };
  const quantified = (at) => /[?*+{]/.test(body[at] ?? '');
  while (i < body.length && results.some((result) => !result.done)) {
    const c = body[i];
    if (c === '\\') {
      const escaped = body[i + 1] ?? '';
      if (/[dDwWsSbBpPu]/.test(escaped) || quantified(i + 2)) {
        finish(true);
        break;
      }
      append(escaped);
      i += 2;
      continue;
    }
    if (c === '$') {
      finish(false);
      break;
    }
    if (c === '(') {
      const close = body.indexOf(')', i);
      const inner = close === -1 ? '' : body.slice(i + 1, close).replace(/^\?:/, '');
      const choices = inner.split('|');
      const plain = close !== -1 && choices.every((choice) => /^(?:[\w%=&\-/]|\\.)*\$?$/.test(choice));
      if (!plain || quantified(close + 1) || results.length * choices.length > 16) {
        finish(true);
        break;
      }
      const next = [];
      for (const result of results)
        for (const choice of choices) {
          if (result.done) {
            next.push(result);
            break;
          }
          const ends = choice.endsWith('$');
          const text = result.text + choice.replace(/\$$/, '').replace(/\\(.)/g, '$1');
          next.push({ text, done: ends, open: !ends });
        }
      results = next;
      i = close + 1;
      continue;
    }
    if (/[[.*+?{|^]/.test(c) || quantified(i + 1)) {
      finish(true);
      break;
    }
    append(c);
    i++;
  }
  finish(true);
  return results.map(({ text, open }) => ({ text, open, anchored }));
}

/** Whether a URL `pattern` (from `urlPatterns`) can name a path of the route at `segments`. */
export function matchesRoute(pattern, segments) {
  const { segments: wanted, anchored, open } = pattern;
  const fits = (want, have) => {
    if (typeof have !== 'string') return true;
    if (want === WILD) return true;
    if (want.endsWith('*')) return have.startsWith(want.slice(0, -1));
    return want === have;
  };
  const from = (p, r) => {
    if (p === wanted.length) {
      if (open) return true;
      return segments.slice(r).every((part) => typeof part !== 'string' && part.dynamic === 'optional');
    }
    if (r === segments.length) return false;
    const have = segments[r];
    if (typeof have !== 'string' && have.dynamic !== 'one') {
      // A catch-all takes one segment or more ([[...x]] none too).
      if (have.dynamic === 'optional' && from(p, r + 1)) return true;
      for (let take = 1; p + take <= wanted.length; take++) if (from(p + take, r + 1)) return true;
      return false;
    }
    return fits(wanted[p], have) && from(p + 1, r + 1);
  };
  if (wanted.length === 0) return segments.length === 0 || from(0, 0);
  if (anchored) return from(0, 0);
  // Anywhere in the path, but a name must meet a name: `/paid` says nothing of `/algorithm/[month]`.
  for (let start = 0; start < segments.length; start++)
    if ((wanted[0] === WILD || typeof segments[start] === 'string') && from(0, start)) return true;
  return false;
}

/** A file read as one statement: when it can't be cut into its statements, every use of it takes all of it. */
function wholeChunk(source) {
  const { literals } = scanSource(source);
  return {
    declares: [],
    uses: new Set(),
    literals,
    bindings: new Map(),
    reexports: [],
    exportsAll: [],
    sideEffects: [],
  };
}

/**
 * `source` cut into its top-level statements, each with the names it declares and exports (`default` for a default
 * export), the names it uses, its literals, the names it imports (`bindings`: local name to `{ from, name }`, `*` for
 * a namespace), what it re-exports (`reexports`: [specifier, name], and `exportsAll`) and imports for their side
 * effects. A statement starts at a line that starts at column 0 with anything but a closing bracket, as Prettier writes
 * them. Null when the cut loses or splits a literal (a template literal over several lines), so the caller reads the
 * file whole.
 */
export function chunksOf(source) {
  const texts = [];
  let current = [];
  for (const line of source.split('\n')) {
    if (current.length && /^[^\s})\]]/.test(line)) {
      texts.push(current.join('\n'));
      current = [];
    }
    current.push(line);
  }
  texts.push(current.join('\n'));
  const chunks = texts.map((text) => {
    const { code, literals } = scanSource(text);
    const chunk = {
      declares: [],
      uses: new Set(code.match(/[A-Za-z_$][\w$]*/g) ?? []),
      literals,
      bindings: new Map(),
      reexports: [],
      exportsAll: [],
      sideEffects: [],
    };
    const head = code.trimStart();
    const from = /\bfrom\s*(['"])([^'"]+)\1/.exec(head)?.[2];
    if (/^import\b/.test(head)) {
      if (!from) {
        const bare = /^import\s*(['"])([^'"]+)\1/.exec(head);
        if (bare) chunk.sideEffects.push(bare[2]);
        return chunk;
      }
      const clause = head.slice(6, head.lastIndexOf('from')).replace(/^\s*type\s/, ' ');
      const namespace = /\*\s*as\s+([\w$]+)/.exec(clause);
      if (namespace) chunk.bindings.set(namespace[1], { from, name: '*' });
      const fallback = /^\s*([\w$]+)\s*(?:,|$)/.exec(clause);
      if (fallback) chunk.bindings.set(fallback[1], { from, name: 'default' });
      for (const item of /\{([^}]*)\}/.exec(clause)?.[1].split(',') ?? []) {
        const [name, local] = item
          .replace(/^\s*type\s+/, '')
          .trim()
          .split(/\s+as\s+/);
        if (name) chunk.bindings.set(local ?? name, { from, name });
      }
      return chunk;
    }
    if (/^export\b/.test(head) && from) {
      if (/^export\s*\*\s*from/.test(head)) chunk.exportsAll.push(from);
      const all = /^export\s*\*\s*as\s+([\w$]+)/.exec(head);
      if (all) {
        chunk.declares.push(all[1]);
        chunk.reexports.push([from, '*']);
      }
      for (const item of /\{([^}]*)\}/.exec(head)?.[1].split(',') ?? []) {
        const [name, alias] = item
          .replace(/^\s*type\s+/, '')
          .trim()
          .split(/\s+as\s+/);
        if (!name) continue;
        chunk.declares.push(alias ?? name);
        chunk.reexports.push([from, name]);
      }
      return chunk;
    }
    const declared =
      /^(?:export\s+)?(?:default\s+)?(?:declare\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|type|interface|enum)\s+([\w$]+)/.exec(
        head,
      );
    if (declared) chunk.declares.push(declared[1]);
    const destructured = /^(?:export\s+)?(?:const|let|var)\s*[{[]([^=]*)[}\]]\s*=/.exec(head);
    if (destructured)
      for (const item of destructured[1].split(','))
        chunk.declares.push(
          item
            .split(':')
            .at(-1)
            .replace(/=.*$/, '')
            .replace(/^\.\.\./, '')
            .trim(),
        );
    if (/^export\s+default\b/.test(head)) chunk.declares.push('default');
    const list = /^export\s*\{([^}]*)\}\s*;?\s*$/.exec(head);
    if (list)
      for (const item of list[1].split(',')) {
        const [name, alias] = item
          .replace(/^\s*type\s+/, '')
          .trim()
          .split(/\s+as\s+/);
        if (name) chunk.declares.push(alias ?? name);
      }
    chunk.declares = chunk.declares.filter(Boolean);
    return chunk;
  });
  const whole = scanSource(source).literals;
  const parts = chunks.flatMap((chunk) => chunk.literals);
  const same = whole.length === parts.length && whole.every((literal, i) => literal.text === parts[i].text);
  return same ? chunks : null;
}

/**
 * The graph of apps/web from `files`, a Map of each repository path under it to its text: who imports whom, the App
 * Router's entries, each suite's spec files, the routes each spec file and each page names, and the files that load a
 * module by a computed name.
 */
export function buildGraph(files) {
  const has = (path) => files.has(path);
  const imports = new Map();
  const importers = new Map();
  const computed = [];
  const entries = new Map();
  for (const [path, text] of files) {
    if (!/\.(?:[cm]?[jt]sx?|css)$/.test(path)) continue;
    const found = importsOf(text);
    if (found.computed && !isUnitTest(path)) computed.push(path);
    const targets = new Set();
    for (const specifier of found.specifiers) {
      const target = resolveImport(path, specifier, has);
      if (target && target !== path) targets.add(target);
    }
    imports.set(path, targets);
    for (const target of targets) {
      if (!importers.has(target)) importers.set(target, new Set());
      importers.get(target).add(path);
    }
    const entry = appEntry(path);
    if (entry) entries.set(path, entry);
  }
  const specs = {};
  for (const [suite, { dir, skip }] of Object.entries(SPEC_DIRS))
    specs[suite] = [...files.keys()]
      .filter((path) => path.startsWith(dir) && path.endsWith('.spec.ts') && !skip.some((s) => path.startsWith(s)))
      .sort();

  const routes = [...entries].filter(([, entry]) => entry.kind !== 'scope');
  const chunked = new Map();
  const chunks = (path) => {
    if (!chunked.has(path)) {
      const text = files.get(path) ?? '';
      chunked.set(path, /\.[cm]?[jt]sx?$/.test(path) ? (chunksOf(text) ?? [wholeChunk(text)]) : []);
    }
    return chunked.get(path);
  };
  const reached = new Map();
  const routesOf = (chunk) => {
    if (!reached.has(chunk)) {
      const found = new Set();
      for (const pattern of chunk.literals.flatMap(urlPatterns))
        for (const [route, { segments }] of routes) if (matchesRoute(pattern, segments)) found.add(route);
      reached.set(chunk, found);
    }
    return reached.get(chunk);
  };
  /**
   * The routes named by what `roots` (files) use, directly or not: each file's statements that declare what is used of
   * it, those they use in turn, and its statements that declare nothing (they run when it loads), so that a helper file
   * adds only the paths of the helpers a spec file calls. A name the file doesn't declare takes the whole file.
   */
  const named = (roots, skip = () => false) => {
    const found = new Set();
    const done = new Set();
    const queue = roots.map((path) => [path, '*']);
    const take = (path, name) => {
      if (!done.has(`${path}\0${name}`) && !done.has(`${path}\0*`)) queue.push([path, name]);
    };
    while (queue.length) {
      const [path, name] = queue.pop();
      const key = `${path}\0${name}`;
      if (done.has(key) || skip(path)) continue;
      done.add(key);
      const all = chunks(path);
      const own = new Map();
      for (const chunk of all) for (const declared of chunk.declares) own.set(declared, chunk);
      let picked;
      if (name === '*') picked = all;
      else if (own.has(name)) picked = [own.get(name)];
      else {
        const onward = all.flatMap((chunk) => chunk.exportsAll);
        if (onward.length === 0) {
          take(path, '*');
          continue;
        }
        for (const specifier of onward) {
          const target = resolveImport(path, specifier, has);
          if (target) take(target, name);
        }
        picked = [];
      }
      // What runs when the file loads: its statements that declare nothing, its imports for their side effects.
      if (!done.has(`${path}\0loaded`)) {
        done.add(`${path}\0loaded`);
        picked = [...picked, ...all.filter((chunk) => chunk.declares.length === 0)];
      }
      const seen = new Set();
      const stack = [...picked];
      while (stack.length) {
        const chunk = stack.pop();
        if (seen.has(chunk)) continue;
        seen.add(chunk);
        for (const route of routesOf(chunk)) found.add(route);
        for (const [specifier, imported] of chunk.reexports) {
          const target = resolveImport(path, specifier, has);
          if (target) take(target, imported);
        }
        for (const specifier of chunk.sideEffects) {
          const target = resolveImport(path, specifier, has);
          if (target) take(target, '*');
        }
        for (const used of chunk.uses) {
          const local = own.get(used);
          if (local) stack.push(local);
          const binding = all.find((c) => c.bindings.has(used))?.bindings.get(used);
          if (binding) {
            const target = resolveImport(path, binding.from, has);
            if (target) take(target, binding.name);
          }
        }
      }
    }
    return found;
  };
  const visits = new Map();
  for (const spec of specs.website) visits.set(spec, named([spec]));
  // The handlers (`route.ts`) a page calls without the spec file naming them: a form's action, a `fetch`, a download.
  // What the page and the layouts between it and the root name. Not other pages: a page's links (through the
  // modules' tables of addresses) name most of the site, and a spec file names the pages it goes on to
  // (`toHaveURL`). The root's layout and shared/ are left out: a change to them runs the whole suite anyway.
  const calls = new Map();
  const root = (path) => entries.get(path)?.kind === 'scope' && entries.get(path).folder === APP;
  for (const [page, entry] of routes) {
    if (entry.kind !== 'page') continue;
    const wrappers = [...entries]
      .filter(([, e]) => e.kind === 'scope' && e.folder !== APP && entry.folder.startsWith(e.folder))
      .map(([path]) => path);
    const found = named([page, ...wrappers], (path) => path.startsWith('apps/web/src/shared/') || root(path));
    calls.set(page, new Set([...found].filter((route) => entries.get(route).kind === 'route')));
  }
  return { files, imports, importers, entries, specs, visits, calls, computed };
}

/** Every file that imports `path`, directly or not, with `path` itself. */
export function importersOf(graph, path) {
  const seen = new Set();
  const queue = [path];
  while (queue.length) {
    const next = queue.pop();
    if (seen.has(next)) continue;
    seen.add(next);
    for (const importer of graph.importers.get(next) ?? []) queue.push(importer);
  }
  return seen;
}

/** A path as the summary quotes it, without `apps/web/`. */
const short = (path) => `\`${path.replace(/^apps\/web\//, '')}\``;

/**
 * The spec files `changed` (repository paths, documentation already left out) can affect, per suite, from `graph`
 * (`buildGraph`). Each suite's result is `{ whole, specs }`: `whole` the reason the whole suite runs, or null, and
 * `specs` a Map of each selected spec file, relative to its suite's folder, to why. `fallback(path)` gives the suites a
 * file the graph can't place runs whole, as before this graph (tooling/ci-changes-lib.mjs's `suitesFor`).
 *
 * The whole suite runs for: a file outside apps/web; one the tree doesn't hold (deleted, or not code: `public/`,
 * fixtures read from the disk); one in `GLOBAL` or that reaches one; one that reaches the root layout or a file wrapping
 * every page; a source file that reads `process.env` (a flag decides what pages show); any change under src/ while a
 * file there loads a module by a computed name; and a file that reaches neither a route nor a spec file. A unit test
 * reaches nothing; a deleted spec file runs nothing. When a change reaches a route, the spec files that name no route
 * run too: nothing says which pages they visit.
 */
export function affected(graph, changed, fallback) {
  const result = { website: { whole: null, specs: new Map() }, extension: { whole: null, specs: new Map() } };
  const whole = (suites, why) => {
    for (const suite of suites) result[suite].whole ??= why;
  };
  const select = (suite, spec, why) => {
    const name = spec.slice(SPEC_DIRS[suite].dir.length);
    if (!result[suite].specs.has(name)) result[suite].specs.set(name, why);
  };
  const specSuite = (path) =>
    Object.keys(SPEC_DIRS).find((suite) => {
      const { dir, skip } = SPEC_DIRS[suite];
      return path.startsWith(dir) && path.endsWith('.spec.ts') && !skip.some((s) => path.startsWith(s));
    });
  const pagesUnder = (folder) =>
    [...graph.entries].filter(([, e]) => e.kind === 'page' && e.folder.startsWith(folder)).map(([path]) => path);
  const visitors = (route) => graph.specs.website.filter((spec) => graph.visits.get(spec)?.has(route));
  let siteChanged = false;

  for (const path of changed) {
    if (!path.startsWith('apps/web/')) {
      whole(fallback(path), `${short(path)} is outside the website's graph`);
      continue;
    }
    if (/^apps\/web\/(?:src|test)\//.test(path) && isUnitTest(path)) continue;
    const suite = specSuite(path);
    if (!graph.files.has(path)) {
      if (!suite) whole(fallback(path), `${short(path)} is not code the graph reads (deleted, an asset or data)`);
      continue;
    }
    const global = GLOBAL.find((rule) => rule.test(path));
    if (global) {
      whole(global.suites, `${short(path)} ${global.why}`);
      continue;
    }
    if (path.startsWith('apps/web/src/')) {
      if (graph.computed.length) {
        whole(
          ['website'],
          `${short(graph.computed[0])} loads a module by a name it computes, which the graph can't follow`,
        );
        continue;
      }
      if (/\bprocess\.env\b/.test(scanSource(graph.files.get(path)).code)) {
        whole(['website'], `${short(path)} reads the environment (a flag or a setting)`);
        continue;
      }
    }
    const reach = importersOf(graph, path);
    let placed = false;
    const routes = new Set();
    for (const file of reach) {
      const rule = GLOBAL.find((r) => r.test(file));
      if (rule) {
        whole(rule.suites, `${short(path)} reaches ${short(file)}, which ${rule.why}`);
        placed = true;
      }
      const entry = graph.entries.get(file);
      if (entry?.kind === 'scope') {
        if (entry.folder === APP) {
          whole(['website'], `${short(path)} reaches ${short(file)}, which wraps every page`);
          placed = true;
        } else for (const page of pagesUnder(entry.folder)) routes.add(page);
      } else if (entry) routes.add(file);
      const mine = specSuite(file);
      if (mine) {
        select(mine, file, file === path ? 'changed' : `imports ${short(path)}`);
        placed = true;
      }
    }
    if (routes.size) {
      placed = true;
      siteChanged = true;
    }
    for (const route of routes) {
      const shown = routePath(graph.entries.get(route).segments);
      const how = route === path ? '' : ` (${short(path)} reaches it)`;
      for (const spec of visitors(route)) select('website', spec, `visits \`${shown}\`${how}`);
      for (const [page, calls] of graph.calls)
        if (calls.has(route)) {
          const via = routePath(graph.entries.get(page).segments);
          for (const spec of visitors(page))
            select('website', spec, `visits \`${via}\`, which calls \`${shown}\`${how}`);
        }
    }
    if (!placed) whole(fallback(path), `${short(path)} reaches no page and no spec file the graph knows`);
  }
  if (siteChanged)
    for (const spec of unrouted(graph))
      select('website', spec, 'names no page of the site the graph can read: it runs for every change to the site');
  return result;
}

/** The website's spec files that name no route the graph can read: they run for every change to the site. */
export function unrouted(graph) {
  return graph.specs.website.filter((spec) => (graph.visits.get(spec)?.size ?? 0) === 0);
}

/** The folders of apps/web the graph reads, and the folders under them it leaves out (data, builds). */
const TREE = { dirs: ['src', 'e2e', 'test'], skip: new Set(['node_modules', '.next', 'fixtures']) };

/**
 * The text of each file of apps/web the graph reads, from the repository at `root`, as a Map of repository paths:
 * source, styles and JSON under src/, e2e/ and test/ (not their `fixtures/`, data read from the disk), and the
 * configs at apps/web's top. Anything else is not in it, so a change to it runs the whole suite.
 */
export function readWebTree(root) {
  const files = new Map();
  const wanted = /\.(?:[cm]?[jt]sx?|json|css)$/;
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync(join(root, dir), { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!TREE.skip.has(entry.name)) walk(path);
      } else if (wanted.test(entry.name)) files.set(path, readFileSync(join(root, path), 'utf8'));
    }
  };
  for (const dir of TREE.dirs) walk(`apps/web/${dir}`);
  try {
    for (const entry of readdirSync(join(root, 'apps/web'), { withFileTypes: true }))
      if (entry.isFile() && wanted.test(entry.name))
        files.set(`apps/web/${entry.name}`, readFileSync(join(root, 'apps/web', entry.name), 'utf8'));
  } catch {
    // No apps/web: an empty graph, and every change runs its suites whole.
  }
  return files;
}
