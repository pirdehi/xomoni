# `modules/product-docs`: the product document

Serves the product document at `/product/document`, public by link in Persian and English since [ADR-0049](../../../../../docs/adr/0049-a-public-product-document-in-persian-and-english.md), with a super-admin's extras as in [ADR-0048](../../../../../docs/adr/0048-a-private-product-document-for-super-admins.md). The document carries the product's strategy, so it is never in this repository. It lives only in the database (`public.product_documents`), one row per version, under two slugs: `product` (Persian) and `product-en` (English). A super-admin adds versions at `/product/documents`, the _Versions_ page of the super-admin console (#516, `modules/admin`), or the maintainer adds them with SQL. A version is never changed or deleted.

**Who reads what.**

- **Anyone**, signed out or signed in, reads the newest version of a published document through `public.public_product_document(p_slug)`, a security-definer function. A document is published while its slug is listed in `public.product_document_publications`. The migration lists both slugs. Unpublishing is deleting the slug's row with SQL:

  ```sql
  delete from public.product_document_publications where slug = 'product-en';
  ```

  Inserting the row publishes it again.
- **Only a super-admin** reads the table itself, so the older versions and drafts too, or adds a version. Who is a super-admin is in `public.app_admins`, which the maintainer fills with SQL by user id; the apps can't read or change it. Row Level Security enforces this (`public.is_superadmin()`), and an account with an authenticator app passes only at aal2, so the database refuses everyone else whatever the website does.

**The address.**

- `?lang=fa` serves Persian and `?lang=en` English. Without `lang`, or with any other value, `Accept-Language` decides: Persian when the browser prefers it to English, otherwise English.
- When that language has nothing to show, the other one is served. With nothing in either, a visitor gets a plain 404 and a super-admin a link to upload the first version.
- `?v=<id>` opens one stored version, for a super-admin only. A signed-out visitor is sent to the console's sign-in and back; anyone else signed in gets the plain 404.
- The document can link `?lang=en` and `?lang=fa` itself. Relative links stay in the same tab inside the sandbox.

**How it is served.** The document is a whole HTML page with its own inline scripts and styles. `/product/document` serves it as it is, not inside the site's pages, with its own Content-Security-Policy (`privateDocumentPolicy` in `shared/config/security-headers.ts`, set for the path in `next.config.ts`):

- a sandbox with an opaque origin, so its scripts can never read xomoni.com's cookies, storage or session;
- Google Fonts and data: images only;
- no requests, forms, base URL or framing.

Every answer is `private, no-store` (a super-admin gets another page at the same address), `noindex, nofollow` (shared by link, not indexed) and `Vary: Accept-Language`.

## Layers

| Layer             | Files                         | Responsibility |
| ----------------- | ----------------------------- | -------------- |
| `domain/`         | `document.ts`                 | `ProductDocument` and its versions. The two languages (`DocumentLanguage`, `PRODUCT_DOCUMENT_SLUGS`, `LANGUAGE_NAMES`, `otherLanguage`), the public address of each (`documentPath`) and of a version (`versionPath`). `chooseLanguage` (`?lang=` first, else `preferredLanguage` from `Accept-Language`). `checkDocument`: a title of 1 to 200 characters and an HTML page of at most 900 KB. `prepareDocumentHtml` adds a doctype when missing, the small _Versions_ link to `/product/documents` for a super-admin only, and, for everyone, a script that opens links to other sites in a new tab. The messages for each refusal. |
| `application/`    | `ports.ts`, `product-docs.ts` | Port `ProductDocumentStore`. `openProductDocument`: the newest published version for anyone, the newest stored one for a super-admin, in the language asked or else the other. `openVersion` (`?v=`): either language, `forbidden` for anyone who isn't a super-admin, whatever exists. `listVersions`: both languages. `addVersion`: a language of `fa` or `en`, checked, then stored under its slug as the signed-in super-admin. |
| `infrastructure/` | `supabase-product-docs.ts`    | The store on Supabase, as the person asking. It calls `is_superadmin()` and `public_product_document(p_slug)`, reads the table newest first, and inserts versions while leaving the author to the database (`created_by` defaults to `auth.uid()`, and the policy checks it). |
| `server/`         | `document.ts`                 | `handleProductDocument` for `GET /product/document`: the language (`requestLanguage`), then the public page for anyone or a super-admin's page, the headers above, and `?v=` as described. `loadManageView` for `/product/documents`: both languages' versions, or the site's 404. |
| `client/`         | `product-docs.ts`             | `browserProductDocs.addVersion`: a new version goes from the super-admin's browser straight to Supabase, where Row Level Security checks again. |
| `ui/`             | `manage.tsx`                  | `ProductDocsManage`, inside the console's frame. It shows the public address of each language, an upload of a new version as an HTML file with a language (Persian or English) and a title, and each language's versions, newest first, each opening its own page in a new tab. |

## Used by

- `app/product/document/route.ts`: `GET /product/document`, public, opened from the console's sidebar.
- `app/product/(console)/documents/page.tsx`: `/product/documents`, the console's _Versions_ page, which also checks `requireSuperadmin` (`modules/admin`).
- `proxy.ts` keeps the session fresh on `/product/*`. Exactly `/product/document` is open (`OPEN_PATHS` in `modules/auth`), so nobody is sent anywhere there. On every other console page the proxy sends signed-out visitors to the console's sign-in, and on `/product/documents` it answers anyone but a super-admin with the 404 before the page renders (#516).

## Making someone a super-admin

In the Supabase SQL editor, as the maintainer, with the account's user id (never an email in this repository):

```sql
insert into public.app_admins (user_id, role) values ('<user id>', 'superadmin');
```

## Tests

Next to each file:

- `domain/`: the checks, the added link and script for each audience, the languages, `Accept-Language` at its edges.
- `application/` with a fake store: who reads what, the fallback, `?v=` refused to anyone but a super-admin, refusals before any write, a language other than `fa` or `en`.
- The adapter with a scripted Supabase client: the queries and the function it calls, and that it never names a user id.
- `server/`: the route's answers and headers for a visitor, anyone signed in, a super-admin and a signed-out `?v=`.
- `client/`.
- `ui/` in happy-dom: both lists, the public addresses, an upload in each language and a refusal.

`shared/config/security-headers.test.ts` pins the document's policy, and `auth/domain/routes.test.ts` and `auth/server/proxy.test.ts` pin the one open path. `supabase/tests/database/product_documents.test.sql` proves the database's side:

- only a super-admin reads the table or adds a version, and nobody changes or deletes a version;
- anyone reads the newest published version through the function, and nothing older or unpublished;
- nobody publishes or unpublishes through the Data API;
- nobody but the admin role touches `app_admins`;
- aal2 for an account with an authenticator app;
- the size and shape limits.

End to end, `e2e/product-document.spec.ts` covers a visitor in both languages, switching by the document's links, the fallback once a language is unpublished, `?v=` and the console's gates, and a super-admin's round.
