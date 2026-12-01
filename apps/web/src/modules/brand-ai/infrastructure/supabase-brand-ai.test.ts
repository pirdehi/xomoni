import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import {
  BrandAiStoreError,
  readNotes,
  readPrompt,
  supabaseBudget,
  supabaseKnowledge,
  supabasePromptSource,
  supabaseUsageLog,
} from './supabase-brand-ai';

type Result = { data: unknown; error: { message: string; code?: string } | null };

/** A scripted client: `rpc` answers from `rpcs` by function name, and keeps each call. */
function fakeClient(rpcs: Record<string, Result> = {}) {
  const rpc = vi.fn((fn: string, _args?: unknown) => Promise.resolve(rpcs[fn] ?? { data: null, error: null }));
  return { client: { rpc } as unknown as SupabaseClient<Database>, rpc };
}

const ok = (data: unknown): Result => ({ data, error: null });
const refused: Result = { data: null, error: { message: 'Sign in first. secret detail', code: '42501' } };

describe('supabasePromptSource (#540)', () => {
  it('reads the active prompt through brand_prompt(key)', async () => {
    const { client, rpc } = fakeClient({ brand_prompt: ok({ key: 'coach', version: 3, body: 'Coach.' }) });
    expect(await supabasePromptSource(client).get('coach')).toEqual({ key: 'coach', version: 3, body: 'Coach.' });
    expect(rpc).toHaveBeenCalledWith('brand_prompt', { key: 'coach' });
  });

  it('answers null for no prompt, and throws a refusal by its code, never its message', async () => {
    expect(await supabasePromptSource(fakeClient({ brand_prompt: ok(null) }).client).get('coach')).toBeNull();
    const failing = supabasePromptSource(fakeClient({ brand_prompt: refused }).client).get('coach');
    await expect(failing).rejects.toThrow(new BrandAiStoreError('brand_prompt', '42501'));
    await expect(failing).rejects.not.toThrow(/secret detail/);
  });
});

describe('supabaseKnowledge (#540)', () => {
  const notes = [
    { slug: 'nng-tone', version: 2, title: 'Tone', body: 'Four dimensions.', tags: ['section:voice'], sources: [] },
  ];

  it('finds notes through brand_kb_search with the tags, the query and the limit, within its bounds', async () => {
    const { client, rpc } = fakeClient({ brand_kb_search: ok(notes) });
    expect(await supabaseKnowledge(client).find({ tags: ['section:voice'], query: 'write voice', limit: 1 })).toEqual([
      { slug: 'nng-tone', title: 'Tone', body: 'Four dimensions.' },
    ]);
    expect(rpc).toHaveBeenCalledWith('brand_kb_search', {
      tags: ['section:voice'],
      query: 'write voice',
      max_entries: 1,
    });
    await supabaseKnowledge(client).find({
      tags: Array.from({ length: 12 }, (_, i) => `t${i}`),
      query: null,
      limit: 50,
    });
    expect(rpc).toHaveBeenLastCalledWith('brand_kb_search', {
      tags: Array.from({ length: 10 }, (_, i) => `t${i}`),
      max_entries: 20,
    });
    await supabaseKnowledge(client).find({ tags: [], query: 'x'.repeat(600), limit: 0 });
    expect(rpc).toHaveBeenLastCalledWith('brand_kb_search', { query: 'x'.repeat(500), max_entries: 1 });
  });

  it('throws when the database refuses', async () => {
    const knowledge = supabaseKnowledge(fakeClient({ brand_kb_search: refused }).client);
    await expect(knowledge.find({ tags: ['a'], query: null, limit: 1 })).rejects.toBeInstanceOf(BrandAiStoreError);
  });
});

describe('supabaseUsageLog (#540)', () => {
  it('writes one row through brand_log_ai_usage, with no text and within the table’s bounds', async () => {
    const { client, rpc } = fakeClient({ brand_log_ai_usage: ok(4) });
    await supabaseUsageLog(client).record({
      userId: 'u',
      purpose: 'book.voice',
      model: 'glm-4.7-flash',
      tokensIn: 812.6,
      tokensOut: 90,
      ms: 12_345.4,
      ok: true,
    });
    expect(rpc).toHaveBeenCalledWith('brand_log_ai_usage', {
      purpose: 'book.voice',
      model: 'glm-4.7-flash',
      tokens_in: 813,
      tokens_out: 90,
      ms: 12_345,
      ok: true,
    });
    await supabaseUsageLog(client).record({
      userId: 'u',
      purpose: 'coach',
      model: '',
      tokensIn: -1,
      tokensOut: 0,
      ms: 9e9,
      ok: false,
    });
    expect(rpc).toHaveBeenLastCalledWith('brand_log_ai_usage', {
      purpose: 'coach',
      model: 'unknown',
      tokens_in: 0,
      tokens_out: 0,
      ms: 3_600_000,
      ok: false,
    });
  });

  it('throws when the row is refused', async () => {
    await expect(
      supabaseUsageLog(fakeClient({ brand_log_ai_usage: refused }).client).record({
        userId: 'u',
        purpose: 'coach',
        model: 'm',
        tokensIn: 0,
        tokensOut: 0,
        ms: 0,
        ok: true,
      }),
    ).rejects.toBeInstanceOf(BrandAiStoreError);
  });
});

describe('supabaseBudget (#540)', () => {
  it("is the daily calls less the person's calls today", async () => {
    const { client, rpc } = fakeClient({ brand_ai_calls_today: ok(12) });
    expect(await supabaseBudget(client, 60).callsLeftToday('u')).toBe(48);
    expect(rpc).toHaveBeenCalledWith('brand_ai_calls_today');
    expect(await supabaseBudget(fakeClient({ brand_ai_calls_today: ok(75) }).client, 60).callsLeftToday('u')).toBe(0);
  });

  it("throws when the count can't be had", async () => {
    await expect(
      supabaseBudget(fakeClient({ brand_ai_calls_today: refused }).client, 60).callsLeftToday('u'),
    ).rejects.toBeInstanceOf(BrandAiStoreError);
    await expect(
      supabaseBudget(fakeClient({ brand_ai_calls_today: ok(null) }).client, 60).callsLeftToday('u'),
    ).rejects.toBeInstanceOf(BrandAiStoreError);
  });
});

describe('the readers (#540)', () => {
  it('read a prompt strictly', () => {
    expect(readPrompt({ key: 'k', version: 0, body: 'B' })).toEqual({ key: 'k', version: 0, body: 'B' });
    for (const value of [
      null,
      [],
      'x',
      { key: 'k', version: 1.5, body: 'B' },
      { key: 'k', version: 1, body: ' ' },
      { version: 1, body: 'B' },
    ])
      expect(readPrompt(value), JSON.stringify(value)).toBeNull();
  });

  it('read notes, leaving out entries of another shape', () => {
    expect(readNotes([{ slug: 's', title: 't', body: 'b' }, { slug: 's2' }, null, 'x'])).toEqual([
      { slug: 's', title: 't', body: 'b' },
    ]);
    expect(readNotes(null)).toEqual([]);
  });
});
