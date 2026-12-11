import { readFileSync } from 'node:fs';
import type { Theme } from '@fluentui/react-components';
import {
  SKY_DANGER,
  SKY_DARK,
  SKY_FONTS,
  SKY_GROUND,
  SKY_HOURS,
  SKY_LIFT,
  SKY_NIGHT,
  SKY_SUN,
  SKY_TEXT,
  WCAG_AA_TEXT,
  contrastRatio,
} from '@xomoni/sky-material';
import { describe, expect, it } from 'vitest';
import { XOMONI_BRAND, xomoniLightTheme } from '../src/index';
import { SKY_BRAND, SKY_PAGE_BACKGROUND, skyDarkTheme, skyLightTheme } from '../src/sky';

const light = skyLightTheme();
const dark = skyDarkTheme();
const SHADOWS = ['shadow2', 'shadow4', 'shadow8', 'shadow16', 'shadow28', 'shadow64'] as const;

describe('Fluent restyled as Sky material (ADR-0064)', () => {
  it('builds its brand ramp around night, at shade 80', () => {
    expect(Object.keys(SKY_BRAND)).toHaveLength(16);
    expect(SKY_BRAND[80]).toBe(SKY_NIGHT.base);
  });

  it('makes the primary action night, with mist words, night’s own hover and pressed fills', () => {
    expect(light.colorBrandBackground).toBe('#161B3D');
    expect(light.colorBrandBackgroundHover).toBe(SKY_NIGHT.hover);
    expect(light.colorBrandBackgroundPressed).toBe(SKY_NIGHT.pressed);
    expect(light.colorNeutralForegroundOnBrand).toBe(SKY_GROUND.mist);
    expect(light.colorCompoundBrandBackground).toBe(SKY_NIGHT.base);
  });

  it('puts paper and mist behind ink and ink-soft, with Sky’s lines, link and danger', () => {
    expect(light.colorNeutralBackground1).toBe('#FFFFFF');
    expect(light.colorNeutralBackground3).toBe('#F3F5F8');
    expect(light.colorNeutralForeground1).toBe('#121514');
    expect(light.colorNeutralForeground2).toBe('#4A5260');
    expect(light.colorNeutralStroke1).toBe('#C9CFDA');
    expect(light.colorNeutralStroke2).toBe('#E1E5EC');
    expect(light.colorBrandForegroundLink).toBe('#1D5FC0');
    expect(light.colorStatusDangerBackground3).toBe('#B42318');
    expect(light.colorNeutralForegroundDisabled).toBe(SKY_TEXT.inkFaint);
  });

  it('maps success, warning and danger to the meadow, noon and dusk hours', () => {
    expect(light.colorStatusSuccessBackground1).toBe(SKY_HOURS.meadow.wash);
    expect(light.colorStatusSuccessForeground1).toBe(SKY_HOURS.meadow.deep);
    expect(light.colorStatusWarningBackground1).toBe(SKY_HOURS.noon.wash);
    expect(light.colorStatusWarningForeground1).toBe(SKY_HOURS.noon.deep);
    expect(light.colorStatusDangerBackground1).toBe(SKY_HOURS.dusk.wash);
    expect(light.colorStatusDangerForeground1).toBe(SKY_HOURS.dusk.deep);
    expect(dark.colorStatusSuccessBackground1).toBe(SKY_DARK.hours.meadow);
    expect(dark.colorStatusSuccessForeground1).toBe(SKY_HOURS.meadow.wash);
    expect(dark.colorStatusDangerBackground3).toBe(SKY_HOURS.dusk.wash);
    expect(light.colorStatusDangerBackground3).toBe(SKY_DANGER);
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ])('uses only Sky’s corners in %s: 4 on controls, 28 on panels, 44 on large surfaces', (_, theme) => {
    expect([theme.borderRadiusSmall, theme.borderRadiusMedium, theme.borderRadiusLarge]).toEqual(['4px', '4px', '4px']);
    expect(theme.borderRadiusXLarge).toBe('28px');
    expect(theme.borderRadius6XLarge).toBe('44px');
    expect(theme.borderRadiusCircular).toBe('10000px');
    const radii = Object.entries(theme).filter(
      ([token]) => token.startsWith('borderRadius') && token !== 'borderRadiusCircular',
    );
    for (const [, value] of radii) expect(['0', '4px', '28px', '44px']).toContain(value);
  });

  it.each([
    ['light', light, SKY_LIFT],
    ['dark', dark, SKY_DARK.lift],
  ])('replaces every shadow in %s with the lift, or none at rest: nothing blurred', (_, theme, lift) => {
    for (const token of SHADOWS) {
      const expected = token === 'shadow2' ? 'none' : lift;
      expect(theme[token]).toBe(expected);
      expect(theme[`${token}Brand`]).toBe(expected);
    }
    // A lift's offsets are unblurred: its third length is 0.
    for (const layer of lift.split(/,\s(?=0 )/)) expect(layer.split(' ')[2]).toBe('0');
  });

  it('rings focus in night inside white, and in dark in the sun around night', () => {
    expect(light.colorStrokeFocus2).toBe(SKY_NIGHT.base);
    expect(light.colorStrokeFocus1).toBe('#FFFFFF');
    expect(dark.colorStrokeFocus2).toBe(SKY_SUN);
    expect(dark.colorStrokeFocus1).toBe(SKY_NIGHT.base);
    expect(contrastRatio(SKY_SUN, SKY_DARK.ground)).toBeGreaterThanOrEqual(3);
  });

  it('sets Onest as the font, or the font an app passes', () => {
    expect(light.fontFamilyBase).toBe(SKY_FONTS.ui);
    expect(light.fontFamilyBase).toMatch(/^'Onest'/);
    expect(skyDarkTheme('var(--sky-font-ui)').fontFamilyBase).toBe('var(--sky-font-ui)');
  });

  it('makes dark a night ground with mist words and a mist primary action with night words', () => {
    expect(dark.colorNeutralBackground3).toBe('#161B3D');
    expect(dark.colorNeutralBackground1).toBe('#1F2650');
    expect(dark.colorNeutralBackground1Hover).toBe('#283063');
    expect(dark.colorNeutralStroke1).toBe('#3A4378');
    expect(dark.colorNeutralForeground1).toBe('#F3F5F8');
    expect(dark.colorNeutralForeground2).toBe('#B9C0D6');
    expect(dark.colorBrandBackground).toBe(SKY_GROUND.mist);
    expect(dark.colorNeutralForegroundOnBrand).toBe(SKY_NIGHT.base);
  });

  it('paints the page in each theme’s page colour', () => {
    expect(light.colorNeutralBackground3).toBe(SKY_PAGE_BACKGROUND.light);
    expect(dark.colorNeutralBackground3).toBe(SKY_PAGE_BACKGROUND.dark);
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ])(
    'keeps every word at WCAG AA in %s: on each surface, hovered and selected, and on the primary action',
    (_, theme) => {
      const surfaces = [theme.colorNeutralBackground1, theme.colorNeutralBackground2, theme.colorNeutralBackground3];
      const words = [
        theme.colorNeutralForeground1,
        theme.colorNeutralForeground2,
        theme.colorNeutralForeground3,
        theme.colorBrandForeground1,
        theme.colorBrandForegroundLink,
        theme.colorNeutralForeground2BrandHover,
        theme.colorNeutralForeground3BrandSelected,
        theme.colorStatusDangerForeground1,
      ];
      for (const color of words)
        for (const surface of surfaces) expect(contrastRatio(color, surface)).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      const quiet: [string, string[]][] = [
        [theme.colorNeutralForeground3Hover, [theme.colorSubtleBackgroundHover, theme.colorNeutralBackground1Hover]],
        [
          theme.colorNeutralForeground3Pressed,
          [theme.colorSubtleBackgroundPressed, theme.colorNeutralBackground1Pressed],
        ],
        [theme.colorNeutralForeground3, [theme.colorSubtleBackgroundSelected, theme.colorSubtleBackgroundHover]],
      ];
      for (const [color, grounds] of quiet)
        for (const ground of grounds) expect(contrastRatio(color, ground)).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      for (const ground of [
        theme.colorBrandBackground,
        theme.colorBrandBackgroundHover,
        theme.colorBrandBackgroundPressed,
        theme.colorBrandBackgroundSelected,
      ])
        expect(contrastRatio(theme.colorNeutralForegroundOnBrand, ground)).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      for (const status of ['Success', 'Warning', 'Danger'] as const)
        expect(
          contrastRatio(
            theme[`colorStatus${status}Foreground1` satisfies keyof Theme],
            theme[`colorStatus${status}Background1` satisfies keyof Theme],
          ),
        ).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
      // The words on a filled status, as the site's danger buttons draw them: at rest, hovered (onto the status's own
      // colour) and pressed (#648 found night on the deep red in dark).
      for (const ground of [
        theme.colorStatusDangerBackground3,
        theme.colorStatusDangerBackground3Hover,
        theme.colorStatusDangerBackground3Pressed,
        theme.colorStatusDangerForeground1,
        theme.colorStatusSuccessBackground3,
        theme.colorStatusWarningBackground3,
      ])
        expect(contrastRatio(theme.colorNeutralForegroundOnBrand, ground), ground).toBeGreaterThanOrEqual(WCAG_AA_TEXT);
    },
  );

  it('leaves the extension’s themes as they were: its main entry never loads Sky material', () => {
    expect(xomoniLightTheme().colorBrandBackground).not.toBe(SKY_NIGHT.base);
    expect(XOMONI_BRAND[80]).toBe('#2a78d6');
    const main = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
    expect(main).not.toMatch(/sky-material|\.\/sky/);
  });
});
