# Third-party notices

Xomoni's own code is under the [MIT License](LICENSE). This file lists the third-party works that xomoni.com serves to people's browsers from its own domain, with their licenses. The npm packages the code depends on keep their own licenses in `node_modules` and in `package-lock.json`.

## Fonts

xomoni.com serves these font families itself, from `/_next/static/media/`, through Next.js's `next/font`: the build fetches each family's files once, and no visitor's browser asks Google or any other font service for them. Every one is under the [SIL Open Font License, Version 1.1](https://openfontlicense.org/). Each family's license file, with its copyright notice and any Reserved Font Name, is in [`licenses/fonts/`](licenses/fonts/), exactly as its authors publish it.

The site's own typefaces, on every page (`apps/web/src/app/layout.tsx`):

| Family | Copyright | License file |
| --- | --- | --- |
| Gloock | Copyright 2022 The Gloock Project Authors | [Gloock-OFL.txt](licenses/fonts/Gloock-OFL.txt) |
| Onest | Copyright 2021 The Onest Project Authors | [Onest-OFL.txt](licenses/fonts/Onest-OFL.txt) |
| Vazirmatn | Copyright 2015 The Vazirmatn Project Authors | [Vazirmatn-OFL.txt](licenses/fonts/Vazirmatn-OFL.txt) |

The journey map's lettering (#736), loaded only on Your journey (`apps/web/src/modules/brand/ui/journey-fonts.ts`): IM Fell English, roman and italic, and IM Fell English SC, its small capitals.

| Family | Copyright | License file |
| --- | --- | --- |
| IM Fell English, IM Fell English SC | Copyright (c) 2010, Igino Marini | [IM-Fell-English-OFL.txt](licenses/fonts/IM-Fell-English-OFL.txt) |

The brand book's fifteen fonts (#566), a person's heading and body fonts, loaded only on the pages that show a brand book (`apps/web/src/modules/brand/ui/fonts.ts`, the list in `apps/web/src/modules/brand/domain/fonts.ts`):

| Family | Copyright | License file |
| --- | --- | --- |
| Playfair Display | Copyright 2017 The Playfair Display Project Authors, with Reserved Font Name "Playfair Display" | [Playfair-Display-OFL.txt](licenses/fonts/Playfair-Display-OFL.txt) |
| EB Garamond | Copyright 2017 The EB Garamond Project Authors | [EB-Garamond-OFL.txt](licenses/fonts/EB-Garamond-OFL.txt) |
| Lora | Copyright 2011 The Lora Project Authors, with Reserved Font Name "Lora" | [Lora-OFL.txt](licenses/fonts/Lora-OFL.txt) |
| Merriweather | Copyright 2020 The Merriweather Project Authors, with Reserved Font Name "Merriweather" | [Merriweather-OFL.txt](licenses/fonts/Merriweather-OFL.txt) |
| Source Serif 4 | Copyright 2014 The Source Serif 4 Project Authors | [Source-Serif-4-OFL.txt](licenses/fonts/Source-Serif-4-OFL.txt) |
| Inter | Copyright 2020 The Inter Project Authors | [Inter-OFL.txt](licenses/fonts/Inter-OFL.txt) |
| Source Sans 3 | Copyright 2010-2020 Adobe, with Reserved Font Name 'Source' | [Source-Sans-3-OFL.txt](licenses/fonts/Source-Sans-3-OFL.txt) |
| IBM Plex Sans | Copyright © 2017 IBM Corp., with Reserved Font Name "Plex" | [IBM-Plex-Sans-OFL.txt](licenses/fonts/IBM-Plex-Sans-OFL.txt) |
| Work Sans | Copyright 2019 The Work Sans Project Authors | [Work-Sans-OFL.txt](licenses/fonts/Work-Sans-OFL.txt) |
| Manrope | Copyright 2018 The Manrope Project Authors | [Manrope-OFL.txt](licenses/fonts/Manrope-OFL.txt) |
| Montserrat | Copyright 2024 The Montserrat.Git Project Authors | [Montserrat-OFL.txt](licenses/fonts/Montserrat-OFL.txt) |
| Nunito | Copyright 2014 The Nunito Project Authors | [Nunito-OFL.txt](licenses/fonts/Nunito-OFL.txt) |
| Fraunces | Copyright 2018 The Fraunces Project Authors | [Fraunces-OFL.txt](licenses/fonts/Fraunces-OFL.txt) |
| Space Grotesk | Copyright 2020 The Space Grotesk Project Authors | [Space-Grotesk-OFL.txt](licenses/fonts/Space-Grotesk-OFL.txt) |
| Oswald | Copyright 2016 The Oswald Project Authors | [Oswald-OFL.txt](licenses/fonts/Oswald-OFL.txt) |

The letters of Xomoni's logotype are outlines of Outfit Medium (Copyright 2021 The Outfit Project Authors, [Outfit-OFL.txt](licenses/fonts/Outfit-OFL.txt)), traced once into `apps/extension/scripts/logotype.mjs` (#579); no page loads that font.

Since #645 the site's own fonts are Sky material's ([ADR-0064](docs/adr/0064-sky-material-xomonis-own-design-system.md), `apps/web/src/shared/ui/sky-fonts.ts`), the home page's painted words included: Fraunces and Inter are only fonts a person may choose for their own brand book.

The share cards under a shared link (#513) are drawn at build time in Sky material's fonts, Gloock Regular for the headlines and Onest Regular, SemiBold and Bold for the rest, from static TrueType files in `apps/web/src/shared/ui/fonts/` (Google Fonts' static instances of the same families, licenses above), so a build needs no network; no browser loads those files, only the cards' pictures.

The files are the ones Google Fonts publishes for each family's Latin subset (and, for Vazirmatn, its Arabic one), served unmodified, and never sold on their own. Adding a font to the list means adding its license file here, which `apps/web/src/modules/brand/domain/fonts.test.ts` checks.
