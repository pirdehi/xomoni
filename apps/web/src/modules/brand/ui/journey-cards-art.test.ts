import { describe, expect, it } from 'vitest';
import {
  type SvgNode,
  isSvgAttribute,
  isSvgTag,
  svgIds,
  svgNodes,
  svgReferences,
} from '@/modules/landing/domain/svg-tree';
import { JOURNEY_CARDS_ART as ART } from './journey-cards-art';

const LAYERS = ['pre', 'a', 'b', 'c1', 'c2', 'd8'] as const;

/** Every tree of the art: the shared defs, the traveller, and each card's layers. */
const trees = (): SvgNode[][] => [
  [...ART.defs],
  [...ART.figure],
  ...ART.cards.flatMap((card) => LAYERS.map((layer) => [...card[layer]])),
];

describe('the pocket atlas’s art (#736)', () => {
  it('holds only the tags and attributes the website’s whitelist allows', () => {
    const nodes = trees().flatMap(svgNodes);
    expect(nodes.length).toBeGreaterThan(500);
    for (const node of nodes) {
      expect(isSvgTag(node.tag), node.tag).toBe(true);
      for (const name of Object.keys(node.attrs)) expect(isSvgAttribute(name), name).toBe(true);
    }
  });

  it('can load or run nothing: no data URIs, scripts or links, references only by url(#…)', () => {
    const values = trees()
      .flatMap(svgNodes)
      .flatMap((node) => [...Object.values(node.attrs), node.text ?? '']);
    for (const value of values) {
      expect(value).not.toMatch(/data:|javascript:|https?:|<|>/i);
      if (value.includes('#')) expect(value).toMatch(/^(#[0-9A-Fa-f]{3,8}|url\(#jc-[\w-]+\))$/);
    }
  });

  it('starts every id with jc- and defines each once, so one instance can rename them all', () => {
    const ids = trees().flatMap(svgIds);
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^jc-[\w-]+$/);
  });

  it('refers only to ids the shared defs and the traveller define (the cards define none)', () => {
    const defined = new Set([...svgIds([...ART.defs]), ...svgIds([...ART.figure])]);
    for (const card of ART.cards) for (const layer of LAYERS) expect(svgIds([...card[layer]])).toEqual([]);
    const refs = trees().flatMap(svgReferences);
    expect(refs.length).toBeGreaterThan(20);
    for (const ref of refs) expect(defined.has(ref), ref).toBe(true);
    // the wash, lift and paper filters the component draws with
    for (const id of ['jc-wash', 'jc-lift', 'jc-inner', 'jc-paper-road', 'jc-paper-card0', 'jc-paper-card10'])
      expect(defined.has(id), id).toBe(true);
  });

  it('draws every shape a card refers to, and its edge and land when it clips to them', () => {
    for (const [j, card] of ART.cards.entries()) {
      const refs = LAYERS.flatMap((layer) => svgNodes([...card[layer]]))
        .map((node) => node.attrs.d)
        .filter((d): d is string => d?.startsWith('@') ?? false);
      for (const ref of refs) expect(card.shapes[ref.slice(1)], `card ${String(j)} ${ref}`).toMatch(/^M/);
      if (card.edge) expect(card.shapes[card.edge.slice(1)]).toMatch(/^M/);
      if (card.land) expect(card.shapes[card.land.slice(1)]).toMatch(/^M/);
    }
  });

  it('has a fragment for each of the eleven stops, showing its own stop’s mark', () => {
    expect(ART.cards).toHaveLength(11);
    for (const [j, card] of ART.cards.entries()) {
      if (j < 10) expect(card.stops, `card ${String(j)}`).toContain(j);
      for (const i of card.stops) expect(i).toBeLessThan(10);
      expect(card.torn).toHaveLength(2);
      for (const path of card.torn) expect(path).toMatch(/^M[\d. -]+(L[\d. -]+)+Z$/);
      for (const wash of card.washes) {
        expect(wash.stop).toBeLessThan(10);
        expect(wash.fill).toMatch(/^#[0-9A-Fa-f]{6}$/);
      }
    }
  });

  it('has each stop’s seal, its shadow and its blot, on the chart and the strip, and the red road', () => {
    expect(ART.chartSeals).toHaveLength(10);
    expect(ART.stripSeals).toHaveLength(10);
    for (const seal of [...ART.chartSeals, ...ART.stripSeals]) for (const d of seal) expect(d).toMatch(/^M.*Z$/);
    expect(ART.route).toMatch(/^M/);
  });
});
