/**
 * xomoni.com's share cards (#513): the 1200 × 630 PNG under a link shared on LinkedIn, Facebook, X, WhatsApp, Telegram,
 * Slack, Discord, iMessage, Bluesky or Mastodon. Each `opengraph-image.tsx` route draws its card here, with
 * `next/og`'s `ImageResponse`, once, at build time: the card reads only files in the repository, never a request, a
 * cookie or anyone's data.
 *
 * The mark, the name and the message sit in the middle 630 × 630, so an app that crops the card to a square (WhatsApp,
 * Telegram, iMessage) keeps them; the headline is 56 px, so it still reads at about 26 px in LinkedIn's 552 px wide
 * feed. The font is
 * Geist, the site's own, from `fonts/` (SIL Open Font License, `fonts/OFL.txt`), read from disk so a build needs no
 * network. Colors are Xomoni's theme's (`@xomoni/fluent-theme`) in light mode, on the site's page color.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { SHARE_CARD_SIZE } from '@/shared/config/page-metadata';
import type { ShareCardText } from '@/shared/config/share-cards';

/** The colors a card uses: the site's page color, Fluent's light text colors and Xomoni's blue (`XOMONI_BRAND`). */
export const CARD_COLORS = {
  page: '#f4f4f1',
  surface: '#ffffff',
  stroke: '#e0e0e0',
  text: '#242424',
  muted: '#424242',
  brand: '#266bbf',
  brandTint: '#ecf2f9',
  glow: 'rgba(67, 135, 219, 0.16)',
  glowFade: 'rgba(67, 135, 219, 0)',
} as const;

/** The square in the middle of the card that every crop keeps: as tall as the card, centered. */
export const SAFE_ZONE = {
  left: (SHARE_CARD_SIZE.width - SHARE_CARD_SIZE.height) / 2,
  width: SHARE_CARD_SIZE.height,
} as const;

/** The dashboard's screenshot (`public/screens/overview.png`, 1440 × 1000, taken from demo data) and the part shown. */
const SHOT = { width: 1440, height: 1000, numbers: { left: 296, top: 245, width: 1088 } } as const;

/** The dashboard's numbers at the card's foot: this wide, and this much of them above the card's lower edge. */
const PEEK = { width: 900, visible: 112 } as const;

/**
 * The files a card reads, from the app's folder: the working directory of `next build`, `next start` and the tests.
 * Each path is written out whole, so the build traces these files only, not the whole project. They are read
 * synchronously, which Next.js counts as a predictable value, so the card is drawn once, at build time.
 */
const read = {
  regular: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Geist-Regular.ttf')),
  semibold: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Geist-SemiBold.ttf')),
  bold: () => readFileSync(join(process.cwd(), 'src/shared/ui/fonts/Geist-Bold.ttf')),
  logo: () => readFileSync(join(process.cwd(), 'public/logo.png')),
  dashboard: () => readFileSync(join(process.cwd(), 'public/screens/overview.png')),
};

/** A PNG as a data URL, which `ImageResponse` draws without fetching anything. */
const dataUrl = (png: Buffer) => `data:image/png;base64,${png.toString('base64')}`;

/** Geist in the three weights a card uses, from the app's own copy. */
function fonts() {
  return [
    { name: 'Geist', data: read.regular(), weight: 400 as const, style: 'normal' as const },
    { name: 'Geist', data: read.semibold(), weight: 600 as const, style: 'normal' as const },
    { name: 'Geist', data: read.bold(), weight: 700 as const, style: 'normal' as const },
  ];
}

/** The pictures a card draws: Xomoni's mark and, for some cards, the dashboard's screenshot. */
interface CardPictures {
  logo: string;
  dashboard: string | null;
}

/** The dashboard's row of numbers, framed like a window, rising from the card's lower edge behind the words. */
function DashboardPeek({ src }: { src: string }) {
  const scale = PEEK.width / SHOT.numbers.width;
  return (
    <div
      style={{
        position: 'absolute',
        left: (SHARE_CARD_SIZE.width - PEEK.width) / 2 - 14,
        top: SHARE_CARD_SIZE.height - PEEK.visible,
        width: PEEK.width + 28,
        height: PEEK.visible + 40,
        display: 'flex',
        padding: 14,
        borderRadius: 18,
        background: CARD_COLORS.surface,
        border: `1px solid ${CARD_COLORS.stroke}`,
        boxShadow: '0 -8px 40px rgba(36, 36, 36, 0.08)',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          width: PEEK.width,
          height: PEEK.visible,
          backgroundImage: `url(${src})`,
          backgroundSize: `${SHOT.width * scale}px ${SHOT.height * scale}px`,
          backgroundPosition: `${-SHOT.numbers.left * scale}px ${-SHOT.numbers.top * scale}px`,
          backgroundRepeat: 'no-repeat',
        }}
      />
    </div>
  );
}

/**
 * One shoe print of Xomoni's mark (`apps/extension/scripts/icon.mjs`), in the mark's own units, toes up: the sole's two
 * ellipses and the heel with its flat front. `side` mirrors it: 1 the right foot, −1 the left. A function, not a
 * component: `ImageResponse` takes only plain elements inside an `<svg>`.
 */
function shoePrint(side: 1 | -1) {
  return (
    <g transform={`scale(${side} 1)`}>
      <ellipse cx="0.04" cy="-0.4" rx="0.38" ry="0.46" />
      <ellipse cx="-0.03" cy="0.1" rx="0.27" ry="0.34" />
      <path d="M -0.298 0.52 L 0.258 0.52 A 0.33 0.26 0 1 1 -0.298 0.52 Z" />
    </g>
  );
}

/** Where the card's faint steps walk: two pairs at the sides, clear of the middle square and of the dashboard. */
const TRAIL = [
  { x: 130, y: 330, size: 70 },
  { x: 1070, y: 170, size: 70 },
] as const;

/**
 * Xomoni's two steps, large and faint in its blue at each side of the card: the mark's footprint, walking up and to
 * the right as on the mark, the newer step ahead.
 */
function Footprints() {
  return (
    <svg
      width={SHARE_CARD_SIZE.width}
      height={SHARE_CARD_SIZE.height}
      viewBox={`0 0 ${SHARE_CARD_SIZE.width} ${SHARE_CARD_SIZE.height}`}
      style={{ position: 'absolute', left: 0, top: 0 }}
    >
      {TRAIL.map(({ x, y, size }) => (
        <g key={`${x},${y}`} transform={`translate(${x} ${y}) rotate(24) scale(${size})`}>
          <g transform="translate(0.62 -0.56)" fill={CARD_COLORS.brand} opacity={0.1}>
            {shoePrint(1)}
          </g>
          <g transform="translate(-0.62 0.56)" fill={CARD_COLORS.brand} opacity={0.055}>
            {shoePrint(-1)}
          </g>
        </g>
      ))}
    </svg>
  );
}

/** One card, as `ImageResponse` lays it out (flexbox only, every size in pixels). */
export function ShareCard({ card, pictures }: { card: ShareCardText; pictures: CardPictures }) {
  const dashboard = card.dashboard ? pictures.dashboard : null;
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        position: 'relative',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        fontFamily: 'Geist',
        color: CARD_COLORS.text,
        background: CARD_COLORS.page,
        backgroundImage: `radial-gradient(ellipse 70% 80% at 50% 0%, ${CARD_COLORS.glow}, ${CARD_COLORS.glowFade})`,
      }}
    >
      <Footprints />
      <div
        style={{
          position: 'absolute',
          left: SAFE_ZONE.left,
          top: 0,
          width: SAFE_ZONE.width,
          height: dashboard === null ? SHARE_CARD_SIZE.height : SHARE_CARD_SIZE.height - PEEK.visible,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            style={{
              display: 'flex',
              width: 60,
              height: 60,
              backgroundImage: `url(${pictures.logo})`,
              backgroundSize: '60px 60px',
            }}
          />
          <div style={{ fontSize: 44, fontWeight: 700, letterSpacing: '-0.02em' }}>Xomoni</div>
        </div>
        {card.label !== undefined && (
          <div
            style={{
              display: 'flex',
              marginTop: 26,
              padding: '6px 18px',
              borderRadius: 999,
              fontSize: 22,
              fontWeight: 600,
              color: CARD_COLORS.brand,
              background: CARD_COLORS.brandTint,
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
            marginTop: card.label === undefined ? 30 : 18,
            fontSize: 56,
            fontWeight: 700,
            lineHeight: 1.06,
            letterSpacing: '-0.035em',
          }}
        >
          <div style={{ display: 'flex' }}>{card.headline}</div>
          <div style={{ display: 'flex', color: CARD_COLORS.brand }}>{card.accent}</div>
        </div>
        <div
          style={{
            display: 'flex',
            marginTop: 20,
            maxWidth: 580,
            fontSize: 28,
            lineHeight: 1.36,
            color: CARD_COLORS.muted,
          }}
        >
          {card.subline}
        </div>
        <div style={{ display: 'flex', marginTop: 24, gap: 10 }}>
          {card.facts.map((fact) => (
            <div
              key={fact}
              style={{
                display: 'flex',
                padding: '6px 13px',
                borderRadius: 999,
                fontSize: 18,
                fontWeight: 600,
                color: CARD_COLORS.muted,
                background: CARD_COLORS.surface,
                border: `1px solid ${CARD_COLORS.stroke}`,
              }}
            >
              {fact}
            </div>
          ))}
        </div>
      </div>
      {dashboard !== null && <DashboardPeek src={dashboard} />}
    </div>
  );
}

/**
 * The card as a 1200 × 630 PNG response, for an `opengraph-image.tsx` route's default export. Reads Geist, the mark
 * (`public/logo.png`) and, for a card with `dashboard`, the dashboard's screenshot from the app's files.
 */
export function shareCardImage(card: ShareCardText): ImageResponse {
  const pictures = { logo: dataUrl(read.logo()), dashboard: card.dashboard ? dataUrl(read.dashboard()) : null };
  return new ImageResponse(<ShareCard card={card} pictures={pictures} />, { ...SHARE_CARD_SIZE, fonts: fonts() });
}
