import { describe, expect, it } from 'vitest';
import { TRAVELLER_ART, TRAVELLER_ART_LEAN, TRAVELLER_SHOES } from './hero-traveller-art';
import { SVG_TAGS, isSvgAttribute, isSvgTag, svgIds, svgNodes, svgReferences } from './svg-tree';

const nodes = svgNodes(TRAVELLER_ART);

describe('the traveller’s figure, as data (#595)', () => {
  it('is the approved figure’s tree: its grain filter, then the leaning figure under it', () => {
    expect(nodes).toHaveLength(180);
    expect(TRAVELLER_ART.map((node) => node.tag)).toEqual(['defs', 'g']);
    const [defs, painted] = TRAVELLER_ART;
    expect(defs!.children?.map((node) => [node.tag, node.attrs.id])).toEqual([['filter', 'hero-trav-grain']]);
    expect(painted!.attrs).toEqual({ filter: 'url(#hero-trav-grain)' });
    // One group inside it carries the lean, and everything else is drawn in it.
    expect(painted!.children).toHaveLength(1);
    const lean = painted!.children![0]!;
    const { angle, x, y } = TRAVELLER_ART_LEAN;
    expect(lean.attrs).toEqual({ transform: `rotate(${angle} ${x} ${y})` });
    expect(TRAVELLER_ART_LEAN).toEqual({ angle: 2.5, x: 8, y: -200 });
  });

  it('holds only whitelisted elements and attributes, every value a string', () => {
    for (const node of nodes) {
      expect(isSvgTag(node.tag), node.tag).toBe(true);
      for (const [name, value] of Object.entries(node.attrs)) {
        expect(isSvgAttribute(name), `${name} on <${node.tag}>`).toBe(true);
        expect(typeof value).toBe('string');
      }
    }
    // Every kind of element on the list is used, by the figure or by the journey map (#736), so the list holds
    // nothing neither needs.
    const journeyOnly = ['circle', 'rect', 'text', 'tspan', 'radialGradient', 'feDisplacementMap'];
    expect(new Set([...nodes.map((node) => node.tag), ...journeyOnly])).toEqual(new Set(SVG_TAGS));
  });

  it('defines each id once, all under hero-trav-, and refers only to ids it defines', () => {
    const ids = svgIds(TRAVELLER_ART);
    // The grain, the two shades and a clip path for each of the eighteen painted parts.
    expect(ids).toHaveLength(21);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^hero-trav-[\w-]+$/);
    const references = svgReferences(TRAVELLER_ART);
    expect(references.length).toBeGreaterThan(ids.length);
    for (const id of references) expect(ids, `url(#${id})`).toContain(id);
    // And every clip path and gradient is used.
    for (const id of ids) expect(references, id).toContain(id);
  });

  it('carries nothing that reaches outside the page: no other host, no script, no style, no entity', () => {
    const values = nodes.flatMap((node) => Object.values(node.attrs));
    for (const value of values) {
      expect(value).not.toMatch(/javascript:|data:|https?:|\/\/|<|>|&|expression\(/i);
      // The only references are url(#…) to the tree's own ids.
      expect(value.replace(/url\(#[\w-]+\)/g, '')).not.toMatch(/url\(/);
    }
  });

  it('draws every shape with finite numbers, each clip path a single path, a <stop> only in a gradient', () => {
    for (const node of nodes) {
      if (node.tag === 'path') {
        expect(node.attrs.d).toMatch(/^M[-\d. ]+(?:[CLZ][-\d. ]*)*$/);
        for (const number of node.attrs.d!.match(/-?\d*\.?\d+/g)!) expect(Number.isFinite(Number(number))).toBe(true);
      }
      if (node.tag === 'clipPath') expect(node.children?.map((child) => child.tag)).toEqual(['path']);
      for (const child of node.children ?? []) if (child.tag === 'stop') expect(node.tag).toBe('linearGradient');
      if (node.tag === 'path' || node.tag === 'ellipse' || node.tag === 'stop') expect(node.children).toBeUndefined();
    }
  });

  it('is painted in the approved colours: the camel coat, the brick-red scarf, the navy trousers, a warm rim', () => {
    const fills = new Set(nodes.map((node) => node.attrs.fill));
    for (const colour of ['#b98a56', '#b4473a', '#2d3550', '#3a2a22', '#dfa982', '#ffe0a6'])
      expect(fills).toContain(colour);
    // Nothing of the figure before him: the blue jacket and the sand trousers are gone.
    for (const colour of ['#4f649c', '#d6a756']) expect(fills).not.toContain(colour);
  });

  it('keeps the shoes’ outlines as the clip paths they are drawn in', () => {
    const clips = nodes.filter((node) => node.tag === 'clipPath').map((node) => node.children![0]!.attrs.d);
    expect(clips).toContain(TRAVELLER_SHOES.back);
    expect(clips).toContain(TRAVELLER_SHOES.front);
  });
});
