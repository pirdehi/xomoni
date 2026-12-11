import { describe, expect, it, vi } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { BASIC_ANSWERS, V2_KEY, fakeTestsV2Store, v2Consent, v2Take } from '@test/fakes/brand-v2';
import { CONSENT_V2_VERSIONS, CONSENT_V2_WORDS, sectionScope } from '../domain/consent-v2';
import { BrandError } from '../domain/problems';
import { agreeToTestsV2, loadConsentsV2, openSectionV2, withdrawConsentV2 } from './consent-v2';
import { TestsV2Error, beginTestV2, saveAnswersV2 } from './tests-v2';

const SECTION = sectionScope(V2_KEY, 'unlived');
const allow = () => ({ ok: true as const });

describe('agreeToTestsV2 (#622)', () => {
  it('gives the five tests’ consent to the current words once both boxes are ticked', async () => {
    const store = fakeTestsV2Store();
    expect(await agreeToTestsV2(store, { adult: 'on', agree: 'on' })).toEqual({ ok: true, value: null });
    expect(store.giveConsent).toHaveBeenCalledWith('tests', CONSENT_V2_VERSIONS.tests);
  });

  it('says which box is empty and asks nothing of the database', async () => {
    const store = fakeTestsV2Store();
    expect(await agreeToTestsV2(store, { agree: 'on' })).toEqual({
      ok: false,
      problem: 'bad_input',
      fields: { adult: CONSENT_V2_WORDS.problems.adult },
    });
    expect(store.giveConsent).not.toHaveBeenCalled();
  });

  it('needs the brand book’s consent first', async () => {
    const store = fakeTestsV2Store({ profile: () => Promise.resolve({ ...PROFILE, consentVersion: 'old' }) });
    expect(await agreeToTestsV2(store, { adult: 'on', agree: 'on' })).toMatchObject({ problem: 'consent_required' });
    expect(store.giveConsent).not.toHaveBeenCalled();
  });

  it('turns a store’s failure into its problem', async () => {
    const store = fakeTestsV2Store({ giveConsent: () => Promise.reject(new TestsV2Error('rate_limited', 'too many')) });
    expect(await agreeToTestsV2(store, { adult: 'on', agree: 'on' })).toMatchObject({ problem: 'rate_limited' });
    const broken = fakeTestsV2Store({ giveConsent: () => Promise.reject(new Error('down')) });
    expect(await agreeToTestsV2(broken, { adult: 'on', agree: 'on' })).toMatchObject({ problem: 'failed' });
  });
});

describe('openSectionV2 (#622)', () => {
  it('gives the mood checks’ consent when agreed now, then the section’s', async () => {
    const store = fakeTestsV2Store();
    expect(await openSectionV2(store, V2_KEY, 'unlived', true)).toEqual({ ok: true, value: null });
    expect(store.giveConsent).toHaveBeenNthCalledWith(1, 'mood', CONSENT_V2_VERSIONS.mood);
    expect(store.giveConsent).toHaveBeenNthCalledWith(2, SECTION, CONSENT_V2_VERSIONS.section);
  });

  it('doesn’t give the mood checks’ consent again when it is current', async () => {
    const store = fakeTestsV2Store({ consents: () => Promise.resolve([v2Consent('tests'), v2Consent('mood')]) });
    expect(await openSectionV2(store, V2_KEY, 'unlived', false)).toEqual({ ok: true, value: null });
    expect(store.giveConsent).toHaveBeenCalledTimes(1);
    expect(store.giveConsent).toHaveBeenCalledWith(SECTION, CONSENT_V2_VERSIONS.section);
  });

  it('refuses without the mood checks’ box, and gives nothing', async () => {
    const store = fakeTestsV2Store();
    expect(await openSectionV2(store, V2_KEY, 'unlived', false)).toMatchObject({ problem: 'mood_consent_required' });
    expect(await openSectionV2(store, V2_KEY, 'unlived', 'true')).toMatchObject({ problem: 'mood_consent_required' });
    expect(store.giveConsent).not.toHaveBeenCalled();
  });

  it('refuses without the five tests’ consent to the current words', async () => {
    const store = fakeTestsV2Store({ consents: () => Promise.resolve([v2Consent('tests', { version: 'old' })]) });
    expect(await openSectionV2(store, V2_KEY, 'unlived', true)).toMatchObject({ problem: 'tests_consent_required' });
    expect(store.giveConsent).not.toHaveBeenCalled();
  });

  it('refuses a section the test doesn’t have, a part that isn’t one, and keys that can’t be', async () => {
    const store = fakeTestsV2Store();
    for (const [test, section] of [
      [V2_KEY, 'nope'],
      [V2_KEY, 'values'],
      ['personality', 'unlived'],
      ['../x', 'unlived'],
      [V2_KEY, 'Bad Key'],
      [V2_KEY, 7],
    ])
      expect(await openSectionV2(store, test, section, true)).toMatchObject({ ok: false, problem: 'not_found' });
    expect(store.giveConsent).not.toHaveBeenCalled();
  });
});

describe('withdrawConsentV2 and loadConsentsV2 (#622)', () => {
  it('withdraws a scope the database knows, and says whether there was one', async () => {
    const store = fakeTestsV2Store({ withdrawConsent: vi.fn(() => Promise.resolve(false)) });
    expect(await withdrawConsentV2(store, SECTION)).toEqual({ ok: true, value: false });
    expect(store.withdrawConsent).toHaveBeenCalledWith(SECTION);
  });

  it('refuses anything else before asking the database', async () => {
    const store = fakeTestsV2Store();
    for (const scope of ['everything', '', null, 3, 'section:x'])
      expect(await withdrawConsentV2(store, scope)).toMatchObject({ problem: 'bad_input' });
    expect(store.withdrawConsent).not.toHaveBeenCalled();
  });

  it('says when the withdrawal failed or the session ended', async () => {
    const down = fakeTestsV2Store({ withdrawConsent: () => Promise.reject(new Error('down')) });
    expect(await withdrawConsentV2(down, 'tests')).toMatchObject({ problem: 'failed' });
    const out = fakeTestsV2Store({ withdrawConsent: () => Promise.reject(new BrandError('signed_out', 'x')) });
    expect(await withdrawConsentV2(out, 'tests')).toMatchObject({ problem: 'signed_out' });
  });

  it('reads the consents, or says it couldn’t', async () => {
    expect(await loadConsentsV2(fakeTestsV2Store())).toEqual({ ok: true, value: [v2Consent('tests')] });
    const down = fakeTestsV2Store({ consents: () => Promise.reject(new Error('down')) });
    expect(await loadConsentsV2(down)).toMatchObject({ ok: false, problem: 'failed' });
  });
});

describe('the five tests’ use cases with consents (#622)', () => {
  it('starts a take only with the five tests’ consent to the current words', async () => {
    const none = fakeTestsV2Store({ consents: () => Promise.resolve([]) });
    expect(await beginTestV2(none, V2_KEY)).toMatchObject({ problem: 'tests_consent_required' });
    expect(none.start).not.toHaveBeenCalled();
    const old = fakeTestsV2Store({ consents: () => Promise.resolve([v2Consent('tests', { version: 'old' })]) });
    expect(await beginTestV2(old, V2_KEY)).toMatchObject({ problem: 'tests_consent_required' });
    expect(await beginTestV2(fakeTestsV2Store(), V2_KEY)).toMatchObject({ ok: true });
  });

  const advanced = v2Take({ level: 'advanced', answers: BASIC_ANSWERS });
  const write = (answers: Record<string, unknown>) => ({ test: V2_KEY, sessionId: advanced.id, answers });
  const opened = { optIn: true, adult: true, confirmed: ['ok-optional', 'ok-not-therapy'] };

  it('saves an opt-in only with the mood checks’ and the section’s consent, reading them only then', async () => {
    const without = fakeTestsV2Store({}, advanced);
    expect(await saveAnswersV2({ store: without, allow }, 'ada', write({ unlived: opened }))).toMatchObject({
      ok: false,
      problem: 'mood_consent_required',
      items: { unlived: expect.stringMatching(/mood checks/) as unknown },
    });
    expect(without.saveAnswers).not.toHaveBeenCalled();

    const moodOnly = fakeTestsV2Store(
      { consents: () => Promise.resolve([v2Consent('tests'), v2Consent('mood')]) },
      advanced,
    );
    expect(await saveAnswersV2({ store: moodOnly, allow }, 'ada', write({ unlived: opened }))).toMatchObject({
      problem: 'section_consent_required',
    });

    const all = fakeTestsV2Store(
      { consents: () => Promise.resolve([v2Consent('tests'), v2Consent('mood'), v2Consent(SECTION)]) },
      advanced,
    );
    expect(await saveAnswersV2({ store: all, allow }, 'ada', write({ unlived: opened }))).toEqual({
      ok: true,
      value: { saved: 1 },
    });
  });

  it('reads no consent for an answer outside the sections, or a declined section', async () => {
    const store = fakeTestsV2Store({}, advanced);
    expect(await saveAnswersV2({ store, allow }, 'ada', write({ v01: 2, unlived: { optIn: false } }))).toMatchObject({
      ok: true,
    });
    expect(store.consents).not.toHaveBeenCalled();
  });
});
