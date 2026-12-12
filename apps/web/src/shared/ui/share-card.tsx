/**
 * xomoni.com's share cards (#513): the 1200 × 630 PNG under a link shared on LinkedIn, Facebook, X, WhatsApp, Telegram,
 * Slack, Discord, iMessage, Bluesky or Mastodon. Each `opengraph-image.tsx` route draws its card here, with
 * `next/og`'s `ImageResponse`, once, at build time: the card reads only files in the repository, never a request, a
 * cookie or anyone's data.
 *
 * The card is in Xomoni's brand (the console's brand book, #599): the logotype in colour from `public/brand-kit`, which
 * `apps/extension/scripts/make-icons.mjs` writes from the one drawing (ADR-0054), the logo's ink and four colours, and
 * Sky material's fonts (ADR-0064): Gloock for the headline, display words well over 32 px, and Onest for the rest.
 * Satori, which draws the card, reads neither variable fonts nor WOFF2, so the card has static TrueType copies of its
 * own in `fonts/` (SIL Open Font License, `licenses/fonts/`), read from disk so a build needs no network. The logotype, the headline and the subline sit in the middle 630 × 630, so an app that crops the
 * card to a square (WhatsApp, Telegram, iMessage) keeps them; the headline is 56 px, so it still reads at about 26 px
 * in LinkedIn's 552 px wide feed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { SHARE_CARD_SIZE } from '@/shared/config/page-metadata';
import type { ShareCardText } from '@/shared/config/share-cards';

/**
 * The colours a card uses: white, the logo's ink and its four colours (`LOGO_COLOURS` in the brand book), and a grey
 * for the subline that reads at AA on white. `share-card.test.tsx` pins the four to the logo's own files.
 */
export const CARD_COLORS = {
  ground: '#ffffff',
  surface: '#ffffff',
  ink: '#121514',
  muted: '#4a5250',
  stroke: '#e2e6e4',
  red: '#f04438',
  yellow: '#fdb022',
  green: '#12b76a',
  blue: '#2e90fa',
} as const;

/** The logo's four colours in the order of its arms: upper left, upper right, lower left, lower right. */
export const ARM_COLORS = [CARD_COLORS.red, CARD_COLORS.yellow, CARD_COLORS.green, CARD_COLORS.blue] as const;

/** The square in the middle of the card that every crop keeps: as tall as the card, centered. */
export const SAFE_ZONE = {
  left: (SHARE_CARD_SIZE.width - SHARE_CARD_SIZE.height) / 2,
  width: SHARE_CARD_SIZE.height,
} as const;

/** The logotype's height on a card, in pixels; its width follows from its drawing's own proportions. */
export const LOGOTYPE_HEIGHT = 58;

/**
 * The logotype a card draws: the colour version for light grounds, as `make-icons.mjs` writes it from the drawing
 * (`tooling/brand.test.mjs` checks it), relative to the app's folder.
 */
export const LOGOTYPE_FILE = 'public/brand-kit/xomoni-logotype-colour.svg';

/**
 * The files a card reads, from the app's folder: the working directory of `next build`, `next start` and the tests.
 * Each path is written out whole, so the build traces these files only, not the whole project. They are read
 * synchronously, which Next.js counts as a predictable value, so the card is drawn once, at build time.
 */
const read = {
  display: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Gloock-Regular.ttf')),
  regular: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Onest-Regular.ttf')),
  semibold: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Onest-SemiBold.ttf')),
  bold: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Onest-Bold.ttf')),
  logotype: () => readFileSync(join(process.cwd(), 'public/brand-kit/xomoni-logotype-colour.svg')),
};

/** An SVG file as a data URL, which `ImageResponse` draws without fetching anything. */
const svgDataUrl = (svg: Buffer) => `data:image/svg+xml;base64,${svg.toString('base64')}`;

/**
 * An SVG's width over its height, from its `viewBox`, so the logotype is drawn at its own proportions, never
 * stretched (the brand book's first rule). Throws for an SVG without a usable `viewBox`: a card is better not built
 * than built with a distorted logo.
 */
export function viewBoxAspect(svg: string): number {
  const match = /<svg\b[^>]*\sviewBox="([^"]+)"/.exec(svg);
  const [, , width, height] = (match?.[1] ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (width === undefined || height === undefined || !(width > 0) || !(height > 0))
    throw new Error('The logotype has no viewBox with a positive width and height');
  return width / height;
}

/** The card's two families, as Sky material names them: Gloock for display words, Onest for everything else. */
export const CARD_FONTS = { display: 'Gloock', text: 'Onest' } as const;

/** Gloock in its one weight and Onest in the three a card uses, from the app's own static copies. */
function fonts() {
  return [
    { name: CARD_FONTS.display, data: read.display(), weight: 400 as const, style: 'normal' as const },
    { name: CARD_FONTS.text, data: read.regular(), weight: 400 as const, style: 'normal' as const },
    { name: CARD_FONTS.text, data: read.semibold(), weight: 600 as const, style: 'normal' as const },
    { name: CARD_FONTS.text, data: read.bold(), weight: 700 as const, style: 'normal' as const },
  ];
}

/** The pictures a card draws: Xomoni's logotype, as a data URL, with its width over its height. */
export interface CardPictures {
  logotype: string;
  logotypeAspect: number;
}

/**
 * The four colours of the logo's arms, each a soft wash in its own corner of the card, so the card's corners carry the
 * figure's colours where its arms point. Strongest in the corners, which a square crop leaves out, and faint to white
 * behind the words.
 */
const WASHES = [
  `radial-gradient(circle at 0% 0%, ${CARD_COLORS.red}3d 0%, ${CARD_COLORS.red}00 42%)`,
  `radial-gradient(circle at 100% 0%, ${CARD_COLORS.yellow}4d 0%, ${CARD_COLORS.yellow}00 42%)`,
  `radial-gradient(circle at 0% 100%, ${CARD_COLORS.green}3d 0%, ${CARD_COLORS.green}00 42%)`,
  `radial-gradient(circle at 100% 100%, ${CARD_COLORS.blue}3d 0%, ${CARD_COLORS.blue}00 42%)`,
].join(', ');

/** The name a card's headline draws as its logotype, never as letters (#613, ADR-0054). */
export const BRAND_NAME = 'Xomoni';

/**
 * The logotype's height in a headline line, in pixels: the 56 px headline's own height, so the mark stands as tall as
 * the line's capitals and the letters *omoni* sit on its baseline.
 */
export const HEADLINE_LOGOTYPE_HEIGHT = 52;

/** The space between the logotype and the headline's words beside it, in pixels: a word space at 56 px. */
const LOGOTYPE_GAP = 16;

/**
 * One headline line: its words, with each whole word {@link BRAND_NAME} drawn as the logotype at its own proportions
 * (#613). The words beside it lose their edge spaces, as the gap stands for them.
 */
function HeadlineLine({ text, pictures }: { text: string; pictures: CardPictures }) {
  const parts = text.split(new RegExp(`\\b(${BRAND_NAME})\\b`)).filter((part) => part.trim() !== '');
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      {parts.map((part, i) =>
        part === BRAND_NAME ? (
          <div
            key={i}
            data-logotype=""
            style={{
              display: 'flex',
              width: Math.round(HEADLINE_LOGOTYPE_HEIGHT * pictures.logotypeAspect),
              height: HEADLINE_LOGOTYPE_HEIGHT,
              marginLeft: i > 0 ? LOGOTYPE_GAP : 0,
              marginRight: i < parts.length - 1 ? LOGOTYPE_GAP : 0,
              backgroundImage: `url(${pictures.logotype})`,
              backgroundSize: '100% 100%',
              backgroundRepeat: 'no-repeat',
            }}
          />
        ) : (
          <div key={i} style={{ display: 'flex' }}>
            {part.trim()}
          </div>
        ),
      )}
    </div>
  );
}

/** The logo's four colours as a short rule of four bars, under the headline. */
function ColourRule() {
  return (
    <div style={{ display: 'flex', gap: 8, marginTop: 28 }}>
      {ARM_COLORS.map((colour) => (
        <div key={colour} style={{ display: 'flex', width: 36, height: 6, borderRadius: 3, background: colour }} />
      ))}
    </div>
  );
}

/** One card, as `ImageResponse` lays it out (flexbox only, every size in pixels). */
export function ShareCard({ card, pictures }: { card: ShareCardText; pictures: CardPictures }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        display: 'flex',
        fontFamily: CARD_FONTS.text,
        color: CARD_COLORS.ink,
        background: CARD_COLORS.ground,
        backgroundImage: WASHES,
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: SAFE_ZONE.left,
          top: 0,
          width: SAFE_ZONE.width,
          height: SHARE_CARD_SIZE.height,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <div
          style={{
            display: 'flex',
            width: Math.round(LOGOTYPE_HEIGHT * pictures.logotypeAspect),
            height: LOGOTYPE_HEIGHT,
            backgroundImage: `url(${pictures.logotype})`,
            backgroundSize: '100% 100%',
            backgroundRepeat: 'no-repeat',
          }}
        />
        {card.label !== undefined && (
          <div
            style={{
              display: 'flex',
              marginTop: 34,
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: CARD_COLORS.muted,
            }}
          >
            {card.label}
          </div>
        )}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            marginTop: card.label === undefined ? 40 : 14,
            fontFamily: CARD_FONTS.display,
            fontSize: 56,
            fontWeight: 400,
            lineHeight: 1.08,
            letterSpacing: '-0.01em',
          }}
        >
          <HeadlineLine text={card.headline} pictures={pictures} />
          <HeadlineLine text={card.accent} pictures={pictures} />
        </div>
        <ColourRule />
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            marginTop: 26,
            maxWidth: SAFE_ZONE.width - 20,
            fontSize: 26,
            lineHeight: 1.38,
            color: CARD_COLORS.muted,
          }}
        >
          {card.subline.split('\n').map((line) => (
            <div key={line} style={{ display: 'flex' }}>
              {line}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', marginTop: 28, gap: 10 }}>
          {card.facts.map((fact) => (
            <div
              key={fact}
              style={{
                display: 'flex',
                padding: '7px 15px',
                borderRadius: 999,
                fontSize: 20,
                fontWeight: 600,
                color: CARD_COLORS.ink,
                background: CARD_COLORS.surface,
                border: `1.5px solid ${CARD_COLORS.stroke}`,
              }}
            >
              {fact}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The card as a 1200 × 630 PNG response, for an `opengraph-image.tsx` route's default export. Reads Gloock, Onest and the
 * logotype (`public/brand-kit/xomoni-logotype-colour.svg`) from the app's files.
 */
export function shareCardImage(card: ShareCardText): ImageResponse {
  const logotype = read.logotype();
  const pictures = { logotype: svgDataUrl(logotype), logotypeAspect: viewBoxAspect(logotype.toString('utf8')) };
  return new ImageResponse(<ShareCard card={card} pictures={pictures} />, { ...SHARE_CARD_SIZE, fonts: fonts() });
}
