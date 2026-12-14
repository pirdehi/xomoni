// The still layers of Your journey's chart (#736), drawn on the server: the generated art (`journey-chart-art.ts`, about
// 230 kB of trees) becomes React elements here, in a server component's render, and reaches `JourneyChart` (a client
// component) through `WithJourneyChartArt`, the props of a client provider, so the art travels once as HTML and in the
// page's RSC payload and never in a JavaScript chunk.
// `server-only` makes an import from a client module fail the build instead of shipping the art.
import 'server-only';
import { type ReactNode, createElement } from 'react';
import { type SvgNode, SvgTree } from '@/modules/landing/ui/svg-tree';
import { type JourneyChartArt, JourneyChartArtProvider } from './journey-chart';
import { CHART_ART } from './journey-chart-art';

/** The prefix of every id the generated art defines. */
export const CHART_ID_PREFIX = 'jc-';

/** The tree with each id that starts with `jc-` starting with `prefix` instead, and each `url(#jc-…)` with it. */
function renamed(nodes: readonly SvgNode[], prefix: string): readonly SvgNode[] {
  if (prefix === CHART_ID_PREFIX) return nodes;
  const rename = (node: SvgNode): SvgNode => ({
    tag: node.tag,
    attrs: Object.fromEntries(
      Object.entries(node.attrs).map(([name, value]) => [
        name,
        name === 'id' && value.startsWith(CHART_ID_PREFIX)
          ? `${prefix}${value.slice(CHART_ID_PREFIX.length)}`
          : value.replaceAll(`url(#${CHART_ID_PREFIX}`, `url(#${prefix}`),
      ]),
    ),
    ...(node.children ? { children: node.children.map(rename) } : {}),
    ...(node.text === undefined ? {} : { text: node.text }),
  });
  return nodes.map(rename);
}

const made = new Map<string, JourneyChartArt>();

/**
 * The chart's still layers, made once per prefix and kept (they never change). Call it in a server component and hand
 * the result down to `JourneyChart`'s `art` prop; a page that shows the chart twice gives the second its own
 * `idPrefix` (letters, digits and hyphens, ending in a hyphen), as ids are the document's.
 */
export function journeyChartLayers(idPrefix: string = CHART_ID_PREFIX): JourneyChartArt {
  if (!/^[A-Za-z][\w-]*-$/.test(idPrefix)) throw new Error(`The chart's id prefix "${idPrefix}" isn't one.`);
  const kept = made.get(idPrefix);
  if (kept) return kept;
  const tree = (nodes: readonly SvgNode[], key?: number) =>
    createElement(SvgTree, { nodes: renamed(nodes, idPrefix), ...(key === undefined ? {} : { key: String(key) }) });
  const art: JourneyChartArt = {
    idPrefix,
    under: tree(CHART_ART.under),
    // A list handed to a client component: each keyed, as React's payload checks.
    washes: CHART_ART.washes.map((nodes, k) => tree(nodes, k)),
    over: tree(CHART_ART.over),
    fog: tree(CHART_ART.fog),
    labels: tree(CHART_ART.labels),
    paper: tree(CHART_ART.paper),
    figure: tree(CHART_ART.figure),
    hull: tree(CHART_ART.hull),
  };
  made.set(idPrefix, art);
  return art;
}

/**
 * Gives every `JourneyChart` under it the chart's still layers. A server component: wrap the client layout that mounts
 * the chart with it (in `journey.tsx`, around `<JourneyLayouts …/>`). A page that shows the chart twice gives the
 * second wrapper its own `idPrefix`.
 */
export function WithJourneyChartArt({
  idPrefix,
  children,
}: {
  readonly idPrefix?: string;
  readonly children: ReactNode;
}): ReactNode {
  return createElement(JourneyChartArtProvider, { art: journeyChartLayers(idPrefix), children });
}
