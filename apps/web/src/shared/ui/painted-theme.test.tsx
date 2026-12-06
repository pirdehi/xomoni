// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { siteDark, siteLight } from './fluent-provider';
import { PAINTING, PaintedTheme, paintedTheme } from './painted-theme';

/** A `#rrggbb` colour's relative luminance (WCAG 2). */
function luminance(hex: string): number {
  const channel = (at: number) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

/** The contrast ratio of two `#rrggbb` colours (WCAG 2). */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

/** The glass card at its thinnest (46 % white) over the sky's deepest blue behind the form's side, `#5a8ce4`. */
const GLASS_AT_WORST = '#a6c1f0';

describe('paintedTheme, Fluent on the painting (ADR-0058)', () => {
  it('is the light theme with the painting’s ink, orange and glass', () => {
    expect(paintedTheme.colorNeutralForeground1).toBe(PAINTING.ink);
    expect(paintedTheme.colorNeutralForeground3).toBe(PAINTING.inkSoft);
    expect(paintedTheme.colorBrandBackground).toBe(PAINTING.cta);
    expect(paintedTheme.colorBrandBackgroundHover).toBe(PAINTING.ctaHover);
    expect(paintedTheme.colorNeutralForegroundOnBrand).toBe(PAINTING.ctaText);
    expect(paintedTheme.colorNeutralBackground1).toBe(PAINTING.field);
    expect(paintedTheme.colorStrokeFocus2).toBe(PAINTING.ink);
    // Everything it doesn't repaint is the light theme's: an error stays an error.
    expect(paintedTheme.colorStatusDangerForeground1).toBe(siteLight.colorStatusDangerForeground1);
    expect(paintedTheme.fontFamilyBase).toBe(siteLight.fontFamilyBase);
  });

  it('never takes a colour from the dark theme: the sky is the same in both', () => {
    expect(paintedTheme.colorNeutralForeground1).not.toBe(siteDark.colorNeutralForeground1);
    expect(paintedTheme.colorNeutralBackground1).not.toBe(siteDark.colorNeutralBackground1);
  });

  it('keeps WCAG AA: the button’s words on its orange in every state, and the ink on the thinnest glass', () => {
    for (const orange of [PAINTING.cta, PAINTING.ctaHover, PAINTING.ctaPressed]) {
      expect(contrast(PAINTING.ctaText, orange), orange).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(PAINTING.ink, GLASS_AT_WORST)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(PAINTING.inkSoft, GLASS_AT_WORST)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('PaintedTheme', () => {
  it('gives its children the painted theme’s variables, on an element that takes no part in the layout', () => {
    render(
      <PaintedTheme>
        <span>Inside</span>
      </PaintedTheme>,
    );

    const provider = screen.getByText('Inside').closest('[data-painted]');
    expect(provider).not.toBeNull();
    expect(provider).toHaveStyle({ display: 'contents' });
    expect(provider?.className).toContain('fui-FluentProvider');
  });
});
