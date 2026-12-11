// Renders every copy of the logo from the drawing in icon.mjs and the letters in logotype.mjs
// (`npm run icons -w @xomoni/extension`): the extension's icons, the website's favicons, Apple touch icon and header
// logo, the letters "omoni" that follow the mark in both, and the brand's master files in docs/brand.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iconIco, iconPng, markSvg } from './icon.mjs';
import { lettersSvg, logotypeSvg } from './logotype.mjs';

const EXT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const WEB = resolve(EXT, '../web');
const BRAND = resolve(EXT, '../../docs/brand');
mkdirSync(BRAND, { recursive: true });

for (const size of [16, 32, 48, 128]) writeFileSync(resolve(EXT, `public/icons/icon${size}.png`), iconPng(size));

// The favicons and the logo in the site's header and in Supabase's emails: the figure alone, on no tile.
// `favicon.ico` is for what asks for it by name, such as link previews and older browsers (#513).
writeFileSync(resolve(WEB, 'src/app/icon.png'), iconPng(128));
writeFileSync(resolve(WEB, 'src/app/favicon.ico'), iconIco([16, 32, 48]));
writeFileSync(resolve(WEB, 'public/logo.png'), iconPng(128));
// Apple shows a touch icon's transparent pixels as black, so this one stands on white.
writeFileSync(resolve(WEB, 'src/app/apple-icon.png'), iconPng(180, { backdrop: true }));

// The letters after the mark, shown as a mask in the text's color (light and dark themes).
writeFileSync(resolve(EXT, 'public/icons/omoni.svg'), lettersSvg());
writeFileSync(resolve(WEB, 'public/omoni.svg'), lettersSvg());

// The master files: the mark, and the logotype for light and for dark grounds.
writeFileSync(resolve(BRAND, 'xomoni-mark.svg'), markSvg());
writeFileSync(resolve(BRAND, 'xomoni-mark-512.png'), iconPng(512));
writeFileSync(resolve(BRAND, 'xomoni-logotype.svg'), logotypeSvg());
writeFileSync(resolve(BRAND, 'xomoni-logotype-on-dark.svg'), logotypeSvg({ ink: '#ffffff' }));
// The logo's versions as xomoni.com serves them, for the console's brand book to show and to offer as downloads (#599).
const KIT = resolve(WEB, 'public/brand-kit');
mkdirSync(KIT, { recursive: true });
writeFileSync(resolve(KIT, 'xomoni-mark-colour.svg'), markSvg());
writeFileSync(resolve(KIT, 'xomoni-mark-black.svg'), markSvg({ mono: '#000000' }));
writeFileSync(resolve(KIT, 'xomoni-mark-white.svg'), markSvg({ mono: '#ffffff' }));
writeFileSync(resolve(KIT, 'xomoni-logotype-colour.svg'), logotypeSvg());
writeFileSync(resolve(KIT, 'xomoni-logotype-colour-on-dark.svg'), logotypeSvg({ ink: '#ffffff' }));
writeFileSync(resolve(KIT, 'xomoni-logotype-black.svg'), logotypeSvg({ ink: '#000000', mono: true }));
writeFileSync(resolve(KIT, 'xomoni-logotype-white.svg'), logotypeSvg({ ink: '#ffffff', mono: true }));
console.log('icons written');
