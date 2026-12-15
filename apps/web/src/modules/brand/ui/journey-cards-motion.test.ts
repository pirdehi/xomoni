import { describe, expect, it } from 'vitest';
import { CARDS_GEOMETRY as G } from './journey-cards-geometry';
import {
  CARD_COUNT,
  TIMING,
  cardRoad,
  chipOf,
  countOf,
  cubicBezier,
  dotColour,
  dotWidth,
  fracAt,
  invertEase,
  lean,
  lookOf,
  stageOf,
  stripRoad,
  stripTransform,
  titleLines,
  transformPath,
  travelDuration,
} from './journey-cards-motion';

const T2 = stageOf({ at: 3, done: [0, 1, 2], progress: null });

describe('the pocket atlas’s stages (#736)', () => {
  it('reads a position as a stage: where he stands, the seals, how far into his stop', () => {
    expect(T2.at).toBe(3);
    expect([...T2.done]).toEqual([0, 1, 2]);
    expect(T2.prog).toBe(0);
    expect(stageOf({ at: 1, done: [0], progress: 0.5 }).prog).toBe(0.5);
  });

  it('draws each stop sealed, as the gold ring where he stands, or ahead; content help is never open', () => {
    expect(lookOf(T2, 2)).toBe('done');
    expect(lookOf(T2, 3)).toBe('now');
    expect(lookOf(T2, 4)).toBe('ahead');
    expect(chipOf(T2, 3)).toBe('now');
    expect(chipOf(T2, CARD_COUNT - 1)).toBe('closed');
    // a stop done out of order is sealed where it is, even ahead of him
    const skip = stageOf({ at: 2, done: [0, 1, 3], progress: null });
    expect(lookOf(skip, 3)).toBe('done');
    expect(lookOf(skip, 2)).toBe('now');
    // once the book is ready he rests on a sealed stop
    expect(lookOf(stageOf({ at: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], progress: null }), 9)).toBe('done');
  });

  it('counts the stops behind him past the start', () => {
    expect(countOf(T2)).toBe(2);
    expect(countOf(stageOf({ at: 0, done: [], progress: null }))).toBe(0);
    expect(countOf(stageOf({ at: 1, done: [0], progress: null }))).toBe(0);
  });
});

describe('the cards’ lean (#736)', () => {
  it('stands the middle card upright and full size, its words and lift shown', () => {
    const L = lean(3, 3);
    expect(L.t).toBe('translate(0.00px, 0.00px) rotate(0.000deg) scale(1.0000)');
    expect(L).toMatchObject({ op: 1, big: 1, before: 0, after: 0, lift: 1, z: 100 });
    expect(L.shift).toBe('translateX(0.00px)');
  });

  it('turns a neighbour 4°, 9.5 px lower at .847, its short words toward its side', () => {
    const right = lean(4, 3);
    expect(right.t).toBe('translate(0.00px, 9.50px) rotate(4.000deg) scale(0.8470)');
    expect(right).toMatchObject({ op: 1, big: 0, before: 0, after: 1, lift: 0, z: 90 });
    expect(right.shift).toBe('translateX(86.00px)');
    const left = lean(2, 3);
    expect(left.t).toBe('translate(0.00px, 9.50px) rotate(-4.000deg) scale(0.8470)');
    expect(left).toMatchObject({ before: 1, after: 0 });
    expect(left.shift).toBe('translateX(-43.00px)');
  });

  it('slides cards further out in behind the neighbours and fades them', () => {
    const far = lean(6, 3);
    expect(far.op).toBe(0);
    expect(far.t.startsWith('translate(-170.00px')).toBe(true);
    expect(lean(1, 3).t.startsWith('translate(85.00px')).toBe(true);
    // between two cards every value lies between theirs
    const half = lean(4, 3.5);
    expect(half.big).toBeCloseTo(0.05);
    expect(half.lift).toBeCloseTo(0.5);
    expect(half.after).toBeCloseTo(0.45);
  });

  it('widens and inks the dot of the card in the middle', () => {
    expect(dotWidth(3, 3)).toBe(18);
    expect(dotWidth(5, 3)).toBe(7);
    expect(dotWidth(4, 3.5)).toBe(12.5);
    expect(dotColour(3, 3)).toBe('rgb(22, 27, 61)');
    expect(dotColour(7, 3)).toBe('rgb(201, 207, 218)');
  });
});

describe('the road (#736)', () => {
  it('finds a position along the chart’s road, between stops while he walks, held at the last stop open', () => {
    expect(fracAt(0)).toBe(0);
    expect(fracAt(-1)).toBe(0);
    expect(fracAt(9)).toBe(G.frac[9]);
    expect(fracAt(12)).toBe(G.frac[9]);
    expect(fracAt(2.5)).toBeCloseTo((G.frac[2] + G.frac[3]) / 2);
  });

  it('draws the red road to his stop on the strip and on the chart', () => {
    expect(stripRoad(0)).toBe(1000);
    expect(stripRoad(9)).toBe(0);
    expect(stripRoad(4.5)).toBe(500);
    expect(stripRoad(12)).toBe(0);
    expect(cardRoad(0)).toBe(1000);
    expect(cardRoad(9)).toBeCloseTo(1000 * (1 - G.frac[9]));
  });

  it('stands the strip’s traveller over his stop, lifted while he bobs', () => {
    expect(stripTransform(0)).toBe('translate(0.00px, 0.00px)');
    expect(stripTransform(3)).toBe(`translate(${(3 * G.strip.dx).toFixed(2)}px, 0.00px)`);
    expect(stripTransform(1, -2)).toBe(`translate(${G.strip.dx.toFixed(2)}px, -2.00px)`);
  });

  it('walks for TRAVEL’s length: clamp(560 + 2.4 px, 900, 2600) ms', () => {
    expect(travelDuration(1)).toBe(900);
    expect(travelDuration(3)).toBeCloseTo(560 + 2.4 * 3 * G.pitch);
    expect(travelDuration(-3)).toBeCloseTo(560 + 2.4 * 3 * G.pitch);
    expect(travelDuration(20)).toBe(2600);
  });
});

describe('the motion’s curves (#736)', () => {
  it('follows a cubic Bézier as CSS draws it, from 0 to 1', () => {
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.3)).toBeCloseTo(0.3, 5);
    const travel = cubicBezier(...TIMING.travel);
    expect(travel(0)).toBe(0);
    expect(travel(1)).toBe(1);
    expect(travel(0.5)).toBeCloseTo(0.5, 5);
    expect(travel(0.25)).toBeLessThan(0.25);
    let last = 0;
    for (let x = 0.05; x <= 1; x += 0.05) {
      const y = travel(x);
      expect(y).toBeGreaterThanOrEqual(last);
      last = y;
    }
  });

  it('finds when an easing reaches a value: when the walking traveller passes a stop', () => {
    const glide = cubicBezier(...TIMING.glide);
    const t = invertEase(glide, 0.5);
    expect(glide(t)).toBeCloseTo(0.5, 5);
    expect(invertEase(cubicBezier(0, 0, 1, 1), 0.3)).toBeCloseTo(0.3, 5);
  });

  it('keeps the idle life to two breaths, 5 s in all', () => {
    expect(TIMING.breath * TIMING.breaths).toBe(5000);
    expect(TIMING.fade).toBe(240);
  });
});

describe('transformPath', () => {
  it('scales and turns a path about the stop, H and V written as L', () => {
    expect(transformPath('M0 0H10V10Z', 2, 0)).toBe('M0.000 0.000L20.000 0.000L20.000 20.000Z');
    expect(transformPath('M10 0L0 10', 1, 90)).toBe('M0.000 10.000L-10.000 0.000');
    expect(transformPath('M0 0Q1 1 2 0C3 1 4 1 5 0', 1, 0)).toBe(
      'M0.000 0.000Q1.000 1.000 2.000 0.000C3.000 1.000 4.000 1.000 5.000 0.000',
    );
  });

  it('keeps every frame of a stamp in the same commands', () => {
    const d = 'M0 -6.4V5.4M-3.4 -3.6H3.4';
    const a = transformPath(d, 1.7, -14).replace(/[-\d.]+/g, '#');
    const b = transformPath(d, 1, 0).replace(/[-\d.]+/g, '#');
    expect(a).toBe(b);
  });

  it('refuses a command it can’t follow', () => {
    expect(() => transformPath('M0 0A5 5 0 0 1 10 0', 1, 0)).toThrow(/can't follow "A"/);
  });
});

describe('titleLines', () => {
  it('tells which titles take two lines on a card, by IM Fell English’s measured advances', () => {
    expect(titleLines('Values test')).toBe(1);
    expect(titleLines('Archetypes test')).toBe(1);
    expect(titleLines('Your goals and 90-day plan')).toBe(2);
    expect(titleLines('Personality test (Big Five)')).toBe(2);
    expect(titleLines('Interview with the brand AI')).toBe(2);
    expect(titleLines('Content help on LinkedIn and X')).toBe(2);
    // the board's own: one of 206 px fits the 208 px box
    expect(titleLines('Goals and 90-day plan')).toBe(1);
    expect(titleLines('Visual identity: palette and fonts')).toBe(2);
  });

  it('measures a character it has no advance for as a wide one', () => {
    expect(titleLines('ЖЖЖЖЖЖЖЖЖ ЖЖЖЖЖЖЖЖ')).toBe(2);
    expect(titleLines('')).toBe(1);
  });
});
