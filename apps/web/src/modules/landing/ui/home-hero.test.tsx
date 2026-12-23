// @vitest-environment happy-dom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HERO_QUESTIONS, HERO_QUESTIONS_TEXT, QUESTION_PERIOD } from '../domain/hero';
import { heroActions, homeActions } from './actions';
import { HERO_FONT_CLASSES } from './hero-fonts';
import { MotionToggle, QuestionCycle } from './hero-motion';
import { HomeHero } from './home-hero';
import css from './home-hero.module.css';
import { isBrandPath } from '@/modules/brand/domain/routes';

/** Whether a link leads into the brand book's pages, at the site's top level since #765 (`/cloud`, `/start`, …). */
const leadsToBrandPage = (href: string | null) => isBrandPath((href ?? '').split(/[?#]/)[0] ?? '');

const ON = true;
const OFF = false;
const SIGN_UP_TO_BRAND_BOOK = '/signup?next=%2Fstart';
const LEAD_ON =
  'Every personal brand begins with these four questions. Xomoni helps you answer them, step by step: short tests, a conversation with our brand AI, and a 20-section brand book that becomes your compass.';
const LEAD_OFF =
  'Every personal brand begins with these four questions. Xomoni’s brand book will help you answer them, step by step: short tests, a conversation with our brand AI, and a 20-section brand book that becomes your compass.';

/** One animation the hero started, as the fake Web Animations API recorded it. */
interface Played {
  target: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  state: 'running' | 'finished' | 'cancelled';
}

/** A Web Animations API that records what the hero plays, and what it finishes or cancels. */
function fakeAnimations() {
  const played: Played[] = [];
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const entry: Played = { target: this, keyframes, options, state: 'running' };
      played.push(entry);
      return {
        finish: () => (entry.state = 'finished'),
        cancel: () => (entry.state = 'cancelled'),
      };
    },
  });
  return played;
}

/** An IntersectionObserver the test drives, telling the hero whether it is on screen. */
function fakeObserver() {
  const callbacks: IntersectionObserverCallback[] = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        callbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
  return (isIntersecting: boolean) =>
    act(() => {
      for (const callback of callbacks)
        callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
    });
}

/** Whether the system asks for reduced motion, as `matchMedia` answers. */
function reducedMotion(reduce: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduce && query === '(prefers-reduced-motion: reduce)',
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

const hero = () => document.querySelector<HTMLElement>('[data-hero]')!;
const shown = () =>
  [...hero().querySelectorAll('[data-question][data-shown]')].filter((element) => element.tagName === 'SPAN');
const advance = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
const toggle = () => screen.getByRole('button', { name: 'Pause motion' });

beforeEach(() => {
  reducedMotion(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(Element.prototype, 'animate');
  Reflect.deleteProperty(document, 'visibilityState');
});

describe('HomeHero (#571)', () => {
  describe('with the brand book switched on', () => {
    it('asks the four questions, says Xomoni helps answer them, and leads to the brand book', () => {
      render(<HomeHero brandBook={ON} />);

      expect(hero()).toHaveTextContent('Personal branding · Your brand book first');
      expect(screen.getByRole('heading', { level: 1, name: HERO_QUESTIONS_TEXT })).toBeInTheDocument();
      expect(hero()).toHaveTextContent(LEAD_ON);
      const get = screen.getByRole('link', { name: 'Get your brand book' });
      expect(get).toHaveAttribute('href', SIGN_UP_TO_BRAND_BOOK);
      expect(get).toHaveAttribute('data-appearance', 'primary');
      const how = screen.getByRole('link', { name: 'See how it works' });
      expect(how).toHaveAttribute('href', '#how');
      expect(how).toHaveAttribute('data-appearance', 'secondary');
      expect(hero()).toHaveTextContent(homeActions(ON).note);
      expect(hero()).not.toHaveTextContent('opens soon');
      // Sign in is the header's; the hero has only its two calls to action.
      expect(screen.getAllByRole('link')).toHaveLength(2);
    });
  });

  describe('with the brand book switched off', () => {
    it('says the brand book will help, offers an account, and says it opens soon', () => {
      render(<HomeHero brandBook={OFF} />);

      expect(screen.getByRole('heading', { level: 1, name: HERO_QUESTIONS_TEXT })).toBeInTheDocument();
      expect(hero()).toHaveTextContent(LEAD_OFF);
      expect(hero()).not.toHaveTextContent('Xomoni helps you answer them');
      const create = screen.getByRole('link', { name: 'Create your account' });
      expect(create).toHaveAttribute('href', '/signup');
      expect(create).toHaveAttribute('data-appearance', 'primary');
      expect(screen.getByRole('link', { name: 'See how it works' })).toHaveAttribute('href', '#how');
      expect(hero()).toHaveTextContent('Your brand book opens soon, and the content help comes after it.');
      expect(screen.queryByRole('link', { name: 'Get your brand book' })).not.toBeInTheDocument();
      for (const link of screen.getAllByRole('link')) {
        expect(leadsToBrandPage(link.getAttribute('href'))).toBe(false);
        expect(link.getAttribute('href')).not.toContain('next=');
      }
    });
  });

  it('offers the calls to action the hero’s and the header’s way in share', () => {
    expect(heroActions(ON)).toEqual({ ...homeActions(ON), secondary: { label: 'See how it works', href: '#how' } });
    expect(heroActions(OFF).primary).toEqual(homeActions(OFF).primary);
  });

  it.each([
    ['on', ON],
    ['off', OFF],
  ])(
    'holds the lead, the calls to action and the note on one card, the calls marked for the phone’s dock (%s)',
    (_state, brandBook) => {
      render(<HomeHero brandBook={brandBook} />);

      const cards = hero().querySelectorAll(`.${css.card!}`);
      expect(cards).toHaveLength(1);
      const card = cards[0]!;
      expect(card).toHaveTextContent(brandBook ? LEAD_ON : LEAD_OFF);
      expect(card).toHaveTextContent(homeActions(brandBook).note);
      const links = screen.getAllByRole('link');
      expect(links).toHaveLength(2);
      for (const link of links) {
        expect(card.contains(link)).toBe(true);
        // The dock steps aside while either is on screen, so the same button is never shown twice.
        expect(link).toHaveAttribute('data-dock-hide', '');
      }
      // The question is not on the card: it comes first, above the scene, on a phone.
      expect(card.querySelector('h1')).toBeNull();
      expect(hero().querySelectorAll('[data-dock-hide]')).toHaveLength(2);
    },
  );

  it('has one h1, read as the four questions once; the moving letters are hidden from screen readers', () => {
    render(<HomeHero brandBook={ON} />);

    const h1s = screen.getAllByRole('heading', { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveAccessibleName(HERO_QUESTIONS_TEXT);
    const moving = h1s[0]!.querySelector('[aria-hidden="true"]')!;
    expect(moving.querySelectorAll('[data-question]')).toHaveLength(4);
    // The section is named by the heading.
    expect(screen.getByRole('region', { name: HERO_QUESTIONS_TEXT })).toBe(hero());
  });

  it('shows the first question from the server, each in its upright and italic parts, the first underlined', () => {
    render(<HomeHero brandBook={ON} />);

    expect(shown().map((element) => element.getAttribute('data-question'))).toEqual(['self']);
    const questions = [...hero().querySelectorAll('h1 [data-question]')];
    expect(questions.map((q) => q.textContent)).toEqual(HERO_QUESTIONS.map((q) => q.text));
    expect(questions.map((q) => q.querySelector('em')?.textContent)).toEqual(HERO_QUESTIONS.map((q) => q.accent));
    expect(questions[0]!.querySelector('svg path')).toHaveAttribute('stroke', '#e8622c');
  });

  it('lists the four questions along the bottom, numbered with what answers each, hidden from screen readers', () => {
    render(<HomeHero brandBook={ON} />);

    const row = hero().querySelector('ol')!;
    expect(row).toHaveAttribute('aria-hidden', 'true');
    expect([...row.querySelectorAll('li')].map((li) => li.textContent)).toEqual([
      '01Who am I?Archetypes and personality',
      '02What’s my purpose?Goals and direction',
      '03What are my core values?What you stand for',
      '04What’s my legacy?Your story and the mark you leave',
    ]);
    expect(hero()).toHaveAttribute('data-current', '0');
  });

  it('keeps the scene from assistive technology and from the keyboard, and gives it its fonts and rhythm', () => {
    render(<HomeHero brandBook={ON} />);

    const scene = hero().querySelector('svg')!.closest('[aria-hidden="true"]')!;
    expect(scene.querySelectorAll('a, button, [tabindex]')).toHaveLength(0);
    for (const name of HERO_FONT_CLASSES.split(' ')) expect(hero()).toHaveClass(name);
    expect(hero().style.getPropertyValue('--period')).toBe(`${QUESTION_PERIOD}ms`);
  });

  it('puts the pause control first, so the keyboard reaches it before the words that move', async () => {
    render(<HomeHero brandBook={ON} />);

    await userEvent.tab();
    expect(toggle()).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole('link', { name: 'Get your brand book' })).toHaveFocus();
  });

  it('keeps the question cycle and its pause control inside the hero, which holds their state', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<MotionToggle />)).toThrow('belong inside <HeroMotion>');
    expect(() => render(<QuestionCycle />)).toThrow('belong inside <HeroMotion>');
    vi.mocked(console.error).mockRestore();
  });

  describe('its motion', () => {
    it('starts only once hydrated, so nothing moves before the page can stop it, with no mismatch', async () => {
      const html = renderToString(<HomeHero brandBook={ON} />);
      expect(html).not.toContain('data-motion');
      expect(html).toContain('data-current="0"');

      const container = document.createElement('div');
      container.innerHTML = html;
      document.body.append(container);
      const errors: unknown[] = [];
      await act(async () => {
        hydrateRoot(container, <HomeHero brandBook={ON} />, { onRecoverableError: (error) => errors.push(error) });
      });
      expect(errors).toEqual([]);
      expect(container.querySelector('[data-hero]')).toHaveAttribute('data-motion', 'running');
      container.remove();
    });

    it('turns to the next question every period: the one on show dissolves, a veil crosses, the next sharpens', () => {
      vi.useFakeTimers();
      const played = fakeAnimations();
      render(<HomeHero brandBook={ON} />);

      advance(QUESTION_PERIOD - 1);
      expect(played).toHaveLength(0);
      advance(1);
      expect(hero()).toHaveAttribute('data-current', '1');
      expect(shown().map((element) => element.getAttribute('data-question'))).toEqual(['purpose']);
      const [leave, veil, enter] = played;
      expect(leave!.target).toHaveAttribute('data-question', 'self');
      expect(leave!.keyframes[1]).toMatchObject({ opacity: 0, filter: 'blur(20px)' });
      expect(veil!.target).toHaveAttribute('data-veil');
      expect(enter!.target).toHaveAttribute('data-question', 'purpose');
      expect(enter!.keyframes[0]).toMatchObject({ opacity: 0, filter: 'blur(18px)', letterSpacing: '0.05em' });
      expect(enter!.options).toMatchObject({ duration: 2200, fill: 'both' });

      advance(QUESTION_PERIOD);
      expect(hero()).toHaveAttribute('data-current', '2');
      // The last turn's animations give way to this one's.
      expect(played.slice(0, 3).map((p) => p.state)).toEqual(['cancelled', 'cancelled', 'cancelled']);
      advance(QUESTION_PERIOD * 2);
      expect(hero()).toHaveAttribute('data-current', '0');
    });

    it('pauses with its button, pressed while paused, finishing the turn under way, and goes on where it stopped', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const played = fakeAnimations();
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      render(<HomeHero brandBook={ON} />);
      expect(toggle()).toHaveAttribute('aria-pressed', 'false');

      advance(QUESTION_PERIOD + 1000);
      expect(hero()).toHaveAttribute('data-current', '1');
      await user.click(toggle());
      expect(toggle()).toHaveAttribute('aria-pressed', 'true');
      expect(toggle()).toHaveAccessibleName('Pause motion');
      expect(hero()).toHaveAttribute('data-motion', 'paused');
      // Never left half dissolved.
      expect(played.map((p) => p.state)).toEqual(['finished', 'finished', 'finished']);

      advance(QUESTION_PERIOD * 3);
      expect(hero()).toHaveAttribute('data-current', '1');

      await user.click(toggle());
      expect(toggle()).toHaveAttribute('aria-pressed', 'false');
      expect(hero()).toHaveAttribute('data-motion', 'running');
      advance(QUESTION_PERIOD - 1000 - 50);
      expect(hero()).toHaveAttribute('data-current', '1');
      advance(100);
      expect(hero()).toHaveAttribute('data-current', '2');
    });

    it('toggles from the keyboard, with Space and with Enter', async () => {
      render(<HomeHero brandBook={ON} />);

      toggle().focus();
      await userEvent.keyboard(' ');
      expect(toggle()).toHaveAttribute('aria-pressed', 'true');
      await userEvent.keyboard('{Enter}');
      expect(toggle()).toHaveAttribute('aria-pressed', 'false');
    });

    it('stops while the hero is off screen, and goes on once it is back', () => {
      vi.useFakeTimers();
      const onScreen = fakeObserver();
      render(<HomeHero brandBook={ON} />);

      onScreen(false);
      expect(hero()).toHaveAttribute('data-motion', 'idle');
      advance(QUESTION_PERIOD * 2);
      expect(hero()).toHaveAttribute('data-current', '0');
      onScreen(true);
      expect(hero()).toHaveAttribute('data-motion', 'running');
      advance(QUESTION_PERIOD);
      expect(hero()).toHaveAttribute('data-current', '1');
    });

    it('stops in a hidden tab, and goes on once it is visible again', () => {
      vi.useFakeTimers();
      render(<HomeHero brandBook={ON} />);

      const visibility = (state: DocumentVisibilityState) =>
        act(() => {
          Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        });
      visibility('hidden');
      expect(hero()).toHaveAttribute('data-motion', 'idle');
      advance(QUESTION_PERIOD * 2);
      expect(hero()).toHaveAttribute('data-current', '0');
      visibility('visible');
      advance(QUESTION_PERIOD);
      expect(hero()).toHaveAttribute('data-current', '1');
    });

    it('under reduced motion, only cross-fades the questions: no blur, no movement and no veil', () => {
      vi.useFakeTimers();
      reducedMotion(true);
      const played = fakeAnimations();
      render(<HomeHero brandBook={ON} />);

      advance(QUESTION_PERIOD);
      expect(hero()).toHaveAttribute('data-current', '1');
      expect(played).toHaveLength(2);
      for (const { keyframes } of played)
        for (const frame of keyframes) expect(Object.keys(frame)).toEqual(['opacity']);
      expect(played.some((p) => p.target.hasAttribute('data-veil'))).toBe(false);
      // The control stays: the questions still change by themselves.
      expect(toggle()).toBeInTheDocument();
    });

    it('still changes the question where the browser has no Web Animations', () => {
      vi.useFakeTimers();
      render(<HomeHero brandBook={ON} />);

      advance(QUESTION_PERIOD);
      expect(shown().map((element) => element.getAttribute('data-question'))).toEqual(['purpose']);
      expect(within(hero()).getByRole('heading', { level: 1 })).toHaveAccessibleName(HERO_QUESTIONS_TEXT);
    });
  });
});
