import { BookStar20Regular, ChatSparkle20Regular, Map20Regular } from '@fluentui/react-icons';
import { describe, expect, it } from 'vitest';
import { BRAND_PHONE_BAR, BRAND_PLACES, MY_BRAND_GROUP } from './menu-entry';

describe('the person’s brand in the dashboard’s menus (#544, #565)', () => {
  it('is the My brand group: Roadmap, Brand book, Tests, Analyses and Coach, each with its page and icon', () => {
    expect(MY_BRAND_GROUP).toBe('My brand');
    expect(BRAND_PLACES.map((place) => [place.label, place.href])).toEqual([
      ['Roadmap', '/brand'],
      ['Brand book', '/brand/book'],
      ['Tests', '/brand/tests'],
      ['Analyses', '/brand/analyses'],
      ['Coach', '/brand/coach'],
    ]);
    expect(BRAND_PLACES[0]?.icon).toBe(Map20Regular);
    expect(new Set(BRAND_PLACES.map((place) => place.icon)).size).toBe(BRAND_PLACES.length);
  });

  it('puts the roadmap, the brand book and the coach in the phone’s bottom bar', () => {
    expect(BRAND_PHONE_BAR.map((place) => place.label)).toEqual(['Roadmap', 'Brand book', 'Coach']);
    expect(BRAND_PHONE_BAR.map((place) => place.icon)).toEqual([Map20Regular, BookStar20Regular, ChatSparkle20Regular]);
  });
});
