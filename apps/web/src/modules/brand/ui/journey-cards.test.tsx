// @vitest-environment happy-dom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { svgNodes } from '@/modules/landing/domain/svg-tree';
import { JOURNEY_STATUS_LABELS, type JourneyMap, type JourneyPosition, type JourneyStop } from '../domain/journey-map';
import { JourneyCards, JourneyCardsArtProvider, readyArt, stripScrollFor, stripStopPx } from './journey-cards';
import { JOURNEY_CARDS_ART } from './journey-cards-art';
import { CARDS_GEOMETRY as G, type JourneyCardsArt } from './journey-cards-geometry';
import { JOURNEY_WIDE_QUERY, REDUCED_MOTION_QUERY } from './journey-view';

// ---------------------------------------------------------------- the maps the cards are drawn for
const COPY: readonly (readonly [string, string, string])[] = [
  ['Your goal and consent', 'Start', 'About 2 minutes'],
  ['Archetypes test', 'Archetypes', '48 statements'],
  ['Personality test (Big Five)', 'Personality', '50 statements'],
  ['Values test', 'Values', '30 statements'],
  ['Professional profile', 'Professional', '18 questions'],
  ['Interview with the brand AI', 'Interview', 'Five to eight questions · about 10 min'],
  ['Your three analyses', 'Analyses', 'Up to a minute each to make'],
  ['Your 20-section brand book', 'Brand book', 'A few minutes to make'],
  ['Your visual identity', 'Visual identity', 'Colours and fonts, in your book'],
  ['Your goals and 90-day plan', '90-day plan', 'Step by step, in your book'],
  ['Content help on LinkedIn and X', 'Content help', 'Not open yet'],
];

/** A map at `position`, as the domain makes one: a page for every stop done and the one to do now. */
function mapAt(position: JourneyPosition, opts: { action?: boolean; complete?: boolean } = {}): JourneyMap {
  const done = new Set(position.done);
  const stops: JourneyStop[] = COPY.map(([title, short, detail], i) => ({
    index: i,
    label: i === 0 ? 'Start' : `Stop ${String(i)}`,
    title,
    short,
    detail: i === position.at && position.progress !== null ? '24 of 48 answered' : detail,
    status: i === 10 ? 'closed' : done.has(i) ? 'done' : i === position.at ? 'here' : 'ahead',
    href: i < 10 && (done.has(i) || i === position.at) ? `/brand/stop-${String(i)}` : null,
  }));
  const action = opts.action ?? true;
  return {
    stops,
    position,
    note: {
      eyebrow: `Stop ${String(position.at)} of 10`,
      title: COPY[position.at]?.[0] ?? '',
      text: 'Every answer is saved as you give it.',
      action: action ? { label: 'Continue your tests', href: '/brand/tests/next' } : null,
      soon: action ? null : 'Your brand book: opens soon.',
    },
    behind: [...done].filter((i) => i >= 1).length,
    complete: opts.complete ?? false,
  };
}

const NEW: JourneyPosition = { at: 0, done: [], progress: null };
const T1: JourneyPosition = { at: 2, done: [0, 1], progress: null };
const T2: JourneyPosition = { at: 3, done: [0, 1, 2], progress: null };
const SKIP: JourneyPosition = { at: 2, done: [0, 1, 3], progress: null };
const HALF: JourneyPosition = { at: 1, done: [0], progress: 0.5 };
const BOOK: JourneyPosition = { at: 9, done: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], progress: null };

/**
 * The art without the chart's line work: the marks, washes and roads the motion moves are all there. happy-dom takes
 * seconds over the whole chart, so only the test of ids and references draws it.
 */
const LIGHT: JourneyCardsArt = {
  ...JOURNEY_CARDS_ART,
  figure: [],
  cards: JOURNEY_CARDS_ART.cards.map((card) => ({ ...card, pre: [], a: [], b: [], c1: [], c2: [], d8: [] })),
};

// ---------------------------------------------------------------- what the browser gives the motion
interface FakeAnimation {
  readonly id: string;
  readonly options: KeyframeAnimationOptions;
  playState: AnimationPlayState;
  readonly cancel: ReturnType<typeof vi.fn>;
  readonly finish: () => void;
}

let animations: FakeAnimation[] = [];
let media: { wide: boolean; reduced: boolean } = { wide: false, reduced: false };

/** Web Animations as a browser has them, each finished by hand (`finishAll`). */
function withAnimations() {
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    writable: true,
    value(this: Element, _keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      let done: (a: unknown) => void = () => undefined;
      const finished = new Promise((resolve) => {
        done = resolve;
      });
      const a: FakeAnimation & { finished: Promise<unknown>; pause: () => void; play: () => void } = {
        id: options.id ?? '',
        options,
        playState: 'running',
        finished,
        cancel: vi.fn(() => {
          a.playState = 'idle';
        }),
        pause: () => {
          a.playState = 'paused';
        },
        play: () => {
          a.playState = 'running';
        },
        finish: () => {
          a.playState = 'finished';
          done(a);
        },
      };
      animations.push(a);
      return a;
    },
  });
}

async function finishAll() {
  await act(async () => {
    for (const a of animations) if (a.playState === 'running' && a.id !== 'idle') a.finish();
    await new Promise((r) => setTimeout(r, 0));
  });
}

const frames = () => act(() => new Promise((r) => setTimeout(r, 40)));

beforeEach(() => {
  animations = [];
  media = { wide: false, reduced: false };
  const list = (query: string): Partial<MediaQueryList> => ({
    matches: query === JOURNEY_WIDE_QUERY ? media.wide : query === REDUCED_MOTION_QUERY ? media.reduced : false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  window.matchMedia = (query: string) => list(query) as MediaQueryList;
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate');
});

function cards(map: JourneyMap, from: JourneyPosition | null = null, onSettled = vi.fn()) {
  const view = render(
    <JourneyCardsArtProvider art={LIGHT}>
      <JourneyCards map={map} from={from} direction={from ? 'forward' : null} onSettled={onSettled} />
    </JourneyCardsArtProvider>,
  );
  const root = view.container.querySelector('section')!;
  const scroller = root.querySelector<HTMLElement>('[data-scroller]')!;
  const card = (j: number) => root.querySelector<HTMLElement>(`[data-card="${String(j)}"]`)!;
  return { ...view, root, scroller, card, onSettled };
}

/** The chip a card says to a screen reader: the one of its looks not hidden. */
const chip = (card: HTMLElement) => card.querySelector('[data-chip]:not([aria-hidden="true"])')?.textContent;

// ---------------------------------------------------------------- tests
describe('the pocket atlas on a phone (#736)', () => {
  it('lists eleven stops, each card with its label, title, line and status in words', () => {
    const { root, card } = cards(mapAt(T2));
    const list = within(root).getByRole('list', { name: 'Your stops' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(11);
    expect(chip(card(0))).toBe(JOURNEY_STATUS_LABELS.done);
    expect(chip(card(2))).toBe(JOURNEY_STATUS_LABELS.done);
    expect(chip(card(3))).toBe(JOURNEY_STATUS_LABELS.here);
    expect(chip(card(4))).toBe(JOURNEY_STATUS_LABELS.ahead);
    expect(chip(card(10))).toBe(JOURNEY_STATUS_LABELS.closed);
    expect(card(3)).toHaveTextContent('Stop 3');
    expect(card(3)).toHaveTextContent('Values test');
    expect(card(3)).toHaveTextContent('30 statements');
    // the side cards' shorter words are for the eye only
    for (const side of card(3).querySelectorAll('[data-text="before"], [data-text="after"]'))
      expect(side).toHaveAttribute('aria-hidden', 'true');
  });

  it('starts on the traveller’s card: it is the current step and the one the keyboard reaches', () => {
    const { card } = cards(mapAt(T2));
    expect(card(3)).toHaveAttribute('aria-current', 'step');
    expect(card(3)).toHaveAttribute('tabindex', '0');
    expect(card(2)).toHaveAttribute('tabindex', '-1');
    expect(card(2)).not.toHaveAttribute('aria-current');
  });

  it('says the road in one sentence and hides the strip from screen readers', () => {
    const { root } = cards(mapAt(T2));
    expect(root).toHaveTextContent('2 of 10 stops behind you; you are at stop 3, Values.');
    expect(root.querySelector('[data-road="s"]')!.closest('[aria-hidden="true"]')).not.toBeNull();
    const fresh = cards(mapAt(NEW));
    expect(fresh.root).toHaveTextContent('0 of 10 stops behind you; you are at the start.');
  });

  it('links each title to its page, and only when it has one', () => {
    const { card } = cards(mapAt(T2));
    expect(within(card(2)).getByRole('link', { name: 'Personality test (Big Five)' })).toHaveAttribute(
      'href',
      '/brand/stop-2',
    );
    expect(within(card(3)).getByRole('link', { name: 'Values test' })).toHaveAttribute('href', '/brand/stop-3');
    expect(within(card(4)).queryByRole('link')).toBeNull();
    expect(within(card(10)).queryByRole('link')).toBeNull();
  });

  it('draws a stop done out of order sealed where it is, the traveller at the first one open', () => {
    const { card } = cards(mapAt(SKIP));
    expect(chip(card(1))).toBe('Done');
    expect(chip(card(2))).toBe('You are here');
    expect(chip(card(3))).toBe('Done');
    expect(chip(card(4))).toBe('Ahead');
    expect(card(2)).toHaveAttribute('aria-current', 'step');
  });

  it('shows a stop in progress as here, its ring part drawn and its line saying how far', () => {
    const { root, card } = cards(mapAt(HALF));
    expect(chip(card(1))).toBe('You are here');
    expect(card(1)).toHaveTextContent('24 of 48 answered');
    const arc = root.querySelector<SVGElement>('[data-arc="s"][data-stop="1"]')!;
    expect(arc.style.strokeDashoffset).toBe('50');
  });

  it('marks the start with Xomoni’s X and its head dot, not an anchor, on the cards and on the strip (2026-12-18)', () => {
    const { root } = cards(mapAt(T1));
    // Two arms, each one curve (M and C only, so the stamp can turn them), and the dot in the colour of its look.
    const arms = /^M[^A-Za-z]+C[^A-Za-z]+M[^A-Za-z]+C[^A-Za-z]+$/;
    const looks: readonly (readonly [string, string, string])[] = [
      ['[data-m="s"][data-stop="0"][data-look="done"]', '#F0C7B4', 'strip, sealed'],
      ['[data-m="c"][data-stop="0"][data-look="done"]', '#F0C7B4', 'card, sealed'],
      ['[data-m="c"][data-stop="0"][data-look="now"]', '#3D2918', 'card, here'],
      ['[data-m="c"][data-stop="0"][data-look="ahead"]', '#3D2918', 'card, ahead'],
    ];
    for (const [selector, colour, where] of looks) {
      const marks = root.querySelectorAll(selector);
      expect(marks.length, where).toBeGreaterThan(0);
      for (const mark of marks) {
        const x = [...mark.querySelectorAll('path')].filter((p) => arms.test(p.getAttribute('d') ?? ''));
        expect(x, where).toHaveLength(1);
        expect(x[0], where).toHaveAttribute('stroke-linecap', 'round');
        expect(mark.querySelectorAll(`circle[fill="${colour}"][stroke="none"]`), where).toHaveLength(1);
        // The anchor's shank and stock were straight lines (V, H) and its ring an open circle: none of it is left.
        for (const p of mark.querySelectorAll('path')) expect(p.getAttribute('d') ?? '', where).not.toMatch(/[VH]/);
      }
    }
    // Every other stop keeps its number.
    expect(root.querySelector('[data-m="s"][data-stop="1"][data-look="done"]')).toHaveTextContent('1');
  });

  it('shows the book ready: every stop sealed, content help not open yet', () => {
    const { root, card } = cards(mapAt(BOOK, { complete: true }));
    for (let j = 0; j < 10; j++) expect(chip(card(j))).toBe('Done');
    expect(chip(card(10))).toBe('Not open yet');
    expect(root).toHaveTextContent('9 of 10 stops behind you; you are at stop 9, 90-day plan.');
  });

  it('gives the note one primary button to the step’s page', () => {
    cards(mapAt(T2));
    const button = screen.getByRole('link', { name: 'Continue your tests' });
    expect(button).toHaveAttribute('href', '/brand/tests/next');
    expect(button).toHaveAttribute('data-appearance', 'primary');
    expect(screen.getByRole('heading', { level: 3, name: 'Stop 3 of 10: Values test' })).toBeInTheDocument();
    expect(screen.getByText('Every answer is saved as you give it.')).toBeInTheDocument();
  });

  it('says the step opens soon, and draws no button, while its page isn’t open', () => {
    cards(mapAt(T2, { action: false }));
    expect(screen.getByText('Your brand book: opens soon.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continue your tests' })).toBeNull();
  });

  it('turns to a stop’s card from its number on the strip under the cards, the founder’s switch (2026-12-17)', async () => {
    media.reduced = true;
    const { root, scroller } = cards(mapAt(T2));
    // No back link, no dots: the numbers are the way back and around.
    expect(root.querySelector('[data-back]')).toBeNull();
    expect(root.querySelector('[data-dot]')).toBeNull();
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-stop-button]')];
    expect(buttons).toHaveLength(11);
    expect(buttons[3]).toHaveAccessibleName('Stop 3: Values, You are here');
    expect(buttons[0]).toHaveAccessibleName('Start: Start, Done');
    expect(buttons[10]).toHaveAccessibleName('Stop 10: Content help, Not open yet');
    expect(buttons[3]).toHaveAttribute('aria-current', 'true');
    expect(scroller.scrollLeft).toBe(3 * G.pitch);

    fireEvent.click(buttons[7]!);
    expect(scroller.scrollLeft).toBe(7 * G.pitch);
    fireEvent.scroll(scroller);
    await frames();
    expect(buttons[7]).toHaveAttribute('aria-current', 'true');
    expect(buttons[3]).not.toHaveAttribute('aria-current');
    expect(root.querySelector<HTMLElement>('[data-card="7"]')).toHaveAttribute('tabindex', '0');

    fireEvent.click(buttons[3]!);
    expect(scroller.scrollLeft).toBe(3 * G.pitch);
  });

  it('says Your journey over the cards, with no count of stops and no traveller on the strip', () => {
    media.reduced = true;
    const { root } = cards(mapAt(T2));
    expect(root).toHaveTextContent('Your journey');
    expect(root).not.toHaveTextContent('The road');
    expect(root.querySelector('[data-count]')).toBeNull();
    expect(root.querySelector('[data-trav="s"]')).toBeNull();
    // The count stays in words for assistive technology.
    expect(root).toHaveTextContent('2 of 10 stops behind you; you are at stop 3, Values.');
    // The title first, then the cards, then the strip (the founder's, 2026-12-18, #756).
    const title = root.querySelector('[data-atlas-title]')!;
    const scroller = root.querySelector('[data-scroller]')!;
    const strip = root.querySelector('[data-stop-button]')!;
    expect(title).toHaveTextContent('Your journey');
    expect(title.compareDocumentPosition(scroller) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scroller.compareDocumentPosition(strip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The page's h1 already says it: the visible title is not read a second time.
    expect(title).toHaveAttribute('aria-hidden', 'true');
  });

  it('draws the strip on the page’s own ground, with no paper box and no title inside it (2026-12-18, #756)', () => {
    media.reduced = true;
    const { root } = cards(mapAt(T2));
    const road = root.querySelector('[data-road-strip]')!;
    expect(road).not.toBeNull();
    expect(road.querySelector('[data-stop-button]')).not.toBeNull();
    // No paper behind it: the paper filter is the cards' alone.
    expect(root.querySelector('[filter*="paper-road"]')).toBeNull();
    expect(road).not.toHaveTextContent('Your journey');
    // The parchment cards keep their paper.
    expect(root.querySelector('[filter*="paper-card"]')).not.toBeNull();
  });

  it('draws each stop twice the board’s size: 42 px discs, 54 px apart, each a 44 px target (2026-12-18, #758)', () => {
    media.reduced = true;
    const { root } = cards(mapAt(T2));
    const strip = root.querySelector<SVGSVGElement>('[data-road-strip] svg')!;
    // 318 units drawn at 636 px: two px a unit.
    expect(strip.getAttribute('viewBox')).toBe('0 32 318 46');
    expect(strip.getAttribute('width')).toBe('636');
    expect(strip.getAttribute('height')).toBe('92');
    // A disc is 10.5 units, so 21 px: 42 px across.
    expect(root.querySelector('[data-m="s"][data-stop="4"][data-look="ahead"] circle')).toHaveAttribute('r', '10.5');
    // The stops 27 units apart, 54 px, so 44 px targets never touch; the first and last 48 px in, so the ring of the
    // card shown (16.3 units, 33 px) keeps 15 px from a phone's edge.
    for (let k = 1; k < 11; k++) expect(stripStopPx(k) - stripStopPx(k - 1)).toBe(54);
    expect(stripStopPx(0)).toBe(48);
    expect(636 - stripStopPx(10)).toBe(48);
    // Each button over its stop, on the stops' line.
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-stop-button]')];
    buttons.forEach((button, k) => {
      expect(parseFloat(button.style.left) * 6.36).toBeCloseTo(stripStopPx(k), 1);
      expect(parseFloat(button.style.top)).toBeCloseTo((18 / 46) * 100, 2);
    });
  });

  it('scrolls a narrow strip so the stop asked for is in the middle, never past its ends (#758)', () => {
    // A 390 px phone: the strip's 636 px slide.
    expect(stripScrollFor(0, 390, 636)).toBe(0);
    expect(stripScrollFor(2, 390, 636)).toBe(0);
    expect(stripScrollFor(5, 390, 636)).toBe(stripStopPx(5) - 195);
    expect(stripScrollFor(10, 390, 636)).toBe(246);
    // A 360 px phone, edge to edge.
    expect(stripScrollFor(10, 360, 636)).toBe(276);
    // A computer: the whole strip shows, so it never scrolls.
    expect(stripScrollFor(10, 636, 636)).toBe(0);
    expect(stripScrollFor(7, 900, 636)).toBe(0);
  });

  it('keeps the stop of the card shown in the middle of the strip on a phone, and fades the side with more (#758)', async () => {
    media.reduced = true;
    const { root, scroller } = cards(mapAt(T2));
    const road = root.querySelector<HTMLElement>('[data-road-strip]')!;
    // What a 390 px phone lays out: the road 390 px wide, holding the 636 px strip.
    Object.defineProperty(road, 'clientWidth', { configurable: true, value: 390 });
    Object.defineProperty(road, 'scrollWidth', { configurable: true, value: 636 });
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('[data-stop-button]')];

    // A number tapped: its stop comes to the middle.
    fireEvent.click(buttons[6]!);
    expect(road.scrollLeft).toBe(stripStopPx(6) - 195);
    expect(road).toHaveAttribute('data-more-start');
    expect(road).toHaveAttribute('data-more-end');

    // The cards turned with the keys: the strip follows.
    fireEvent.keyDown(scroller, { key: 'End' });
    expect(road.scrollLeft).toBe(246);
    expect(road).toHaveAttribute('data-more-start');
    expect(road).not.toHaveAttribute('data-more-end');

    fireEvent.click(buttons[0]!);
    expect(road.scrollLeft).toBe(0);
    expect(road).not.toHaveAttribute('data-more-start');
    expect(road).toHaveAttribute('data-more-end');

    // The person slides the strip by hand: the fades follow, the cards stay.
    road.scrollLeft = 100;
    fireEvent.scroll(road);
    expect(road).toHaveAttribute('data-more-start');
    expect(road).toHaveAttribute('data-more-end');
    expect(buttons[0]).toHaveAttribute('aria-current', 'true');

    // Turned to a computer's width, the whole strip shows: no scroll, no fade.
    Object.defineProperty(road, 'clientWidth', { configurable: true, value: 636 });
    await act(async () => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(road.scrollLeft).toBe(0);
    expect(road).not.toHaveAttribute('data-more-start');
    expect(road).not.toHaveAttribute('data-more-end');
  });

  it('moves card by card with the arrow keys, Home and End, and the focus goes with it', () => {
    media.reduced = true;
    const { scroller, card } = cards(mapAt(T2));
    fireEvent.keyDown(scroller, { key: 'ArrowRight' });
    expect(scroller.scrollLeft).toBe(4 * G.pitch);
    expect(card(4)).toHaveFocus();
    expect(card(4)).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(scroller, { key: 'ArrowLeft' });
    fireEvent.keyDown(scroller, { key: 'ArrowLeft' });
    expect(scroller.scrollLeft).toBe(2 * G.pitch);
    fireEvent.keyDown(scroller, { key: 'End' });
    expect(scroller.scrollLeft).toBe(10 * G.pitch);
    fireEvent.keyDown(scroller, { key: 'ArrowRight' });
    expect(scroller.scrollLeft).toBe(10 * G.pitch);
    fireEvent.keyDown(scroller, { key: 'Home' });
    expect(scroller.scrollLeft).toBe(0);
    expect(card(0)).toHaveFocus();
    // other keys, and keys with a modifier, are the browser's
    fireEvent.keyDown(scroller, { key: 'ArrowRight', metaKey: true });
    fireEvent.keyDown(scroller, { key: 'a' });
    expect(scroller.scrollLeft).toBe(0);
  });

  it('brings a side card to the middle when its title is clicked, instead of leaving the page', () => {
    media.reduced = true;
    const { scroller, card } = cards(mapAt(T2));
    const link = within(card(2)).getByRole('link');
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(scroller.scrollLeft).toBe(2 * G.pitch);
    // now in the middle, its link is the link's own: the carousel takes nothing
    fireEvent.click(link);
    expect(scroller.scrollLeft).toBe(2 * G.pitch);
    // and the card it left is a side card now
    fireEvent.click(within(card(3)).getByRole('link'));
    expect(scroller.scrollLeft).toBe(3 * G.pitch);
  });

  it('gives every id it draws once in the document, even twice on a page, and every reference finds its id', () => {
    const { container } = render(
      <JourneyCardsArtProvider art={JOURNEY_CARDS_ART}>
        <JourneyCards map={mapAt(T2)} from={null} direction={null} />
        <JourneyCards map={mapAt(T1)} from={null} direction={null} />
      </JourneyCardsArtProvider>,
    );
    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id);
    expect(ids.length).toBeGreaterThan(40);
    expect(new Set(ids).size).toBe(ids.length);
    const known = new Set(ids);
    const refs = [...container.querySelectorAll('*')].flatMap((e) =>
      [...e.attributes].flatMap((a) => [...a.value.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1] ?? '')),
    );
    expect(refs.length).toBeGreaterThan(50);
    for (const ref of refs) expect(known.has(ref), ref).toBe(true);
    // nothing the art could load or run
    expect(container.querySelector('use, image, foreignObject, script, [href^="data:"]')).toBeNull();
    expect(container.innerHTML).not.toMatch(/data:|javascript:/);
  }, 120_000);

  it('needs the art: under the provider, or as a prop', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<JourneyCards map={mapAt(T2)} from={null} direction={null} />)).toThrow(/WithJourneyCardsArt/);
    quiet.mockRestore();
    const { container } = render(<JourneyCards map={mapAt(T2)} from={null} direction={null} art={LIGHT} />);
    expect(container.querySelectorAll('[data-card]')).toHaveLength(11);
  });
});

describe('the pocket atlas’s first frame and its move (#736)', () => {
  it('draws where the traveller was on the server, the same in the browser, which hydrates it without a change', async () => {
    const el = (
      <JourneyCardsArtProvider art={LIGHT}>
        <JourneyCards map={mapAt(T2)} from={T1} direction="forward" />
      </JourneyCardsArtProvider>
    );
    const html = renderToString(el);
    const host = document.createElement('div');
    // the server's markup, as the page receives it
    host.innerHTML = html;
    document.body.append(host);
    expect(host.querySelector<HTMLElement>('[data-track]')!.style.transform).toBe(
      `translateX(${String(-2 * G.pitch)}px)`,
    );
    expect(host.querySelector('[data-chip="done"][data-in="2"]')).toHaveStyle({ opacity: '0' });
    expect(host.querySelector('[data-chip="now"][data-in="2"]')).toHaveStyle({ opacity: '1' });

    const recoverable = vi.fn();
    await act(async () => {
      hydrateRoot(host, el, { onRecoverableError: recoverable });
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(recoverable).not.toHaveBeenCalled();
    host.remove();
  });

  it('settles at once, and says so once, where the browser has no Web Animations', () => {
    const { onSettled, card } = cards(mapAt(T2), T1);
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(card(3).querySelector('[data-chip="now"]')).toHaveStyle({ opacity: '1' });
  });

  it('plays the whole step forward, then says it settled once, leaving no animation behind but the idle breath', async () => {
    withAnimations();
    const { onSettled, rerender } = cards(mapAt(T2), T1);
    const step = animations.filter((a) => a.id !== 'idle');
    expect(step.length).toBeGreaterThan(50);
    expect(onSettled).not.toHaveBeenCalled();
    await finishAll();
    expect(onSettled).toHaveBeenCalledTimes(1);
    for (const a of step) expect(a.cancel).toHaveBeenCalled();
    for (const a of step) expect(a.options.fill === 'forwards').toBe(false);
    // then the gold ring breathes twice, 5 s in all, never for ever
    const idle = animations.filter((a) => a.id === 'idle');
    expect(idle.length).toBeGreaterThan(0);
    for (const a of idle) {
      expect(a.options.iterations).toBe(2);
      expect(Number(a.options.duration) * Number(a.options.iterations)).toBeLessThanOrEqual(5000);
    }
    // a render with the same position moves nothing and says nothing again
    rerender(
      <JourneyCardsArtProvider art={LIGHT}>
        <JourneyCards map={mapAt(T2)} from={T1} direction="forward" onSettled={onSettled} />
      </JourneyCardsArtProvider>,
    );
    await finishAll();
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('cross-fades in 240 ms for a person who asked for less motion, and settles once', async () => {
    withAnimations();
    media.reduced = true;
    const { onSettled } = cards(mapAt(T2), T1);
    const step = animations.filter((a) => a.id !== 'idle');
    expect(step.length).toBeGreaterThan(0);
    for (const a of step) expect(Number(a.options.duration) + (a.options.delay ?? 0)).toBeLessThanOrEqual(240);
    await finishAll();
    expect(onSettled).toHaveBeenCalledTimes(1);
    // no idle life for less motion
    expect(animations.filter((a) => a.id === 'idle')).toHaveLength(0);
  });

  it('cross-fades back to an earlier stop (a retake)', async () => {
    withAnimations();
    const onSettled = vi.fn();
    render(
      <JourneyCardsArtProvider art={LIGHT}>
        <JourneyCards map={mapAt(T1)} from={T2} direction="back" onSettled={onSettled} />
      </JourneyCardsArtProvider>,
    );
    const step = animations.filter((a) => a.id !== 'idle');
    for (const a of step) expect(Number(a.options.duration) + (a.options.delay ?? 0)).toBeLessThanOrEqual(240);
    await finishAll();
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('moves on a wide screen too: the atlas is the map on every screen since 2026-12-14', () => {
    withAnimations();
    media.wide = true;
    const { onSettled } = cards(mapAt(T2), T1);
    expect(animations.length).toBeGreaterThan(0);
    expect(onSettled).not.toHaveBeenCalled();
  });

  it('ends a step at once when the page is hidden', async () => {
    withAnimations();
    const { onSettled } = cards(mapAt(T2), T1);
    expect(onSettled).not.toHaveBeenCalled();
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((r) => setTimeout(r, 0));
    });
    Reflect.deleteProperty(document, 'hidden');
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('cancels everything it started when it goes', () => {
    withAnimations();
    const { unmount } = cards(mapAt(T2), T1);
    const made = [...animations];
    expect(made.length).toBeGreaterThan(0);
    unmount();
    for (const a of made) expect(a.cancel).toHaveBeenCalled();
  });
});

describe('readyArt', () => {
  it('renames the art’s ids and references for one instance and draws the card’s shapes, changing nothing given', () => {
    const tree = [
      {
        tag: 'g' as const,
        attrs: { id: 'jc-a', filter: 'url(#jc-blur)', 'clip-path': 'url(#other)' },
        children: [{ tag: 'path' as const, attrs: { d: '@land', fill: 'url(#jc-a)' } }],
      },
      { tag: 'path' as const, attrs: { id: 'kept', d: '@nowhere' } },
    ];
    const ready = readyArt(tree, 'jcardX-', { land: 'M0 0H1V1Z' });
    expect(ready[0]!.attrs).toEqual({ id: 'jcardX-a', filter: 'url(#jcardX-blur)', 'clip-path': 'url(#other)' });
    expect(ready[0]!.children![0]!.attrs).toEqual({ d: 'M0 0H1V1Z', fill: 'url(#jcardX-a)' });
    expect(ready[1]!.attrs).toEqual({ id: 'kept', d: '' });
    expect(tree[0]!.attrs.id).toBe('jc-a');
    expect(svgNodes(ready)).toHaveLength(3);
  });
});
