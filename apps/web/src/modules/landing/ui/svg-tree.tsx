// Static SVG from data (#595): renders a `domain/svg-tree.ts` tree as React SVG elements, so a painting made outside
// React (the hero's traveller) reaches the page without raw HTML, which the site never renders (ADR-0014). Only the
// whitelisted tags and attributes pass: the types allow nothing else, and anything else that reaches it at run time
// throws, so a bad tree fails the build's prerender and the tests instead of reaching a visitor.
import { type ReactElement, createElement } from 'react';
import { SVG_ATTRIBUTES, SVG_TEXT_TAGS, type SvgNode, isSvgAttribute, isSvgTag } from '../domain/svg-tree';

/** A static SVG tree's node, for a drawing other modules pass to `SvgTree` (the journey map, #736). */
export type { SvgNode } from '../domain/svg-tree';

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

/**
 * A node's words: plain text, which React escapes. Throws for words on an element that can't hold them, or words that
 * aren't a string.
 */
export function svgText(node: SvgNode): string | null {
  const text: unknown = node.text;
  if (text === undefined) return null;
  if (!SVG_TEXT_TAGS.includes(node.tag)) throw new Error(`An SVG tree's <${node.tag}> may not hold words.`);
  if (typeof text !== 'string') throw new Error(`An SVG tree's words on <${node.tag}> must be a string.`);
  return text;
}

/** One node and its children as React elements, keyed by their place in the tree; its words come first. */
function element(node: SvgNode, key: string): ReactElement {
  const text = svgText(node);
  const children = node.children?.map((child, index) => element(child, `${key}.${index}`)) ?? [];
  return createElement(node.tag, { key, ...svgProps(node) }, ...(text === null ? [] : [text]), ...children);
}

/** A tree's nodes as React SVG elements, in order, to place inside an `<svg>` or a `<g>`. */
export function SvgTree({ nodes }: { readonly nodes: readonly SvgNode[] }) {
  return <>{nodes.map((node, index) => element(node, String(index)))}</>;
}
