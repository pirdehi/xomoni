# ADR-0019: Fluent UI for every Xomoni interface; Tailwind is removed

- Status: Accepted
- Date: 2026-11-03

One exception since 2026-12-04: the home page's hero, a painting rendered on the server with its own palette and one CSS Module ([ADR-0053](0053-the-home-hero-is-a-painting.md)).

_Amended on 2026-12-11 by [ADR-0064](0064-sky-material-xomonis-own-design-system.md):_ Fluent stays the component engine of xomoni.com, restyled as Sky material, Xomoni's own design system. The website's themes are `skyLightTheme` and `skyDarkTheme` (`@xomoni/fluent-theme/sky`): night as the primary action instead of Xomoni's blue (decision 2), Sky's own status colours from its hours (decision 3), Sky's corners, lift and focus, and Onest. The extension keeps the themes below until it is simplified. Fluent's icons are replaced by Sky material's, component by component.
_Amended on 2026-12-11 by [ADR-0065](0065-the-website-opens-light-the-person-chooses.md):_ xomoni.com no longer follows the operating system's theme; it is light for anyone not signed in, and a signed-in person chooses Light, Dark or System on their account page.

## Context

The extension dashboard and xomoni.com were styled with Tailwind CSS 4: utility classes in the markup, our own small component set (`Badge`, `Button`, `Modal`, …) and `lucide-react` icons. The maintainer wants the interfaces to look more polished, and decided (#123) that no interface uses Tailwind. The options compared were Mantine, Radix Themes, MUI, Fluent UI and Ionic. Ionic was judged a poor fit for a desktop dashboard: it looks like a phone app and brings its own routing. The maintainer chose **Fluent UI** for every interface.

Constraints:

- Both apps run React 19. The dashboard is a Manifest V3 extension page: no remote code, and the default extension CSP, which does not restrict styles. The website sends `style-src 'self' 'unsafe-inline'`.
- Tests find elements by role, label and text ([ADR-0017](0017-test-standard.md)), so the markup can change without rewriting them.
- A Persian, right-to-left interface is planned.

## Decision

1. **Fluent UI React v9** (`@fluentui/react-components`, with `@fluentui/react-icons`) is the component library of the extension dashboard and of xomoni.com. Styles are written with Fluent's `makeStyles` and theme `tokens`, never with literal colors, sizes or utility classes.
2. **One theme per mode, Xomoni's:** Fluent's web themes built from Xomoni's blue as the brand ramp (shade 80 is `#2a78d6`), with the dashboard's warm neutrals and Vazirmatn in the font stack (`apps/extension/src/ui/fluent.tsx`). It follows the theme chosen in Settings, or the operating system's.
3. **Status colors come from Fluent's status tokens** (`colorStatusSuccess…`, `colorStatusWarning…`, `colorStatusDanger…`), so light and dark stay legible.
4. **Tailwind is removed** from both apps in stages (#123): the extension dashboard first (job card, then every page and component), then xomoni.com, whose home page and public pages are redesigned on Fluent and whose styles are rendered on the server (Griffel SSR in Next.js).
5. **Tests stay semantic.** Components expose state through roles and ARIA (`progressbar` with `aria-valuenow`, `status`) or `data-status` and `data-tone` attributes, never through class names. Fluent's animations are switched off in the test DOM, as in browsers without the Web Animations API.

## Consequences

- One look and one accessible component set across the extension and the website, with keyboard support, focus handling and right-to-left layouts built in.
- The extension bundle grows: Fluent and its icons are tree-shaken, but larger than utility CSS.
- Styles are generated at runtime by Griffel. The website needs server rendering of those styles to avoid a flash of unstyled content.
- While the migration runs, Tailwind and Fluent coexist: the provider's element takes no part in the layout (`display: contents`) and has no background, so pages not yet migrated keep their look.
- Reviews reject new Tailwind classes and literal colors in components.
- A modal `Dialog` hides the rest of the page from assistive technology (`aria-hidden`) through Fluent's focus manager, tabster, which shows it again shortly after the dialog closes. Fluent discards tabster when the last component using it unmounts, forgetting what it hid, so each app's root holds it for the page's life: the dashboard shell (`useModalHost`) and the site's provider. Without that, a dialog that closed as the last user, as the sign-out dialog does, left the page hidden until a reload (#315).
- The same hiding covers everything outside the open modal, so a live region inside the app's root isn't read out while a modal is open. The dashboard's toasts render in a portal of their own at the end of `<body>`, marked `data-tabster-never-hide` (the mark of Fluent's `useDangerousNeverHidden_unstable`, which its own screen-reader announcer uses), so a toast that comes while a dialog is open, such as a failed sign-out, is still read out (#352). Only toasts go there: the rest of the page belongs behind the modal. xomoni.com has no toasts; its notices sit in the page, next to what they are about.

## Alternatives considered

- **Mantine 8:** the strongest dashboard component set, with CSS Modules. It was not chosen: the maintainer preferred Fluent's look.
- **Radix Themes, MUI:** fewer ready-made dashboard pieces (Radix), or a heavier runtime and a Google look (MUI).
- **Ionic React:** built for mobile apps. It looks like one on a desktop dashboard and imposes its own routing.
- **Keep Tailwind with our own components:** what we had; the maintainer wants a richer, consistent design system instead.
