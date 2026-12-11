import { describe, expect, it, vi } from 'vitest';

// The site's 404, as Next.js throws it.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const { serviceMetadata, serviceOr404, serviceParams, servicesHubMetadata, servicesPageProps } =
  await import('./services');

describe('the services’ pages on the server (#638)', () => {
  it('read the brand book’s switch as the home page does: on only for exactly `on`', () => {
    expect(servicesPageProps({ BRAND_BOOK: 'on' })).toEqual({ brandBook: true });
    for (const value of [undefined, '', 'off', 'preview', 'ON', ' on', 'true'])
      expect(servicesPageProps({ BRAND_BOOK: value })).toEqual({ brandBook: false });
  });

  it('build every service’s page ahead, and only those', () => {
    expect(serviceParams()).toEqual([{ service: 'brand-book' }, { service: 'footprint' }, { service: 'planning' }]);
  });

  it('give each page its own title and description, and the hub its own', () => {
    expect(servicesHubMetadata()).toMatchObject({ title: 'Services' });
    expect(serviceMetadata('brand-book')).toMatchObject({ title: 'Brand book' });
    expect(serviceMetadata('planning').description).toMatch(/LinkedIn and X/);
    expect(serviceMetadata('footprint').title).toMatch(/^Footprint/);
  });

  it('answer an address that names no service with the site’s 404, and no metadata of a service', () => {
    expect(serviceOr404('footprint').name).toBe('Footprint');
    for (const bad of ['media-strategy', 'unknown', '', '%2e%2e'])
      expect(() => serviceOr404(bad)).toThrow('NEXT_NOT_FOUND');
    expect(serviceMetadata('unknown')).toEqual({});
  });
});
