// @vitest-environment happy-dom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { JourneyMap } from '../domain/journey-map';
import { JourneyChart, type JourneyChartArt } from './journey-chart';
import { CHART_ID_PREFIX, WithJourneyChartArt, journeyChartLayers } from './journey-chart-layers';

/** Every layer of `art` drawn in one SVG, as the chart stacks them. */
function Layers({ art }: { readonly art: JourneyChartArt }) {
  return (
    <svg viewBox="0 0 1200 730">
      {art.under}
      {art.washes.map((wash, k) => (
        <g key={k}>{wash}</g>
      ))}
      {art.over}
      {art.fog}
      {art.labels}
      {art.paper}
      {art.hull}
      {art.figure}
    </svg>
  );
}

const ids = (root: ParentNode) => [...root.querySelectorAll('[id]')].map((node) => node.id);
const references = (root: Element) =>
  [...root.querySelectorAll('*')].flatMap((el) =>
    [...el.attributes].flatMap((attr) => [...attr.value.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]!)),
  );

describe('the chart’s still layers, drawn on the server (#736)', () => {
  it('draws every layer, ten washes, with each url(#…) finding its id', () => {
    const art = journeyChartLayers();
    expect(art.idPrefix).toBe(CHART_ID_PREFIX);
    expect(art.washes).toHaveLength(10);
    const { container } = render(<Layers art={art} />);
    const svg = container.querySelector('svg')!;
    expect(svg.querySelectorAll('path').length).toBeGreaterThan(100);
    const own = new Set(ids(svg));
    const used = references(svg);
    expect(used.length).toBeGreaterThan(5);
    for (const id of used) expect(own.has(id), id).toBe(true);
  });

  it('makes the layers once per prefix', () => {
    expect(journeyChartLayers()).toBe(journeyChartLayers(CHART_ID_PREFIX));
    expect(journeyChartLayers('second-')).toBe(journeyChartLayers('second-'));
    expect(journeyChartLayers('second-')).not.toBe(journeyChartLayers());
  });

  it('gives a second chart on the page ids of its own, and its references follow them', () => {
    const { container } = render(
      <>
        <Layers art={journeyChartLayers()} />
        <Layers art={journeyChartLayers('jc2-')} />
      </>,
    );
    const all = ids(container);
    expect(new Set(all).size).toBe(all.length);
    const [first, second] = [...container.querySelectorAll(':scope > svg')];
    expect(ids(second!).every((id) => id.startsWith('jc2-'))).toBe(true);
    expect(references(second!).every((id) => id.startsWith('jc2-'))).toBe(true);
    expect(ids(first!).every((id) => id.startsWith('jc-'))).toBe(true);
    const own = new Set(ids(second!));
    for (const id of references(second!)) expect(own.has(id)).toBe(true);
  });

  it('hands the layers to every chart under it, with the prefix asked for', () => {
    const map: JourneyMap = {
      stops: Array.from({ length: 11 }, (_, index) => ({
        index,
        label: index === 0 ? 'Start' : `Stop ${String(index)}`,
        title: `Stop ${String(index)}`,
        short: `Stop ${String(index)}`,
        detail: null,
        status: index === 0 ? 'here' : index === 10 ? 'closed' : 'ahead',
        href: null,
      })),
      position: { at: 0, done: [], progress: null },
      note: { eyebrow: 'The start', title: 'Your goal and consent', text: '', action: null, soon: 'Soon.' },
      behind: 0,
      complete: false,
    };
    const { container } = render(
      <WithJourneyChartArt idPrefix="here-">
        <JourneyChart map={map} from={null} direction={null} />
      </WithJourneyChartArt>,
    );
    const base = container.querySelector('svg[role="img"]')!;
    expect(base.querySelectorAll('path').length).toBeGreaterThan(100);
    expect(ids(container).every((id) => id.startsWith('here-'))).toBe(true);
  });

  it.each(['', 'jc', '2-', '-a-', 'a b-', 'a"-', 'a)-', 'a#-'])('refuses %j as a prefix', (prefix) => {
    expect(() => journeyChartLayers(prefix)).toThrow(/isn't one/);
  });
});
