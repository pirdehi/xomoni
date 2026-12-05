// Static SVG from data (#595): renders a `domain/svg-tree.ts` tree as React SVG elements, so a painting made outside
// React (the hero's traveller) reaches the page without raw HTML, which the site never renders (ADR-0014). Only the
// whitelisted tags and attributes pass: the types allow nothing else, and anything else that reaches it at run time
// throws, so a bad tree fails the build's prerender and the tests instead of reaching a visitor.
import { type ReactElement, createElement } from 'react';
import { SVG_ATTRIBUTES, type SvgNode, isSvgAttribute, isSvgTag } from '../domain/svg-tree';

/**
 * A node's React props: each attribute under its React name (`clip-path` as `clipPath`, `stop-color` as `stopColor`).
 * Throws for an element or attribute that isn't on the whitelist.
 */
export function svgProps(node: SvgNode): Record<string, string> {
  // Read as a plain string: data from elsewhere may hold any tag, whatever the types say.
  const tag: string = node.tag;
  if (!isSvgTag(tag)) throw new Error(`An SVG tree may not hold <${tag}>.`);
  const props: Record<string, string> = {};
  for (const [name, value] of Object.entries(node.attrs)) {
    if (!isSvgAttribute(name)) throw new Error(`An SVG tree may not set ${name} on <${node.tag}>.`);
    if (typeof value !== 'string') throw new Error(`An SVG tree's ${name} on <${node.tag}> must be a string.`);
    props[SVG_ATTRIBUTES[name]] = value;
  }
  return props;
}

/** One node and its children as React elements, keyed by their place in the tree. */
function element(node: SvgNode, key: string): ReactElement {
  return createElement(
    node.tag,
    { key, ...svgProps(node) },
    node.children?.map((child, index) => element(child, `${key}.${index}`)),
  );
}

/** A tree's nodes as React SVG elements, in order, to place inside an `<svg>` or a `<g>`. */
export function SvgTree({ nodes }: { readonly nodes: readonly SvgNode[] }) {
  return <>{nodes.map((node, index) => element(node, String(index)))}</>;
}
