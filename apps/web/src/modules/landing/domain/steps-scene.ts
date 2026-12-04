// The sky of the home page's second section, *How it works* (#577): the hero's sky carried on below it, with painted
// clouds behind the four glass cards, so the glass has something to blur, and a bank of clouds at the bottom that the
// section fades out over. No door and no stairs: those stay in the hero. The near clouds the hero's bottom edge used to
// cut now hang over the top of this section, drawn by the hero itself (`home-hero.module.css`).
//
// Pure and seeded, as the hero's geometry is (`hero-scene.ts`): drawn once on the server, the same every time.
// Coordinates are in this section's own canvas, 1440 × 1100 units, which covers the section from its top centre.

import { type Canvas, type Cloud, type CloudDepth, type CloudSpec, cloud, seededRandom } from './hero-scene';

/** The section's canvas, in its own units: about as tall as the section is on a 1440-pixel-wide screen. */
export const STEPS_CANVAS: Canvas = { width: 1440, height: 1100 };

/** The section's clouds, by depth: hazy ones far behind, fuller ones behind the cards, and the bank at the bottom. */
export interface StepsScene {
  far: Cloud[];
  mid: Cloud[];
  near: Cloud[];
}

/**
 * The clouds, from seed 13. None drifts: the section has no pause control of its own, so nothing in it moves
 * (WCAG 2.2.2), and the glass over them stays cheap to draw.
 */
export function stepsScene(): StepsScene {
  const rand = seededRandom(13);
  const c = (depth: CloudDepth, index: number, spec: Pick<CloudSpec, 'x' | 'y' | 'w' | 'flat'> & Partial<CloudSpec>) =>
    cloud(
      `steps-cloud-${depth}-${index}`,
      depth,
      { opacity: 1, soft: false, duration: 0, amplitude: 0, ...spec },
      rand,
    );
  return {
    far: [
      c('far', 0, { x: 1180, y: 300, w: 760, flat: 0.12, opacity: 0.5, soft: true }),
      c('far', 1, { x: 160, y: 560, w: 820, flat: 0.12, opacity: 0.55, soft: true }),
      c('far', 2, { x: 1470, y: 600, w: 440, flat: 0.24, opacity: 0.8 }),
    ],
    mid: [
      c('mid', 0, { x: 470, y: 760, w: 520, flat: 0.22, opacity: 0.9 }),
      c('mid', 1, { x: 1060, y: 690, w: 560, flat: 0.24, opacity: 0.92 }),
    ],
    near: [
      c('near', 0, { x: 240, y: 1120, w: 900, flat: 0.18, opacity: 0.96 }),
      c('near', 1, { x: 860, y: 1150, w: 760, flat: 0.2 }),
      c('near', 2, { x: 1390, y: 1110, w: 640, flat: 0.22 }),
    ],
  };
}
