# ADR-0073: The brand pages at the site's top level: Cloud at /cloud, every old /brand address a redirect

- Status: Accepted
- Date: 2026-12-21

## Context

Since the brand book (#541, Phase 21), every brand page lived under one prefix, `/brand`: Your journey at `/brand`, Cloud at `/brand/cloud`, the book at `/brand/book`, and so on. One prefix made the guards simple: the proxy matched `/brand/:path*`, the brand book's switch (`BRAND_BOOK`) and auth's protected pages each checked one prefix, and the pages shared one layout (My brand's menus, Xomoni's button) from `app/brand/layout.tsx`.

On 2026-12-21 the founder asked for the addresses without it (#765): Cloud at `/cloud`, not `/brand/cloud`, and every other brand page out from under `/brand` too. Xomoni is a personal-branding service: the brand is the whole product, so a `/brand` segment in front of every page says nothing and makes every address longer.

Links to the old addresses already exist: bookmarks, the founder's notes, rater invitations and emails that name a page, and the project page for Cloud. They must keep working.

## Decision

1. **Every brand page is at the site's top level.** The page's own segment, without `/brand`: `/cloud`, `/book`, `/book/edit`, `/tests/v2`, `/interview`, `/analyses`, `/raters`, `/coach`, `/calendar`, `/content`, `/channels/linkedin`, `/channels/instagram`, `/start`. Your journey, which was `/brand` itself, is `/journey`, after its name.
2. **One layout through a route group.** The pages sit in `app/(brand)/`, a route group that adds nothing to their addresses, with the layout they shared.
3. **One list of roots, checked in three places.** `modules/brand`'s `BRAND_PAGE_ROOTS` names each page's first segment. The brand book's switch and `isBrandPath` use it. Auth keeps the same list (`BRAND_PAGE_PREFIXES`), since one module's domain doesn't import another's. The proxy's `matcher` lists each root, since Next.js reads it as literals. `proxy.test.ts` fails when the three disagree. A new brand page at the top level adds its root to all three.
4. **Every old address is a permanent redirect.** `next.config.ts` answers `/brand` with a 308 to `/journey`, and `/brand/<rest>` with a 308 to `/<rest>`, the query kept. Next.js runs these redirects before the proxy, so the new address is then guarded like any other: off, the site's 404; preview, super-admins only; signed out, to sign in and back. The redirect itself is the same for everyone and says nothing about the visitor.
5. **What isn't a page stays where it is.** The brand's route handlers stay under `/api/brand`, the brand kit's pictures under `/brand-kit`, and the `brand` module keeps its name. Neither is an address a person reads.
6. **Cloud's policy moves with it.** Its own Content-Security-Policy (ADR-0069 §10) applies at `/cloud`.

## Consequences

- Shorter addresses that name the page: `xomoni.com/cloud`, `xomoni.com/book`.
- The top level is shared with the marketing pages. A new brand page must not take a name a marketing page has, or might want (`/pricing`, `/services`, `/resources`, `/install`); Next.js refuses two routes at one address at build time.
- The proxy's matcher is longer, and the list of roots has three copies, held together by one test.
- Your journey's cookie (`xomoni_journey_seen`, #736) is now sent to `/journey` only. A position kept under the old path is not read again, so a person's next visit replays the map once from the start.
- The old addresses must keep redirecting. Removing the redirects would break every link already sent.
- Earlier ADRs, scenarios and changelog entries that name `/brand/…` describe what was true then. The scenarios and the current docs now name the new addresses.

## Alternatives considered

- **Keep `/brand`, move Cloud alone to `/cloud`:** the founder asked for every page; one page outside the prefix would need its own guard anyway.
- **Keep Your journey at `/brand`:** the founder asked for the rest to leave `/brand`, and a lone `/brand` would still be a segment that says nothing. `/journey` names the page.
- **Rename pages to their menu names at the same time (`/discovery` for the tests, `/analysis`):** more changes at once, and the tests' and analyses' addresses carry ids that links already use. It can follow on its own, with redirects like these.
- **Answer the old addresses with 404:** would break every link already sent.
- **Redirect in the proxy instead of `next.config.ts`:** more code for the same result. The config's redirects run first and keep the query without help.
