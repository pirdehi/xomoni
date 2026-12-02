// The brand book's test data (#541): made-up tests in the real tests' shape, a person's profile and sessions, and a
// brand store whose every method is a `vi.fn` answering from them. Never the private content.
import { vi } from 'vitest';
import type { BrandStore } from '@/modules/brand/application/ports';
import type { BrandDeps } from '@/modules/brand/server/access';
import type { TestRecord } from '@/modules/brand/domain/history';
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

/** A brand store as Ada, answering from the data above; each method is a `vi.fn` a test may script. */
export function fakeBrandStore(overrides: Partial<BrandStore> = {}) {
  const sessions = new Map([OPEN_SESSION, DONE_SESSION, QUESTIONS_SESSION].map((session) => [session.id, session]));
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
    ...overrides,
  };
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
