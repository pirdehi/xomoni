import { describe, expect, it } from 'vitest';
import {
  CONSENT_V2_PROBLEMS,
  CONSENT_V2_VERSIONS,
  CONSENT_V2_WORDS,
  type ConsentRecord,
  activeConsent,
  activeConsents,
  consentName,
  consentProblemV2,
  currentVersion,
  endedByWithdrawing,
  hasCurrentConsentV2,
  isConsentScope,
  isConsentV2Problem,
  kindOf,
  parseConsents,
  readTestsConsent,
  sectionKeysAnswered,
  sectionNeeded,
  sectionScope,
} from './consent-v2';
import { SAMPLE_PUBLIC_TEST as TEST } from './sample-test-v2';

const SECTION = sectionScope('values-why', 'unlived');

function record(scope: ConsentRecord['scope'], more: Partial<ConsentRecord> = {}): ConsentRecord {
  return {
    id: `id-${scope}`,
    scope,
    version: currentVersion(scope),
    adult: true,
    givenAt: '2026-12-08T10:00:00Z',
    endedAt: null,
    endReason: null,
    testTitle: null,
    sectionTitle: null,
    ...more,
  };
}

describe('scopes', () => {
  it('takes the database’s scopes and nothing else', () => {
    for (const ok of ['tests', 'mood', 'section:values-why:unlived', 'section:a:b_c'])
      expect(isConsentScope(ok)).toBe(true);
    for (const bad of ['', 'Tests', 'section:', 'section:x', 'section:x:y:z', 'section:-x:y', 'all', 7, null])
      expect(isConsentScope(bad)).toBe(false);
  });

  it('names a section’s scope from its test and its own key, and knows each kind', () => {
    expect(SECTION).toBe('section:values-why:unlived');
    expect(kindOf('tests')).toBe('tests');
    expect(kindOf('mood')).toBe('mood');
    expect(kindOf(SECTION)).toBe('section');
    expect(currentVersion(SECTION)).toBe(CONSENT_V2_VERSIONS.section);
  });
});

describe('parseConsents', () => {
  it('reads brand_my_consents’ rows', () => {
    expect(
      parseConsents([
        {
          id: 'a',
          scope: SECTION,
          version: 'v1',
          adult: true,
          given_at: '2026-12-08T10:00:00Z',
          ended_at: null,
          end_reason: null,
          test_title: 'Values',
          section_title: 'The unlived life',
        },
      ]),
    ).toEqual([
      {
        id: 'a',
        scope: SECTION,
        version: 'v1',
        adult: true,
        givenAt: '2026-12-08T10:00:00Z',
        endedAt: null,
        endReason: null,
        testTitle: 'Values',
        sectionTitle: 'The unlived life',
      },
    ]);
  });

  it('leaves out a row that doesn’t fit and reads anything else as none', () => {
    expect(parseConsents([{ id: 'a', scope: 'everything' }, null])).toEqual([]);
    expect(parseConsents(null)).toEqual([]);
    expect(parseConsents({ id: 'a' })).toEqual([]);
  });
});

describe('active and current', () => {
  const records = [
    record('tests', { version: 'old', endedAt: '2026-12-08T11:00:00Z', endReason: 'renewed' }),
    record('tests', { givenAt: '2026-12-08T11:00:00Z' }),
    record('mood', { version: 'mood-old' }),
    record(SECTION, { endedAt: '2026-12-08T12:00:00Z', endReason: 'withdrawn' }),
  ];

  it('finds the one active consent of a scope, never an ended one', () => {
    expect(activeConsent(records, 'tests')?.version).toBe(CONSENT_V2_VERSIONS.tests);
    expect(activeConsent(records, SECTION)).toBeNull();
  });

  it('asks again when the active consent is to older words', () => {
    expect(hasCurrentConsentV2(records, 'tests')).toBe(true);
    expect(hasCurrentConsentV2(records, 'mood')).toBe(false);
    expect(hasCurrentConsentV2(records, SECTION)).toBe(false);
    expect(hasCurrentConsentV2([], 'tests')).toBe(false);
  });

  it('lists the active ones, the five tests first', () => {
    expect(activeConsents([record(SECTION), record('mood'), record('tests')]).map((r) => r.scope)).toEqual([
      'tests',
      'mood',
      SECTION,
    ]);
  });
});

describe('the database’s rule for an answer', () => {
  const all = [record('tests'), record('mood'), record(SECTION)];
  const gate = { optIn: true, adult: true, confirmed: ['ok-optional', 'ok-not-therapy'] };

  it('needs the five tests’ consent for any answer', () => {
    expect(consentProblemV2(TEST, [], 'v01', 3)).toBe('tests_consent_required');
    expect(consentProblemV2(TEST, [record('tests')], 'v01', 3)).toBeNull();
  });

  it('needs the mood checks’ and the section’s for an opt-in, a mood or an answer inside', () => {
    for (const [key, value] of [
      ['unlived', gate],
      ['mood-before', 3],
      ['road-1', { text: 'A road.' }],
      ['mood-after', 2],
    ] as const) {
      expect(consentProblemV2(TEST, [record('tests')], key, value)).toBe('mood_consent_required');
      expect(consentProblemV2(TEST, [record('tests'), record('mood')], key, value)).toBe('section_consent_required');
      expect(consentProblemV2(TEST, all, key, value)).toBeNull();
    }
  });

  it('needs nothing more to decline a section, clear an answer or name a key the test lacks', () => {
    expect(consentProblemV2(TEST, [record('tests')], 'unlived', { optIn: false })).toBeNull();
    expect(consentProblemV2(TEST, [record('tests')], 'road-1', null)).toBeNull();
    expect(consentProblemV2(TEST, [record('tests')], 'nope', 1)).toBeNull();
    expect(sectionNeeded(TEST, 'unlived', { optIn: false })).toBeNull();
    expect(sectionNeeded(TEST, 'v01', 3)).toBeNull();
    expect(sectionNeeded(TEST, 'road-1', { text: 'x' })).toBe(SECTION);
  });

  it('does not take an ended consent for an active one', () => {
    const ended = [record('tests'), record('mood'), record(SECTION, { endedAt: 'x', endReason: 'withdrawn' })];
    expect(consentProblemV2(TEST, ended, 'road-1', { text: 'x' })).toBe('section_consent_required');
  });

  it('knows which answers a section holds', () => {
    expect(sectionKeysAnswered(TEST, { v01: 3, unlived: gate, 'mood-before': 4, 'road-1': { text: 'x' } })).toEqual([
      'unlived',
      'mood-before',
      'road-1',
    ]);
  });

  it('has calm words for every refusal, under the database’s own hints', () => {
    for (const [code, words] of Object.entries(CONSENT_V2_PROBLEMS)) {
      expect(isConsentV2Problem(code)).toBe(true);
      expect(words).toMatch(/^[A-Z].*\.$/);
    }
    expect(isConsentV2Problem('consent_required')).toBe(false);
  });
});

describe('the five tests’ consent form', () => {
  it('needs both boxes', () => {
    expect(readTestsConsent({ adult: 'on', agree: 'on' })).toEqual({ ok: true });
    expect(readTestsConsent({ adult: true, agree: 'true' })).toEqual({ ok: true });
    expect(readTestsConsent({ agree: 'on' })).toEqual({
      ok: false,
      fields: { adult: CONSENT_V2_WORDS.problems.adult },
    });
    expect(readTestsConsent({ adult: 'off', agree: 'yes' })).toEqual({
      ok: false,
      fields: { adult: CONSENT_V2_WORDS.problems.adult, agree: CONSENT_V2_WORDS.problems.agree },
    });
  });

  it('says what the tests are not: clinical, a diagnosis, or for hiring', () => {
    const words = CONSENT_V2_WORDS.tests.points.join(' ');
    expect(words).toMatch(/18 or over/);
    expect(words).toMatch(/not a health, psychological or clinical assessment/);
    expect(words).toMatch(/not for hiring/);
    expect(words).toMatch(/Withdrawing this consent deletes/);
  });
});

describe('consentName', () => {
  it('names each consent as the account page shows it', () => {
    expect(consentName(record('tests'))).toBe('The five tests');
    expect(consentName(record('mood'))).toBe('The mood checks');
    expect(consentName(record(SECTION, { testTitle: 'Values', sectionTitle: 'The unlived life' }))).toBe(
      'Values: The unlived life',
    );
    expect(consentName(record(SECTION))).toBe('values-why: unlived');
  });
});

describe('endedByWithdrawing', () => {
  it('ends what the database ends', () => {
    const other = sectionScope('archetype-shadow', 'shadow');
    expect(['tests', 'mood', SECTION, other].map((s) => endedByWithdrawing('tests', { scope: s as never }))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(['tests', 'mood', SECTION, other].map((s) => endedByWithdrawing('mood', { scope: s as never }))).toEqual([
      false,
      true,
      true,
      true,
    ]);
    expect(['tests', 'mood', SECTION, other].map((s) => endedByWithdrawing(SECTION, { scope: s as never }))).toEqual([
      false,
      false,
      true,
      false,
    ]);
  });
});
