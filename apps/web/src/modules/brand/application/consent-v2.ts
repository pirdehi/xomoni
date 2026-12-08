// The five tests' consents (#622, ADR-0061): agreeing to the five tests (their form: 18 or over, and the consent),
// opening an opt-in section (the mood checks' consent when it isn't given yet, then the section's own, each a separate
// box), withdrawing one (which deletes what it covered, in the database), and reading them for the account page. Each
// returns its value or the problem to show; a store's failure becomes a problem here. Nothing here takes an id from
// the request: the store works as the signed-in person.
import {
  type ConsentRecord,
  currentVersion,
  hasCurrentConsentV2,
  isConsentScope,
  readTestsConsent,
  sectionScope,
} from '../domain/consent-v2';
import { isTestKey } from '../domain/instrument-v2';
import { ITEM_KEY_PATTERN } from '../domain/instrument';
import { BrandError } from '../domain/problems';
import { type BrandProfile, hasCurrentConsent } from '../domain/start';
import { type ConsentsV2Store, type TestsV2Result, type TestsV2Store, TestsV2Error } from './tests-v2';

/** A consent use case's failure: its problem and, for the form, each box not ticked with its message. */
type Failure = Extract<TestsV2Result<never>, { ok: false }>;

const ok = <T>(value: T): TestsV2Result<T> => ({ ok: true, value });

async function guard<T>(work: () => Promise<TestsV2Result<T>>): Promise<TestsV2Result<T>> {
  try {
    return await work();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    if (error instanceof TestsV2Error || error instanceof BrandError)
      return { ok: false, problem: error.problem, detail };
    return { ok: false, problem: 'failed', detail };
  }
}

/** The five tests' form refused: each box not ticked, by its field name, with its message. */
export interface ConsentFormFailure extends Failure {
  readonly fields?: Readonly<Partial<Record<'adult' | 'agree', string>>>;
}

/**
 * Agrees to the five tests from the form's fields (untrusted): both boxes ticked, the brand book's consent given to
 * its current words first, then the five tests' consent to the current words (renewing an older one).
 */
export async function agreeToTestsV2(
  store: ConsentsV2Store & { profile(): Promise<BrandProfile | null> },
  fields: Readonly<Record<string, unknown>>,
): Promise<TestsV2Result<null> | ConsentFormFailure> {
  const form = readTestsConsent(fields);
  if (!form.ok) return { ok: false, problem: 'bad_input', fields: form.fields };
  return guard(async () => {
    if (!hasCurrentConsent(await store.profile())) return { ok: false, problem: 'consent_required' };
    await store.giveConsent('tests', currentVersion('tests'));
    return ok(null);
  });
}

/**
 * Opens the opt-in section `sectionKey` of the test `testKey` (both untrusted) for the person: the section must be one
 * of that test's as they see it, the five tests' consent current, and the mood checks' consent either current or given
 * now (`moodAgreed`, its own box). Then the section's own consent, to the current words. The page saves the section's
 * opt-in answer after this.
 */
export async function openSectionV2(
  store: TestsV2Store,
  testKey: unknown,
  sectionKey: unknown,
  moodAgreed: unknown,
): Promise<TestsV2Result<null>> {
  if (!isTestKey(testKey) || typeof sectionKey !== 'string' || !ITEM_KEY_PATTERN.test(sectionKey))
    return { ok: false, problem: 'not_found' };
  return guard(async () => {
    const [test, consents] = await Promise.all([store.myTest(testKey), store.consents()]);
    if (!test?.instrument.parts.some((part) => part.kind === 'gated' && part.key === sectionKey))
      return { ok: false, problem: 'not_found' };
    if (!hasCurrentConsentV2(consents, 'tests')) return { ok: false, problem: 'tests_consent_required' };
    if (!hasCurrentConsentV2(consents, 'mood')) {
      if (moodAgreed !== true) return { ok: false, problem: 'mood_consent_required' };
      await store.giveConsent('mood', currentVersion('mood'));
    }
    const scope = sectionScope(testKey, sectionKey);
    await store.giveConsent(scope, currentVersion(scope));
    return ok(null);
  });
}

/** Withdraws the person's consent of `scope` (untrusted); whether there was one to withdraw. */
export async function withdrawConsentV2(store: ConsentsV2Store, scope: unknown): Promise<TestsV2Result<boolean>> {
  if (!isConsentScope(scope)) return { ok: false, problem: 'bad_input' };
  return guard(async () => ok(await store.withdrawConsent(scope)));
}

/** Every consent the person gave to the five tests, newest first, for the account page. */
export async function loadConsentsV2(store: ConsentsV2Store): Promise<TestsV2Result<ConsentRecord[]>> {
  return guard(async () => ok(await store.consents()));
}
