# ADR-0065: The website is light; a signed-in person chooses Light, Dark or System

- Status: Accepted
- Date: 2026-12-11
- Amends: [ADR-0019](0019-fluent-ui-everywhere.md), point 2, for xomoni.com

## Context

ADR-0019 gave each interface Xomoni's light and dark themes, and said each "follows the theme chosen in Settings, or the operating system's". The extension has that setting. xomoni.com had none, so it always followed the operating system (`prefers-color-scheme`): a computer in dark mode saw the site dark, from the first paint, with no way to change it.

On 2026-12-11 the founder asked for the opposite (#640). The site is light, whatever the system prefers. A first version put a theme switch in the footer of every page and on the account page (PR #641). The founder then narrowed it the same day:

- the footer has no theme control;
- the site is light for anyone not signed in, always, whatever this browser stored;
- only a signed-in person chooses, under *Appearance* in their settings;
- their choice holds while they are signed in, and once they sign out, or the session ends, everything is light again.

The home page is a painting that is the same in light and dark (ADR-0053, ADR-0056). The rest of the site, its dashboard, account and policy pages, is drawn on Fluent's themes.

The constraints:

- **No flash.** A signed-in person who chose Dark must not see a light page before it turns dark, and a visitor on a dark system must not see a dark page before it turns light. The theme has to be right in the first paint, before any bundle runs.
- **Pages stay static.** The home page, the install guide and the policy pages are prerendered. Anything read from a cookie on the server would make every page dynamic.
- **No leak to signed-out pages.** A choice stored by a signed-in person must not reach a page drawn for someone signed out, on the same browser, before or after any script runs.
- **The Content-Security-Policy and Trusted Types** (ADR-0014): `script-src 'self' 'unsafe-inline'`, and Trusted Types refuse strings at script sinks (`innerHTML`, `script.text`).
- **Nothing leaves the browser.** A choice of look is not data for the server.

## Decision

1. **Light is the default, and the only theme for anyone not signed in.** With no one signed in, no choice, or a stored value that isn't exactly `light`, `dark` or `system`, the site is light, on any system (`parseThemePreference` and `signedInAccount`, `shared/config/theme.ts`).
2. **Three choices**, for a signed-in person: Light, Dark, and System, which follows the operating system live.
   Light and Dark are Sky material's two themes ([ADR-0064](0064-sky-material-xomonis-own-design-system.md)): `skyLightTheme` on the mist page and `skyDarkTheme` on the night ground (`@xomoni/fluent-theme/sky`). Sky material's own rule, that dark is only a signed-in person's choice, is this one.
3. **The switch is on the account page only.** `ThemeSwitch` (`shared/ui/theme-switch.tsx`) is one Fluent radio group, labelled *Theme*, with *Light*, *Dark* and *System*, under *Appearance* on /account. The footer has none. A choice applies at once, to this tab and, through the `storage` event, to the site's other open tabs.
4. **Kept in this browser's `localStorage`, one key per account:** `xomoni-theme:<account id>`. Another person signing in on the same browser starts light, and the choice waits, unread, for its person's next sign-in. No request carries it.
5. **The signal that someone is signed in: a marker cookie, together with Supabase's own session cookie.**
   - `ThemeSession` (`shared/ui/theme-session.tsx`, on every page from the root layout) follows Supabase's session through `watchSessionEmail`.
   - Once the session names a fully signed-in person, it writes `xomoni-signed-in=<account id>`: `Path=/`, `SameSite=Lax`, `Secure` on https, and 30 days, the session cookie's own lifetime.
   - It removes the cookie when the session ends, signs out, or still owes a code from the authenticator app (ADR-0036).
   - The server's sign-out (`POST /auth/signout`) removes it too, on the redirect it sends. The page a person lands on after signing out is therefore light from its first paint.
   - The head script and the store apply a stored choice only while **both** this marker and Supabase's session cookie (`sb-<ref>-auth-token`, whole or chunked) are there. Either one missing draws light.
   - The marker's value must be a UUID's characters, or it names no one. It is neither `httpOnly` nor a secret, and it is no security check: it says only whose choice of look to draw. The server never reads it, and pages still verify the viewer on the server.
6. **Drawn before the first paint by a script in the page's head** (`THEME_SCRIPT`). `ThemeSession` writes it into the server's HTML once, through `useServerInsertedHTML`, as Griffel's styles are, so it is never part of React's tree in the browser. A `<script>` that React creates in the browser goes through `innerHTML` and then has its text set, and the site's Trusted Types refuse both. React creates one, for example, when it draws a page again after a 404. The first version of #641 rendered the script in the root layout's `<head>`, and the not-found pages broke.
   - It reads the cookies and, when both say someone is signed in, that account's stored choice. It sets `data-theme` (`light` or `dark`, the theme drawn) and `data-theme-preference` (the choice) on `<html>`.
   - Unreadable cookies or storage, or a browser that can't say its mode under System, gives Light.
   - The script is parser-inserted inline script: the CSP's `'unsafe-inline'` allows it, and Trusted Types don't apply to it (it is no DOM sink).
   - It is the site's own constant, written as the `<script>` element's text (React writes a script's string child as it is), never through `dangerouslySetInnerHTML`, which the website's lint forbids (ADR-0014). A test checks the constant holds nothing that could end the element.
   - It is ES5 and repeats the parsing in a few lines. A unit test runs it against `signedInAccount`, `parseThemePreference` and `resolveTheme` for every case.
7. **Everything that draws a theme follows `data-theme`, never `prefers-color-scheme`:**
   - Fluent's dark variables sit under `html[data-theme="dark"] .xomoni-theme.xomoni-theme` (`DARK_THEME_CSS`), written into the page. A server-rendered page is therefore dark in its first paint for a signed-in person who chose Dark.
   - The provider then draws in `useTheme()`, the theme on `<html>`, followed through `useSyncExternalStore`: Light while rendering on the server and hydrating, as the server's HTML is.
   - `globals.css` sets the body's background and `color-scheme` from `:root[data-theme]`.
   - The dashboard's chart colours use the same selector.
   - The browser bar's colour (`theme-color`) is the light page's, mist, and changes to the night ground with a chosen Dark once the page runs (`SKY_PAGE_BACKGROUND`).
8. **The home page's painting doesn't change.** Its three CSS Modules keep their own colours in either theme (ADR-0053, ADR-0056). The dashboard's screenshot on it (`dashboard-shot.tsx`) still follows the system: it is a picture of the extension, which follows the system itself.

The extension keeps ADR-0019 as it is: it follows its own Settings, or the system.

## Consequences

- Every visitor sees the site as the founder designed it, light. A signed-in person who chooses Dark sees it dark on every page and in every tab of this browser while signed in, and light again once signed out.
- Every page stays static: the choice is applied in the browser, not by the server.
- On the first page after signing in, the marker is written once the page's scripts have read the session. That page is drawn light first and turns to the person's choice at once. Every page after it is right from its first paint.
- A session that ends without a sign-out keeps its cookie until Supabase's client finds it has ended. That can happen, for example, when the account is signed out everywhere from another device. The first page may then be drawn in the choice, and turns light as soon as the client reports the session gone and `ThemeSession` removes the marker. A session cookie that has expired draws light at once.
- The head script is a second, small copy of the parsing and cookie rules. Its test keeps the two in step; a new choice must be added to both.
- A browser that refuses storage still changes the page when the person chooses, but opens light on the next visit.
- New code that draws a theme must follow `data-theme` (CSS: `:root[data-theme='dark']`, Griffel: `':global(html[data-theme="dark"]) &'`, React: `useTheme()`), never `prefers-color-scheme`.
- The choice is per browser, not saved with the account: a signed-in person on another computer starts light. Saving it with the account would send it to the server, and the first paint of a static page couldn't wait for it.

## Alternatives considered

- **Clear the stored choice at sign-out, with no marker.** The head script would only need the session cookie. But a person would lose their choice at every sign-out. A sign-out that never runs the site's code would also leave the choice behind, such as a session that ends, or cookies cleared by the browser, and the next visitor would see it. The marker ties the choice to a live session instead, and keeps it for its person's return.
- **Supabase's session cookie alone, with no marker.** It is readable, but a session that still owes a code from the authenticator app has one too. Reading who it names would mean decoding the token in the head script.
- **A cookie, read on the server.** The server's HTML would carry the theme, with no script. But every page would read the request's cookies and so render on each request, the home page and the install guide included.
- **The `next-themes` package.** It uses the same inline-script technique, with more than the site needs (class strategies, forced themes), and adds its own script as another dependency in the page's head. It also has no notion of a signed-in gate.
- **A theme switch in the footer for everyone.** This was the first version of #640. The founder decided that the site is light for visitors and the choice is a signed-in setting.
- **Store the choice with the account.** The choice would leave the browser, and couldn't be known before the first paint of a static page.
