import { describe, expect, it, vi } from 'vitest';
import { FAKE_MARKERS, fakeRunner } from '@test/fakes/brand-ai';
import type { PromptInput } from '../domain/ai-input';
import { ANALYSIS_KINDS, parseAnalysisContent } from '../domain/analyses';

const gateway = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('@/modules/brand-ai/server/gateway', () => ({ runBrandTask: gateway.run }));

const { brandAi, brandAiOn } = await import('./ai');

const INPUT: PromptInput = {
  profile: { goal: 'Be known for clear writing', role: 'Technical writer', career_stage: 'Mid-career' },
  scores: { archetypes: { sage: 81 } },
  answers: { professional: { role: 'Writer', skills: ['Docs'] } },
};

/** The input with a fake-AI marker in the goal, to play a failure. */
const marked = (marker: string): PromptInput => ({
  ...INPUT,
  profile: { ...INPUT.profile, goal: `${marker} Be known` },
});

describe('the brand AI as the brand book uses it (#542)', () => {
  it('asks the gateway for the interview and gives back its questions’ words, with the model and prompt version', async () => {
    const { run, model } = fakeRunner();
    const outcome = await brandAiOn(run).interview(INPUT);
    expect(outcome).toMatchObject({ ok: true, model: 'fake', promptVersion: 3 });
    if (!outcome.ok) throw new Error('answered');
    expect(outcome.value).toHaveLength(6);
    expect(outcome.value[0]).toBe('What do people come to you for first?');
    expect(model.requests[0]?.purpose).toBe('interview');
  });

  it('sends the prompt input as the user message’s data, as given', async () => {
    const { run, model } = fakeRunner();
    await brandAiOn(run).interview(INPUT);
    const user = model.requests[0]?.messages.find((message) => message.role === 'user');
    const sent = JSON.parse(user?.content ?? '{}') as Record<string, unknown>;
    expect(sent).toMatchObject({ profile: INPUT.profile, scores: INPUT.scores, answers: INPUT.answers });
    expect(user?.content).not.toMatch(/email|name/);
  });

  it.each(ANALYSIS_KINDS)('makes the %s analysis in the brand book’s blocks', async (kind) => {
    const { run, model } = fakeRunner();
    const outcome = await brandAiOn(run).analysis(kind, { ...INPUT, interview: [{ question: 'Q?', answer: 'A.' }] });
    expect(outcome).toMatchObject({ ok: true, model: 'fake', promptVersion: 3 });
    if (!outcome.ok) throw new Error('answered');
    expect(parseAnalysisContent(outcome.value, kind)).not.toBeNull();
    expect(model.requests[0]?.purpose).toBe(`analysis.${kind}`);
  });

  it.each([
    [FAKE_MARKERS.rate_limited, 'rate_limited'],
    [FAKE_MARKERS.timeout, 'timeout'],
    [FAKE_MARKERS.invalid_json, 'invalid_output'],
    [FAKE_MARKERS.quota, 'quota_exhausted'],
    [FAKE_MARKERS.upstream, 'upstream'],
    [FAKE_MARKERS.clinical, 'unsafe_output'],
  ])('gives back the gateway’s failure for %s as its kind only', async (marker, failure) => {
    const { run } = fakeRunner();
    expect(await brandAiOn(run).interview(marked(marker))).toEqual({ ok: false, failure });
    expect(await brandAiOn(run).analysis('archetype', marked(marker))).toEqual({ ok: false, failure });
  });

  it('gets past an answer that isn’t JSON once, with the gateway’s one retry', async () => {
    const { run, model } = fakeRunner();
    expect(await brandAiOn(run).analysis('personality', marked(FAKE_MARKERS.invalid_json_once))).toMatchObject({
      ok: true,
    });
    expect(model.requests).toHaveLength(2);
  });

  it('is refused once the day’s budget is spent, before any call', async () => {
    const { run, model } = fakeRunner({ dailyCalls: 0 });
    expect(await brandAiOn(run).interview(INPUT)).toEqual({ ok: false, failure: 'budget_exhausted' });
    expect(model.requests).toHaveLength(0);
  });

  it('runs on the gateway’s own function by default', async () => {
    gateway.run.mockResolvedValue({ ok: false, failure: { kind: 'unauthenticated' } });
    expect(await brandAi.interview(INPUT)).toEqual({ ok: false, failure: 'unauthenticated' });
    expect(gateway.run).toHaveBeenCalledWith({ kind: 'interview', data: INPUT });
  });
});
