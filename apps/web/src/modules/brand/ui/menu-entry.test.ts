import {
  BookStar20Regular,
  Briefcase20Regular,
  CalendarLtr20Regular,
  Camera20Regular,
  ClipboardTaskListLtr20Regular,
  Cloud20Regular,
  DataPie20Regular,
  Map20Regular,
} from '@fluentui/react-icons';
import { describe, expect, it } from 'vitest';
import { COMING_LABEL, MY_BRAND_GROUP, SOON_LABEL, brandPlaces } from './menu-entry';

describe('the person’s brand in the dashboard’s menus (#544, #565, #630)', () => {
  it('is the roadmap and the brand coach, then the My brand group in the founder’s order, each with its icon', () => {
    expect(MY_BRAND_GROUP).toBe('My brand');
    const { guides, places } = brandPlaces();
    expect(guides.map((place) => place.label)).toEqual(['Journey', 'Brand coach']);
    expect(places.map((place) => place.label)).toEqual([
      'My Brand Book',
      'My Discovery',
      'My Analyses',
      'My Calendar',
      'My Content',
      'My Cloud',
    ]);
    expect(guides[0]?.icon).toBe(Map20Regular);
    expect(places[3]?.icon).toBe(CalendarLtr20Regular);
    expect(places[5]?.icon).toBe(Cloud20Regular);
    const icons = [...guides, ...places].map((place) => place.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('marks My Calendar and My Content as coming, and My Cloud as open (#698)', () => {
    expect(COMING_LABEL).toBe('Coming');
    expect(
      brandPlaces()
        .places.filter((place) => place.status === 'coming')
        .map((place) => place.label),
    ).toEqual(['My Calendar', 'My Content']);
    expect(brandPlaces().places.find((place) => place.id === 'cloud')?.status).toBe('open');
  });

  it('puts the roadmap, the brand book, the tests and the analyses in the phone’s bottom bar', () => {
    const { phoneBar } = brandPlaces();
    expect(phoneBar.map((place) => place.label)).toEqual(['Journey', 'My Brand Book', 'My Discovery', 'My Analyses']);
    expect(phoneBar.map((place) => place.icon)).toEqual([
      Map20Regular,
      BookStar20Regular,
      ClipboardTaskListLtr20Regular,
      DataPie20Regular,
    ]);
  });

  it('leads My Discovery where the switch says, in the group and in the bar alike', () => {
    const href = (testsV2: boolean) =>
      [brandPlaces({ testsV2 }).places, brandPlaces({ testsV2 }).phoneBar].map(
        (list) => list.find((place) => place.id === 'tests')?.href,
      );
    expect(href(true)).toEqual(['/brand/tests/v2', '/brand/tests/v2']);
    expect(href(false)).toEqual(['/brand/tests', '/brand/tests']);
  });
});

describe('the channels coming in My Channels (#676)', () => {
  it('are LinkedIn, then Instagram, each with its page and a plain icon of its own', () => {
    const { guides, places, channels } = brandPlaces();
    expect(channels.map((channel) => [channel.label, channel.href])).toEqual([
      ['LinkedIn', '/brand/channels/linkedin'],
      ['Instagram', '/brand/channels/instagram'],
    ]);
    expect(channels.map((channel) => channel.icon)).toEqual([Briefcase20Regular, Camera20Regular]);
    const brandIcons = [...guides, ...places].map((place) => place.icon);
    for (const channel of channels) expect(brandIcons).not.toContain(channel.icon);
  });

  it('are marked Soon, and the same whatever the switches', () => {
    expect(SOON_LABEL).toBe('Soon');
    expect(brandPlaces({ testsV2: true }).channels.map((c) => c.href)).toEqual(
      brandPlaces({ testsV2: false }).channels.map((c) => c.href),
    );
  });
});
