// Static SVG as data (#595): a tree of `{ tag, attrs, children? }` that `ui/svg-tree.tsx` turns into React elements.
// The site never renders raw HTML (its CSP allows inline scripts, ADR-0014, and it enforces Trusted Types), so a
// painting made outside React, such as the hero's traveller, arrives as this tree instead. Only the tags and attributes
// listed here exist: an element or attribute that could run code, load something from elsewhere or style the page
// (`script`, `foreignObject`, `image`, `use`, `href`, `style`, `on…`) can't be written, by type and at run time. Since
// #736 a tree also holds the journey map's words (`text` and `tspan`, their words as plain text that React escapes),
// circles and rectangles, and one hook for the map's motion, `data-part`.

/** The SVG elements a tree may hold: shapes, words, groups, gradients, clip paths and the filter primitives of paint. */
export const SVG_TAGS = [
  'g',
  'defs',
  'path',
  'ellipse',
  'circle',
  'rect',
  'text',
  'tspan',
  'linearGradient',
  'radialGradient', // The journey map's paper vignette (#736).
  'stop',
  'clipPath',
  'filter',
  'feTurbulence',
  'feColorMatrix',
  'feComposite',
  'feGaussianBlur',
  'feMerge',
  'feMergeNode',
  'feDisplacementMap',
] as const;

/** An SVG element a tree may hold. */
export type SvgTag = (typeof SVG_TAGS)[number];

/**
 * The attributes a tree may set, in their SVG spelling (`clip-path`, `stop-color`), each with its React prop. A
 * reference to another element is only ever `url(#id)` in a paint or filter attribute: there is no `href`.
 */
export const SVG_ATTRIBUTES = {
  id: 'id',
  d: 'd',
  transform: 'transform',
  opacity: 'opacity',
  fill: 'fill',
  stroke: 'stroke',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'clip-path': 'clipPath',
  filter: 'filter',
  cx: 'cx',
  cy: 'cy',
  rx: 'rx',
  ry: 'ry',
  x: 'x',
  y: 'y',
  width: 'width',
  height: 'height',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  offset: 'offset',
  'stop-color': 'stopColor',
  'stop-opacity': 'stopOpacity',
  'color-interpolation-filters': 'colorInterpolationFilters',
  type: 'type',
  baseFrequency: 'baseFrequency',
  numOctaves: 'numOctaves',
  seed: 'seed',
  result: 'result',
  in: 'in',
  in2: 'in2',
  values: 'values',
  operator: 'operator',
  stdDeviation: 'stdDeviation',
  // The journey map (#736): circles, words, dashes and the paint order of a label's halo.
  r: 'r',
  'fill-rule': 'fillRule',
  'clip-rule': 'clipRule',
  'fill-opacity': 'fillOpacity',
  'stroke-opacity': 'strokeOpacity',
  'stroke-dasharray': 'strokeDasharray',
  'stroke-dashoffset': 'strokeDashoffset',
  pathLength: 'pathLength',
  'paint-order': 'paintOrder',
  'font-family': 'fontFamily',
  'font-size': 'fontSize',
  'font-style': 'fontStyle',
  'font-weight': 'fontWeight',
  'text-anchor': 'textAnchor',
  'letter-spacing': 'letterSpacing',
  dx: 'dx',
  dy: 'dy',
  gradientUnits: 'gradientUnits',
  scale: 'scale',
  xChannelSelector: 'xChannelSelector',
  yChannelSelector: 'yChannelSelector',
  // The one hook the map's motion finds a part of a drawing by; a name, never code.
  'data-part': 'data-part',
} as const;

/** An attribute a tree may set, in its SVG spelling. */
export type SvgAttribute = keyof typeof SVG_ATTRIBUTES;

/**
 * One SVG element: its tag, its attributes as strings, its children in painting order, and, on `text` and `tspan`, its
 * words (plain text, before any children).
 */
export interface SvgNode {
  readonly tag: SvgTag;
  readonly attrs: Readonly<Partial<Record<SvgAttribute, string>>>;
  readonly children?: readonly SvgNode[];
  readonly text?: string;
}

/** The elements that may hold words. */
export const SVG_TEXT_TAGS: readonly SvgTag[] = ['text', 'tspan'];

/** Whether `tag` is an element a tree may hold. */
export function isSvgTag(tag: string): tag is SvgTag {
  return (SVG_TAGS as readonly string[]).includes(tag);
}

/** Whether `name` is an attribute a tree may set (an own key of `SVG_ATTRIBUTES`, never one from its prototype). */
export function isSvgAttribute(name: string): name is SvgAttribute {
  return Object.hasOwn(SVG_ATTRIBUTES, name);
}

/** Every node of a tree, parents before their children, in document order. */
export function svgNodes(tree: readonly SvgNode[]): SvgNode[] {
  return tree.flatMap((node) => [node, ...svgNodes(node.children ?? [])]);
}

/** Every id a tree defines, in document order, repeats included. */
export function svgIds(tree: readonly SvgNode[]): string[] {
  return svgNodes(tree).flatMap((node) => (node.attrs.id === undefined ? [] : [node.attrs.id]));
}

/** Every id a tree refers to with `url(#id)`, in document order, repeats included. */
export function svgReferences(tree: readonly SvgNode[]): string[] {
  return svgNodes(tree).flatMap((node) =>
    Object.values(node.attrs).flatMap((value) => [...value.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1] ?? '')),
  );
}

/**
 * The tree with every id that starts with `from` starting with `to` instead, and every reference to one of them, by
 * `url(#…)` or `#…`, renamed with it: the same drawing, for a second copy in a document that may hold the first
 * (#608). Ids and references that don't start with `from` are kept. The tree given is not changed.
 */
export function renameIds(tree: readonly SvgNode[], from: string, to: string): SvgNode[] {
  const rename = (name: string, value: string): string => {
    if (name === 'id') return value.startsWith(from) ? `${to}${value.slice(from.length)}` : value;
    if (value.startsWith(`#${from}`)) return `#${to}${value.slice(from.length + 1)}`;
    return value.replaceAll(`url(#${from}`, `url(#${to}`);
  };
  return tree.map((node) => ({
    tag: node.tag,
    attrs: Object.fromEntries(
      Object.entries(node.attrs).map(([name, value]) => [
        name,
        typeof value === 'string' ? rename(name, value) : value,
      ]),
    ),
    ...(node.children ? { children: renameIds(node.children, from, to) } : {}),
    ...(node.text === undefined ? {} : { text: node.text }),
  }));
}

/**
 * Points along a path drawn with `M`, `L`, `C` and `Z` in absolute coordinates (what the traveller's generator writes),
 * each cubic sampled at `per` steps. Throws for any other command, so a path it can't follow isn't misread.
 */
export function pathPoints(d: string, per = 24): { x: number; y: number }[] {
  const tokens = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const points: { x: number; y: number }[] = [];
  let at = { x: 0, y: 0 };
  let i = 0;
  const num = () => {
    const token = tokens[i++];
    const value = Number(token);
    if (token === undefined || Number.isNaN(value)) throw new Error(`A path's number is missing in "${d}".`);
    return value;
  };
  const isNumber = () => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i] ?? '');
  while (i < tokens.length) {
    const command = tokens[i++];
    if (command === 'M' || command === 'L') {
      do {
        at = { x: num(), y: num() };
        points.push(at);
      } while (isNumber());
    } else if (command === 'C') {
      do {
        const [c1, c2, end] = [
          { x: num(), y: num() },
          { x: num(), y: num() },
          { x: num(), y: num() },
        ];
        for (let k = 1; k <= per; k++) {
          const t = k / per;
          const u = 1 - t;
          const along = (p0: number, p1: number, p2: number, p3: number) =>
            u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
          points.push({ x: along(at.x, c1.x, c2.x, end.x), y: along(at.y, c1.y, c2.y, end.y) });
        }
        at = end;
      } while (isNumber());
    } else if (command !== 'Z') {
      throw new Error(`A path's ${String(command)} command is not followed: only M, L, C and Z are.`);
    }
  }
  return points;
}
