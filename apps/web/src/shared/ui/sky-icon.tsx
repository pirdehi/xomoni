// Sky material's icons on xomoni.com (ADR-0064): one component for the 46 icons of `@xomoni/sky-material`, drawn as
// filled paths in the text's colour. No hooks and no client code, so a server component can draw one too.
import { SKY_ICONS, SKY_ICON_GRID, type SkyIconName } from '@xomoni/sky-material';
import type { CSSProperties } from 'react';

/** What `SkyIcon` draws, and how. */
export interface SkyIconProps {
  /** Which icon, by its name in Sky material's set. */
  name: SkyIconName;
  /** Its width and height, in pixels; 24 by default, the grid it is drawn on. */
  size?: number;
  /**
   * What the icon means, for an icon that stands alone (an icon button's only content). Without it the icon is
   * decoration beside words that say the same, hidden from assistive technology.
   */
  label?: string;
  /** A class for the `<svg>`. */
  className?: string;
  /** Inline styles for the `<svg>`, such as its colour; it is filled with `currentColor`. */
  style?: CSSProperties;
}

/**
 * One of Sky material's icons as an inline `<svg>`: filled shapes on the 24 grid in `currentColor`, each path with its
 * own fill rule so cut-outs show the ground. It is `aria-hidden` unless a `label` names it, and then an image with that
 * name. It never takes focus, even in old Edge.
 */
export function SkyIcon({ name, size = SKY_ICON_GRID, label, className, style }: SkyIconProps) {
  const a11y = label === undefined ? { 'aria-hidden': true as const } : { role: 'img', 'aria-label': label };
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${String(SKY_ICON_GRID)} ${String(SKY_ICON_GRID)}`}
      fill="currentColor"
      focusable="false"
      className={className}
      style={style}
      data-sky-icon={name}
      {...a11y}
    >
      {SKY_ICONS[name].map(({ d, rule }) => (
        <path key={d} d={d} fillRule={rule} clipRule={rule} />
      ))}
    </svg>
  );
}
