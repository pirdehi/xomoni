import { describe, expect, it, vi } from 'vitest';
import {
  ADA_ID,
  ANALYSES,
  COACH_ANSWER,
  COACH_MESSAGES,
  DEFAULT_REFUSAL,
  PROFILE,
  SAFE_FALLBACK,
  TAKEN,
  analysisContent,
  analysisRecord,
  analysisSummary,
  fakeBrandAi,
  fakeBrandStore,
  testedStore,
} from '@test/fakes/brand';
import { fiveResults } from '@test/fakes/brand-v2';
import type { CoachInput } from '../domain/ai-input';
import { COACH_LIMITS } from '../domain/coach';
import { CHATS_SHOWN } from '../domain/coach-chats';
import { BrandError } from '../domain/problems';
import { TEST_KEYS } from '../domain/instrument-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { askCoach, deleteChat, loadChat, loadXomoni } from './coach';
import { oneAtATime } from './one-at-a-time';
import type { BrandStore, OneAtATime, RateLimiter } from './ports';

const allowAll: RateLimiter = () => ({ ok: true });

function deps(
  store: BrandStore,
  over: { ai?: ReturnType<typeof fakeBrandAi>; allow?: RateLimiter; once?: OneAtATime } = {},
) {
  return { store, ai: over.ai ?? fakeBrandAi(), allow: over.allow ?? allowAll, once: over.once ?? oneAtATime() };
}

/** What the brand AI was told on its `n`th question (from 0). */
function told(ai: ReturnType<typeof fakeBrandAi>, n = 0) {
  const call = vi.mocked(ai.coach).mock.calls[n];
  if (!call) throw new Error('not asked');
  const [question, history, input] = call;
  return { question, history, input };
}

/** A reply of the brand AI's. */
const reply = (answer: string, inDomain: boolean, guarded: 'none' | 'refused' | 'unsafe') =>
  Promise.resolve({ ok: true as const, value: { answer, inDomain, guarded }, model: 'fake', promptVersion: 1 });

/** A failure of the brand AI's. */
const failure = (kind: string) => Promise.resolve({ ok: false as const, failure: kind });

describe('loadXomoni: the window before a chat is opened (#748)', () => {
  it('lists the person’s chats newest first, with the questions left and the next step', async () => {
    const store = fakeBrandStore();
    const older = await store.startCoachChat('Older chat');
    const newer = await store.startCoachChat('Newer chat');
    const result = await loadXomoni(store, fakeBrandAi());
    expect(result).toMatchObject({ ok: true, value: { consented: true, questionsLeft: 20, nextStep: 'tests' } });
    if (!result.ok) throw new Error('loaded');
    expect(result.value.chats.map((chat) => chat.id)).toEqual([newer.id, older.id]);
    expect(store.coachChats).toHaveBeenCalledWith(CHATS_SHOWN);
  });

  it('has no chats before the first question, and no count when the budget can’t be read', async () => {
    const ai = fakeBrandAi({ callsLeftToday: () => Promise.resolve(null) });
    expect(await loadXomoni(fakeBrandStore(), ai)).toMatchObject({
      ok: true,
      value: { chats: [], questionsLeft: null },
    });
  });

  it('says no questions are left once the day’s calls are under two', async () => {
    const ai = fakeBrandAi({ callsLeftToday: () => Promise.resolve(1) });
    expect(await loadXomoni(fakeBrandStore(), ai)).toMatchObject({ ok: true, value: { questionsLeft: 0 } });
  });

  it('says a person without the consent can’t ask yet, and has no next step once the analyses are made', async () => {
    const none = fakeBrandStore({ profile: () => Promise.resolve(null) });
    expect(await loadXomoni(none, fakeBrandAi())).toMatchObject({ ok: true, value: { consented: false } });
    const analysed = fakeBrandStore({ profile: () => Promise.resolve({ ...PROFILE, stage: 'analysed' }) });
    expect(await loadXomoni(analysed, fakeBrandAi())).toMatchObject({ ok: true, value: { nextStep: null } });
  });

  it('turns a store that failed into a problem', async () => {
    const store = fakeBrandStore({ coachChats: () => Promise.reject(new Error('down')) });
    expect(await loadXomoni(store, fakeBrandAi())).toMatchObject({ ok: false, problem: 'failed', detail: 'down' });
  });

  it('points to the five tests until each has a finished level (#680)', async () => {
    expect(await loadXomoni(fakeBrandStore(), fakeBrandAi(), fiveResults('basic', TEST_KEYS.slice(1)))).toMatchObject({
      ok: true,
      value: { nextStep: 'tests', testSet: 'five' },
    });
    expect(await loadXomoni(fakeBrandStore(), fakeBrandAi())).toMatchObject({ ok: true, value: { testSet: 'four' } });
  });
});

describe('loadChat: one chat opened (#748)', () => {
  it('shows the chat’s own messages with each one’s kind, read for that chat alone', async () => {
    const store = fakeBrandStore({ coachMessages: vi.fn(() => Promise.resolve(COACH_MESSAGES)) });
    const chat = await store.startCoachChat('My bio');
    const result = await loadChat(store, fakeBrandAi(), chat.id);
    expect(result).toMatchObject({ ok: true, value: { chat: { id: chat.id, title: 'My bio' } } });
    if (!result.ok) throw new Error('loaded');
    expect(result.value.entries.map((entry) => entry.kind)).toEqual([
      'question',
      'answer',
      'question',
      'refusal',
      'question',
      'safety',
      'question',
      'answer',
    ]);
    expect(store.coachMessages).toHaveBeenCalledWith(COACH_LIMITS.shownMessages, chat.id);
  });

  it('is not found for a chat that isn’t the person’s, or an id that is no chat’s, reading no message', async () => {
    const store = fakeBrandStore();
    for (const id of ['00000000-0000-4000-c000-000000000999', 'not-an-id', null, 7])
      expect(await loadChat(store, fakeBrandAi(), id), String(id)).toMatchObject({ ok: false, problem: 'not_found' });
    expect(store.coachMessages).not.toHaveBeenCalled();
  });

  it('turns a store that failed into a problem', async () => {
    const store = fakeBrandStore({ coachChat: () => Promise.reject(new Error('down')) });
    expect(await loadChat(store, fakeBrandAi(), '00000000-0000-4000-c000-000000000001')).toMatchObject({
      ok: false,
      problem: 'failed',
    });
  });
});

describe('deleteChat (#748)', () => {
  it('deletes one of the person’s chats, which is then gone from the history', async () => {
    const store = fakeBrandStore();
    const chat = await store.startCoachChat('To delete');
    expect(await deleteChat(store, chat.id)).toEqual({ ok: true, value: { id: chat.id } });
    expect(await store.coachChats(50)).toEqual([]);
  });

  it('is not found for a chat that isn’t the person’s, or an id that is no chat’s', async () => {
    const store = fakeBrandStore();
    expect(await deleteChat(store, '00000000-0000-4000-c000-000000000999')).toMatchObject({
      ok: false,
      problem: 'not_found',
    });
    expect(await deleteChat(store, "x' or 1=1")).toMatchObject({ ok: false, problem: 'not_found' });
    expect(store.deleteCoachChat).toHaveBeenCalledTimes(1);
  });

  it('turns a store that failed into a problem', async () => {
    const store = fakeBrandStore({ deleteCoachChat: () => Promise.reject(new Error('down')) });
    expect(await deleteChat(store, '00000000-0000-4000-c000-000000000001')).toMatchObject({
      ok: false,
      problem: 'failed',
    });
  });
});

describe('askCoach: the question (#546)', () => {
  it('is refused past the person’s limit before anything is read', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi();
    const result = await askCoach(
      deps(store, { ai, allow: () => ({ ok: false, retryAfterMs: 4000 }) }),
      ADA_ID,
      'My brand?',
    );
    expect(result).toEqual({ ok: false, problem: 'rate_limited', retryAfterMs: 4000 });
    expect(store.profile).not.toHaveBeenCalled();
    expect(ai.coach).not.toHaveBeenCalled();
  });

  it.each([
    ['', 'blank_answer'],
    ['   \n ', 'blank_answer'],
    ['x'.repeat(COACH_LIMITS.questionChars + 1), 'too_large'],
    [undefined, 'bad_input'],
    [42, 'bad_input'],
    [{ question: 'My brand?' }, 'bad_input'],
  ])('refuses %j as %s, asking and storing nothing', async (question, problem) => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi();
    expect(await askCoach(deps(store, { ai }), ADA_ID, question)).toEqual({ ok: false, problem });
    expect(ai.coach).not.toHaveBeenCalled();
    expect(store.addCoachMessage).not.toHaveBeenCalled();
  });

  it('needs the consent', async () => {
    for (const profile of [null, { ...PROFILE, consentVersion: 'old' }]) {
      const store = fakeBrandStore({ profile: () => Promise.resolve(profile) });
      const ai = fakeBrandAi();
      expect(await askCoach(deps(store, { ai }), ADA_ID, 'My brand?')).toEqual({
        ok: false,
        problem: 'consent_required',
      });
      expect(ai.coach).not.toHaveBeenCalled();
    }
  });

  it('runs one question at a time per person', async () => {
    const store = fakeBrandStore();
    const busy: OneAtATime = () => Promise.resolve({ busy: true });
    expect(await askCoach(deps(store, { once: busy }), ADA_ID, 'My brand?')).toEqual({ ok: false, problem: 'busy' });
    const keys: string[] = [];
    const recording: OneAtATime = (key, work) => {
      keys.push(key);
      return oneAtATime()(key, work);
    };
    await askCoach(deps(store, { once: recording }), ADA_ID, 'My brand?');
    expect(keys).toEqual([`${ADA_ID}:coach`]);
  });
});

describe('askCoach: the answer (#546)', () => {
  it('stores the question as typed, then the answer, both in the domain, and shows them', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi();
    const question = '  <b>How</b> do I position my brand?\n';
    const result = await askCoach(deps(store, { ai }), ADA_ID, question);
    expect(result).toMatchObject({
      ok: true,
      value: {
        chat: { title: '<b>How</b> do I position my brand?' },
        question: { kind: 'question', text: question },
        answer: { kind: 'answer', text: COACH_ANSWER },
        questionsLeft: 20,
      },
    });
    // The first question started a chat, titled after it, and both messages are in it (#748).
    const chats = await store.coachChats(50);
    expect(chats).toHaveLength(1);
    const chatId = chats[0]?.id;
    expect(vi.mocked(store.addCoachMessage).mock.calls).toEqual([
      ['user', question, true, chatId],
      ['assistant', COACH_ANSWER, true, chatId],
    ]);
    expect(told(ai).question).toBe(question);
  });

  it('stores a refusal with in_domain false, and shows the fixed copy as a refusal', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi({ coach: vi.fn(() => reply(DEFAULT_REFUSAL, false, 'refused')) });
    const result = await askCoach(deps(store, { ai }), ADA_ID, 'Give me a pasta recipe.');
    expect(result).toMatchObject({ ok: true, value: { answer: { kind: 'refusal', text: DEFAULT_REFUSAL } } });
    expect(vi.mocked(store.addCoachMessage).mock.calls).toEqual([
      ['user', 'Give me a pasta recipe.', false, expect.any(String)],
      ['assistant', DEFAULT_REFUSAL, false, expect.any(String)],
    ]);
  });

  it('stores the safe fallback for a clinical answer, and shows it as one', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi({ coach: vi.fn(() => reply(SAFE_FALLBACK, true, 'unsafe')) });
    const result = await askCoach(deps(store, { ai }), ADA_ID, 'Is my personality a disorder?');
    expect(result).toMatchObject({ ok: true, value: { answer: { kind: 'safety', text: SAFE_FALLBACK } } });
    expect(store.addCoachMessage).toHaveBeenLastCalledWith('assistant', SAFE_FALLBACK, true, expect.any(String));
  });

  it.each([
    ['rate_limited', 'ai_busy'],
    ['timeout', 'ai_busy'],
    ['invalid_output', 'ai_retry'],
    ['quota_exhausted', 'ai_tomorrow'],
    ['budget_exhausted', 'ai_tomorrow'],
    ['unavailable', 'ai_unavailable'],
    ['unauthenticated', 'signed_out'],
    ['something new', 'failed'],
  ])('stores nothing when the brand AI fails with %s, and says %s', async (kind, problem) => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi({ coach: vi.fn(() => failure(kind)) });
    expect(await askCoach(deps(store, { ai }), ADA_ID, 'My brand?')).toEqual({
      ok: false,
      problem,
      detail: `coach: ${kind}`,
    });
    expect(store.addCoachMessage).not.toHaveBeenCalled();
  });

  it('says it failed when a message can’t be stored, never the database’s words', async () => {
    const store = fakeBrandStore({
      addCoachMessage: () => Promise.reject(new BrandError('too_large', 'brand_coach_messages: check violated')),
    });
    expect(await askCoach(deps(store), ADA_ID, 'My brand?')).toMatchObject({ ok: false, problem: 'too_large' });
    const down = fakeBrandStore({ currentBook: () => Promise.reject(new Error('down')) });
    expect(await askCoach(deps(down), ADA_ID, 'My brand?')).toMatchObject({ ok: false, problem: 'failed' });
  });
});

describe('askCoach: what the brand AI is told (#546)', () => {
  it('sends the latest good exchanges as history, never a refused one or a safe fallback', async () => {
    const store = fakeBrandStore({ coachMessages: vi.fn(() => Promise.resolve(COACH_MESSAGES)) });
    const ai = fakeBrandAi();
    const chat = await store.startCoachChat('My bio');
    await askCoach(deps(store, { ai }), ADA_ID, 'And my bio?', chat.id);
    expect(told(ai).history).toEqual([
      { role: 'user', content: 'How do I describe my brand?' },
      { role: 'assistant', content: COACH_ANSWER },
      { role: 'user', content: 'What headline fits my results?' },
      { role: 'assistant', content: 'Try: Technical writer who makes APIs feel obvious.' },
    ]);
    // That chat's own memory alone (#748).
    expect(store.coachMessages).toHaveBeenCalledWith(60, chat.id);
  });

  it('sends what the person has so far, before the tests are done: no session, interview or analysis read', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi();
    await askCoach(deps(store, { ai }), ADA_ID, 'My brand?');
    const { input } = told(ai);
    expect(input).toEqual({
      profile: { goal: 'Be known for clear writing', role: 'Technical writer', career_stage: 'Mid-career' },
      scores: { archetypes: expect.any(Object) as unknown },
      answers: { professional: {} },
    });
    expect(store.session).not.toHaveBeenCalled();
    expect(store.analysis).not.toHaveBeenCalled();
  });

  it('sends the questionnaire, the interview, the latest analysis of each kind and the book once there', async () => {
    const older = analysisSummary('archetype', { id: ANALYSES.older, createdAt: '2026-11-30T13:00:00Z' });
    const store = testedStore(
      { answered: 6, finished: true },
      {
        analyses: () => Promise.resolve([older, analysisSummary('archetype'), analysisSummary('personality')]),
        analysis: vi.fn((id: string) =>
          Promise.resolve(
            id === ANALYSES.archetype
              ? analysisRecord('archetype')
              : id === ANALYSES.personality
                ? analysisRecord('personality')
                : analysisRecord('archetype', { content: { key: 'archetype', title: 'Old', blocks: [] } }),
          ),
        ),
        currentBook: () =>
          Promise.resolve([
            { key: 'cover', title: 'Ada Lovelace', blocks: [{ type: 'heading', text: 'Ada Lovelace' }] },
            { key: 'story', title: 'Ada', blocks: [{ type: 'paragraph', text: 'Clear writing.' }] },
          ]),
      },
    );
    const ai = fakeBrandAi();
    await askCoach(deps(store, { ai }), ADA_ID, 'My brand?');
    const input: CoachInput = told(ai).input;
    expect(input.answers.professional).toEqual({ role: 'Writer', stage: 'Late', skills: ['Writing'], years: 9 });
    expect(store.session).toHaveBeenCalledWith(TAKEN.professional);
    expect(input.interview).toHaveLength(6);
    expect(input.analyses).toEqual({
      archetype: analysisContent('archetype'),
      personality: analysisContent('personality'),
    });
    expect(store.analysis).not.toHaveBeenCalledWith(ANALYSES.older);
    expect(input.book).toEqual([
      { key: 'story', title: 'Ada', blocks: [{ type: 'paragraph', text: 'Clear writing.' }] },
    ]);
  });

  it('never tells the brand AI the person’s name, email or id', async () => {
    const profile = { ...PROFILE, name: 'Ada Lovelace', email: 'ada@example.com' } as typeof PROFILE;
    const store = fakeBrandStore({ profile: () => Promise.resolve(profile) });
    const ai = fakeBrandAi();
    await askCoach(deps(store, { ai }), ADA_ID, 'My brand?');
    const sent = JSON.stringify(told(ai));
    for (const word of ['Ada Lovelace', 'ada@example.com', ADA_ID, 'consent']) expect(sent, word).not.toContain(word);
  });

  it('sends the five tests’ readings for the levels finished, and skips one that can’t be read (#621)', async () => {
    const ai = fakeBrandAi();
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const results = {
      resultInput: vi.fn((key: string) =>
        key === 'personality'
          ? Promise.resolve(sampleResultInputV2('personality', 'advanced'))
          : key === 'brand-perception'
            ? Promise.reject(new Error('down'))
            : Promise.resolve(null),
      ),
    };
    await askCoach({ ...deps(fakeBrandStore(), { ai }), results }, ADA_ID, 'My brand?');
    const { input } = told(ai);
    expect(Object.keys(input.tests_v2 ?? {})).toEqual(['personality']);
    expect(input.tests_v2?.personality).toMatchObject({ level: 'advanced', lens_code: expect.any(String) });
    expect(errors).toHaveBeenCalledWith('brand: a v2 result could not be read', 'brand-perception', 'down');
    errors.mockRestore();
  });

  it('shortens a book too long for the gateway, keeping the question and the profile', async () => {
    const huge = Array.from({ length: 20 }, (_, i) => ({
      key: i === 0 ? 'cover' : 'story',
      title: 'Section',
      blocks: Array.from({ length: 40 }, () => ({ type: 'paragraph', text: 'x'.repeat(1990) })),
    }));
    const store = fakeBrandStore({ currentBook: () => Promise.resolve(huge) });
    const ai = fakeBrandAi();
    await askCoach(deps(store, { ai }), ADA_ID, 'My brand?');
    const { question, history, input } = told(ai);
    expect(JSON.stringify({ ...input, history, question }).length).toBeLessThanOrEqual(COACH_LIMITS.dataChars);
    expect(input.book?.length).toBeGreaterThan(0);
    expect(input.book?.length).toBeLessThan(20);
    expect(input.profile.goal).toBe('Be known for clear writing');
  });

  it('reads the calls left after the answer, and none when they can’t be told', async () => {
    const ai = fakeBrandAi({ callsLeftToday: () => Promise.resolve(null) });
    expect(await askCoach(deps(fakeBrandStore(), { ai }), ADA_ID, 'Brand?')).toMatchObject({
      ok: true,
      value: { questionsLeft: null },
    });
  });
});

describe('askCoach in chats (#748)', () => {
  it('asks in an earlier chat, which keeps its title and moves to the top, its messages in it', async () => {
    const store = fakeBrandStore();
    const first = await store.startCoachChat('First chat');
    const second = await store.startCoachChat('Second chat');
    const result = await askCoach(deps(store), ADA_ID, 'And my headline?', first.id);
    expect(result).toMatchObject({ ok: true, value: { chat: { id: first.id, title: 'First chat' } } });
    expect(vi.mocked(store.addCoachMessage).mock.calls.map((call) => call[3])).toEqual([first.id, first.id]);
    expect((await store.coachChats(50)).map((chat) => chat.id)).toEqual([first.id, second.id]);
  });

  it('gives a new chat no memory: no message is read for its history', async () => {
    const store = fakeBrandStore({ coachMessages: vi.fn(() => Promise.resolve(COACH_MESSAGES)) });
    const ai = fakeBrandAi();
    await askCoach(deps(store, { ai }), ADA_ID, 'A fresh question');
    expect(told(ai).history).toEqual([]);
    expect(store.coachMessages).not.toHaveBeenCalled();
  });

  it('is not found in a chat that isn’t the person’s, or for an id that is no chat’s, asking the agent nothing', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi();
    for (const id of ['00000000-0000-4000-c000-000000000999', 'not-an-id', 42])
      expect(await askCoach(deps(store, { ai }), ADA_ID, 'My brand?', id), String(id)).toMatchObject({
        ok: false,
        problem: 'not_found',
      });
    expect(ai.coach).not.toHaveBeenCalled();
    expect(store.addCoachMessage).not.toHaveBeenCalled();
  });

  it('starts no chat when the agent fails, so nothing empty is left in the history', async () => {
    const store = fakeBrandStore();
    const ai = fakeBrandAi({ coach: () => failure('busy') });
    expect(await askCoach(deps(store, { ai }), ADA_ID, 'My brand?')).toMatchObject({ ok: false });
    expect(store.startCoachChat).not.toHaveBeenCalled();
    expect(await store.coachChats(50)).toEqual([]);
  });
});
