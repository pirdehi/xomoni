import { describe, expect, it, vi } from 'vitest';
import { SHARE_CARDS } from '@/shared/config/share-cards';

// The site's 404, as Next.js throws it.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { serviceMetadata, serviceOr404, serviceParams, servicePaths, servicesHubMetadata, servicesPageProps } =
  await import('./services');

describe('the services’ pages on the server (#638)', () => {
  it('lists the services’ addresses for the sitemap: the hub, then each service in the journey’s order', () => {
    expect(servicePaths()).toEqual([
      '/services',
      '/services/discovery',
      '/services/brand-book',
      '/services/footprint',
      '/services/planning',
    ]);
  });

  it('read the brand book’s switch as the home page does: on only for exactly `on`', () => {
    expect(servicesPageProps({ BRAND_BOOK: 'on' })).toEqual({ brandBook: true, fiveTests: false });
    for (const value of [undefined, '', 'off', 'preview', 'ON', ' on', 'true'])
      expect(servicesPageProps({ BRAND_BOOK: value })).toEqual({ brandBook: false, fiveTests: false });
  });

  it('count the five tests only while BRAND_TESTS_V2 is exactly `on` (#680)', () => {
    expect(servicesPageProps({ BRAND_BOOK: 'on', BRAND_TESTS_V2: 'on' })).toEqual({ brandBook: true, fiveTests: true });
    for (const value of [undefined, '', 'sample', 'off'])
      expect(servicesPageProps({ BRAND_BOOK: 'on', BRAND_TESTS_V2: value }).fiveTests).toBe(false);
  });

  it('build every service’s page ahead, and only those', () => {
    expect(serviceParams()).toEqual([
      { service: 'discovery' },
      { service: 'brand-book' },
      { service: 'footprint' },
      { service: 'planning' },
    ]);
  });

  it('give each page its own title and description, and the hub its own', () => {
    expect(servicesHubMetadata()).toMatchObject({ title: 'Services' });
    expect(serviceMetadata('brand-book')).toMatchObject({ title: 'Brand book' });
    expect(serviceMetadata('planning').description).toMatch(/LinkedIn and X/);
    expect(serviceMetadata('footprint').title).toMatch(/^Footprint/);
    expect(serviceMetadata('discovery').title).toBe('Discovery: five tests to know yourself first');
  });

  it('name the hub’s address and its own card, which its card file fills in (#513)', () => {
    const hub = servicesHubMetadata();
    expect(hub.alternates?.canonical).toBe('https://xomoni.com/services');
    expect(hub.openGraph).toMatchObject({
      url: 'https://xomoni.com/services',
      title: 'Services · Xomoni',
      description: hub.description,
      siteName: 'Xomoni',
      type: 'website',
    });
    expect(hub.openGraph).not.toHaveProperty('images');
    expect(hub).not.toHaveProperty('robots');
  });

  it('name each service’s address and its own card, with that card’s text alternative (#513)', () => {
    for (const id of ['discovery', 'brand-book', 'footprint', 'planning'] as const) {
      const page = serviceMetadata(id);
      expect(page.alternates?.canonical, id).toBe(`https://xomoni.com/services/${id}`);
      expect(page.openGraph, id).toMatchObject({
        url: `https://xomoni.com/services/${id}`,
        description: page.description,
      });
      expect((page.openGraph as { images?: unknown }).images, id).toEqual([
        expect.objectContaining({
          url: `/services/${id}/opengraph-image`,
          width: 1200,
          height: 630,
          alt: SHARE_CARDS[id].alt,
        }),
      ]);
      expect(page, id).not.toHaveProperty('robots');
    }
  });

  it('answer an address that names no service with the site’s 404, and no metadata of a service', () => {
    expect(serviceOr404('footprint').name).toBe('Footprint');
    for (const bad of ['media-strategy', 'unknown', '', '%2e%2e'])
      expect(() => serviceOr404(bad)).toThrow('NEXT_NOT_FOUND');
    expect(serviceMetadata('unknown')).toEqual({});
  });
});
