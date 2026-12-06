// @vitest-environment happy-dom
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SkyLight } from '../domain/day-sky';
import {
  STEPS,
  TRAVELLER_AT,
  TRAVELLER_TRANSFORM,
  cloud,
  seededRandom,
  travellerSoles,
  travellerToCanvas,
} from '../domain/hero-scene';
import { TRAVELLER_ART } from '../domain/hero-traveller-art';
import { pathPoints, svgNodes } from '../domain/svg-tree';
import { CLOUD_LIGHT, CloudBody, HeroScene, PaintFilters } from './hero-scene';
import css from './home-hero.module.css';

// The scene as the server sends it: static markup, parsed back into a document to read it (no styles: the tests'
// DOM takes none, so the motion rules are checked on the classes each layer carries).
function scene(paint?: string): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(<HeroScene paint={paint} />), 'text/html');
}

/** A class of the hero's CSS Module, which must exist. */
function cls(key: string): string {
  const name = css[key];
  if (!name) throw new Error(`home-hero.module.css has no .${key}`);
  return name;
}
const classes = (element: Element) => (element.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
const has = (element: Element, key: string) => classes(element).includes(cls(key));
const layers = (doc: Document) => [...doc.querySelectorAll(`.${cls('stage')} > svg, .${cls('stage')} > span`)];
const part = (element: Element) => element.getAttribute('data-part');

describe('HeroScene (#571)', () => {
  it('is static markup, the same every time, with no script and nothing from another host', () => {
    const html = renderToStaticMarkup(<HeroScene />);
    expect(renderToStaticMarkup(<HeroScene />)).toBe(html);
    expect(html).not.toMatch(/<script|on[a-z]+=|javascript:/i);
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('draws the scene back to front: sky, far clouds, the door, the stairs, the traveller, dust, near clouds, grain', () => {
    const doc = scene();
    const order = layers(doc).map((layer) => {
      if (has(layer, 'sky')) return 'sky';
      if (has(layer, 'grain')) return 'grain';
      if (has(layer, 'defs')) return 'defs';
      return part(layer);
    });
    const squeezed = order.filter((name, i) => name !== order[i - 1]);
    expect(squeezed).toEqual([
      'defs',
      'sky',
      'cloud-far',
      'halo',
      'door',
      'door-light',
      'cloud-mid',
      'spill',
      'stairs',
      'aura',
      'traveller',
      'mist',
      'mote',
      'cloud-near',
      'grain',
    ]);
    expect(order.filter((name) => name === 'mote')).toHaveLength(16);
  });

  it('gives every moving part an element of its own, and moves nothing inside an SVG', () => {
    const doc = scene();
    const moving = ['drift', 'glow', 'spill', 'mote'];
    for (const layer of layers(doc))
      for (const inner of layer.querySelectorAll('*'))
        for (const name of moving) expect(has(inner, name), `${inner.tagName} inside a layer moves`).toBe(false);
    const count = (name: string) => layers(doc).filter((layer) => has(layer, name)).length;
    // Nine clouds drift; the door's halo, its light and the traveller's aura breathe; the light spills; dust rises.
    expect(count('drift')).toBe(9);
    expect(count('glow')).toBe(3);
    expect(count('spill')).toBe(1);
    expect(count('mote')).toBe(16);
    // Which parts: the clouds drift, the halo, the door's light and the aura breathe.
    expect(
      layers(doc)
        .filter((layer) => has(layer, 'glow'))
        .map(part),
    ).toEqual(['halo', 'door-light', 'aura']);
    expect(
      layers(doc)
        .filter((layer) => has(layer, 'drift'))
        .every((layer) => part(layer)?.startsWith('cloud-')),
    ).toBe(true);
  });

  it('paints each cloud alone in its layer, so its paint filter is drawn once and the layer moves as a picture', () => {
    const doc = scene();
    for (const layer of layers(doc).filter((l) => l.querySelector('[filter*="hero-paint"]'))) {
      expect(has(layer, 'drift')).toBe(true);
      expect(layer.querySelectorAll('linearGradient[id^="hero-cloud-"]')).toHaveLength(1);
      // It drifts by a share of its own width, set on the layer.
      const style = layer.getAttribute('style') ?? '';
      expect(style).toMatch(/--dur:\d+s/);
      expect(style).toMatch(/--from:-[\d.]+%/);
      expect(style).toMatch(/--to:[\d.]+%/);
    }
  });

  it('defines every gradient, filter and mask it uses, each id once', () => {
    const doc = scene();
    const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith('hero-')).toBe(true);
    const used = [...doc.body.innerHTML.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(20);
    for (const id of used) expect(ids, `url(#${id})`).toContain(id);
  });

  it('draws a copy under another prefix with no id of the hero’s, each defined once and each it uses its own (#608)', () => {
    const doc = scene('painting');
    const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith('painting-'), id).toBe(true);
    const used = [...doc.body.innerHTML.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]);
    for (const id of used) expect(ids, `url(#${id})`).toContain(id);
    // The same picture: as many definitions and layers as the hero's, the traveller and his grain among them.
    expect(ids).toHaveLength([...scene().querySelectorAll('[id]')].length);
    expect(layers(doc).map(part)).toEqual(layers(scene()).map(part));
    expect(ids).toContain('painting-trav-grain');
    expect(renderToStaticMarkup(<HeroScene paint="hero" />)).toBe(renderToStaticMarkup(<HeroScene />));
  });

  it('paints the approved traveller: the trench coat’s figure from its data, placed on the stairs, with its grain', () => {
    const doc = scene();
    const layer = doc.querySelector('svg[data-part="traveller"]')!;
    // The whole figure, under the placement that puts his back toe on the sixth step, in the door's group.
    const placed = layer.querySelector(`g[transform="${TRAVELLER_TRANSFORM}"]`)!;
    expect(placed).not.toBeNull();
    expect(placed.closest('g[transform="translate(46 0)"]')).not.toBeNull();
    expect(placed.querySelectorAll('*')).toHaveLength(svgNodes(TRAVELLER_ART).length);
    // Its own grain, painted over it and kept inside its shape.
    const grain = layer.querySelector('#hero-trav-grain')!;
    expect(grain.tagName.toLowerCase()).toBe('filter');
    expect(placed.querySelector(':scope > g')).toHaveAttribute('filter', 'url(#hero-trav-grain)');
    expect(placed.querySelector('g[transform="rotate(2.5 8 -200)"]')).not.toBeNull();
    // Painted in the approved colours: the camel coat and the brick-red scarf.
    expect(placed.querySelector('path[fill="#b98a56"]')).not.toBeNull();
    expect(placed.querySelector('path[fill="#b4473a"]')).not.toBeNull();
    // Nothing of the figure before him is left: no rig parts, ghost mask, plane filters or rim light.
    for (const id of [
      'hero-ghost',
      'hero-ghost-fade',
      'hero-fig-soft',
      'hero-plane-soft',
      'hero-jacket',
      'hero-trousers-front',
    ])
      expect(doc.getElementById(id), id).toBeNull();
    expect(doc.querySelector('[id^="hero-clip-"]')).toBeNull();
    expect(doc.querySelector('g[stroke="#ffd9a0"]')).toBeNull();
  });

  it('keeps the whole figure inside its layer, the scarf’s tip and the soles included', () => {
    const layer = scene().querySelector('svg[data-part="traveller"]')!;
    const [x, y, width, height] = layer.getAttribute('viewBox')!.split(' ').map(Number) as [
      number,
      number,
      number,
      number,
    ];
    // The layer's viewBox is in the canvas's units, moved with the door's group.
    const points = svgNodes(TRAVELLER_ART)
      .filter((node) => node.tag === 'path')
      .flatMap((node) => pathPoints(node.attrs.d!, 6))
      .map(travellerToCanvas)
      .map((p) => ({ x: p.x + 46, y: p.y }));
    // A painted stroke is at most 2.4 of the figure's units wide: a little over 1 on the canvas, so 2 units clear.
    for (const p of points) {
      expect(p.x).toBeGreaterThan(x + 2);
      expect(p.x).toBeLessThan(x + width - 2);
      expect(p.y).toBeGreaterThan(y + 2);
      expect(p.y).toBeLessThan(y + height - 2);
    }
    // The figure stands where the layer is: the back toe in it.
    expect(TRAVELLER_AT.x + 46).toBeGreaterThan(x);
    expect(TRAVELLER_AT.y).toBeLessThan(y + height);
  });

  it('lays a soft shadow under each shoe and the mist of the door’s light at his feet', () => {
    const doc = scene();
    const { back, front } = travellerSoles();
    const shadows = [...doc.querySelectorAll('svg[data-part="traveller"] g[fill="#2b3a6b"] ellipse')];
    expect(shadows).toHaveLength(2);
    const mist = [...doc.querySelectorAll('svg[data-part="mist"] g[fill="#fff1d6"] ellipse')];
    expect(mist).toHaveLength(2);
    for (const [ellipse, sole] of [
      [shadows[0]!, back],
      [shadows[1]!, front],
      [mist[0]!, back],
      [mist[1]!, front],
    ] as const) {
      // Centred under the shoe, as wide as it is long or a little more.
      expect(Number(ellipse.getAttribute('cx'))).toBeCloseTo((sole.left + sole.right) / 2, 1);
      expect(Math.abs(Number(ellipse.getAttribute('cy')) - sole.y)).toBeLessThan(2);
      expect(Number(ellipse.getAttribute('rx')) * 2).toBeGreaterThan(sole.right - sole.left);
    }
    // The shadows lie on the steps' treads, not on the risers below them.
    expect(Number(shadows[0]!.getAttribute('cy'))).toBeLessThan(STEPS[5]!.y + 8);
    expect(Number(shadows[1]!.getAttribute('cy'))).toBeLessThan(STEPS[4]!.y + 8);
    // The aura breathes as the door's light does; the mist at the feet is light on the steps.
    const aura = doc.querySelector('ellipse[fill="#ffe3ae"]')!;
    expect(has(aura.closest('svg')!, 'glow')).toBe(true);
    expect(has(aura.closest('svg')!, 'screen')).toBe(true);
    // The prototype's 0.34 was overridden by its breathing: the aura breathes from 0.78 to 1, as approved.
    expect(aura).not.toHaveAttribute('opacity');
    expect(has(mist[0]!.closest('svg')!, 'screen')).toBe(true);
    // The aura glows behind him on the door's side: its centre right of his middle, its height his.
    const auraAt = travellerToCanvas({ x: 0, y: -200 });
    expect(Number(aura.getAttribute('cx')) + TRAVELLER_AT.x).toBeGreaterThan(auraAt.x);
    expect(Number(aura.getAttribute('ry')) * 2).toBeGreaterThan(180);
  });

  it('places every layer on the canvas in percent, so the scene scales as one picture', () => {
    for (const layer of layers(scene()).filter((l) => has(l, 'layer') || has(l, 'mote'))) {
      const style = layer.getAttribute('style') ?? '';
      for (const side of ['left', 'top', 'width', 'height']) expect(style).toMatch(new RegExp(`${side}:-?[\\d.]+%`));
    }
  });

  it('raises each mote by its own size’s share of the rise, from below its brightest', () => {
    for (const mote of layers(scene()).filter((l) => part(l) === 'mote')) {
      const style = mote.getAttribute('style') ?? '';
      expect(style).toMatch(/--rise:-\d+(\.\d+)?%/);
      expect(style).toMatch(/--delay:-[\d.]+s/);
      expect(style).toMatch(/--o:0\.\d+/);
    }
  });

  it('lets the near clouds hang below the canvas, over How it works; every other layer fades out above the edge (#577)', () => {
    const doc = scene();
    const crossing = layers(doc).filter((layer) => {
      const style = layer.getAttribute('style') ?? '';
      const top = Number(/top:(-?[\d.]+)%/.exec(style)?.[1]);
      const height = Number(/height:([\d.]+)%/.exec(style)?.[1]);
      return top + height > 100.001;
    });
    const near = crossing.filter((layer) => part(layer) === 'cloud-near');
    expect(near).toHaveLength(3);
    for (const layer of near) expect(layer.getAttribute('style')).not.toContain('mask-image');
    const others = crossing.filter((layer) => part(layer) !== 'cloud-near');
    expect(others.map(part)).toEqual(['halo', 'spill', 'stairs']);
    for (const layer of others) {
      const style = layer.getAttribute('style') ?? '';
      expect(style).toMatch(/mask-image:linear-gradient\(to bottom, #000 [\d.]+%, transparent [\d.]+%\)/);
      // The fade ends at the canvas's bottom edge, inside the layer.
      const end = Number(/transparent ([\d.]+)%/.exec(style)?.[1]);
      expect(end).toBeGreaterThan(0);
      expect(end).toBeLessThan(100);
    }
  });

  it('defines its paint filters under its own prefix, so another section can have its own (#577)', () => {
    const doc = scene();
    for (const id of ['hero-paint', 'hero-paint-soft', 'hero-grain'])
      expect(doc.getElementById(id)?.tagName).toBe('filter');
    expect(
      new DOMParser()
        .parseFromString(
          renderToStaticMarkup(
            <svg>
              <PaintFilters prefix="other" />
            </svg>,
          ),
          'text/html',
        )
        .querySelectorAll('filter[id^="other-"]'),
    ).toHaveLength(3);
  });
});

/** A still test cloud, from its own seed. */
const testCloud = (id = 'test-cloud') =>
  cloud(
    id,
    'far',
    { x: 300, y: 200, w: 400, flat: 0.2, opacity: 1, soft: false, duration: 0, amplitude: 0 },
    seededRandom(5),
  );

/** Markup in an <svg>, parsed back into a document. */
const svgDoc = (node: ReactNode) =>
  new DOMParser().parseFromString(renderToStaticMarkup(<svg>{node}</svg>), 'text/html');

const LIGHTS: readonly SkyLight[] = ['morning', 'noon', 'after', 'golden', 'dusk', 'night', 'dawn'];

describe('CloudBody and CLOUD_LIGHT (the redesign of 2026-12-05)', () => {
  it('has colours for every time of day, each a different palette', () => {
    expect(Object.keys(CLOUD_LIGHT).sort()).toEqual([...LIGHTS].sort());
    const palettes = LIGHTS.map((light) => JSON.stringify(CLOUD_LIGHT[light]));
    expect(new Set(palettes).size).toBe(LIGHTS.length);
    for (const light of LIGHTS) {
      const { crownOpacity, ...colours } = CLOUD_LIGHT[light];
      for (const colour of Object.values(colours)) expect(colour, light).toMatch(/^#[0-9a-f]{6}$/);
      expect(crownOpacity).toBeGreaterThan(0);
      expect(crownOpacity).toBeLessThanOrEqual(1);
    }
    // Softer light on the crown at dusk and at night than at noon.
    expect(CLOUD_LIGHT.dusk.crownOpacity).toBeLessThan(CLOUD_LIGHT.noon.crownOpacity);
    expect(CLOUD_LIGHT.night.crownOpacity).toBeLessThan(CLOUD_LIGHT.noon.crownOpacity);
  });

  it('paints a cloud in the morning’s colours by default, the hero’s own', () => {
    const doc = svgDoc(<CloudBody cloud={testCloud()} filter="x-paint" />);
    const stops = [...doc.querySelectorAll('#test-cloud stop')].map((stop) => stop.getAttribute('stop-color'));
    expect(stops).toEqual([CLOUD_LIGHT.morning.top, CLOUD_LIGHT.morning.mid, CLOUD_LIGHT.morning.low]);
    expect(doc.querySelector('ellipse')).toHaveAttribute('fill', CLOUD_LIGHT.morning.base);
  });

  it.each(LIGHTS)('paints a cloud lit for %s: its gradient, base, twins and crown in that light', (light) => {
    const c = CLOUD_LIGHT[light];
    const doc = svgDoc(<CloudBody cloud={testCloud()} light={light} filter="x-paint" />);
    const gradient = doc.getElementById('test-cloud')!;
    expect(gradient.tagName.toLowerCase()).toBe('lineargradient');
    expect([...gradient.querySelectorAll('stop')].map((stop) => stop.getAttribute('stop-color'))).toEqual([
      c.top,
      c.mid,
      c.low,
    ]);
    const body = doc.querySelector('g[filter="url(#x-paint)"]')!;
    expect(body).not.toBeNull();
    expect(body.querySelector('ellipse')).toHaveAttribute('fill', c.base);
    const fills = [...body.querySelectorAll('circle')].map((circle) => circle.getAttribute('fill'));
    expect(fills).toContain(c.twin);
    expect(fills).toContain(c.crown);
    expect(fills).toContain('url(#test-cloud)');
    for (const crown of body.querySelectorAll(`circle[fill="${c.crown}"]`))
      expect(crown).toHaveAttribute('opacity', String(c.crownOpacity));
  });

  it('is the same every time, holds no script, and moves nothing: no animation and no drift', () => {
    const html = renderToStaticMarkup(
      <svg>
        <CloudBody cloud={testCloud()} light="dusk" filter="x-paint" />
      </svg>,
    );
    expect(
      renderToStaticMarkup(
        <svg>
          <CloudBody cloud={testCloud()} light="dusk" filter="x-paint" />
        </svg>,
      ),
    ).toBe(html);
    expect(html).not.toMatch(/<script|on[a-z]+=|<animate|--dur/i);
  });

  it('names its gradient by the cloud’s own id, so two clouds on one page never share an id', () => {
    const doc = svgDoc(
      <>
        <CloudBody cloud={testCloud('a-cloud')} filter="x-paint" />
        <CloudBody cloud={testCloud('b-cloud')} light="night" filter="x-paint" />
      </>,
    );
    const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
    expect(ids).toEqual(['a-cloud', 'b-cloud']);
  });
});

describe('PaintFilters, fine (the redesign of 2026-12-05)', () => {
  const attr = (doc: Document, selector: string, name: string) =>
    Number(doc.querySelector(selector)!.getAttribute(name));

  it('paints finer for a phone’s narrow canvas: a higher frequency, a smaller wobble and less blur', () => {
    const wide = svgDoc(<PaintFilters prefix="w" />);
    const fine = svgDoc(<PaintFilters prefix="f" fine />);
    for (const [w, f] of [
      ['#w-paint', '#f-paint'],
      ['#w-paint-soft', '#f-paint-soft'],
    ] as const) {
      expect(attr(fine, `${f} feTurbulence`, 'baseFrequency')).toBeGreaterThan(
        attr(wide, `${w} feTurbulence`, 'baseFrequency'),
      );
      expect(attr(fine, `${f} feDisplacementMap`, 'scale')).toBeLessThan(attr(wide, `${w} feDisplacementMap`, 'scale'));
      expect(attr(fine, `${f} feGaussianBlur`, 'stdDeviation')).toBeLessThan(
        attr(wide, `${w} feGaussianBlur`, 'stdDeviation'),
      );
    }
  });

  it('keeps the hero’s own filters when not fine, and the same three ids under its prefix either way', () => {
    const wide = svgDoc(<PaintFilters prefix="w" />);
    expect(attr(wide, '#w-paint feTurbulence', 'baseFrequency')).toBe(0.012);
    expect(attr(wide, '#w-paint feDisplacementMap', 'scale')).toBe(26);
    expect(attr(wide, '#w-paint-soft feGaussianBlur', 'stdDeviation')).toBe(5);
    const fine = svgDoc(<PaintFilters prefix="f" fine />);
    expect([...fine.querySelectorAll('filter')].map((f) => f.id)).toEqual(['f-paint', 'f-paint-soft', 'f-grain']);
    expect(svgDoc(<PaintFilters prefix="w" fine={false} />).body.innerHTML).toBe(wide.body.innerHTML);
  });
});
