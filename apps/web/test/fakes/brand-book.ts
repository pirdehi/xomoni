// The brand book's test data (#543): Ada's book, its section jobs and versions, a whole made-up book in the blocks'
// shape, a book store whose every method is a `vi.fn` answering from them, a brand AI that writes each section, and
// the gateway's runner on the fake AI with every prompt the book runs. Never the private content.
import { type Mock, vi } from 'vitest';
import type { BookAi, BookStore } from '@/modules/brand/application/book-ports';
import type { BookSection } from '@/modules/brand/domain/blocks';
import { BOOK_SECTIONS, type BookSectionKey } from '@/modules/brand/domain/book';
import type { SectionJob, SectionJobStatus } from '@/modules/brand/domain/book-generation';
import type { BookRecord, BookVersion, BookVersionSummary } from '@/modules/brand/domain/book-versions';
import type { BrandProfile } from '@/modules/brand/domain/start';
import type { BookRequestDeps } from '@/modules/brand/server/book-access';
import { runBrandTask } from '@/modules/brand-ai/application/run-task';
import type { Prompt } from '@/modules/brand-ai/application/ports';
import { fakeModelClient } from '@/modules/brand-ai/infrastructure/fake-model';
import { memoryBudget, memoryKnowledge, memoryPrompts, memoryUsageLog } from '@/modules/brand-ai/infrastructure/memory';
import { BRAND_OUTPUT_VALIDATORS } from '@/modules/brand-ai/server/validators';
import type { RunBrandTask } from '@/modules/brand/server/ai';
import {
  ADA_ID,
  ALL_TAKEN,
  ANALYSES,
  INTERVIEW_DONE,
  TESTED_PROFILE,
  analysisRecord,
  analysisSummary,
  fakeBrandDeps,
  fakeBrandStore,
  interviewTurns,
} from './brand';

/** Ada's book and its versions' ids. */
export const BOOK_ID = '00000000-0000-4000-e000-000000000001';
export const VERSIONS = {
  generated: '00000000-0000-4000-e000-000000000011',
  edited: '00000000-0000-4000-e000-000000000012',
  other: '00000000-0000-4000-e000-000000000099',
} as const;

/** Ada once her three analyses are made. */
export const ANALYSED_PROFILE: BrandProfile = { ...TESTED_PROFILE, stage: 'analysed' };

/** Ada's book while it is being made: no version yet. */
export const NEW_BOOK: BookRecord = {
  id: BOOK_ID,
  title: 'My brand book',
  currentVersionId: null,
  createdAt: '2026-12-02T09:00:00Z',
};

/** Ada's book once made, showing its first version. */
export const MADE_BOOK: BookRecord = { ...NEW_BOOK, currentVersionId: VERSIONS.generated };

/** One made-up section in the blocks' shape, with `title`. */
export function sampleSection(key: BookSectionKey, title?: string): BookSection {
  const name = title ?? BOOK_SECTIONS.find((section) => section.key === key)?.title ?? key;
  return {
    key,
    title: name,
    blocks: [
      { type: 'heading', text: key === 'cover' ? 'Your brand book' : `${name}, in short` },
      { type: 'paragraph', text: `A made-up paragraph for ${key}.` },
      { type: 'list', items: ['A first point', 'A second point'] },
    ],
  };
}

/** A whole made-up book: the twenty sections in order, in the blocks' shape. */
export function sampleBook(): BookSection[] {
  return BOOK_SECTIONS.map((section) => sampleSection(section.key));
}

/** One section's job. */
export function job(key: BookSectionKey, status: SectionJobStatus, over: Partial<SectionJob> = {}): SectionJob {
  return {
    key,
    status,
    attempts: status === 'queued' ? 0 : 1,
    error: null,
    updatedAt: '2026-12-02T09:00:00Z',
    ...over,
  };
}

/** The twenty jobs, the first `done` of them done and the rest queued. */
export function jobs(done = 0): SectionJob[] {
  return BOOK_SECTIONS.map((section, i) => job(section.key, i < done ? 'done' : 'queued'));
}

/** A version of Ada's book. */
export function version(id: string = VERSIONS.generated, over: Partial<BookVersion> = {}): BookVersion {
  return {
    id,
    bookId: BOOK_ID,
    source: 'generated',
    createdAt: '2026-12-02T10:00:00Z',
    sections: sampleBook(),
    ...over,
  };
}

/** Ada's versions: the generated one, then her edit. */
export const VERSION_LIST: BookVersionSummary[] = [
  { id: VERSIONS.edited, source: 'edited', createdAt: '2026-12-02T11:00:00Z' },
  { id: VERSIONS.generated, source: 'generated', createdAt: '2026-12-02T10:00:00Z' },
];

/** A book store whose every method is a `vi.fn`. */
export type MockBookStore = { [K in keyof BookStore]: Mock<BookStore[K]> };

/** A book store as Ada, while her book is being made with `done` sections done; each method a `vi.fn`. */
export function fakeBookStore(overrides: Partial<MockBookStore> = {}, done = 0): MockBookStore {
  return {
    latestBook: vi.fn<BookStore['latestBook']>(() => Promise.resolve(NEW_BOOK)),
    createBook: vi.fn<BookStore['createBook']>(() => Promise.resolve(NEW_BOOK)),
    queueBook: vi.fn<BookStore['queueBook']>(() => Promise.resolve()),
    jobs: vi.fn<BookStore['jobs']>(() => Promise.resolve(jobs(done))),
    writtenSections: vi.fn<BookStore['writtenSections']>(() =>
      Promise.resolve(
        sampleBook()
          .slice(0, done)
          .map((section) => ({ key: section.key, section })),
      ),
    ),
    startSection: vi.fn<BookStore['startSection']>(() => Promise.resolve()),
    finishSection: vi.fn<BookStore['finishSection']>(() => Promise.resolve()),
    failSection: vi.fn<BookStore['failSection']>(() => Promise.resolve()),
    finishBook: vi.fn<BookStore['finishBook']>(() => Promise.resolve(VERSIONS.generated)),
    versions: vi.fn<BookStore['versions']>(() => Promise.resolve(VERSION_LIST)),
    version: vi.fn<BookStore['version']>((id) =>
      Promise.resolve(id === VERSIONS.generated || id === VERSIONS.edited ? version(id) : null),
    ),
    saveVersion: vi.fn<BookStore['saveVersion']>(() => Promise.resolve(VERSIONS.edited)),
    restoreVersion: vi.fn<BookStore['restoreVersion']>(() => Promise.resolve(VERSIONS.edited)),
    rename: vi.fn<BookStore['rename']>(() => Promise.resolve()),
    recordExport: vi.fn<BookStore['recordExport']>(() => Promise.resolve()),
    aiCallsToday: vi.fn<BookStore['aiCallsToday']>(() => Promise.resolve(4)),
    ...overrides,
  };
}

/** Ada's book store once her book is made, showing its first version. */
export function madeBookStore(overrides: Partial<MockBookStore> = {}): MockBookStore {
  return fakeBookStore(
    {
      latestBook: vi.fn<BookStore['latestBook']>(() => Promise.resolve(MADE_BOOK)),
      jobs: vi.fn<BookStore['jobs']>(() => Promise.resolve(jobs(20))),
      ...overrides,
    },
    20,
  );
}

/** Ada's brand store once her three analyses are made, after her finished interview. */
export function analysedStore(overrides: Parameters<typeof fakeBrandStore>[0] = {}) {
  return fakeBrandStore({
    profile: vi.fn(() => Promise.resolve(ANALYSED_PROFILE)),
    tests: vi.fn(() => Promise.resolve(ALL_TAKEN)),
    interviewTurns: vi.fn(() => Promise.resolve(interviewTurns(6))),
    finishedInterviews: vi.fn(() => Promise.resolve([INTERVIEW_DONE])),
    analyses: vi.fn(() =>
      Promise.resolve([analysisSummary('archetype'), analysisSummary('personality'), analysisSummary('professional')]),
    ),
    analysis: vi.fn((id: string) => {
      const kind = (Object.keys(ANALYSES) as (keyof typeof ANALYSES)[]).find((k) => ANALYSES[k] === id);
      return Promise.resolve(kind && kind !== 'older' ? analysisRecord(kind) : null);
    }),
    ...overrides,
  });
}

/** Ada's brand AI for the book: each section in its shape, with `fake` as the model. */
export function fakeBookAi(overrides: Partial<{ section: Mock<BookAi['section']> }> = {}): {
  section: Mock<BookAi['section']>;
} {
  return {
    section: vi.fn<BookAi['section']>((key) =>
      Promise.resolve({ ok: true as const, value: sampleSection(key), model: 'fake', promptVersion: 5 }),
    ),
    ...overrides,
  };
}

/** The book's request, scripted: on, signed in as Ada, with her brand data and her books. */
export function fakeBookDeps(
  over: Partial<BookRequestDeps> = {},
  store = analysedStore(),
  books: BookStore = fakeBookStore(),
) {
  return {
    ...fakeBrandDeps({}, store),
    books: vi.fn<BookRequestDeps['books']>(() => Promise.resolve(books)),
    dailyCalls: vi.fn<BookRequestDeps['dailyCalls']>(() => 60),
    ...over,
  };
}

/** Every prompt the book runs, made up: the twenty sections'. */
const BOOK_PROMPTS: Prompt[] = BOOK_SECTIONS.map((section) => ({
  key: `book.${section.key}`,
  version: 5,
  body: `Made-up prompt book.${section.key}.`,
}));

/** The gateway's runner on the fake AI, as Ada, with the book's prompts; its model and usage log to read. */
export function fakeBookRunner({ dailyCalls = 60 }: { dailyCalls?: number } = {}) {
  const model = fakeModelClient();
  const usage = memoryUsageLog();
  const deps = {
    prompts: memoryPrompts(BOOK_PROMPTS),
    knowledge: memoryKnowledge([]),
    usage,
    budget: memoryBudget(dailyCalls, usage),
    model,
    validators: BRAND_OUTPUT_VALIDATORS,
    dailyCalls,
    now: () => 0,
  };
  const run = ((request) => runBrandTask(deps, ADA_ID, request)) as RunBrandTask;
  return { run, model, usage };
}

// ── The visual identity (#566) ─────────────────────────────────────────────────────────────────

/** Ada's palette: five colours, a dark text neutral (Ink) and a light background one (Paper), 14:1 apart. */
export const PALETTE = [
  { name: 'Ink', hex: '#1F2937' },
  { name: 'Paper', hex: '#FAFAF7' },
  { name: 'Accent', hex: '#2563EB' },
  { name: 'Sage', hex: '#6B8F71' },
  { name: 'Sand', hex: '#E9DFC9' },
] as const;

/** Ada's fonts: Fraunces for headings, Inter for text, each with why it fits. */
export const TYPOGRAPHY = {
  type: 'typography',
  heading: { font: 'Fraunces', why: 'Soft and crafted, like your Creator side.' },
  body: { font: 'Inter', why: 'Clear and calm for long reading.' },
} as const satisfies BookSection['blocks'][number];

/**
 * Ada's book with its visual identity: the visual direction with `palette` and the font pair, the personality
 * profile and the 90-day plan with words of their own.
 */
export function visualBook(palette: readonly { name: string; hex: string }[] = PALETTE): BookSection[] {
  return sampleBook().map((section) => {
    if (section.key === 'visual')
      return {
        ...section,
        blocks: [
          { type: 'paragraph', text: 'Calm colours and a soft serif.' },
          { type: 'swatches', items: palette.map((colour) => ({ ...colour })) },
          TYPOGRAPHY,
        ],
      };
    if (section.key === 'personality')
      return {
        ...section,
        blocks: [
          { type: 'paragraph', text: 'You explain hard things simply. You think before you speak, and it shows.' },
        ],
      };
    if (section.key === 'plan-90')
      return {
        ...section,
        blocks: [
          { type: 'heading', text: 'Weeks 1–4' },
          { type: 'list', items: ['Rewrite your headline around clear writing.', 'Publish one guide a week.'] },
        ],
      };
    return section;
  });
}
