# ADR-0059: Sign-in and sign-up open in a window over the page: an intercepting route in a slot, a small window of the painting, Google first

- Status: Accepted
- Date: 2026-12-06

## Context

Signing in and signing up were two pages, `/login` and `/signup`, each the plain centred card every auth page uses. Following *Sign in* took a visitor off the page they were reading. Google's button was there, but last, under the form and a rule.

On 2026-12-06 the founder, looking at the painted console sign-in ([ADR-0058](0058-a-sign-in-page-on-the-painting.md)), asked for the site's own sign-in and sign-up (#605): they open in a modal, so nobody leaves their page; signing in and signing up with Google is plain to see in both; and the modal is designed after the home page.

Three things have to hold whatever the design:

- **`/login` and `/signup` must still be addresses that work on their own.** The proxy sends a signed-out visitor of a private page to `/login?next=…`, Google's callback returns errors to `/login?error=…`, emails and the extension link both, and a reload must not lose the form.
- **The forms read the address**: `?next=` decides where a sign-in lands and what the confirmation email returns to.
- **The window opens over any page**, the home page among them, whose hero already holds the painting's scene and its `id`s.

## Decision

1. **A slot and two intercepting routes.** The root layout takes a parallel slot, `@auth`, beside the page. `app/@auth/(.)login` and `app/@auth/(.)signup` intercept those addresses when a link on the site leads to them: Next.js renders them in the slot and leaves the page as it is, with the address changed to the window's own. `app/@auth/default.tsx` is the slot everywhere else: nothing. Opened directly, the same addresses are the pages `app/login` and `app/signup`. This is Next.js's own pattern for a sign-in modal (`parallel-routes.md`, *Modals*).
2. **The dialog is Fluent's** (`modules/auth/ui/auth-modal.tsx`, `AuthModal`): a modal `Dialog` named by the window's title, which keeps focus inside, closes on Escape and on a click beside it, and stops the page scrolling. Closing goes back in the history, so the browser's Back closes it too and Forward opens it again. Focus returns to the link that opened it.
3. **The dialog is in the document only while it is in view at the window's addresses.** A slot keeps what it last showed when the client router moves to an address it has no route for (the docs' answer is a catch-all route in the slot). `AuthModal` reads the address instead and renders nothing unless it is `/login` or `/signup`, so the window is gone after a sign-in or *Forgot password?* without a catch-all that would have to answer for every address on the site. And with Cache Components, Next.js keeps a route a visitor left in the document, hidden (React's `Activity`): the sign-in window would stay there, hidden, under the sign-up window. `AuthModal` renders nothing while its route is hidden (a layout effect, undone on hide, tells it), so a hidden window keeps nothing typed, and its ids are never in the document twice.
4. **The window is a small window of the painting** (`modules/auth/ui/auth-window.tsx`, `AuthWindow`, styled by `auth-window.module.css`): on the left the hero's sky with its lit door at the top of its stairs and the title in the hero's serif; on the right the form on glass, on the painted theme of ADR-0058. On a phone it is a sheet: the title and the door in a band of sky, then the form. The same in light and dark; nothing moves.
5. **The door is the hero's own, drawn apart** (`modules/landing/ui/door-vignette.tsx`, `DoorVignette`): the hero's door, light and stairs are now parts `hero-scene.tsx` exports, each painted by definitions under a prefix. The hero uses `hero`; the window's vignette uses `dialog-door` in the dialog and `page-door` on a page of its own, and the window's title has an id for each place too. A reference to an id finds the first element with it, hidden or not, and a hidden gradient paints nothing; so the window can stand over the home page, and over a sign-in page Next.js still keeps hidden, with no id in the document twice. It leaves out the traveller: here the visitor is the one arriving.
6. **Google first.** Both windows open with Google's button (*Continue with Google*, *Sign up with Google*), then *or*, then email and password. It is one flow: Google's first sign-in makes the account.
7. **One window, two places.** `SignInWindow` and `SignUpWindow` (`auth-windows.tsx`) are used by the slot's routes (in the dialog: an `h2`, never taller than the screen, the link to the other window replacing this one in place and in the history) and by the pages (`AuthWindowPage`: the page's `h1`, on a pale sky with the logo).
8. **A link from an auth page to `/login` or `/signup` loads the page.** Followed by the client router it would be intercepted, and the window would open over the sign-up page, the forgotten-password page or the console's sign-in. Those links are plain `<a>`s (`AuthLink reload`, and `AuthSwitchLink` outside the dialog).
9. **The home page's calls to action go through the client router** (`home-story.tsx`'s pills, as the hero's and the header's already did), so every *Sign in* and way to an account on it opens the window.

## Consequences

- A visitor signs in or signs up without leaving their page; closing the window leaves them where they were, at the same scroll position.
- The window's address is real: it can be copied, reloaded (the page of its own) and returned to by the proxy, Google and emails, with `?next=` read exactly as before. No form changed.
- A signed-in visitor who follows a link to `/login` gets no window: the proxy redirects that request to their own pages, as it did.
- Without JavaScript nothing is intercepted: *Sign in* is an ordinary link to the page, which says to turn JavaScript on, as before.
- `/login/two-factor`, `/forgot-password`, `/reset-password` and the email confirmation keep `AuthCard`. They are steps of a flow reached from an email or after a password, not places a visitor chooses to open over a page.
- The console's sign-in (`/product/login`) keeps ADR-0058's page and its password-only form (#516): it has no sign-up, and Google there would be a change to who may reach the console, which is not a design decision.
- A hidden route is still in the document. Anything with an `id` that two routes can both render (a drawing's definitions, a title a dialog is named by) needs an id per place, or to leave the document while hidden. The browser tests change windows and check there is one of each.
- A fourth place holds the painting's colours (`auth-window.module.css`), beside the hero's module, the header's `HERO_LOOK`, and `PAINTING` with `sky-auth.module.css`.
- Every route of the site now renders a second, empty slot. A page added later needs nothing for it.

## Alternatives considered

- **A dialog opened by a button's state, with no address:** nothing to reload or share, the forms would need `next` passed by hand, and the proxy's and Google's returns would still need the pages. Two ways into the same form, kept alike by hand.
- **A `?auth=sign-in` query on the current page:** an address, but not the one the proxy, the emails and the extension already use; every page would have to carry the parameter and every link build it.
- **A catch-all route in the slot to close the window:** it matches every address, so it has to be right for all of them, 404s included, and the console relies on a real 404 for a page that isn't there. One check of the address in the dialog does the same.
- **The hero's whole scene in the window:** its `id`s would be on the home page twice, its paint filters would be drawn a second time over themselves, and at the window's size the traveller is a few pixels tall.
- **Google under the form, as before:** the founder did not see it there. It is the shortest way in for most people, so it comes first.
- **Move the code page and the password pages to the window too:** they are not reached by a link on a page, so nothing would open them over one; restyling them is a separate, smaller task.
