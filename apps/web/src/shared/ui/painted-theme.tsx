'use client';
// Fluent UI on the painting (ADR-0058): the home page's sky is the same in light and dark (ADR-0053), so a form set on
// it can't follow the system's theme, whose dark mode would put light words on light glass. This theme is the site's
// light one with the painting's own colours in the places a form uses: its ink for words and lines, its orange for the
// main button, glass for the fields.
import { FluentProvider, type Theme } from '@fluentui/react-components';
import type { ReactNode } from 'react';
import { siteLight } from './fluent-provider';

/**
 * The painting's colours a form needs, as the home page's hero has them (`modules/landing/ui/home-hero.module.css`):
 * the ink-green of its words, the orange of its call to action, deepened so the cream words on it read at 4.6:1, and
 * that cream.
 */
export const PAINTING = {
  ink: '#10302a',
  inkSoft: '#1f3f39',
  line: 'rgba(16, 48, 42, 0.3)',
  lineStrong: 'rgba(16, 48, 42, 0.62)',
  field: 'rgba(255, 255, 255, 0.74)',
  cta: '#c24a1c',
  ctaHover: '#a83e15',
  ctaPressed: '#8f3411',
  ctaText: '#fff8ee',
} as const;

/**
 * The site's light theme repainted for a form on the sky: words and field lines in the hero's ink, the primary button
 * in its orange, fields of white glass with rounder corners, links in ink (they
 * keep their underline). Every pair reads at WCAG AA on the glass card (`modules/auth/ui/sky-auth.module.css`).
 */
export const paintedTheme: Theme = {
  ...siteLight,
  colorNeutralForeground1: PAINTING.ink,
  colorNeutralForeground1Hover: PAINTING.ink,
  colorNeutralForeground1Pressed: PAINTING.ink,
  colorNeutralForeground2: PAINTING.inkSoft,
  colorNeutralForeground2Hover: PAINTING.ink,
  colorNeutralForeground2Pressed: PAINTING.ink,
  colorNeutralForeground3: PAINTING.inkSoft,
  colorNeutralForeground4: PAINTING.inkSoft,
  colorNeutralBackground1: PAINTING.field,
  colorNeutralBackground1Hover: PAINTING.field,
  colorNeutralBackground1Pressed: PAINTING.field,
  colorNeutralStroke1: PAINTING.line,
  colorNeutralStroke1Hover: PAINTING.lineStrong,
  colorNeutralStroke1Pressed: PAINTING.lineStrong,
  colorNeutralStroke2: PAINTING.line,
  colorNeutralStrokeAccessible: PAINTING.lineStrong,
  colorNeutralStrokeAccessibleHover: PAINTING.ink,
  colorNeutralStrokeAccessiblePressed: PAINTING.ink,
  colorCompoundBrandStroke: PAINTING.cta,
  colorCompoundBrandStrokeHover: PAINTING.ctaHover,
  colorCompoundBrandStrokePressed: PAINTING.ctaPressed,
  colorBrandBackground: PAINTING.cta,
  colorBrandBackgroundHover: PAINTING.ctaHover,
  colorBrandBackgroundPressed: PAINTING.ctaPressed,
  colorBrandBackgroundSelected: PAINTING.ctaHover,
  colorNeutralForegroundOnBrand: PAINTING.ctaText,
  colorBrandForegroundLink: PAINTING.ink,
  colorBrandForegroundLinkHover: PAINTING.ink,
  colorBrandForegroundLinkPressed: PAINTING.ink,
  colorStrokeFocus2: PAINTING.ink,
  borderRadiusMedium: '12px',
};

/**
 * Gives what is inside it the painted theme, whatever the system's: for a form on the sky. Its element takes no part
 * in the layout (`display: contents`), as the site's own provider's doesn't.
 */
export function PaintedTheme({ children }: { children: ReactNode }) {
  return (
    <FluentProvider
      theme={paintedTheme}
      style={{ display: 'contents', backgroundColor: 'transparent' }}
      data-painted=""
    >
      {children}
    </FluentProvider>
  );
}
