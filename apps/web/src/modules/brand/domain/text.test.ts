import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MARKUP_TAG, charCount, hasMarkup, issueLines, plainText } from './text';

describe('charCount', () => {
  it('counts code points, as Postgres counts characters', () => {
    expect(charCount('')).toBe(0);
    expect(charCount('brand')).toBe(5);
    // One emoji is two UTF-16 units but one character.
    expect('🦉'.length).toBe(2);
    expect(charCount('🦉')).toBe(1);
    expect(charCount('سلام')).toBe(4);
  });
});

describe('plainText', () => {
  const field = plainText(3);

  it('keeps text exactly as written', () => {
    expect(field.parse(' ab')).toBe(' ab');
    expect(field.parse('a<b')).toBe('a<b');
  });

  it('refuses HTML and XML tags, whatever their case or attributes (#542)', () => {
    const long = plainText(200);
    for (const text of [
      '<b>',
      '</p>',
      'Hi <B>there</B>',
      '<br/>',
      '<br />',
      '<img src=x onerror=alert(1)>',
      '<script>alert(1)</script>',
      '<a href="https://example.com">link</a>',
      '<!-- a comment -->',
      '<!DOCTYPE html>',
      '<svg><circle/></svg>',
      'Line one\n<p>\nline two',
    ]) {
      const result = long.safeParse(text);
      expect(result.success, text).toBe(false);
      expect(result.error?.issues.map((issue) => issue.message)).toContain('Plain text only, with no HTML tags.');
    }
  });

  it('keeps a literal "<" in prose (#542)', () => {
    const long = plainText(200);
    for (const text of [
      '< 5 years in the field',
      'Teams of <10 people',
      'x <= 3 and y >= 2',
      'I <3 clear writing',
      'Price < $50 > nothing',
      '1 < 2',
      'a <-> b',
      'Use the [placeholder] notation',
      '>> quoted',
    ])
      expect(long.safeParse(text).success, text).toBe(true);
  });

  it('refuses blank text', () => {
    expect(field.safeParse('').success).toBe(false);
    expect(field.safeParse('  \n').success).toBe(false);
  });

  it('counts the limit in characters, not UTF-16 units', () => {
    expect(field.safeParse('🦉🦉🦉').success).toBe(true);
    expect(field.safeParse('🦉🦉🦉🦉').success).toBe(false);
    expect(field.safeParse('abcd').error?.issues[0]?.message).toBe('At most 3 characters.');
  });

  it('refuses what isn’t text', () => {
    expect(field.safeParse(12).success).toBe(false);
    expect(field.safeParse(null).success).toBe(false);
  });
});

describe('hasMarkup', () => {
  it('finds a tag anywhere in a text, by MARKUP_TAG', () => {
    expect(hasMarkup('plain words')).toBe(false);
    expect(hasMarkup('ends with <i>')).toBe(true);
    expect(hasMarkup('< b >')).toBe(false);
    expect(MARKUP_TAG.flags).toContain('i');
  });
});

describe('issueLines', () => {
  it('puts where before what', () => {
    const schema = z.object({ items: z.array(z.object({ key: z.string() })) });
    const result = schema.safeParse({ items: [{ key: 1 }] });
    expect(result.success).toBe(false);
    expect(issueLines(result.error!)).toEqual([expect.stringMatching(/^items\.0\.key: /)]);
  });

  it('says a problem with the whole value without a path', () => {
    const result = z.string().safeParse(1);
    expect(issueLines(result.error!)).toEqual([result.error!.issues[0]!.message]);
  });
});
