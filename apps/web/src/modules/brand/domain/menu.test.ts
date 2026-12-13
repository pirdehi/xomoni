import { describe, expect, it } from 'vitest';
import type { LaterPage } from './journey';
import { type BrandMenu, COMING_CHANNELS, SWITCHES_OFF, brandMenu } from './menu';
import { isBrandPath } from './routes';

/** Every place of the menu, guides first, in menu order. */
const allPlaces = (menu: BrandMenu) => [...menu.guides, ...menu.places];

const NONE_BUILT: Record<LaterPage, boolean> = { interview: false, analyses: false, book: false, coach: false };
const ALL_BUILT: Record<LaterPage, boolean> = { interview: true, analyses: true, book: true, coach: true };

describe('My brand’s menu (#630)', () => {
  it('lists the founder’s six places in order, after the roadmap and the brand coach', () => {
    const menu = brandMenu(SWITCHES_OFF, ALL_BUILT);
    expect(menu.guides.map((tab) => [tab.label, tab.href])).toEqual([
      ['Roadmap', '/brand'],
      ['Brand coach', '/brand/coach'],
    ]);
    expect(menu.places.map((tab) => [tab.label, tab.href])).toEqual([
      ['My Brand Book', '/brand/book'],
      ['My Discovery', '/brand/tests'],
      ['My Analyses', '/brand/analyses'],
      ['My Calendar', '/brand/calendar'],
      ['My Content', '/brand/content'],
      ['My Cloud', '/brand/cloud'],
    ]);
    expect(allPlaces(menu).map((tab) => tab.id)).toEqual([
      'roadmap',
      'coach',
      'book',
      'tests',
      'analyses',
      'calendar',
      'content',
      'cloud',
    ]);
  });

  it('marks only My Calendar and My Content as coming: My Cloud is open since #698', () => {
    const coming = allPlaces(brandMenu()).filter((tab) => tab.status === 'coming');
    expect(coming.map((tab) => tab.id)).toEqual(['calendar', 'content']);
    expect(brandMenu().places.find((tab) => tab.id === 'cloud')).toEqual({
      id: 'cloud',
      label: 'My Cloud',
      href: '/brand/cloud',
      status: 'open',
      reload: true,
    });
  });

  it('loads only My Cloud as a new document, for its own Content-Security-Policy (#698, ADR-0067 §10)', () => {
    for (const menu of [brandMenu(), brandMenu({ testsV2: true }, NONE_BUILT)])
      expect(
        allPlaces(menu)
          .filter((tab) => tab.reload)
          .map((tab) => tab.id),
      ).toEqual(['cloud']);
  });

  it('leads My Discovery to the five tests only while BRAND_TESTS_V2 is on, and to the four otherwise', () => {
    const tests = (testsV2: boolean) => brandMenu({ testsV2 }, ALL_BUILT).places.find((tab) => tab.id === 'tests');
    expect(tests(true)?.href).toBe('/brand/tests/v2');
    expect(tests(false)?.href).toBe('/brand/tests');
    // Nothing else moves with the switch.
    const others = (testsV2: boolean) =>
      allPlaces(brandMenu({ testsV2 }, ALL_BUILT))
        .filter((tab) => tab.id !== 'tests')
        .map((tab) => tab.href);
    expect(others(true)).toEqual(others(false));
  });

  it('assumes every switch off when given none, so it never leads to a page they hide', () => {
    expect(SWITCHES_OFF).toEqual({ testsV2: false });
    expect(brandMenu().places.find((tab) => tab.id === 'tests')?.href).toBe('/brand/tests');
  });

  it('never links a later page this build lacks, and still shows its place', () => {
    const menu = brandMenu({ testsV2: true }, NONE_BUILT);
    expect(allPlaces(menu).map((tab) => [tab.id, tab.href])).toEqual([
      ['roadmap', '/brand'],
      ['coach', null],
      ['book', null],
      ['tests', '/brand/tests/v2'],
      ['analyses', null],
      ['calendar', '/brand/calendar'],
      ['content', '/brand/content'],
      ['cloud', '/brand/cloud'],
    ]);
  });

  it('gives every place a name of its own', () => {
    const labels = allPlaces(brandMenu()).map((tab) => tab.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('the channels coming in My Channels (#676)', () => {
  it('lists LinkedIn, then Instagram, each leading to its own page', () => {
    expect(brandMenu().channels.map((channel) => [channel.id, channel.label, channel.href])).toEqual([
      ['linkedin', 'LinkedIn', '/brand/channels/linkedin'],
      ['instagram', 'Instagram', '/brand/channels/instagram'],
    ]);
  });

  it('keeps them whatever the switches and the pages built, behind the brand book’s switch', () => {
    for (const menu of [brandMenu({ testsV2: true }, NONE_BUILT), brandMenu(SWITCHES_OFF, ALL_BUILT)])
      expect(menu.channels).toEqual(COMING_CHANNELS);
    for (const channel of COMING_CHANNELS) expect(isBrandPath(channel.href), channel.href).toBe(true);
  });

  it('names no channel as one of My brand’s places, and X is not among them: its places are the dashboard’s', () => {
    const menu = brandMenu();
    const brandLabels = allPlaces(menu).map((tab) => tab.label);
    for (const channel of menu.channels) expect(brandLabels).not.toContain(channel.label);
    expect(menu.channels.map((channel) => channel.label)).not.toContain('X');
  });
});
