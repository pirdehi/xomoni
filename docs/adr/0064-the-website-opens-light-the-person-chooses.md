# ADR-0064: The website opens light; the person chooses Light, Dark or System

- Status: Accepted
- Date: 2026-12-11
- Amends: [ADR-0019](0019-fluent-ui-everywhere.md), point 2, for xomoni.com

## Context

ADR-0019 gave each interface Xomoni's light and dark themes, and said each "follows the theme chosen in Settings, or the operating system's". The extension has that setting. xomoni.com had none, so it always followed the operating system (`prefers-color-scheme`): a computer in dark mode saw the site dark, from the first paint, with no way to change it.

On 2026-12-11 the founder asked for the opposite default: the website opens light, whatever the system prefers, and the person can choose dark later (#640). The home page is a painting that is the same in light and dark (ADR-0053, ADR-0056); the rest of the site, its dashboard, account and policy pages, is drawn on Fluent's themes.

The constraints:

- **No flash.** A person who chose Dark must not see a light page before it turns dark, and a person on a dark system must not see a dark page before it turns light. The theme has to be right in the first paint, before any bundle runs.
- **Pages stay static.** The home page, the install guide and the policy pages are prerendered. A choice read from a cookie on the server would make every page dynamic.
- **The Content-Security-Policy and Trusted Types** (ADR-0014): `script-src 'self' 'unsafe-inline'`, and Trusted Types refuse strings at script sinks (`innerHTML`, `script.text`).
- **Nothing leaves the browser.** A choice of look is not data for the server.

## Decision

1. **Light is the default.** With no choice, or a stored value that isn't exactly `light`, `dark` or `system`, the site is light, on any system (`parseThemePreference`, `shared/config/theme.ts`).
2. **Three choices:** Light, Dark, and System, which follows the operating system live.
3. **Kept in this browser's `localStorage`** under `xomoni-theme`. No cookie and no request carries it; another browser, or another person, starts light.
4. **Drawn before the first paint by a script in the page's head** (`THEME_SCRIPT`, rendered by the root layout). It reads the stored choice and sets `data-theme` (`light` or `dark`, the theme drawn) and `data-theme-preference` (the choice) on `<html>`. Unreadable storage, or a browser that can't say its mode under System, gives Light. The script is parser-inserted inline script: the CSP's `'unsafe-inline'` allows it, and Trusted Types don't apply to it (it is no DOM sink). It is the site's own constant, written as the `<script>` element's text (React writes a script's string child as it is), never through `dangerouslySetInnerHTML`, which the website's lint forbids (ADR-0014); a test checks the constant holds nothing that could end the element. It is ES5 and repeats the parsing in a few lines, and a unit test runs it against `parseThemePreference` and `resolveTheme` for every case.
5. **Everything that draws a theme follows `data-theme`, never `prefers-color-scheme`:**
   - Fluent's dark variables sit under `html[data-theme="dark"] .xomoni-theme.xomoni-theme` (`DARK_THEME_CSS`), written into the page, so a server-rendered page is dark in its first paint when the person chose Dark.
   - The provider then draws in `useTheme()`, the theme on `<html>`, followed through `useSyncExternalStore`: Light while rendering on the server and hydrating, as the server's HTML is.
   - `globals.css` sets the body's background and `color-scheme` from `:root[data-theme]`.
   - The dashboard's chart colours use the same selector.
   - The browser bar's colour (`theme-color`) is the light page's, and changes with a chosen theme once the page runs.
6. **The switch** (`ThemeSwitch`, `shared/ui/theme-switch.tsx`) is one Fluent radio group, labelled *Theme*, with *Light*, *Dark* and *System*. It is in the site's footer on every page, and under *Appearance* on the account page. A choice applies at once, to this tab and, through the `storage` event, to the site's other open tabs.
7. **The home page's painting doesn't change.** Its three CSS Modules keep their own colours in either theme (ADR-0053, ADR-0056). The dashboard's screenshot on it (`dashboard-shot.tsx`) still follows the system: it is a picture of the extension, which follows the system itself.

The extension keeps ADR-0019 as it is: it follows its own Settings, or the system.

## Consequences

- A visitor sees the site as the founder designed it, light, until they choose otherwise, and their choice holds on every page and in every tab of this browser.
- Every page stays static: the choice is applied in the browser, not by the server.
- The head script is a second, small copy of the parsing rule. Its test keeps the two in step; a new choice must be added to both.
- A browser that refuses storage still changes the page when the person chooses, but opens light on the next visit.
- New code that draws a theme must follow `data-theme` (CSS: `:root[data-theme='dark']`, Griffel: `':global(html[data-theme="dark"]) &'`, React: `useTheme()`), never `prefers-color-scheme`.
- The choice is per browser, not per account: a signed-in person on another computer starts light. Storing it with the account would send it to the server, and the first paint of a static page couldn't wait for it.

## Alternatives considered

- **A cookie, read on the server:** the server's HTML would carry the theme, with no script. But every page would read the request's cookies and so render on each request, the home page and the install guide included.
- **The `next-themes` package:** the same inline-script technique, with more than the site needs (class strategies, forced themes) and its own script as another dependency in the page's head.
- **Keep following the system, with a switch to override it:** what the founder asked to change. A dark system would still see the site dark by default.
- **Store the choice with the account:** the choice would leave the browser, and couldn't be known before the first paint of a static page.
