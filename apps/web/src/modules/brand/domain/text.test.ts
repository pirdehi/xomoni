import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { charCount, issueLines, plainText } from './text';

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
    expect(field.parse('<b>')).toBe('<b>');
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
