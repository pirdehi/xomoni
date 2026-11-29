import {
  checkDocument,
  DOCUMENT_LANGUAGES,
  languageOfSlug,
  otherLanguage,
  parseLanguage,
  PRODUCT_DOCUMENT_SLUGS,
  type AddProblem,
  type DocumentLanguage,
  type ProductDocument,
  type ProductDocumentVersion,
} from '../domain/document';
import type { ProductDocumentStore } from './ports';

/** How many versions of each language the versions page lists. */
export const VERSION_LIST_LIMIT = 50;

/**
 * What opening the product document found. `superadmin` says whose page it is: a super-admin's (any stored version,
 * with the link to the versions page) or the public's (the newest published version only).
 */
export type OpenResult =
  | { readonly status: 'missing'; readonly superadmin: boolean }
  | {
      readonly status: 'ok';
      readonly superadmin: boolean;
      /** The language served: the one asked for, or the other one when the one asked for has no version yet. */
      readonly language: DocumentLanguage;
      readonly document: ProductDocument;
    };

/**
 * Opens the product document for whoever asks (ADR-0049): in `language`, or in the other language when `language` has
 * nothing to show. A super-admin reads the newest stored version; everyone else, signed out or signed in, the newest
 * version of a published document only, so an unpublished language shows nothing to them. Whether the person is a
 * super-admin is asked only when someone is signed in (`signedIn`), and a failed answer counts as no.
 */
export async function openProductDocument(
  store: ProductDocumentStore,
  language: DocumentLanguage,
  signedIn: boolean,
): Promise<OpenResult> {
  const superadmin = signedIn && (await store.isSuperadmin().catch(() => false));
  for (const candidate of [language, otherLanguage(language)]) {
    const slug = PRODUCT_DOCUMENT_SLUGS[candidate];
    const document = superadmin ? await store.latest(slug) : await store.published(slug);
    if (document) return { status: 'ok', superadmin, language: candidate, document };
  }
  return { status: 'missing', superadmin };
}

/** What opening one stored version found: not for this person, no such version, or the version. */
export type VersionResult =
  | { readonly status: 'forbidden' }
  | { readonly status: 'missing' }
  | { readonly status: 'ok'; readonly language: DocumentLanguage; readonly document: ProductDocument };

/**
 * Opens the version `versionId` names, in either language, for a super-admin only (`?v=`). Anyone else gets
 * `forbidden`, whatever exists, without any version being read, so the answer reveals nothing to them.
 */
export async function openVersion(store: ProductDocumentStore, versionId: number): Promise<VersionResult> {
  if (!(await store.isSuperadmin())) return { status: 'forbidden' };
  const slugs = DOCUMENT_LANGUAGES.map((language) => PRODUCT_DOCUMENT_SLUGS[language]);
  const document = await store.byId(slugs, versionId);
  const language = document ? languageOfSlug(document.slug) : null;
  return document && language ? { status: 'ok', language, document } : { status: 'missing' };
}

/** Each language's versions, newest first. */
export type VersionsByLanguage = Readonly<Record<DocumentLanguage, readonly ProductDocumentVersion[]>>;

/** Both languages' versions for the versions page, newest first; `forbidden` for anyone who isn't a super-admin. */
export async function listVersions(
  store: ProductDocumentStore,
): Promise<{ readonly status: 'forbidden' } | { readonly status: 'ok'; readonly versions: VersionsByLanguage }> {
  if (!(await store.isSuperadmin())) return { status: 'forbidden' };
  const [fa, en] = await Promise.all([
    store.versions(PRODUCT_DOCUMENT_SLUGS.fa, VERSION_LIST_LIMIT),
    store.versions(PRODUCT_DOCUMENT_SLUGS.en, VERSION_LIST_LIMIT),
  ]);
  return { status: 'ok', versions: { fa, en } };
}

/** What adding a version did. */
export type AddResult =
  | { readonly ok: true; readonly language: DocumentLanguage; readonly version: ProductDocumentVersion }
  | { readonly ok: false; readonly problem: AddProblem };

/**
 * Adds a version of the product document in `input.language` (`fa` or `en`, as the form sent it, so anything else is
 * `bad-language`): checked first ({@link checkDocument}), then stored under that language's slug as the signed-in
 * super-admin. Anyone else gets `forbidden` without a write; a store that fails gets `failed`.
 */
export async function addVersion(
  store: ProductDocumentStore,
  input: { readonly language: string; readonly title: string; readonly html: string },
): Promise<AddResult> {
  const language = parseLanguage(input.language);
  if (!language) return { ok: false, problem: 'bad-language' };
  const problem = checkDocument(input);
  if (problem) return { ok: false, problem };
  try {
    if (!(await store.isSuperadmin())) return { ok: false, problem: 'forbidden' };
    const slug = PRODUCT_DOCUMENT_SLUGS[language];
    const version = await store.add({ slug, title: input.title.trim(), html: input.html });
    return { ok: true, language, version };
  } catch {
    return { ok: false, problem: 'failed' };
  }
}
