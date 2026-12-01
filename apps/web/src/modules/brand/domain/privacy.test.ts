import { describe, expect, it } from 'vitest';
import { BRAND_AI_PROCESSOR, BRAND_PRIVACY_SECTION_ID } from './privacy';
import { BRAND_ROUTES } from './routes';
import { BRAND_CONSENT_VERSION } from './start';

describe('the brand book’s privacy texts (#547)', () => {
  it('give the privacy section the anchor the consent and the account page link to', () => {
    expect(BRAND_PRIVACY_SECTION_ID).toBe('brand-book');
    expect(BRAND_ROUTES.privacy).toBe(`/privacy#${BRAND_PRIVACY_SECTION_ID}`);
  });

  it('name the AI processor and where its data is processed, with its terms over https', () => {
    expect(BRAND_AI_PROCESSOR).toEqual({
      name: 'Z.ai',
      models: 'GLM',
      region: 'Singapore',
      termsUrl: 'https://docs.z.ai/legal-agreement/privacy-policy',
    });
    expect(new URL(BRAND_AI_PROCESSOR.termsUrl).protocol).toBe('https:');
  });

  it('go with the consent version the start page records, in the shape brand_start takes', () => {
    expect(BRAND_CONSENT_VERSION).toBe('brand-2026-12-01');
    expect(BRAND_CONSENT_VERSION).toMatch(/^[A-Za-z0-9._-]{1,40}$/);
  });
});
