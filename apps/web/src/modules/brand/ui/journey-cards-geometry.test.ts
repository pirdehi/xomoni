import { describe, expect, it } from 'vitest';
import { CARDS_GEOMETRY as G } from './journey-cards-geometry';

describe('the pocket atlas’s numbers (#736)', () => {
  it('lays the card out as the board does: a 216 × 170 window in a 236 px page, 97 px apart', () => {
    expect(G.pitch).toBe(97);
    expect(G.winW).toBe(G.cardW - 2 * G.pad);
    expect(G.cardH2 - G.cardH).toBe(6);
    expect(G.carH).toBe(G.cardTop + G.cardH2 + 14);
    expect(G.titleBox).toBe(G.cardW - 2 * G.pad - 8);
    // the window shows 155 chart units across
    expect(G.unit * 155).toBeCloseTo(G.winW, 0);
  });

  it('spaces the strip’s eleven stops evenly, and places every stop on the chart', () => {
    expect(G.strip.xs).toHaveLength(11);
    for (let k = 1; k < 11; k++) expect((G.strip.xs[k] ?? 0) - (G.strip.xs[k - 1] ?? 0)).toBeCloseTo(G.strip.dx);
    expect(G.stops).toHaveLength(11);
  });

  it('runs the road from 0 at the start, further at every stop', () => {
    expect(G.frac).toHaveLength(10);
    expect(G.frac[0]).toBe(0);
    for (let k = 1; k < 10; k++) expect(G.frac[k]).toBeGreaterThan(G.frac[k - 1] ?? 1);
    expect(G.frac[9]).toBeLessThan(1);
  });

  it('knows the advance of every printable character a title may hold', () => {
    const widths: Readonly<Record<string, number>> = G.titleWidths;
    for (let c = 32; c < 127; c++) expect(widths[String.fromCharCode(c)], String.fromCharCode(c)).toBeGreaterThan(0);
  });
});
