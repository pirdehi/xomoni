import { NavigationThrow } from '@test/fakes/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeTestsV2Deps, fakeTestsV2Store } from '@test/fakes/brand-v2';
import { scoreTestV2 } from '../application/score-v2';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { type ReportNarrative, factsDigestText, reportFacts } from '../domain/report-narrative-v2';
import { buildReportV2 } from '../domain/report-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { sha256Hex } from '../infrastructure/supabase-narrative-store';
import { createServerSupabase } from '@/shared/supabase/server';
import { reportAi } from './report-ai';
import { resultsNarrative, writeReportNarrativeWork } from './report-narrative';

vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: vi.fn() }));
vi.mock('@/modules/auth/server/session', () => ({ requireViewer: vi.fn(), currentViewer: vi.fn() }));
vi.mock('./report-ai', () => ({ reportAi: { narrative: vi.fn() } }));

const INPUT = sampleResultInputV2('personality', 'basic');
const RESULT = scoreTestV2(INPUT);
const REPORT = buildReportV2(INPUT.instrument, RESULT);
const FACTS = reportFacts(REPORT);
const first = FACTS.sections[0]?.facts[0];
const WORDS: ReportNarrative = {
  summary: [{ text: `${first?.names[0] ?? ''} stands out.`, facts: [first?.id ?? ''] }],
  sections: [],
};

/** The request's Supabase client: the narratives' table answers `kept`; the save function is watched. */
function supabase(kept: { facts_digest: string; content: unknown } | null) {
  const builder: Record<string, unknown> = { maybeSingle: () => Promise.resolve({ data: kept, error: null }) };
  builder.select = () => builder;
  builder.eq = () => builder;
  const rpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
  vi.mocked(createServerSupabase).mockResolvedValue({ from: () => builder, rpc } as never);
  return { rpc };
}

const page = (over: Partial<Parameters<typeof resultsNarrative>[0]> = {}) => ({
  profile: null,
  key: 'personality' as const,
  title: 'Sample',
  result: RESULT,
  report: REPORT,
  sources: { references: [] },
  norms: null,
  ...over,
});

const personality = () => fakeTestsV2Deps(fakeTestsV2Store({ resultInput: vi.fn(() => Promise.resolve(INPUT)) }));

describe('resultsNarrative (#636)', () => {
  it('shows kept words that still fit the report compared with everyone', async () => {
    supabase({ facts_digest: await sha256Hex(factsDigestText(FACTS)), content: WORDS });
    expect(await resultsNarrative(page(), null)).toEqual({ narrative: WORDS, write: false });
  });

  it('asks for words when none fit', async () => {
    supabase(null);
    expect(await resultsNarrative(page(), null)).toEqual({ narrative: null, write: true });
  });

  it('shows none and asks for none with a comparison group, or before a level is finished', async () => {
    supabase({ facts_digest: await sha256Hex(factsDigestText(FACTS)), content: WORDS });
    expect(await resultsNarrative(page(), 'women-25-34')).toEqual({ narrative: null, write: false });
    expect(await resultsNarrative(page({ result: null, report: null }), null)).toEqual({
      narrative: null,
      write: false,
    });
  });
});

describe('writeReportNarrativeWork (#636)', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  beforeEach(() => vi.mocked(reportAi.narrative).mockReset());
  afterEach(() => error.mockClear());

  it('writes the words from the report’s facts and keeps them with their SHA-256 digest', async () => {
    const { rpc } = supabase(null);
    vi.mocked(reportAi.narrative).mockResolvedValue({ ok: true, value: WORDS, model: 'fake', promptVersion: 4 });
    expect(await writeReportNarrativeWork('personality', personality())).toEqual({ narrative: WORDS });
    expect(rpc).toHaveBeenCalledWith('brand_save_report_narrative', {
      session_id: INPUT.sessionId,
      level: 'basic',
      facts_digest: await sha256Hex(factsDigestText(FACTS)),
      content: WORDS,
      model: 'fake',
      prompt_version: 4,
    });
  });

  it('says why the words weren’t written, logging the AI’s problem but no words', async () => {
    const { rpc } = supabase(null);
    vi.mocked(reportAi.narrative).mockResolvedValue({ ok: false, failure: 'timeout' });
    expect(await writeReportNarrativeWork('personality', personality())).toEqual({
      error: BRAND_PROBLEM_MESSAGES.ai_busy,
      problem: 'ai_busy',
    });
    expect(rpc).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('brand: write report narrative failed', 'ai_busy', expect.any(String));
  });

  it('refuses a key that isn’t one of the five without asking the AI', async () => {
    supabase(null);
    expect(await writeReportNarrativeWork('../tarot', personality())).toEqual({
      error: BRAND_PROBLEM_MESSAGES.bad_input,
      problem: 'bad_input',
    });
    expect(reportAi.narrative).not.toHaveBeenCalled();
  });

  it('answers the site’s 404 while the five tests are off, and sends a visitor to sign in', async () => {
    const off = fakeTestsV2Deps(fakeTestsV2Store(), { on: () => false });
    await expect(writeReportNarrativeWork('personality', off)).rejects.toBeInstanceOf(NavigationThrow);
    const visitor = fakeTestsV2Deps(fakeTestsV2Store(), {
      requireViewer: (to) => Promise.reject(new NavigationThrow(`/sign-in?next=${to}`)),
    });
    await expect(writeReportNarrativeWork('personality', visitor)).rejects.toThrow(NavigationThrow);
    expect(reportAi.narrative).not.toHaveBeenCalled();
  });
});
