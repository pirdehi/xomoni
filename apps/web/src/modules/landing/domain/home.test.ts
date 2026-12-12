import { describe, expect, it } from 'vitest';
import {
  PRODUCT_TITLE,
  SERVICE_STATUS_LABEL,
  SERVICE_STEPS,
  STEPS_GOAL,
  homeDescription,
  partText,
  statusOf,
  stepById,
  type ServiceStep,
} from './home';

// What a step must never say in its own words: its chip says where it stands, and a date is never promised.
const CLAIMS = /\b(today|now|available|live|already)\b/i;
const DATES =
  /\b(20\d\d|january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|weeks?|months?)\b/i;

describe('the home page’s product (#548, the redesign of 2026-12-05)', () => {
  it('keeps the product’s title', () => {
    expect(PRODUCT_TITLE).toBe('Your Brand Management System');
  });

  it('tells the service in four steps, in the founder’s order, each id the id of its chapter', () => {
    expect(SERVICE_STEPS.map((s) => s.id)).toEqual(['brand-book', 'strategy', 'rhythm', 'footprint']);
    expect(SERVICE_STEPS.map((s) => s.title)).toEqual([
      'Your brand book',
      'Your plan',
      'Your publishing rhythm',
      'Your digital footprint',
    ]);
    expect(new Set(SERVICE_STEPS.map((s) => s.id)).size).toBe(SERVICE_STEPS.length);
  });

  it('opens the brand book and the strategy with the brand book, the rhythm after it, and the footprint on X today', () => {
    expect(SERVICE_STEPS.map((s) => s.opens)).toEqual(['with-brand-book', 'with-brand-book', 'later', 'x-today']);
  });

  it('opens what comes with the five tests only while the brand book and the five tests are both on (#688)', () => {
    expect(statusOf('with-five-tests', true, true)).toBe('open');
    expect(statusOf('with-five-tests', true, false)).toBe('soon');
    expect(statusOf('with-five-tests', true)).toBe('soon');
    expect(statusOf('with-five-tests', false, true)).toBe('soon');
    expect(statusOf('with-five-tests', false, false)).toBe('soon');
    // The five tests' switch changes nothing else.
    for (const opens of ['with-brand-book', 'later', 'x-today'] as const)
      for (const book of [true, false]) expect(statusOf(opens, book, true)).toBe(statusOf(opens, book, false));
  });

  it('marks a step open only while the switch is on, the rhythm next either way, and the footprint on X today', () => {
    expect(statusOf('with-brand-book', true)).toBe('open');
    expect(statusOf('with-brand-book', false)).toBe('soon');
    expect(statusOf('later', true)).toBe('next');
    expect(statusOf('later', false)).toBe('next');
    expect(statusOf('x-today', true)).toBe('x-today');
    expect(statusOf('x-today', false)).toBe('x-today');
    expect(SERVICE_STATUS_LABEL).toEqual({
      open: 'Available now',
      soon: 'Opening soon',
      next: 'Coming next',
      'x-today': 'Available on X today',
    });
  });

  it('with the switch off, says no step is available now: only the footprint works, and on X', () => {
    const off = SERVICE_STEPS.map((s) => statusOf(s.opens, false));
    expect(off).toEqual(['soon', 'soon', 'next', 'x-today']);
    expect(off).not.toContain('open');
    expect(SERVICE_STEPS.map((s) => statusOf(s.opens, true))).toEqual(['open', 'open', 'next', 'x-today']);
  });

  it('finds each step by its id, and fails loudly for an id it doesn’t know', () => {
    for (const s of SERVICE_STEPS) expect(stepById(s.id)).toBe(s);
    expect(() => stepById('grow' as ServiceStep['id'])).toThrow('No step grow');
  });

  it('says the coach is available only while the switch is on, and that it keeps to the person’s brand', () => {
    const coach = stepById('rhythm').part!;
    expect(coach.opens).toBe('with-brand-book');
    expect(partText(coach, true)).toBe(
      'The brand coach is available now: it answers questions about your brand, and nothing else.',
    );
    expect(partText(coach, false)).toBe('The brand coach opens with your brand book.');
    expect(partText(coach, false)).not.toMatch(CLAIMS);
    // Only the rhythm has a part of its own.
    expect(SERVICE_STEPS.filter((s) => s.part).map((s) => s.id)).toEqual(['rhythm']);
  });

  it('claims nothing in a step’s own words or the goal’s, and promises no date', () => {
    for (const text of [...SERVICE_STEPS.map((s) => s.body), STEPS_GOAL.title, STEPS_GOAL.body]) {
      // "who you are now" is about the person, not about what is open; "week by week" is a rhythm, not a date.
      expect(text.replace('who you are now', 'who you are')).not.toMatch(CLAIMS);
      expect(text.replace('week by week', 'regularly')).not.toMatch(DATES);
    }
  });

  it('names what each step really holds', () => {
    expect(stepById('brand-book').body).toContain('in 20 sections you can edit');
    expect(stepById('strategy').body).toContain('content pillars, key messages, bios and a 90-day starter plan');
    expect(stepById('rhythm').body).toContain('week by week on LinkedIn and X');
    expect(stepById('footprint').body).toContain('from your own browser');
  });

  it('promises the person’s approval before anything is posted', () => {
    expect(stepById('rhythm').body).toContain('Nothing is posted without your approval.');
  });

  it('leads the steps to the person’s values, with no status of its own', () => {
    expect(STEPS_GOAL).toEqual({
      title: 'Your values, in the world',
      body: 'The value you bring, reaching the people it can help.',
    });
    expect(STEPS_GOAL).not.toHaveProperty('opens');
  });

  it('describes the home page brand first in both states, the brand book as open only while it is', () => {
    const on = homeDescription(true);
    const off = homeDescription(false);
    for (const text of [on, off]) {
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).not.toMatch(/starting with X/i);
      expect(text).toMatch(/personal brand/);
    }
    expect(on).toContain('20-section brand book');
    expect(off).toContain('Your brand book opens soon');
    expect(off).not.toContain('20-section');
    // The five tests' switch (#680): five while it is on, the four else, and nothing of them while the book is off.
    const five = homeDescription(true, true);
    expect(five.length).toBeLessThanOrEqual(160);
    expect(five).toContain('five tests and an interview');
    expect(five).not.toMatch(/four/);
    expect(on).toContain('four short tests');
    expect(homeDescription(false, true)).toBe(off);
  });
});
