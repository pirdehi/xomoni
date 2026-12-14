import { describe, expect, it } from 'vitest';
import {
  type SvgNode,
  isSvgAttribute,
  isSvgTag,
  svgIds,
  svgNodes,
  svgReferences,
} from '@/modules/landing/domain/svg-tree';
import { CHART_ART } from './journey-chart-art';
import { CHART_MARKS } from './journey-chart-marks';

/** Every tree of the chart's still art, by name. */
const TREES: readonly (readonly [string, readonly SvgNode[]])[] = [
  ['under', CHART_ART.under],
  ...CHART_ART.washes.map((wash, k): readonly [string, readonly SvgNode[]] => [`wash ${String(k)}`, wash]),
  ['over', CHART_ART.over],
  ['fog', CHART_ART.fog],
  ['labels', CHART_ART.labels],
  ['paper', CHART_ART.paper],
  ['figure', CHART_ART.figure],
  ['hull', CHART_ART.hull],
];
const ALL = TREES.flatMap(([, tree]) => tree);

describe('the chart’s still art (#736), generated from the approved board', () => {
  it.each(TREES)('%s holds only the elements and attributes the tree renderer allows', (_, tree) => {
    const nodes = svgNodes(tree);
    expect(nodes.length).toBeGreaterThan(0);
    for (const node of nodes) {
      expect(isSvgTag(node.tag), node.tag).toBe(true);
      for (const name of Object.keys(node.attrs)) expect(isSvgAttribute(name), `${node.tag} ${name}`).toBe(true);
    }
  });

  it('never loads or runs anything: no use, href, style, script or event handler', () => {
    for (const node of svgNodes(ALL)) {
      expect(['use', 'script', 'foreignObject', 'image', 'a']).not.toContain(node.tag);
      for (const [name, value] of Object.entries(node.attrs)) {
        expect(name).not.toMatch(/^(on|href|xlink:href|style)/i);
        expect(value).not.toMatch(/javascript:|https?:|data:/i);
      }
    }
  });

  it('gives every id the chart’s prefix, once in all its layers', () => {
    const ids = svgIds(ALL);
    expect(ids.length).toBeGreaterThan(5);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^jc-[A-Za-z0-9-]+$/);
  });

  it('points every url(#…) at an id the art defines', () => {
    const own = new Set(svgIds(ALL));
    const used = svgReferences(ALL);
    expect(used.length).toBeGreaterThan(5);
    for (const id of used) expect(own.has(id), id).toBe(true);
  });

  it('has one wash per stop, 0 to 9, each tinting by multiplying (a class, not inline style)', () => {
    expect(CHART_ART.washes).toHaveLength(10);
    for (const wash of CHART_ART.washes) expect(svgNodes(wash).some((node) => node.tag === 'path')).toBe(true);
  });

  it('marks the dyers’ cloths of stop 8 so the chart can colour them', () => {
    const cloths = svgNodes(CHART_ART.over).filter((node) => node.attrs['data-part'] === 'cloth');
    expect(cloths.length).toBeGreaterThan(0);
  });

  it('letters the chart in IM Fell English, which the page’s fonts replace', () => {
    const faces = new Set(
      svgNodes(CHART_ART.labels).flatMap((node) => (node.attrs['font-family'] ? [node.attrs['font-family']] : [])),
    );
    expect([...faces].every((face) => face.startsWith('IM Fell English'))).toBe(true);
  });

  it('shares no id with the marks drawn over it, and the marks refer to none', () => {
    const marks = [
      ...CHART_MARKS.wake,
      ...CHART_MARKS.flag,
      ...CHART_MARKS.band,
      ...CHART_MARKS.shadow,
      ...CHART_MARKS.fogSeal,
      ...CHART_MARKS.seals.flatMap((seal) => [...seal.ahead, ...seal.ring, ...seal.mark, ...seal.done]),
    ];
    expect(svgIds(marks)).toEqual([]);
    expect(svgReferences(marks)).toEqual([]);
  });
});
