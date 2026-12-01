// The super-admin console's data as the database answers (#516), and a console store of `vi.fn`s around it, for the
// admin module's tests. Shapes follow `supabase/migrations/*_admin_console.sql`, and for the brand book's view (#545)
// `*_brand_book.sql` and `*_admin_users_brand_stage.sql`.
import { vi } from 'vitest';
import type { ConsoleStore } from '@/modules/admin/application/ports';
import { parseAuditLog } from '@/modules/admin/domain/audit';
import { parseBrandJourney, parseFunnel, parseTestAnswers } from '@/modules/admin/domain/brand-journey';
import { BOOK_SECTIONS } from '@/modules/brand/domain/book';
import { parseOverview } from '@/modules/admin/domain/overview';
import { parsePlan } from '@/modules/admin/domain/plan';
import { parseUserDetail, parseUserPage } from '@/modules/admin/domain/users';

/** `admin_overview()`. */
export const OVERVIEW_JSON = {
  users: { total: 120, confirmed: 100, new_7d: 9, new_30d: 31, signed_in_30d: 64, with_mfa: 12, banned: 2 },
  devices: {
    total: 80,
    active_7d: 41,
    versions: [
      { version: '0.6.0', devices: 30 },
      { version: '0.6.1', devices: 50 },
    ],
  },
  jobs: { total: 900, running: 3, waiting: 4, finished_7d: 77 },
  plans: [
    { tier: 'free', accounts: 110 },
    { tier: 'plus', accounts: 8 },
    { tier: 'pro', accounts: 2 },
  ],
  emails: { weekly: 21, health_alerts: 13 },
  signups: [
    { day: '2026-11-27', count: 2 },
    { day: '2026-11-28', count: 5 },
  ],
};

/** The super-admin every fake session belongs to. */
export const ADMIN = { id: 'a0000000-0000-4000-8000-000000000001', email: 'maintainer@example.com' };

/** An ordinary account's id. */
export const GRACE_ID = '6f1c0a5e-1111-4222-8333-944455556666';

/** One row of `admin_users()`. */
export const USER_ROW_JSON = {
  id: GRACE_ID,
  email: 'grace@example.com',
  created_at: '2026-11-01T09:00:00Z',
  last_sign_in_at: '2026-11-27T08:00:00Z',
  confirmed: true,
  providers: ['email', 'google'],
  mfa: false,
  banned: false,
  superadmin: false,
  devices: 2,
  last_seen_at: '2026-11-28T07:00:00Z',
  jobs: 5,
  tier: 'plus',
  stage: 'book_edited',
  brand_activity_at: '2026-11-30T16:00:00+00:00',
};

/** `admin_user()` for that account. */
export const USER_JSON = {
  ...USER_ROW_JSON,
  banned_until: null,
  plan: { tier: 'plus', status: 'active', valid_until: '2026-12-31T00:00:00Z' },
  choices: { daily_stats: true, weekly_email: false, health_alert: true },
  devices: [
    {
      id: 'd1',
      name: 'Chrome on macOS',
      extension_version: '0.6.1',
      last_seen_at: '2026-11-28T07:00:00Z',
      created_at: '2026-11-02T10:00:00Z',
    },
  ],
  jobs: [
    {
      id: 'j1',
      kind: 'cleanup',
      title: 'Delete posts before 2024',
      state: 'running',
      x_handle: 'grace',
      matched: 40,
      done: 12,
      failed: 1,
      updated_at: '2026-11-28T07:30:00Z',
    },
  ],
  sessions: 3,
};

/** `admin_audit_log()`: a sign-out, a ban and a deletion. */
export const AUDIT_JSON = [
  {
    id: 3,
    created_at: '2026-11-28T10:00:00Z',
    actor: ADMIN.id,
    actor_email: ADMIN.email,
    action: 'delete',
    target: 'b0000000-0000-4000-8000-000000000002',
    target_email: null,
    detail: { email_domain: 'example.org' },
  },
  {
    id: 2,
    created_at: '2026-11-28T09:00:00Z',
    actor: ADMIN.id,
    actor_email: ADMIN.email,
    action: 'ban',
    target: GRACE_ID,
    target_email: 'grace@example.com',
    detail: {},
  },
  {
    id: 1,
    created_at: '2026-11-28T08:00:00Z',
    actor: ADMIN.id,
    actor_email: ADMIN.email,
    action: 'sign_out',
    target: GRACE_ID,
    target_email: 'grace@example.com',
    detail: { sessions: 3 },
  },
];

/** Grace's tests: the archetypes finished and retaken (in progress), and the professional questionnaire. */
export const ARCHETYPES_SESSION = '7a000000-0000-4000-8000-000000000001';
/** The professional questionnaire's session. */
export const PROFESSIONAL_SESSION = '7a000000-0000-4000-8000-000000000002';
/** The archetypes' retake, still in progress. */
export const RETAKE_SESSION = '7a000000-0000-4000-8000-000000000003';

/** A brand book's twenty sections, as a version stores them: a heading and a paragraph each. */
export function bookSectionsJson(text = (key: string) => `About ${key}.`) {
  return BOOK_SECTIONS.map((section) => ({
    key: section.key,
    title: section.title,
    blocks: [
      { type: 'heading', text: section.title },
      { type: 'paragraph', text: text(section.key) },
    ],
  }));
}

/** `admin_brand_user()` for Grace: every part of the journey, up to an edited book with three versions. */
export const BRAND_JSON = {
  id: GRACE_ID,
  email: 'grace@example.com',
  created_at: '2026-11-01T09:00:00+00:00',
  stage: 'book_edited',
  profile: {
    goal: 'Be known for French pastry',
    role: 'Pastry chef',
    career_stage: 'Mid-career',
    stage: 'book_edited',
    consent_at: '2026-11-20T10:00:00+00:00',
    consent_version: 'v1',
    updated_at: '2026-11-20T10:00:00+00:00',
  },
  events: [
    {
      id: 9,
      kind: 'book_edited',
      detail: { book_id: 'b1', version_id: 'v3' },
      created_at: '2026-11-30T16:00:00+00:00',
    },
    { id: 8, kind: 'book_ready', detail: { book_id: 'b1' }, created_at: '2026-11-29T12:00:00+00:00' },
    { id: 7, kind: 'analysed', detail: {}, created_at: '2026-11-28T12:00:00+00:00' },
    { id: 6, kind: 'analysis_saved', detail: { kind: 'archetype' }, created_at: '2026-11-28T11:00:00+00:00' },
    { id: 5, kind: 'interview_done', detail: {}, created_at: '2026-11-27T12:00:00+00:00' },
    { id: 4, kind: 'tests_completed', detail: {}, created_at: '2026-11-26T12:00:00+00:00' },
    {
      id: 3,
      kind: 'test_started',
      detail: { instrument: 'archetypes', version: 1, retake: true },
      created_at: '2026-11-30T09:00:00+00:00',
    },
    { id: 2, kind: 'test_completed', detail: { instrument: 'archetypes' }, created_at: '2026-11-21T10:30:00+00:00' },
    { id: 1, kind: 'started', detail: { consent_version: 'v1' }, created_at: '2026-11-20T10:00:00+00:00' },
  ],
  tests: [
    {
      id: RETAKE_SESSION,
      instrument: { key: 'archetypes', version: 1, kind: 'likert', title: 'Archetype inventory' },
      status: 'in_progress',
      started_at: '2026-11-30T09:00:00+00:00',
      completed_at: null,
      answers: 12,
      scores: null,
      computed_at: null,
    },
    {
      id: PROFESSIONAL_SESSION,
      instrument: { key: 'professional', version: 1, kind: 'questionnaire', title: 'Professional questionnaire' },
      status: 'completed',
      started_at: '2026-11-22T09:00:00+00:00',
      completed_at: '2026-11-22T09:20:00+00:00',
      answers: 5,
      scores: {},
      computed_at: '2026-11-22T09:20:00+00:00',
    },
    {
      id: ARCHETYPES_SESSION,
      instrument: { key: 'archetypes', version: 1, kind: 'likert', title: 'Archetype inventory' },
      status: 'completed',
      started_at: '2026-11-21T10:00:00+00:00',
      completed_at: '2026-11-21T10:30:00+00:00',
      answers: 48,
      scores: { dimensions: { sage: 87.5, hero: 62.5, creator: 75 }, primary: 'sage', secondary: 'creator' },
      computed_at: '2026-11-21T10:30:00+00:00',
    },
  ],
  interview: [
    { id: 'i1', role: 'assistant', content: 'What do you bake best?', created_at: '2026-11-27T11:00:00+00:00' },
    {
      id: 'i2',
      role: 'user',
      content: 'Croissants, and I teach on Saturdays.',
      created_at: '2026-11-27T11:01:00+00:00',
    },
  ],
  analyses: [
    {
      id: 'an1',
      kind: 'archetype',
      inputs: { primary: 'sage' },
      content: {
        title: 'The Sage, with the Creator',
        blocks: [
          { type: 'paragraph', text: 'You lead with knowledge.' },
          { type: 'list', items: ['Teaches', 'Explains'] },
        ],
      },
      model: 'glm-4.7-flash',
      prompt_version: 2,
      created_at: '2026-11-28T11:00:00+00:00',
    },
    {
      id: 'an2',
      kind: 'personality',
      inputs: {},
      content: { text: 'Open and conscientious.' },
      model: 'glm-4.7-flash',
      prompt_version: 1,
      created_at: '2026-11-28T10:00:00+00:00',
    },
  ],
  coach: [
    {
      id: 'c1',
      role: 'user',
      content: 'How do I sound warmer?',
      in_domain: true,
      created_at: '2026-11-30T15:00:00+00:00',
    },
    {
      id: 'c2',
      role: 'assistant',
      content: 'Tell one story a week.',
      in_domain: null,
      created_at: '2026-11-30T15:00:05+00:00',
    },
    {
      id: 'c3',
      role: 'user',
      content: 'What is the capital of France?',
      in_domain: false,
      created_at: '2026-11-30T15:01:00+00:00',
    },
  ],
  books: [
    {
      id: 'b1',
      title: 'Grace’s brand book',
      created_at: '2026-11-29T11:00:00+00:00',
      updated_at: '2026-11-30T16:00:00+00:00',
      current: { id: 'v3', source: 'edited', created_at: '2026-11-30T16:00:00+00:00', sections: bookSectionsJson() },
      versions: [
        { id: 'v3', source: 'edited', created_at: '2026-11-30T16:00:00+00:00' },
        { id: 'v2', source: 'restored', created_at: '2026-11-30T12:00:00+00:00' },
        { id: 'v1', source: 'generated', created_at: '2026-11-29T12:00:00+00:00' },
      ],
      jobs: [
        { section_key: 'cover', status: 'done', attempts: 1, error: null, updated_at: '2026-11-29T11:10:00+00:00' },
        {
          section_key: 'at-a-glance',
          status: 'failed',
          attempts: 3,
          error: 'Timed out',
          updated_at: '2026-11-29T11:20:00+00:00',
        },
      ],
    },
  ],
  ai_usage: {
    calls: 30,
    failed: 2,
    today: 1,
    tokens_in: 42000,
    tokens_out: 21000,
    last_at: '2026-11-30T15:00:05+00:00',
  },
};

/** `admin_brand_user()` for an account that signed up and did nothing else. */
export const BRAND_EMPTY_JSON = {
  id: GRACE_ID,
  email: 'grace@example.com',
  created_at: '2026-11-01T09:00:00+00:00',
  stage: 'signed_up',
  profile: null,
  events: [],
  tests: [],
  interview: [],
  analyses: [],
  coach: [],
  books: [],
  ai_usage: { calls: 0, failed: 0, today: 0, tokens_in: 0, tokens_out: 0, last_at: null },
};

/** `admin_brand_answers()` for Grace's finished archetypes. */
export const ANSWERS_JSON = {
  session: {
    id: ARCHETYPES_SESSION,
    user_id: GRACE_ID,
    status: 'completed',
    started_at: '2026-11-21T10:00:00+00:00',
    completed_at: '2026-11-21T10:30:00+00:00',
  },
  instrument: { key: 'archetypes', version: 1, kind: 'likert', title: 'Archetype inventory' },
  answers: [
    {
      item_key: 'a01',
      text: 'I look things up.',
      dimension: 'sage',
      reverse: false,
      value: 5,
      answered_at: '2026-11-21T10:01:00+00:00',
    },
    {
      item_key: 'a02',
      text: 'I avoid reading.',
      dimension: 'sage',
      reverse: true,
      value: 2,
      answered_at: '2026-11-21T10:02:00+00:00',
    },
  ],
};

/** `admin_brand_funnel()`: 120 accounts along the eight stages. */
export const FUNNEL_JSON = {
  total: 120,
  stages: [
    { stage: 'signed_up', rank: 0, accounts: 40, reached: 120 },
    { stage: 'started', rank: 1, accounts: 20, reached: 80 },
    { stage: 'testing', rank: 2, accounts: 25, reached: 60 },
    { stage: 'tested', rank: 3, accounts: 10, reached: 35 },
    { stage: 'interviewed', rank: 4, accounts: 5, reached: 25 },
    { stage: 'analysed', rank: 5, accounts: 8, reached: 20 },
    { stage: 'book_ready', rank: 6, accounts: 7, reached: 12 },
    { stage: 'book_edited', rank: 7, accounts: 5, reached: 5 },
  ],
};

/** The maintainer's published plan, as their tool writes it (Persian words as they come). */
/** A plan with the single direction, the X gaps program's R1 and its sources, as the maintainer's tool publishes them. */
export const DIRECTION_PLAN_JSON = {
  sources: [
    { id: 'xgaps', titleFa: 'پروژه‌ی جامع X', url: 'https://claude.ai/artifact/x' },
    { id: 'brand', titleFa: 'موتور برند', url: 'https://xomoni.com/product/document' },
    { id: 'bad', titleFa: 'منبع خراب', url: 'javascript:alert(1)' },
  ],
  direction: {
    titleFa: 'مسیر واحد',
    statusFa: 'پیشنهاد مدیر محصول',
    decisions: [{ id: 'd-brand-engine', status: 'open', titleFa: 'جهت تازه' }],
    stages: [
      {
        id: 'st-brand1',
        order: 2,
        titleFa: 'کشف برند',
        whenFa: 'دسامبر',
        release: '0.8.0',
        state: 'waiting-decision',
        itemsFa: ['تحلیل‌گر برند'],
        gateFa: 'هشتاد درصد',
        sourceIds: ['brand', 'xgaps', 'missing'],
        counts: { done: 0, review: 1 },
        total: 1,
        progress: 0,
        issueList: [
          { number: 491, title: 'Scanner', status: 'review', url: 'https://github.com/pirdehi/xomoni/issues/491' },
        ],
        decisions: [{ id: 'd-ai-engine', status: 'done', titleFa: 'موتور AI' }],
      },
      {
        id: 'st-r1',
        order: 1,
        titleFa: 'اولین نسخه‌ی فروشی',
        whenFa: 'الان',
        release: '0.7.0',
        state: 'active',
        itemsFa: ['پرداخت', 'گاوصندوق'],
        gateFa: 'دروازه‌ی انتشار',
        noteFa: 'اولویت ۱',
        sourceIds: ['xgaps'],
        counts: { done: 2, review: 2 },
        total: 4,
        programWave: 'R1',
      },
    ],
    later: [{ titleFa: 'بیمه‌ی تعلیق', whyFa: 'بعد از موتور برند', sourceIds: ['xgaps'] }],
    parked: [{ titleFa: 'ایمیل', whyFa: 'LinkedIn دوم است', sourceIds: ['brand'] }],
  },
  program: {
    name: 'پروژه‌ی جامع X',
    updatedFa: '۲۸ نوامبر',
    releaseFa: 'R1 به‌صورت 0.7.0',
    labels: { done: 'ادغام شد', bad: 3 },
    r1: { total: 56, counts: { done: 12, ci: 20, now: 1, ready: 18, todo: 4, you: 1 } },
    lanes: [
      {
        key: 'billing',
        nameFa: 'مسیر ۱: پرداخت',
        agent: 'now',
        doingNowFa: 'متن‌های حقوقی',
        nextFa: ['ادغام #462'],
        counts: { done: 4, now: 1, ready: 9 },
        total: 14,
        phases: [
          { id: 'CB.1', nameFa: 'تصمیم و داده', issue: 420, issueState: 'open', counts: { done: 4, now: 1 }, total: 5 },
          { id: 'CB.0', nameFa: 'پیش از کد', issue: null, issueState: 'closed', counts: { done: 2 }, total: 2 },
        ],
      },
    ],
    founder: [
      { pr: 462, whatFa: 'تأیید متن‌های حقوقی', blocksFa: 'صفحه‌های فروش' },
      { pr: null, whatFa: 'حساب Polar', blocksFa: '' },
    ],
    merged: [{ pr: 447, dateFa: '۲۸ نوامبر', titleFa: 'Polar ساختگی' }],
    staleCount: 2,
  },
};

export const PLAN_JSON = {
  generatedAt: '2026-11-28T06:00:00Z',
  release: { latest: '0.6.1', pending: ['Vault export', { title: 'Console' }] },
  features: { total: 40, byStatus: { done: 30, todo: 10 }, byArea: { web: 12 } },
  northStar: {
    title: 'Weekly cleaners',
    titleFa: 'پاک‌کنندگان هفتگی',
    definitionFa: 'تعریف',
    value: 42,
    measured: '2026-11-27',
  },
  objectives: [
    {
      id: 'o1',
      title: 'Grow',
      titleFa: 'رشد',
      keyResults: [
        { id: 'k1', titleFa: 'کاربران فعال', target: 1000, unit: 'users', direction: 'up', value: 420, auto: true },
        { id: 'k2', titleFa: 'نرخ ریزش', target: null, unit: '%', direction: 'down', value: null, auto: false },
      ],
    },
  ],
  horizons: {
    now: [
      {
        id: 'console',
        titleFa: 'کنسول مدیریت',
        whyFa: 'برای اداره محصول',
        lane: 'web',
        state: 'progress',
        counts: { done: 3, review: 1, progress: 1, founder: 1, todo: 2, dropped: 0 },
        total: 8,
        progress: 0.375,
        issueList: [
          {
            number: 516,
            title: 'Super-admin console',
            status: 'progress',
            url: 'https://github.com/pirdehi/xomoni/issues/516',
          },
          { number: 517, title: 'Bad link', status: 'todo', url: 'javascript:alert(1)' },
        ],
      },
    ],
    next: [],
    later: [{ id: 'mail', titleFa: 'ایمیل', counts: {}, total: 0 }],
  },
  phases: [{ number: 19, title: 'Release gate', state: 'done', counts: { done: 9, dropped: 1 }, total: 10 }],
  founder: [
    { title: 'Pick a price', titleFa: 'انتخاب قیمت', ageDays: 3, link: 'https://example.com/d', impact: 'Billing' },
  ],
  issueCounts: { open: 12 },
  flow: { openPRs: 4, mergedLast7: 18, leadTimeHours: 6.5, failing: 0, conflicts: null },
  lanes: [{ id: 'web', nameFa: 'وب', openPrs: 3, limit: 2, overLimit: true }],
};

/**
 * A console store for a super-admin whose every call answers with the data above unless overridden; methods are
 * `vi.fn`s.
 */
export function fakeConsoleStore(overrides: Partial<ConsoleStore> = {}): ConsoleStore & {
  [K in keyof ConsoleStore]: ReturnType<typeof vi.fn> & ConsoleStore[K];
} {
  const store = {
    isSuperadmin: vi.fn(() => Promise.resolve(true)),
    overview: vi.fn(() => Promise.resolve(parseOverview(OVERVIEW_JSON))),
    users: vi.fn(() => Promise.resolve(parseUserPage({ total: 1, rows: [USER_ROW_JSON] }))),
    user: vi.fn((id: string) => Promise.resolve(id === GRACE_ID ? parseUserDetail(USER_JSON) : null)),
    brandJourney: vi.fn((id: string) => Promise.resolve(id === GRACE_ID ? parseBrandJourney(BRAND_JSON) : null)),
    brandAnswers: vi.fn((sessionId: string) =>
      Promise.resolve(sessionId === ARCHETYPES_SESSION ? parseTestAnswers(ANSWERS_JSON) : null),
    ),
    brandFunnel: vi.fn(() => Promise.resolve(parseFunnel(FUNNEL_JSON))),
    auditLog: vi.fn(() => Promise.resolve(parseAuditLog(AUDIT_JSON))),
    plan: vi.fn(() => Promise.resolve({ plan: parsePlan(PLAN_JSON), updatedAt: '2026-11-28T06:05:00Z' })),
    signOutUser: vi.fn(() => Promise.resolve(3)),
    setBanned: vi.fn(() => Promise.resolve()),
    deleteUser: vi.fn(() => Promise.resolve()),
    ...overrides,
  };
  return store as ReturnType<typeof fakeConsoleStore>;
}
