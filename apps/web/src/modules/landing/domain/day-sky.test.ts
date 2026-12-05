import { describe, expect, it } from 'vitest';
import { type BandSky, SKY_BANDS, type SkyBand, type SkySize, bandSky, lowestCloud } from './day-sky';

const SIZES: readonly SkySize[] = ['wide', 'narrow'];
const ALL = SKY_BANDS.flatMap((band) => SIZES.map((size) => [band, size] as const));

describe('the day’s sky below How it works (the redesign of 2026-12-05)', () => {
  it('passes through a day in order: the chapters, then the night’s values, privacy and questions, then the dawn', () => {
    expect(SKY_BANDS).toEqual(['book', 'strategy', 'rhythm', 'footprint', 'values', 'trust', 'questions', 'start']);
  });

  it.each(ALL)('draws %s (%s) the same on every call', (band, size) => {
    expect(bandSky(band, size)).toEqual(bandSky(band, size));
  });

  it('gives each band and each size clouds of their own, from different seeds', () => {
    const fingerprints = ALL.filter(([band, size]) => bandSky(band, size).clouds.length > 0).map(([band, size]) =>
      JSON.stringify(bandSky(band, size).clouds.map(({ cloud }) => cloud.puffs)),
    );
    expect(new Set(fingerprints).size).toBe(fingerprints.length);
  });

  it('draws the wide canvas 1440 across and the phone’s 390 across, for every band', () => {
    for (const band of SKY_BANDS) {
      expect(bandSky(band, 'wide').canvas.width).toBe(1440);
      expect(bandSky(band, 'narrow').canvas.width).toBe(390);
      for (const size of SIZES) expect(bandSky(band, size).canvas.height).toBeGreaterThan(0);
    }
  });

  it.each(ALL)(
    'keeps every cloud of %s (%s) above its canvas’s bottom edge, so none is cut where bands meet',
    (band, size) => {
      const sky = bandSky(band, size);
      expect(lowestCloud(sky)).toBeLessThan(sky.canvas.height);
      for (const { cloud } of sky.clouds) {
        const { y, w, flat } = cloud.spec;
        expect(y + w * 0.015 + w * flat * 0.22).toBeLessThan(sky.canvas.height);
      }
    },
  );

  it('finds the lowest a sky’s clouds reach, the bottom of the lowest shaded base, and 0 for a sky with none', () => {
    const sky = bandSky('book', 'wide');
    const bottoms = sky.clouds.map(({ cloud: c }) => c.spec.y + c.spec.w * 0.015 + c.spec.w * c.spec.flat * 0.22);
    expect(lowestCloud(sky)).toBe(Math.max(...bottoms));
    const empty: BandSky = { canvas: { width: 10, height: 10 }, clouds: [], stars: [], glows: [] };
    expect(lowestCloud(empty)).toBe(0);
    expect(bandSky('trust', 'wide').clouds).toEqual([]);
    expect(lowestCloud(bandSky('trust', 'wide'))).toBe(0);
  });

  it('holds every cloud still, with nothing to move (no pause control, WCAG 2.2.2), each with its own id', () => {
    const ids: string[] = [];
    for (const [band, size] of ALL) {
      for (const { cloud } of bandSky(band, size).clouds) {
        expect(cloud.spec.duration).toBe(0);
        expect(cloud.spec.amplitude).toBe(0);
        expect(cloud.id.startsWith(`sky-${band}-${size}-`)).toBe(true);
        ids.push(cloud.id);
      }
    }
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('lights each band’s clouds for its time of day', () => {
    const lights = (band: SkyBand) =>
      new Set(SIZES.flatMap((size) => bandSky(band, size).clouds.map(({ light }) => light)));
    expect([...lights('book')].sort()).toEqual(['after', 'noon']);
    expect([...lights('rhythm')].sort()).toEqual(['dusk', 'golden']);
    expect([...lights('footprint')].sort()).toEqual(['dusk', 'night']);
    expect([...lights('values')]).toEqual(['night']);
    expect([...lights('start')]).toEqual(['dawn']);
    // No morning below the hero: the morning is the hero's own.
    for (const band of SKY_BANDS) expect(lights(band).has('morning')).toBe(false);
  });

  it('puts stars only in the sky from dusk on, never by day', () => {
    for (const band of ['book', 'strategy', 'rhythm'] as const)
      for (const size of SIZES) expect(bandSky(band, size).stars).toEqual([]);
    for (const band of ['footprint', 'values', 'trust', 'questions', 'start'] as const)
      for (const size of SIZES) expect(bandSky(band, size).stars.length).toBeGreaterThan(0);
    expect(bandSky('values', 'wide').stars).toHaveLength(260);
    expect(bandSky('trust', 'narrow').stars).toHaveLength(60);
  });

  it.each(ALL)('places the stars of %s (%s) on the canvas, small, within their share of its height', (band, size) => {
    const { canvas, stars } = bandSky(band, size);
    for (const star of stars) {
      expect(star.x).toBeGreaterThanOrEqual(0);
      expect(star.x).toBeLessThanOrEqual(canvas.width);
      expect(star.y).toBeGreaterThanOrEqual(0);
      expect(star.y).toBeLessThanOrEqual(canvas.height);
      expect(star.r).toBeGreaterThan(0);
      expect(star.r).toBeLessThan(2.4);
      expect(typeof star.warm).toBe('boolean');
    }
  });

  it('keeps the dawn’s stars in the upper sky, away from the light at the horizon', () => {
    const { canvas, stars } = bandSky('start', 'wide');
    for (const star of stars) expect(star.y).toBeLessThanOrEqual(canvas.height * 0.45);
    const footprint = bandSky('footprint', 'wide');
    for (const star of footprint.stars) expect(star.y).toBeGreaterThanOrEqual(footprint.canvas.height * 0.55);
  });

  it('glows with the sun by day, violet at night and the dawn at the end', () => {
    const tints = (band: SkyBand) => SIZES.flatMap((size) => bandSky(band, size).glows.map((g) => g.tint));
    expect(new Set(tints('book'))).toEqual(new Set(['sun']));
    expect(new Set(tints('rhythm'))).toEqual(new Set(['sun']));
    expect(new Set(tints('values'))).toEqual(new Set(['violet']));
    expect(new Set(tints('start'))).toEqual(new Set(['dawn']));
    expect(tints('trust')).toEqual([]);
    for (const [band, size] of ALL)
      for (const g of bandSky(band, size).glows) {
        expect(g.rx).toBeGreaterThan(0);
        expect(g.ry).toBeGreaterThan(0);
      }
  });
});
