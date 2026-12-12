import { describe, expect, it } from 'vitest';
import { PRICING_PAGE } from '../domain/pricing';
import { pricingMetadata } from './pricing';

describe('/pricing on the server (#688)', () => {
  it('is a public, indexable page with its own title, description and address, and the site’s card', () => {
    const metadata = pricingMetadata();
    expect(metadata).toMatchObject({ title: 'Plans', description: PRICING_PAGE.description });
    expect(metadata.alternates?.canonical).toBe('https://xomoni.com/pricing');
    expect(metadata.openGraph).toMatchObject({ url: 'https://xomoni.com/pricing', title: 'Plans · Xomoni' });
    expect(metadata).not.toHaveProperty('robots');
  });
});
