import { CONSENT_SECTIONS, CONSENT_TITLE } from '@xomoni/consent';
import { describe, expect, it } from 'vitest';
import { HERO_EYEBROW, HERO_QUESTIONS } from '@/modules/landing/domain/hero';
import { PRODUCT_TITLE, SERVICE_STATUS_LABEL, statusOf } from '@/modules/landing/domain/home';
import { SERVICE_IDS, SERVICES, SERVICES_HUB } from '@/modules/landing/domain/services';
import { faqFor } from '@/modules/landing/ui/content';
import { SITE_CARD_ALT } from './page-metadata';
import { SERVICE_CARD_NAMES, SHARE_CARDS, type ShareCardName, serviceCard } from './share-cards';

const NAMES = Object.keys(SHARE_CARDS) as ShareCardName[];

describe('the share cards’ words (#513)', () => {
  it('has a card for the home page, the four pages people share most, and the services’ pages', () => {
    expect([...NAMES].sort()).toEqual(
      [
        'brand-book',
        'discovery',
        'footprint',
        'home',
        'install',
        'planning',
        'privacy',
        'risks',
        'services',
        'terms',
      ].sort(),
    );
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

  it('has a card for each service, by the id in its address, and none for any other id (#638)', () => {
    expect([...SERVICE_CARD_NAMES]).toEqual([...SERVICE_IDS]);
    for (const id of SERVICE_IDS) expect(serviceCard(id), id).toBe(SHARE_CARDS[id]);
    for (const bad of ['home', 'install', 'services', 'unknown', '', 'brand-book/', '__proto__', 'toString'])
      expect(serviceCard(bad), bad).toBeUndefined();
  });

  it('says on the services’ hub card its headline, its four parts and its own headings’ words (#638, #688)', () => {
    const hub = SHARE_CARDS.services;
    expect(hub.label).toBe(SERVICES_HUB.eyebrow);
    expect(`${hub.headline} ${hub.accent}`).toBe(`${SERVICES_HUB.headline.lead} ${SERVICES_HUB.headline.em}`);
    // The hub's subline names the three parts of the journey: the card keeps them, word for word.
    const parts = hub.subline.split('\n').join(' ');
    expect(SERVICES_HUB.subline.toLowerCase()).toContain(parts.toLowerCase().replace(/\.$/, ''));
    // Four names don't fit the middle square side by side: the facts are the hub's headline and its journey's heading.
    expect(hub.facts).toEqual(['Four services', 'One journey']);
    expect(SERVICES_HUB.headline.lead).toContain(hub.facts[0]);
    expect(SERVICES).toHaveLength(4);
  });

  it('says on each service’s card its name and one of its page’s headings, and nothing its page doesn’t (#638)', () => {
    for (const service of SERVICES) {
      const card = SHARE_CARDS[service.id];
      const page = JSON.stringify(service).toLowerCase();
      expect(card.label, service.id).toBe(service.name);
      const heading = `${card.headline} ${card.accent}`;
      expect(
        [service.headline, service.closing].map((h) => `${h.lead} ${h.em}`),
        service.id,
      ).toContain(heading);
      // Each fact is the page's own words: a status it shows whatever the switch, or a phrase from its text.
      for (const fact of card.facts) {
        const status = Object.values(SERVICE_STATUS_LABEL).includes(fact);
        expect(status || page.includes(fact.toLowerCase()), `${service.id}: ${fact}`).toBe(true);
      }
    }
  });

  it('claims a service is available only where its page says so with the brand book on or off (#638)', () => {
    const labels = Object.values(SERVICE_STATUS_LABEL);
    for (const service of SERVICES)
      for (const fact of SHARE_CARDS[service.id].facts.filter((fact) => labels.includes(fact)))
        for (const brandBookOn of [true, false])
          expect(SERVICE_STATUS_LABEL[statusOf(service.opens, brandBookOn)], `${service.id}, ${brandBookOn}`).toBe(
            fact,
          );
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
