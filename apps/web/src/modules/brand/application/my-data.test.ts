import { describe, expect, it, vi } from 'vitest';
import { deleteBrandData, exportBrandData, showsBrandDataCard } from './my-data';
import type { RateLimiter } from './ports';

const EXPORT = { format: 'xomoni-brand-export', version: 1, profile: { goal: 'Be known for design' }, tests: [] };
const NOW = () => new Date('2026-12-01T12:00:00Z');
const allowed: RateLimiter = () => ({ ok: true });

describe('showsBrandDataCard (#547)', () => {
  it('is true only when the person has brand data', async () => {
    await expect(showsBrandDataCard({ hasBrandData: vi.fn(async () => true) }, 'u1')).resolves.toBe(true);
    await expect(showsBrandDataCard({ hasBrandData: vi.fn(async () => false) }, 'u1')).resolves.toBe(false);
  });

  it('is false when it couldn’t be read, so the card never claims data it didn’t see', async () => {
    await expect(showsBrandDataCard({ hasBrandData: vi.fn(async () => null) }, 'u1')).resolves.toBe(false);
  });

  it('asks about the signed-in person', async () => {
    const hasBrandData = vi.fn(async () => true);
    await showsBrandDataCard({ hasBrandData }, 'u1');
    expect(hasBrandData).toHaveBeenCalledWith('u1');
  });
});

describe('exportBrandData (#547)', () => {
  it('gives the database’s export as indented JSON, named by the day', async () => {
    const exportMyData = vi.fn(async () => EXPORT);
    const outcome = await exportBrandData({ store: { exportMyData }, allow: allowed, now: NOW }, 'u1');
    expect(outcome).toEqual({
      ok: true,
      fileName: 'xomoni-brand-data-2026-12-01.json',
      json: `${JSON.stringify(EXPORT, null, 2)}\n`,
    });
    expect(JSON.parse((outcome as { json: string }).json)).toEqual(EXPORT);
    // The store is asked for the caller's own data: no one's id is passed to it.
    expect(exportMyData).toHaveBeenCalledWith();
  });

  it('refuses past the limit before the database is asked, with how long to wait', async () => {
    const exportMyData = vi.fn(async () => EXPORT);
    const allow = vi.fn<RateLimiter>(() => ({ ok: false, retryAfterMs: 42_000 }));
    await expect(exportBrandData({ store: { exportMyData }, allow, now: NOW }, 'u1')).resolves.toEqual({
      ok: false,
      problem: 'too_many',
      retryAfterMs: 42_000,
    });
    expect(allow).toHaveBeenCalledWith('u1');
    expect(exportMyData).not.toHaveBeenCalled();
  });

  it.each([
    ['the database failed', null],
    ['it answered something else', { format: 'xomoni-export', version: 1 }],
    ['it answered a later version', { format: 'xomoni-brand-export', version: 2 }],
  ])('is unavailable when %s, passing nothing on', async (_case, answer) => {
    await expect(
      exportBrandData({ store: { exportMyData: vi.fn(async () => answer) }, allow: allowed, now: NOW }, 'u1'),
    ).resolves.toEqual({ ok: false, problem: 'unavailable' });
  });
});

describe('deleteBrandData (#547)', () => {
  it('deletes once the word is typed exactly', async () => {
    const deleteMyData = vi.fn(async () => true);
    await expect(deleteBrandData({ deleteMyData }, 'delete')).resolves.toEqual({ ok: true });
    expect(deleteMyData).toHaveBeenCalledOnce();
  });

  it.each([['DELETE'], ['delete '], [''], [null]])('doesn’t ask the database when %j is typed', async (typed) => {
    const deleteMyData = vi.fn(async () => true);
    await expect(deleteBrandData({ deleteMyData }, typed)).resolves.toEqual({ ok: false, problem: 'not_confirmed' });
    expect(deleteMyData).not.toHaveBeenCalled();
  });

  it('is unavailable when the database failed', async () => {
    await expect(deleteBrandData({ deleteMyData: vi.fn(async () => false) }, 'delete')).resolves.toEqual({
      ok: false,
      problem: 'unavailable',
    });
  });
});
