import { describe, expect, it } from 'vitest';
import {
  PRODUCT_TITLE,
  SERVICE_STATUS_LABEL,
  SERVICE_STEPS,
  homeDescription,
  partText,
  statusOf,
  type ServiceStep,
} from './home';

const step = (id: string): ServiceStep => SERVICE_STEPS.find((s) => s.id === id)!;
// What a step must never say in its own words: its chip says where it stands, and a date is never promised.
const CLAIMS = /\b(today|now|available|live|already)\b/i;
const DATES =
  /\b(20\d\d|january|february|march|april|may|june|july|august|september|october|november|december|q[1-4]|weeks?|months?)\b/i;

describe('the home page’s product (#548)', () => {
  it('keeps the product’s title', () => {
    expect(PRODUCT_TITLE).toBe('Your Brand Management System');
  });

  it('tells the service in four steps, in order', () => {
    expect(SERVICE_STEPS.map((s) => s.title)).toEqual(['Discover', 'Design', 'Plan', 'Grow']);
    expect(new Set(SERVICE_STEPS.map((s) => s.id)).size).toBe(SERVICE_STEPS.length);
  });

  it('opens the first three steps with the brand book, and the content help only after it', () => {
    expect(SERVICE_STEPS.map((s) => s.opens)).toEqual([
      'with-brand-book',
      'with-brand-book',
      'with-brand-book',
      'later',
    ]);
    expect(step('grow').body).toContain('Step-by-step help to create content in line with your brand book');
  });

  it('marks a step open only while the switch is on, and what comes after the brand book as next either way', () => {
    expect(statusOf('with-brand-book', true)).toBe('open');
    expect(statusOf('with-brand-book', false)).toBe('soon');
    expect(statusOf('later', true)).toBe('next');
    expect(statusOf('later', false)).toBe('next');
    expect(SERVICE_STATUS_LABEL).toEqual({ open: 'Available now', soon: 'Opening soon', next: 'Coming next' });
  });

  it('says the coach is available only while the switch is on, and that it keeps to the person’s brand', () => {
    const coach = step('grow').part!;
    expect(coach.opens).toBe('with-brand-book');
    expect(partText(coach, true)).toBe(
      'The brand coach is available now: it answers questions about your brand, and nothing else.',
    );
    expect(partText(coach, false)).toBe('The brand coach opens with your brand book.');
    expect(partText(coach, false)).not.toMatch(CLAIMS);
  });

  it('claims nothing in a step’s own words, and promises no date', () => {
    for (const s of SERVICE_STEPS) {
      expect(s.body).not.toMatch(CLAIMS);
      expect(s.body).not.toMatch(DATES);
    }
  });

  it('names what the book really holds: its twenty sections, its analyses, its versions and its PDF', () => {
    expect(step('discover').body).toContain('Four short tests, about 25 minutes and saved as you go');
    expect(step('discover').body).toContain('an interview with Xomoni’s brand AI');
    expect(step('design').body).toContain('Your archetype, personality and professional analyses');
    expect(step('design').body).toContain('a professional 20-section brand book you can edit');
    expect(step('plan').body).toContain('Content pillars, key messages, bios and a 90-day starter plan');
    expect(step('plan').body).toContain('download it as a PDF');
  });

  it('promises the person’s approval before anything is posted', () => {
    expect(step('grow').body).toContain('Nothing is posted without your approval.');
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
  });
});
