import { SKY_DARK, SKY_HOURS, SKY_ICON_NAMES } from '@xomoni/sky-material';
import { describe, expect, it } from 'vitest';
import { MAIN_LINKS, SERVICE_MENU, currentSection, hourStyle } from './site-nav';

describe('the main menu (#687)', () => {
  it('lists the four services in the journey’s order, Discovery first, each on its own hour', () => {
    expect(SERVICE_MENU.items.map((item) => [item.label, item.href, item.icon, item.hour])).toEqual([
      ['Discovery', '/services/discovery', 'door', 'dawn'],
      ['Brand book', '/services/brand-book', 'book', 'morning'],
      ['Footprint', '/services/footprint', 'footprint', 'dusk'],
      ['Planning', '/services/planning', 'plan', 'noon'],
    ]);
    for (const item of SERVICE_MENU.items) expect(SKY_ICON_NAMES).toContain(item.icon);
    // Each service has an hour of its own.
    expect(new Set(SERVICE_MENU.items.map((item) => item.hour)).size).toBe(SERVICE_MENU.items.length);
  });

  it('links How it works, Pricing and Resources, and nothing that left the header: GitHub, Install, Privacy', () => {
    expect(Object.values(MAIN_LINKS)).toEqual([
      { href: '/#how', label: 'How it works' },
      { href: '/pricing', label: 'Pricing' },
      { href: '/resources', label: 'Resources' },
    ]);
    const labels = [...Object.values(MAIN_LINKS), ...SERVICE_MENU.items].map((link) => link.label);
    for (const gone of ['GitHub', 'Install', 'Privacy']) expect(labels).not.toContain(gone);
  });
});

describe('currentSection', () => {
  it('marks Services on the hub and on every service’s page', () => {
    for (const path of ['/services', '/services/discovery', '/services/footprint'])
      expect(currentSection(path)).toBe('services');
  });

  it('marks Pricing and Resources on their pages and below them', () => {
    expect(currentSection('/pricing')).toBe('pricing');
    expect(currentSection('/resources')).toBe('resources');
    expect(currentSection('/resources/blog')).toBe('resources');
  });

  it('marks nothing elsewhere, the home page included, and isn’t fooled by a path that only starts the same', () => {
    for (const path of ['/', '/privacy', '/install', '/dashboard', '/servicesx', '/pricing-old', '/resourcesful'])
      expect(currentSection(path)).toBeNull();
  });
});

describe('hourStyle', () => {
  it('gives a row its hour’s wash, the deep tone on it, and the wash at night', () => {
    expect(hourStyle('dawn')).toEqual({ '--wash': '#E6DEF6', '--deep': '#3F2A6E', '--wash-dark': '#3A2F5E' });
    expect(hourStyle('dusk')).toEqual({
      '--wash': SKY_HOURS.dusk.wash,
      '--deep': SKY_HOURS.dusk.deep,
      '--wash-dark': SKY_DARK.hours.dusk,
    });
  });
});
