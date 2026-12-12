// The site's main menu (#687, the founder's of 2026-12-12): How it works, Services (Discovery, Brand book, Footprint
// and Planning), Pricing and Resources, the same in the header, the phone's menu and the footer. GitHub, Install and
// Privacy left the header for the footer. Pure data and one rule, no React.
import { SKY_DARK, SKY_HOURS, type SkyHourName, type SkyIconName } from '@xomoni/sky-material';

/**
 * The *Services* menu (#638, #687), in the journey's order: Discovery (the tests), the brand book, the footprint and
 * planning. Each service is its hour's disc, its emblem and its name, and the menu lists only the services there are
 * (the founder, 2026-12-11), so it has no line under each name and no link to the hub; a new service is a new row. The
 * addresses and names are `modules/landing/domain/services.ts`' own, which `shared/` may not import:
 * `modules/landing/ui/services-page.test.tsx` holds the two lists the same, name for name, in order.
 */
export const SERVICE_MENU = {
  label: 'Services',
  items: [
    { href: '/services/discovery', label: 'Discovery', icon: 'door', hour: 'dawn' },
    { href: '/services/brand-book', label: 'Brand book', icon: 'book', hour: 'morning' },
    { href: '/services/footprint', label: 'Footprint', icon: 'footprint', hour: 'dusk' },
    { href: '/services/planning', label: 'Planning', icon: 'plan', hour: 'noon' },
  ],
} as const satisfies {
  label: string;
  items: readonly { href: string; label: string; icon: SkyIconName; hour: SkyHourName }[];
};

/** One of the services in the menu. */
export type ServiceMenuItem = (typeof SERVICE_MENU.items)[number];

/** The menu's links beside *Services*: How it works is the home page's section; Pricing and Resources are pages. */
export const MAIN_LINKS = {
  how: { href: '/#how', label: 'How it works' },
  pricing: { href: '/pricing', label: 'Pricing' },
  resources: { href: '/resources', label: 'Resources' },
} as const;

/** What of the menu the page the person is on stands under: the sun dot marks it. */
export type CurrentSection = 'services' | 'pricing' | 'resources' | null;

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

/**
 * The part of the main menu a page belongs to: `/services` and each service's page are *Services*, `/pricing`
 * *Pricing*, `/resources` and anything under it *Resources*; anything else, the home page included (How it works is
 * a section of it, never a page of its own), none.
 */
export function currentSection(pathname: string): CurrentSection {
  if (under(pathname, '/services')) return 'services';
  if (under(pathname, MAIN_LINKS.pricing.href)) return 'pricing';
  if (under(pathname, MAIN_LINKS.resources.href)) return 'resources';
  return null;
}

/**
 * A service's colours as the custom properties its row and disc read: its hour's wash, the deep tone on it, and the
 * wash's night tone for the dark (`SKY_DARK.hours`).
 */
export function hourStyle(hour: SkyHourName): Record<'--wash' | '--deep' | '--wash-dark', string> {
  return { '--wash': SKY_HOURS[hour].wash, '--deep': SKY_HOURS[hour].deep, '--wash-dark': SKY_DARK.hours[hour] };
}
