// The hero's door on its own (#605): the lit door at the top of its stairs with three clouds around it, in one <svg>,
// for a small window of the painting such as the sign-in window (`modules/auth/ui/auth-window.tsx`). It is the hero's
// own door, drawn by the same parts (`hero-scene.tsx`) in the same units, without the traveller: here the visitor is
// the one arriving. Its definitions have their own ids, under a prefix its user gives, so it can stand on the home
// page, over the hero, without an id being there twice. Static markup with no hooks: nothing in it moves. It paints no sky: the element it
// is put in does, so the stairs and the clouds can run past the <svg>'s own box to that element's edges.
import { type Cloud, type CloudSpec, cloud, seededRandom } from '../domain/hero-scene';
import {
  CloudBody,
  DoorDefinitions,
  DoorFrame,
  DoorHalo,
  DoorLight,
  DoorSpill,
  PaintFilters,
  Stairs,
} from './hero-scene';

/**
 * What the <svg> fits in its box, in the hero's units: the door from its arch to its sill, with room for its painted
 * edge. The halo, the stairs and the clouds reach past it.
 */
export const DOOR_VIEW = { x: 890, y: 120, width: 420, height: 660 } as const;

/** The vignette's clouds: one far behind the door, one beside its sill, one over the stairs' foot. */
interface Clouds {
  far: Cloud;
  beside: Cloud;
  near: Cloud;
}

/** The clouds, seeded on their own, with ids under `paint`: the same puffs for every prefix. */
function clouds(paint: string): Clouds {
  const rand = seededRandom(19);
  const still = { duration: 0, amplitude: 0 };
  const c = (name: string, spec: Omit<CloudSpec, 'duration' | 'amplitude'>) =>
    cloud(`${paint}-cloud-${name}`, 'mid', { ...spec, ...still }, rand);
  return {
    far: c('far', { x: 860, y: 330, w: 420, flat: 0.14, opacity: 0.6, soft: true }),
    beside: c('beside', { x: 1330, y: 742, w: 330, flat: 0.26, opacity: 1, soft: false }),
    near: c('near', { x: 700, y: 985, w: 520, flat: 0.2, opacity: 0.96, soft: false }),
  };
}

/** Each prefix's clouds, computed once per server process: they are the same every time. */
const CLOUDS = new Map<string, Clouds>();

function cloudsFor(paint: string): Clouds {
  const known = CLOUDS.get(paint);
  if (known) return known;
  const made = clouds(paint);
  CLOUDS.set(paint, made);
  return made;
}

/** A cloud of the vignette, at its own opacity, painted by the vignette's filters. */
function VignetteCloud({ cloud: c, paint }: { cloud: Cloud; paint: string }) {
  return (
    <g opacity={c.spec.opacity} data-part="cloud">
      <CloudBody cloud={c} filter={c.spec.soft ? `${paint}-paint-soft` : `${paint}-paint`} />
    </g>
  );
}

/**
 * The door, lit, at the top of its stairs: decoration, hidden from assistive technology. The <svg> fits `DOOR_VIEW`
 * in its box, standing on the box's bottom edge, and draws past it (`overflow: visible`): give it a box for the door
 * and let its parent, which paints the sky, cut the rest. `className` places it.
 *
 * `paint` is the prefix of its definitions' ids. Two vignettes that can be in a document at once need two prefixes:
 * Next.js keeps a page a visitor left in the document, hidden, and a reference to an id finds the first element with
 * it, hidden or not, where a hidden gradient paints nothing.
 */
export function DoorVignette({ paint, className }: { paint: string; className?: string }) {
  const { far, beside, near } = cloudsFor(paint);
  return (
    <svg
      className={className}
      viewBox={`${DOOR_VIEW.x} ${DOOR_VIEW.y} ${DOOR_VIEW.width} ${DOOR_VIEW.height}`}
      preserveAspectRatio="xMidYMax meet"
      style={{ overflow: 'visible' }}
      data-door-vignette=""
      focusable="false"
      aria-hidden
    >
      <defs>
        <DoorDefinitions prefix={paint} />
        <PaintFilters prefix={paint} />
      </defs>
      <g data-part="halo">
        <DoorHalo paint={paint} />
      </g>
      <VignetteCloud cloud={far} paint={paint} />
      <g data-part="door">
        <DoorFrame paint={paint} />
      </g>
      <g data-part="door-light">
        <DoorLight paint={paint} />
      </g>
      <VignetteCloud cloud={beside} paint={paint} />
      <g data-part="spill" style={{ mixBlendMode: 'screen' }}>
        <DoorSpill paint={paint} />
      </g>
      <g data-part="stairs">
        <Stairs paint={paint} />
      </g>
      <VignetteCloud cloud={near} paint={paint} />
    </svg>
  );
}
