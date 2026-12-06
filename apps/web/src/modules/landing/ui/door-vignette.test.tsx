// @vitest-environment happy-dom
import { render } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { stairs } from '../domain/hero-scene';
import { DOOR_VIEW, DoorVignette } from './door-vignette';
import { HeroScene } from './hero-scene';

/** Every id in a piece of markup. */
const idsIn = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);

const vignette = (container: HTMLElement) => container.querySelector('[data-door-vignette]')!;

describe('DoorVignette, the hero’s door on its own (#605)', () => {
  it('is decoration: one svg, hidden from assistive technology and out of the tab order', () => {
    const { container } = render(<DoorVignette paint="window" className="placed" />);

    expect(container.querySelectorAll('svg')).toHaveLength(1);
    const svg = vignette(container);
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveClass('placed');
  });

  it('fits the door in its box, standing on its bottom edge, and draws its stairs and clouds past it', () => {
    const { container } = render(<DoorVignette paint="window" />);

    const svg = vignette(container);
    expect(svg).toHaveAttribute('viewBox', `${DOOR_VIEW.x} ${DOOR_VIEW.y} ${DOOR_VIEW.width} ${DOOR_VIEW.height}`);
    expect(svg).toHaveAttribute('preserveAspectRatio', 'xMidYMax meet');
    expect((svg as SVGElement).style.overflow).toBe('visible');
  });

  it('draws the halo, the door, its light, the light on the stairs, the stairs and three clouds, and no traveller', () => {
    const { container } = render(<DoorVignette paint="window" />);

    const parts = [...vignette(container).querySelectorAll(':scope > [data-part]')].map((part) =>
      part.getAttribute('data-part'),
    );
    expect(parts).toEqual(['halo', 'cloud', 'door', 'door-light', 'cloud', 'spill', 'stairs', 'cloud']);
    expect(container.querySelector('[data-part="traveller"]')).toBeNull();
    // Every shape of the hero's twelve stairs, over their underside.
    expect(container.querySelectorAll('[data-part="stairs"] path')).toHaveLength(stairs().steps.length + 1);
  });

  it('stands on its own definitions: every id is its own, and every reference finds one', () => {
    const { container } = render(<DoorVignette paint="window" />);

    const ids = [...container.querySelectorAll('[id]')].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^window-/);
    const refs = [...container.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]);
    expect(refs.length).toBeGreaterThan(10);
    for (const ref of refs) expect(ids).toContain(ref);
  });

  it('shares no id with the hero’s scene, so it can stand over the home page', () => {
    const door = idsIn(renderToStaticMarkup(<DoorVignette paint="window" />));
    const hero = new Set(idsIn(renderToStaticMarkup(<HeroScene />)));

    expect(hero.size).toBeGreaterThan(10);
    expect(door.filter((id) => hero.has(id))).toEqual([]);
  });

  it('shares no id with a vignette under another prefix, and paints the same door', () => {
    const one = renderToStaticMarkup(<DoorVignette paint="page-door" />);
    const other = renderToStaticMarkup(<DoorVignette paint="dialog-door" />);

    const others = new Set(idsIn(other));
    expect(idsIn(one).filter((id) => others.has(id))).toEqual([]);
    expect(one.replaceAll('page-door', 'dialog-door')).toBe(other);
  });

  it('never moves: nothing in it drifts or breathes', () => {
    const html = renderToStaticMarkup(<DoorVignette paint="window" />);

    expect(html).not.toMatch(/animation|<animate/);
    expect(html).not.toContain('class=');
  });
});
