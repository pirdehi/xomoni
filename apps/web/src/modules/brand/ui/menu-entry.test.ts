import { BookStar20Regular } from '@fluentui/react-icons';
import { describe, expect, it } from 'vitest';
import { MY_BRAND_BOOK } from './menu-entry';

describe('My Brand Book in the dashboard’s menus (#544)', () => {
  it('is named, leads to the overview, and has its icon', () => {
    expect(MY_BRAND_BOOK).toEqual({
      label: 'My Brand Book',
      shortLabel: 'Brand',
      href: '/brand',
      icon: BookStar20Regular,
    });
  });
});
