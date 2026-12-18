# ADR-0070: Your journey is a painted chart: an archipelago on a computer, a pocket atlas on a phone, moving as far as the person came

- Status: Accepted
- Date: 2026-12-14

## Context

`/brand`, *Your brand roadmap* since #565, is the home of xomoni.com after sign-in while the brand book is on: a list of eight steps with a card for the step to do now. On 2026-12-13 the founder asked for it to be renamed **Your journey**, with *Journey* in the menu instead of *Roadmap*, and to become a map the traveller walks along: at house 1 while test 1 isn't taken, at house 2 once it is, moving exactly with what the person does.

Three rounds of sketches followed on the design canvas. On 2026-12-14 the founder chose two of them:

- **D3, the archipelago**, for a computer: an antique sea chart, eleven islands, the traveller on a ship.
- **M3, the pocket atlas**, for a phone: a road strip over a carousel of leaning parchment cards. (On 2026-12-17 the founder moved the strip under the cards, titled *Your journey*, its numbers clickable, with no count, traveller, dots or back link, and the page's visible title and lead gone. On 2026-12-18 the strip lost its box and the title *Your journey* moved above the cards, #756; the same day its stops grew to twice their size, the whole strip shown on a computer and sliding sideways on a phone, the founder's pick over two rows or a smaller row there, #758.)

The animated boards were approved with "great care for the animations", and the founder asked for them to be published.

What the site already decided constrains how they are built:

- **The site never renders raw HTML.** Its CSP and Trusted Types forbid it ([ADR-0014](0014-security-headers-and-a-static-csp.md)). A painting made outside React reaches the page as a static SVG tree (`modules/landing`'s `SvgTree`, #595).
- **Styling is Fluent's, with exceptions.** [ADR-0019](0019-fluent-ui-everywhere.md) styles the site with Fluent. A CSS Module is an exception that needs its own decision ([ADR-0053](0053-the-home-hero-is-a-painting.md)).
- **Sky material's rules hold** ([ADR-0064](0064-sky-material-xomonis-own-design-system.md)). Motion that runs longer than 5 seconds needs a Pause button.

## Decision

1. **The page is Your journey.**
   - `/brand`'s title is *Your journey*.
   - The menu's first place is *Journey*, in the sidebar, the phone's bar and the brand pages' tabs.
   - The dashboard's card says *Open your journey*.
   - The code keeps its names (`roadmap.ts`, the tab id `roadmap`). Only the words change.
2. **A map at the top of the page, from the roadmap.** `domain/journey-map.ts` reads the roadmap as eleven stops:
   - stop 0 is the start; stops 1 to 4 are the four tests, one by one; stop 5 is the interview, 6 the analyses, 7 the brand book, 8 its visual identity, 9 its 90-day plan, and 10 content help, which isn't open.
   - **The traveller stands at the next stop**, the first not done. A stop done gets a red seal, even out of order. A test in progress shows how far it is.
   - Once the book is ready, stops 7 to 9 are sealed together, and the traveller rests at stop 9.
   - The map's note carries the roadmap's one button, so the card of the step to do now isn't drawn while the map is.
   - The step-by-step list stays below the map, with every test, analysis and link it had.
3. **The pocket atlas on every screen, the chart in a window under a magnifier.** The atlas (`ui/journey-cards.tsx`) is the map on every screen. The founder first approved the chart for computers, then, after seeing it live on 2026-12-14, chose the atlas everywhere, with the whole chart on demand. *See the whole map* opens the chart (`ui/journey-chart.tsx`, without its counter and note) in a window (`ui/journey-whole-map.tsx`). There, a magnifier (`ui/journey-magnifier.tsx`) draws it 2.5 times larger around the point pressed and follows the pointer or the arrow keys. Escape or a second press puts it down. Both layouts' art is static SVG data, generated from the approved boards by the design library's scripts, made on the server and rendered by `SvgTree`. Their words are real HTML: the note's heading and its button, the cards' titles and chips.
4. **The SVG whitelist grows by what the map needs, and nothing that runs or loads.**
   - New elements: `text` and `tspan` (their words as plain text, which React escapes), `circle`, `rect` and `feDisplacementMap`.
   - New attributes: the font, dash, fill-rule and paint-order attributes, and one hook for motion, `data-part`.
   - `use`, `href`, `style` and handlers stay out.
5. **Two more CSS Modules**: `ui/journey-chart.module.css` and `ui/journey-cards.module.css`. They hold the chart's palette and the carousel's scroll snap, which Fluent's styles don't express. This is an exception to ADR-0019, under ADR-0053's terms.
6. **Lettering: IM Fell English and IM Fell English SC** (SIL Open Font License 1.1).
   - They are self-hosted with `next/font` (`ui/journey-fonts.ts`) and loaded only on this page.
   - The note uses Sky material's Gloock and Onest.
7. **The map moves as far as the person came since they last saw it.**
   - Once the map has settled, the browser keeps where the traveller stands in a first-party cookie, `xomoni_journey_seen`.
     - It holds the position only: the stop, the stops sealed, and how far into a test. It holds nothing about the person.
     - It is sent only to `/brand` pages, kept a year, `SameSite=Lax` and `Secure`.
   - The server reads it (`server/pages.ts`) and draws the first frame where the person left off, so nothing flashes.
     - A value this build doesn't write is ignored.
     - On a first visit the map plays the road from the start, unless the account is new.
   - **Forward** is the motion contract of the design library's `round4/MOTION.md`: hold, seal, travel with seals on the stops passed, arrive, then the banner and the note.
   - **Back** (a retake, a new consent) is a 240 ms cross-fade.
   - A person who asked their system for less motion always gets the cross-fade.
   - The idle life after a move lasts at most 5 seconds and never repeats on its own, so no Pause button is needed.
8. **The five tests have no map yet.** While `BRAND_TESTS_V2` is `on`, the five tests take stops 1 to 4's place and need one more island and one more card. Until those are drawn, the page shows the list and its card as before. Production shows the four tests today.

## Consequences

- The home after sign-in shows where the person is at a glance, on any screen, and rewards each step with motion they can see.
- **The page is heavier.** Both layouts' art is server-rendered static SVG, about the weight of the home page's painting. A later change can send only the layout that fits.
- The whitelist has more to guard. Its tests keep proving that nothing linking, styling or scripting can be written.
- The chart and the cards are regenerated from the design library when their look changes. Their art files say so and are never edited by hand.
- The five-test map is follow-up work, as is the scenarios file with its browser tests ([ADR-0068](0068-publish-first-test-after.md)).

## Alternatives considered

- **The position in `localStorage`.** The server can't read it, so the first frame would show where the person is and then jump back to where they were before moving again.
- **Static SVG files under `public/`, shown as images.** An image can't use the page's fonts, and its parts can't move.
- **Hand-written React drawing**, as the tests' card pictures are (#690). The approved art is procedural Python with seeded noise. Porting it by hand would drift from what the founder approved.
- **One layout that scales from phone to computer.** The founder chose two different designs for the two screens.
