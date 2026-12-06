# ADR-0059: Sign-in and sign-up open in a window over the page: an intercepting route in a slot, a small window of the painting, Google first

- Status: Accepted
- Date: 2026-12-06
- Amended: 2026-12-06, the same day (#606): *Forgot password?* opens in the window too, every page that stood on the old card is the window on a page of its own, and the old card is gone ([below](#amendment-606-the-other-pages-around-signing-in))
- Amended: 2026-12-06, the same day (#608): the code opens in the window over the page after the password, and the code page and an emailed link's page, opened directly, stand in a dialog over the hero's painting ([below](#amendment-608-the-code-and-the-emailed-links-in-a-modal))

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
- `/login/two-factor`, `/forgot-password`, `/reset-password` and the email confirmation kept the old card, `AuthCard`, at first. The same day the founder asked for them to be designed as the window is: see the amendment below.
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

## Amendment (#606): the other pages around signing in

On 2026-12-06, having seen the window live, the founder asked for *Forgot password* and the rest of the pages around signing in to be designed the same way. They stood on the old plain card (`AuthCard`), eight routes in all.

1. **A third address in the slot.** `app/@auth/(.)forgot-password` intercepts `/forgot-password`, and `AuthModal` is in the document at that address too. *Forgot password?* in the sign-in window over a page replaces that window in place and in the history, as the way to the sign-up does (`SignInForm inPlace`), and *Remembered it? Sign in* changes it back. Nobody leaves their page to ask for a link; closing is still one step back. `ForgotPasswordWindow` (`auth-windows.tsx`) is the window in both places.
2. **Every page that stood on the card is the window on a page of its own** (`AuthWindowPage` around `AuthWindow`): `/forgot-password` opened directly, `/reset-password`, `/login/two-factor`, `/auth/confirm`, `/welcome`, `/connect`, `/weekly-email/stop` and `/health-alert/stop`. The last four are not steps of signing in, but they shared the card, and one frame is simpler to keep than two. What each page does is unchanged.
3. **Only the address a visitor chooses opens over a page.** The new password, the code and an emailed link are reached from an email or after a password, each checked on the server before it renders; they stay pages. After a password in the window, the code page takes over as a page: the dialog is gone because the address is no longer one of its own (decision 3).
4. **The page behind an emailed link words its window on the server.** `/auth/confirm` reads the link's `type` on the server (`ConfirmEmailWindow`, `confirmCopy`), so the window, a server component, is not shipped to the browser to be worded there; only the button that verifies the link runs in the browser (`ConfirmEmailLink`), and still only on a click.
5. **Links from these pages to `/login` and `/forgot-password` load the page** (decision 8 now covers three addresses): *Remembered it? Sign in* on the page, *Forgot password?* on the sign-in page, and both links under an emailed link's button.
6. **Short content stands in the middle of the card.** One field or one button would otherwise sit under the top edge of a card as tall as the door. Its margins give way when the content is taller than the card.
7. **Focus returns to the page's own link after one window took another's place.** `AuthModal` follows, from the document, the last element of the page itself that had the focus, and gives focus back to it when the last window closes. Reading what has focus as a window opens is not enough: the link pressed to change windows is inside the window that goes, and Next.js shows a kept window again without mounting it anew.
8. **The old card is removed.** `auth-card.tsx` is now `auth-parts.tsx`: the small parts the windows share (`OrDivider`, `AuthLegalNote`, `AuthLink`, `AuthSwitchLink`, `FormSkeleton`, `NoScriptNote`).

Consequences: one look for every page around an account, the same in light and dark. `/welcome` and `/connect` can have the sign-in window open over them, a window over a window's page; their ids differ by place, as decision 5 arranged. The console's sign-in keeps ADR-0058's full painting.

Not done: the new password, the code and an emailed link in the dialog. Each would need its server check moved into the slot, for a page a visitor reaches once. (The code and the links followed in #608, below.)

## Amendment (#608): the code and the emailed links in a modal

On 2026-12-06, after #606, the founder asked for the email confirmation and the two-step code to open as a modal too.

1. **The code over the page.** `app/@auth/(.)login/two-factor` intercepts `/login/two-factor`, and `AuthModal` opens at that address too. After the password in the sign-in window over a page, the client router goes to the code page, and the code window (`TwoFactorWindow`) takes the sign-in window's place over the same page. The server check stays where it was: the slot's route asks `requireSecondFactorStep`, as the page does, and gives the window the form. Closing is one step back, to the page; the sign-in is then unfinished, and the account's pages still ask for the code.
2. **Opened directly, a dialog over the painting.** An emailed link always opens in a new page, and the code page is often opened directly too: after Google, a redirect, a reload. With no page to stand over, both stand in a dialog over the home page's hero (`AuthDialogPage`, the window placed on the `painting`): its sky, door, stairs and traveller, under the veil the window over a page has. The dialog is rendered on the server (`role="dialog"`, `aria-modal`, named by the window's title), so it is there before any script runs and nothing pops in; the painting is decoration, hidden from assistive technology. Its close button is a link to the home page, which Escape follows. The window's title is the page's `h1` there: nothing else is on the page.
3. **The painting has ids of its own.** `HeroScene` takes a `paint` prefix for every id it defines and uses, its clouds' gradients and the traveller's drawing among them (`renameIds`). The dialog page draws it as `painting`, so its ids never meet the home page's (`hero`), which Next.js may keep in the same document; the console's sign-in now draws it as `sky-auth` for the same reason.
4. **No client-side moves out of a dialog over the painting.** A confirmed link always loads its next page anew, in its place in the history (`replacePage`): the landing, the new password, the account. Followed by the client router, the link's page would stay in the document, hidden, and a move to the code page would open the slot's window over the link's dialog. The code's success already loads its page anew (`loadPage`).
5. **From the sign-in page of its own, the code page loads anew.** `SignInForm` goes to the code through the client router only in the window over a page (`inPlace`); on the page, followed by the client router, the code window would open over the sign-in page. The console's sign-in already loads it anew.
6. **The main button is marked.** `SubmitButton` carries `data-main`, and the window gives the hero's pill and glow to it alone: the code window's *Sign out* is a submit button too, and stays quiet.

Consequences: a person who signs in from a window stays over the page they were on until the code is right. An emailed link's page and the code's, opened directly, look like a window over the site rather than a page of their own; the other addresses opened directly keep their page of their own (#605, #606). The header shows the account as soon as the password is right (`useSession` reads the session cookie, and a session that owes a code has one), before the code, as it did when someone left the code page: what pages show, not what they allow, since every account page still asks for the code.

Alternatives considered:

- **The whole home page behind the dialog, opened directly:** heavier, and its ids (the hero's and every chapter's) would be in the document twice once the visitor goes home. The hero's painting alone is what the window over the home page shows behind it at the top.
- **Fluent's `Dialog` for the dialog over the painting too:** it renders in a portal, in the browser only, so the page would arrive empty and the window would pop in after the script; with JavaScript off it would never show. A dialog rendered on the server needs no trap: nothing else on the page can be reached.
- **Signing out when the code window closes:** closing a window never did anything else; *Sign out* is in the window for that.

