import { afterEach, describe, expect, it, vi } from 'vitest';
import { DONE_SESSION, PROFILE, RECORDS, fakeBrandStore } from '@test/fakes/brand';
import { PALETTE, visualBook } from '@test/fakes/brand-book';
import { fiveResults } from '@test/fakes/brand-v2';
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

describe('the glance’s primary archetype on the five tests (#680)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  afterEach(() => error.mockClear());
  const ready = () =>
    fakeBrandStore({ profile: () => Promise.resolve(READY), currentBook: () => Promise.resolve(visualBook()) });
  const primaryOf = async (store: ReturnType<typeof fakeBrandStore>, results?: Parameters<typeof loadGlance>[1]) => {
    const result = await loadGlance(store, results);
    return result.ok ? result.value?.primaryArchetype : 'failed';
  };

  it('names the archetype and shadow test’s lead for a person with both, reading nothing of the four', async () => {
    const store = ready();
    expect(await primaryOf(store, fiveResults('basic'))).toBe('Sample sage');
    expect(store.tests).not.toHaveBeenCalled();
    expect(store.session).not.toHaveBeenCalled();
  });

  it('names the five’s lead for a person who took only the five', async () => {
    const store = fakeBrandStore({
      profile: () => Promise.resolve(READY),
      currentBook: () => Promise.resolve(visualBook()),
      tests: () => Promise.resolve([]),
    });
    expect(await primaryOf(store, fiveResults('advanced', ['archetype-shadow']))).toBe('Sample sage');
  });

  it('keeps the four’s for a person who took only the four, while the five are on', async () => {
    const results = fiveResults('basic', ['personality']);
    expect(await primaryOf(ready(), results)).toBe('The Fox');
    expect(results.resultInput).toHaveBeenCalledWith('archetype-shadow');
  });

  it('reads only the four’s while the five tests are off or a sample (no store given)', async () => {
    expect(await primaryOf(ready())).toBe('The Fox');
  });

  it('falls back to the four’s when the five’s result can’t be read, and logs it', async () => {
    const results = { resultInput: vi.fn(() => Promise.reject(new Error('down'))) };
    expect(await primaryOf(ready(), results)).toBe('The Fox');
    expect(error).toHaveBeenCalledWith('brand: a v2 result could not be read', 'archetype-shadow', 'down');
  });

  it('reads none of the five before the book is ready', async () => {
    const results = fiveResults('basic');
    expect(await loadGlance(fakeBrandStore(), results)).toEqual({ ok: true, value: null });
    expect(results.resultInput).not.toHaveBeenCalled();
  });
});
