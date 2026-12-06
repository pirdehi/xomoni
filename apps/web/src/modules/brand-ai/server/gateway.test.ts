import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const viewer = vi.hoisted(() => ({ current: null as { id: string } | null }));
type RpcResult = { data: unknown; error: { message: string; code?: string } | null };
const rpc = vi.hoisted(() => vi.fn<(fn: string, args?: Record<string, unknown>) => Promise<RpcResult>>());

vi.mock('@/modules/auth/server/session', () => ({ currentViewer: () => Promise.resolve(viewer.current) }));
vi.mock('@/shared/supabase/server', () => ({ createServerSupabase: () => Promise.resolve({ rpc }) }));

const { REQUEST_LIMITS, SAFE_FALLBACK, brandAiCallsLeft, callsNeeded, runBrandTask } = await import('./gateway');

const USER = '22222222-2222-4222-8222-222222222222';
const PROMPTS: Record<string, { key: string; version: number; body: string }> = {
  'book.voice': { key: 'book.voice', version: 2, body: 'Write the voice section.' },
  coach: { key: 'coach', version: 1, body: 'Coach.' },
  'guardrail.classify': { key: 'guardrail.classify', version: 1, body: 'Classify.' },
  'guardrail.refusal': { key: 'guardrail.refusal', version: 1, body: 'Only your brand, please.' },
};

beforeEach(() => {
  viewer.current = { id: USER };
  vi.stubEnv('BRAND_AI_FAKE', '1');
  vi.stubEnv('ZAI_API_KEY', '');
  rpc.mockReset();
  rpc.mockImplementation((fn, args) => {
    if (fn === 'brand_ai_calls_today') return Promise.resolve({ data: 0, error: null });
    if (fn === 'brand_prompt') return Promise.resolve({ data: PROMPTS[String(args?.key)] ?? null, error: null });
    if (fn === 'brand_kb_search') return Promise.resolve({ data: [], error: null });
    if (fn === 'brand_log_ai_usage') return Promise.resolve({ data: 1, error: null });
    return Promise.resolve({ data: null, error: { message: 'unknown', code: '42883' } });
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('runBrandTask on the server (#540)', () => {
  it('answers unauthenticated to nobody, touching neither the database nor the model', async () => {
    viewer.current = null;
    expect(await runBrandTask({ kind: 'interview', data: {} })).toEqual({
      ok: false,
      failure: { kind: 'unauthenticated' },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('is unavailable without a key, and when the fake is refused in production', async () => {
    vi.stubEnv('BRAND_AI_FAKE', '');
    expect(await runBrandTask({ kind: 'interview', data: {} })).toEqual({
      ok: false,
      failure: { kind: 'unavailable', reason: 'not_configured' },
    });
    vi.stubEnv('BRAND_AI_FAKE', '1');
    vi.stubEnv('NODE_ENV', 'production');
    expect(await runBrandTask({ kind: 'interview', data: {} })).toEqual({
      ok: false,
      failure: { kind: 'unavailable', reason: 'fake_refused' },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("writes a section with the person's session: budget, prompt, knowledge, then the usage row", async () => {
    const outcome = await runBrandTask({
      kind: 'section',
      section: 'voice',
      data: { profile: { goal: 'calm leadership' } },
    });
    expect(outcome).toMatchObject({ ok: true, value: { key: 'voice' }, meta: { model: 'fake', promptVersion: 2 } });
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual([
      'brand_ai_calls_today',
      'brand_prompt',
      'brand_kb_search',
      'brand_kb_search',
      'brand_kb_search',
      'brand_log_ai_usage',
    ]);
    expect(rpc).toHaveBeenCalledWith('brand_kb_search', {
      tags: ['section:voice'],
      query: 'write voice',
      max_entries: 1,
    });
    expect(rpc).toHaveBeenCalledWith('brand_kb_search', { tags: ['topic:ethics'], query: 'diagnosis', max_entries: 1 });
    const [, usage] = rpc.mock.calls.find(([fn]) => fn === 'brand_log_ai_usage') ?? [];
    expect(usage).toMatchObject({ purpose: 'book.voice', model: 'fake', ok: true });
    expect(JSON.stringify(usage)).not.toContain('calm leadership');
  });

  it('refuses a coach question out of the domain with the database’s copy', async () => {
    expect(await runBrandTask({ kind: 'coach', question: 'A recipe for soup?', data: {} })).toMatchObject({
      ok: true,
      value: { answer: 'Only your brand, please.', inDomain: false, guarded: 'refused' },
    });
  });

  it("calls nothing when the person's budget is spent", async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(fn === 'brand_ai_calls_today' ? { data: 60, error: null } : { data: null, error: null }),
    );
    expect(await runBrandTask({ kind: 'interview', data: {} })).toEqual({
      ok: false,
      failure: { kind: 'budget_exhausted', limit: 60 },
    });
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual(['brand_ai_calls_today']);
  });

  it("still answers when the usage row can't be written, logging only the error's code", async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    rpc.mockImplementation((fn, args) => {
      if (fn === 'brand_ai_calls_today') return Promise.resolve({ data: 0, error: null });
      if (fn === 'brand_prompt') return Promise.resolve({ data: PROMPTS[String(args?.key)] ?? null, error: null });
      if (fn === 'brand_kb_search') return Promise.resolve({ data: [], error: null });
      return Promise.resolve({ data: null, error: { message: 'secret', code: '23514' } });
    });
    expect(
      (await runBrandTask({ kind: 'section', section: 'voice', data: { profile: { goal: 'calm leadership' } } })).ok,
    ).toBe(true);
    expect(error).toHaveBeenCalledWith("brand-ai: a usage row couldn't be written (23514)");
    expect(JSON.stringify(error.mock.calls)).not.toContain('calm leadership');
    error.mockRestore();
  });
});

describe('brandAiCallsLeft (#546)', () => {
  it('is the daily budget less the calls the database counted today, with no call to the model', async () => {
    rpc.mockImplementation((fn) =>
      Promise.resolve(
        fn === 'brand_ai_calls_today' ? { data: 14, error: null } : { data: null, error: { message: 'x', code: '1' } },
      ),
    );
    expect(await brandAiCallsLeft()).toBe(46);
    vi.stubEnv('BRAND_AI_DAILY_CALLS', '10');
    expect(await brandAiCallsLeft()).toBe(0);
    expect(rpc.mock.calls.map(([fn]) => fn)).toEqual(['brand_ai_calls_today', 'brand_ai_calls_today']);
  });

  it('is null signed out, without the gateway, or when the count can’t be read', async () => {
    viewer.current = null;
    expect(await brandAiCallsLeft()).toBeNull();
    viewer.current = { id: USER };
    vi.stubEnv('BRAND_AI_FAKE', '');
    expect(await brandAiCallsLeft()).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    vi.stubEnv('BRAND_AI_FAKE', '1');
    rpc.mockResolvedValue({ data: null, error: { message: 'down', code: '08006' } });
    expect(await brandAiCallsLeft()).toBeNull();
  });

  it('shares the gateway’s own limits, the coach’s two calls and the safe fallback with the brand book', () => {
    expect(callsNeeded('coach')).toBe(2);
    expect(REQUEST_LIMITS.questionChars).toBe(2000);
    expect(SAFE_FALLBACK).toMatch(/never a diagnosis/);
  });
});
