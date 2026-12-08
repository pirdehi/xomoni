// The five tests' consents (#622, ADR-0061): one for the tests themselves, a separate one for the mood checks, and one
// for each opt-in section (the shadow, the unlived life), each with the version of the words the person read and
// their age confirmed. The database stores them (`brand_consents`), refuses what they don't cover, and deletes what a
// withdrawn one covered; this file names the scopes, the current versions and words, reads the stored records, and
// mirrors the database's rule for an answer (`brand_check_answer_consent`). Pure.
import { z } from 'zod';
import { type AnswersV2, type JsonValue, locateKey } from './answers-v2';
import type { PublicInstrumentV2 } from './instrument-v2';

/** A consent's scope as the database names it: the five tests, the mood checks, or one opt-in section. */
export type ConsentScope = 'tests' | 'mood' | `section:${string}:${string}`;

/** The scope's kind. */
export type ConsentKind = 'tests' | 'mood' | 'section';

/** `brand_consent_scope_ok`'s pattern: a test key and a section key as the contract writes them. */
const SCOPE_PATTERN = /^(tests|mood|section:[a-z0-9][a-z0-9-]{0,39}:[a-z0-9][a-z0-9_-]{0,39})$/;

/** Whether `value` is a scope the database takes. */
export function isConsentScope(value: unknown): value is ConsentScope {
  return typeof value === 'string' && SCOPE_PATTERN.test(value);
}

/** The scope of the opt-in section `sectionKey` of the test `testKey`. */
export function sectionScope(testKey: string, sectionKey: string): ConsentScope {
  return `section:${testKey}:${sectionKey}`;
}

/** The kind of `scope`. */
export function kindOf(scope: ConsentScope): ConsentKind {
  return scope === 'tests' || scope === 'mood' ? scope : 'section';
}

/**
 * The version of the words each kind of consent shows now. A person whose active consent is of another version is
 * asked to agree again before going on; agreeing renews it. Change a version whenever its words change.
 */
export const CONSENT_V2_VERSIONS: Readonly<Record<ConsentKind, string>> = {
  tests: 'tests-2026-12-08',
  mood: 'mood-2026-12-08',
  section: 'section-2026-12-08',
};

/** The current version for `scope`. */
export function currentVersion(scope: ConsentScope): string {
  return CONSENT_V2_VERSIONS[kindOf(scope)];
}

/** One consent the person gave, as `brand_my_consents()` lists it. */
export interface ConsentRecord {
  readonly id: string;
  readonly scope: ConsentScope;
  readonly version: string;
  /** Whether they confirmed they are 18 or over: always, as the database refuses anything else. */
  readonly adult: boolean;
  readonly givenAt: string;
  /** When it ended, or null while it is active. */
  readonly endedAt: string | null;
  /** `withdrawn` by the person, or `renewed` by agreeing to newer words; null while active. */
  readonly endReason: 'withdrawn' | 'renewed' | null;
  /** For a section: its test's title and its own, from the version the person took; null otherwise. */
  readonly testTitle: string | null;
  readonly sectionTitle: string | null;
}

const recordSchema = z.object({
  id: z.string().min(1),
  scope: z.string().refine(isConsentScope),
  version: z.string().min(1),
  adult: z.boolean(),
  given_at: z.string(),
  ended_at: z.string().nullable(),
  end_reason: z.enum(['withdrawn', 'renewed']).nullable(),
  test_title: z.string().nullish(),
  section_title: z.string().nullish(),
});

/** Reads `brand_my_consents()`'s answer; a record that doesn't fit is left out, anything else is an empty list. */
export function parseConsents(data: unknown): ConsentRecord[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((raw) => {
    const row = recordSchema.safeParse(raw);
    if (!row.success) return [];
    const r = row.data;
    return [
      {
        id: r.id,
        scope: r.scope,
        version: r.version,
        adult: r.adult,
        givenAt: r.given_at,
        endedAt: r.ended_at,
        endReason: r.end_reason,
        testTitle: r.test_title ?? null,
        sectionTitle: r.section_title ?? null,
      },
    ];
  });
}

/** The active consent of `scope`, or null. */
export function activeConsent(records: readonly ConsentRecord[], scope: ConsentScope): ConsentRecord | null {
  return records.find((r) => r.scope === scope && r.endedAt === null) ?? null;
}

/** Whether `scope` has an active consent to the current words: only then does the page go on without asking. */
export function hasCurrentConsentV2(records: readonly ConsentRecord[], scope: ConsentScope): boolean {
  return activeConsent(records, scope)?.version === currentVersion(scope);
}

/** The active consents, the five tests' first, then the mood checks', then the sections' in the order given. */
export function activeConsents(records: readonly ConsentRecord[]): ConsentRecord[] {
  const rank = (r: ConsentRecord) => ({ tests: 0, mood: 1, section: 2 })[kindOf(r.scope)];
  return records
    .filter((r) => r.endedAt === null)
    .sort((a, b) => rank(a) - rank(b) || a.givenAt.localeCompare(b.givenAt));
}

/** What the database refuses when a consent is missing (its hints). */
export type ConsentV2Problem = 'tests_consent_required' | 'mood_consent_required' | 'section_consent_required';

/** The words a person reads for each {@link ConsentV2Problem}. */
export const CONSENT_V2_PROBLEMS: Readonly<Record<ConsentV2Problem, string>> = {
  tests_consent_required: 'Agree to how the five tests use your answers first.',
  mood_consent_required: 'Agree to the mood checks first: this section asks how you feel before and after.',
  section_consent_required: 'Open this section first: its boxes ask for your consent.',
};

/** Whether `value` is one of {@link ConsentV2Problem}'s codes. */
export function isConsentV2Problem(value: unknown): value is ConsentV2Problem {
  return typeof value === 'string' && Object.hasOwn(CONSENT_V2_PROBLEMS, value);
}

/**
 * The section consent an answer needs beyond the five tests' own (`brand_check_answer_consent`): an opt-in (not a
 * decline), a mood check, or an answer inside an opt-in section needs the mood checks' consent and that section's.
 * Null when it needs none: a question outside the sections, a decline, or a key the test doesn't have.
 */
export function sectionNeeded(test: PublicInstrumentV2, key: string, value: JsonValue | null): ConsentScope | null {
  const found = locateKey(test, key);
  if (!found || value === null) return null;
  const { gated } = found;
  if (!gated) return null;
  if (found.role === 'gate') {
    const optIn = typeof value === 'object' && !Array.isArray(value) && (value as Record<string, JsonValue>).optIn;
    if (optIn !== true) return null;
  }
  return sectionScope(test.key, gated.key);
}

/**
 * Why the answer `value` under `key` can't be saved with the active consents `records`, as the database would refuse
 * it, or null. The five tests' own consent is checked when the page opens and again by the database.
 */
export function consentProblemV2(
  test: PublicInstrumentV2,
  records: readonly ConsentRecord[],
  key: string,
  value: JsonValue | null,
): ConsentV2Problem | null {
  if (!activeConsent(records, 'tests')) return 'tests_consent_required';
  const section = sectionNeeded(test, key, value);
  if (!section) return null;
  if (!activeConsent(records, 'mood')) return 'mood_consent_required';
  return activeConsent(records, section) ? null : 'section_consent_required';
}

/** The keys among `answers` that an opt-in section holds, so a page knows what a withdrawal would delete. */
export function sectionKeysAnswered(test: PublicInstrumentV2, answers: AnswersV2): string[] {
  return Object.keys(answers).filter((key) => {
    const found = locateKey(test, key);
    return found !== null && found.gated !== null;
  });
}

/** What the five tests' consent form gets back when it didn't go on: a message, and each box not ticked. */
export interface TestsConsentState {
  readonly error?: string;
  readonly fields?: Readonly<Partial<Record<'adult' | 'agree', string>>>;
}

/** What withdrawing a consent gets back: done (whether there was one to end), or a message safe to show. */
export interface WithdrawState {
  readonly withdrawn?: boolean;
  readonly error?: string;
}

/** The five tests' consent form: both boxes ticked, or which one isn't. */
export type TestsConsentCheck =
  { readonly ok: true } | { readonly ok: false; readonly fields: Partial<Record<'adult' | 'agree', string>> };

/** A checkbox as a form sends it: `on` (or `true`) when ticked. */
const ticked = (value: unknown) => value === 'on' || value === 'true' || value === true;

/** Checks the five tests' consent form's fields, as a form or a request sends them. */
export function readTestsConsent(fields: Readonly<Record<string, unknown>>): TestsConsentCheck {
  const wrong: Partial<Record<'adult' | 'agree', string>> = {};
  if (!ticked(fields.adult)) wrong.adult = CONSENT_V2_WORDS.problems.adult;
  if (!ticked(fields.agree)) wrong.agree = CONSENT_V2_WORDS.problems.agree;
  return Object.keys(wrong).length === 0 ? { ok: true } : { ok: false, fields: wrong };
}

/** The consents' words: the five tests' form, the mood checks' box, each consent's name, and what withdrawing does. */
export const CONSENT_V2_WORDS = {
  tests: {
    title: 'Before your five tests',
    lead: 'Please read this once. You can withdraw your consent at any time from your account.',
    points: [
      'The tests are for people 18 or over.',
      'They describe how you see yourself, to build your brand. They are not a health, psychological or clinical assessment, and nothing in them diagnoses anything.',
      'They are not for hiring, selection or any decision about you by someone else.',
      'Your answers are kept on Xomoni’s server, read by you and, only to support you, by Xomoni’s founder through an audited view that never shows your moods or private writing.',
      'Two optional sections (the shadow and the unlived life) ask for their own consent first, with a short check of how you feel before and after.',
      'You can download or delete your answers at any time. Withdrawing this consent deletes your answers to the five tests.',
    ],
    adult: 'I am 18 or over.',
    agree: 'I agree to how the five tests use my answers.',
    submit: 'Agree and see my tests',
    renewed: 'The words above changed since you last agreed. Please read them and agree again to go on.',
  },
  mood: {
    legend: 'The mood checks',
    text: 'This section asks how you feel on a scale of five, before and after. Your answers are kept with your test and used only to offer you support if you feel worse; they are never shown to anyone else or scored.',
    agree: 'I agree to the mood checks.',
    given: 'You agreed to the mood checks.',
  },
  names: {
    tests: 'The five tests',
    mood: 'The mood checks',
    section: 'An opt-in section',
  },
  withdraw: {
    tests:
      'Withdrawing deletes every answer you gave to the five tests, and ends your consent to the mood checks and to every opt-in section.',
    mood: 'Withdrawing deletes everything you answered in the opt-in sections, your moods included, and ends your consent to each of them.',
    section: 'Withdrawing deletes everything you answered in this section, your moods included.',
  },
  problems: {
    adult: 'The five tests are for people 18 or over.',
    agree: 'Agree to how the five tests use your answers to go on.',
  },
} as const;

/** The name a person reads for a consent: the five tests, the mood checks, or the section's test and title. */
export function consentName(record: Pick<ConsentRecord, 'scope' | 'testTitle' | 'sectionTitle'>): string {
  const kind = kindOf(record.scope);
  if (kind !== 'section') return CONSENT_V2_WORDS.names[kind];
  const [, test, section] = record.scope.split(':');
  return `${record.testTitle ?? test ?? ''}: ${record.sectionTitle ?? section ?? ''}`;
}

/**
 * Whether withdrawing `scope` ends `record` too, as `brand_withdraw_consent` does: the five tests' ends every consent
 * of the five tests, the mood checks' ends every section's with it, a section's only itself.
 */
export function endedByWithdrawing(scope: ConsentScope, record: Pick<ConsentRecord, 'scope'>): boolean {
  if (scope === 'tests') return true;
  if (scope === 'mood') return record.scope === 'mood' || kindOf(record.scope) === 'section';
  return record.scope === scope;
}
