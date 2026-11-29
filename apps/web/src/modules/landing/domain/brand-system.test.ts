import { describe, expect, it } from 'vitest';
import { BRAND_STEPS, type BrandStep, PRODUCT_TITLE, isBegun, todayOf } from './brand-system';
import { PILLARS, PLACES, type Place, isAvailable } from './footprint';

const x = PLACES.find(isAvailable)!;
// A year, month, quarter or season, or a promise of one: nothing in the brand system is scheduled.
const DATE =
  /\b(20\d\d|Q[1-4]|January|February|March|April|May|June|July|August|September|October|November|December|spring|summer|autumn|fall|winter|soon|this year|next year)\b/i;

describe('the product title', () => {
  it('is Your Brand Management System', () => {
    expect(PRODUCT_TITLE).toBe('Your Brand Management System');
  });
});

describe('the brand steps', () => {
  it('go from the record to the daily agent, in order, each with a unique id', () => {
    expect(BRAND_STEPS.map((step) => step.title)).toEqual([
      'Bring your record',
      'Find your brand',
      'Get your brand book',
      'Clean up what doesn’t fit',
      'Plan, draft and schedule',
      'A daily AI agent',
    ]);
    expect(new Set(BRAND_STEPS.map((step) => step.id)).size).toBe(BRAND_STEPS.length);
  });

  it('give nothing planned a date, and never call it available', () => {
    for (const { planned } of BRAND_STEPS) {
      expect(planned).toMatch(/^[A-Z].+\.$/);
      expect(planned).not.toMatch(DATE);
      expect(planned).not.toMatch(/\b(available now|works now|today|already)\b/i);
    }
  });

  it('say what works today only through a pillar of X’s, never in words of their own', () => {
    for (const step of BRAND_STEPS) {
      expect(Object.keys(step).sort()).toEqual(
        step.today === undefined ? ['id', 'planned', 'title'] : ['id', 'planned', 'title', 'today'],
      );
      if (step.today !== undefined) expect(PILLARS).toContain(step.today);
    }
  });

  it('publish only what the person approves, through the official API, and never act on LinkedIn’s pages', () => {
    const publish = BRAND_STEPS.find((step) => step.id === 'publish')!;
    expect(publish.planned).toContain('You approve each post and its time');
    expect(publish.planned).toContain('official API');
    const record = BRAND_STEPS.find((step) => step.id === 'record')!;
    expect(record.planned).toContain('LinkedIn’s official data export');
    expect(record.planned).toContain('nothing read from its pages');
    const agent = BRAND_STEPS.find((step) => step.id === 'agent')!;
    expect(agent.planned).toContain('It does only what you approve');
    expect(agent.planned).toContain('no automatic likes, follows or replies');
  });
});

describe('todayOf and isBegun', () => {
  it('give a begun step X’s own line for its pillar, and a planned one nothing', () => {
    const begun = BRAND_STEPS.filter((step) => isBegun(step));
    expect(begun.map((step) => step.id)).toEqual(['record', 'clean', 'agent']);
    for (const step of begun) expect(todayOf(step)).toEqual([{ place: 'X', text: x.does[step.today!] }]);
    for (const step of BRAND_STEPS.filter((step) => !isBegun(step))) expect(todayOf(step)).toEqual([]);
  });

  it('claim nothing for a place that is only planned', () => {
    const plannedOnly: Place[] = [{ id: 'linkedin', name: 'LinkedIn', status: 'next', summary: 'Planned.' }];
    const step: BrandStep = { id: 'clean', title: 'Clean up', today: 'clean', planned: 'More.' };
    expect(todayOf(step, plannedOnly)).toEqual([]);
    expect(isBegun(step, plannedOnly)).toBe(false);
    expect(isBegun(step)).toBe(true);
  });
});
