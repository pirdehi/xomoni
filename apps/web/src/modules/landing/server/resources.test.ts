import { describe, expect, it } from 'vitest';
import { RESOURCES_PAGE } from '../domain/resources';
import { resourcePaths, resourcesMetadata } from './resources';

describe('the Resources page on the server (#688)', () => {
  it('lists its one address for the sitemap', () => {
    expect(resourcePaths()).toEqual(['/resources']);
  });

  it('is a public, indexable page with its own title, description and address, and the site’s card', () => {
    const metadata = resourcesMetadata();
    expect(metadata).toMatchObject({ title: 'Resources', description: RESOURCES_PAGE.description });
    expect(metadata.alternates?.canonical).toBe('https://xomoni.com/resources');
    expect(metadata.openGraph).toMatchObject({
      url: 'https://xomoni.com/resources',
      title: 'Resources · Xomoni',
      description: RESOURCES_PAGE.description,
    });
    expect(metadata).not.toHaveProperty('robots');
  });
});
