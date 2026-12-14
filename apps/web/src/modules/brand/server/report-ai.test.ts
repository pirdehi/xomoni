// The reports' AI adapter (#636) on the gateway's own runner with the fake AI: the eval set of the sample's ten reports
// written and grounded through the gateway's real checks, what the model is sent, and each failure as its kind, set
// off by a marker in the person's own words as a browser test would.
import { describe, expect, it } from 'vitest';
import { FAKE_MARKERS, fakeRunner } from '@test/fakes/brand-ai';
import { scoreTestV2 } from '../application/score-v2';
import { type Level, TEST_KEYS, type TestKey } from '../domain/instrument-v2';
import { checkNarrative, narrativeInput, reportFacts } from '../domain/report-narrative-v2';
import { type ReportV2, buildReportV2 } from '../domain/report-v2';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { reportAiOn } from './report-ai';

/** The sample's report of `key` at `level`. */
function sample(key: TestKey, level: Level): ReportV2 {
  const input = sampleResultInputV2(key, level);
  return buildReportV2(input.instrument, scoreTestV2(input));
}

/** A report whose only facts are the person's `words`. */
const wordsReport = (words: string): ReportV2 => ({
  test: 'brand-perception',
  level: 'basic',
  title: 'Brand perception: your basic results',
  lead: 'Lead.',
  sections: [
    {
      key: 'words',
      title: 'In your words',
      blocks: [{ kind: 'words', items: [{ prompt: 'Who your audience is', text: words }] }],
    },
  ],
});

describe('the reports’ AI on the gateway (#636)', () => {
  const reports = TEST_KEYS.flatMap((key) => (['basic', 'advanced'] as const).map((level) => sample(key, level)));

  it.each(reports.map((r) => [`${r.test} ${r.level}`, r] as const))(
    'eval set, %s: written in one call and grounded on its facts',
    async (_, report) => {
      const { run, usage } = fakeRunner();
      const facts = reportFacts(report);
      const outcome = await reportAiOn(run).narrative(report.test, report.level, narrativeInput(facts));
      expect(outcome).toMatchObject({ ok: true, model: 'fake', promptVersion: 3 });
      if (outcome.ok) expect(checkNarrative(outcome.value, facts)).toMatchObject({ ok: true });
      expect(usage.rows.map((row) => row.purpose)).toEqual([`report.${report.level}`]);
    },
  );

  it('sends the report’s facts alone as the user message, never in the system message', async () => {
    const { run, model } = fakeRunner();
    const facts = reportFacts(sample('personality', 'basic'));
    await reportAiOn(run).narrative('personality', 'basic', narrativeInput(facts));
    const messages = model.requests[0]?.messages ?? [];
    const user = JSON.parse(messages.find((m) => m.role === 'user')?.content ?? '{}') as Record<string, unknown>;
    expect(Object.keys(user).sort()).toEqual(['knowledge', 'report']);
    expect(user.report).toEqual(JSON.parse(JSON.stringify(narrativeInput(facts))));
    expect(messages.find((m) => m.role === 'system')?.content).not.toContain(facts.sections[0]?.facts[0]?.says ?? '');
    expect(model.requests[0]?.purpose).toBe('report.basic');
  });

  it.each([
    [FAKE_MARKERS.upstream, 'upstream'],
    [FAKE_MARKERS.timeout, 'timeout'],
    [FAKE_MARKERS.rate_limited, 'rate_limited'],
    [FAKE_MARKERS.invalid_json, 'invalid_output'],
  ])('fails with the gateway’s kind for %s in the person’s words', async (marker, kind) => {
    const { run } = fakeRunner();
    const facts = reportFacts(wordsReport(`${marker} Founders of small teams.`));
    expect(await reportAiOn(run).narrative('brand-perception', 'basic', narrativeInput(facts))).toEqual({
      ok: false,
      failure: kind,
    });
  });

  it('refuses a clinical answer by the report’s own checks, after the one retry, and keeps nothing of it', async () => {
    const { run, usage } = fakeRunner();
    const facts = reportFacts(wordsReport(`${FAKE_MARKERS.clinical} Founders of small teams.`));
    expect(await reportAiOn(run).narrative('brand-perception', 'basic', narrativeInput(facts))).toEqual({
      ok: false,
      failure: 'invalid_output',
    });
    expect(usage.rows.map((row) => row.ok)).toEqual([false, false]);
  });

  it('gets a good answer on the one retry after an answer that isn’t JSON', async () => {
    const { run, usage } = fakeRunner();
    const facts = reportFacts(wordsReport(`${FAKE_MARKERS.invalid_json_once} Founders of small teams.`));
    expect(await reportAiOn(run).narrative('brand-perception', 'basic', narrativeInput(facts))).toMatchObject({
      ok: true,
    });
    expect(usage.rows.map((row) => row.ok)).toEqual([false, true]);
  });

  it('makes no call once today’s budget is spent', async () => {
    const { run, model } = fakeRunner({ dailyCalls: 0 });
    const facts = reportFacts(sample('values-why', 'basic'));
    expect(await reportAiOn(run).narrative('values-why', 'basic', narrativeInput(facts))).toEqual({
      ok: false,
      failure: 'budget_exhausted',
    });
    expect(model.requests).toHaveLength(0);
  });
});
