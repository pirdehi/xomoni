import { describe, expect, it } from 'vitest';
import {
  SVG_ATTRIBUTES,
  SVG_TAGS,
  type SvgNode,
  isSvgAttribute,
  isSvgTag,
  pathPoints,
  renameIds,
  svgIds,
  svgNodes,
  svgReferences,
} from './svg-tree';

const TREE: readonly SvgNode[] = [
  {
    tag: 'defs',
    attrs: {},
    children: [
      { tag: 'clipPath', attrs: { id: 'a' }, children: [{ tag: 'path', attrs: { d: 'M0 0 L1 1 Z' } }] },
      { tag: 'linearGradient', attrs: { id: 'b' }, children: [{ tag: 'stop', attrs: { 'stop-color': '#fff' } }] },
    ],
  },
  { tag: 'g', attrs: { 'clip-path': 'url(#a)' }, children: [{ tag: 'path', attrs: { fill: 'url(#b)', d: 'M0 0' } }] },
];

describe('the SVG whitelist (#595)', () => {
  it('holds shapes, groups, gradients, clip paths and paint filters only', () => {
    expect(SVG_TAGS).toContain('feTurbulence');
    for (const tag of SVG_TAGS) expect(isSvgTag(tag), tag).toBe(true);
  });

  it('refuses every element that could run code, load from elsewhere or reach outside the tree', () => {
    for (const tag of [
      'script',
      'foreignObject',
      'image',
      'use',
      'a',
      'iframe',
      'style',
      'animate',
      'set',
      'svg',
      'feImage',
      '',
    ])
      expect(isSvgTag(tag), tag).toBe(false);
    // Case matters, as it does in SVG.
    expect(isSvgTag('Path')).toBe(false);
  });

  it('maps each attribute to its React prop, the hyphenated ones to camel case', () => {
    expect(SVG_ATTRIBUTES['clip-path']).toBe('clipPath');
    expect(SVG_ATTRIBUTES['stop-color']).toBe('stopColor');
    expect(SVG_ATTRIBUTES['stop-opacity']).toBe('stopOpacity');
    expect(SVG_ATTRIBUTES['stroke-width']).toBe('strokeWidth');
    expect(SVG_ATTRIBUTES['stroke-linecap']).toBe('strokeLinecap');
    expect(SVG_ATTRIBUTES['stroke-linejoin']).toBe('strokeLinejoin');
    expect(SVG_ATTRIBUTES['color-interpolation-filters']).toBe('colorInterpolationFilters');
    for (const [name, prop] of Object.entries(SVG_ATTRIBUTES)) {
      expect(isSvgAttribute(name), name).toBe(true);
      // React spells data attributes as they are; every other hyphenated one in camel case.
      if (name.startsWith('data-')) expect(prop).toBe(name);
      else expect(prop).not.toContain('-');
      if (!name.includes('-')) expect(prop).toBe(name);
    }
  });

  it('refuses attributes that link, style or script, and never takes a key from the object’s prototype', () => {
    for (const name of [
      'href',
      'xlink:href',
      'style',
      'class',
      'onload',
      'onclick',
      'src',
      'dangerouslySetInnerHTML',
      'clipPath',
      '__proto__',
      'constructor',
      'toString',
      'hasOwnProperty',
    ])
      expect(isSvgAttribute(name), name).toBe(false);
  });
});

describe('walking a tree', () => {
  it('lists every node, each parent before its children, in document order', () => {
    expect(svgNodes(TREE).map((node) => node.tag)).toEqual([
      'defs',
      'clipPath',
      'path',
      'linearGradient',
      'stop',
      'g',
      'path',
    ]);
    expect(svgNodes([])).toEqual([]);
  });

  it('lists the ids it defines and the ids it refers to, repeats included', () => {
    expect(svgIds(TREE)).toEqual(['a', 'b']);
    expect(svgReferences(TREE)).toEqual(['a', 'b']);
    const twice: SvgNode[] = [
      { tag: 'path', attrs: { id: 'x', fill: 'url(#x)', stroke: 'url(#y)' } },
      { tag: 'path', attrs: { id: 'x', filter: 'url(#x)' } },
    ];
    expect(svgIds(twice)).toEqual(['x', 'x']);
    expect(svgReferences(twice)).toEqual(['x', 'y', 'x']);
  });
});

describe('pathPoints', () => {
  it('follows moves, lines and cubics in absolute coordinates, sampling each cubic', () => {
    expect(pathPoints('M0 0 L10 0 L10 10 Z')).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 },
    ]);
    const curve = pathPoints('M0 0 C0 10 10 10 10 0', 4);
    expect(curve).toHaveLength(5);
    expect(curve[0]).toEqual({ x: 0, y: 0 });
    expect(curve[2]).toEqual({ x: 5, y: 7.5 });
    expect(curve[4]).toEqual({ x: 10, y: 0 });
  });

  it('reads repeated coordinates after one command, negative and decimal numbers', () => {
    expect(pathPoints('M-1.5 2 L3 -4 5 .5')).toEqual([
      { x: -1.5, y: 2 },
      { x: 3, y: -4 },
      { x: 5, y: 0.5 },
    ]);
    expect(pathPoints('M0 0 C1 1 2 2 3 3 4 4 5 5 6 6', 1)).toEqual([
      { x: 0, y: 0 },
      { x: 3, y: 3 },
      { x: 6, y: 6 },
    ]);
  });

  it('refuses a command it can’t follow and a path that runs out of numbers', () => {
    expect(() => pathPoints('M0 0 Q1 1 2 2')).toThrow(/Q command/);
    expect(() => pathPoints('M0 0 c1 1 2 2 3 3')).toThrow(/c command/);
    expect(() => pathPoints('M0 0 A1 1 0 0 1 2 2')).toThrow(/A command/);
    expect(() => pathPoints('M0')).toThrow(/number is missing/);
    expect(() => pathPoints('M0 0 C1 1 2 2')).toThrow(/number is missing/);
  });
});

describe('renameIds (#608)', () => {
  const tree: readonly SvgNode[] = [
    {
      tag: 'defs',
      attrs: {},
      children: [
        { tag: 'linearGradient', attrs: { id: 'hero-trav-q0' } },
        { tag: 'filter', attrs: { id: 'hero-trav-grain' } },
        { tag: 'clipPath', attrs: { id: 'other' } },
      ],
    },
    { tag: 'path', attrs: { d: 'M0 0 L1 1 Z', fill: 'url(#hero-trav-q0)', filter: 'url(#hero-trav-grain)' } },
    { tag: 'g', attrs: { 'clip-path': 'url(#other)' }, children: [{ tag: 'path', attrs: { fill: '#hero-trav-q0' } }] },
  ];

  it('renames the ids that start with the prefix, and every reference to them, by url(#…) or #…', () => {
    const renamed = renameIds(tree, 'hero-', 'painting-');

    expect(svgIds(renamed)).toEqual(['painting-trav-q0', 'painting-trav-grain', 'other']);
    expect(svgReferences(renamed)).toEqual(['painting-trav-q0', 'painting-trav-grain', 'other']);
    expect(svgNodes(renamed).at(-1)?.attrs.fill).toBe('#painting-trav-q0');
  });

  it('keeps everything else as it is, and leaves the tree it was given unchanged', () => {
    const before = JSON.stringify(tree);
    const renamed = renameIds(tree, 'hero-', 'painting-');

    expect(JSON.stringify(tree)).toBe(before);
    expect(svgNodes(renamed).map((node) => node.tag)).toEqual(svgNodes(tree).map((node) => node.tag));
    expect(svgNodes(renamed).find((node) => node.attrs.d !== undefined)?.attrs).toEqual({
      d: 'M0 0 L1 1 Z',
      fill: 'url(#painting-trav-q0)',
      filter: 'url(#painting-trav-grain)',
    });
    expect(svgNodes(renamed).find((node) => node.tag === 'g')?.attrs).toEqual({ 'clip-path': 'url(#other)' });
  });
});

describe('the journey map’s additions (#736)', () => {
  it('lets a tree hold words, circles and rectangles, and one hook for motion, but still no link, style or handler', () => {
    for (const tag of ['text', 'tspan', 'circle', 'rect', 'feDisplacementMap']) expect(isSvgTag(tag), tag).toBe(true);
    for (const tag of ['use', 'image', 'foreignObject', 'script', 'a', 'animate', 'set'])
      expect(isSvgTag(tag), tag).toBe(false);
    for (const name of ['r', 'font-family', 'text-anchor', 'stroke-dasharray', 'paint-order', 'data-part'])
      expect(isSvgAttribute(name), name).toBe(true);
    for (const name of ['href', 'xlink:href', 'style', 'onclick', 'data-other', 'class'])
      expect(isSvgAttribute(name), name).toBe(false);
  });

  it('keeps a node’s words when its ids are renamed', () => {
    const [node] = renameIds([{ tag: 'text', attrs: { id: 'a-1' }, text: 'Values' }], 'a-', 'b-');
    expect(node).toEqual({ tag: 'text', attrs: { id: 'b-1' }, text: 'Values' });
  });
});
