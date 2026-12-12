import { describe, expect, it } from 'vitest';
import { statusOf } from './home';
import {
  SERVICE_IDS,
  SERVICES,
  SERVICES_HUB,
  SERVICES_PATH,
  faqOf,
  isServiceId,
  otherServices,
  serviceById,
  servicePath,
  serviceStatus,
} from './services';

const ON = true;
const OFF = false;

/** Every piece of copy a service holds, as one list of strings, for the rules that hold for all of it. */
function words(service: (typeof SERVICES)[number]): string[] {
  return [
    service.name,
    service.tagline,
    service.journey,
    service.headline.lead,
    service.headline.em,
    service.subline,
    ...service.pains.flatMap((p) => [p.title, p.body]),
    service.gets.intro,
    ...service.gets.items.flatMap((i) => [i.title, i.body]),
    ...service.steps.flatMap((s) => [s.title, s.body]),
    service.levels.heading,
    service.levels.intro,
    ...service.levels.items.flatMap((l) => [l.title, ...l.items]),
    ...service.privacy,
    ...service.faq.flatMap((q) => [q.title, q.body, q.link?.label ?? '']),
    service.closing.lead,
    service.closing.em,
    service.title,
    service.description,
  ];
}

describe('the services (#638)', () => {
  it('are three, in the journey’s order, under the names the founder chose', () => {
    expect(SERVICE_IDS).toEqual(['brand-book', 'footprint', 'planning']);
    expect(SERVICES.map((s) => s.id)).toEqual(SERVICE_IDS);
    expect(SERVICES.map((s) => s.name)).toEqual(['Brand book', 'Footprint', 'Planning']);
    expect(SERVICES.map((s) => s.journey)).toEqual(['Who you are', 'What you’ve left behind', 'How you show up next']);
  });

  it('each has its address under /services, three pains, three steps, two levels and questions', () => {
    expect(SERVICES_PATH).toBe('/services');
    for (const service of SERVICES) {
      expect(servicePath(service.id)).toBe(`/services/${service.id}`);
      expect(service.pains).toHaveLength(3);
      expect(service.steps).toHaveLength(3);
      expect(service.levels.items).toHaveLength(2);
      expect(service.faq.length).toBeGreaterThanOrEqual(3);
      expect(service.faq.length).toBeLessThanOrEqual(4);
      expect(service.gets.items.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('has descriptions short enough for search results, each its own', () => {
    const descriptions = [...SERVICES.map((s) => s.description), SERVICES_HUB.description];
    for (const description of descriptions) {
      expect(description.length).toBeGreaterThan(50);
      expect(description.length).toBeLessThan(160);
    }
    expect(new Set(descriptions).size).toBe(descriptions.length);
    expect(new Set(SERVICES.map((s) => s.title)).size).toBe(SERVICES.length);
  });

  it('never presents Xomoni as X-first, names no price and promises no posting without approval', () => {
    for (const service of SERVICES) {
      for (const text of words(service)) {
        expect(text).not.toMatch(/starting with X/i);
        expect(text).not.toMatch(/[$€£]\s?\d/);
        expect(text).not.toMatch(/\bposts? (it )?for you automatically/i);
      }
    }
  });

  it('marks what isn’t built as coming: the Advanced level, the analysis, LinkedIn, the rhythm and publishing', () => {
    const coming = (id: string) =>
      serviceById(id)!
        .gets.items.filter((i) => i.opens === 'later')
        .map((i) => i.title);
    expect(coming('brand-book')).toEqual([]);
    expect(coming('footprint')).toEqual(['Analysis against your brand book', 'Your LinkedIn history']);
    expect(coming('planning')).toEqual(['A weekly publishing rhythm', 'Publishing with your approval']);
    expect(serviceById('brand-book')!.levels.items.map((l) => [l.title, l.opens])).toEqual([
      ['Basic', 'with-brand-book'],
      ['Advanced', 'later'],
    ]);
  });

  it('says the footprint works on X today and the others open with the brand book', () => {
    expect(SERVICES.map((s) => s.opens)).toEqual(['with-brand-book', 'x-today', 'with-brand-book']);
    // The footprint's analysis is never offered as working today.
    const today = serviceById('footprint')!
      .gets.items.filter((i) => i.opens === 'x-today')
      .map((i) => i.title.toLowerCase());
    expect(today.some((title) => title.includes('analysis'))).toBe(false);
  });

  it('works out where each part stands with the home page’s own rule, switch on and off', () => {
    for (const service of SERVICES)
      for (const item of [service, ...service.gets.items, ...service.levels.items])
        for (const on of [ON, OFF]) expect(serviceStatus(item, on)).toBe(statusOf(item.opens, on));
    expect(serviceStatus(serviceById('brand-book')!, ON)).toBe('open');
    expect(serviceStatus(serviceById('brand-book')!, OFF)).toBe('soon');
    expect(serviceStatus(serviceById('footprint')!, OFF)).toBe('x-today');
    expect(serviceStatus(serviceById('planning')!.levels.items[1], ON)).toBe('next');
  });

  it('finds a service by its id, and nothing for any other address', () => {
    expect(serviceById('planning')?.name).toBe('Planning');
    for (const bad of ['', 'media-strategy', 'digital-footprint', 'Brand-Book', '../brand-book', 'constructor'])
      expect(serviceById(bad)).toBeNull();
    expect(isServiceId('footprint')).toBe(true);
    expect(isServiceId('media-strategy')).toBe(false);
    expect(isServiceId(42)).toBe(false);
    expect(isServiceId(null)).toBe(false);
  });

  it('lists the other two services, in order, for the end of each page', () => {
    expect(otherServices('brand-book').map((s) => s.id)).toEqual(['footprint', 'planning']);
    expect(otherServices('footprint').map((s) => s.id)).toEqual(['brand-book', 'planning']);
    expect(otherServices('planning').map((s) => s.id)).toEqual(['brand-book', 'footprint']);
  });

  it('counts the brand book’s time for the five tests while they are on, and the four’s else (#680)', () => {
    const brandBook = serviceById('brand-book')!;
    const howLong = (five: boolean) => faqOf(brandBook, five).find((q) => q.title === 'How long does it take?')?.body;
    expect(howLong(false)).toBe(
      'About 25 minutes for the tests and the interview. Everything is saved as you go, so you can stop and come back.',
    );
    expect(howLong(true)).toMatch(
      /^About 35 minutes for the five tests at their basic level, then a short interview\./,
    );
    // Only the answers the five tests change; the questions, their order and links stay.
    for (const service of SERVICES) {
      expect(faqOf(service, true).map((q) => q.title)).toEqual(service.faq.map((q) => q.title));
      expect(faqOf(service, true).map((q) => q.link)).toEqual(service.faq.map((q) => q.link));
      expect(faqOf(service, false).map((q) => q.body)).toEqual(service.faq.map((q) => q.body));
      for (const question of faqOf(service, true)) expect(question).not.toHaveProperty('fiveTests');
    }
  });

  it('keeps the footprint’s risk question linked to the risks page', () => {
    const risk = serviceById('footprint')!.faq.find((q) => q.title === 'Is it safe for my account?');
    expect(risk?.link?.href).toBe('/risks');
  });
});
