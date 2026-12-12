import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { LOGO_COLOURS } from '@/modules/admin/domain/brand-book';
import { REPLACED_FONTS, SKY_TYPE } from '@/modules/admin/domain/materials';
import { SHARE_CARD_SIZE } from '@/shared/config/page-metadata';
import { SHARE_CARDS, type ShareCardName } from '@/shared/config/share-cards';
import {
  ARM_COLORS,
  CARD_COLORS,
  CARD_FONTS,
  LOGOTYPE_FILE,
  HEADLINE_LOGOTYPE_HEIGHT,
  LOGOTYPE_HEIGHT,
  SAFE_ZONE,
  ShareCard,
  shareCardImage,
  viewBoxAspect,
} from './share-card';

const NAMES = Object.keys(SHARE_CARDS) as ShareCardName[];

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(String.fromCharCode(...bytes.subarray(1, 4))).toBe('PNG');
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/** An element's props, as the tests read them. */
type Props = { children?: ReactNode; style?: Record<string, unknown> };

/** Every element of a card's tree, function components rendered, depth first. */
function elementsOf(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap(elementsOf);
  if (!node || typeof node !== 'object' || !('props' in node)) return [];
  const element = node as ReactElement<Props>;
  if (typeof element.type === 'function') return elementsOf((element.type as (p: unknown) => ReactNode)(element.props));
  return [element, ...elementsOf(element.props.children)];
}

/** Every string a card's element tree holds, in order: what `ImageResponse` writes on it. */
function textOf(node: ReactNode): string[] {
  if (typeof node === 'string' || typeof node === 'number') return [String(node)];
  if (Array.isArray(node)) return (node as ReactNode[]).flatMap(textOf);
  if (node && typeof node === 'object' && 'props' in node) {
    const element = node as ReactElement<Props>;
    if (typeof element.type === 'function') return textOf((element.type as (p: unknown) => ReactNode)(element.props));
    return textOf(element.props.children);
  }
  return [];
}

/** The logotype's file, as the card reads it from the app's folder (the tests' working directory). */
const LOGOTYPE_SVG = readFileSync(join(process.cwd(), LOGOTYPE_FILE), 'utf8');

/** A headline line's words as the card writes them: the name is the logotype, a picture, so its letters aren't there. */
const headlineWords = (line: string) =>
  line
    .split(/\bXomoni\b/)
    .map((part) => part.trim())
    .filter((part) => part !== '');

const PICTURES = { logotype: 'data:image/svg+xml;base64,AA==', logotypeAspect: 3.5 };

describe('ShareCard (#513)', () => {
  it('writes the page’s label, both headline lines, the subline’s lines and the facts, and nothing else', () => {
    for (const name of NAMES) {
      const card = SHARE_CARDS[name];
      expect(textOf(<ShareCard card={card} pictures={PICTURES} />), name).toEqual([
        ...(card.label === undefined ? [] : [card.label]),
        ...headlineWords(card.headline),
        ...headlineWords(card.accent),
        ...card.subline.split('\n'),
        ...card.facts,
      ]);
    }
  });

  it('sets its words in Sky material’s fonts: Gloock for the headline only, Onest for the rest', () => {
    const sky = SKY_TYPE.map((typeface) => typeface.name);
    expect(sky).toEqual(expect.arrayContaining([CARD_FONTS.display, CARD_FONTS.text]));
    for (const name of Object.values(CARD_FONTS)) expect(REPLACED_FONTS, name).not.toContain(name);
    for (const name of NAMES) {
      const card = SHARE_CARDS[name];
      const set = elementsOf(<ShareCard card={card} pictures={PICTURES} />).filter(
        (element) => element.props.style?.fontFamily !== undefined,
      );
      expect(
        set.map((element) => element.props.style?.fontFamily),
        name,
      ).toEqual([CARD_FONTS.text, CARD_FONTS.display]);
      const display = set[1]!;
      // Gloock is for display words of 32 px and up, in its one weight.
      expect(display.props.style?.fontSize as number, name).toBeGreaterThanOrEqual(32);
      expect(display.props.style?.fontWeight, name).toBe(400);
      expect(textOf(display), name).toEqual([...headlineWords(card.headline), ...headlineWords(card.accent)]);
    }
  });

  it('reads its fonts as static TrueType files, which the drawing library takes, each with its license', () => {
    const files = ['Gloock-Regular', 'Onest-Regular', 'Onest-SemiBold', 'Onest-Bold'];
    for (const file of files) {
      const bytes = readFileSync(join(process.cwd(), `src/shared/ui/fonts/${file}.ttf`));
      // TrueType's version tag, then the table directory: no `fvar`, so not a variable font.
      expect(bytes.readUInt32BE(0), file).toBe(0x00010000);
      const tables = Array.from({ length: bytes.readUInt16BE(4) }, (_, i) =>
        bytes.subarray(12 + 16 * i, 16 + 16 * i).toString('latin1'),
      );
      expect(tables, file).toEqual(expect.arrayContaining(['cmap', 'glyf', 'name']));
      expect(tables, file).not.toContain('fvar');
      const family = file.split('-')[0]!;
      expect(readFileSync(join(process.cwd(), `../../licenses/fonts/${family}-OFL.txt`), 'utf8'), file).toMatch(
        /SIL OPEN FONT LICENSE Version 1\.1/i,
      );
    }
  });

  it('keeps the logotype, the headline and the message in the middle square, which every crop keeps', () => {
    expect(SAFE_ZONE).toEqual({ left: 285, width: 630 });
    const column = elementsOf(<ShareCard card={SHARE_CARDS.home} pictures={PICTURES} />).find(
      (element) => element.props.style?.position === 'absolute',
    );
    expect(column?.props.style).toMatchObject({ left: 285, top: 0, width: 630, height: 630 });
    // Everything on the card is inside that column: it is the only box placed on its own.
    const texts = textOf(column!.props.children);
    expect(texts).toEqual(textOf(<ShareCard card={SHARE_CARDS.home} pictures={PICTURES} />));
  });

  it('draws the logotype at its own proportions, never stretched', () => {
    const logo = elementsOf(<ShareCard card={SHARE_CARDS.privacy} pictures={PICTURES} />).find(
      (element) => element.props.style?.backgroundImage === `url(${PICTURES.logotype})`,
    );
    expect(logo?.props.style).toMatchObject({ height: LOGOTYPE_HEIGHT, width: Math.round(LOGOTYPE_HEIGHT * 3.5) });
  });

  it('draws the name in a headline as its logotype, never as letters (#613), at its own proportions', () => {
    expect(SHARE_CARDS.install.headline).toBe('Install Xomoni');
    const elements = elementsOf(<ShareCard card={SHARE_CARDS.install} pictures={PICTURES} />);
    const inline = elements.filter((element) => 'data-logotype' in element.props);
    expect(inline).toHaveLength(1);
    expect(inline[0]!.props.style).toMatchObject({
      backgroundImage: `url(${PICTURES.logotype})`,
      height: HEADLINE_LOGOTYPE_HEIGHT,
      width: Math.round(HEADLINE_LOGOTYPE_HEIGHT * 3.5),
      marginLeft: 16,
      marginRight: 0,
    });
    const words = textOf(<ShareCard card={SHARE_CARDS.install} pictures={PICTURES} />);
    expect(words).toContain('Install');
    expect(words.slice(0, 4)).not.toContain('Install Xomoni');
    // No headline or accent anywhere writes the name as letters.
    for (const name of NAMES)
      for (const line of [SHARE_CARDS[name].headline, SHARE_CARDS[name].accent])
        expect(headlineWords(line).join(' '), name).not.toMatch(/Xomoni/);
  });

  it('uses the logo’s ink and its four colours, as the brand book and the logo’s own file have them', () => {
    const hex = (name: string) => LOGO_COLOURS.find((colour) => colour.name === name)?.hex.toLowerCase();
    expect(CARD_COLORS).toMatchObject({
      red: hex('Red'),
      yellow: hex('Yellow'),
      green: hex('Green'),
      blue: hex('Blue'),
      ink: hex('Ink'),
    });
    for (const colour of [...ARM_COLORS, CARD_COLORS.ink]) expect(LOGOTYPE_SVG, colour).toContain(colour);
    expect(ARM_COLORS).toEqual([CARD_COLORS.red, CARD_COLORS.yellow, CARD_COLORS.green, CARD_COLORS.blue]);
  });

  it('writes the subline in a grey that reads at AA on the card’s white', () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      }) as [number, number, number];
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (luminance(CARD_COLORS.ground) + 0.05) / (luminance(CARD_COLORS.muted) + 0.05);
    expect(ratio).toBeGreaterThan(4.5);
  });
});

describe('viewBoxAspect (#513)', () => {
  it('reads the logotype’s width over its height from its viewBox', () => {
    expect(viewBoxAspect(LOGOTYPE_SVG)).toBeCloseTo(3.5, 1);
    expect(viewBoxAspect('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -970 200 100">')).toBe(2);
    expect(viewBoxAspect('<svg viewBox="0,0,30,10" role="img">')).toBe(3);
  });

  it('refuses an SVG with no viewBox, or one with no width or height, rather than draw a distorted logo', () => {
    for (const svg of [
      '<svg xmlns="http://www.w3.org/2000/svg">',
      '<svg viewBox="0 0 100">',
      '<svg viewBox="0 0 0 100">',
      '<svg viewBox="0 0 100 -5">',
      '<svg viewBox="0 0 wide tall">',
      '<path viewBox="0 0 100 100"/>',
      '',
    ])
      expect(() => viewBoxAspect(svg), svg).toThrow(/no viewBox/);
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

  it('draws a different card for each page', async () => {
    const cards = await Promise.all(
      NAMES.map(async (name) => Buffer.from(await shareCardImage(SHARE_CARDS[name]).arrayBuffer()).toString('base64')),
    );
    expect(new Set(cards).size).toBe(NAMES.length);
  });
});
