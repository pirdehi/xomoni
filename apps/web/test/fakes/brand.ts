// The brand book's test data (#541): made-up tests in the real tests' shape, a person's profile and sessions, and a
// brand store whose every method is a `vi.fn` answering from them. Never the private content.
import { vi } from 'vitest';
import { DEFAULT_REFUSAL, SAFE_FALLBACK } from '@/modules/brand-ai/domain/guardrail';
import type { BrandAi, BrandStore } from '@/modules/brand/application/ports';
import type { BrandDeps } from '@/modules/brand/server/access';
import type { AnalysisBasis, AnalysisContent, AnalysisRecord, AnalysisSummary } from '@/modules/brand/domain/analyses';
import type { CoachMessage } from '@/modules/brand/domain/coach';
import type { CoachChat } from '@/modules/brand/domain/coach-chats';
import type { TestRecord } from '@/modules/brand/domain/history';
import type { FinishedInterview, InterviewTurn } from '@/modules/brand/domain/interview';
import type { PublicLikert, PublicQuestionnaire } from '@/modules/brand/domain/instrument';
import type { ActiveInstrument, TestSession } from '@/modules/brand/domain/session';
import { BRAND_CONSENT_VERSION, type BrandProfile } from '@/modules/brand/domain/start';

/** The signed-in person of the brand tests. */
export const ADA_ID = '00000000-0000-4000-a000-0000000000a1';

/** Ada's session ids: the archetypes in progress, the archetypes finished twice, the questionnaire in progress. */
export const SESSIONS = {
  open: '00000000-0000-4000-b000-000000000001',
  first: '00000000-0000-4000-b000-000000000002',
  second: '00000000-0000-4000-b000-000000000003',
  questions: '00000000-0000-4000-b000-000000000004',
} as const;

/** Ada's profile, agreed to the consent the start page shows now. */
export const PROFILE: BrandProfile = {
  goal: 'Be known for clear writing',
  role: 'Technical writer',
  careerStage: 'Mid-career',
  stage: 'testing',
  consentAt: '2026-12-01T09:00:00Z',
  consentVersion: BRAND_CONSENT_VERSION,
};

/** A made-up archetype inventory of three dimensions and twelve statements, as a person sees it. */
export const ARCHETYPES: PublicLikert = {
  key: 'archetypes',
  version: 1,
  kind: 'likert',
  title: 'Made-up archetypes',
  intro: 'Rate each statement.',
  scale: { min: 1, max: 5, labels: ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'] },
  dimensions: [
    { key: 'owl', name: 'The Owl', description: 'Wise and calm.' },
    { key: 'fox', name: 'The Fox', description: 'Quick and curious.' },
    { key: 'elk', name: 'The Elk', description: 'Steady and strong.' },
  ],
  items: Array.from({ length: 12 }, (_, i) => ({
    key: `a${String(i + 1).padStart(2, '0')}`,
    text: `Made-up statement ${String(i + 1)}.`,
  })),
};

/** A made-up questionnaire with one item of each type, as a person sees it. */
export const QUESTIONNAIRE: PublicQuestionnaire = {
  key: 'professional',
  version: 1,
  kind: 'questionnaire',
  title: 'Made-up questionnaire',
  intro: 'About your work.',
  items: [
    { key: 'role', text: 'Your role?', type: 'text', required: true, maxLength: 40 },
    { key: 'story', text: 'Your story?', type: 'longtext', required: false, maxLength: 400 },
    { key: 'stage', text: 'Your stage?', type: 'choice', required: true, options: ['Early', 'Late'] },
    { key: 'skills', text: 'Your skills?', type: 'multichoice', required: false, options: ['Writing', 'Design'] },
    { key: 'years', text: 'How many years?', type: 'number', required: true },
  ],
};

/** Ada's archetypes in progress: the first three statements answered. */
export const OPEN_SESSION: TestSession = {
  id: SESSIONS.open,
  status: 'in_progress',
  startedAt: '2026-12-02T09:00:00Z',
  completedAt: null,
  instrument: ARCHETYPES,
  answers: { a01: 4, a02: 2, a03: 5 },
  scores: null,
};

/** Ada's second finished archetypes: the Fox first. */
export const DONE_SESSION: TestSession = {
  id: SESSIONS.second,
  status: 'completed',
  startedAt: '2026-12-01T10:00:00Z',
  completedAt: '2026-12-01T10:15:00Z',
  instrument: ARCHETYPES,
  answers: Object.fromEntries(ARCHETYPES.items.map((item) => [item.key, 4])),
  scores: { dimensions: { owl: 50, fox: 87.5, elk: 62.5 }, primary: 'fox', secondary: 'elk' },
};

/** Ada's questionnaire in progress, with her role only. */
export const QUESTIONS_SESSION: TestSession = {
  id: SESSIONS.questions,
  status: 'in_progress',
  startedAt: '2026-12-02T10:00:00Z',
  completedAt: null,
  instrument: QUESTIONNAIRE,
  answers: { role: 'Writer' },
  scores: null,
};

/** The four active tests, as the overview lists them. */
export const ACTIVE: ActiveInstrument[] = [
  { key: 'archetypes', version: 1, kind: 'likert', title: 'Made-up archetypes', intro: 'Rate each.', items: 12 },
  { key: 'big-five', version: 1, kind: 'likert', title: 'Made-up traits', intro: 'Rate each.', items: 4 },
  { key: 'values', version: 1, kind: 'likert', title: 'Made-up values', intro: 'Rate each.', items: 3 },
  { key: 'professional', version: 1, kind: 'questionnaire', title: 'Made-up questionnaire', intro: 'Work.', items: 5 },
];

/** Ada's takes: the archetypes finished twice and retaken, the questionnaire begun. */
export const RECORDS: TestRecord[] = [
  {
    id: SESSIONS.first,
    key: 'archetypes',
    version: 1,
    status: 'completed',
    startedAt: '2026-11-01T10:00:00Z',
    completedAt: '2026-11-01T10:20:00Z',
    scores: { dimensions: { owl: 62.5, fox: 62.5, elk: 50 }, primary: 'owl', secondary: 'fox' },
    progress: null,
  },
  {
    id: SESSIONS.second,
    key: 'archetypes',
    version: 1,
    status: 'completed',
    startedAt: DONE_SESSION.startedAt,
    completedAt: DONE_SESSION.completedAt,
    scores: DONE_SESSION.scores,
    progress: null,
  },
  {
    id: SESSIONS.open,
    key: 'archetypes',
    version: 1,
    status: 'in_progress',
    startedAt: OPEN_SESSION.startedAt,
    completedAt: null,
    scores: null,
    progress: { answered: 3, total: 12, completeness: 25, complete: false },
  },
  {
    id: SESSIONS.questions,
    key: 'professional',
    version: 1,
    status: 'in_progress',
    startedAt: QUESTIONS_SESSION.startedAt,
    completedAt: null,
    scores: null,
    progress: { answered: 1, total: 3, completeness: 33, complete: false },
  },
];

// ── The interview and the analyses (#542) ─────────────────────────────────────────────────────

/** Ada's latest finished takes of the other three tests, and her finished questionnaire. */
export const TAKEN = {
  bigFive: '00000000-0000-4000-b000-000000000005',
  values: '00000000-0000-4000-b000-000000000006',
  professional: '00000000-0000-4000-b000-000000000007',
} as const;

/** Ada's finished professional questionnaire. */
export const PROFESSIONAL_SESSION: TestSession = {
  id: TAKEN.professional,
  status: 'completed',
  startedAt: '2026-12-01T11:00:00Z',
  completedAt: '2026-12-01T11:10:00Z',
  instrument: QUESTIONNAIRE,
  answers: { role: 'Writer', stage: 'Late', skills: ['Writing'], years: 9 },
  scores: {},
};

/** A finished take of `key`. */
const finished = (id: string, key: string, completedAt: string, scores: TestRecord['scores']): TestRecord => ({
  id,
  key,
  version: 1,
  status: 'completed',
  startedAt: completedAt,
  completedAt,
  scores,
  progress: null,
});

/** Ada's takes once all four tests are done: the archetypes (twice), the traits, the values and the questionnaire. */
export const ALL_TAKEN: TestRecord[] = [
  ...RECORDS.filter((record) => record.status === 'completed'),
  finished(TAKEN.bigFive, 'big-five', '2026-12-01T10:30:00Z', { dimensions: { calm: 75, bold: 40 } }),
  finished(TAKEN.values, 'values', '2026-12-01T10:45:00Z', { dimensions: { care: 91.7 } }),
  finished(TAKEN.professional, 'professional', PROFESSIONAL_SESSION.completedAt ?? '', {}),
];

/** Ada once all four tests are done. */
export const TESTED_PROFILE: BrandProfile = { ...PROFILE, stage: 'tested' };

/** The six questions of Ada's interview, as the fake AI asks them. */
export const QUESTIONS: readonly string[] = [
  'What do people come to you for first?',
  'Which piece of work are you proudest of, and what changed because of it?',
  'Who do you most want to reach in the next year?',
  'Which moment made you choose this work?',
  'Which part of your work would you rather be known less for?',
  'What would make the next 90 days a success for your brand?',
];

/** The id of the turn `n` of Ada's interview (questions first, then answers). */
export const turnId = (n: number) => `00000000-0000-4000-c000-${String(n).padStart(12, '0')}`;

/** Ada's interview's id: its first question's. */
export const INTERVIEW_ID = turnId(1);

/** Ada's interview, its six questions asked on 1 December 2026 just after noon, with the first `answered` answered. */
export function interviewTurns(answered = 0, questions: readonly string[] = QUESTIONS, first = 1): InterviewTurn[] {
  const asked = questions.map((content, i) => ({
    id: turnId(first + i),
    role: 'assistant' as const,
    content,
    createdAt: `2026-12-01T12:00:0${String(i)}.000000+00:00`,
  }));
  const answers = Array.from({ length: answered }, (_, i) => ({
    id: turnId(first + questions.length + i),
    role: 'user' as const,
    content: `Answer ${String(i + 1)}.`,
    createdAt: `2026-12-01T12:0${String(i + 1)}:00.000000+00:00`,
  }));
  return [...asked, ...answers];
}

/** The finish of Ada's interview. */
export const INTERVIEW_DONE: FinishedInterview = { interviewId: INTERVIEW_ID, at: '2026-12-01T12:30:00Z' };

/** What Ada's analyses were built from: her latest takes and her interview. */
export const BASIS: AnalysisBasis = {
  sessions: {
    archetypes: SESSIONS.second,
    'big-five': TAKEN.bigFive,
    values: TAKEN.values,
    professional: TAKEN.professional,
  },
  testsV2: {},
  interview: INTERVIEW_ID,
};

/** Ada's analyses' ids. */
export const ANALYSES = {
  archetype: '00000000-0000-4000-d000-000000000001',
  personality: '00000000-0000-4000-d000-000000000002',
  professional: '00000000-0000-4000-d000-000000000003',
  older: '00000000-0000-4000-d000-000000000004',
} as const;

/** One of Ada's analyses, without its content. */
export function analysisSummary(kind: AnalysisSummary['kind'], over: Partial<AnalysisSummary> = {}): AnalysisSummary {
  return {
    id: ANALYSES[kind],
    kind,
    title: `Your ${kind} analysis`,
    createdAt: '2026-12-01T13:00:00Z',
    basis: BASIS,
    ...over,
  };
}

/** An analysis's content, as the fake AI writes it. */
export function analysisContent(kind: AnalysisContent['key']): AnalysisContent {
  return {
    key: kind,
    title: `Your ${kind} analysis`,
    blocks: [
      { type: 'paragraph', text: `A made-up ${kind} analysis.` },
      { type: 'list', items: ['One insight', 'Another insight'] },
    ],
  };
}

/** One of Ada's analyses, whole. */
export function analysisRecord(kind: AnalysisSummary['kind'], over: Partial<AnalysisRecord> = {}): AnalysisRecord {
  return { ...analysisSummary(kind), content: analysisContent(kind), model: 'fake', promptVersion: 1, ...over };
}

/** A brand store as Ada, answering from the data above; each method is a `vi.fn` a test may script. */
export function fakeBrandStore(overrides: Partial<BrandStore> = {}) {
  const sessions = new Map(
    [OPEN_SESSION, DONE_SESSION, QUESTIONS_SESSION, PROFESSIONAL_SESSION].map((session) => [session.id, session]),
  );
  let turns = 100;
  const chats = new Map<string, CoachChat>();
  return {
    profile: vi.fn<BrandStore['profile']>(() => Promise.resolve(PROFILE)),
    start: vi.fn<BrandStore['start']>(() => Promise.resolve()),
    activeInstruments: vi.fn<BrandStore['activeInstruments']>(() => Promise.resolve(ACTIVE)),
    startTest: vi.fn<BrandStore['startTest']>(() => Promise.resolve(SESSIONS.open)),
    session: vi.fn<BrandStore['session']>((id) => Promise.resolve(sessions.get(id) ?? null)),
    saveAnswers: vi.fn<BrandStore['saveAnswers']>(() => Promise.resolve()),
    completeTest: vi.fn<BrandStore['completeTest']>(() => Promise.resolve({ dimensions: { owl: 50 } })),
    tests: vi.fn<BrandStore['tests']>(() => Promise.resolve(RECORDS)),
    recordSignedUp: vi.fn<BrandStore['recordSignedUp']>(() => Promise.resolve()),
    interviewTurns: vi.fn<BrandStore['interviewTurns']>(() => Promise.resolve([])),
    addInterviewTurn: vi.fn<BrandStore['addInterviewTurn']>((role, content) => {
      turns += 1;
      return Promise.resolve({
        id: turnId(turns),
        role,
        content,
        createdAt: `2026-12-02T09:00:00.${String(turns)}+00:00`,
      });
    }),
    finishedInterviews: vi.fn<BrandStore['finishedInterviews']>(() => Promise.resolve([])),
    finishInterview: vi.fn<BrandStore['finishInterview']>(() => Promise.resolve()),
    analyses: vi.fn<BrandStore['analyses']>(() => Promise.resolve([])),
    analysis: vi.fn<BrandStore['analysis']>(() => Promise.resolve(null)),
    saveAnalysis: vi.fn<BrandStore['saveAnalysis']>(() => Promise.resolve(ANALYSES.older)),
    coachMessages: vi.fn<BrandStore['coachMessages']>(() => Promise.resolve([])),
    addCoachMessage: vi.fn<BrandStore['addCoachMessage']>((role, content, inDomain, chatId) => {
      turns += 1;
      const createdAt = `2026-12-02T10:00:00.${String(turns)}+00:00`;
      // A message moves its chat to the top, as the database's trigger does (#748).
      const chat = chatId === undefined ? undefined : chats.get(chatId);
      if (chat) chats.set(chat.id, { ...chat, updatedAt: createdAt });
      return Promise.resolve({ id: coachId(turns), role, content, inDomain, createdAt });
    }),
    // Xomoni's chats (#748), kept in memory, newest first.
    coachChats: vi.fn<BrandStore['coachChats']>((limit) =>
      Promise.resolve(
        [...chats.values()]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id))
          .slice(0, limit),
      ),
    ),
    coachChat: vi.fn<BrandStore['coachChat']>((id) => Promise.resolve(chats.get(id) ?? null)),
    startCoachChat: vi.fn<BrandStore['startCoachChat']>((title) => {
      turns += 1;
      const chat: CoachChat = {
        id: chatIdOf(turns),
        title,
        updatedAt: `2026-12-02T10:00:00.${String(turns)}+00:00`,
      };
      chats.set(chat.id, chat);
      return Promise.resolve(chat);
    }),
    deleteCoachChat: vi.fn<BrandStore['deleteCoachChat']>((id) => Promise.resolve(chats.delete(id))),
    currentBook: vi.fn<BrandStore['currentBook']>(() => Promise.resolve(null)),
    ...overrides,
  };
}

/** Ada's store once all four tests are done, with `answered` answers to her interview, finished or not. */
export function testedStore(
  interview: { answered?: number; finished?: boolean; asked?: boolean } = {},
  overrides: Partial<BrandStore> = {},
) {
  const { answered = 0, finished: done = false, asked = true } = interview;
  return fakeBrandStore({
    profile: () => Promise.resolve(TESTED_PROFILE),
    tests: () => Promise.resolve(ALL_TAKEN),
    interviewTurns: vi.fn<BrandStore['interviewTurns']>(() => Promise.resolve(asked ? interviewTurns(answered) : [])),
    finishedInterviews: vi.fn<BrandStore['finishedInterviews']>(() => Promise.resolve(done ? [INTERVIEW_DONE] : [])),
    ...overrides,
  });
}

/** The brand book's request, scripted: on, signed in as Ada, with `store` (the fake store by default). */
export function fakeBrandDeps(over: Partial<BrandDeps> = {}, store: BrandStore = fakeBrandStore()) {
  return {
    active: vi.fn<BrandDeps['active']>(() => Promise.resolve(true)),
    requireViewer: vi.fn<BrandDeps['requireViewer']>(() => Promise.resolve({ id: ADA_ID })),
    currentViewer: vi.fn<BrandDeps['currentViewer']>(() => Promise.resolve({ id: ADA_ID })),
    store: vi.fn<BrandDeps['store']>(() => Promise.resolve(store)),
    ...over,
  };
}

/** A coach message's id, by its place (#546). */
export const coachId = (n: number) => `00000000-0000-4000-e000-${String(n).padStart(12, '0')}`;

/** A chat's id in the fake store (#748): a UUID, as the database makes one. */
export const chatIdOf = (n: number) => `00000000-0000-4000-c000-${String(n).padStart(12, '0')}`;

/** What the made-up coach answers (#546). */
export const COACH_ANSWER = 'Lead with one clear promise to your audience, and show proof of it in every bio.';

/** The gateway's two fixed copies, as the coach stores them (#546). */
export { DEFAULT_REFUSAL, SAFE_FALLBACK };

/** One coach message of Ada's, the `n`th, a minute apart from 09:00 (#546). */
export function coachMessage(n: number, role: CoachMessage['role'], content: string, inDomain: boolean | null = true) {
  return {
    id: coachId(n),
    role,
    content,
    inDomain,
    createdAt: `2026-12-02T09:${String(n).padStart(2, '0')}:00+00:00`,
  } satisfies CoachMessage;
}

/** Ada's conversation with the coach: an answer, a refusal, a safe fallback, then another answer (#546). */
export const COACH_MESSAGES: CoachMessage[] = [
  coachMessage(1, 'user', 'How do I describe my brand?'),
  coachMessage(2, 'assistant', COACH_ANSWER),
  coachMessage(3, 'user', 'Give me a pasta recipe.', false),
  coachMessage(4, 'assistant', DEFAULT_REFUSAL, false),
  coachMessage(5, 'user', 'Is my personality a disorder?'),
  coachMessage(6, 'assistant', SAFE_FALLBACK),
  coachMessage(7, 'user', 'What headline fits my results?'),
  coachMessage(8, 'assistant', 'Try: Technical writer who makes APIs feel obvious.'),
];

/** Ada's brand AI, answering her six questions and each analysis in its shape, with `fake` as the model. */
export function fakeBrandAi(overrides: Partial<BrandAi> = {}) {
  return {
    safeFallback: SAFE_FALLBACK,
    coach: vi.fn<BrandAi['coach']>(() =>
      Promise.resolve({
        ok: true as const,
        value: { answer: COACH_ANSWER, inDomain: true, guarded: 'none' as const },
        model: 'fake',
        promptVersion: 1,
      }),
    ),
    callsLeftToday: vi.fn<BrandAi['callsLeftToday']>(() => Promise.resolve(40)),
    interview: vi.fn<BrandAi['interview']>(() =>
      Promise.resolve({ ok: true as const, value: QUESTIONS, model: 'fake', promptVersion: 3 }),
    ),
    analysis: vi.fn<BrandAi['analysis']>((kind) =>
      Promise.resolve({ ok: true as const, value: analysisContent(kind), model: 'fake', promptVersion: 2 }),
    ),
    ...overrides,
  };
}
