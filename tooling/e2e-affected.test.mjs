// Tests for tooling/e2e-affected-lib.mjs (#664, ADR-0055): the graph that picks the browser-test spec files a pull
// request's change can affect. The rules on small inputs, then on the small apps/web of
// tooling/fixtures/e2e-affected/site.json, every fallback to the whole suite included, then on this repository.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { suitesFor } from './ci-changes-lib.mjs';
import {
  ALIASES,
  SPEC_DIRS,
  affected,
  appEntry,
  buildGraph,
  chunksOf,
  importersOf,
  importsOf,
  isUnitTest,
  matchesRoute,
  readWebTree,
  resolveImport,
  routePath,
  scanSource,
  unrouted,
  urlPatterns,
} from './e2e-affected-lib.mjs';
import { specFiles } from './e2e-shards-lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIXTURE = JSON.parse(readFileSync(join(ROOT, 'tooling/fixtures/e2e-affected/site.json'), 'utf8')).files;
const WILD = '\u0000';

/** The fixture's apps/web, with `extra` files added (or, with null, removed). */
function site(extra = {}) {
  const files = new Map(Object.entries(FIXTURE));
  for (const [path, text] of Object.entries(extra)) {
    if (text === null) files.delete(path);
    else files.set(path, text);
  }
  return buildGraph(files);
}

/** What `changed` selects in `graph`, as plain values: each suite's whole-reason and selected files. */
function pick(graph, changed) {
  const result = affected(graph, changed, suitesFor);
  return Object.fromEntries(
    Object.entries(result).map(([suite, { whole, specs }]) => [suite, { whole, specs: [...specs.keys()].sort() }]),
  );
}

describe('reading the source', () => {
  it('keeps strings, templates (each ${…} as one placeholder) and regular expressions, and drops comments', () => {
    const { literals, code } = scanSource(
      [
        "// Don't read this: '/not-a-path'",
        "/* nor 'this' */",
        "const a = '/login';",
        'const b = `/brand/tests/${id}/results`;',
        'const c = `${origin}/brand`;',
        'expect(page).toHaveURL(/\\/welcome$/);',
        'const ratio = width / height / 2;',
        "const nested = `/x/${flag ? `/${inner}` : ''}`;",
        'const el = <div>a/b</div>;',
      ].join('\n'),
    );
    assert.deepEqual(
      literals.map(({ kind, text }) => [kind, text]),
      [
        ['string', '/login'],
        ['template', `/brand/tests/${WILD}/results`],
        ['template', `${WILD}/brand`],
        ['regex', '\\/welcome$'],
        ['template', `/${WILD}`],
        ['string', ''],
        ['template', `/x/${WILD}`],
      ],
    );
    assert.doesNotMatch(code, /not-a-path|nor 'this'/);
  });

  it('finds every kind of import, and says when a module is loaded by a computed name', () => {
    const { specifiers, computed } = importsOf(
      [
        "import { a } from './a';",
        "import type { B } from '@/b';",
        "import {\n  c,\n  d,\n} from '../c';",
        "export * from './e';",
        "export { f } from './f';",
        "import './side.css';",
        "const g = await import('./g');",
        "const h = require('./h');",
        "// import { no } from './commented';",
      ].join('\n'),
    );
    assert.deepEqual(specifiers.sort(), ['../c', './a', './e', './f', './g', './h', './side.css', '@/b'].sort());
    assert.equal(computed, false);
    assert.equal(importsOf('const m = await import(`./locales/${lang}`);').computed, true);
    assert.equal(importsOf('const m = require(name);').computed, true);
    assert.deepEqual(importsOf("@import 'tokens.css';\n.a { color: red; }").specifiers, ['tokens.css']);
    // Text that only looks like an import: a document in a string (technical-doc-source.ts), a template.
    const prose = importsOf(
      "export const DOC = 'loads a module by a computed name (`import(name)`), import x from \\'y\\'';",
    );
    assert.deepEqual(prose, { specifiers: [], computed: false });
    assert.deepEqual(importsOf('const doc = `see import(name) and require(other)`;'), {
      specifiers: [],
      computed: false,
    });
  });

  it('resolves the aliases, relative paths, an index and a missing extension; not a package', () => {
    const tree = new Set([
      'apps/web/src/modules/a/ui/x.tsx',
      'apps/web/src/modules/a/domain/index.ts',
      'apps/web/test/fakes/polar.ts',
      'apps/web/src/app/x.module.css',
      'apps/web/src/lib/esm.ts',
    ]);
    const has = (path) => tree.has(path);
    const from = 'apps/web/src/app/page.tsx';
    assert.equal(resolveImport(from, '@/modules/a/ui/x', has), 'apps/web/src/modules/a/ui/x.tsx');
    assert.equal(resolveImport(from, '@/modules/a/domain', has), 'apps/web/src/modules/a/domain/index.ts');
    assert.equal(resolveImport(from, '@test/fakes/polar', has), 'apps/web/test/fakes/polar.ts');
    assert.equal(resolveImport(from, './x.module.css', has), 'apps/web/src/app/x.module.css');
    assert.equal(resolveImport(from, '../lib/esm.js', has), 'apps/web/src/lib/esm.ts');
    assert.equal(resolveImport(from, 'next/link', has), null);
    assert.equal(resolveImport(from, '@xomoni/bridge', has), null);
    assert.equal(resolveImport(from, './missing', has), null);
  });

  it("uses apps/web/tsconfig.json's aliases", () => {
    const { paths } = JSON.parse(readFileSync(join(ROOT, 'apps/web/tsconfig.json'), 'utf8')).compilerOptions;
    const fromConfig = Object.fromEntries(
      Object.entries(paths).map(([alias, [target]]) => [
        alias.replace(/\*$/, ''),
        `apps/web/${target.replace(/^\.\//, '').replace(/\*$/, '')}`,
      ]),
    );
    assert.deepEqual(fromConfig, ALIASES);
  });

  it('tells a unit test from the code it tests', () => {
    for (const path of ['a.test.ts', 'b/c.test.tsx', 'd.http.test.ts', 'e.test.mjs']) assert.ok(isUnitTest(path), path);
    for (const path of ['a.ts', 'e2e/a.spec.ts', 'testing.ts']) assert.equal(isUnitTest(path), false, path);
  });
});

describe('the App Router', () => {
  const at = (path) => appEntry(`apps/web/src/app/${path}`);

  it('reads pages and handlers at their addresses, route groups left out', () => {
    assert.deepEqual(at('page.tsx'), { kind: 'page', segments: [], folder: 'apps/web/src/app/' });
    assert.equal(routePath(at('brand/book/page.tsx').segments), '/brand/book');
    assert.equal(routePath(at('product/(console)/users/page.tsx').segments), '/product/users');
    assert.equal(routePath(at('brand/tests/[session]/results/page.tsx').segments), '/brand/tests/[…]/results');
    assert.equal(routePath(at('docs/[...slug]/page.tsx').segments), '/docs/[…path]');
    assert.equal(at('api/rate/route.ts').kind, 'route');
    assert.equal(routePath(at('sitemap.ts').segments), '/sitemap.xml');
    assert.equal(routePath(at('robots.ts').segments), '/robots.txt');
  });

  it("reads an intercepting route as the address it shows at, and a slot's other files as wrapping its parent", () => {
    assert.equal(routePath(at('@auth/(.)login/two-factor/page.tsx').segments), '/login/two-factor');
    assert.equal(routePath(at('a/@modal/(..)x/page.tsx').segments), '/x');
    assert.equal(routePath(at('a/b/@modal/(...)y/page.tsx').segments), '/y');
    assert.deepEqual(at('@auth/default.tsx'), { kind: 'scope', folder: 'apps/web/src/app/' });
  });

  it('reads the files that wrap pages as wrapping their folder', () => {
    for (const name of ['layout.tsx', 'template.tsx', 'loading.tsx', 'error.tsx', 'not-found.tsx', 'icon.png'])
      assert.deepEqual(at(`brand/${name}`), { kind: 'scope', folder: 'apps/web/src/app/brand/' }, name);
    assert.deepEqual(at('product/(console)/layout.tsx'), {
      kind: 'scope',
      folder: 'apps/web/src/app/product/(console)/',
    });
  });

  it('reads modules, unit tests, private folders and files outside the router as no entry', () => {
    assert.equal(at('dashboard/screen.tsx'), null);
    assert.equal(at('page.test.tsx'), null);
    assert.equal(at('_parts/page.tsx'), null);
    assert.equal(at('globals.css'), null);
    assert.equal(appEntry('apps/web/src/modules/brand/ui/page.tsx'), null);
  });
});

describe('the paths a literal names', () => {
  const route = (path) =>
    path === '/'
      ? []
      : path
          .slice(1)
          .split('/')
          .map((part) => (part === '[id]' ? { dynamic: 'one' } : part === '[...all]' ? { dynamic: 'many' } : part));
  const names = (literal, path) => urlPatterns(literal).some((pattern) => matchesRoute(pattern, route(path)));
  const string = (text, before = 'page.goto(') => ({ kind: 'string', text, before });
  const regex = (text) => ({ kind: 'regex', text, before: 'toHaveURL(' });

  it('reads a string as that exact path, the local site origin dropped, its query left out', () => {
    assert.ok(names(string('/brand/book'), '/brand/book'));
    assert.equal(names(string('/brand/book'), '/brand/book/edit'), false);
    assert.equal(names(string('/brand/book'), '/brand'), false);
    assert.ok(names(string('/brand/tests/abc'), '/brand/tests/[id]'));
    assert.ok(names(string('http://localhost:3000/pricing'), '/pricing'));
    assert.ok(names(string('/install#developer-mode'), '/install'));
    assert.ok(names(string('/docs/a/b'), '/docs/[...all]'));
  });

  it('counts the page a sign-in goes on to, from `?next=`', () => {
    assert.ok(names(string('/login?next=%2Fbrand%2Fstart'), '/brand/start'));
    assert.ok(names(regex('\\/login\\?next=%2Fdashboard$'), '/dashboard'));
  });

  it('reads no path from another site, a base URL, or text that is no path', () => {
    assert.deepEqual(urlPatterns(string('http://127.0.0.1:54321/auth/v1/verify')), []);
    assert.deepEqual(urlPatterns(string('https://accounts.google.com/o/oauth2')), []);
    assert.deepEqual(urlPatterns(string('http://localhost:3000')), []);
    assert.deepEqual(urlPatterns(string('e2e/fixtures/x.json')), []);
    assert.deepEqual(urlPatterns(string('//cdn.example/x')), []);
  });

  it('reads a bare / as the home page only where it can be an address', () => {
    assert.ok(names(string('/'), '/'));
    assert.equal(names(string('/'), '/pricing'), false);
    for (const before of ['url.split(', 'request.url ?? ', 'a || ', 'value.replace(/x/g, ', '{ path: '])
      assert.deepEqual(urlPatterns(string('/', before)), [], before);
  });

  it('reads a template: each ${…} one segment, more when it ends the path, anywhere when it starts it', () => {
    const template = (text) => ({ kind: 'template', text, before: 'goto(' });
    assert.ok(names(template(`/brand/tests/${WILD}/results`), '/brand/tests/[id]/results'));
    assert.equal(names(template(`/brand/tests/${WILD}/results`), '/brand/tests/[id]'), false);
    assert.ok(names(template(`/dashboard/${WILD}`), '/dashboard/[id]'));
    assert.ok(names(template(`/dashboard${WILD}`), '/dashboard/[id]'), 'the ${…} may hold a slash');
    assert.ok(names(template(`${WILD}/brand`), '/brand'));
    assert.ok(names(template(`${WILD}/results`), '/brand/tests/[id]/results'));
    assert.deepEqual(urlPatterns(template(`${WILD}/${WILD}`)), [], 'names nothing');
  });

  it('reads a regular expression: anywhere in the URL, its alternatives, closed at $, open at any other operator', () => {
    assert.ok(names(regex('\\/welcome$'), '/welcome'));
    assert.equal(names(regex('\\/welcome$'), '/welcome/more'), false);
    assert.ok(names(regex('\\/results$'), '/brand/tests/[id]/results'));
    assert.ok(names(regex('\\/(brand|dashboard)$'), '/brand'));
    assert.ok(names(regex('\\/(brand|dashboard)$'), '/dashboard'));
    assert.equal(names(regex('\\/(brand|dashboard)$'), '/pricing'), false);
    assert.ok(names(regex('\\/brand\\/tests\\/[0-9a-f-]{36}$'), '/brand/tests/[id]'));
    assert.ok(names(regex('\\/login'), '/login/two-factor'), 'open: more may follow');
    assert.ok(names(regex('\\/login(\\?|$)'), '/login'));
    assert.ok(names(regex('\\/$'), '/'));
    assert.equal(names(regex('\\/$'), '/pricing'), false);
    assert.deepEqual(urlPatterns(regex('account=ada_x')), []);
    assert.deepEqual(urlPatterns(regex('\\/\\w+')), [], 'names every path');
  });

  it("doesn't match a name to a dynamic segment when the pattern can start anywhere", () => {
    // `${base}/paid` is another site's address: it says nothing of /algorithm/[month].
    assert.equal(names({ kind: 'template', text: `${WILD}/paid`, before: '' }, '/algorithm/[id]'), false);
  });
});

describe('the graph of the fixture', () => {
  const graph = site();
  const visits = (spec) =>
    [...graph.visits.get(`apps/web/e2e/${spec}`)].map((route) => routePath(graph.entries.get(route).segments)).sort();

  it("lists each suite's spec files, leaving the release's folder out", () => {
    assert.deepEqual(graph.specs.extension, [
      'apps/web/e2e/extension/vault.spec.ts',
      'apps/web/e2e/extension/watch.spec.ts',
    ]);
    assert.ok(graph.specs.website.includes('apps/web/e2e/home.spec.ts'));
    assert.ok(!graph.specs.website.some((path) => path.includes('/release/') || path.includes('/extension/')));
  });

  it('reads the pages each spec file names, through the helpers and the modules it imports', () => {
    assert.deepEqual(visits('home.spec.ts'), ['/']);
    assert.deepEqual(visits('pricing.spec.ts'), ['/pricing']);
    assert.deepEqual(visits('console.spec.ts'), ['/product/users']);
    assert.deepEqual(visits('rate.spec.ts'), ['/rate/[…]']);
    // flows.ts's /login, and its `/(brand|dashboard)$`; the spec's own `?next=%2Fpricing`.
    assert.ok(['/login', '/brand', '/pricing'].every((path) => visits('sign-in.spec.ts').includes(path)));
    // support/brand.ts imports the brand module's table of addresses.
    assert.ok(visits('brand-tests.spec.ts').includes('/brand/tests/[…]'));
  });

  it('takes from a helper file only the paths of the helpers a spec file uses, and of what they use', () => {
    // sign-in.spec.ts calls signIn, not signOut: flows.ts's `toHaveURL(/\/$/)` (in signOut's expectHome) isn't its.
    assert.equal(visits('sign-in.spec.ts').includes('/'), false);
    assert.ok(visits('sign-out.spec.ts').includes('/'), 'signOut, through expectHome in the same file');
    assert.ok(visits('sign-out.spec.ts').includes('/login'), 'signIn, imported under another name');
  });

  it('cuts a file into its statements, or gives up when that would split a literal', () => {
    const chunks = chunksOf(
      [
        "import { a as b, type C } from './a';",
        "import * as all from './all';",
        "import fallback from './fallback';",
        "import './side';",
        "export { x } from './x';",
        "export * from './more';",
        'const { one, two: three } = make();',
        'export default function Page() {',
        "  return b('/p');",
        '}',
        'test(() => {});',
      ].join('\n'),
    );
    assert.deepEqual(
      chunks[0].bindings,
      new Map([
        ['b', { from: './a', name: 'a' }],
        ['C', { from: './a', name: 'C' }],
      ]),
    );
    assert.deepEqual(chunks[1].bindings.get('all'), { from: './all', name: '*' });
    assert.deepEqual(chunks[2].bindings.get('fallback'), { from: './fallback', name: 'default' });
    assert.deepEqual(chunks[3].sideEffects, ['./side']);
    assert.deepEqual(chunks[4].reexports, [['./x', 'x']]);
    assert.deepEqual(chunks[5].exportsAll, ['./more']);
    assert.deepEqual(chunks[6].declares, ['one', 'three']);
    assert.deepEqual(chunks[7].declares, ['Page', 'default']);
    assert.ok(chunks[7].uses.has('b'));
    assert.deepEqual(chunks[8].declares, []);
    assert.equal(chunksOf('const page = `\n/brand\n`;\nconst other = 1;'), null);
  });

  it('lists the spec files that name no page, which run for every change to the site', () => {
    assert.deepEqual(unrouted(graph), ['apps/web/e2e/headers.spec.ts']);
  });

  it('knows the handlers a page calls', () => {
    assert.deepEqual(
      [...graph.calls.get('apps/web/src/app/rate/[token]/page.tsx')],
      ['apps/web/src/app/api/rate/route.ts'],
    );
  });

  it('follows importers up to the routes', () => {
    const up = importersOf(graph, 'apps/web/src/modules/landing/ui/hero.module.css');
    for (const path of [
      'apps/web/src/modules/landing/ui/hero.tsx',
      'apps/web/src/modules/landing/ui/home.tsx',
      'apps/web/src/app/page.tsx',
      'apps/web/src/modules/landing/ui/home.test.tsx',
    ])
      assert.ok(up.has(path), path);
  });
});

describe('what a change selects', () => {
  const graph = site();
  const ALWAYS = 'headers.spec.ts';

  it('runs the spec files that visit a page a change reaches, and those that name no page', () => {
    assert.deepEqual(pick(graph, ['apps/web/src/modules/landing/ui/hero.module.css']).website, {
      whole: null,
      specs: ['headers.spec.ts', 'home.spec.ts', 'sign-out.spec.ts'],
    });
    assert.deepEqual(pick(graph, ['apps/web/src/modules/billing/ui/pricing.tsx']).website.specs, [
      ALWAYS,
      'pricing.spec.ts',
      'sign-in.spec.ts',
    ]);
  });

  it('runs every page under a layout for a change to it, and nothing outside it', () => {
    assert.deepEqual(pick(graph, ['apps/web/src/app/product/(console)/layout.tsx']).website.specs, [
      'console.spec.ts',
      ALWAYS,
    ]);
    const brand = pick(graph, ['apps/web/src/modules/brand/ui/brand-nav.tsx']).website.specs;
    assert.deepEqual(brand, ['brand-tests.spec.ts', ALWAYS, 'sign-in.spec.ts', 'sign-out.spec.ts']);
  });

  it('runs the spec files that visit a page calling a handler, for a change to the handler', () => {
    const { website } = pick(graph, ['apps/web/src/modules/brand/server/rate.ts']);
    assert.deepEqual(website.specs, [ALWAYS, 'rate.spec.ts']);
    const why = affected(graph, ['apps/web/src/modules/brand/server/rate.ts'], suitesFor).website.specs;
    assert.match(why.get('rate.spec.ts'), /visits `\/rate\/\[…\]`, which calls `\/api\/rate`/);
  });

  it("runs the window's address for a change to an intercepting route", () => {
    assert.deepEqual(pick(graph, ['apps/web/src/app/@auth/(.)login/page.tsx']).website.specs, [
      ALWAYS,
      'sign-in.spec.ts',
      'sign-out.spec.ts',
    ]);
  });

  it('runs a changed spec file, and the spec files that import a changed helper, in their own suites', () => {
    assert.deepEqual(pick(graph, ['apps/web/e2e/console.spec.ts']).website.specs, ['console.spec.ts']);
    assert.deepEqual(pick(graph, ['apps/web/e2e/support/flows.ts']).website.specs, [
      'sign-in.spec.ts',
      'sign-out.spec.ts',
    ]);
    assert.deepEqual(pick(graph, ['apps/web/e2e/support/extension.ts']), {
      website: { whole: null, specs: [] },
      extension: { whole: null, specs: ['vault.spec.ts'] },
    });
    assert.deepEqual(pick(graph, ['apps/web/e2e/extension/watch.spec.ts']).extension.specs, ['watch.spec.ts']);
  });

  it('runs both the spec files that import a module and those that visit its pages', () => {
    const { website } = pick(graph, ['apps/web/src/modules/brand/domain/routes.ts']);
    assert.deepEqual(website.specs, ['brand-tests.spec.ts', ALWAYS, 'sign-in.spec.ts', 'sign-out.spec.ts']);
    const why = affected(graph, ['apps/web/src/modules/brand/domain/routes.ts'], suitesFor).website.specs;
    assert.match(why.get('brand-tests.spec.ts'), /imports `src\/modules\/brand\/domain\/routes\.ts`/);
  });

  it('runs nothing for a unit test or a deleted spec file', () => {
    for (const path of [
      'apps/web/src/modules/landing/ui/home.test.tsx',
      'apps/web/src/app/sitemap.test.ts',
      'apps/web/e2e/gone.spec.ts',
    ])
      assert.deepEqual(
        pick(graph, [path]),
        {
          website: { whole: null, specs: [] },
          extension: { whole: null, specs: [] },
        },
        path,
      );
  });
});

describe('what runs a whole suite', () => {
  const graph = site();
  const whole = (changed, g = graph) => {
    const result = affected(g, changed, suitesFor);
    return { website: result.website.whole, extension: result.extension.whole };
  };

  it('the root layout, what it imports, and what renders beside every page', () => {
    assert.match(whole(['apps/web/src/app/layout.tsx']).website, /wraps every page/);
    assert.match(
      whole(['apps/web/src/app/globals.css']).website,
      /reaches `src\/app\/layout\.tsx`, which wraps every page/,
    );
    assert.match(whole(['apps/web/src/app/@auth/default.tsx']).website, /wraps every page/);
  });

  it('proxy.ts, instrumentation, shared/ and what it imports, and next.config', () => {
    assert.match(whole(['apps/web/src/proxy.ts']).website, /runs before every request/);
    assert.match(
      whole(['apps/web/src/instrumentation-client.ts'], site({ 'apps/web/src/instrumentation-client.ts': '' })).website,
      /every page/,
    );
    assert.match(whole(['apps/web/src/shared/ui/provider.tsx']).website, /shared by the whole site/);
    assert.match(whole(['apps/web/src/shared/config/headers.ts']).website, /shared by the whole site/);
    assert.match(whole(['apps/web/next.config.ts']).website, /Next\.js's configuration/);
    const deep = site({
      'apps/web/src/modules/x/theme.ts': 'export const t = 1;',
      'apps/web/src/shared/ui/provider.tsx': "import { t } from '@/modules/x/theme';\nexport const P = t;",
    });
    assert.match(whole(['apps/web/src/modules/x/theme.ts'], deep).website, /reaches `src\/shared\/ui\/provider\.tsx`/);
    for (const path of ['apps/web/src/proxy.ts', 'apps/web/next.config.ts'])
      assert.equal(whole([path]).extension, null, path);
  });

  it("a Playwright config and what it imports, for the config's suite", () => {
    assert.deepEqual(
      Object.keys(whole(['apps/web/playwright.config.ts'])).filter((s) => whole(['apps/web/playwright.config.ts'])[s]),
      ['website'],
    );
    assert.match(whole(['apps/web/e2e/support/site-env.ts']).website, /website suite's configuration/);
    assert.equal(whole(['apps/web/e2e/support/site-env.ts']).extension, null);
    const both = whole(['apps/web/e2e/support/browsers.ts']);
    assert.match(both.website, /website suite's configuration/);
    assert.match(both.extension, /extension suite's configuration/);
    assert.match(whole(['apps/web/playwright.extension.config.ts']).extension, /extension suite's configuration/);
  });

  it('a source file that reads the environment', () => {
    assert.match(whole(['apps/web/src/modules/brand/server/flag.ts']).website, /reads the environment/);
    // Not a document that mentions it in a string (technical-doc-source.ts holds docs/TECHNICAL.md).
    const prose = site({
      'apps/web/src/modules/brand/ui/test-page.tsx': "export const TestPage = () => 'reads process.env';",
    });
    assert.equal(whole(['apps/web/src/modules/brand/ui/test-page.tsx'], prose).website, null);
  });

  it('any change under src/ while a file there loads a module by a computed name', () => {
    const opaque = site({
      'apps/web/src/modules/i18n/load.ts': 'export const load = (lang) => import(`./locales/${lang}`);',
    });
    assert.match(
      whole(['apps/web/src/modules/billing/ui/pricing.tsx'], opaque).website,
      /`src\/modules\/i18n\/load\.ts` loads a module by a name it computes/,
    );
  });

  it('a file that reaches no page and no spec file, or that the graph has no text for', () => {
    assert.match(whole(['apps/web/src/modules/orphan/unused.ts']).website, /reaches no page and no spec file/);
    assert.match(whole(['apps/web/e2e/release/smoke.spec.ts']).website, /reaches no page and no spec file/);
    assert.match(whole(['apps/web/public/screens/overview.png']).website, /not code the graph reads/);
    assert.match(whole(['apps/web/src/modules/gone.ts']).website, /not code the graph reads/);
    const fixture = whole(['apps/web/e2e/fixtures/x/graphql/UserTweets.json']);
    assert.ok(fixture.website && fixture.extension, 'a fixture both suites may read');
  });

  it('a file outside apps/web, by the suites it touches', () => {
    const extension = whole(['apps/extension/src/background/sw.ts']);
    assert.equal(extension.website, null);
    assert.match(extension.extension, /outside the website's graph/);
    for (const path of [
      'packages/bridge/src/index.ts',
      'supabase/config.toml',
      'package-lock.json',
      '.github/workflows/ci.yml',
      'tooling/ci-changes-lib.mjs',
    ]) {
      const both = whole([path]);
      assert.ok(both.website && both.extension, path);
    }
  });

  it('the first reason, when several files run a suite whole', () => {
    assert.match(whole(['apps/web/src/proxy.ts', 'apps/web/next.config.ts']).website, /proxy\.ts/);
  });
});

describe('this repository', () => {
  const graph = buildGraph(readWebTree(ROOT));

  it("lists the same spec files as the parts' tooling/e2e-shards-lib.mjs", () => {
    for (const suite of Object.keys(SPEC_DIRS))
      assert.deepEqual(
        graph.specs[suite].map((path) => path.slice(SPEC_DIRS[suite].dir.length)),
        specFiles(suite, join(ROOT, 'apps/web')),
        suite,
      );
  });

  it('loads no module by a computed name (else every change under src/ would run the whole suite)', () => {
    assert.deepEqual(graph.computed, []);
  });

  it('places the home page, the brand book and the console, and every spec file of the website names a page', () => {
    const pages = [...graph.entries.values()]
      .filter((entry) => entry.kind === 'page')
      .map((e) => routePath(e.segments));
    // The brand book's pages sit in the `(brand)` route group at the site's top level since #765: `/book`, `/cloud`.
    for (const page of ['/', '/book', '/cloud', '/journey', '/product/users']) assert.ok(pages.includes(page), page);
    assert.ok(!pages.some((page) => page === '/brand' || page.startsWith('/brand/')), 'no page under /brand');
    // realtime.spec.ts talks to Supabase's realtime alone; security-txt.spec.ts reads a file of public/. A new spec file
    // that names no page runs for every change to the site: name its pages, or add it here with the reason.
    assert.deepEqual(unrouted(graph), ['apps/web/e2e/realtime.spec.ts', 'apps/web/e2e/security-txt.spec.ts']);
  });
});
