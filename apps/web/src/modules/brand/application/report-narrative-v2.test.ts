import { describe, expect, it, vi } from 'vitest';
import { ADA_ID, PROFILE } from '@test/fakes/brand';
import { fakeTestsV2Store } from '@test/fakes/brand-v2';
import {
  type ReportFacts,
  type ReportNarrative,
  type StoredNarrative,
  factsDigestText,
  reportFacts,
} from '../domain/report-narrative-v2';
import { buildReportV2 } from '../domain/report-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { oneAtATime } from './one-at-a-time';
import type { AiOutcome, RateLimiter } from './ports';
import {
  type NarrativeStore,
  type NarrativeToSave,
  type NarrativeWriteDeps,
  type ReportAi,
  narrativeView,
  writeNarrative,
} from './report-narrative-v2';
import type { RaterRoundPort } from './results-v2';
import { scoreTestV2 } from './score-v2';
import { TestsV2Error } from './tests-v2';

const INPUT = sampleResultInputV2('personality', 'basic');
const RESULT = scoreTestV2(INPUT);
const REPORT = buildReportV2(INPUT.instrument, RESULT);
const FACTS = reportFacts(REPORT);

/** A made-up digest: the text's length, padded to 64 hex digits, so the same facts give the same digest. */
const digest = (text: string) => Promise.resolve(text.length.toString(16).padStart(64, '0'));

/** A narrative of `facts` that passes every check. */
function grounded(facts: ReportFacts): ReportNarrative {
  const first = facts.sections[0]?.facts[0];
  return {
    summary: [{ text: `${first?.names[0] ?? ''} stands out in your report.`, facts: [first?.id ?? ''] }],
    sections: [
      {
        key: facts.sections[0]?.key ?? '',
        sentences: [{ text: `${first?.names[0] ?? ''} first.`, facts: [first?.id ?? ''] }],
      },
    ],
  };
}

/** The narratives' store in memory, its calls watched. */
function memoryNarratives(kept: StoredNarrative | null = null) {
  const saved: NarrativeToSave[] = [];
  const store: NarrativeStore & { saved: NarrativeToSave[] } = {
    saved,
    narrative: vi.fn(() => Promise.resolve(kept)),
    saveNarrative: vi.fn((n: NarrativeToSave) => {
      saved.push(n);
      return Promise.resolve();
    }),
  };
  return store;
}

const noRound: RaterRoundPort = { round: () => Promise.resolve({ status: 'none', answered: 0 }) };
const allowAll: RateLimiter = () => ({ ok: true });

/** An AI that answers `outcome`, its calls watched. */
const aiAnswering = (outcome: AiOutcome<unknown>): ReportAi & { narrative: ReturnType<typeof vi.fn> } => ({
  narrative: vi.fn(() => Promise.resolve(outcome)),
});

function deps(over: Partial<NarrativeWriteDeps> = {}): NarrativeWriteDeps {
  return {
    results: fakeTestsV2Store({ resultInput: vi.fn(() => Promise.resolve(INPUT)) }),
    raters: noRound,
    narratives: memoryNarratives(),
    ai: aiAnswering({ ok: true, value: grounded(FACTS), model: 'fake-brand-ai', promptVersion: 3 }),
    allow: allowAll,
    once: oneAtATime(),
    digest,
    ...over,
  };
}

describe('narrativeView (#636)', () => {
  it('shows kept words written from the same facts, and asks for none', async () => {
    const kept = { factsDigest: await digest(factsDigestText(FACTS)), content: grounded(FACTS) };
    const narratives = memoryNarratives(kept);
    expect(await narrativeView({ narratives, digest }, RESULT, REPORT)).toEqual({
      narrative: grounded(FACTS),
      write: false,
    });
    expect(narratives.narrative).toHaveBeenCalledWith(RESULT.sessionId, 'basic');
  });

  it('asks for words when none are kept, when they were written from other facts, or fail a check now', async () => {
    const view = (kept: StoredNarrative | null) =>
      narrativeView({ narratives: memoryNarratives(kept), digest }, RESULT, REPORT);
    expect(await view(null)).toEqual({ narrative: null, write: true });
    expect(await view({ factsDigest: 'f'.repeat(64), content: grounded(FACTS) })).toEqual({
      narrative: null,
      write: true,
    });
    const bad = { ...grounded(FACTS), summary: [{ text: 'You have a disorder.', facts: ['f1'] }] };
    expect(await view({ factsDigest: await digest(factsDigestText(FACTS)), content: bad })).toEqual({
      narrative: null,
      write: true,
    });
  });

  it('never throws: words that can’t be read leave the report as it is and are asked for', async () => {
    const broken: NarrativeStore = {
      narrative: () => Promise.reject(new Error('down')),
      saveNarrative: () => Promise.resolve(),
    };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await narrativeView({ narratives: broken, digest }, RESULT, REPORT)).toEqual({
      narrative: null,
      write: true,
    });
  });

  it('asks for nothing when the report has nothing to write from', async () => {
    const empty = {
      ...REPORT,
      sections: [{ key: 'about', title: 'About', blocks: [{ kind: 'note' as const, text: 'x' }] }],
    };
    const narratives = memoryNarratives();
    expect(await narrativeView({ narratives, digest }, RESULT, empty)).toEqual({ narrative: null, write: false });
    expect(narratives.narrative).not.toHaveBeenCalled();
  });
});

describe('writeNarrative (#636)', () => {
  it('asks the brand AI once with the report’s facts only, checks the words and keeps them with their digest', async () => {
    const d = deps();
    const result = await writeNarrative(d, ADA_ID, 'personality');
    expect(result).toEqual({ ok: true, value: grounded(FACTS) });
    expect(d.ai.narrative).toHaveBeenCalledTimes(1);
    const [test, level, input] = vi.mocked(d.ai.narrative).mock.calls[0] ?? [];
    expect([test, level]).toEqual(['personality', 'basic']);
    expect(Object.keys(input ?? {})).toEqual(['test', 'level', 'title', 'sections']);
    expect(JSON.stringify(input)).not.toMatch(/percentile/i);
    expect(JSON.stringify(input)).not.toContain(ADA_ID);
    expect((d.narratives as ReturnType<typeof memoryNarratives>).saved).toEqual([
      {
        sessionId: INPUT.sessionId,
        level: 'basic',
        factsDigest: await digest(factsDigestText(FACTS)),
        content: grounded(FACTS),
        model: 'fake-brand-ai',
        promptVersion: 3,
      },
    ]);
  });

  it('reads the report compared with everyone, whatever group the page shows', async () => {
    const d = deps();
    await writeNarrative(d, ADA_ID, 'personality');
    expect(d.results.resultInput).toHaveBeenCalledWith('personality');
  });

  it('gives back kept words that still fit, with no call', async () => {
    const kept = { factsDigest: await digest(factsDigestText(FACTS)), content: grounded(FACTS) };
    const d = deps({ narratives: memoryNarratives(kept) });
    expect(await writeNarrative(d, ADA_ID, 'personality')).toEqual({ ok: true, value: grounded(FACTS) });
    expect(d.ai.narrative).not.toHaveBeenCalled();
  });

  it('writes again over words written from other facts (an update)', async () => {
    const d = deps({ narratives: memoryNarratives({ factsDigest: 'e'.repeat(64), content: grounded(FACTS) }) });
    expect(await writeNarrative(d, ADA_ID, 'personality')).toMatchObject({ ok: true });
    expect(d.ai.narrative).toHaveBeenCalledTimes(1);
    expect((d.narratives as ReturnType<typeof memoryNarratives>).saved).toHaveLength(1);
  });

  it.each([
    ['rate_limited', 'ai_busy'],
    ['timeout', 'ai_busy'],
    ['budget_exhausted', 'ai_tomorrow'],
    ['unavailable', 'ai_unavailable'],
    ['invalid_output', 'ai_retry'],
    ['unsafe_output', 'ai_retry'],
  ])('keeps nothing when the AI fails with %s, and says %s', async (failure, problem) => {
    const d = deps({ ai: aiAnswering({ ok: false, failure }) });
    expect(await writeNarrative(d, ADA_ID, 'personality')).toMatchObject({ ok: false, problem });
    expect(d.narratives.saveNarrative).not.toHaveBeenCalled();
  });

  it('keeps nothing when the words fail the checks here, whatever the gateway said', async () => {
    const bad = { summary: [{ text: 'Most people are like you.', facts: ['f1'] }], sections: [] };
    const d = deps({ ai: aiAnswering({ ok: true, value: bad, model: 'm', promptVersion: 1 }) });
    const result = await writeNarrative(d, ADA_ID, 'personality');
    expect(result).toMatchObject({ ok: false, problem: 'ai_retry' });
    if (!result.ok) expect(result.detail).not.toContain('Most people');
    expect(d.narratives.saveNarrative).not.toHaveBeenCalled();
  });

  it('refuses a key that isn’t one of the five, and a person over their limit, before reading anything', async () => {
    const d = deps();
    expect(await writeNarrative(d, ADA_ID, '../tarot')).toEqual({ ok: false, problem: 'bad_input' });
    const limited = deps({ allow: () => ({ ok: false, retryAfterMs: 5_000 }) });
    expect(await writeNarrative(limited, ADA_ID, 'personality')).toEqual({
      ok: false,
      problem: 'rate_limited',
      retryAfterMs: 5_000,
    });
    expect(d.results.resultInput).not.toHaveBeenCalled();
    expect(limited.results.resultInput).not.toHaveBeenCalled();
  });

  it('is not found before a level is finished, and asks for the consent when it is gone', async () => {
    const none = deps({ results: fakeTestsV2Store({ resultInput: vi.fn(() => Promise.resolve(null)) }) });
    expect(await writeNarrative(none, ADA_ID, 'personality')).toMatchObject({ ok: false, problem: 'not_found' });
    const unagreed = deps({
      results: fakeTestsV2Store({
        profile: vi.fn(() => Promise.resolve({ ...PROFILE, consentAt: null, consentVersion: null })),
        resultInput: vi.fn(() => Promise.resolve(INPUT)),
      }),
    });
    expect(await writeNarrative(unagreed, ADA_ID, 'personality')).toEqual({ ok: false, problem: 'consent_required' });
    expect(none.ai.narrative).not.toHaveBeenCalled();
  });

  it('turns a store’s failure into its problem: signed out, else failed', async () => {
    const out = deps({
      results: fakeTestsV2Store({
        resultInput: vi.fn(() => Promise.reject(new TestsV2Error('signed_out', 'JWT'))),
      }),
    });
    expect(await writeNarrative(out, ADA_ID, 'personality')).toMatchObject({ ok: false, problem: 'signed_out' });
    const failing = deps({
      narratives: { narrative: () => Promise.resolve(null), saveNarrative: () => Promise.reject(new Error('down')) },
    });
    expect(await writeNarrative(failing, ADA_ID, 'personality')).toMatchObject({ ok: false, problem: 'failed' });
  });

  it('says busy to a second call while the first writes, and makes one call', async () => {
    let release: () => void = () => undefined;
    const slow: ReportAi = {
      narrative: vi.fn(
        () =>
          new Promise<AiOutcome<unknown>>((resolve) => {
            release = () => resolve({ ok: true, value: grounded(FACTS), model: 'm', promptVersion: 1 });
          }),
      ),
    };
    const d = deps({ ai: slow });
    const first = writeNarrative(d, ADA_ID, 'personality');
    await vi.waitFor(() => expect(slow.narrative).toHaveBeenCalled());
    expect(await writeNarrative(d, ADA_ID, 'personality')).toEqual({ ok: false, problem: 'busy' });
    release();
    expect(await first).toMatchObject({ ok: true });
    expect(slow.narrative).toHaveBeenCalledTimes(1);
  });
});
