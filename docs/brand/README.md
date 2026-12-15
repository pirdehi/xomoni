# Xomoni's logo

The logo is an X drawn as a chromosome with a dot above it, so it also reads as a person with raised arms, in four colours. The logotype is the mark, standing for the X, followed by the letters *omoni* ([ADR-0054](../adr/0054-the-logo-is-a-chromosome-figure-in-four-colours.md)).

Every file here is written by a script from one drawing. Don't edit them by hand: change [`apps/extension/scripts/icon.mjs`](../../apps/extension/scripts/icon.mjs) or [`logotype.mjs`](../../apps/extension/scripts/logotype.mjs), then run:

```bash
npm run icons -w @xomoni/extension        # the icons, the four master files in this folder, and the website's brand-kit
npm run brand:files -w @xomoni/extension  # the files in logo/
```

## Which file to use

The files are in [`logo/`](logo), as SVG (`svg/`), PNG (`png/`) and PDF (`pdf/`). Each name is `xomoni-<shape>-<version>`:

- **Shape:** `mark` is the figure alone. `logotype` is the figure and the letters.
- **Version:**

| Version | What it is | Use it on |
| --- | --- | --- |
| `colour` | The four colours, with near-black letters | White and light grounds |
| `colour-on-dark` | The four colours, with white letters (logotype only) | Black and dark grounds |
| `black` | One colour, black | Light grounds, where colour can't be printed |
| `white` | One colour, white | Dark grounds, where colour can't be printed |

- A name that ends in `-on-white` or `-on-black` has that ground filled in. The others are transparent. The SVGs are transparent only.
- The PNGs are 1024 pixels wide for the mark and 2400 for the logotype. Use the SVG or the PDF for anything larger, or for print.

## The colours

| | Hex | Where |
| --- | --- | --- |
| Red | `#F04438` | Upper left arm, and the head |
| Yellow | `#FDB022` | Upper right arm |
| Green | `#12B76A` | Lower left arm |
| Blue | `#2E90FA` | Lower right arm |
| Ink | `#121514` | The letters, on light grounds |

## Rules

- Keep the figure's lean and its proportions. Don't stretch it, rotate it or redraw it.
- Leave clear space around the logo of at least the head's width.
- Don't set the mark in one flat colour on a dark square or disc next to X's name: it must never read as X Corp's mark (ADR-0054, decision 6).
- In a title or a page's main heading, write the name as the logotype: the mark stands for the X, then *omoni*, on the line's baseline, as the website's painted titles and `/install`'s heading do (#613, #623). On the website, `shared/ui/logotype.tsx` draws it, in text of 19 pixels or more, so the mark is never under 16 pixels. Never slant or underline it.
- Keep *Xomoni* in words in running text, labels, buttons, the small titles of cards, steps and dialogs, and legal pages. Keep it in words beside X's name too, where the mark could read as X's (ADR-0054, decision 6).
- The letters are outlines of Outfit Medium, under the SIL Open Font License 1.1. No file needs the font.

The super-admin console shows all of this as a page, *Brand book* (`/product/brand-book`, #599), with the typefaces in use and what is still to decide. It serves the seven SVGs from `apps/web/public/brand-kit`, written by the same script.

`icon-concepts.png` is the sheet of concepts for the earlier mark ([ADR-0035](../adr/0035-xomoni-has-its-own-mark.md)).
