import { describe, expect, it } from 'vitest';
import { DONE_SESSION, PROFILE, RECORDS, fakeBrandStore } from '@test/fakes/brand';
import { PALETTE, visualBook } from '@test/fakes/brand-book';
import { bookReady, loadGlance } from './glance';

const READY = { ...PROFILE, stage: 'book_ready' };

describe('loading the brand at a glance (#566)', () => {
  it('reads the book, the goal and the primary archetype’s name once the book is ready', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(READY),
      currentBook: () => Promise.resolve(visualBook()),
    });
    const result = await loadGlance(store);
    expect(result).toMatchObject({
      ok: true,
      value: {
        // The latest finished take is DONE_SESSION, whose primary is the fox; its own version names it.
        primaryArchetype: 'The Fox',
        goal: PROFILE.goal,
        palette: PALETTE,
        fonts: { heading: 'Fraunces', body: 'Inter' },
      },
    });
    expect(store.session).toHaveBeenCalledWith(DONE_SESSION.id);
  });

  it('reads nothing past the profile before the book is ready', async () => {
    const store = fakeBrandStore();
    expect(await loadGlance(store)).toEqual({ ok: true, value: null });
    expect(store.currentBook).not.toHaveBeenCalled();
    expect(store.tests).not.toHaveBeenCalled();
    expect(await loadGlance(fakeBrandStore({ profile: () => Promise.resolve(null) }))).toEqual({
      ok: true,
      value: null,
    });
  });

  it('leaves out the archetype it can’t name: no take, no primary, or a session it can’t read', async () => {
    const ready = { profile: () => Promise.resolve(READY), currentBook: () => Promise.resolve(visualBook()) };
    const none = await loadGlance(fakeBrandStore({ ...ready, tests: () => Promise.resolve([]) }));
    expect(none.ok && none.value?.primaryArchetype).toBeNull();
    const noPrimary = RECORDS.map((record) =>
      record.scores && 'dimensions' in record.scores
        ? { ...record, scores: { dimensions: record.scores.dimensions } }
        : record,
    );
    const unranked = await loadGlance(fakeBrandStore({ ...ready, tests: () => Promise.resolve(noPrimary) }));
    expect(unranked.ok && unranked.value?.primaryArchetype).toBeNull();
    const gone = await loadGlance(fakeBrandStore({ ...ready, session: () => Promise.resolve(null) }));
    expect(gone.ok && gone.value?.primaryArchetype).toBeNull();
  });

  it('is nothing for a ready book with nothing to read', async () => {
    const store = fakeBrandStore({ profile: () => Promise.resolve(READY), currentBook: () => Promise.resolve(null) });
    expect(await loadGlance(store)).toEqual({ ok: true, value: null });
  });

  it('turns a store’s failure into its problem, never throwing', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(READY),
      currentBook: () => Promise.reject(new Error('down')),
    });
    expect(await loadGlance(store)).toMatchObject({ ok: false, problem: 'failed', detail: 'down' });
  });

  it('knows a ready book by the stage, book_ready or later', () => {
    expect(bookReady(READY)).toBe(true);
    expect(bookReady({ ...PROFILE, stage: 'book_edited' })).toBe(true);
    expect(bookReady({ ...PROFILE, stage: 'analysed' })).toBe(false);
    expect(bookReady({ ...PROFILE, stage: 'not-a-stage' })).toBe(false);
    expect(bookReady(null)).toBe(false);
  });
});
