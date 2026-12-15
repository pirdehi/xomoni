// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TRAVELLER_ART } from '../domain/hero-traveller-art';
import { type SvgNode, svgNodes } from '../domain/svg-tree';
import { SvgTree, svgProps } from './svg-tree';

/** A tree as the server sends it, inside an <svg>, parsed back into a document. */
function rendered(nodes: readonly SvgNode[]): { svg: Element; html: string } {
  const html = renderToStaticMarkup(
    <svg>
      <SvgTree nodes={nodes} />
    </svg>,
  );
  const svg = new DOMParser().parseFromString(html, 'text/html').querySelector('svg')!;
  return { svg, html };
}

/** A node whose tag or attributes are outside the whitelist, as data from elsewhere could be at run time. */
const forged = (node: { tag: string; attrs: Record<string, unknown> }) => node as unknown as SvgNode;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SvgTree (#595)', () => {
  it('renders each node with its attributes in their SVG spelling', () => {
    const { svg } = rendered([
      {
        tag: 'defs',
        attrs: {},
        children: [
          {
            tag: 'filter',
            attrs: { id: 'f', 'color-interpolation-filters': 'sRGB' },
            children: [
              { tag: 'feTurbulence', attrs: { baseFrequency: '1', numOctaves: '2', result: 'n' } },
              { tag: 'feComposite', attrs: { in: 'n', in2: 'SourceAlpha', operator: 'in' } },
              { tag: 'feGaussianBlur', attrs: { stdDeviation: '.35' } },
            ],
          },
          {
            tag: 'linearGradient',
            attrs: { id: 'g' },
            children: [{ tag: 'stop', attrs: { offset: '0', 'stop-color': '#4a2a10', 'stop-opacity': '.5' } }],
          },
        ],
      },
      {
        tag: 'g',
        attrs: { 'clip-path': 'url(#c)', filter: 'url(#f)' },
        children: [
          {
            tag: 'path',
            attrs: {
              d: 'M0 0 L1 1',
              stroke: '#000',
              'stroke-width': '1.2',
              'stroke-linecap': 'round',
              'stroke-linejoin': 'round',
            },
          },
        ],
      },
    ]);
    expect(svg.querySelector('filter')).toHaveAttribute('color-interpolation-filters', 'sRGB');
    const turbulence = svg.querySelector('feturbulence, feTurbulence')!;
    expect(turbulence).toHaveAttribute('baseFrequency', '1');
    expect(turbulence).toHaveAttribute('numOctaves', '2');
    expect(svg.querySelector('fecomposite, feComposite')).toHaveAttribute('in2', 'SourceAlpha');
    expect(svg.querySelector('fecomposite, feComposite')).toHaveAttribute('in', 'n');
    expect(svg.querySelector('fegaussianblur, feGaussianBlur')).toHaveAttribute('stdDeviation', '.35');
    expect(svg.querySelector('stop')).toHaveAttribute('stop-color', '#4a2a10');
    expect(svg.querySelector('stop')).toHaveAttribute('stop-opacity', '.5');
    expect(svg.querySelector('g')).toHaveAttribute('clip-path', 'url(#c)');
    const path = svg.querySelector('path')!;
    expect(path).toHaveAttribute('stroke-width', '1.2');
    expect(path).toHaveAttribute('stroke-linecap', 'round');
    expect(path).toHaveAttribute('stroke-linejoin', 'round');
  });

  it('renders the traveller node for node and attribute for attribute, with no warning from React', () => {
    const error = vi.spyOn(console, 'error');
    const { svg, html } = rendered(TRAVELLER_ART);
    expect(error).not.toHaveBeenCalled();
    // The same elements in the same order, each with exactly its attributes.
    const elements = [...svg.querySelectorAll('*')];
    const nodes = svgNodes(TRAVELLER_ART);
    expect(elements).toHaveLength(nodes.length);
    nodes.forEach((node, index) => {
      const element = elements[index]!;
      expect(element.tagName.toLowerCase()).toBe(node.tag.toLowerCase());
      expect(element.getAttributeNames().sort()).toEqual(Object.keys(node.attrs).sort());
      for (const [name, value] of Object.entries(node.attrs)) expect(element.getAttribute(name)).toBe(value);
    });
    // Static markup only: no script, no handler, no raw HTML.
    expect(html).not.toMatch(/<script|\son[a-z]+=|javascript:|style=/i);
  });

  it('renders nothing for an empty tree', () => {
    expect(renderToStaticMarkup(<SvgTree nodes={[]} />)).toBe('');
  });
});

describe('svgProps', () => {
  it('maps each attribute to its React prop', () => {
    expect(svgProps({ tag: 'stop', attrs: { offset: '1', 'stop-color': '#fff', 'stop-opacity': '0' } })).toEqual({
      offset: '1',
      stopColor: '#fff',
      stopOpacity: '0',
    });
  });

  it('refuses an element outside the whitelist, even where the types are bypassed', () => {
    for (const tag of ['script', 'foreignObject', 'image', 'use', 'a', 'iframe', 'style', 'animate'])
      expect(() => svgProps(forged({ tag, attrs: {} })), tag).toThrow(`may not hold <${tag}>`);
    // Deep in a tree, too: rendering it fails rather than drawing the rest.
    expect(() =>
      renderToStaticMarkup(
        <svg>
          <SvgTree nodes={[{ tag: 'g', attrs: {}, children: [forged({ tag: 'script', attrs: {} })] }]} />
        </svg>,
      ),
    ).toThrow('may not hold <script>');
  });

  it('refuses an attribute outside the whitelist: links, styles, handlers, raw HTML and prototype keys', () => {
    for (const name of [
      'href',
      'xlink:href',
      'style',
      'class',
      'onload',
      'onClick',
      'dangerouslySetInnerHTML',
      'clipPath',
      'constructor',
      '__proto__',
    ])
      expect(
        () => svgProps(forged({ tag: 'path', attrs: JSON.parse(`{"${name}": "x"}`) as Record<string, unknown> })),
        name,
      ).toThrow(`may not set ${name} on <path>`);
  });

  it('refuses an attribute whose value isn’t a string', () => {
    expect(() => svgProps(forged({ tag: 'path', attrs: { d: { toString: () => 'M0 0' } } }))).toThrow(
      'must be a string',
    );
    expect(() => svgProps(forged({ tag: 'path', attrs: { opacity: 1 } }))).toThrow('must be a string');
  });
});

describe('words, circles and the motion hook (#736)', () => {
  it('renders the journey map’s words as escaped text, and circles, rectangles and data-part as attributes', () => {
    const { svg, html } = rendered([
      {
        tag: 'text',
        attrs: {
          x: '10',
          y: '20',
          'font-size': '14',
          'text-anchor': 'middle',
          'letter-spacing': '1',
          'data-part': 'name-3',
        },
        text: 'The Isle of <Values> & you',
        children: [{ tag: 'tspan', attrs: { dx: '2', 'font-style': 'italic' }, text: ' 3' }],
      },
      { tag: 'circle', attrs: { cx: '1', cy: '2', r: '3', 'stroke-dasharray': '2 3', pathLength: '1' } },
      { tag: 'rect', attrs: { width: '4', height: '5', 'fill-opacity': '.5', 'paint-order': 'stroke' } },
    ]);
    const text = svg.querySelector('text')!;
    expect(text.textContent).toBe('The Isle of <Values> & you 3');
    expect(html).toContain('The Isle of &lt;Values&gt; &amp; you');
    expect(text).toHaveAttribute('text-anchor', 'middle');
    expect(text).toHaveAttribute('data-part', 'name-3');
    expect(svg.querySelector('tspan')).toHaveAttribute('font-style', 'italic');
    expect(svg.querySelector('circle')).toHaveAttribute('stroke-dasharray', '2 3');
    expect(svg.querySelector('rect')).toHaveAttribute('paint-order', 'stroke');
  });

  it('refuses words on an element that can’t hold them, and words that aren’t a string', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => rendered([{ tag: 'path', attrs: {}, text: 'no' }])).toThrow('may not hold words');
    expect(() => rendered([forged({ tag: 'text', attrs: {}, text: 1 } as never)])).toThrow('must be a string');
    error.mockRestore();
  });
});
