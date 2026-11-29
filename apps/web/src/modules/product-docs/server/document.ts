import 'server-only';
import { notFound } from 'next/navigation';
import { currentViewer, requireViewer } from '@/modules/auth/server/session';
import { createServerSupabase } from '@/shared/supabase/server';
import { listVersions, openProductDocument, openVersion, type VersionsByLanguage } from '../application/product-docs';
import type { ProductDocumentStore } from '../application/ports';
import {
  chooseLanguage,
  MANAGE_PATH,
  PRODUCT_PATH,
  prepareDocumentHtml,
  versionPath,
  type DocumentLanguage,
  type ProductDocument,
} from '../domain/document';
import { createSupabaseProductDocumentStore } from '../infrastructure/supabase-product-docs';

/** What the document's routes need; tests replace them. */
export interface ProductDocsDeps {
  /**
   * Sends a signed-out visitor to sign in (the console's sign-in, for these paths) and back to `returnTo`, and a session
   * that owes a code from the account's authenticator app to the code page; resolves once someone is signed in.
   */
  readonly signedIn: (returnTo: string) => Promise<unknown>;
  /** The signed-in person, or null (signed out, or still owing a code); it never redirects. */
  readonly viewer: () => Promise<object | null>;
  /** The store, as the person asking, signed in or not. */
  readonly store: () => Promise<ProductDocumentStore>;
}

const defaultDeps: ProductDocsDeps = {
  signedIn: requireViewer,
  viewer: currentViewer,
  store: async () => createSupabaseProductDocumentStore(await createServerSupabase()),
};

/**
 * Headers for every answer of the document route; its Content-Security-Policy comes from `next.config.ts`. Never
 * cached, as a super-admin gets another page at the same address, and never indexed: the page is shared by link.
 * The language depends on `Accept-Language` when the address names none.
 */
const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  Vary: 'Accept-Language',
};

const page = (status: number, body: string) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Xomoni</title></head><body style="font:15px/1.6 system-ui,sans-serif;margin:48px">${body}</body></html>`,
    { status, headers: HTML_HEADERS },
  );

/**
 * The version `?v=` names, as a positive integer; null without one; `invalid` when it is anything else, which the
 * route answers like an unknown version.
 */
export function versionParam(url: string): number | null | 'invalid' {
  const raw = new URL(url).searchParams.get('v');
  if (raw === null) return null;
  return /^[1-9]\d{0,14}$/.test(raw) ? Number(raw) : 'invalid';
}

/**
 * The language to serve for a request: `?lang=fa` or `?lang=en`, else the browser's `Accept-Language` (Persian when it
 * prefers Persian, otherwise English). An invalid `lang` counts as none.
 */
export function requestLanguage(request: Request): DocumentLanguage {
  return chooseLanguage(new URL(request.url).searchParams.get('lang'), request.headers.get('accept-language'));
}

/**
 * `GET /product/document`: the product document, public since ADR-0049, in Persian or English ({@link requestLanguage},
 * falling back to the other language when the chosen one has no version yet). Anyone, signed out or signed in, gets the
 * newest published version, with no sign-in and no link to the versions page; nothing published is the site's plain
 * 404. A super-admin gets the newest stored version with the versions link, as before. `?v=` names one stored version
 * and stays a super-admin's (ADR-0048): a signed-out visitor is sent to sign in and back, anyone else signed in gets
 * the same 404 as an address that doesn't exist. Every page runs sandboxed under its own policy with the link script,
 * so its scripts can't reach the site.
 */
export async function handleProductDocument(request: Request, deps: ProductDocsDeps = defaultDeps): Promise<Response> {
  const version = versionParam(request.url);
  if (version !== null) return handleVersion(version, deps);
  const language = requestLanguage(request);
  const signedIn = (await deps.viewer()) !== null;
  const result = await openProductDocument(await deps.store(), language, signedIn);
  if (result.status === 'missing') {
    return result.superadmin
      ? page(200, `<h1>No product document yet</h1><p><a href="${MANAGE_PATH}">Upload the first version</a>.</p>`)
      : notFoundPage();
  }
  return documentResponse(result.document, result.language, result.superadmin);
}

/** `?v=`: one stored version, a super-admin's only, exactly as before ADR-0049. */
async function handleVersion(version: number | 'invalid', deps: ProductDocsDeps): Promise<Response> {
  await deps.signedIn(version === 'invalid' ? PRODUCT_PATH : versionPath(version));
  const store = await deps.store();
  if (version === 'invalid') {
    return (await store.isSuperadmin()) ? page(404, '<p>No version with that number.</p>') : notFoundPage();
  }
  const result = await openVersion(store, version);
  if (result.status === 'forbidden') return notFoundPage();
  if (result.status === 'missing') {
    return page(404, `<p>No version with that number. <a href="${MANAGE_PATH}">See the versions</a>.</p>`);
  }
  return documentResponse(result.document, result.language, true);
}

function documentResponse(document: ProductDocument, language: DocumentLanguage, superadmin: boolean): Response {
  return new Response(prepareDocumentHtml(document.html, { manageLink: superadmin }), {
    status: 200,
    headers: { ...HTML_HEADERS, 'Content-Language': language },
  });
}

function notFoundPage(): Response {
  return page(404, '<h1>404</h1><p>This page could not be found.</p>');
}

/** What the versions page shows: each language's versions, newest first. */
export interface ManageView {
  readonly versions: VersionsByLanguage;
}

/**
 * The versions page's data (`/product/documents`, in the console, #516): sends a signed-out visitor to sign in and back;
 * anyone signed in who isn't a super-admin gets the site's 404.
 */
export async function loadManageView(deps: ProductDocsDeps = defaultDeps): Promise<ManageView> {
  await deps.signedIn(MANAGE_PATH);
  const result = await listVersions(await deps.store());
  if (result.status === 'forbidden') notFound();
  return { versions: result.versions };
}
