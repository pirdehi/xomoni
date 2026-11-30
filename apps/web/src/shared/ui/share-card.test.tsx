import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { SHARE_CARD_SIZE } from '@/shared/config/page-metadata';
import { SHARE_CARDS, type ShareCardName } from '@/shared/config/share-cards';
import { CARD_COLORS, SAFE_ZONE, ShareCard, shareCardImage } from './share-card';

const NAMES = Object.keys(SHARE_CARDS) as ShareCardName[];

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(String.fromCharCode(...bytes.subarray(1, 4))).toBe('PNG');
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** Every string a card's element tree holds, in order: what `ImageResponse` writes on it. */
function textOf(node: ReactNode): string[] {
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap(textOf);
  if (node && typeof node === 'object' && 'props' in node) {
    const element = node as ReactElement<{ children?: ReactNode }>;
    if (typeof element.type === 'function') {
      const render = element.type as (props: unknown) => ReactNode;
      return textOf(render(element.props));
    }
    return textOf(element.props.children);
  }
  return [];
}

/** The first element in the tree whose style has `position: absolute` and `left` at `left`. */
function columnAt(node: ReactNode, left: number): { left: number; width: number } | null {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const found = columnAt(child, left);
      if (found) return found;
    }
    return null;
  }
  if (!node || typeof node !== 'object' || !('props' in node)) return null;
  const element = node as ReactElement<{ children?: ReactNode; style?: Record<string, unknown> }>;
  if (typeof element.type === 'function')
    return columnAt((element.type as (p: unknown) => ReactNode)(element.props), left);
  const style = element.props.style;
  if (style?.position === 'absolute' && style.left === left) return { left, width: style.width as number };
  return columnAt(element.props.children, left);
}

const PICTURES = { logo: 'data:image/png;base64,AA==', dashboard: 'data:image/png;base64,AA==' };

describe('ShareCard (#513)', () => {
  it('writes the mark’s name, the page’s label, both headline lines, the subline and the facts', () => {
    for (const name of NAMES) {
      const card = SHARE_CARDS[name];
      const text = textOf(<ShareCard card={card} pictures={PICTURES} />);
      expect(text, name).toEqual(
        [
          'Xomoni',
          ...(card.label === undefined ? [] : [card.label]),
          card.headline,
          card.accent,
          card.subline,
          ...card.facts,
        ].filter(Boolean),
      );
    }
  });

  it('keeps the name and the message in the middle square, which every crop keeps', () => {
    expect(SAFE_ZONE).toEqual({ left: 285, width: 630 });
    const column = columnAt(<ShareCard card={SHARE_CARDS.home} pictures={PICTURES} />, SAFE_ZONE.left);
    expect(column).toEqual({ left: 285, width: 630 });
  });

  it('uses the site’s page color and Xomoni’s blue', () => {
    expect(CARD_COLORS.page).toBe('#f4f4f1');
    expect(CARD_COLORS.brand).toBe('#266bbf');
  });

  it('draws the dashboard only for a card that asks for it and has the picture', () => {
    // The dashboard's frame is the one absolute box that starts 136 px from the left: (1200 − 900) / 2 − 14.
    const peek = (name: ShareCardName, dashboard: string | null) =>
      columnAt(<ShareCard card={SHARE_CARDS[name]} pictures={{ ...PICTURES, dashboard }} />, 136);
    expect(SHARE_CARDS.home.dashboard).toBe(true);
    expect(peek('home', PICTURES.dashboard)).not.toBeNull();
    expect(peek('home', null)).toBeNull();
    expect(SHARE_CARDS.privacy.dashboard).toBe(false);
    expect(peek('privacy', PICTURES.dashboard)).toBeNull();
  });
});

describe('shareCardImage (#513)', () => {
  it.each(NAMES)('draws the %s card as a 1200 × 630 PNG under 300 KB', async (name) => {
    const response = shareCardImage(SHARE_CARDS[name]);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(pngSize(bytes)).toEqual(SHARE_CARD_SIZE);
    expect(bytes.byteLength).toBeGreaterThan(20_000);
    expect(bytes.byteLength).toBeLessThan(300 * 1024);
  });

  it('draws the same card every time: it reads only the repository’s files, never a request', async () => {
    const first = new Uint8Array(await shareCardImage(SHARE_CARDS.terms).arrayBuffer());
    const second = new Uint8Array(await shareCardImage(SHARE_CARDS.terms).arrayBuffer());
    expect(second).toEqual(first);
  });
});
