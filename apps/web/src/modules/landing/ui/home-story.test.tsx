// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_BOOK_CONTENTS } from '@/modules/brand/ui/facts';
import type * as StoreListingsConfig from '@/shared/config/store-listings';
import type { StoreListings } from '@/shared/config/store-listings';
import { SKY_BANDS, bandSky, lowestCloud } from '../domain/day-sky';
import { TOOLS, TOOL_STATUS_LABEL } from '../domain/tools';
import { homeActions } from './actions';
import {
  ALWAYS,
  BRAND_DATA,
  BRAND_PRIVACY_LINE,
  LIMITS,
  NEVER,
  NOT_A_DIAGNOSIS,
  RISK_LINE,
  STAYS,
  SYNCS,
  X_STEPS,
  closingFor,
  faqFor,
} from './content';
import { HomeStory } from './home-story';
import css from './home-story.module.css';
import { isBrandPath } from '@/modules/brand/domain/routes';

/** Whether a link leads into the brand book's pages, at the site's top level since #765 (`/cloud`, `/start`, …). */
const leadsToBrandPage = (href: string | null) => isBrandPath((href ?? '').split(/[?#]/)[0] ?? '');

// The site's configured listings: none, as in the code until the stores list Xomoni (#304).
const configured = vi.hoisted(() => {
  const state: { listings: StoreListings } = { listings: { chrome: null, edge: null } };
  return state;
});
vi.mock('@/shared/config/store-listings', async (importOriginal) => {
  const actual = await importOriginal<typeof StoreListingsConfig>();
  return {
    ...actual,
    get STORE_LISTINGS() {
      return configured.listings;
    },
  };
});

beforeEach(() => {
  configured.listings = { chrome: null, edge: null };
});

const ON = true;
const OFF = false;
const BOTH = [
  ['off', OFF],
  ['on', ON],
] as const;
const SIGN_UP_TO_BRAND_BOOK = '/signup?next=%2Fstart';

/** Each band's id and the heading that names it. */
const BANDS = {
  'brand-book': 'Who you are, written down.',
  strategy: 'What you stand for, turned into what you say.',
  rhythm: 'What to share, and when.',
  footprint: 'Your past, in line with who you are now.',
  values: 'Show the world what you give.',
  privacy: 'Yours, and kept that way.',
  faq: 'Questions people ask first.',
} as const;

const band = (id: keyof typeof BANDS | 'start') => document.getElementById(id)!;
const chips = (element: Element) => [...element.querySelectorAll(`.${css.chip!}`)].map((chip) => chip.textContent);
const texts = (items: Element[]) => items.map((item) => item.textContent);
const labelled = (element: Element, name: string) => element.querySelector(`[aria-label="${name}"]`)!;

/** The story as the server sends it, parsed back into a document. */
const markup = (brandBook: boolean) =>
  new DOMParser().parseFromString(renderToStaticMarkup(<HomeStory brandBook={brandBook} />), 'text/html');

describe('HomeStory, the home page below How it works (the redesign of 2026-12-05)', () => {
  describe.each(BOTH)('in both states (%s)', (_state, brandBook) => {
    it('tells the day in order, each band a section named by its heading, with no h1 of its own', () => {
      render(<HomeStory brandBook={brandBook} />);

      const sections = screen.getAllByRole('region').filter((region) => region.tagName === 'SECTION');
      expect(sections.map((section) => section.id)).toEqual([...Object.keys(BANDS), 'start']);
      for (const [id, name] of Object.entries(BANDS))
        expect(screen.getByRole('region', { name })).toHaveAttribute('id', id);
      expect(screen.getByRole('region', { name: closingFor(brandBook).title })).toHaveAttribute('id', 'start');
      expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    });

    it('keeps its headings in order under its h2s, with no level skipped', () => {
      const { container } = render(<HomeStory brandBook={brandBook} />);

      const levels = [...container.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName.slice(1)));
      expect(levels[0]).toBe(2);
      levels
        .slice(1)
        .forEach((level, i) => expect(level, `heading ${String(i + 1)}`).toBeLessThanOrEqual(levels[i]! + 1));
    });

    it('keeps the older addresses: #tools, #what and #places in the footprint, #safety folded there', () => {
      render(<HomeStory brandBook={brandBook} />);

      for (const id of ['tools', 'what', 'places', 'safety'])
        expect(band('footprint').contains(document.getElementById(id))).toBe(true);
      expect(document.getElementById('safety')!.tagName).toBe('DETAILS');
    });

    it('marks the rhythm coming next and the footprint available on X today, whatever the switch', () => {
      render(<HomeStory brandBook={brandBook} />);

      expect(chips(band('rhythm'))).toEqual(['Coming next']);
      expect(chips(band('footprint')).slice(0, 1)).toEqual(['Available on X today']);
      expect(band('footprint').querySelector(`.${css.status!}`)).toHaveTextContent('Available on X today');
      expect(band('rhythm')).toHaveTextContent('it goes out only through LinkedIn’s or X’s official API');
      expect(band('rhythm')).toHaveTextContent('You approve every post and its time');
    });

    it('carries the brand book’s two required lines, and links how its data is kept', () => {
      render(<HomeStory brandBook={brandBook} />);

      expect(band('brand-book')).toHaveTextContent(NOT_A_DIAGNOSIS);
      expect(band('brand-book')).toHaveTextContent(BRAND_PRIVACY_LINE);
      expect(within(band('brand-book')).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
        'href',
        '/privacy#brand-book',
      );
    });

    it('shows what the brand book holds, by its four layers and every section', () => {
      render(<HomeStory brandBook={brandBook} />);

      const holds = within(band('brand-book')).getByRole('region', { name: 'What your brand book holds' });
      expect(holds).toHaveAttribute('tabindex', '0');
      expect(texts(within(holds).getAllByRole('heading', { level: 3 }))).toEqual(
        BRAND_BOOK_CONTENTS.layers.map((layer) => layer.name),
      );
      for (const layer of BRAND_BOOK_CONTENTS.layers) {
        expect(holds).toHaveTextContent(layer.question);
        for (const title of layer.sections) expect(within(holds).getByText(title)).toBeInTheDocument();
      }
      expect(band('brand-book')).toHaveTextContent('It opens with a cover and your brand at a glance, then four parts');
    });

    it('asks exactly the questions faqFor gives for the switch, each answered inside its fold', () => {
      render(<HomeStory brandBook={brandBook} />);

      const folds = [...band('faq').querySelectorAll('details')];
      expect(folds.map((fold) => fold.querySelector('summary')!.textContent)).toEqual(
        faqFor(brandBook).map((f) => f.q),
      );
      faqFor(brandBook).forEach(({ a, more }, i) => {
        expect(folds[i]).toHaveTextContent(a);
        if (more) expect(within(folds[i]!).getByText(more.label).closest('a')).toHaveAttribute('href', more.href);
      });
    });

    it('opens and closes a question when its summary is pressed', async () => {
      const user = userEvent.setup();
      render(<HomeStory brandBook={brandBook} />);

      const fold = band('faq').querySelector('details')!;
      expect(fold).not.toHaveAttribute('open');
      await user.click(fold.querySelector('summary')!);
      expect(fold).toHaveAttribute('open');
      await user.click(fold.querySelector('summary')!);
      expect(fold).not.toHaveAttribute('open');
    });

    it('shows the tools with where each stands, and nothing to start from a tool’s card', () => {
      render(<HomeStory brandBook={brandBook} />);

      const tools = [...labelled(band('footprint'), 'Tools').querySelectorAll(':scope > li')];
      expect(tools.map((tool) => tool.querySelector('h3')!.textContent)).toEqual(TOOLS.map((tool) => tool.title));
      TOOLS.forEach((tool, i) => {
        expect(tools[i]).toHaveAttribute('data-status', tool.status);
        expect(tools[i]).toHaveTextContent(TOOL_STATUS_LABEL[tool.status]);
        expect(tools[i]).toHaveTextContent(tool.body);
        expect(tools[i]!.querySelectorAll('a, button')).toHaveLength(0);
      });
    });

    it('folds how it works on X and its safety rules, with the default pace, and states the risk beside them', () => {
      render(<HomeStory brandBook={brandBook} />);

      const footprint = band('footprint');
      const [how, safety] = [...footprint.querySelectorAll('details')];
      expect(how!.querySelector('summary')).toHaveTextContent('How it works on X');
      expect(texts([...labelled(how!, 'How Xomoni works on X').querySelectorAll('li')])).toEqual(
        X_STEPS.map((step) => `${step.title} ${step.body}`),
      );
      expect(how).toHaveTextContent('only after you type DELETE');
      expect(how).toHaveTextContent('xomoni.com shows and plans, but can’t start or approve a deletion');
      expect(safety).toHaveAttribute('id', 'safety');
      expect(safety!.querySelector('summary')).toHaveTextContent('Safety on X');
      expect(texts([...labelled(safety!, 'On X, Xomoni always').querySelectorAll('li')])).toEqual(ALWAYS);
      expect(texts([...labelled(safety!, 'On X, Xomoni never').querySelectorAll('li')])).toEqual(NEVER);
      const pace = labelled(safety!, 'Default pace on X');
      for (const { value, label } of LIMITS) {
        expect(pace).toHaveTextContent(value);
        expect(pace).toHaveTextContent(label);
      }
      const risk = within(footprint).getByRole('note', { name: 'The risk' });
      expect(risk).toHaveTextContent(RISK_LINE);
      expect(within(risk).getByRole('link', { name: 'Read the risks' })).toHaveAttribute('href', '/risks');
      expect(footprint).toHaveTextContent(
        'not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn Corporation.',
      );
    });

    it('tells privacy for both kinds of data, with both policies linked', () => {
      render(<HomeStory brandBook={brandBook} />);

      const privacy = band('privacy');
      expect(
        texts(within(within(privacy).getByRole('list', { name: 'Stays on your computer' })).getAllByRole('listitem')),
      ).toEqual(STAYS);
      expect(
        texts(within(within(privacy).getByRole('list', { name: 'Synced when you sign in' })).getAllByRole('listitem')),
      ).toEqual(SYNCS);
      expect(
        texts(within(within(privacy).getByRole('list', { name: 'Your brand book' })).getAllByRole('listitem')),
      ).toEqual(BRAND_DATA);
      expect(within(privacy).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
        'href',
        '/privacy#brand-book',
      );
      expect(within(privacy).getByRole('link', { name: 'privacy policy' })).toHaveAttribute('href', '/privacy');
    });

    it('closes at dawn with the page’s own calls to action, marked for the phone’s dock', () => {
      render(<HomeStory brandBook={brandBook} />);

      const { primary, secondary } = homeActions(brandBook);
      const start = band('start');
      expect(start).toHaveTextContent(closingFor(brandBook).text);
      expect(within(start).getByRole('link', { name: primary.label })).toHaveAttribute('href', primary.href);
      expect(within(start).getByRole('link', { name: secondary.label })).toHaveAttribute('href', secondary.href);
      expect(within(start).getByRole('link', { name: primary.label }).closest('[data-dock-hide]')).not.toBeNull();
    });

    it('has the dock, hidden and out of reach until the browser measures the page', () => {
      const { container } = render(<HomeStory brandBook={brandBook} />);

      const dock = container.querySelector(`.${css.dock!}`)!;
      expect(dock).toHaveAttribute('aria-hidden', 'true');
      expect(dock).toHaveAttribute('inert');
      expect(dock.querySelector('a')).toHaveAttribute('href', homeActions(brandBook).primary.href);
    });

    it('hides every sky and every picture from screen readers', () => {
      const doc = markup(brandBook);
      const skies = doc.querySelectorAll(`.${css.sky!}`);
      expect(skies).toHaveLength(SKY_BANDS.length);
      for (const sky of skies) {
        expect(sky).toHaveAttribute('aria-hidden', 'true');
        expect(sky.querySelectorAll('svg')).toHaveLength(2);
      }
      for (const svg of doc.querySelectorAll('svg'))
        expect(svg.closest('[aria-hidden="true"]'), svg.outerHTML.slice(0, 80)).not.toBeNull();
      for (const art of doc.querySelectorAll(
        `.${css.art!} > svg, .${css.figure!} svg, .${css.door!} svg, .${css.arc!} svg`,
      ))
        expect(art).toHaveAttribute('aria-hidden', 'true');
    });

    it('gives every id once, and defines every gradient and filter it paints with', () => {
      const doc = markup(brandBook);
      const ids = [...doc.querySelectorAll('[id]')].map((element) => element.id);
      const repeated = ids.filter((id, i) => ids.indexOf(id) !== i);
      expect(repeated).toEqual([]);
      const used = [...new Set([...doc.body.innerHTML.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]))];
      expect(used.length).toBeGreaterThan(10);
      for (const id of used) expect(ids, `url(#${id!})`).toContain(id);
    });

    it('is the same markup every time, with no inline script and nothing from another host', () => {
      const html = renderToStaticMarkup(<HomeStory brandBook={brandBook} />);
      expect(renderToStaticMarkup(<HomeStory brandBook={brandBook} />)).toBe(html);
      expect(html).not.toMatch(/<script|\son[a-z]+=|javascript:/i);
      // Every absolute address is an SVG or XHTML namespace, read by its exact host.
      const hosts = (html.match(/https?:\/\/[^\s"'<>)]+/g) ?? []).map((address) => new URL(address).hostname);
      expect(hosts.filter((host) => host !== 'www.w3.org')).toEqual([]);
    });

    it('names no price and no plan, and never says starting with X', () => {
      const { container } = render(<HomeStory brandBook={brandBook} />);
      expect(container.textContent).not.toMatch(
        /[$€£]|\bprices?\b|\bpricing\b|\bPlus\b|\bPro\b|subscription|per month/i,
      );
      expect(container.textContent).not.toMatch(/starting with X/i);
    });
  });

  describe('with the brand book switched off', () => {
    it('says nowhere that the brand book or the strategy is available now', () => {
      const { container } = render(<HomeStory brandBook={OFF} />);

      expect(container).not.toHaveTextContent(/available now/i);
      expect(chips(band('brand-book'))).toEqual(['Opening soon']);
      expect(chips(band('strategy'))).toEqual(['Opening soon']);
      expect([...container.querySelectorAll('[data-status="open"]')]).toEqual([]);
      expect(band('rhythm')).toHaveTextContent('The brand coach opens with your brand book.');
    });

    it('offers no way into the brand book: no Get your brand book, and no link to its start', () => {
      const { container } = render(<HomeStory brandBook={OFF} />);

      expect(container).not.toHaveTextContent('Get your brand book');
      for (const a of container.querySelectorAll('a')) {
        expect(leadsToBrandPage(a.getAttribute('href'))).toBe(false);
        expect(a.getAttribute('href')).not.toContain('next=');
      }
    });

    it('marks the brand book’s privacy opening soon, and closes with an account and Sign in', () => {
      render(<HomeStory brandBook={OFF} />);

      const card = within(band('privacy')).getByRole('heading', { level: 3, name: /^Your brand book/ });
      expect(card).toHaveTextContent('Opening soon');
      expect(band('start')).toHaveTextContent('Your brand book opens soon.');
      expect(within(band('start')).getByRole('link', { name: 'Create your account' })).toHaveAttribute(
        'href',
        '/signup',
      );
      expect(within(band('start')).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    });
  });

  describe('with the brand book switched on', () => {
    it('marks the brand book and the strategy available now, and the coach available', () => {
      render(<HomeStory brandBook={ON} />);

      expect(chips(band('brand-book'))).toEqual(['Available now']);
      expect(chips(band('strategy'))).toEqual(['Available now']);
      expect(chips(band('rhythm'))).toEqual(['Coming next']);
      expect(band('rhythm')).toHaveTextContent(
        'The brand coach is available now: it answers questions about your brand, and nothing else.',
      );
      expect(band('privacy')).not.toHaveTextContent('Opening soon');
    });

    it('leads into the brand book through sign-up from its chapter and the last call to action', () => {
      render(<HomeStory brandBook={ON} />);

      expect(within(band('brand-book')).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
        'href',
        SIGN_UP_TO_BRAND_BOOK,
      );
      expect(within(band('start')).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
        'href',
        SIGN_UP_TO_BRAND_BOOK,
      );
      expect(band('start')).toHaveTextContent('Start your brand book.');
    });
  });

  it('keeps every cloud of its skies above its canvas’s bottom edge', () => {
    for (const name of SKY_BANDS)
      for (const size of ['wide', 'narrow'] as const) {
        const sky = bandSky(name, size);
        expect(lowestCloud(sky), `${name} ${size}`).toBeLessThan(sky.canvas.height);
      }
  });
});
