import { describe, expect, it, vi } from 'vitest';
import {
  ACTIVE,
  ADA_ID,
  DONE_SESSION,
  OPEN_SESSION,
  PROFILE,
  QUESTIONS_SESSION,
  RECORDS,
  SESSIONS,
  fakeBrandStore,
} from '@test/fakes/brand';
import { ANSWER_PROBLEMS } from '../domain/answers';
import { BrandError } from '../domain/problems';
import { BRAND_CONSENT_VERSION, START_PROBLEMS } from '../domain/start';
import type { BrandStore, RateLimiter } from './ports';
import {
  beginTest,
  finishTest,
  loadOverview,
  loadProfile,
  loadResult,
  loadSession,
  saveAnswers,
  startBrand,
} from './use-cases';

const allowAll: RateLimiter = () => ({ ok: true });
const FORM = { goal: 'Be known', role: 'Writer', careerStage: 'Mid-career', adult: 'on', consent: 'on' };

describe('startBrand (#541)', () => {
  it('records the goal, role and stage with the consent’s current version', async () => {
    const store = fakeBrandStore();
    expect(await startBrand(store, FORM)).toEqual({ ok: true, value: null });
    expect(store.start).toHaveBeenCalledWith(
      { goal: 'Be known', role: 'Writer', careerStage: 'Mid-career' },
      BRAND_CONSENT_VERSION,
    );
  });

  it('records nothing for a form with wrong fields, and names them', async () => {
    const store = fakeBrandStore();
    expect(await startBrand(store, { ...FORM, consent: undefined })).toEqual({
      ok: false,
      problem: 'bad_input',
      fields: { consent: START_PROBLEMS.consent },
    });
    expect(store.start).not.toHaveBeenCalled();
  });

  it('turns the store’s refusal into its problem', async () => {
    const store = fakeBrandStore({ start: () => Promise.reject(new BrandError('signed_out', 'brand_start: 42501')) });
    expect(await startBrand(store, FORM)).toMatchObject({ ok: false, problem: 'signed_out' });
  });
});

describe('beginTest', () => {
  it('begins one of the four tests, or picks up its take in progress', async () => {
    const store = fakeBrandStore();
    expect(await beginTest(store, 'archetypes')).toEqual({ ok: true, value: SESSIONS.open });
    expect(store.startTest).toHaveBeenCalledWith('archetypes');
  });

  it('refuses any other key without asking the store', async () => {
    const store = fakeBrandStore();
    for (const key of ['mbti', '', 42, null, 'archetypes; drop'])
      expect(await beginTest(store, key)).toEqual({ ok: false, problem: 'no_such_test' });
    expect(store.startTest).not.toHaveBeenCalled();
  });

  it('says when the consent comes first', async () => {
    const store = fakeBrandStore({ startTest: () => Promise.reject(new BrandError('consent_required', 'hint')) });
    expect(await beginTest(store, 'values')).toMatchObject({ ok: false, problem: 'consent_required' });
  });
});

describe('saveAnswers', () => {
  const write = (answers: Record<string, unknown>, sessionId: string = SESSIONS.open) => ({ sessionId, answers });

  it('saves answers to the person’s own test in progress', async () => {
    const store = fakeBrandStore();
    expect(await saveAnswers({ store, allow: allowAll }, ADA_ID, write({ a04: 3, a05: null }))).toEqual({
      ok: true,
      value: { saved: 2 },
    });
    expect(store.saveAnswers).toHaveBeenCalledWith(SESSIONS.open, { a04: 3, a05: null });
  });

  it('counts each write against the person’s limit before anything else', async () => {
    const store = fakeBrandStore();
    const allow = vi.fn<RateLimiter>(() => ({ ok: false, retryAfterMs: 4_000 }));
    expect(await saveAnswers({ store, allow }, ADA_ID, write({ a04: 3 }))).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 4_000,
    });
    expect(allow).toHaveBeenCalledWith(ADA_ID);
    expect(store.session).not.toHaveBeenCalled();
  });

  it('refuses a body that isn’t a write, and one that carries scores', async () => {
    const store = fakeBrandStore();
    for (const body of [undefined, {}, write({}), { ...write({ a01: 3 }), scores: { fox: 100 } }])
      expect(await saveAnswers({ store, allow: allowAll }, ADA_ID, body)).toEqual({ ok: false, problem: 'bad_input' });
    expect(store.saveAnswers).not.toHaveBeenCalled();
  });

  it('refuses another person’s session as one that doesn’t exist', async () => {
    const store = fakeBrandStore();
    const someoneElses = '00000000-0000-4000-b000-0000000000ff';
    expect(await saveAnswers({ store, allow: allowAll }, ADA_ID, write({ a01: 3 }, someoneElses))).toEqual({
      ok: false,
      problem: 'not_found',
    });
    expect(store.saveAnswers).not.toHaveBeenCalled();
  });

  it('refuses a finished test', async () => {
    const store = fakeBrandStore();
    expect(await saveAnswers({ store, allow: allowAll }, ADA_ID, write({ a01: 3 }, SESSIONS.second))).toEqual({
      ok: false,
      problem: 'finished',
    });
  });

  it('refuses the whole write when any answer doesn’t fit, naming each', async () => {
    const store = fakeBrandStore();
    expect(await saveAnswers({ store, allow: allowAll }, ADA_ID, write({ a01: 3, a02: 9, zz: null }))).toEqual({
      ok: false,
      problem: 'invalid_answer',
      items: { a02: ANSWER_PROBLEMS.not_on_scale, zz: ANSWER_PROBLEMS.unknown_item },
    });
    const questions = await saveAnswers(
      { store, allow: allowAll },
      ADA_ID,
      write({ role: 'x'.repeat(41), stage: 'Middle' }, SESSIONS.questions),
    );
    expect(questions).toMatchObject({
      problem: 'invalid_answer',
      items: { role: ANSWER_PROBLEMS.too_long, stage: ANSWER_PROBLEMS.not_an_option },
    });
    expect(store.saveAnswers).not.toHaveBeenCalled();
  });

  it('names the item the database refused, and turns other failures into theirs', async () => {
    const refused = new BrandError('invalid_answer', 'trigger', { key: 'a01', problem: 'not_on_scale' });
    const store = fakeBrandStore({ saveAnswers: () => Promise.reject(refused) });
    expect(await saveAnswers({ store, allow: allowAll }, ADA_ID, write({ a01: 3 }))).toEqual({
      ok: false,
      problem: 'invalid_answer',
      detail: 'trigger',
      items: { a01: ANSWER_PROBLEMS.not_on_scale },
    });
    const unnamed = fakeBrandStore({ saveAnswers: () => Promise.reject(new BrandError('invalid_answer', 'batch')) });
    expect(await saveAnswers({ store: unnamed, allow: allowAll }, ADA_ID, write({ a01: 3 }))).toEqual({
      ok: false,
      problem: 'invalid_answer',
      detail: 'batch',
    });
    const down = fakeBrandStore({ session: () => Promise.reject(new Error('network')) });
    expect(await saveAnswers({ store: down, allow: allowAll }, ADA_ID, write({ a01: 3 }))).toEqual({
      ok: false,
      problem: 'failed',
      detail: 'network',
    });
    const odd = fakeBrandStore({ session: vi.fn<BrandStore['session']>().mockRejectedValue('string') });
    expect(await saveAnswers({ store: odd, allow: allowAll }, ADA_ID, write({ a01: 3 }))).toMatchObject({
      detail: 'string',
    });
  });
});

describe('finishTest', () => {
  const complete = {
    ...OPEN_SESSION,
    answers: Object.fromEntries(OPEN_SESSION.instrument.items.map((i) => [i.key, 3])),
  };

  it('finishes a complete test; the store scores it', async () => {
    const store = fakeBrandStore({ session: () => Promise.resolve(complete) });
    expect(await finishTest(store, SESSIONS.open)).toEqual({ ok: true, value: SESSIONS.open });
    expect(store.completeTest).toHaveBeenCalledWith(SESSIONS.open);
  });

  it('says what is missing before asking the database', async () => {
    const store = fakeBrandStore();
    expect(await finishTest(store, SESSIONS.open)).toEqual({ ok: false, problem: 'incomplete' });
    expect(store.completeTest).not.toHaveBeenCalled();
  });

  it('takes a finished test as done, so a second press goes to the same result', async () => {
    const store = fakeBrandStore();
    expect(await finishTest(store, SESSIONS.second)).toEqual({ ok: true, value: SESSIONS.second });
    expect(store.completeTest).not.toHaveBeenCalled();
  });

  it('refuses an id that isn’t one, and another person’s session', async () => {
    const store = fakeBrandStore();
    expect(await finishTest(store, '../x')).toEqual({ ok: false, problem: 'not_found' });
    expect(await finishTest(store, '00000000-0000-4000-b000-0000000000ff')).toEqual({
      ok: false,
      problem: 'not_found',
    });
  });

  it('turns the database’s refusal into its problem', async () => {
    const store = fakeBrandStore({
      session: () => Promise.resolve(complete),
      completeTest: () => Promise.reject(new BrandError('incomplete', 'hint incomplete')),
    });
    expect(await finishTest(store, SESSIONS.open)).toMatchObject({ ok: false, problem: 'incomplete' });
  });
});

describe('the loads', () => {
  it('reads the profile', async () => {
    expect(await loadProfile(fakeBrandStore())).toEqual({ ok: true, value: PROFILE });
  });

  it('reads the overview: one card per active test, from every take', async () => {
    const result = await loadOverview(fakeBrandStore());
    expect(result.ok && result.value.cards.map((card) => [card.instrument.key, card.state])).toEqual([
      ['archetypes', 'in_progress'],
      ['big-five', 'not_started'],
      ['values', 'not_started'],
      ['professional', 'in_progress'],
    ]);
    expect(result.ok && result.value.profile).toEqual(PROFILE);
    expect(ACTIVE).toHaveLength(4);
  });

  it('says when the overview couldn’t be read', async () => {
    const store = fakeBrandStore({ tests: () => Promise.reject(new Error('down')) });
    expect(await loadOverview(store)).toEqual({ ok: false, problem: 'failed', detail: 'down' });
  });

  it('reads a session with the profile; another person’s or a malformed id is none', async () => {
    const store = fakeBrandStore();
    expect(await loadSession(store, SESSIONS.questions)).toEqual({
      ok: true,
      value: { profile: PROFILE, session: QUESTIONS_SESSION },
    });
    expect(await loadSession(store, 'nope')).toEqual({ ok: true, value: { profile: PROFILE, session: null } });
    expect(store.session).toHaveBeenCalledTimes(1);
  });

  it('reads a result with the take before it', async () => {
    const store = fakeBrandStore();
    const result = await loadResult(store, SESSIONS.second);
    expect(result).toEqual({ ok: true, value: { session: DONE_SESSION, previous: RECORDS[0] } });
  });

  it('reads no result for another person’s session or a malformed id', async () => {
    const store = fakeBrandStore();
    expect(await loadResult(store, '00000000-0000-4000-b000-0000000000ff')).toEqual({
      ok: true,
      value: { session: null, previous: null },
    });
    expect(await loadResult(store, 'nope')).toEqual({ ok: true, value: { session: null, previous: null } });
    const down = fakeBrandStore({ session: () => Promise.reject(new Error('down')) });
    expect(await loadResult(down, SESSIONS.second)).toMatchObject({ ok: false, problem: 'failed' });
  });
});
