import { describe, expect, it } from 'vitest';
import { SKY_ICONS, SKY_ICON_GRID, SKY_ICON_NAMES, isSkyIconName } from '../src/icons';

/** The numbers of a path's data, in order. */
const numbers = (d: string) => (d.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number);

describe('Sky material’s icons (ADR-0064)', () => {
  it('are the design library’s 47 icons, each named once, with sun-mark and the door among them', () => {
    expect(SKY_ICON_NAMES).toHaveLength(47);
    expect(SKY_ICON_NAMES).toContain('door');
    expect(new Set(SKY_ICON_NAMES).size).toBe(SKY_ICON_NAMES.length);
    expect(Object.keys(SKY_ICONS)).toEqual([...SKY_ICON_NAMES]);
    expect(SKY_ICON_NAMES).toContain('sun-mark');
    for (const name of SKY_ICON_NAMES) expect(name).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
  });

  it.each(SKY_ICON_NAMES)('draw %s as well-formed filled paths on the 24 grid', (name) => {
    const paths = SKY_ICONS[name];
    expect(paths.length).toBeGreaterThan(0);
    for (const { d, rule } of paths) {
      expect(['evenodd', 'nonzero']).toContain(rule);
      // Only path commands, numbers and separators; every subpath starts with an absolute move.
      expect(d).toMatch(/^M[MmLlHhVvCcSsQqTtAaZz\d\s,.-]*$/);
      for (const move of d.matchAll(/M\s*(-?[\d.]+)[\s,]*(-?[\d.]+)/g)) {
        for (const coordinate of [Number(move[1]), Number(move[2])]) {
          expect(coordinate).toBeGreaterThanOrEqual(0);
          expect(coordinate).toBeLessThanOrEqual(SKY_ICON_GRID);
        }
      }
      for (const value of numbers(d)) expect(Number.isFinite(value)).toBe(true);
    }
  });

  it('cut out with the even-odd rule only where an icon has a hole', () => {
    expect(SKY_ICONS.home).toEqual([{ d: 'M12 3 3 10.5V21h6.5v-6h5v6H21V10.5z', rule: 'nonzero' }]);
    expect(SKY_ICONS.search.map((path) => path.rule)).toEqual(['evenodd', 'nonzero']);
    expect(SKY_ICONS['sun-mark']).toEqual([{ d: 'M1 15a11 11 0 0 1 22 0z', rule: 'nonzero' }]);
    // Discovery's door (#687): the arch with its opening cut out, standing on a sill.
    expect(SKY_ICONS.door).toEqual([
      { d: 'M4 20V9.5a8 8 0 0 1 16 0V20z M9 20v-9.6a3 3 0 0 1 6 0V20z', rule: 'evenodd' },
      { d: 'M2 19.6h20V22H2z', rule: 'nonzero' },
    ]);
  });

  it('tell an icon’s name from anything else', () => {
    for (const name of ['home', 'sun-mark', 'eye-off']) expect(isSkyIconName(name)).toBe(true);
    for (const value of [
      'Home',
      'sparkle',
      '',
      ' home',
      '__proto__',
      'toString',
      'constructor',
      7,
      null,
      undefined,
      {},
    ])
      expect(isSkyIconName(value)).toBe(false);
  });
});
