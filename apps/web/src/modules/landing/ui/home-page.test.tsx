// @vitest-environment happy-dom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_BOOK_CONTENTS } from '@/modules/brand/ui/facts';
import { INSTALL_PAGE_URL, INSTALL_URL } from '@/shared/config/site';
import type * as StoreListingsConfig from '@/shared/config/store-listings';
import type { StoreListings } from '@/shared/config/store-listings';
import { HERO_QUESTIONS_TEXT } from '../domain/hero';
import { SERVICE_STEPS, STEPS_GOAL } from '../domain/home';
import { TOOLS, TOOL_STATUS_LABEL } from '../domain/tools';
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
  faqFor,
} from './content';
import { HomePage } from './home-page';
import { STEPS_TITLE } from './home-steps';
import { HomeStory } from './home-story';
import { isBrandPath } from '@/modules/brand/domain/routes';

/** Whether a link leads into the brand book's pages, at the site's top level since #765 (`/cloud`, `/start`, …). */
const leadsToBrandPage = (href: string | null) => isBrandPath((href ?? '').split(/[?#]/)[0] ?? '');

// The site's configured listings, as each test sets them: none, as in the code until the stores list Xomoni (#304).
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

const CHROME_STORE = 'https://chromewebstore.google.com/detail/xomoni/abcdefghijklmnopabcdefghijklmnop';
const EDGE_STORE = 'https://microsoftedge.microsoft.com/addons/detail/xomoni/abcdefghijklmnopabcdefghijklmnop';
const EDGE_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

beforeEach(() => {
  configured.listings = { chrome: null, edge: null };
});
afterEach(() => {
  for (const name of ['userAgent', 'share']) Reflect.deleteProperty(window.navigator, name);
});

// A visitor: the header's account corner reads no session.
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null) => void) => {
    onChange(null);
    return () => undefined;
  },
}));

const ON = true;
const OFF = false;
const SIGN_UP_TO_BRAND_BOOK = '/signup?next=%2Fstart';
// The hero's heading (#571): the four questions, read once.
const H1 = HERO_QUESTIONS_TEXT;
const HOW = STEPS_TITLE;
const BOOK = 'Who you are, written down.';
const STRATEGY = 'What you stand for, turned into what you say.';
const RHYTHM = 'What to share, and when.';
const FOOTPRINT = 'Your past, in line with who you are now.';
const VALUES = 'Show the world what you give.';
const PRIVACY = 'Yours, and kept that way.';
const FAQ_HEADING = 'Questions people ask first.';
const BRAND_QUESTIONS = [
  'What is the brand book?',
  'How long does it take?',
  'Is it a psychological test?',
  'Who can see my answers?',
  'Which AI writes it, and where does my data go?',
  'Can I edit, download or delete it?',
  'Do I need the extension, or my X or LinkedIn account?',
];
const X_QUESTIONS = [
  'Will Xomoni post for me?',
  'Does an AI read my X posts?',
  'Is it free?',
  'Does it need my X password?',
  'Can it delete more than 3,200 posts?',
  'Why not use X’s API or a script?',
  'Can my X account get restricted?',
  'Does it work on my phone?',
  'Is Xomoni made by X or LinkedIn?',
];

const region = (name: string | RegExp) => screen.getByRole('region', { name });
const texts = (items: HTMLElement[]) => items.map((item) => item.textContent);
const hero = () => screen.getByRole('main').querySelector('section')!;
const main = () => screen.getByRole('main');
const hrefs = () => [...document.querySelectorAll('a')].map((a) => a.getAttribute('href'));
const steps = () =>
  within(within(region(HOW)).getByRole('list', { name: 'How Xomoni works, step by step' })).getAllByRole('listitem');
// A question of the FAQ: its fold's summary, which a person presses to open it.
const questions = (faq: HTMLElement) => [...faq.querySelectorAll('details > summary')] as HTMLElement[];
const question = (faq: HTMLElement, q: string) => questions(faq).find((summary) => summary.textContent === q)!;
const chips = (element: Element) => [...element.querySelectorAll('[data-status]')].map((e) => e.textContent);
// The page's own sections, not the scrolling rows inside them that are regions too.
const sections = () =>
  within(main())
    .getAllByRole('region')
    .filter((r) => r.tagName === 'SECTION');

describe('HomePage', () => {
  describe('with the brand book switched off', () => {
    it('opens with the four questions, offers an account and See how it works, and says the brand book opens soon', () => {
      render(<HomePage brandBook={OFF} />);

      expect(screen.getByRole('heading', { level: 1, name: H1 })).toBeInTheDocument();
      expect(hero()).toHaveTextContent('Personal branding · Your brand book first');
      // Never presents the unreleased as available: its brand book *will* help (#571).
      expect(hero()).toHaveTextContent(
        'Every personal brand begins with these four questions. Xomoni’s brand book will help you answer them, step by step',
      );
      const create = within(hero()).getByRole('link', { name: 'Create your account' });
      expect(create).toHaveAttribute('href', '/signup');
      expect(create).toHaveAttribute('data-appearance', 'primary');
      expect(within(hero()).getByRole('link', { name: 'See how it works' })).toHaveAttribute('href', '#how');
      expect(hero()).toHaveTextContent('Your brand book opens soon, and the content help comes after it.');
      // Sign in is the header's, as on every page; over the hero, its call to action is the hero's own.
      const banner = screen.getByRole('banner');
      expect(within(banner).getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/signup');
    });

    it('offers no way into the brand book anywhere: no Get your brand book, and no link to its start', () => {
      render(<HomePage brandBook={OFF} />);

      expect(screen.queryByRole('link', { name: 'Get your brand book' })).not.toBeInTheDocument();
      // Not even in the phone's dock, hidden or not.
      expect(document.body).not.toHaveTextContent('Get your brand book');
      for (const href of hrefs()) {
        expect(leadsToBrandPage(href)).toBe(false);
        expect(href).not.toContain('next=');
      }
      expect(main()).not.toHaveTextContent(/Available now|is available now/);
      expect(main().querySelectorAll('[data-status="open"]')).toHaveLength(0);
    });

    it('marks the brand book and the strategy opening soon, the rhythm next with its coach, the footprint on X today', () => {
      render(<HomePage brandBook={OFF} />);

      expect(steps().map((step) => step.getAttribute('data-status'))).toEqual([
        'soon',
        'soon',
        'next',
        'x-today',
        null,
      ]);
      for (const step of steps().slice(0, 2)) expect(step).toHaveTextContent('Opening soon');
      expect(steps()[2]).toHaveTextContent('Coming next');
      expect(steps()[2]).toHaveTextContent('The brand coach opens with your brand book.');
      expect(steps()[2]).not.toHaveTextContent('available now');
      expect(steps()[3]).toHaveTextContent('Available on X today');
      // The chapters below say the same as the cards.
      expect(chips(region(BOOK))).toEqual(['Opening soon']);
      expect(chips(region(STRATEGY))).toEqual(['Opening soon']);
      expect(chips(region(RHYTHM))).toEqual(['Coming next']);
      expect(chips(region(FOOTPRINT))[0]).toBe('Available on X today');
    });

    it('still shows what the brand book holds, marked opening soon, with its two lines and no way in', () => {
      render(<HomePage brandBook={OFF} />);

      const book = region(BOOK);
      expect(book).toHaveAttribute('id', 'brand-book');
      expect(book).toHaveTextContent('Opening soon');
      expect(book).toHaveTextContent(NOT_A_DIAGNOSIS);
      expect(book).toHaveTextContent(BRAND_PRIVACY_LINE);
      expect(within(book).getAllByRole('link')).toHaveLength(1);
      expect(within(book).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
        'href',
        '/privacy#brand-book',
      );
    });

    it('asks, instead of the brand book’s questions, when it opens', async () => {
      const user = userEvent.setup();
      render(<HomePage brandBook={OFF} />);

      const faq = region(FAQ_HEADING);
      expect(questions(faq).map((q) => q.textContent)).toEqual([
        'What is Xomoni?',
        'Who is Xomoni for?',
        'When does the brand book open?',
        ...X_QUESTIONS,
      ]);
      for (const name of BRAND_QUESTIONS) expect(question(faq, name)).toBeUndefined();
      await user.click(question(faq, 'When does the brand book open?'));
      expect(question(faq, 'When does the brand book open?').closest('details')).toHaveAttribute('open');
      expect(faq).toHaveTextContent('Soon, here on xomoni.com, with no date yet.');
      await user.click(question(faq, 'What is Xomoni?'));
      expect(faq).toHaveTextContent('The brand book opens soon, and the content help comes after it.');
    });

    it('marks the brand book’s privacy opening soon, and closes with an account and Sign in', () => {
      render(<HomePage brandBook={OFF} />);

      const brandCard = within(region(PRIVACY))
        .getByRole('heading', { level: 3, name: /^Your brand book/ })
        .closest('div')!;
      expect(brandCard).toHaveTextContent('Opening soon');
      const closing = region('Your brand book opens soon.');
      expect(closing).toHaveAttribute('id', 'start');
      expect(closing).toHaveTextContent('Create your account now, and start your brand book once it opens.');
      expect(within(closing).getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/signup');
      expect(within(closing).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    });
  });

  describe('with the brand book switched on', () => {
    it('leads to the brand book through sign-up, with See how it works beside it and how long it takes under them', () => {
      render(<HomePage brandBook={ON} />);

      expect(screen.getByRole('heading', { level: 1, name: H1 })).toBeInTheDocument();
      expect(hero()).toHaveTextContent('Xomoni helps you answer them, step by step');
      const get = within(hero()).getByRole('link', { name: 'Get your brand book' });
      expect(get).toHaveAttribute('href', SIGN_UP_TO_BRAND_BOOK);
      expect(get).toHaveAttribute('data-appearance', 'primary');
      expect(within(hero()).getByRole('link', { name: 'See how it works' })).toHaveAttribute('href', '#how');
      // The header's way in is Create your account (#687), leading to the same sign-up.
      expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Create your account' })).toHaveAttribute(
        'href',
        SIGN_UP_TO_BRAND_BOOK,
      );
      expect(within(hero()).queryByRole('link', { name: 'Create your account' })).not.toBeInTheDocument();
      expect(hero()).toHaveTextContent(
        'Four short tests and an interview, about 25 minutes, saved as you go. Content help is coming next.',
      );
      expect(hero()).not.toHaveTextContent('opens soon');
    });

    it('marks the book and the strategy available now, the rhythm still next with its coach available, the footprint on X today', () => {
      render(<HomePage brandBook={ON} />);

      expect(steps().map((step) => within(step).getByRole('heading', { level: 3 }).textContent)).toEqual([
        ...SERVICE_STEPS.map((step) => step.title),
        STEPS_GOAL.title,
      ]);
      expect(steps().map((step) => step.getAttribute('data-status'))).toEqual([
        'open',
        'open',
        'next',
        'x-today',
        null,
      ]);
      for (const step of steps().slice(0, 2)) expect(step).toHaveTextContent('Available now');
      expect(steps()[2]).toHaveTextContent('Coming next');
      expect(steps()[2]).toHaveTextContent(
        'The brand coach is available now: it answers questions about your brand, and nothing else.',
      );
      expect(steps()[3]).toHaveTextContent('Available on X today');
      SERVICE_STEPS.forEach((_step, i) => expect(steps()[i]).toHaveTextContent(`Step ${String(i + 1)}`));
      expect(chips(region(BOOK))).toEqual(['Available now']);
      expect(chips(region(STRATEGY))).toEqual(['Available now']);
      expect(chips(region(RHYTHM))).toEqual(['Coming next']);
    });

    it('shows what the brand book holds by the four layers, its two lines, the privacy link and the way in', () => {
      render(<HomePage brandBook={ON} />);

      const book = region(BOOK);
      expect(book).toHaveTextContent('Available now');
      expect(book).toHaveTextContent('It opens with a cover and your brand at a glance, then four parts');
      const layers = within(within(book).getByRole('region', { name: 'What your brand book holds' })).getAllByRole(
        'heading',
        { level: 3 },
      );
      expect(texts(layers)).toEqual(['Self', 'Substance', 'Position', 'Expression']);
      for (const layer of BRAND_BOOK_CONTENTS.layers) {
        expect(book).toHaveTextContent(layer.question);
        for (const title of layer.sections) expect(within(book).getByText(title)).toBeInTheDocument();
      }
      expect(book).toHaveTextContent('Brand insight, not a diagnosis. For people 18 and over.');
      expect(book).toHaveTextContent(
        'Your answers are kept on Xomoni’s server. Only Xomoni’s technical and support team can view them, to support you and develop the product, and every view is logged. We never sell them or share them with any other company or organisation, unless a court order requires it. They are sent to our AI processor, Z.ai, to write your results. Download or delete them at any time.',
      );
      expect(within(book).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
        'href',
        '/privacy#brand-book',
      );
      expect(within(book).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
        'href',
        SIGN_UP_TO_BRAND_BOOK,
      );
    });

    it('adds the brand book’s seven questions after who Xomoni is for, each answered when opened and closed again', async () => {
      const user = userEvent.setup();
      render(<HomePage brandBook={ON} />);

      const faq = region(FAQ_HEADING);
      expect(questions(faq).map((q) => q.textContent)).toEqual([
        'What is Xomoni?',
        'Who is Xomoni for?',
        ...BRAND_QUESTIONS,
        ...X_QUESTIONS,
      ]);
      expect(question(faq, 'When does the brand book open?')).toBeUndefined();
      for (const { q, a } of faqFor(ON)) {
        const fold = question(faq, q).closest('details')!;
        expect(fold).not.toHaveAttribute('open');
        await user.click(question(faq, q));
        expect(fold).toHaveAttribute('open');
        expect(fold).toHaveTextContent(a);
      }
      const first = question(faq, 'What is the brand book?');
      await user.click(first);
      expect(first.closest('details')).not.toHaveAttribute('open');
      expect(within(faq).getByText(faqFor(ON)[3]!.a)).toBeInTheDocument();
    });

    it('answers the brand book’s questions plainly: non-clinical, who sees it, which AI, and no X or LinkedIn needed', async () => {
      const user = userEvent.setup();
      render(<HomePage brandBook={ON} />);

      const faq = region(FAQ_HEADING);
      const open = (name: string) => user.click(question(faq, name));
      await open('Is it a psychological test?');
      expect(faq).toHaveTextContent('No. Your results are brand insight, never a diagnosis');
      expect(faq).toHaveTextContent('public, non-clinical instruments, such as the IPIP Big Five');
      expect(faq).toHaveTextContent('They are for people 18 and over.');
      await open('Who can see my answers?');
      expect(faq).toHaveTextContent('Every view of theirs is logged.');
      await open('Which AI writes it, and where does my data go?');
      expect(faq).toHaveTextContent('sent to Z.ai, our AI processor, to write your results');
      expect(faq).toHaveTextContent('Z.ai processes them in Singapore');
      expect(within(faq).getByRole('link', { name: 'How your brand data is kept' })).toHaveAttribute(
        'href',
        '/privacy#brand-book',
      );
      await open('Do I need the extension, or my X or LinkedIn account?');
      expect(faq).toHaveTextContent('No. The brand book uses only what you tell Xomoni on xomoni.com');
      await open('How long does it take?');
      // The five tests off or a sample (#680): the four.
      expect(faq).toHaveTextContent('About 25 minutes for the four short tests');
    });

    it('closes with the brand book’s way in and Sign in', () => {
      render(<HomePage brandBook={ON} />);

      const closing = region('Start your brand book.');
      expect(within(closing).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
        'href',
        SIGN_UP_TO_BRAND_BOOK,
      );
      expect(within(closing).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
      expect(main()).not.toHaveTextContent('opens soon');
    });
  });

  describe('with the five tests on (BRAND_TESTS_V2=on, #680)', () => {
    it('counts five tests in the hero, the questions and the closing, never four, with the same look', async () => {
      const user = userEvent.setup();
      render(<HomePage brandBook={ON} fiveTests />);

      expect(hero()).toHaveTextContent(
        'Five tests and an interview, about 35 minutes, saved as you go. Content help is coming next.',
      );
      const faq = region(FAQ_HEADING);
      await user.click(question(faq, 'How long does it take?'));
      expect(faq).toHaveTextContent('About 35 minutes for the five tests at their basic level');
      expect(faq).toHaveTextContent('Each test also has an advanced level that goes deeper');
      expect(region('Start your brand book.')).toHaveTextContent(
        'Five tests and an interview, about 35 minutes in all',
      );
      expect(main()).not.toHaveTextContent(/four (short )?tests/i);
      expect(main()).not.toHaveTextContent('25 minutes');
    });

    it('keeps every section and question where it is: only the words change', () => {
      const { unmount } = render(<HomePage brandBook={ON} />);
      const four = { sections: sections().map((section) => section.id), questions: questions(region(FAQ_HEADING)) };
      const fourQuestions = four.questions.map((q) => q.textContent);
      unmount();
      render(<HomePage brandBook={ON} fiveTests />);
      expect(sections().map((section) => section.id)).toEqual(four.sections);
      expect(questions(region(FAQ_HEADING)).map((q) => q.textContent)).toEqual(fourQuestions);
    });

    it('says nothing of the tests while the brand book is off, whatever the five tests’ switch', () => {
      render(<HomePage brandBook={OFF} fiveTests />);
      expect(main()).not.toHaveTextContent(/(four|five) (short )?tests/i);
      expect(hero()).toHaveTextContent('Your brand book opens soon');
    });
  });

  describe.each([
    ['off', OFF],
    ['on', ON],
  ])('in both states (%s)', (_state, brandBook) => {
    it('keeps the extension, the screenshot and the risk out of the hero, and never says starting with X', () => {
      render(<HomePage brandBook={brandBook} />);

      expect(within(hero()).queryByRole('link', { name: 'Get the extension' })).not.toBeInTheDocument();
      expect(within(hero()).queryByRole('img')).not.toBeInTheDocument();
      expect(within(hero()).queryByRole('note')).not.toBeInTheDocument();
      expect(main()).not.toHaveTextContent(/starting with X/i);
      expect(main()).not.toHaveTextContent(/digital footprint manager/i);
    });

    it('keeps its headings in order: one h1, then no level skipped', () => {
      render(<HomePage brandBook={brandBook} />);

      const levels = [...main().querySelectorAll('h1, h2, h3, h4, h5, h6')].map((heading) =>
        Number(heading.tagName.slice(1)),
      );
      expect(levels.filter((level) => level === 1)).toHaveLength(1);
      expect(levels[0]).toBe(1);
      levels.slice(1).forEach((level, i) => expect(level).toBeLessThanOrEqual(levels[i]! + 1));
    });

    it('has the sections the header links to, by id, in the day’s order, and the old addresses', () => {
      render(<HomePage brandBook={brandBook} />);

      expect(region(HOW)).toHaveAttribute('id', 'how');
      expect(region(BOOK)).toHaveAttribute('id', 'brand-book');
      expect(region(STRATEGY)).toHaveAttribute('id', 'strategy');
      expect(region(RHYTHM)).toHaveAttribute('id', 'rhythm');
      expect(region(FOOTPRINT)).toHaveAttribute('id', 'footprint');
      expect(region(VALUES)).toHaveAttribute('id', 'values');
      expect(region(PRIVACY)).toHaveAttribute('id', 'privacy');
      expect(region(FAQ_HEADING)).toHaveAttribute('id', 'faq');
      // Every section a header link or a step's card points at is on the page.
      for (const href of ['#how', '#brand-book', '#strategy', '#rhythm', '#footprint', '#values', '#privacy'])
        expect(document.getElementById(href.slice(1)), href).not.toBeNull();
      for (const link of within(region(HOW)).getAllByRole('link'))
        expect(document.getElementById(link.getAttribute('href')!.slice(1))).not.toBeNull();
      // Links from before the redesign still land on what took their place.
      expect(region(HOW).contains(document.getElementById('brand'))).toBe(true);
      for (const id of ['tools', 'what', 'places', 'safety'])
        expect(region(FOOTPRINT).contains(document.getElementById(id)), id).toBe(true);
      // The hero comes first, named by its heading (#571), then the sections.
      expect(sections()[0]).toBe(hero());
      expect(sections()[0]).toHaveAccessibleName(H1);
      expect(
        sections()
          .slice(1)
          .map((section) => section.id),
      ).toEqual(['how', 'brand-book', 'strategy', 'rhythm', 'footprint', 'values', 'privacy', 'faq', 'start']);
    });

    it('names its lists and scrolling rows, so a screen reader announces what each holds', () => {
      render(<HomePage brandBook={brandBook} />);

      for (const name of [
        'How Xomoni works, step by step',
        'In your plan',
        'An example week: posts on Tuesday, Thursday and Friday',
        'Tools',
        'Stays on your computer',
        'Synced when you sign in',
        'Your brand book',
      ])
        expect(screen.getByRole('list', { name })).toBeInTheDocument();
      // In the folds, open or closed.
      for (const name of ['How Xomoni works on X', 'On X, Xomoni always', 'On X, Xomoni never', 'Default pace on X'])
        expect(main().querySelector(`[aria-label="${name}"]`)?.tagName, name).toMatch(/^(UL|OL)$/);
      for (const name of ['What your brand book holds', 'An example week of posts']) {
        const row = screen.getByRole('region', { name });
        // A keyboard can scroll it on a phone.
        expect(row).toHaveAttribute('tabindex', '0');
      }
      for (const link of within(main()).getAllByRole('link')) expect(link).toHaveAccessibleName();
    });

    it('shows the tools for LinkedIn and X: what works on X today, and LinkedIn and replying only as coming', () => {
      render(<HomePage brandBook={brandBook} />);

      const tools = within(within(region(FOOTPRINT)).getByRole('list', { name: 'Tools' })).getAllByRole('listitem');
      expect(tools.map((tool) => within(tool).getByRole('heading', { level: 3 }).textContent)).toEqual(
        TOOLS.map((tool) => tool.title),
      );
      TOOLS.forEach((tool, i) => {
        expect(tools[i]).toHaveAttribute('data-status', tool.status);
        expect(tools[i]).toHaveTextContent(TOOL_STATUS_LABEL[tool.status]);
        expect(tools[i]).toHaveTextContent(tool.body);
        // Nothing to start from a tool's card: the one action is the install button below them.
        expect(within(tools[i]!).queryByRole('link')).not.toBeInTheDocument();
        expect(within(tools[i]!).queryByRole('button')).not.toBeInTheDocument();
      });
      const linkedin = tools[TOOLS.findIndex((tool) => tool.id === 'linkedin')]!;
      expect(linkedin).toHaveTextContent('Coming');
      expect(linkedin).not.toHaveTextContent('Available');
      expect(region(FOOTPRINT)).toHaveTextContent(
        'not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn Corporation.',
      );
    });

    it('keeps everything about X in the footprint: how it works there, its safety rules, its pace and the risk', () => {
      render(<HomePage brandBook={brandBook} />);

      const footprint = region(FOOTPRINT);
      const [how, safety] = [...footprint.querySelectorAll('details')] as HTMLElement[];
      expect(how!.querySelector('summary')).toHaveTextContent('How it works on X');
      expect(texts([...how!.querySelectorAll('[aria-label="How Xomoni works on X"] > li')] as HTMLElement[])).toEqual(
        X_STEPS.map((step) => `${step.title} ${step.body}`),
      );
      expect(how).toHaveTextContent('only after you type DELETE');
      expect(how).toHaveTextContent('xomoni.com shows and plans, but can’t start or approve a deletion');
      expect(safety).toHaveAttribute('id', 'safety');
      expect(safety!.querySelector('summary')).toHaveTextContent('Safety on X');
      const items = (name: string) =>
        texts([...safety!.querySelectorAll(`[aria-label="${name}"] > li`)] as HTMLElement[]);
      expect(items('On X, Xomoni always')).toEqual(ALWAYS);
      expect(items('On X, Xomoni never')).toEqual(NEVER);
      const pace = safety!.querySelector('[aria-label="Default pace on X"]')!;
      for (const { value, label } of LIMITS) {
        expect(pace).toHaveTextContent(value);
        expect(pace).toHaveTextContent(label);
      }
      const risk = within(footprint).getByRole('note', { name: 'The risk' });
      expect(risk).toHaveTextContent(RISK_LINE);
      expect(within(risk).getByRole('link', { name: 'Read the risks' })).toHaveAttribute('href', '/risks');
    });

    it('never claims Xomoni follows X’s rules: it stays within the limits, and says X’s rules forbid automation', () => {
      const { container } = render(<HomePage brandBook={brandBook} />);

      const text = container.textContent;
      expect(text).not.toMatch(/within (X’s|each platform’s) rules/i);
      expect(text).not.toMatch(/follows X’s rules|allowed by X/i);
      expect(text).toContain('within each platform’s limits');
      expect(text).toContain('X’s rules forbid automating its website');
    });

    it('tells privacy for both: X’s data on the computer, the brand book’s on Xomoni’s server, with both policies linked', () => {
      render(<HomePage brandBook={brandBook} />);

      const privacy = region(PRIVACY);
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

    it('names no price and no plan anywhere on the page itself: only the site’s menu links Pricing (#687)', () => {
      render(<HomePage brandBook={brandBook} />);

      expect(main().textContent).not.toMatch(/[$€£]|\bprices?\b|\bpricing\b|\bPlus\b|\bPro\b|subscription|per month/i);
      expect([...main().querySelectorAll('a')].map((a) => a.getAttribute('href'))).not.toContain('/pricing');
    });

    it('shows no platform’s logo: the dashboard is the page’s only picture, and no X glyph stands in for one', () => {
      const { container } = render(<HomePage brandBook={brandBook} />);

      expect(within(main()).getAllByRole('img')).toHaveLength(1);
      expect(main().querySelectorAll('img')).toHaveLength(1);
      expect(container.textContent).not.toContain('𝕏');
    });

    it('gives every id on the page once: the hero’s, the steps’ and the story’s paint never collide', () => {
      const { container } = render(<HomePage brandBook={brandBook} />);

      const ids = [...container.querySelectorAll('[id]')].map((element) => element.id);
      expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
      const used = [...new Set([...container.innerHTML.matchAll(/url\(#([\w-]+)\)/g)].map((m) => m[1]))];
      for (const id of used) expect(ids, `url(#${id!})`).toContain(id);
    });

    it('sits between the site header and footer', async () => {
      render(<HomePage brandBook={brandBook} />);

      expect(await within(screen.getByRole('banner')).findByRole('link', { name: 'Sign in' })).toHaveAttribute(
        'href',
        '/login',
      );
      expect(screen.getByRole('contentinfo')).toHaveTextContent('Not affiliated with X Corp.');
    });
  });

  it('renders the story below How it works on its own, in order, with no h1 of its own', () => {
    render(<HomeStory brandBook={ON} />);

    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
    expect(
      screen
        .getAllByRole('region')
        .filter((section) => section.tagName === 'SECTION')
        .map((section) => section.id),
    ).toEqual(['brand-book', 'strategy', 'rhythm', 'footprint', 'values', 'privacy', 'faq', 'start']);
  });

  it('shows the dashboard folded in the footprint’s How it works on X, in the visitor’s color scheme, loaded only when it comes into view', () => {
    const { container } = render(<HomePage brandBook={OFF} />);

    const image = within(region(FOOTPRINT)).getByRole('img', {
      name: /^Xomoni’s Home for an X account: a paused job/,
    });
    expect(image).toHaveAttribute('src', expect.stringContaining('overview.png'));
    expect(image).toHaveAttribute('width', '1440');
    expect(image).toHaveAttribute('height', '1000');
    // Below the fold since #548, so it waits until the visitor scrolls near it.
    expect(image).toHaveAttribute('loading', 'lazy');
    const dark = container.querySelector('picture > source:not([media*="max-width"])');
    expect(dark).toHaveAttribute('media', '(prefers-color-scheme: dark)');
    expect(dark?.getAttribute('srcset')).toContain('overview-dark.png');
  });

  it('shows a narrower part of the dashboard on a phone, where the whole one can’t be read, in both schemes (#243)', () => {
    const { container } = render(<HomePage brandBook={OFF} />);

    const sources = [...container.querySelectorAll('picture > source')];
    // The first source that matches wins, so the phone's come before the computer's dark one.
    expect(sources.map((source) => source.getAttribute('media'))).toEqual([
      '(max-width: 639px) and (prefers-color-scheme: dark)',
      '(max-width: 639px)',
      '(prefers-color-scheme: dark)',
    ]);
    expect(sources[0]?.getAttribute('srcset')).toContain('overview-narrow-dark.png');
    expect(sources[1]?.getAttribute('srcset')).toContain('overview-narrow.png');
    for (const narrow of sources.slice(0, 2)) {
      expect(narrow).toHaveAttribute('width', '920');
      expect(narrow).toHaveAttribute('height', '1160');
    }
  });

  it('leads its one install button to /install, with today’s words, while no store lists Xomoni', () => {
    render(<HomePage brandBook={ON} />);

    const installs = within(main()).getAllByRole('link', { name: 'Get the extension' });
    expect(installs).toHaveLength(1);
    expect(region(FOOTPRINT).contains(installs[0]!)).toBe(true);
    expect(installs[0]).toHaveAttribute('href', INSTALL_URL);
    expect(installs[0]).toHaveAttribute('data-appearance', 'primary');
    expect(installs[0]).toHaveAttribute('data-size', 'large');
    expect(main()).toHaveTextContent('For Chrome, Edge and Brave on desktop. Chrome Web Store listing coming soon.');
    expect(within(main()).queryByRole('link', { name: /^(Add to Chrome|Get it for Edge)$/ })).not.toBeInTheDocument();
  });

  it('offers the store’s own button for the visitor’s browser once a store lists Xomoni, and says where from', () => {
    configured.listings = { chrome: CHROME_STORE, edge: EDGE_STORE };
    Object.defineProperty(window.navigator, 'userAgent', { value: EDGE_UA, configurable: true });
    render(<HomePage brandBook={ON} />);

    const add = within(region(FOOTPRINT)).getByRole('link', { name: 'Get it for Edge' });
    expect(add).toHaveAttribute('href', EDGE_STORE);
    expect(within(main()).getAllByRole('link', { name: 'Get it for Edge' })).toHaveLength(1);
    expect(within(main()).queryByRole('link', { name: 'Get the extension' })).not.toBeInTheDocument();
    expect(main()).toHaveTextContent(
      'For Chrome, Edge and Brave on desktop, from the Chrome Web Store or Edge Add-ons.',
    );
    expect(main()).not.toHaveTextContent('listing coming soon');
  });

  it('renders the Chrome Web Store’s button on the server, and Edge’s once hydrated in Edge, with no mismatch', async () => {
    configured.listings = { chrome: CHROME_STORE, edge: EDGE_STORE };
    Object.defineProperty(window.navigator, 'userAgent', { value: EDGE_UA, configurable: true });
    const html = renderToString(<HomePage brandBook={ON} />);
    expect(html).toContain(CHROME_STORE);
    expect(html).not.toContain(EDGE_STORE);
    expect(html).toContain('href="/signup?next=%2Fstart"');

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <HomePage brandBook={ON} />, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    expect(within(container).getAllByRole('link', { name: 'Get it for Edge' })).toHaveLength(1);
    container.remove();
  });

  it('renders the page with the switch off on the server, as the browser hydrates it, with no mismatch', async () => {
    const html = renderToString(<HomePage brandBook={OFF} />);
    expect(html).toContain('Create your account');
    expect(html).not.toContain('Get your brand book');

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <HomePage brandBook={OFF} />, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    container.remove();
  });

  it('offers nothing to send on a computer', () => {
    render(<HomePage brandBook={ON} />);
    expect(screen.queryByRole('button', { name: 'Send to my computer' })).not.toBeInTheDocument();
  });

  it('on a phone, offers to send the install guide to the computer instead of installing, with the tools', async () => {
    Object.defineProperty(window.navigator, 'userAgent', { value: IPHONE, configurable: true });
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(window.navigator, 'share', { value: share, configurable: true });
    render(<HomePage brandBook={ON} />);

    expect(within(main()).queryByRole('link', { name: 'Get the extension' })).not.toBeInTheDocument();
    const send = within(region(FOOTPRINT)).getByRole('button', { name: 'Send to my computer' });
    expect(within(main()).getAllByRole('button', { name: 'Send to my computer' })).toEqual([send]);
    // The brand book's way in is the same on a phone: it needs no extension.
    expect(within(hero()).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
      'href',
      SIGN_UP_TO_BRAND_BOOK,
    );

    await userEvent.click(send);
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: INSTALL_PAGE_URL }));
  });

  it('on a phone, sends the install guide even once a store lists Xomoni: the server’s store button gives way, with no mismatch', async () => {
    configured.listings = { chrome: CHROME_STORE, edge: EDGE_STORE };
    Object.defineProperty(window.navigator, 'userAgent', { value: IPHONE, configurable: true });
    const html = renderToString(<HomePage brandBook={ON} />);
    // The server can't tell a phone: it renders the computer's button, the Chrome Web Store's while the browser is
    // unknown.
    expect(html).toContain(CHROME_STORE);
    expect(html).not.toContain('Send to my computer');

    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.append(container);
    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <HomePage brandBook={ON} />, { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    const page = within(container).getByRole('main');
    expect(within(page).getAllByRole('button', { name: 'Send to my computer' })).toHaveLength(1);
    const install = within(page).queryByRole('link', { name: /^(Add to Chrome|Get it for Edge|Get the extension)$/ });
    expect(install).not.toBeInTheDocument();
    container.remove();
  });
});
