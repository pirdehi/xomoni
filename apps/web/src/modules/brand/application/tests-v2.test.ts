import { describe, expect, it } from 'vitest';
import { ADA_ID, PROFILE } from '@test/fakes/brand';
import { BASIC_ANSWERS, V2_KEY, V2_LISTING, V2_TAKE_ID, fakeTestsV2Store, v2Take } from '@test/fakes/brand-v2';
import { ANSWER_V2_PROBLEMS } from '../domain/answers-v2';
import { BrandError } from '../domain/problems';
import type { AdvancedAccess } from '../domain/session-v2';
import type { RateLimiter } from './ports';
import {
  type AdvancedAccessPort,
  TestsV2Error,
  beginTestV2,
  continueAdvancedV2,
  finishLevelV2,
  loadTestV2,
  loadTestsV2,
  saveAnswersV2,
} from './tests-v2';

const allowAll: RateLimiter = () => ({ ok: true });
const access = (level: AdvancedAccess): AdvancedAccessPort => ({ advancedAccess: () => Promise.resolve(level) });
const write = (answers: Record<string, unknown>, sessionId = V2_TAKE_ID, test = V2_KEY) => ({
  test,
  sessionId,
  answers,
});

describe('loadTestsV2 (#617)', () => {
  it('lists each test with the person’s take and its progress at each level', async () => {
    const store = fakeTestsV2Store({}, v2Take({ answers: { v01: 4 } }));
    const result = await loadTestsV2(store, access('none'), ADA_ID);
    expect(result).toMatchObject({ ok: true, value: { profile: PROFILE, access: 'none' } });
    if (!result.ok) return;
    expect(result.value.cards[0]?.progress?.basic).toMatchObject({ done: 3, total: 14 });
  });

  it('turns a store’s failure into its problem', async () => {
    const store = fakeTestsV2Store({ tests: () => Promise.reject(new Error('down')) });
    expect(await loadTestsV2(store, access('none'), ADA_ID)).toMatchObject({ ok: false, problem: 'failed' });
  });
});

describe('loadTestV2', () => {
  it('reads one test and whether the advanced level is open', async () => {
    const result = await loadTestV2(fakeTestsV2Store(), access('active'), ADA_ID, V2_KEY);
    expect(result).toMatchObject({ ok: true, value: { access: 'active', test: { take: null } } });
  });

  it('reads no test for a key that isn’t one of the five, without asking the store', async () => {
    const store = fakeTestsV2Store();
    expect(await loadTestV2(store, access('none'), ADA_ID, 'archetypes')).toMatchObject({
      ok: true,
      value: { test: null, next: null },
    });
    expect(store.myTest).not.toHaveBeenCalled();
    expect(store.tests).not.toHaveBeenCalled();
  });

  it('names the next test in the order they are taken, and none after the last', async () => {
    const listing = (key: string, title: string) => ({ ...V2_LISTING, key, title });
    const store = fakeTestsV2Store({
      tests: () =>
        Promise.resolve([
          listing('personality', 'Personality'),
          listing(V2_KEY, 'Values'),
          listing('strengths-career', 'Strengths'),
        ]),
    });
    expect(await loadTestV2(store, access('active'), ADA_ID, V2_KEY)).toMatchObject({
      ok: true,
      value: { next: { key: 'strengths-career', title: 'Strengths' } },
    });
    const last = fakeTestsV2Store({
      tests: () => Promise.resolve([listing('personality', 'Personality'), listing(V2_KEY, 'Values')]),
    });
    expect(await loadTestV2(last, access('active'), ADA_ID, V2_KEY)).toMatchObject({ ok: true, value: { next: null } });
  });

  it('turns the list’s failure into its problem', async () => {
    const store = fakeTestsV2Store({ tests: () => Promise.reject(new Error('down')) });
    expect(await loadTestV2(store, access('active'), ADA_ID, V2_KEY)).toMatchObject({ ok: false, problem: 'failed' });
  });
});

describe('beginTestV2', () => {
  it('starts one of the five tests at basic', async () => {
    expect(await beginTestV2(fakeTestsV2Store(), V2_KEY)).toEqual({ ok: true, value: V2_TAKE_ID });
  });

  it('refuses a key that isn’t one of the five, and a person who hasn’t agreed', async () => {
    expect(await beginTestV2(fakeTestsV2Store(), 'archetypes')).toMatchObject({ problem: 'no_such_test' });
    const store = fakeTestsV2Store({ profile: () => Promise.resolve(null) });
    expect(await beginTestV2(store, V2_KEY)).toMatchObject({ problem: 'consent_required' });
    expect(store.start).not.toHaveBeenCalled();
  });
});

describe('saveAnswersV2', () => {
  const deps = (take = v2Take(), allow = allowAll) => ({ store: fakeTestsV2Store({}, take), allow });

  it('saves answers that fit, in the order given: a card, then the ranking after it', async () => {
    const { store, allow } = deps();
    const body = write({ 'c-family': 'very', 'value-cards': { order: ['c-family'] } });
    expect(await saveAnswersV2({ store, allow }, ADA_ID, body)).toEqual({ ok: true, value: { saved: 2 } });
    expect(store.saveAnswers).toHaveBeenCalledWith(V2_TAKE_ID, body.answers);
  });

  it('clears first: a gated section’s answers, then the section left', async () => {
    const take = v2Take({
      level: 'advanced',
      answers: {
        unlived: { optIn: true, adult: true, confirmed: ['ok-optional', 'ok-not-therapy'] },
        'mood-before': 3,
      },
    });
    const { store, allow } = deps(take);
    const body = write({ unlived: { optIn: false }, 'mood-before': null });
    expect(await saveAnswersV2({ store, allow }, ADA_ID, body)).toMatchObject({ ok: true });
  });

  it('refuses all when one doesn’t fit, naming it', async () => {
    const { store, allow } = deps();
    expect(await saveAnswersV2({ store, allow }, ADA_ID, write({ v01: 4, v02: 9 }))).toEqual({
      ok: false,
      problem: 'invalid_answer',
      items: { v02: ANSWER_V2_PROBLEMS.not_on_scale },
    });
    expect(store.saveAnswers).not.toHaveBeenCalled();
  });

  it('refuses an advanced question at basic, and clearing a key the test hasn’t', async () => {
    const { store, allow } = deps();
    expect(await saveAnswersV2({ store, allow }, ADA_ID, write({ v04: 3 }))).toMatchObject({
      items: { v04: ANSWER_V2_PROBLEMS.not_this_level },
    });
    expect(await saveAnswersV2({ store, allow }, ADA_ID, write({ nope: null }))).toMatchObject({
      items: { nope: ANSWER_V2_PROBLEMS.unknown_item },
    });
  });

  it('refuses past the limit, a body that isn’t a write, and a score riding along', async () => {
    const { store } = deps();
    const limited: RateLimiter = () => ({ ok: false, retryAfterMs: 1000 });
    expect(await saveAnswersV2({ store, allow: limited }, ADA_ID, write({ v01: 4 }))).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 1000,
    });
    expect(await saveAnswersV2({ store, allow: allowAll }, ADA_ID, 'nope')).toMatchObject({ problem: 'bad_input' });
    expect(
      await saveAnswersV2({ store, allow: allowAll }, ADA_ID, { ...write({ v01: 4 }), scores: { care: 100 } }),
    ).toMatchObject({ problem: 'bad_input' });
  });

  it('refuses another person’s take or an old one as not found, and a finished take', async () => {
    const other = '00000000-0000-4000-c000-000000000999';
    const { store, allow } = deps();
    expect(await saveAnswersV2({ store, allow }, ADA_ID, write({ v01: 4 }, other))).toMatchObject({
      problem: 'not_found',
    });
    const done = deps(v2Take({ status: 'completed' }));
    expect(await saveAnswersV2(done, ADA_ID, write({ v01: 4 }))).toMatchObject({ problem: 'finished' });
  });

  it('names the answer the database refused, and says when the take was finished meanwhile', async () => {
    const refusing = fakeTestsV2Store(
      {
        saveAnswers: () =>
          Promise.reject(new TestsV2Error('invalid_answer', 'trigger', { key: 'v01', problem: 'not_on_scale' })),
      },
      v2Take(),
    );
    expect(await saveAnswersV2({ store: refusing, allow: allowAll }, ADA_ID, write({ v01: 4 }))).toMatchObject({
      problem: 'invalid_answer',
      items: { v01: ANSWER_V2_PROBLEMS.not_on_scale },
    });
    const finished = fakeTestsV2Store(
      { saveAnswers: () => Promise.reject(new TestsV2Error('finished', 'rls')) },
      v2Take(),
    );
    expect(await saveAnswersV2({ store: finished, allow: allowAll }, ADA_ID, write({ v01: 4 }))).toMatchObject({
      problem: 'finished',
    });
    const signedOut = fakeTestsV2Store({ myTest: () => Promise.reject(new BrandError('signed_out', 'jwt')) });
    expect(await saveAnswersV2({ store: signedOut, allow: allowAll }, ADA_ID, write({ v01: 4 }))).toMatchObject({
      problem: 'signed_out',
    });
  });
});

describe('finishLevelV2', () => {
  it('finishes basic once every basic question is answered', async () => {
    const store = fakeTestsV2Store({}, v2Take({ answers: BASIC_ANSWERS }));
    expect(await finishLevelV2(store, V2_KEY, V2_TAKE_ID)).toEqual({ ok: true, value: 'basic' });
    expect(store.complete).toHaveBeenCalledWith(V2_TAKE_ID);
  });

  it('refuses with a question left, and counts a finished take as done', async () => {
    const open = fakeTestsV2Store({}, v2Take({ answers: { v01: 3 } }));
    expect(await finishLevelV2(open, V2_KEY, V2_TAKE_ID)).toMatchObject({ problem: 'incomplete' });
    expect(open.complete).not.toHaveBeenCalled();
    const done = fakeTestsV2Store({}, v2Take({ status: 'completed' }));
    expect(await finishLevelV2(done, V2_KEY, V2_TAKE_ID)).toEqual({ ok: true, value: 'basic' });
  });

  it('refuses another take or an id that isn’t one', async () => {
    const store = fakeTestsV2Store({}, v2Take());
    expect(await finishLevelV2(store, V2_KEY, 'nope')).toMatchObject({ problem: 'not_found' });
    expect(await finishLevelV2(store, V2_KEY, '00000000-0000-4000-c000-000000000999')).toMatchObject({
      problem: 'not_found',
    });
  });
});

describe('continueAdvancedV2', () => {
  const done = () => fakeTestsV2Store({}, v2Take({ status: 'completed', answers: BASIC_ANSWERS }));

  it('opens advanced only when the paid level is the person’s', async () => {
    const store = done();
    expect(await continueAdvancedV2({ store, access: access('active') }, ADA_ID, V2_KEY, V2_TAKE_ID)).toEqual({
      ok: true,
      value: null,
    });
    expect(store.continueAdvanced).toHaveBeenCalledWith(V2_TAKE_ID);
  });

  it('refuses without it, or once it expired, and before basic is finished', async () => {
    for (const level of ['none', 'expired'] as const) {
      const store = done();
      expect(await continueAdvancedV2({ store, access: access(level) }, ADA_ID, V2_KEY, V2_TAKE_ID)).toMatchObject({
        problem: 'advanced_locked',
      });
      expect(store.continueAdvanced).not.toHaveBeenCalled();
    }
    const open = fakeTestsV2Store({}, v2Take());
    expect(
      await continueAdvancedV2({ store: open, access: access('active') }, ADA_ID, V2_KEY, V2_TAKE_ID),
    ).toMatchObject({ problem: 'incomplete' });
  });

  it('counts a take at advanced as done, and says when the database refused the level', async () => {
    const at = fakeTestsV2Store({}, v2Take({ level: 'advanced' }));
    expect(await continueAdvancedV2({ store: at, access: access('none') }, ADA_ID, V2_KEY, V2_TAKE_ID)).toMatchObject({
      ok: true,
    });
    const locked = fakeTestsV2Store(
      { continueAdvanced: () => Promise.reject(new TestsV2Error('advanced_locked', 'db')) },
      v2Take({ status: 'completed' }),
    );
    expect(
      await continueAdvancedV2({ store: locked, access: access('active') }, ADA_ID, V2_KEY, V2_TAKE_ID),
    ).toMatchObject({ problem: 'advanced_locked' });
  });
});
