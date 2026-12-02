import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS } from '../domain/book';
import { BRAND_AI_PROCESSOR } from '../domain/privacy';
import { BRAND_ROUTES } from '../domain/routes';
import { BRAND_BOOK_AI, BRAND_BOOK_CONTENTS, BRAND_BOOK_LINKS, BRAND_BOOK_SECTION_COUNT } from './facts';

describe('what other pages say about the brand book (#548)', () => {
  it('lead in through sign-up to the start page, with `next` encoded and on this site', () => {
    expect(BRAND_BOOK_LINKS.signUp).toBe('/signup?next=%2Fbrand%2Fstart');
    const url = new URL(BRAND_BOOK_LINKS.signUp, 'https://xomoni.test');
    expect(url.origin).toBe('https://xomoni.test');
    expect(url.pathname).toBe('/signup');
    expect(url.searchParams.get('next')).toBe(BRAND_ROUTES.start);
    expect(BRAND_BOOK_LINKS.start).toBe('/brand/start');
  });

  it('link the privacy policy’s brand book section, the one the consent links to', () => {
    expect(BRAND_BOOK_LINKS.privacy).toBe('/privacy#brand-book');
    expect(BRAND_BOOK_LINKS.privacy).toBe(BRAND_ROUTES.privacy);
  });

  it('name the AI processor as the privacy policy does, without its terms’ address', () => {
    expect(BRAND_BOOK_AI).toEqual({ name: 'Z.ai', models: 'GLM', region: 'Singapore' });
    expect(BRAND_BOOK_AI.name).toBe(BRAND_AI_PROCESSOR.name);
    expect(BRAND_BOOK_AI.region).toBe(BRAND_AI_PROCESSOR.region);
  });

  it('count the book’s twenty sections', () => {
    expect(BRAND_BOOK_SECTION_COUNT).toBe(20);
  });

  it('list every section’s title once, the opening first, then the four layers', () => {
    expect(BRAND_BOOK_CONTENTS.opening).toEqual(['Cover', 'Brand at a glance']);
    expect(BRAND_BOOK_CONTENTS.layers.map((layer) => layer.name)).toEqual([
      'Self',
      'Substance',
      'Position',
      'Expression',
    ]);
    const titles = [...BRAND_BOOK_CONTENTS.opening, ...BRAND_BOOK_CONTENTS.layers.flatMap((layer) => layer.sections)];
    expect(titles.toSorted()).toEqual(BOOK_SECTIONS.map((section) => section.title).toSorted());
    expect(BRAND_BOOK_CONTENTS.layers[0]?.sections).toEqual([
      'Primary archetype',
      'Secondary archetype and the blend',
      'Personality profile',
      'Values and motivations',
    ]);
  });
});
