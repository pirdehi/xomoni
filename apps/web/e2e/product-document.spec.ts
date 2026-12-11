import {
  addProductDocument,
  createConfirmedUser,
  makeSuperadmin,
  publishProductDocument,
  unpublishProductDocument,
} from './support/admin';
import { PASSWORD, uniqueEmail, signInToDashboard } from './support/flows';
import { expect, test } from './support/test';

// The product document at /product/document (ADR-0048), public by link in Persian and English since ADR-0049: anyone
// reads the newest published version of each language, while its stored versions (?v=) and its versions page at
// /product/documents stay a super-admin's, as does the rest of the console (#516). The page runs in a sandbox under its
// own Content-Security-Policy, so its scripts can't reach the site's cookies. Versions are seeded with the local
// stack's service-role key, as the maintainer would with SQL.

// One test at a time, in order (#651): each reads "the newest version" of the one public document, which the others
// change by adding versions, and one takes the English one off the page for a moment.
test.describe.configure({ mode: 'default' });

/**
 * A page in one language, with the links a real document carries to switch language (relative, so they stay in the
 * sandboxed tab), and a script that records whether it can read the site's cookies.
 */
const page = (heading: string, lang: 'fa' | 'en' = 'fa') =>
  `<!doctype html><html lang="${lang}" dir="${lang === 'fa' ? 'rtl' : 'ltr'}"><head><title>${heading}</title></head>` +
  `<body><h1>${heading}</h1><nav><a href="?lang=en">English</a> <a href="?lang=fa">فارسی</a></nav>` +
  `<script>try { document.body.dataset.cookies = String(document.cookie.length); } catch (e) { document.body.dataset.cookies = 'blocked'; }</script>` +
  `</body></html>`;

/** Stores a fresh version in each language, the newest of each, and returns their titles. */
async function seedBoth(label: string): Promise<{ persian: string; english: string }> {
  const stamp = `${Date.now()}`;
  const persian = `سند ${label} ${stamp}`;
  const english = `Document ${label} ${stamp}`;
  await addProductDocument(null, persian, page(persian, 'fa'), 'product');
  await addProductDocument(null, english, page(english, 'en'), 'product-en');
  return { persian, english };
}

test('a signed-out visitor reads the document in English and Persian, switching by its own links, with no versions link', async ({
  page: tab,
}) => {
  const { persian, english } = await seedBoth('switch');

  const response = await tab.goto('/product/document?lang=en');
  expect(response?.status()).toBe(200);
  // No sign-in on the way.
  await expect(tab).toHaveURL(/\/product\/document\?lang=en$/);
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain('sandbox allow-scripts allow-popups');
  expect(headers['content-security-policy']).not.toContain('allow-same-origin');
  expect(headers['cache-control']).toContain('no-store');
  expect(headers['x-robots-tag']).toBe('noindex, nofollow');
  expect(headers['vary']).toContain('Accept-Language');
  expect(headers['content-language']).toBe('en');
  await expect(tab.getByRole('heading', { name: english })).toBeVisible();
  // The document's own script ran, in an opaque origin: reading the site's cookies throws.
  await expect(tab.locator('body')).toHaveAttribute('data-cookies', 'blocked');
  await expect(tab.getByRole('link', { name: 'Versions' })).toHaveCount(0);

  // The document's relative links work inside the sandbox, in the same tab.
  await tab.getByRole('link', { name: 'فارسی' }).click();
  await expect(tab).toHaveURL(/\/product\/document\?lang=fa$/);
  await expect(tab.getByRole('heading', { name: persian })).toBeVisible();
  await expect(tab.getByRole('link', { name: 'Versions' })).toHaveCount(0);
  await tab.getByRole('link', { name: 'English' }).click();
  await expect(tab).toHaveURL(/\/product\/document\?lang=en$/);
  await expect(tab.getByRole('heading', { name: english })).toBeVisible();
  expect(tab.context().pages()).toHaveLength(1);
});

test('without ?lang= the browser’s language decides, and an invalid one counts as none', async ({
  page: tab,
  browser,
}) => {
  const { persian, english } = await seedBoth('accept');

  // Playwright's browser asks for en-US.
  await tab.goto('/product/document');
  await expect(tab.getByRole('heading', { name: english })).toBeVisible();

  // A browser set to Persian. Its locale sets Accept-Language in Chrome and Edge alike; an extra header set on the
  // page is overridden by Edge's own language list.
  const persianBrowser = await browser.newContext({ locale: 'fa-IR' });
  try {
    const fa = await persianBrowser.newPage();
    const response = await fa.goto('/product/document');
    expect(response?.headers()['content-language']).toBe('fa');
    await expect(fa.getByRole('heading', { name: persian })).toBeVisible();
    await fa.goto('/product/document?lang=xx');
    await expect(fa.getByRole('heading', { name: persian })).toBeVisible();
    // ?lang= wins over the browser.
    await fa.goto('/product/document?lang=en');
    await expect(fa.getByRole('heading', { name: english })).toBeVisible();
  } finally {
    await persianBrowser.close();
  }
});

test('a language the maintainer unpublished falls back to the other one, and comes back once published', async ({
  page: tab,
}) => {
  const { persian, english } = await seedBoth('fallback');

  await unpublishProductDocument('product-en');
  try {
    const response = await tab.goto('/product/document?lang=en');
    expect(response?.status()).toBe(200);
    expect(response?.headers()['content-language']).toBe('fa');
    await expect(tab.getByRole('heading', { name: persian })).toBeVisible();
    await expect(tab.getByRole('heading', { name: english })).toHaveCount(0);
  } finally {
    await publishProductDocument('product-en');
  }

  await tab.goto('/product/document?lang=en');
  await expect(tab.getByRole('heading', { name: english })).toBeVisible();
});

test('?v= stays a super-admin’s: a visitor is sent to sign in, an ordinary account gets a plain 404', async ({
  page: tab,
}) => {
  const older = `Older ${Date.now()}`;
  const olderId = await addProductDocument(null, older, page(older, 'en'), 'product-en');
  const { english } = await seedBoth('versions');

  await tab.goto(`/product/document?v=${olderId}`);
  await expect(tab).toHaveURL(new RegExp(`/product/login\\?next=%2Fproduct%2Fdocument%3Fv%3D${olderId}$`));

  const email = uniqueEmail('product-stranger');
  await createConfirmedUser(email, PASSWORD);
  await signInToDashboard(tab, email, PASSWORD);

  for (const query of [`?v=${olderId}`, '?v=abc', `?v=${olderId}&lang=en`]) {
    const response = await tab.goto(`/product/document${query}`);
    expect(response?.status(), query).toBe(404);
    await expect(tab.getByText('This page could not be found.'), query).toBeVisible();
    await expect(tab.getByRole('heading', { name: older }), query).toHaveCount(0);
  }

  // Signed in, they get the public page like anyone: the newest published version, no versions link.
  const document = await tab.goto('/product/document?lang=en');
  expect(document?.status()).toBe(200);
  await expect(tab.getByRole('heading', { name: english })).toBeVisible();
  await expect(tab.getByRole('link', { name: 'Versions' })).toHaveCount(0);

  // The versions page is a console page: the proxy answers anyone but a super-admin with a real 404 (#516).
  const versions = await tab.goto('/product/documents');
  expect(versions?.status()).toBe(404);
  await expect(tab.getByText('This page could not be found.')).toBeVisible();
  await expect(tab.getByRole('heading', { name: 'Product document' })).toHaveCount(0);
});

test('every console page but the document still sends a signed-out visitor to the console’s sign-in', async ({
  page: tab,
}) => {
  for (const path of ['/product', '/product/users', '/product/documents', '/product/roadmap', '/product/audit']) {
    await tab.goto(path);
    await expect(tab, path).toHaveURL(
      (url) => url.pathname === '/product/login' && url.searchParams.get('next') === path,
    );
  }
});

test('a super-admin reads the newest version sandboxed, uploads one in English and opens the older one', async ({
  page: tab,
  browser,
}) => {
  const email = uniqueEmail('product-admin');
  const userId = await createConfirmedUser(email, PASSWORD);
  await makeSuperadmin(userId);
  const first = `Brand engine ${Date.now()}`;
  const firstId = await addProductDocument(userId, first, page(first, 'en'), 'product-en');
  await signInToDashboard(tab, email, PASSWORD);

  const response = await tab.goto('/product/document?lang=en');
  expect(response?.status()).toBe(200);
  const headers = response?.headers() ?? {};
  expect(headers['content-security-policy']).toContain('sandbox allow-scripts allow-popups');
  expect(headers['content-security-policy']).not.toContain('allow-same-origin');
  expect(headers['cache-control']).toContain('no-store');
  expect(headers['x-robots-tag']).toBe('noindex, nofollow');
  await expect(tab.getByRole('heading', { name: first })).toBeVisible();
  await expect(tab.locator('body')).toHaveAttribute('data-cookies', 'blocked');

  await tab.getByRole('link', { name: 'Versions' }).click();
  await expect(tab).toHaveURL(/\/product\/documents$/);
  // In the console, with its sidebar, saying what is public.
  await expect(tab.getByRole('navigation', { name: 'Console' })).toBeVisible();
  await expect(tab.getByRole('region', { name: 'Public addresses' })).toContainText('/product/document?lang=fa');
  await expect(tab.getByRole('region', { name: 'Public addresses' })).toContainText('/product/document?lang=en');
  const englishVersions = tab.getByRole('table', { name: 'English' });
  await expect(englishVersions.getByRole('row', { name: first })).toContainText('current');

  const second = `${first} (second)`;
  await tab.getByRole('radio', { name: 'English' }).check();
  await tab.getByRole('textbox', { name: /Title/ }).fill(second);
  await tab.getByLabel('HTML file').setInputFiles({
    name: 'brand-engine.html',
    mimeType: 'text/html',
    buffer: Buffer.from(page(second, 'en')),
  });
  await tab.getByRole('button', { name: 'Save version' }).click();
  await expect(tab.getByRole('status')).toContainText(`Saved “${second}” as the current English version.`);
  await expect(englishVersions.getByRole('row', { name: second })).toContainText('current');

  await tab.goto('/product/document?lang=en');
  await expect(tab.getByRole('heading', { name: second })).toBeVisible();
  await expect(tab.getByRole('link', { name: 'Versions' })).toBeVisible();
  await tab.goto(`/product/document?v=${firstId}`);
  await expect(tab.getByRole('heading', { name: first, exact: true })).toBeVisible();

  // The upload is public at once: a visitor who isn't signed in reads it, without the versions link.
  const visitor = await browser.newContext();
  try {
    const visitorTab = await visitor.newPage();
    await visitorTab.goto('/product/document?lang=en');
    await expect(visitorTab.getByRole('heading', { name: second })).toBeVisible();
    await expect(visitorTab.getByRole('link', { name: 'Versions' })).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});
