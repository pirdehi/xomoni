// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, setLocation } from '@test/fakes/navigation';
import {
  APPROVED_COMPONENTS,
  BANNED_DEFAULTS,
  DESIGN_RULES,
  MATERIAL_COLOURS,
  MATERIAL_FONTS,
  SKY_COLOURS,
  SKY_PROPERTIES,
  SKY_TYPE,
  TO_DECIDE,
} from '../domain/materials';
import { TYPEFACE_FAMILIES } from './brand-book-fonts';
import { Materials } from './materials';

const CANVAS = 'https://claude.ai/artifact/QXmwBmygSrkoSouS5ZrzPh';

/** The items of a list on the page, by the list's name: its own, not those of the lists inside them. */
const items = (name: string) => {
  const list = screen.getByRole('list', { name });
  return within(list)
    .getAllByRole('listitem')
    .filter((item) => item.parentElement === list);
};

/** A section of the page, by its heading. */
const region = (name: string) => screen.getByRole('region', { name });

/** Every link that leaves the console. */
const externalLinks = () =>
  screen.getAllByRole('link').filter((link) => /^https?:/.test(link.getAttribute('href') ?? ''));

beforeEach(() => {
  resetNavigation();
  setLocation('/product/sky-material');
});

describe('Materials (#643)', () => {
  it('names the page and links each of its sections, in order', () => {
    render(<Materials />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sky material' })).toBeInTheDocument();
    const contents = within(screen.getByRole('navigation', { name: 'On this page' })).getAllByRole('link');
    expect(contents.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Status', '#status'],
      ['Rules decided', '#rules'],
      ['Sky material (the design system)', '#sky'],
      ['The material today', '#today'],
      ['Approved components', '#components'],
      ['To decide', '#to-decide'],
    ]);
    for (const link of contents) {
      expect(region(link.textContent)).toHaveAttribute('id', link.getAttribute('href')?.slice(1));
    }
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
      contents.map((link) => link.textContent),
    );
  });

  it('says where the design system stands, and opens the canvas and its pages in a new tab', () => {
    render(<Materials />);
    const status = region('Status');
    expect(status).toHaveTextContent(
      'The design system is being designed. Each element is drawn on the design canvas, approved, then built.',
    );
    const canvas = within(status).getByRole('link', { name: 'Open the design canvas (opens in a new tab)' });
    expect(canvas).toHaveAttribute('href', CANVAS);
    const pages = items('Its pages').map((item) => within(item).getByRole('link'));
    expect(pages.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['How it works sketches', `${CANVAS}#page-how`],
      ['Services dropdown', `${CANVAS}#page-services`],
      ['Design system directions', `${CANVAS}#page-foundations`],
      ['Sky material library', `${CANVAS}#page-library`],
    ]);
  });

  it('opens every link that leaves the console in a new tab that can’t reach back, and says so', () => {
    render(<Materials />);
    const links = externalLinks();
    expect(links.length).toBeGreaterThanOrEqual(10);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      expect(link.getAttribute('aria-label') ?? link.textContent).not.toBe('');
      expect(within(link).getByLabelText('(opens in a new tab)')).toBeInTheDocument();
      const url = new URL(link.getAttribute('href')!);
      expect(['https://claude.ai', 'https://github.com']).toContain(url.origin);
    }
  });

  it('lists the rules decided, each with its day', () => {
    render(<Materials />);
    const rules = items('Rules');
    expect(rules).toHaveLength(DESIGN_RULES.length);
    for (const [i, rule] of DESIGN_RULES.entries()) {
      const card = rules[i]!;
      expect(card).toHaveAttribute('id', rule.id);
      expect(within(card).getByRole('heading', { level: 3, name: rule.title })).toBeInTheDocument();
      expect(card).toHaveTextContent(rule.text);
      expect(card).toHaveTextContent('Decided 2026-12-11');
      expect(card.querySelector('time')).toHaveAttribute('dateTime', '2026-12-11');
    }
  });

  it('lists every banned default of the AI look', () => {
    render(<Materials />);
    const banned = items('Banned defaults');
    expect(banned.map((item) => item.textContent)).toEqual([...BANNED_DEFAULTS]);
  });

  it('shows the logo’s colours by name and value, and links the brand book inside the console', () => {
    render(<Materials />);
    const colours = items('The logo’s colours');
    expect(colours.map((chip) => chip.textContent)).toEqual([
      'Red#F04438',
      'Yellow#FDB022',
      'Green#12B76A',
      'Blue#2E90FA',
      'Ink#121514',
    ]);
    expect(colours[0]!.querySelector('[aria-hidden]')).toHaveStyle({ backgroundColor: '#F04438' });
    const book = screen.getByRole('link', { name: 'The logo in the brand book' });
    expect(book).toHaveAttribute('href', '/product/brand-book');
    expect(book).not.toHaveAttribute('target');
  });

  it('links the theme rule to its issue, pull request and ADR', () => {
    render(<Materials />);
    const rule = screen.getByRole('heading', { level: 3, name: 'Light by default' }).closest('li')!;
    expect(
      within(rule)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([
      'https://github.com/pirdehi/xomoni/issues/640',
      'https://github.com/pirdehi/xomoni/pull/641',
      'https://github.com/pirdehi/xomoni/blob/main/docs/adr/0065-the-website-opens-light-the-person-chooses.md',
    ]);
  });

  it('shows today’s colours with their values and roles, marked as today’s', () => {
    render(<Materials />);
    const today = region('The material today');
    expect(today).toHaveTextContent('Today, to be replaced by the design system');
    const cards = items('Colours');
    expect(cards).toHaveLength(MATERIAL_COLOURS.length);
    for (const [i, colour] of MATERIAL_COLOURS.entries()) {
      expect(cards[i]).toHaveTextContent(colour.name);
      for (const value of colour.values) expect(within(cards[i]!).getByText(value)).toBeInTheDocument();
      expect(cards[i]).toHaveTextContent(colour.role);
    }
    const cta = cards.find((card) => card.textContent.includes('Call to action'))!;
    expect(within(cta).getByText('hover #a83e15')).toBeInTheDocument();
    expect(cta.querySelector('[data-swatch]')).toHaveStyle({ background: '#c24a1c' });
  });

  it('draws today’s fonts in themselves, each marked as Sky material’s', () => {
    render(<Materials />);
    const fonts = items('Fonts');
    expect(fonts).toHaveLength(MATERIAL_FONTS.length);
    for (const [i, font] of MATERIAL_FONTS.entries()) {
      const specimen = fonts[i]!.querySelector(`[data-typeface="${font.id}"]`) as HTMLElement;
      expect(specimen).toHaveTextContent(font.name);
      expect(specimen.style.fontFamily.replaceAll(/['"]/g, '')).toBe(TYPEFACE_FAMILIES[font.id].replaceAll("'", ''));
      expect(fonts[i]).toHaveTextContent(font.use);
      expect(fonts[i]).toHaveTextContent('Sky material');
      expect(fonts[i]).not.toHaveTextContent('banned');
    }
  });

  it('shows the approved components with their state, points and canvas pages', () => {
    render(<Materials />);
    const cards = items('Approved components');
    expect(cards).toHaveLength(APPROVED_COMPONENTS.length);
    const [services, how] = cards;
    expect(within(services!).getByRole('heading', { level: 3, name: 'Services menu' })).toBeInTheDocument();
    expect(services).toHaveTextContent('Approved and built');
    expect(services).toHaveTextContent('Approved 2026-12-11');
    expect(services).toHaveTextContent('A panel 260 px wide.');
    expect(services).toHaveTextContent('No descriptions, no status chips, no “All services”.');
    expect(within(services!).getByRole('link', { name: /^Services dropdown/ })).toHaveAttribute(
      'href',
      `${CANVAS}#page-services`,
    );
    expect(within(services!).getByRole('link', { name: /^PR #639/ })).toHaveAttribute(
      'href',
      'https://github.com/pirdehi/xomoni/pull/639',
    );
    expect(how).toHaveTextContent('Sketch chosen');
    expect(how).toHaveTextContent('Sketch D, “Trail”, is chosen');
    expect(how).toHaveTextContent('The phone version awaits approval.');
    expect(within(how!).getByRole('link', { name: /^How it works sketches/ })).toHaveAttribute(
      'href',
      `${CANVAS}#page-how`,
    );
  });

  it('names each question still open, marked Open, never leaving one out', () => {
    render(<Materials />);
    const open = items('Open questions');
    expect(open).toHaveLength(TO_DECIDE.length);
    for (const [i, question] of TO_DECIDE.entries()) {
      expect(open[i]).toHaveTextContent(question.title);
      expect(within(open[i]!).getByText('Open', { exact: true })).toBeInTheDocument();
      if (question.note) expect(open[i]).toHaveTextContent(question.note);
    }
    expect(open.map((item) => item.querySelector('strong')?.textContent)).toEqual([
      'The framework path',
      'The design system’s name',
    ]);
    expect(within(open[1]!).queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows the sky material being drawn: its colours with their values, its type and its properties', () => {
    render(<Materials />);
    const sky = region('Sky material (the design system)');
    expect(within(sky).getByText('Foundations in code')).toBeInTheDocument();
    expect(within(sky).getByRole('link', { name: /^Sky material library/ })).toHaveAttribute(
      'href',
      `${CANVAS}#page-library`,
    );
    for (const group of SKY_COLOURS) {
      const cards = items(group.title);
      expect(cards).toHaveLength(group.tokens.length);
      for (const [i, token] of group.tokens.entries()) {
        expect(cards[i]).toHaveTextContent(token.name);
        expect(within(cards[i]!).getByText(token.hex)).toBeInTheDocument();
        expect(cards[i]).toHaveTextContent(token.role);
        const swatch = cards[i]!.querySelector('[data-sky]') as HTMLElement;
        expect(swatch).toHaveAttribute('aria-hidden', 'true');
        expect(swatch).toHaveStyle({ backgroundColor: token.hex });
        if (token.deep) {
          expect(within(cards[i]!).getByText(`deep ${token.deep}`)).toBeInTheDocument();
          expect(swatch.querySelector('span')).toHaveStyle({ color: token.deep });
        }
      }
    }
    expect(items('Type').map((card) => card.querySelector('p')?.textContent)).toEqual(SKY_TYPE.map((f) => f.name));
    const properties = items('Corners, depth, focus and icons');
    expect(properties).toHaveLength(SKY_PROPERTIES.length);
    for (const [i, property] of SKY_PROPERTIES.entries()) expect(properties[i]).toHaveTextContent(property.text);
  });

  it('says Gloock and Onest replaced the banned fonts', () => {
    render(<Materials />);
    expect(region('The material today')).toHaveTextContent(
      'Sky material’s own since #645. Gloock and Onest replaced Fraunces, Inter and Geist, each on the banned list.',
    );
  });

  it('draws every card in Sky material: paper with the panel’s squircle corner and a soft edge', () => {
    render(<Materials />);
    const cards = [...items('Rules'), ...items('Colours'), ...items('Fonts'), ...items('Approved components')];
    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) expect(card).toHaveClass('sky-squircle');
  });

  it('offers nothing to fill in or change: the page is view-only', () => {
    render(<Materials />);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(document.querySelector('form')).toBeNull();
  });
});

describe('Materials opened at a section', () => {
  const scrolled: Element[] = [];

  beforeEach(() => {
    scrolled.length = 0;
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      scrolled.push(this);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/product/sky-material');
  });

  it('brings the section the address names into view once the page is drawn', () => {
    window.history.replaceState(null, '', '/product/sky-material#sky');
    render(<Materials />);
    expect(scrolled.map((element) => element.id)).toEqual(['sky']);
  });

  it('brings a rule into view by its own anchor', () => {
    window.history.replaceState(null, '', '/product/sky-material#rule-light-by-default');
    render(<Materials />);
    expect(scrolled.map((element) => element.id)).toEqual(['rule-light-by-default']);
  });

  it('moves nowhere for no anchor, an anchor the page lacks, markup, or an anchor that can’t be decoded', () => {
    for (const hash of ['', '#', '#nowhere', '#%3Cimg%20src%3Dx%3E', '#%E0%A4%A', '#status,#rules']) {
      window.history.replaceState(null, '', `/product/sky-material${hash}`);
      const { unmount } = render(<Materials />);
      unmount();
    }
    expect(scrolled).toEqual([]);
  });
});
