import { describe, expect, it } from 'vitest';
import {
  ADD_PROBLEM_MESSAGES,
  checkDocument,
  chooseLanguage,
  DEFAULT_LANGUAGE,
  documentPath,
  DOCUMENT_LANGUAGES,
  LANGUAGE_NAMES,
  languageOfSlug,
  LINK_SCRIPT,
  MANAGE_LINK,
  MANAGE_PATH,
  MAX_DOCUMENT_BYTES,
  MAX_TITLE_LENGTH,
  otherLanguage,
  parseLanguage,
  preferredLanguage,
  prepareDocumentHtml,
  PRODUCT_DOCUMENT_SLUGS,
  PRODUCT_PATH,
  versionPath,
} from './document';

const page = '<!doctype html><html><head><title>t</title></head><body><p>hi</p></body></html>';

describe('checkDocument', () => {
  it('accepts an HTML page with a title', () => {
    expect(checkDocument({ title: 'Brand engine', html: page })).toBeNull();
  });

  it('accepts a page that only has a body tag', () => {
    expect(checkDocument({ title: 'x', html: '<body class="a">hi</body>' })).toBeNull();
  });

  it('refuses an empty or blank title, and one that is too long', () => {
    expect(checkDocument({ title: '', html: page })).toBe('bad-title');
    expect(checkDocument({ title: '   ', html: page })).toBe('bad-title');
    expect(checkDocument({ title: 'x'.repeat(MAX_TITLE_LENGTH + 1), html: page })).toBe('bad-title');
    expect(checkDocument({ title: 'x'.repeat(MAX_TITLE_LENGTH), html: page })).toBeNull();
  });

  it('refuses an empty page', () => {
    expect(checkDocument({ title: 'x', html: '  \n ' })).toBe('empty');
  });

  it('refuses a page over the size limit, counted in bytes, not characters', () => {
    const persian = 'س'; // two bytes in UTF-8
    const body = persian.repeat(Math.ceil(MAX_DOCUMENT_BYTES / 2) + 10);
    expect(body.length).toBeLessThan(MAX_DOCUMENT_BYTES);
    expect(checkDocument({ title: 'x', html: `<body>${body}</body>` })).toBe('too-large');
  });

  it('refuses text that is not an HTML page', () => {
    expect(checkDocument({ title: 'x', html: '# Markdown title' })).toBe('not-html');
    expect(checkDocument({ title: 'x', html: '<bodyguard>' })).toBe('not-html');
  });
});

describe('prepareDocumentHtml', () => {
  const admin = { manageLink: true };
  const visitor = { manageLink: false };

  it('puts the versions link and the link script just before the last </body> for a super-admin', () => {
    const out = prepareDocumentHtml(page, admin);
    expect(out).toContain(`${MANAGE_LINK}\n${LINK_SCRIPT}\n</body>`);
    expect(out.indexOf(LINK_SCRIPT)).toBeGreaterThan(out.indexOf('<p>hi</p>'));
    expect(MANAGE_LINK).toContain(`href="${MANAGE_PATH}"`);
    expect(MANAGE_PATH).toBe('/product/documents');
  });

  it('gives a public visitor the link script but never the versions link (ADR-0049)', () => {
    const out = prepareDocumentHtml(page, visitor);
    expect(out).toContain(`<p>hi</p>${LINK_SCRIPT}\n</body>`);
    expect(out).not.toContain(MANAGE_LINK);
    expect(out).not.toContain(MANAGE_PATH);
    expect(out).not.toContain('Versions');
  });

  it('opens only links to other sites in a new tab, so links inside the document keep working', () => {
    expect(LINK_SCRIPT).toContain('/^https?:/i');
    expect(LINK_SCRIPT).toContain('noopener noreferrer');
  });

  it('uses the last </body> when the text mentions another one earlier', () => {
    const html = '<!doctype html><body><code>&lt;/body&gt; </body></code></body>';
    const out = prepareDocumentHtml(html, admin);
    expect(out.endsWith(`${LINK_SCRIPT}\n</body>`)).toBe(true);
    expect(out.match(/Versions<\/a>/g)).toHaveLength(1);
  });

  it('adds a doctype only when the page has none', () => {
    expect(prepareDocumentHtml(page, admin).match(/<!doctype html>/gi)).toHaveLength(1);
    expect(prepareDocumentHtml('<body>x</body>', visitor).startsWith('<!doctype html>\n')).toBe(true);
  });

  it('appends the script when there is no </body>', () => {
    expect(prepareDocumentHtml('<html><body>x', admin).endsWith(`${LINK_SCRIPT}\n`)).toBe(true);
    expect(prepareDocumentHtml('<html><body>x', visitor)).toBe(`<!doctype html>\n<html><body>x\n${LINK_SCRIPT}\n`);
  });
});

describe('the two languages (ADR-0049)', () => {
  it('keeps Persian under the slug it always had and English under its own', () => {
    expect(PRODUCT_DOCUMENT_SLUGS).toEqual({ fa: 'product', en: 'product-en' });
    expect(DOCUMENT_LANGUAGES).toEqual(['fa', 'en']);
    expect(LANGUAGE_NAMES).toEqual({ fa: 'Persian', en: 'English' });
    expect(DEFAULT_LANGUAGE).toBe('en');
  });

  it('names each language’s public address and each version’s', () => {
    expect(PRODUCT_PATH).toBe('/product/document');
    expect(documentPath('fa')).toBe('/product/document?lang=fa');
    expect(documentPath('en')).toBe('/product/document?lang=en');
    expect(versionPath(12)).toBe('/product/document?v=12');
  });

  it('falls back from one language to the other', () => {
    expect(otherLanguage('fa')).toBe('en');
    expect(otherLanguage('en')).toBe('fa');
  });

  it('reads ?lang= as exactly fa or en, and anything else as missing', () => {
    expect(parseLanguage('fa')).toBe('fa');
    expect(parseLanguage('en')).toBe('en');
    for (const bad of [null, undefined, '', 'FA', 'fa-IR', 'de', ' en', 'en ', 'fa,en', '<script>']) {
      expect(parseLanguage(bad)).toBeNull();
    }
  });

  it('maps a slug back to its language, and nothing else', () => {
    expect(languageOfSlug('product')).toBe('fa');
    expect(languageOfSlug('product-en')).toBe('en');
    expect(languageOfSlug('product-draft')).toBeNull();
    expect(languageOfSlug('')).toBeNull();
  });
});

describe('preferredLanguage', () => {
  it.each([
    ['fa', 'fa'],
    ['fa-IR', 'fa'],
    ['FA-ir,en;q=0.5', 'fa'],
    ['fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7', 'fa'],
    ['de-DE,fa;q=0.8,en;q=0.7', 'fa'],
    ['en;q=0.5, fa;q=0.6', 'fa'],
    ['fa, en', 'fa'],
  ])('serves Persian to a browser that prefers it: %s', (header, expected) => {
    expect(preferredLanguage(header)).toBe(expected);
  });

  it.each([
    ['en-US,en;q=0.9', 'en'],
    ['en, fa', 'en'],
    ['fa;q=0.5, en;q=0.9', 'en'],
    ['de-DE,de;q=0.9', 'en'],
    ['*', 'en'],
    ['fa;q=0', 'en'],
    ['fa;q=0.000', 'en'],
    ['fa;q=2', 'en'],
    ['fa;q=abc', 'en'],
    ['fa;q=', 'en'],
    ['farsi', 'en'],
    ['', 'en'],
    [',,,;;;', 'en'],
  ])('serves English otherwise: %s', (header, expected) => {
    expect(preferredLanguage(header)).toBe(expected);
  });

  it('serves English without the header', () => {
    expect(preferredLanguage(null)).toBe('en');
    expect(preferredLanguage(undefined)).toBe('en');
  });

  it('keeps a malformed weight of one range from hiding a good one', () => {
    expect(preferredLanguage('en;q=abc, fa;q=0.4')).toBe('fa');
  });

  it('handles a very long header in linear time', () => {
    const header = `${'de;q=0.1,'.repeat(5000)}fa;q=0.2`;
    expect(preferredLanguage(header)).toBe('fa');
  });
});

describe('chooseLanguage', () => {
  it('follows ?lang= first, whatever the browser prefers', () => {
    expect(chooseLanguage('fa', 'en-US,en')).toBe('fa');
    expect(chooseLanguage('en', 'fa-IR,fa')).toBe('en');
  });

  it('treats a missing or invalid ?lang= as none, and asks the browser', () => {
    expect(chooseLanguage(null, 'fa-IR')).toBe('fa');
    expect(chooseLanguage('xx', 'fa-IR')).toBe('fa');
    expect(chooseLanguage('', 'en')).toBe('en');
    expect(chooseLanguage('xx', null)).toBe('en');
  });
});

describe('ADD_PROBLEM_MESSAGES', () => {
  it('asks for a language when the form sent another', () => {
    expect(ADD_PROBLEM_MESSAGES['bad-language']).toBe('Choose the version’s language: Persian or English.');
  });
});
