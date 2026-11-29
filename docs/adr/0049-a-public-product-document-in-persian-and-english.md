# ADR-0049: The product document is public by link, in Persian and English

- Status: Accepted
- Date: 2026-11-29

## Context

This record amends [ADR-0048](0048-a-private-product-document-for-super-admins.md), which made the product document a private page for super-admins at `/product/document`, kept only in the database and served sandboxed, inside the super-admin console of #516. On 2026-11-29 the maintainer decided that the document should be a public page that anyone can open from a link they share, in Persian and in English. Only the document becomes public. The rest of the console, including the document's older versions and its upload, stays super-admin only.

The forces are the same as in ADR-0048. The document must stay out of this public repository, and the website still holds no service-role key. The page carries its own inline scripts and styles, so it keeps its sandboxed Content-Security-Policy. The database's Row Level Security on `product_documents` must stay super-admin only, so a visitor needs another way to read the one version they may see.

## Decision

1. **The address and its language.** `/product/document` stays the address and becomes public.
   - `?lang=fa` serves the Persian document and `?lang=en` the English one.
   - Without `lang`, or with any value but those two, the browser's `Accept-Language` decides: Persian when it weighs a `fa` range above every `en` range (or lists it first at the same weight), otherwise English.
   - When the chosen language has nothing to show, the other one is served. With nothing in either, a visitor gets the plain 404.
   - The answer says `Content-Language` and `Vary: Accept-Language`.
   - The document itself carries relative links (`?lang=en`, `?lang=fa`) to switch language. They work in the same tab inside the sandbox, as the _Versions_ link always did: the sandbox stops a document from navigating another browsing context, not itself. The link script still opens only links to other sites in a new tab.
2. **Two documents, both published.**
   - Slug `product` holds the Persian versions (its versions so far are Persian). Slug `product-en` holds the English ones. Both live in `public.product_documents`, whose Row Level Security stays as ADR-0048 set it.
   - A new table, `public.product_document_publications` (`slug`, `published_at`), lists the slugs whose newest version is public. Its migration seeds `product` and `product-en`. It has Row Level Security and no grant to `anon` or `authenticated`, so nobody, not even a super-admin, reads or changes it through the Data API.
   - **Unpublishing** a document is deleting its row with SQL, as the maintainer: `delete from public.product_document_publications where slug = 'product-en';`. Inserting the row publishes it again.
   - `public.public_product_document(p_slug)` returns the newest version of a published slug (`id`, `slug`, `title`, `created_at`, `html`), or no row. Anyone may execute it, `anon` and `authenticated`. It is `security definer` with an empty `search_path`, takes no version id, and reads nothing else.
3. **Who gets what.**
   - **A public visitor**, signed out or signed in but not a super-admin, gets the newest published version. Nobody is sent to sign in, and there is no 404 while something is published. There is no _Versions_ link. The website asks the database whether someone is a super-admin only when someone is signed in, and an answer that fails counts as no.
   - **`?v=` stays a super-admin's.** A signed-out visitor is sent to the console's sign-in and back, and anyone else signed in gets the same 404 as an address that doesn't exist, as in ADR-0048. A super-admin's `?v=` opens a version of either language.
   - **A super-admin** gets what ADR-0048 gave: the newest stored version (or `?v=`) with the _Versions_ link, in the chosen language with the same fallback. A session that still owes a code from the account's authenticator app is not signed in yet, so without `?v=` it gets the public page.
   - The link script is added for everyone.
   - `Cache-Control: private, no-store` stays, since a super-admin gets another page at the same address. `X-Robots-Tag: noindex, nofollow` stays: the page is shared by link and not indexed, and it is not in the sitemap. The sandboxing Content-Security-Policy is unchanged.
4. **Only this path leaves the gate.** `/product/document` joins the console's sign-in as the only paths under `/product` that need no session (`OPEN_PATHS` in `modules/auth/domain/routes.ts`), exactly those paths and nothing under them. The proxy still refreshes the session there, but sends nobody anywhere; the route decides. Every other `/product/*` path keeps the sign-in redirect and the super-admin 404 of #516.
5. **The console.** The _Versions_ page (`/product/documents`) uploads a version in either language and lists both languages' versions. It says that the newest version of each language is public, at `/product/document?lang=fa` and `/product/document?lang=en`.

## Consequences

- Anyone with the link reads the document without an account. What they read is whatever the newest version of a published slug says, so a new upload is public at once. The maintainer uploads a draft only when it may be read.
- Older versions, the upload, the versions page and the rest of the console stay super-admin only, as do `product_documents` and `app_admins` in the Data API.
- The newest published version can also be read through the Data API (`rpc/public_product_document`) with the site's publishable key. It is the same public page.
- A third language, or another public document, needs a slug, a row in `product_document_publications`, and code in `modules/product-docs`.
- The document is still out of this repository. Its only copy is the production database and its backups.

## Alternatives considered

- **Open `product_documents` to `anon` with a policy:** it would expose every version and every slug, older and unpublished ones too.
- **A separate public table or a copy at publish time:** a second copy to keep in step. The function reads the one table.
- **A `published` flag on each version:** it publishes versions instead of documents. Unpublishing would mean changing rows that are append-only by design.
- **Static pages built from the repository:** the document would enter this public repository, which ADR-0048 rules out.
