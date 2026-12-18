import { describe, expect, it } from 'vitest';
import { type SvgNode, isSvgAttribute, isSvgTag, svgNodes } from '@/modules/landing/domain/svg-tree';
import { CHART_GEOMETRY, CHART_MARKS } from './journey-chart-marks';

const G = CHART_GEOMETRY;

describe('the chart’s marks and measures (#736), generated from the approved board', () => {
  it('draws its marks with the tree renderer’s elements and attributes only', () => {
    const trees: readonly (readonly SvgNode[])[] = [
      CHART_MARKS.wake,
      CHART_MARKS.flag,
      CHART_MARKS.band,
      CHART_MARKS.shadow,
      CHART_MARKS.fogSeal,
      ...CHART_MARKS.seals.flatMap((seal) => [seal.ahead, seal.ring, seal.mark, seal.done]),
    ];
    for (const tree of trees) {
      const nodes = svgNodes(tree);
      expect(nodes.length).toBeGreaterThan(0);
      for (const node of nodes) {
        expect(isSvgTag(node.tag), node.tag).toBe(true);
        for (const name of Object.keys(node.attrs)) expect(isSvgAttribute(name), name).toBe(true);
      }
    }
  });

  it('has a seal, a flag and a banderole for each stop the traveller can reach, 0 to 9', () => {
    expect(CHART_MARKS.seals.length).toBeGreaterThanOrEqual(10);
    expect(CHART_MARKS.flags).toHaveLength(10);
    expect(CHART_MARKS.bands).toHaveLength(10);
    for (const seal of CHART_MARKS.seals.slice(0, 10)) {
      expect(seal.at[0]).toBeGreaterThan(0);
      expect(seal.at[0]).toBeLessThan(G.width);
      expect(seal.at[1]).toBeGreaterThan(0);
      expect(seal.at[1]).toBeLessThan(G.height);
    }
  });

  it('marks the start with Xomoni’s X and its head dot in each look, not an anchor (2026-12-18)', () => {
    const start = CHART_MARKS.seals[0]!;
    const arms = /^M[^A-Za-z]+C[^A-Za-z]+M[^A-Za-z]+C[^A-Za-z]+$/;
    for (const [look, colour] of [
      [start.ahead, '#3D2918'],
      [start.mark, '#3D2918'],
      [start.done, '#F0C7B4'],
    ] as const) {
      const nodes = svgNodes(look);
      const x = nodes.filter((n) => n.tag === 'path' && arms.test(n.attrs.d ?? ''));
      expect(x).toHaveLength(1);
      expect(x[0]?.attrs['stroke-linecap']).toBe('round');
      const dots = nodes.filter((n) => n.tag === 'circle' && n.attrs.fill === colour && n.attrs.stroke === 'none');
      expect(dots).toHaveLength(1);
      for (const n of nodes) if (n.tag === 'path') expect(n.attrs.d ?? '').not.toMatch(/[VH]/);
    }
    // the other stops keep their numbers
    const one = svgNodes(CHART_MARKS.seals[1]!.done).find((n) => n.tag === 'text');
    expect(one?.text).toBe('1');
  });

  it('measures the course in nine legs, quay 0 to quay 9, each further along', () => {
    expect(G.segments).toHaveLength(9);
    for (const segment of G.segments) expect(segment).toHaveLength(4);
    expect(G.quayDistances).toHaveLength(10);
    expect(G.quayDistances[0]).toBe(0);
    expect(G.quayDistances.at(-1)).toBeCloseTo(G.length, 3);
    expect(G.quayDistances.every((d, k) => k === 0 || d > G.quayDistances[k - 1]!)).toBe(true);
  });

  it('moors the ship and stands the traveller at each stop, on the chart', () => {
    expect(G.moorings).toHaveLength(10);
    expect(G.traveller).toHaveLength(10);
    for (const m of G.moorings) {
      expect(m.d).toBeGreaterThanOrEqual(0);
      expect(m.d).toBeLessThanOrEqual(G.length);
      expect(Math.abs(m.f)).toBe(1);
    }
    expect(G.pxPerUnit).toBeCloseTo(1064 / 1200, 4);
  });

  it('draws the course as one path, and the progress arc as the ring’s circumference', () => {
    expect(CHART_MARKS.courseD).toMatch(/^M[\d.]+[ ,][\d.]+C/);
    expect(G.arcLength).toBeCloseTo(2 * Math.PI * G.arcRadius, 1);
  });
});
