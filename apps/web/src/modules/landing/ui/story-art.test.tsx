// @vitest-environment happy-dom
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  BookArt,
  Constellation,
  DoorArt,
  EXAMPLE_PILLARS,
  EXAMPLE_VALUES,
  FootprintsArt,
  IslandsArt,
  StoryDefinitions,
  SunArc,
  WEEK,
} from './story-art';

/** Markup as the server sends it, parsed back into a document. */
const parse = (element: ReactElement) => new DOMParser().parseFromString(renderToStaticMarkup(element), 'text/html');

const PICTURES: ReadonlyArray<[string, () => ReactElement]> = [
  ['BookArt', () => <BookArt />],
  ['IslandsArt', () => <IslandsArt />],
  ['SunArc', () => <SunArc />],
  ['FootprintsArt', () => <FootprintsArt />],
  ['Constellation', () => <Constellation />],
  ['DoorArt', () => <DoorArt />],
];

/** Every picture and the shared definitions, as the page puts them together. */
const all = () =>
  parse(
    <div>
      <StoryDefinitions />
      {PICTURES.map(([name, picture]) => (
        <div key={name}>{picture()}</div>
      ))}
    </div>,
  );

describe('the story’s pictures (the redesign of 2026-12-05)', () => {
  it.each(PICTURES)('%s is decoration: one svg, hidden from screen readers and the keyboard', (_name, picture) => {
    const doc = parse(picture());
    const svgs = doc.querySelectorAll('svg');
    expect(svgs).toHaveLength(1);
    expect(svgs[0]).toHaveAttribute('aria-hidden', 'true');
    expect(svgs[0]).toHaveAttribute('focusable', 'false');
    expect(svgs[0]).toHaveAttribute('viewBox');
    expect(doc.querySelectorAll('a, button, [tabindex]')).toHaveLength(0);
  });

  it.each(PICTURES)(
    '%s is static: the same every time, with no script, no motion and nothing from another host',
    (_n, picture) => {
      const html = renderToStaticMarkup(picture());
      expect(renderToStaticMarkup(picture())).toBe(html);
      expect(html).not.toMatch(/<script|on[a-z]+=|javascript:|<animate|<set\b/i);
      // Every absolute address is an SVG or XHTML namespace, read by its exact host.
      const hosts = (html.match(/https?:\/\/[^\s"'<>)]+/g) ?? []).map((address) => new URL(address).hostname);
      expect(hosts.filter((host) => host !== 'www.w3.org')).toEqual([]);
    },
  );

  it('defines the shared paint once, hidden and taking no space: the hero’s filters under story-, and finer ones', () => {
    const doc = parse(<StoryDefinitions />);
    const svg = doc.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('width', '0');
    expect(svg).toHaveAttribute('height', '0');
    const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
    for (const id of ['story-paint', 'story-paint-soft', 'story-grain', 'story-fine-paint', 'story-fine-paint-soft'])
      expect(ids).toContain(id);
    for (const id of ids) expect(id.startsWith('story-')).toBe(true);
  });

  it('gives every id once across the pictures and their definitions, and defines every paint a picture uses', () => {
    const doc = all();
    const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^story-/);
    const used = [...new Set([...doc.body.innerHTML.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]))];
    expect(used.length).toBeGreaterThan(8);
    for (const id of used) expect(ids, `url(#${id!})`).toContain(id);
  });

  it('paints each picture’s cloud in its own time of day', () => {
    // The light is the cloud gradient's first stop: noon's white for the book, dawn's peach for the door.
    const top = (picture: ReactElement, id: string) =>
      parse(picture).querySelector(`#${id} stop`)?.getAttribute('stop-color');
    expect(top(<BookArt />, 'story-book-cloud')).toBe('#ffffff');
    expect(top(<FootprintsArt />, 'story-trail-cloud')).toBe('#ffd9c7');
    expect(top(<DoorArt />, 'story-door-cloud')).toBe('#ffe2c4');
    expect(top(<IslandsArt />, 'story-island-0')).toBe('#fffaf0');
  });

  it('names the example pillars on the islands, their shares adding up to the whole', () => {
    expect(EXAMPLE_PILLARS.map((p) => p.name)).toEqual(['Craft', 'Lessons learned', 'Behind the work']);
    expect(EXAMPLE_PILLARS.reduce((sum, p) => sum + p.share, 0)).toBe(100);
    const labels = [...parse(<IslandsArt />).querySelectorAll('text')].map((text) => text.textContent);
    expect(labels).toEqual(EXAMPLE_PILLARS.map((p) => p.name));
  });

  it('draws the week as the sun’s arc: seven days, the sun at midweek and a lantern on each day with a post', () => {
    expect(WEEK.map((d) => d.day)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(WEEK.filter((d) => d.post).map((d) => d.day)).toEqual(['Tue', 'Thu', 'Fri']);
    expect(WEEK.filter((d) => 'sun' in d).map((d) => d.day)).toEqual(['Wed']);
    const doc = parse(<SunArc />);
    expect([...doc.querySelectorAll('text')].map((text) => text.textContent)).toEqual(
      WEEK.map((d) => d.day.toUpperCase()),
    );
    // One lantern (its body) per day with a post.
    expect(doc.querySelectorAll('path[fill="#fff3d0"]')).toHaveLength(3);
  });

  it('draws the values as Xomoni’s figure: four named stars in the logo’s colours, and YOU at its head', () => {
    expect(EXAMPLE_VALUES.map((v) => v.name)).toEqual(['Curiosity', 'Craft', 'Generosity', 'Courage']);
    expect(EXAMPLE_VALUES.map((v) => v.colour)).toEqual(['#f04438', '#fdb022', '#12b76a', '#2e90fa']);
    const doc = parse(<Constellation />);
    const labels = [...doc.querySelectorAll('text')].map((text) => text.textContent);
    expect(labels).toEqual([...EXAMPLE_VALUES.map((v) => v.name), 'YOU']);
    // An arm from the centre to each value.
    expect(doc.querySelectorAll('g[stroke] > path')).toHaveLength(EXAMPLE_VALUES.length);
  });

  it('lays a trail of eleven footprints, some kept and glowing, the rest fading into light', () => {
    const doc = parse(<FootprintsArt />);
    const steps = [...doc.querySelectorAll('svg > g[transform]')];
    expect(steps).toHaveLength(11);
    const kept = steps.filter((step) => step.querySelector('ellipse[fill="#ffd9a0"]'));
    expect(kept).toHaveLength(4);
    for (const step of kept) {
      expect(step).toHaveAttribute('opacity', '1');
      expect(step.querySelectorAll('circle')).toHaveLength(0);
    }
    for (const step of steps.filter((s) => !kept.includes(s))) {
      expect(Number(step.getAttribute('opacity'))).toBeLessThan(1);
      expect(step.querySelectorAll('circle')).toHaveLength(6);
    }
  });

  it('draws the book with its light, pages and red ribbon, and the door with its light inside', () => {
    const book = parse(<BookArt />);
    expect(book.querySelector('[fill="url(#story-page-left)"]')).not.toBeNull();
    expect(book.querySelector('[fill="url(#story-page-right)"]')).not.toBeNull();
    expect(book.querySelector('path[fill="#c24a1c"]')).not.toBeNull();
    expect(book.querySelectorAll('[fill="url(#story-beam)"]')).toHaveLength(4);
    const door = parse(<DoorArt />);
    expect(door.querySelector('[fill="url(#story-door-frame)"]')).not.toBeNull();
    expect(door.querySelector('[fill="url(#story-door-in)"]')).not.toBeNull();
  });
});
