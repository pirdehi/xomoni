import { CONSENT_TITLE } from '@xomoni/consent';
import { describe, expect, it } from 'vitest';
import { PRODUCT_TITLE } from '@/modules/landing/domain/brand-system';
import { HERO_FACTS } from '@/modules/landing/ui/content';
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

  it('says on the risks card exactly what /risks and the extension say before a first job', () => {
    expect(`${SHARE_CARDS.risks.headline} ${SHARE_CARDS.risks.accent}`).toBe(CONSENT_TITLE);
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

  it('gives each card two or three short facts, and the home page’s only from its hero', () => {
    for (const name of NAMES) {
      const { facts } = SHARE_CARDS[name];
      expect(facts.length, name).toBeGreaterThanOrEqual(2);
      expect(facts.length, name).toBeLessThanOrEqual(3);
      expect(facts.join('').length, name).toBeLessThanOrEqual(56);
    }
    for (const fact of SHARE_CARDS.home.facts)
      expect(
        HERO_FACTS.some((line) => line.startsWith(fact)),
        fact,
      ).toBe(true);
  });

  it('describes every card in its alt text, naming Xomoni and saying what the card says', () => {
    for (const name of NAMES) {
      const card = SHARE_CARDS[name];
      expect(card.alt, name).toMatch(/^Xomoni/);
      expect(card.alt.toLowerCase(), name).toContain(card.accent.toLowerCase());
      if (card.label !== undefined) expect(card.alt, name).toContain(card.label);
    }
  });

  it('claims nothing that isn’t available today: no planned place, no price, no date', () => {
    for (const name of NAMES) {
      const words = JSON.stringify(SHARE_CARDS[name]);
      expect(words, name).not.toMatch(/LinkedIn|Instagram|AI agent|\$|202\d/);
    }
  });
});
