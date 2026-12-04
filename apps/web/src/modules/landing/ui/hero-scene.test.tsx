// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TRAVELLER } from '../domain/hero-scene';
import { HeroScene, PaintFilters } from './hero-scene';
import css from './home-hero.module.css';

// The scene as the server sends it: static markup, parsed back into a document to read it (no styles: the tests'
// DOM takes none, so the motion rules are checked on the classes each layer carries).
function scene(): Document {
  return new DOMParser().parseFromString(renderToStaticMarkup(<HeroScene />), 'text/html');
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

  it('paints the chosen traveller: every part flat, its planes clipped inside it, lit along the right, the hands clasped behind', () => {
    const doc = scene();
    const paths = [...doc.querySelectorAll('path')].map((p) => p.getAttribute('d'));
    for (const [part, d] of Object.entries(TRAVELLER)) expect(paths, part).toContain(d);
    const body = doc.querySelector('g[mask="url(#hero-ghost)"]')!;
    expect(body).toHaveAttribute('filter', 'url(#hero-fig-soft)');
    expect(doc.querySelector('#hero-ghost-fade stop:last-child')).toHaveAttribute('stop-opacity', '0.5');
    // The upper body leans as one, the far upper arm painted behind the jacket and the clasp over it.
    const leaning = body.querySelectorAll('g[transform="translate(4 0) rotate(4 16 -90)"]');
    expect(leaning).toHaveLength(1);
    const order = [...leaning[0]!.querySelectorAll(':scope > path')].map((p) => p.getAttribute('d'));
    expect(order.indexOf(TRAVELLER.upperArmR)).toBeLessThan(order.indexOf(TRAVELLER.jacket));
    expect(order.indexOf(TRAVELLER.jacket)).toBeLessThan(order.indexOf(TRAVELLER.handL));
    expect(order.indexOf(TRAVELLER.handL)).toBeLessThan(order.indexOf(TRAVELLER.thumb));
    // Painted, not outlined: each part is a flat colour, and its planes of light and shade are clipped to it.
    expect(body.querySelector(`path[d="${TRAVELLER.jacket}"]`)).toHaveAttribute('fill', 'url(#hero-jacket)');
    expect(body.querySelector(`path[d="${TRAVELLER.frontLeg}"]`)).toHaveAttribute('fill', 'url(#hero-trousers-front)');
    for (const part of [
      'jacket',
      'upperArmL',
      'forearmL',
      'upperArmR',
      'forearmR',
      'handL',
      'handR',
      'thumb',
      'hair',
      'face',
      'ear',
      'collar',
      'neck',
    ]) {
      const planes = body.querySelector(`g[clip-path="url(#hero-clip-${part})"]`);
      expect(planes, part).not.toBeNull();
      expect(planes!.querySelectorAll('path').length, part).toBeGreaterThan(0);
      expect(doc.querySelector(`#hero-clip-${part} path`), part).toHaveAttribute(
        'd',
        TRAVELLER[part as keyof typeof TRAVELLER],
      );
    }
    // The jacket's far side is lit by the door, with a warm rim at its edge; the big planes are softened, small ones not.
    const jacketPlanes = body.querySelector('g[clip-path="url(#hero-clip-jacket)"]')!;
    expect(jacketPlanes).toHaveAttribute('filter', 'url(#hero-plane-soft)');
    expect(jacketPlanes.querySelector('path[fill="#e8d2a8"]')).not.toBeNull();
    expect(body.querySelector('g[clip-path="url(#hero-clip-ear)"]')).not.toHaveAttribute('filter');
    // The rim light: four strokes on the upper body (the far hand among them) and three on the legs, blended as light.
    const rims = [...body.querySelectorAll('g[stroke="#ffd9a0"]')];
    expect(rims.map((g) => g.querySelectorAll('path').length)).toEqual([4, 3]);
    for (const rim of rims) expect(rim.getAttribute('style')).toContain('mix-blend-mode:screen');
    // No after-images: the figure stands on its own.
    expect(doc.querySelector('g[fill="#e9efff"]')).toBeNull();
    // The aura breathes as the door's light does; the mist at the feet is light on the steps.
    const aura = doc.querySelector('ellipse[fill="#ffe3ae"]')!;
    expect(has(aura.closest('svg')!, 'glow')).toBe(true);
    expect(has(aura.closest('svg')!, 'screen')).toBe(true);
    // The prototype's 0.34 was overridden by its breathing: the aura breathes from 0.78 to 1, as approved.
    expect(aura).not.toHaveAttribute('opacity');
    expect(has(doc.querySelector('g[fill="#fff1d6"]')!.closest('svg')!, 'screen')).toBe(true);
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
