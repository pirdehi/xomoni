import {
  BookStar20Regular,
  CalendarLtr20Regular,
  ClipboardTaskListLtr20Regular,
  DataPie20Regular,
  Map20Regular,
} from '@fluentui/react-icons';
import { describe, expect, it } from 'vitest';
import { COMING_LABEL, MY_BRAND_GROUP, brandPlaces } from './menu-entry';

describe('the person’s brand in the dashboard’s menus (#544, #565, #630)', () => {
  it('is the roadmap and the brand coach, then the My brand group in the founder’s order, each with its icon', () => {
    expect(MY_BRAND_GROUP).toBe('My brand');
    const { guides, places } = brandPlaces();
    expect(guides.map((place) => place.label)).toEqual(['Roadmap', 'Brand coach']);
    expect(places.map((place) => place.label)).toEqual([
      'My Brand Book',
      'My Tests',
      'My Analyses',
      'My Calendar',
      'My Content',
    ]);
    expect(guides[0]?.icon).toBe(Map20Regular);
    expect(places[3]?.icon).toBe(CalendarLtr20Regular);
    const icons = [...guides, ...places].map((place) => place.icon);
    expect(new Set(icons).size).toBe(icons.length);
  });

  it('marks My Calendar and My Content as coming', () => {
    expect(COMING_LABEL).toBe('Coming');
    expect(
      brandPlaces()
        .places.filter((place) => place.status === 'coming')
        .map((place) => place.label),
    ).toEqual(['My Calendar', 'My Content']);
  });

  it('puts the roadmap, the brand book, the tests and the analyses in the phone’s bottom bar', () => {
    const { phoneBar } = brandPlaces();
    expect(phoneBar.map((place) => place.label)).toEqual(['Roadmap', 'My Brand Book', 'My Tests', 'My Analyses']);
    expect(phoneBar.map((place) => place.icon)).toEqual([
      Map20Regular,
      BookStar20Regular,
      ClipboardTaskListLtr20Regular,
      DataPie20Regular,
    ]);
  });

  it('leads My Tests where the switch says, in the group and in the bar alike', () => {
    const href = (testsV2: boolean) =>
      [brandPlaces({ testsV2 }).places, brandPlaces({ testsV2 }).phoneBar].map(
        (list) => list.find((place) => place.id === 'tests')?.href,
      );
    expect(href(true)).toEqual(['/brand/tests/v2', '/brand/tests/v2']);
    expect(href(false)).toEqual(['/brand/tests', '/brand/tests']);
  });
});
