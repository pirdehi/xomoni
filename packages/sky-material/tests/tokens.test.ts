import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SKY_TEXT_PAIRS, WCAG_AA_TEXT, contrastRatio, relativeLuminance } from '../src/contrast';
import * as sky from '../src/index';
import {
  SKY_ARMS,
  SKY_DARK,
  SKY_FOCUS,
  SKY_GROUND,
  SKY_HOURS,
  SKY_LIFT,
  SKY_NIGHT,
  SKY_RADIUS,
  SKY_SPACE,
  SKY_SUN,
  SKY_TEXT,
  skyCustomProperties,
} from '../src/tokens';

const CSS = readFileSync(new URL('../src/sky.css', import.meta.url), 'utf8');

/** The custom properties `sky.css` declares in `:root`, name to value, with spaces collapsed. */
function declaredInCss(css: string): Record<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  const declared: Record<string, string> = {};
  for (const [, name = '', value = ''] of root.matchAll(/(--sky-[\w-]+)\s*:\s*([^;]+);/g)) {
    declared[name] = value.trim().replace(/\s+/g, ' ');
  }
  return declared;
}

/** A value as both files write it: colours in any case, no space after commas, `.1` and `0.1` alike. */
const same = (value: string) =>
  value
    .toLowerCase()
    .replace(/,\s*/g, ',')
    .replace(/(^|[\s(,])0\./g, '$1.');

describe('Sky material’s tokens (ADR-0064)', () => {
  it('are the same values in TypeScript and in sky.css, every one of them', () => {
    const css = declaredInCss(CSS);
    const ts = skyCustomProperties();
    expect(Object.keys(css).sort()).toEqual(Object.keys(ts).sort());
    for (const [name, value] of Object.entries(ts)) expect(same(css[name] ?? ''), name).toBe(same(value));
  });

  it('notice a value that differs: the comparison is not vacuous', () => {
    const changed = declaredInCss(CSS.replace(/--sky-night: #161b3d;/i, '--sky-night: #161B3E;'));
    expect(same(changed['--sky-night'] ?? '')).not.toBe(same(skyCustomProperties()['--sky-night'] ?? ''));
  });

  it('hold the approved values', () => {
    expect(SKY_GROUND).toEqual({ mist: '#F3F5F8', paper: '#FFFFFF', line: '#C9CFDA', lineSoft: '#E1E5EC' });
    expect(SKY_TEXT.ink).toBe('#121514');
    expect(SKY_TEXT.link).toBe('#1D5FC0');
    expect(SKY_NIGHT).toEqual({ base: '#161B3D', hover: '#222A55', pressed: '#0E1230' });
    expect(SKY_SUN).toBe('#FDB022');
    expect(SKY_ARMS.yellow).toBe(SKY_SUN);
    expect(SKY_HOURS.meadow).toEqual({ wash: '#CDEDD9', deep: '#0B5C36' });
    // Dawn, Discovery's hour (2026-12-12, #687), and its wash at night.
    expect(SKY_HOURS.dawn).toEqual({ wash: '#E6DEF6', deep: '#3F2A6E' });
    expect(SKY_DARK.hours.dawn).toBe('#3A2F5E');
    expect(Object.keys(SKY_HOURS)).toEqual(['dawn', 'morning', 'noon', 'dusk', 'meadow']);
    expect(SKY_DARK.ground).toBe(SKY_NIGHT.base);
    expect(SKY_LIFT).toBe('0 0 0 1px #DDE2EA, 0 8px 0 -2px rgba(22, 27, 61, 0.1)');
    expect(SKY_FOCUS).toContain(SKY_SUN);
  });

  it('allow only three corners, none of them a banned default', () => {
    expect(Object.values(SKY_RADIUS)).toEqual([4, 28, 44]);
    for (const banned of [8, 12, 16, 24, 999, 9999]) expect(Object.values(SKY_RADIUS)).not.toContain(banned);
    expect(CSS).toMatch(/@supports not \(corner-shape: squircle\)/);
    expect(CSS).toMatch(/\.sky-grain::after/);
    expect(CSS).not.toMatch(/backdrop-filter|blur\(/);
  });

  it('space on a scale that only grows', () => {
    expect(SKY_SPACE[0]).toBe(4);
    for (let i = 1; i < SKY_SPACE.length; i++) expect(SKY_SPACE[i]).toBeGreaterThan(SKY_SPACE[i - 1] ?? 0);
  });
});

describe('Sky material’s text pairs (WCAG AA)', () => {
  it.each(SKY_TEXT_PAIRS.map((pair) => [pair.name, pair] as const))('%s reads at 4.5:1 or more', (_, pair) => {
    expect(contrastRatio(pair.text, pair.ground)).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
  });

  it('compute the ratios the spec gives', () => {
    const ratio = (text: string, ground: string) => Math.round(contrastRatio(text, ground) * 10) / 10;
    expect(ratio(SKY_HOURS.meadow.deep, SKY_HOURS.meadow.wash)).toBe(6.4);
    expect(ratio(SKY_TEXT.ink, SKY_GROUND.mist)).toBe(16.8);
    expect(ratio(SKY_GROUND.mist, SKY_NIGHT.base)).toBe(15.3);
    expect(ratio(SKY_HOURS.dawn.deep, SKY_HOURS.dawn.wash)).toBe(9.1);
    expect(ratio(SKY_HOURS.dawn.wash, SKY_DARK.hours.dawn)).toBe(9.2);
  });

  it('cover every hour in light and dark, and leave the disabled grey out', () => {
    const names = SKY_TEXT_PAIRS.map((pair) => pair.name);
    for (const hour of Object.keys(SKY_HOURS)) expect(names).toEqual(expect.arrayContaining([hour, `dark: ${hour}`]));
    expect(SKY_TEXT_PAIRS.some((pair) => pair.text === SKY_TEXT.inkFaint)).toBe(false);
    // Disabled text falls short of AA, which WCAG allows; that is why it is only ever disabled.
    expect(contrastRatio(SKY_TEXT.inkFaint, SKY_GROUND.paper)).toBeLessThan(WCAG_AA_TEXT);
  });

  it('measure contrast either way round, from 1 to 21', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBe(21);
    expect(contrastRatio('#FFFFFF', '#000000')).toBe(21);
    expect(contrastRatio('#161B3D', '#161B3D')).toBe(1);
    expect(relativeLuminance('#ffffff')).toBe(1);
  });

  it('refuse a colour that is not #rrggbb, rather than read it as black', () => {
    for (const bad of ['#fff', 'red', '#12345g', '161B3D', 'rgba(0,0,0,1)'])
      expect(() => relativeLuminance(bad)).toThrow(/Not a #rrggbb colour/);
  });
});

describe('the package entry', () => {
  it('re-exports the tokens, the contrast helpers and the icons', () => {
    expect(sky.SKY_NIGHT).toBe(SKY_NIGHT);
    expect(sky.contrastRatio).toBe(contrastRatio);
    expect(sky.SKY_ICON_GRID).toBe(24);
  });
});
