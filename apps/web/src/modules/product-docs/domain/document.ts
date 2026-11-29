/** One stored version of a product document: what lists and headers show, without the page itself. */
export interface ProductDocumentVersion {
  /** The version's id; versions are only ever added, never changed. */
  readonly id: number;
  /** Which document this is a version of: `product` (Persian) or `product-en` (English) for xomoni.com/product/document. */
  readonly slug: string;
  /** The title shown above the document and in its version list. */
  readonly title: string;
  /** When this version was stored (ISO 8601). */
  readonly createdAt: string;
}

/** A stored version together with the HTML page it carries. */
export interface ProductDocument extends ProductDocumentVersion {
  /** The whole page, with its own styles and scripts; served sandboxed, with its own Content-Security-Policy. */
  readonly html: string;
}

/** A language the product document is written in: Persian or English (ADR-0049). */
export type DocumentLanguage = 'fa' | 'en';

/** The product document's languages, Persian first, the order the console lists them in. */
export const DOCUMENT_LANGUAGES: readonly DocumentLanguage[] = ['fa', 'en'];

/**
 * Each language's document in `public.product_documents`: `product` holds the Persian versions (the slug of ADR-0048,
 * whose versions were Persian), `product-en` the English ones. Both are listed in `public.product_document_publications`,
 * so their newest versions are public.
 */
export const PRODUCT_DOCUMENT_SLUGS: Readonly<Record<DocumentLanguage, string>> = { fa: 'product', en: 'product-en' };

/** Each language's name, as the console shows it. */
export const LANGUAGE_NAMES: Readonly<Record<DocumentLanguage, string>> = { fa: 'Persian', en: 'English' };

/** The language served when neither the address nor the browser asks for Persian. */
export const DEFAULT_LANGUAGE: DocumentLanguage = 'en';

/** Where the product document is served: xomoni.com/product/document, public since ADR-0049, linked from the console. */
export const PRODUCT_PATH = '/product/document';

/** The document's public address in one language, e.g. `/product/document?lang=fa`: the link to share. */
export function documentPath(language: DocumentLanguage): string {
  return `${PRODUCT_PATH}?lang=${language}`;
}

/** The address of one stored version, e.g. `/product/document?v=12`: for a super-admin only, a 404 for anyone else. */
export function versionPath(id: number): string {
  return `${PRODUCT_PATH}?v=${id}`;
}

/** The other of the two languages: where the document falls back to when one has no version yet. */
export function otherLanguage(language: DocumentLanguage): DocumentLanguage {
  return language === 'fa' ? 'en' : 'fa';
}

/** A `?lang=` value as a language: exactly `fa` or `en`; anything else, or none, is null, as if it were missing. */
export function parseLanguage(raw: string | null | undefined): DocumentLanguage | null {
  return raw === 'fa' || raw === 'en' ? raw : null;
}

/** The language whose document a slug holds, or null for a slug that isn't one of {@link PRODUCT_DOCUMENT_SLUGS}. */
export function languageOfSlug(slug: string): DocumentLanguage | null {
  return DOCUMENT_LANGUAGES.find((language) => PRODUCT_DOCUMENT_SLUGS[language] === slug) ?? null;
}

/** One entry of an `Accept-Language` header's weight (`q=0.8`), or null when it is malformed. */
function weightOf(params: readonly string[]): number | null {
  const q = params.map((param) => param.trim()).find((param) => /^q=/i.test(param));
  if (q === undefined) return 1;
  const value = q.slice(2);
  return /^(0(\.\d{0,3})?|1(\.0{0,3})?)$/.test(value) ? Number(value) : null;
}

/**
 * The language a browser prefers of the two, from its `Accept-Language` header: Persian when it weighs any `fa` range
 * (`fa`, `fa-IR`) above every `en` range, or lists it first at the same weight; otherwise English. Other languages,
 * `*`, ranges weighted `q=0` and malformed entries are ignored, so a missing or odd header gives English.
 */
export function preferredLanguage(acceptLanguage: string | null | undefined): DocumentLanguage {
  let best: { readonly language: DocumentLanguage; readonly weight: number } | null = null;
  for (const entry of (acceptLanguage ?? '').split(',')) {
    const [range = '', ...params] = entry.split(';');
    const language = parseLanguage(range.trim().toLowerCase().split('-')[0]);
    const weight = weightOf(params);
    if (language && weight !== null && weight > 0 && (!best || weight > best.weight)) best = { language, weight };
  }
  return best?.language ?? DEFAULT_LANGUAGE;
}

/**
 * The language to serve (ADR-0049): `?lang=` when it is `fa` or `en`; otherwise the browser's preference
 * ({@link preferredLanguage}). Whether that language has a version yet is the use case's question.
 */
export function chooseLanguage(
  lang: string | null | undefined,
  acceptLanguage: string | null | undefined,
): DocumentLanguage {
  return parseLanguage(lang) ?? preferredLanguage(acceptLanguage);
}

/**
 * The largest page that may be stored, in bytes. The database refuses anything over 1,000,000; this leaves room for
 * the request around it.
 */
export const MAX_DOCUMENT_BYTES = 900_000;

/** The longest title, in characters; the database refuses anything longer too. */
export const MAX_TITLE_LENGTH = 200;

/** Why an uploaded document was refused before it reached the store. */
export type DocumentProblem = 'bad-title' | 'empty' | 'too-large' | 'not-html';

/**
 * Why adding a version failed: a language other than Persian or English, the document itself, a person who isn't a
 * super-admin, or the store.
 */
export type AddProblem = 'bad-language' | DocumentProblem | 'forbidden' | 'failed';

/** The words a person sees for each {@link AddProblem}. */
export const ADD_PROBLEM_MESSAGES: Readonly<Record<AddProblem, string>> = {
  'bad-language': 'Choose the version’s language: Persian or English.',
  'bad-title': 'Give the version a title of up to 200 characters.',
  empty: 'The file is empty.',
  'too-large': 'The file is larger than 900 KB.',
  'not-html': 'Choose an HTML page: the file has no <html> or <body> tag.',
  forbidden: 'Only a super-admin can add a version.',
  failed: 'The version wasn’t saved. Try again.',
};

/**
 * Checks a document before it is stored: a title of 1 to {@link MAX_TITLE_LENGTH} characters and a page
 * that is HTML (it has an `<html` or `<body` tag) of at most {@link MAX_DOCUMENT_BYTES} bytes.
 * Returns null when it may be stored.
 */
export function checkDocument(input: { readonly title: string; readonly html: string }): DocumentProblem | null {
  const title = input.title.trim();
  if (title.length === 0 || title.length > MAX_TITLE_LENGTH) return 'bad-title';
  if (input.html.trim().length === 0) return 'empty';
  if (new TextEncoder().encode(input.html).length > MAX_DOCUMENT_BYTES) return 'too-large';
  if (!/<(html|body)[\s>]/i.test(input.html)) return 'not-html';
  return null;
}

/**
 * A small script added to every served document, for everyone: absolute links (`http:`, `https:`) open in a new tab,
 * which escapes the sandbox (`allow-popups-to-escape-sandbox`), so another site runs as an ordinary page. Relative
 * links stay in the same tab: inside the document (`#section`), and to its other language (`?lang=en`, ADR-0049).
 */
export const LINK_SCRIPT =
  '<script>document.addEventListener("click",function(e){var a=e.target instanceof Element?e.target.closest("a[href]"):null;if(a&&/^https?:/i.test(a.getAttribute("href")||"")){a.target="_blank";a.rel="noopener noreferrer";}},true);</script>';

/** Where a super-admin uploads a new version and opens an older one: the console's *Versions* page (#516). */
export const MANAGE_PATH = '/product/documents';

/**
 * A small fixed link to {@link MANAGE_PATH}, added to every served document, in the page's lower left corner. It
 * styles itself inline so the document's own styles can't hide it.
 */
export const MANAGE_LINK = `<a href="${MANAGE_PATH}" style="position:fixed;left:12px;bottom:12px;z-index:2147483647;font:600 12px/1.6 system-ui,sans-serif;padding:4px 10px;border-radius:999px;background:#0e2440;color:#e9f0f8;text-decoration:none;opacity:.85">Versions</a>`;

/**
 * The page as served: a doctype when it has none (so it never renders in quirks mode), then {@link MANAGE_LINK} (for a
 * super-admin only, `manageLink`) and {@link LINK_SCRIPT} (for everyone) just before the last `</body>`, or at the end
 * when there is no `</body>`.
 */
export function prepareDocumentHtml(html: string, options: { readonly manageLink: boolean }): string {
  const withDoctype = /^\s*<!doctype html/i.test(html) ? html : `<!doctype html>\n${html}`;
  const added = `${options.manageLink ? `${MANAGE_LINK}\n` : ''}${LINK_SCRIPT}\n`;
  const close = withDoctype.search(/<\/body>(?![\s\S]*<\/body>)/i);
  if (close === -1) return `${withDoctype}\n${added}`;
  return `${withDoctype.slice(0, close)}${added}${withDoctype.slice(close)}`;
}
