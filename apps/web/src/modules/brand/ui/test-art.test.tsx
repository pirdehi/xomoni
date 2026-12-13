// @vitest-environment happy-dom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ARCHETYPE_GLYPHS, TRAIT_GLYPHS } from './test-art-parts';
import { BAND, TILE, TestArt, WonderingTraveller } from './test-art';

const ids = (root: ParentNode) => [...root.querySelectorAll('[id]')].map((node) => node.id);

describe('the tests’ pictures (#690)', () => {
  it.each([
    ['archetypes', 'dial'],
    ['big-five', 'rays'],
    ['values', 'path'],
    ['professional', 'map'],
    ['brand-perception', 'mirror'],
  ])('draws %s’s picture (%s), hidden from screen readers', (key, name) => {
    const { container } = render(<TestArt testKey={key} />);
    const art = container.querySelector(`[data-test-art="${name}"]`);
    expect(art).not.toBeNull();
    expect(art).toHaveAttribute('aria-hidden', 'true');
    // A tile beside the text, and a band above it on a narrow card.
    const svgs = art!.querySelectorAll('svg');
    expect(svgs).toHaveLength(2);
    expect(svgs[0]).toHaveAttribute('viewBox', `0 0 ${String(TILE.w)} ${String(TILE.h)}`);
    expect(svgs[1]).toHaveAttribute('viewBox', `0 0 ${String(BAND.w)} ${String(BAND.h)}`);
    for (const svg of svgs) expect(svg).toHaveAttribute('focusable', 'false');
  });

  it('the dial carries the twelve archetypes’ signs, the rays the five traits', () => {
    const dial = render(<TestArt testKey="archetypes" />).container;
    expect(ARCHETYPE_GLYPHS).toHaveLength(12);
    expect(dial.querySelectorAll('svg')[0]!.querySelectorAll('[data-sign]')).toHaveLength(12);
    const rays = render(<TestArt testKey="big-five" />).container;
    expect(TRAIT_GLYPHS).toHaveLength(5);
    expect(rays.querySelectorAll('svg')[0]!.querySelectorAll('[data-trait]')).toHaveLength(5);
  });

  it('draws nothing for a test it has no picture for, or a key like a prototype’s', () => {
    expect(render(<TestArt testKey="unknown" />).container).toBeEmptyDOMElement();
    expect(render(<TestArt testKey="constructor" />).container).toBeEmptyDOMElement();
  });

  it('gives every gradient and filter an id no other picture on the page shares', () => {
    const { container } = render(
      <>
        <TestArt testKey="archetypes" />
        <TestArt testKey="big-five" />
        <TestArt testKey="values" />
        <TestArt testKey="professional" />
        <TestArt testKey="archetypes" />
        <TestArt testKey="brand-perception" />
        <TestArt testKey="brand-perception" />
        <WonderingTraveller />
      </>,
    );
    const all = ids(container);
    expect(all.length).toBeGreaterThan(10);
    expect(new Set(all).size).toBe(all.length);
    // Ids are plain letters and digits, so `url(#…)` finds them.
    for (const id of all) expect(id).toMatch(/^[A-Za-z0-9]+$/);
  });

  it('every url(#…) a picture uses points at an id inside that picture', () => {
    const { container } = render(<TestArt testKey="values" />);
    const own = new Set(ids(container));
    const used = [...container.innerHTML.matchAll(/url\(#([^)]+)\)/g)].map((match) => match[1]!);
    expect(used.length).toBeGreaterThan(0);
    for (const id of used) expect(own.has(id)).toBe(true);
  });

  it('the wondering traveller beside the first note is hidden from screen readers', () => {
    const { container } = render(<WonderingTraveller />);
    const svg = container.querySelector('[data-test-art="wonder"]');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg!.querySelector('[data-traveller="wonder"]')).not.toBeNull();
  });

  it('the mirror (#712) shows three people in its glass, clipped to it, and every url(#…) stays inside it', () => {
    const { container } = render(<TestArt testKey="brand-perception" />);
    const tile = container.querySelectorAll('svg')[0]!;
    expect(tile.querySelectorAll('[data-glimpse]')).toHaveLength(3);
    const clip = tile.querySelector('clipPath')!;
    expect(tile.querySelector(`[clip-path="url(#${clip.id})"]`)).not.toBeNull();
    const own = new Set(ids(container));
    for (const [, id] of container.innerHTML.matchAll(/url\(#([^)]+)\)/g)) expect(own.has(id!)).toBe(true);
  });
});
