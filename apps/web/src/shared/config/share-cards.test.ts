import { CONSENT_SECTIONS, CONSENT_TITLE } from '@xomoni/consent';
import { describe, expect, it } from 'vitest';
import { HERO_EYEBROW, HERO_QUESTIONS } from '@/modules/landing/domain/hero';
import { PRODUCT_TITLE } from '@/modules/landing/domain/home';
import { faqFor } from '@/modules/landing/ui/content';
import { SITE_CARD_ALT } from './page-metadata';
import { SHARE_CARDS, type ShareCardName } from './share-cards';

const NAMES = Object.keys(SHARE_CARDS) as ShareCardName[];

describe('the share cards’ words (#513)', () => {
  it('has a card for the home page and the four pages people share most', () => {
    expect(NAMES.sort()).toEqual(['home', 'install', 'privacy', 'risks', 'terms']);
  });

  it('tells the home page’s product in its headline, and is the site’s card', () => {
    const home = SHARE_CARDS.home;
    expect(`${home.headline} ${home.accent}`).toBe(PRODUCT_TITLE);
    expect(home.label).toBeUndefined();
    expect(home.alt).toBe(SITE_CARD_ALT);
  });

  it('asks the home page’s four questions, from its hero, with the brand book on or off', () => {
    const lines = SHARE_CARDS.home.subline.split('\n');
    expect(lines.join(' ')).toBe(HERO_QUESTIONS.map((question) => question.text).join(' '));
    // Two questions a line: never one question split across them.
    expect(lines).toEqual([
      `${HERO_QUESTIONS[0]!.text} ${HERO_QUESTIONS[1]!.text}`,
      `${HERO_QUESTIONS[2]!.text} ${HERO_QUESTIONS[3]!.text}`,
    ]);
  });

  it('says on the home card only what the home page says whatever the brand book’s switch', () => {
    const [first, second] = SHARE_CARDS.home.facts;
    expect(HERO_EYEBROW).toContain(first);
    for (const brandBookOn of [true, false]) {
      const free = faqFor(brandBookOn).find((question) => question.q === 'Is it free?');
      expect(free?.a.toLowerCase(), String(brandBookOn)).toContain(second!.toLowerCase());
    }
  });

  it('says on the risks card exactly what /risks and the extension say before a first job', () => {
    expect(`${SHARE_CARDS.risks.headline} ${SHARE_CARDS.risks.accent}`).toBe(CONSENT_TITLE);
    const titles = CONSENT_SECTIONS.map((section) => section.title.toLowerCase());
    for (const fact of SHARE_CARDS.risks.facts)
      expect(
        titles.some((title) => title.includes(fact.toLowerCase())),
        fact,
      ).toBe(true);
  });

  it('labels every other card with its page’s name', () => {
    expect(NAMES.filter((name) => name !== 'home').map((name) => SHARE_CARDS[name].label)).toEqual(
      expect.arrayContaining(['Install', 'Risks', 'Privacy Policy', 'Terms of Use']),
    );
  });

  it('keeps each headline line short enough to fit the middle square at its size', () => {
    for (const name of NAMES) {
      const { headline, accent } = SHARE_CARDS[name];
      expect(headline.length, name).toBeLessThanOrEqual(21);
      expect(accent.length, name).toBeLessThanOrEqual(21);
    }
  });

  it('breaks each subline into one or two lines that fit the middle square, with no word alone on a line', () => {
    for (const name of NAMES) {
      const lines = SHARE_CARDS[name].subline.split('\n');
      expect(lines.length, name).toBeGreaterThanOrEqual(1);
      expect(lines.length, name).toBeLessThanOrEqual(2);
      for (const line of lines) {
        expect(line.length, `${name}: ${line}`).toBeLessThanOrEqual(42);
        expect(line.trim().split(/\s+/).length, `${name}: ${line}`).toBeGreaterThan(1);
        expect(line, name).toBe(line.trim());
      }
    }
  });

  it('gives each card one to three short facts, which fit side by side in the middle square', () => {
    for (const name of NAMES) {
      const { facts } = SHARE_CARDS[name];
      expect(facts.length, name).toBeGreaterThanOrEqual(1);
      expect(facts.length, name).toBeLessThanOrEqual(3);
      // Each chip's padding takes about four letters' room.
      expect(facts.join('').length + 4 * facts.length, name).toBeLessThanOrEqual(56);
      expect(new Set(facts).size, name).toBe(facts.length);
    }
  });

  it('describes every card in its alt text, naming Xomoni and saying what the card says', () => {
    for (const name of NAMES) {
      const card = SHARE_CARDS[name];
      const alt = card.alt.toLowerCase();
      expect(card.alt, name).toMatch(/^Xomoni/);
      expect(alt, name).toContain(card.accent.toLowerCase());
      if (card.label !== undefined) expect(card.alt, name).toContain(card.label);
      for (const fact of card.facts) expect(alt, `${name}: ${fact}`).toContain(fact.toLowerCase());
    }
  });

  it('claims nothing that isn’t available today: no planned place, no price, no date', () => {
    for (const name of NAMES) {
      const words = JSON.stringify(SHARE_CARDS[name]);
      expect(words, name).not.toMatch(/LinkedIn|Instagram|AI agent|\$|202\d/);
    }
  });
});
