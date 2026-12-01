import { describe, expect, it } from 'vitest';
import {
  BRAND_AI_PROCESSOR,
  BRAND_CONSENT_POINTS,
  BRAND_CONSENT_VERSION,
  BRAND_PRIVACY_HREF,
  BRAND_PRIVACY_SECTION_ID,
} from './consent';

describe('the brand book’s consent (#547)', () => {
  it('has the version /brand/start records, in the shape brand_start takes', () => {
    expect(BRAND_CONSENT_VERSION).toBe('brand-2026-12-01');
    // brand_start refuses any other shape (supabase/migrations/*_brand_book.sql).
    expect(BRAND_CONSENT_VERSION).toMatch(/^[A-Za-z0-9._-]{1,40}$/);
  });

  it('links to the privacy policy’s brand book section by its anchor', () => {
    expect(BRAND_PRIVACY_SECTION_ID).toBe('brand-book');
    expect(BRAND_PRIVACY_HREF).toBe('/privacy#brand-book');
  });

  it('names the AI processor and where its data is processed, with its terms over https', () => {
    expect(BRAND_AI_PROCESSOR).toEqual({
      name: 'Z.ai',
      models: 'GLM',
      region: 'Singapore',
      termsUrl: 'https://docs.z.ai/legal-agreement/privacy-policy',
    });
    expect(new URL(BRAND_AI_PROCESSOR.termsUrl).protocol).toBe('https:');
  });

  it('says, in short sentences, the age, what is kept, who can see it, the AI, non-clinical and the controls', () => {
    const text = BRAND_CONSENT_POINTS.join('\n');
    expect(BRAND_CONSENT_POINTS[0]).toBe('You are 18 or over.');
    expect(text).toContain('kept on Xomoni’s server, where only you can read them');
    expect(text).toContain('Xomoni’s administrators can view them to support you and to improve quality.');
    expect(text).toContain('Every view is recorded.');
    expect(text).toContain('Z.ai (GLM models, processed in Singapore)');
    expect(text).toContain('Nothing from your X or LinkedIn accounts is used.');
    expect(text).toContain('brand insight, not a psychological assessment');
    expect(text).toContain('download or delete your brand data at any time from your account');
  });

  it('keeps each point one plain sentence or two, with no markup', () => {
    for (const point of BRAND_CONSENT_POINTS) {
      expect(point).not.toMatch(/[<>]/);
      expect(point.trim()).toBe(point);
      expect(point.length).toBeLessThanOrEqual(300);
    }
  });
});
