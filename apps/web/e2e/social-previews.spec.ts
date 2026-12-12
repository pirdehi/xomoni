import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { APIRequestContext, APIResponse, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { createConfirmedUser } from './support/admin';
import { PASSWORD, signInToDashboard, uniqueEmail } from './support/flows';
import { expect, test } from './support/test';

// Social link previews (#513): what LinkedIn, Facebook, X, WhatsApp, Telegram, Slack, Discord, iMessage, Bluesky and
// Mastodon read when a link to xomoni.com is shared. Its user scenarios: docs/scenarios/513-social-previews.md. The
// apps read the server's HTML as it comes, without running JavaScript, so most tests read it the same way.

const SITE = 'https://xomoni.com';

/** The user agents of the apps that fetch a shared link. */
const CRAWLERS = {
  linkedin: 'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)',
  facebook: 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  x: 'Twitterbot/1.0',
  slack: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
  discord: 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
  whatsapp: 'WhatsApp/2.23.20.0 A',
  telegram: 'TelegramBot (like TwitterBot)',
  imessage:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0',
  bluesky: 'Mozilla/5.0 (compatible; Bluesky Cardyb/1.1; +mailto:support@bsky.app)',
  mastodon: 'http.rb/5.1.1 (Mastodon/4.3.0; +https://mastodon.social/)',
} as const;

/** Every public page a person may share: its own title, and the card it shows (its own, or the site's). */
const PUBLIC_PAGES = [
  { path: '/', title: 'Xomoni — Your Brand Management System', card: '/opengraph-image' },
  { path: '/install', title: 'Install · Xomoni', card: '/install/opengraph-image' },
  { path: '/risks', title: 'Risks · Xomoni', card: '/risks/opengraph-image' },
  { path: '/privacy', title: 'Privacy Policy · Xomoni', card: '/privacy/opengraph-image' },
  { path: '/terms', title: 'Terms of Use · Xomoni', card: '/terms/opengraph-image' },
  // The services' hub and its four services (#638, Discovery since #688): a card each.
  { path: '/services', title: 'Services · Xomoni', card: '/services/opengraph-image' },
  {
    path: '/services/discovery',
    title: 'Discovery: five tests to know yourself first · Xomoni',
    card: '/services/discovery/opengraph-image',
  },
  { path: '/services/brand-book', title: 'Brand book · Xomoni', card: '/services/brand-book/opengraph-image' },
  {
    path: '/services/footprint',
    title: 'Footprint: your digital past, in line with who you are · Xomoni',
    card: '/services/footprint/opengraph-image',
  },
  {
    path: '/services/planning',
    title: 'Planning: your media strategy for LinkedIn and X · Xomoni',
    card: '/services/planning/opengraph-image',
  },
  { path: '/login', title: 'Sign in · Xomoni', card: '/opengraph-image' },
  { path: '/signup', title: 'Create an account · Xomoni', card: '/opengraph-image' },
  { path: '/forgot-password', title: 'Reset your password · Xomoni', card: '/opengraph-image' },
  { path: '/algorithm', title: 'X’s ranking code, month by month · Xomoni', card: '/opengraph-image' },
  // Resources (#688), with the site's card while it has nothing of its own to show.
  { path: '/resources', title: 'Resources · Xomoni', card: '/opengraph-image' },
  // A made-up digest of the tests' build (#430), and the pages for paid plans, which the tests' build shows (#420).
  { path: '/algorithm/2000-01', title: 'X’s ranking code: 2000-01 · Xomoni', card: '/opengraph-image' },
  { path: '/pricing', title: 'Plans · Xomoni', card: '/opengraph-image' },
  { path: '/terms-of-sale', title: 'Terms of Sale · Xomoni', card: '/opengraph-image' },
  { path: '/refunds', title: 'Refund Policy · Xomoni', card: '/opengraph-image' },
] as const;

/** The pages with a card of their own. */
const OWN_CARDS = PUBLIC_PAGES.filter((page) => page.card === `${page.path === '/' ? '' : page.path}/opengraph-image`);

/**
 * The signed-in pages: the dashboard, one of its places, the account and billing, and the brand book's roadmap and its
 * start (#565, #541), which the tests' build switches on.
 */
const SIGNED_IN = ['/dashboard', '/dashboard/audience', '/account', '/account/billing', '/brand', '/brand/start'];

/** A page's address on xomoni.com, as its canonical address and og:url name it. */
const address = (path: string) => (path === '/' ? SITE : `${SITE}${path}`);

/** Undoes the escapes React writes in attribute values. */
const unescape = (value: string) =>
  value
    .replaceAll('&quot;', '"')
    .replaceAll('&#x27;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');

/** A page's preview as an app reads it: the `<meta>` and `<link>` tags of its `<head>`. */
interface Preview {
  status: number;
  html: string;
  /** `<meta>` by `property` or `name`; the first of each. */
  meta: Map<string, string>;
  /** Every `<meta>` key, in order, to find repeats and forbidden ones. */
  metaKeys: string[];
  canonical: string | undefined;
}

/** Reads the preview tags in `html`'s head (or the whole document, for a page whose metadata streams). */
function previewOf(status: number, html: string, scope: 'head' | 'document' = 'head'): Preview {
  const end = html.indexOf('</head>');
  const part = scope === 'head' && end >= 0 ? html.slice(0, end) : html;
  const meta = new Map<string, string>();
  const metaKeys: string[] = [];
  let canonical: string | undefined;
  for (const [, tag, body] of part.matchAll(/<(meta|link)\s([^>]*)>/g)) {
    const attrs = new Map([...body!.matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k!, unescape(v!)]));
    if (tag === 'meta') {
      const key = attrs.get('property') ?? attrs.get('name');
      if (key === undefined) continue;
      metaKeys.push(key);
      if (!meta.has(key)) meta.set(key, attrs.get('content') ?? '');
    } else if (attrs.get('rel') === 'canonical') canonical = attrs.get('href');
  }
  return { status, html, meta, metaKeys, canonical };
}

/** Fetches `path` as the app with user agent `agent` does: the server's HTML, no JavaScript, no redirect followed. */
async function fetchPreview(
  request: APIRequestContext,
  path: string,
  agent: string = CRAWLERS.linkedin,
  scope: 'head' | 'document' = 'head',
): Promise<Preview> {
  const response = await request.get(path, { headers: { 'user-agent': agent }, maxRedirects: 0 });
  return previewOf(response.status(), await response.text(), scope);
}

/** A PNG's width and height, from its header. */
function pngSize(bytes: Buffer) {
  expect(bytes.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/** Fetches a card by its address on xomoni.com, from the site under test, as an app with `agent` does. */
async function fetchCard(request: APIRequestContext, url: string, agent: string = CRAWLERS.linkedin) {
  const { pathname, search } = new URL(url);
  return request.get(`${pathname}${search}`, { headers: { 'user-agent': agent } });
}

/** Fails unless `response` is a share card as every app takes it. */
async function expectCard(response: APIResponse, label: string) {
  expect(response.status(), label).toBe(200);
  const headers = response.headers();
  expect(headers['content-type'], label).toBe('image/png');
  expect(headers['cross-origin-resource-policy'], label).toBe('cross-origin');
  expect(headers['set-cookie'], label).toBeUndefined();
  const bytes = await response.body();
  // WhatsApp drops a preview image over about 300 KB.
  expect(bytes.byteLength, label).toBeLessThan(300 * 1024);
  expect(pngSize(bytes), label).toEqual({ width: 1200, height: 630 });
  return bytes;
}

/** Fails unless `preview` is `page`'s own, as LinkedIn and Facebook need it. */
function expectOwnPreview(preview: Preview, page: (typeof PUBLIC_PAGES)[number], label: string) {
  expect(preview.status, label).toBe(200);
  expect(preview.meta.get('og:url'), label).toBe(address(page.path));
  expect(preview.canonical, label).toBe(address(page.path));
  expect(preview.meta.get('og:title'), label).toBe(page.title);
  expect(preview.html, label).toContain(`<title>${page.title}</title>`);
  const description = preview.meta.get('description');
  expect(description?.length, label).toBeGreaterThan(40);
  expect(preview.meta.get('og:description'), label).toBe(description);
  expect(preview.meta.get('og:site_name'), label).toBe('Xomoni');
  expect(preview.meta.get('og:type'), label).toBe('website');
  expect(preview.meta.get('og:locale'), label).toBe('en_US');
  const image = preview.meta.get('og:image') ?? '';
  expect(new URL(image).protocol, label).toBe('https:');
  expect(new URL(image).pathname, label).toBe(page.card);
  expect(new URL(image).origin, label).toBe(SITE);
  expect(preview.meta.get('og:image:width'), label).toBe('1200');
  expect(preview.meta.get('og:image:height'), label).toBe('630');
  expect(preview.meta.get('og:image:type'), label).toBe('image/png');
  expect(preview.meta.get('twitter:card'), label).toBe('summary_large_image');
  expect(preview.meta.get('twitter:image'), label).toBe(image);
  expect(preview.meta.get('robots'), label).toBeUndefined();
}

/** The `<link rel="canonical">` and `og:url` the browser's document has now, after any navigation in the app. */
const liveAddress = (page: Page) =>
  page.evaluate(() => ({
    canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
    url: document.querySelector('meta[property="og:url"]')?.getAttribute('content') ?? null,
  }));

test.describe('social link previews (#513)', { tag: '@task-513' }, () => {
  test('S513-01 LinkedIn finds each public page’s own address, title, description and card', async ({ request }) => {
    for (const page of PUBLIC_PAGES)
      expectOwnPreview(await fetchPreview(request, page.path, CRAWLERS.linkedin), page, page.path);
  });

  test('S513-02 Facebook finds the same, and no page reuses the home page’s description', async ({ request }) => {
    const home = await fetchPreview(request, '/', CRAWLERS.facebook);
    for (const page of PUBLIC_PAGES) {
      const preview = await fetchPreview(request, page.path, CRAWLERS.facebook);
      expectOwnPreview(preview, page, page.path);
      if (page.path !== '/') expect(preview.meta.get('description'), page.path).not.toBe(home.meta.get('description'));
    }
  });

  test('S513-03 each card is a 1200 × 630 PNG under 300 KB that any app may load', async ({ request }) => {
    const cards = new Set<string>();
    for (const page of PUBLIC_PAGES) cards.add((await fetchPreview(request, page.path)).meta.get('og:image')!);
    for (const card of cards) await expectCard(await fetchCard(request, card), card);
  });

  test('S513-04 the home page, /install, /risks, /privacy, /terms and the services each show a card of their own', async ({
    request,
  }) => {
    const bodies = new Set<string>();
    for (const page of OWN_CARDS) {
      const preview = await fetchPreview(request, page.path);
      const bytes = await expectCard(await fetchCard(request, preview.meta.get('og:image')!), page.path);
      bodies.add(bytes.toString('base64'));
    }
    expect(OWN_CARDS.map((page) => page.path)).toEqual([
      '/',
      '/install',
      '/risks',
      '/privacy',
      '/terms',
      '/services',
      '/services/discovery',
      '/services/brand-book',
      '/services/footprint',
      '/services/planning',
    ]);
    expect(bodies.size).toBe(OWN_CARDS.length);
  });

  test('S513-05 a link with tracking parameters still names the page’s own address, with no query', async ({
    request,
  }) => {
    const preview = await fetchPreview(request, '/install?utm_source=linkedin&utm_medium=social&fbclid=abc123');
    expect(preview.status).toBe(200);
    expect(preview.canonical).toBe(`${SITE}/install`);
    expect(preview.meta.get('og:url')).toBe(`${SITE}/install`);
  });

  test('S513-06 a link with a trailing slash leads to the page without it, and its card', async ({ request }) => {
    const response = await request.get('/privacy/', {
      headers: { 'user-agent': CRAWLERS.linkedin },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe('/privacy');
    expectOwnPreview(await fetchPreview(request, '/privacy'), PUBLIC_PAGES[3], '/privacy');
  });

  test('S513-07 an old share’s card address, with another version in its query, still answers the card', async ({
    request,
  }) => {
    const current = await (
      await fetchCard(request, (await fetchPreview(request, '/terms')).meta.get('og:image')!)
    ).body();
    const old = await expectCard(await fetchCard(request, `${SITE}/terms/opengraph-image?0123456789abcdef`), 'old');
    expect(old.equals(current)).toBe(true);
  });

  test('S513-08 a broken link answers 404, stays out of search engines and claims no other page', async ({
    request,
  }) => {
    for (const path of ['/no-such-page', '/install/no-such-step']) {
      const preview = await fetchPreview(request, path);
      expect(preview.status, path).toBe(404);
      expect(preview.meta.get('robots'), path).toContain('noindex');
      expect(preview.meta.get('og:url'), path).toBeUndefined();
      expect(preview.canonical, path).toBeUndefined();
    }
    for (const card of ['/services/unknown/opengraph-image', '/services/brand-book-2/opengraph-image']) {
      const response = await request.get(card, { headers: { 'user-agent': CRAWLERS.linkedin } });
      expect(response.status(), card).toBe(404);
      expect(response.headers()['content-type'] ?? '', card).not.toContain('image/png');
    }
  });

  test('S513-09 a month with no digest answers 404 with no address of its own', async ({ request }) => {
    const preview = await fetchPreview(request, '/algorithm/1999-01');
    expect(preview.status).toBe(404);
    expect(preview.meta.get('robots')).toContain('noindex');
    expect(preview.meta.get('og:url')).toBeUndefined();
    expect(preview.canonical).toBeUndefined();
  });

  test('S513-10 with Supabase unreachable, a public page’s preview is still all in its HTML', async ({ page }) => {
    // The browser can't reach Supabase; the page's preview needs nothing from it.
    const supabase = new URL(process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321');
    await page.route(
      (url) => url.host === supabase.host,
      (route) => route.abort('internetdisconnected'),
    );
    await page.goto('/install');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', `${SITE}/install`);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', `${SITE}/install`);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(image?.startsWith(`${SITE}/install/opengraph-image`), image ?? 'no og:image').toBe(true);
  });

  test('S513-11 a link to a signed-in page, opened signed out, previews the sign-in page, not the home page', async ({
    request,
  }) => {
    const response = await request.get('/dashboard', {
      headers: { 'user-agent': CRAWLERS.linkedin },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(307);
    expect(response.headers().location).toBe('/login?next=%2Fdashboard');
    const preview = await fetchPreview(request, '/login?next=%2Fdashboard');
    expect(preview.meta.get('og:url')).toBe(`${SITE}/login`);
    expect(preview.canonical).toBe(`${SITE}/login`);
  });

  test('S513-12 signed-in pages stay out of search engines and never name the home page as theirs', async ({
    page,
  }) => {
    const email = uniqueEmail('previews');
    await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    for (const path of SIGNED_IN) {
      // The person's own session: the page renders signed in, not the redirect to sign in.
      const response = await page.request.get(path, { headers: { 'user-agent': CRAWLERS.linkedin }, maxRedirects: 0 });
      const preview = previewOf(response.status(), await response.text(), 'document');
      expect(preview.status, path).toBe(200);
      expect(preview.meta.get('robots'), path).toBe('noindex, nofollow');
      expect(preview.meta.get('og:url'), path).toBeUndefined();
      expect(preview.canonical, path).toBeUndefined();
    }
  });

  test('S513-13 a card holds nobody’s data: the same bytes signed in or not, and no cookie', async ({
    page,
    request,
  }) => {
    const email = uniqueEmail('card');
    await createConfirmedUser(email, PASSWORD);
    await signInToDashboard(page, email, PASSWORD);
    for (const card of [
      '/opengraph-image',
      '/install/opengraph-image',
      '/privacy/opengraph-image',
      '/services/footprint/opengraph-image',
    ]) {
      const signedIn = await page.request.get(card);
      const visitor = await request.get(card);
      expect((await signedIn.body()).equals(await visitor.body()), card).toBe(true);
      expect(signedIn.headers()['set-cookie'], card).toBeUndefined();
      expect(signedIn.headers()['vary'] ?? '', card).not.toMatch(/cookie/i);
    }
  });

  test('S513-14 only the cards and icons may be loaded by other sites; pages and data keep to the site', async ({
    request,
  }) => {
    for (const path of ['/opengraph-image', '/terms/opengraph-image', '/favicon.ico', '/icon.png', '/apple-icon.png'])
      expect((await request.get(path)).headers()['cross-origin-resource-policy'], path).toBe('cross-origin');
    for (const path of ['/', '/install', '/privacy', '/login', '/screens/overview.png', '/robots.txt'])
      expect((await request.get(path)).headers()['cross-origin-resource-policy'], path).toBe('same-origin');
  });

  test('S513-15 no page names an X or LinkedIn account the maintainer hasn’t confirmed', async ({ request }) => {
    for (const page of PUBLIC_PAGES) {
      const preview = await fetchPreview(request, page.path);
      expect(
        preview.metaKeys.filter((key) => /^twitter:(site|creator)/.test(key)),
        page.path,
      ).toEqual([]);
    }
  });

  test('S513-16 pages kept out of search engines stay out, and claim no address', async ({ request }) => {
    for (const path of [
      '/welcome',
      '/connect',
      '/health-alert/stop',
      '/weekly-email/stop',
      '/auth/confirm',
      '/product/login',
    ]) {
      const preview = await fetchPreview(request, path);
      expect(preview.meta.get('robots'), path).toContain('noindex');
      expect(preview.meta.get('og:url'), path).toBeUndefined();
      expect(preview.canonical, path).toBeUndefined();
    }
  });

  test('S513-17 a page with no card of its own shares the site’s card, never none', async ({ request }) => {
    for (const page of PUBLIC_PAGES.filter((p) => !OWN_CARDS.includes(p))) {
      const preview = await fetchPreview(request, page.path);
      expect(new URL(preview.meta.get('og:image')!).pathname, page.path).toBe('/opengraph-image');
      expect(preview.meta.get('og:image:alt'), page.path).toMatch(/^Xomoni, Your Brand Management System/);
    }
    await expectCard(await fetchCard(request, `${SITE}/opengraph-image`), 'the site’s card');
  });

  test('S513-18 an app that sends no user agent and no cookie gets the whole preview too', async ({ request }) => {
    const preview = await fetchPreview(request, '/risks', '');
    expectOwnPreview(preview, PUBLIC_PAGES[2], '/risks');
  });

  test('S513-19 going back from /install to the home page puts the home page’s address back', async ({ page }) => {
    await page.goto('/');
    expect(await liveAddress(page)).toEqual({ canonical: SITE, url: SITE });
    await page.locator('a[href="/install"]:visible').first().click();
    await expect(page).toHaveURL(/\/install$/);
    await expect.poll(() => liveAddress(page)).toEqual({ canonical: `${SITE}/install`, url: `${SITE}/install` });
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => liveAddress(page)).toEqual({ canonical: SITE, url: SITE });
  });

  test('S513-20 going on from /privacy to /terms and back puts /privacy’s title, description and card back', async ({
    page,
  }) => {
    // The test fails on any Content-Security-Policy or Trusted Types violation (support/test.ts).
    const shared = () =>
      page.evaluate(() => ({
        title: document.title,
        description: document.querySelector('meta[property="og:description"]')?.getAttribute('content') ?? null,
        image: new URL(document.querySelector('meta[property="og:image"]')?.getAttribute('content') ?? '').pathname,
      }));
    await page.goto('/privacy');
    const privacy = await shared();
    expect(privacy).toMatchObject({ title: 'Privacy Policy · Xomoni', image: '/privacy/opengraph-image' });
    await page.locator('a[href="/terms"]:visible').first().click();
    await expect(page).toHaveURL(/\/terms$/);
    await expect.poll(shared).toMatchObject({ title: 'Terms of Use · Xomoni', image: '/terms/opengraph-image' });
    await page.goBack();
    await expect(page).toHaveURL(/\/privacy$/);
    await expect.poll(shared).toEqual(privacy);
  });

  test('S513-21 every card has a text alternative, in English like the page', async ({ request }) => {
    for (const page of PUBLIC_PAGES) {
      const preview = await fetchPreview(request, page.path);
      const alt = preview.meta.get('og:image:alt');
      expect(alt?.length, page.path).toBeGreaterThan(40);
      expect(alt, page.path).toMatch(/^Xomoni/);
      expect(preview.meta.get('twitter:image:alt'), page.path).toBe(alt);
      expect(preview.html, page.path).toMatch(/<html lang="en"/);
    }
  });

  test('S513-22 the home page, with its preview tags, has no serious accessibility violation', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  });

  test('S513-23 X, Slack, Discord, WhatsApp, Telegram, iMessage, Bluesky and Mastodon find it in the head', async ({
    request,
  }) => {
    for (const [app, agent] of Object.entries(CRAWLERS))
      for (const page of [PUBLIC_PAGES[0], PUBLIC_PAGES[1], PUBLIC_PAGES[4]])
        expectOwnPreview(await fetchPreview(request, page.path, agent), page, `${app} ${page.path}`);
  });

  test('S513-24 a page on another site shows the card, and still can’t load the site’s other pictures', async ({
    page,
    baseURL,
  }) => {
    // Another origin, as an app's web client is: a server of the test's own on 127.0.0.1, which is not localhost to
    // the browser. A real one, since Chrome lets only a page from the loopback address load from localhost.
    const site = new URL(baseURL ?? 'http://localhost:3000');
    const other = createServer((_, response) => {
      response.writeHead(200, { 'content-type': 'text/html' });
      response.end(`<!doctype html><title>Another site</title>
        <img id="card" alt="" src="${site.origin}/install/opengraph-image">
        <img id="screen" alt="" src="${site.origin}/screens/overview.png">`);
    });
    await new Promise<void>((resolve) => other.listen(0, '127.0.0.1', resolve));
    const { port } = other.address() as AddressInfo;
    try {
      await page.goto(`http://127.0.0.1:${port}/`);
      const loaded = (id: string) =>
        page.evaluate((selector) => {
          const img = document.querySelector<HTMLImageElement>(selector)!;
          return img.complete ? img.naturalWidth : -1;
        }, `#${id}`);
      await expect.poll(() => loaded('card')).toBe(1200);
      // The dashboard's screenshot keeps Cross-Origin-Resource-Policy: same-origin, so the browser refuses it here.
      await expect.poll(() => loaded('screen')).toBe(0);
    } finally {
      await new Promise((resolve) => other.close(resolve));
    }
  });

  test('S513-25 the card stays the same across visits: one address, the same bytes', async ({ page, request }) => {
    await page.goto('/privacy');
    const first = await page.locator('meta[property="og:image"]').getAttribute('content');
    await page.reload();
    expect(await page.locator('meta[property="og:image"]').getAttribute('content')).toBe(first);
    const a = await (await fetchCard(request, first!)).body();
    const b = await (await fetchCard(request, first!)).body();
    expect(a.equals(b)).toBe(true);
  });

  test('S513-26 a search engine finds the services and each service’s page in the sitemap', async ({ request }) => {
    const response = await request.get('/sitemap.xml');
    expect(response.status()).toBe(200);
    const xml = await response.text();
    for (const path of ['/services', '/services/brand-book', '/services/footprint', '/services/planning'])
      expect(xml, path).toContain(`<loc>https://xomoni.com${path}</loc>`);
    // Each listed service page answers, with its own address as its canonical.
    for (const path of ['/services', '/services/brand-book']) {
      const page = await request.get(path);
      expect(page.status(), path).toBe(200);
      expect(await page.text(), path).toContain(`<link rel="canonical" href="https://xomoni.com${path}"`);
    }
  });
});
