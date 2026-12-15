# ADR-0054: The logo is a chromosome figure in four colours, with a logotype

- Status: Accepted
- Date: 2026-12-04
- Amended: 2026-12-06 (#613): in a title, the name is the logotype, not the word ([below](#amendment-613-the-name-in-a-title-is-the-logotype))
- Amended: 2026-12-07 (#623): a page's main heading too; one logotype for the whole site ([below](#amendment-623-the-main-headings-and-one-logotype))

## Context

Xomoni's mark was two shoe prints on a blue tile ([ADR-0035](0035-xomoni-has-its-own-mark.md)), drawn when Xomoni was a *digital footprint manager*. Xomoni is now a personal-branding service: it helps a person find the path and the values of their professional life, gives them a brand book, and helps them live it. Shoe prints being tidied say nothing about that.

The founder set the brief on 2026-12-04: the X of the name becomes DNA, because Xomoni gives a person the DNA of their professional life; the mark must feel dynamic; it must still be one cross, read as the letter; and it carries the four primary colours. Three rounds of black-and-white sketches and one round of colour studies followed. The founder approved the form (round 3, sketch 06, with the head of sketch 10) and the colour treatment *Four Arms*.

ADR-0035 refused any letter X, because Xomoni works on X and a mark like X Corp's can read as a claim of affiliation, the likeliest cause of a trademark refusal in the Chrome Web Store.

## Decision

1. **The mark** (#579) is an X drawn as a chromosome, with a dot above it.
   - Two strands cross once, as half a turn of a double helix seen from the front. They are thick, with round ends and a narrow waist, and the upper arms are shorter than the lower ones, as on a chromosome.
   - The dot sits above the upper arms on the body's axis, so the mark also reads as a person with raised arms.
   - The whole figure leans 11° clockwise.
   - It stands on no tile: the ground around it is transparent.
2. **The colours** are red `#F04438`, yellow `#FDB022`, green `#12B76A` and blue `#2E90FA`, one per arm: red upper left, yellow upper right, green lower left, blue lower right. The strand that rises to the right is in front, and each strand blends its two colours where it passes the crossing. The head is red.
3. **The logotype** is the mark standing for the X, followed by the letters *omoni* in Outfit Medium, drawn as outlines. The mark's height, from the feet to the top of the head, is 0.98 of the em, and its feet stand on the letters' baseline. The letters take the text's color: near-black on light grounds, white on dark ones.
4. **It is drawn in code, once.** `apps/extension/scripts/icon.mjs` holds the mark's geometry and colours and renders it as PNG or SVG; `scripts/logotype.mjs` holds the letters' outlines. `npm run icons -w @xomoni/extension` writes every copy:
   - the extension's icons, and `icons/omoni.svg`, the letters its sidebar shows after the mark;
   - the website's favicon, Apple touch icon (on white, since Apple shows transparent pixels as black) and header logo, which Supabase's emails also load, and `public/omoni.svg`;
   - the master files in `docs/brand`: the mark as SVG and as a 512-pixel PNG, and the logotype for light and for dark grounds.

   `npm run store:images -w @xomoni/extension` writes the stores' icons, screenshots and promo tile. `npm run brand:files -w @xomoni/extension` writes the files people use outside the code into `docs/brand/logo`: the mark and the logotype in colour, in colour for dark grounds, in black and in white, as SVG, PNG and PDF. `tooling/brand.test.mjs` fails when a committed copy no longer matches the drawing.
5. **This replaces decision 1 of ADR-0035** (the shoe prints) and its refusal of a letter. Decisions 2 to 4 of ADR-0035 stand: one drawing, no platform's mark for Xomoni or for the platform, and the exception for a third party's own button.
6. **The mark stays clear of X Corp's.** It is a figure in four colours with a head, round limbs and a lean; X Corp's mark is a black-and-white geometric letter. Xomoni never draws the mark in one flat colour on a dark square or disc, never sets it beside X's name as if it named X, and still names X in words only.

## Consequences

- The logo now says what Xomoni is for: a person, and the DNA of their professional life.
- People who know the blue tile see a new icon in the toolbar, the header, the emails and the stores.
- The interfaces show the logotype with the letters as a mask image, so they follow the theme's text color, and keep the word *Xomoni* as text for screen readers.
- **A store reviewer may still read an X-shaped mark on an extension that works on X as a reference to X.** The mark is far from X Corp's, but ADR-0035's risk is no longer zero. If a store refuses the listing for it, the fallback is to submit the mark with the logotype, where it clearly reads as the first letter of *Xomoni*, and to answer the refusal with this ADR.
- The letters are outlines of Outfit, under the SIL Open Font License 1.1 (`licenses/fonts/Outfit-OFL.txt`). No interface loads the font.
- A change to the mark is a change to `icon.mjs`, followed by the three commands. The tests say which copy is stale.

## Alternatives considered

- **Keeping the shoe prints:** they belong to the digital footprint manager, not to a personal-branding service.
- **A helix with several turns:** refused by the founder. The letter X is lost after the first turn.
- **Rungs between the strands, rotating blades, slices, a swoosh** (rounds 1 to 3): the clearest references to DNA, but they read as a diagram, not as a logo, and they break up at 16 pixels.
- **The chromosome without the head:** approved as a form, then the founder added the head, so the mark holds the person as well as the DNA.
- **Other colour treatments** (one gradient top to bottom, a diagonal, a colour wheel, two warm and cool strands, soft blobs, flat colours, a radial from the head, translucent overlap): *Four Arms* keeps all four colours distinct down to 16 pixels and gives each arm a meaning.
- **Google's own four colours:** refused. The tones are shifted so the mark doesn't borrow another company's palette.

## Amendment (#613): the name in a title is the logotype

On 2026-12-06 the founder saw *Sign in to Xomoni* in the sign-in window's title, with the name set as a word in the hero's italic and a plain letter X. The X must be the logo: the brand's identity was not followed.

### Decision

1. **In a title, the name is the logotype** (decision 3): the mark stands for the X, then come the letters *omoni*.
   - It is drawn inside the line of the title. The logotype's em is 0.9 of the title's, so its letters stand about as tall as the title's lowercase, and the mark rises above its capitals as the X does in the logotype.
   - At that size the line is no taller than without it. The box is lowered by the letters' overshoot, so their baseline is the title's.
   - The mark is its colour file, `public/brand-kit/xomoni-mark-colour.svg`. The letters are `public/omoni.svg` as a mask, so they take the title's ink, as decision 3 asks. Both are pictures, so no id in them can meet another copy of the title in the page. In forced colours, the letters take the system's text colour.
   - The word stays in the text, out of sight, so the heading's name, screen readers and copied text still say *Xomoni*.
2. **The logotype is never slanted or underlined.** A painted title puts its last word in the hero's italic over a squiggle (ADR-0058). A title that ends with the name has no italic word.
3. **One place draws it:** `PaintedTitle` (`modules/auth/ui/painted-title.tsx`), for every painted title. Those are the sign-in and sign-up windows, `/welcome` and the console's sign-in. The rule is also in `docs/brand/README.md` and the console's brand book.
4. **Running text, eyebrows, labels and buttons keep the word**, as any sentence would.

### Consequences

- The name looks the same in the header and in the titles: the logotype, never a typed X.
- The titles depend on two small files from the site. When one can't load, the title keeps its size and its name. A missing mask hides the letters rather than painting a block.

### Alternatives considered

- **Only the mark in place of the X, with *omoni* in the title's italic serif.** That redraws the logotype in another typeface, which decision 3 and the brand's rules forbid.
- **The logotype at the title's full em.** The mark would make the line taller and push the title down.
- **The logotype's SVG inline in the page.** Its gradients have ids, and a hidden copy of the title elsewhere in the page would take them over, as the hero's sky did before #608.

## Amendment (#623): the main headings, and one logotype

On 2026-12-07 the founder asked for the page headings that name Xomoni to show the logo too.

### Decision

1. **A page's main heading writes the name as the logotype**, as the painted titles do: `/install`'s *Install Xomoni*. The console's title, *Xomoni console*, has shown it since Sky material (#645): the header's own `Logo`, which also links home.
2. **One logotype for text:** `shared/ui/logotype.tsx`, which `PaintedTitle` uses too.
   - Its em is 0.9 of the text's, so its mark reaches 16 pixels, decision 3's smallest, in text of 19 pixels. Smaller text keeps the word.
3. **The word stays** in running text, labels, buttons, the small titles of cards, steps and dialogs, and the legal pages. It stays beside X's name as well (*On X, Xomoni always*): decision 6 keeps the mark from standing next to X's name as if it named X.

### Consequences

- The name looks the same in the painted titles and in `/install`'s heading.
- A heading added later chooses: the logotype if it is the page's main heading, the word if it is a small title.
