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
  it('are four, in the journey’s order, Discovery first, under the names the founder chose (#688)', () => {
    expect(SERVICE_IDS).toEqual(['discovery', 'brand-book', 'footprint', 'planning']);
    expect(SERVICES.map((s) => s.id)).toEqual(SERVICE_IDS);
    expect(SERVICES.map((s) => s.name)).toEqual(['Discovery', 'Brand book', 'Footprint', 'Planning']);
    expect(SERVICES.map((s) => s.journey)).toEqual([
      'What drives you',
      'Who you are',
      'What you’ve left behind',
      'How you show up next',
    ]);
    // Each its own hour of Sky material's day: Discovery's dawn, the brand book's morning, the footprint's dusk and
    // Planning's noon, as the header's menu paints them.
    expect(SERVICES.map((s) => s.hour)).toEqual(['dawn', 'morning', 'dusk', 'noon']);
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

  it('says the footprint works on X today, Discovery opens with the five tests and the others with the brand book', () => {
    expect(SERVICES.map((s) => s.opens)).toEqual(['with-five-tests', 'with-brand-book', 'x-today', 'with-brand-book']);
    // The footprint's analysis is never offered as working today.
    const today = serviceById('footprint')!
      .gets.items.filter((i) => i.opens === 'x-today')
      .map((i) => i.title.toLowerCase());
    expect(today.some((title) => title.includes('analysis'))).toBe(false);
  });

  it('works out where each part stands with the home page’s own rule, switch on and off', () => {
    for (const service of SERVICES)
      for (const item of [service, ...service.gets.items, ...service.levels.items])
        for (const on of [ON, OFF])
          for (const five of [ON, OFF]) expect(serviceStatus(item, on, five)).toBe(statusOf(item.opens, on, five));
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

  it('lists the other three services, in order, for the end of each page', () => {
    expect(otherServices('discovery').map((s) => s.id)).toEqual(['brand-book', 'footprint', 'planning']);
    expect(otherServices('brand-book').map((s) => s.id)).toEqual(['discovery', 'footprint', 'planning']);
    expect(otherServices('footprint').map((s) => s.id)).toEqual(['discovery', 'brand-book', 'planning']);
    expect(otherServices('planning').map((s) => s.id)).toEqual(['discovery', 'brand-book', 'footprint']);
  });

  it('Discovery: the five tests, open only while the brand book and the five tests are both on (#688)', () => {
    const discovery = serviceById('discovery')!;
    expect(discovery.gets.items.map((i) => i.title)).toEqual([
      'Personality',
      'Values and why',
      'Strengths and career',
      'Archetype and shadow',
      'Brand perception',
    ]);
    for (const item of [discovery, ...discovery.gets.items]) {
      expect(serviceStatus(item, ON, ON)).toBe('open');
      expect(serviceStatus(item, ON, OFF)).toBe('soon');
      expect(serviceStatus(item, OFF, ON)).toBe('soon');
      expect(serviceStatus(item, OFF, OFF)).toBe('soon');
    }
    // The basic level opens with the tests; the advanced level, whose paid level isn't set up (#620), is coming next.
    expect(discovery.levels.items.map((l) => [l.title, l.opens])).toEqual([
      ['Basic', 'with-five-tests'],
      ['Advanced', 'later'],
    ]);
    expect(serviceStatus(discovery.levels.items[1], ON, ON)).toBe('next');
  });

  it('Discovery: says only what the five tests are, never clinical, with their real times and the raters’ rule', () => {
    const text = words(serviceById('discovery')!).join('\n');
    expect(text).toContain('About 35 minutes');
    expect(text).toContain('about two hours');
    expect(text).toContain('18 or over');
    expect(text).toContain('not a psychological assessment');
    expect(text).toContain('3 to 10 people');
    expect(text).toContain('at least three');
    // No diagnosis, no promised outcome, no number of people who took it, no testimonial and no brand of test.
    // The one diagnosis named is the one it is not.
    expect(text.match(/diagnos\w*/gi)).toEqual(['diagnosis']);
    expect(text).toContain('not a psychological assessment or a diagnosis');
    expect(text).not.toMatch(
      /\b(guarantee|proven|thousands|users love|Myers|MBTI|16Personalities|Gallup|CliftonStrengths)\b/i,
    );
    expect(text).not.toMatch(/\d+\s?%/);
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
