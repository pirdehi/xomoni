import { describe, expect, it } from 'vitest';
import { SITE_CARD, SITE_DESCRIPTION } from './page-metadata';
import { AUTHOR, SOFTWARE_APPLICATION, jsonLdText } from './structured-data';

describe('Xomoni as a SoftwareApplication (#513)', () => {
  it('names the free browser extension for Chrome, Edge and Brave, at xomoni.com', () => {
    expect(SOFTWARE_APPLICATION).toMatchObject({
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Xomoni',
      url: 'https://xomoni.com',
      description: SITE_DESCRIPTION,
      applicationCategory: 'BrowserApplication',
      operatingSystem: 'Chrome, Edge, Brave',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    });
  });

  it('shows the home page’s share card, and names its author with his GitHub profile', () => {
    expect(SOFTWARE_APPLICATION.image).toBe(`https://xomoni.com${SITE_CARD.url}`);
    expect(SOFTWARE_APPLICATION.author).toEqual({
      '@type': 'Person',
      name: 'Omid Pirdehi',
      url: 'https://github.com/pirdehi',
    });
    expect(AUTHOR.url).toBe('https://github.com/pirdehi');
  });

  it('names no social account until the maintainer confirms which are Xomoni’s', () => {
    const text = jsonLdText(SOFTWARE_APPLICATION);
    expect(text).not.toContain('sameAs');
    for (const host of ['x.com', 'twitter.com', 'linkedin.com']) expect(text, host).not.toContain(host);
  });
});

describe('jsonLdText (#513)', () => {
  it('is the data as JSON, which reads back the same', () => {
    expect(JSON.parse(jsonLdText(SOFTWARE_APPLICATION))).toEqual(SOFTWARE_APPLICATION);
  });

  it('writes every < as \\u003c, so no value can close the script or open another element', () => {
    const text = jsonLdText({ name: '</script><script>alert(1)</script>', note: '<!-- x' });
    expect(text).not.toContain('<');
    expect(text).toContain('\\u003c/script>');
    expect(JSON.parse(text)).toEqual({ name: '</script><script>alert(1)</script>', note: '<!-- x' });
  });
});
