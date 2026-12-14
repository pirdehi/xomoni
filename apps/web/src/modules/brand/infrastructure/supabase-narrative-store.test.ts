import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@xomoni/db';
import { describe, expect, it, vi } from 'vitest';
import { NarrativeStoreError, createSupabaseNarrativeStore, sha256Hex } from './supabase-narrative-store';

type Result = { data: unknown; error: { message: string; code?: string } | null };

const TAKE = '00000000-0000-4000-c000-000000000636';
const DIGEST = 'a'.repeat(64);
const NARRATIVE = { summary: [{ text: 'Fixture Sky leads.', facts: ['f1'] }], sections: [] };

/** A scripted client: the table's read answers `read`, the function answers `rpc`; every call is recorded. */
function fakeClient(read: Result, rpc: Result = { data: null, error: null }) {
  const calls: [string, unknown[]][] = [];
  const builder: Record<string, unknown> = { maybeSingle: () => Promise.resolve(read) };
  for (const method of ['select', 'eq'])
    builder[method] = (...args: unknown[]) => {
      calls.push([method, args]);
      return builder;
    };
  const from = vi.fn(() => builder);
  const rpcFn = vi.fn(() => Promise.resolve(rpc));
  return { client: { from, rpc: rpcFn } as unknown as SupabaseClient<Database>, from, rpc: rpcFn, calls };
}

describe('the narratives’ store on Supabase (#636)', () => {
  it('reads one take’s words at one level from the person’s own rows', async () => {
    const { client, from, calls } = fakeClient({ data: { facts_digest: DIGEST, content: NARRATIVE }, error: null });
    expect(await createSupabaseNarrativeStore(client).narrative(TAKE, 'basic')).toEqual({
      factsDigest: DIGEST,
      content: NARRATIVE,
    });
    expect(from).toHaveBeenCalledWith('brand_report_narratives');
    expect(calls).toEqual([
      ['select', ['facts_digest, content']],
      ['eq', ['session_id', TAKE]],
      ['eq', ['level', 'basic']],
    ]);
  });

  it('has none when no row is there, or its digest isn’t one', async () => {
    expect(
      await createSupabaseNarrativeStore(fakeClient({ data: null, error: null }).client).narrative(TAKE, 'basic'),
    ).toBeNull();
    const odd = fakeClient({ data: { facts_digest: 'nope', content: NARRATIVE }, error: null });
    expect(await createSupabaseNarrativeStore(odd.client).narrative(TAKE, 'advanced')).toBeNull();
  });

  it('throws a read’s failure by its code, never the database’s words', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'secret detail', code: '42501' } });
    const read = createSupabaseNarrativeStore(client).narrative(TAKE, 'basic');
    await expect(read).rejects.toBeInstanceOf(NarrativeStoreError);
    await expect(read).rejects.toThrow('brand_report_narratives failed (42501)');
    await expect(read).rejects.not.toThrow(/secret/);
  });

  it('keeps words through brand_save_report_narrative with the take, level, digest, model and version', async () => {
    const { client, rpc } = fakeClient({ data: null, error: null });
    await createSupabaseNarrativeStore(client).saveNarrative({
      sessionId: TAKE,
      level: 'advanced',
      factsDigest: DIGEST,
      content: NARRATIVE,
      model: 'glm-4.7-flash',
      promptVersion: 2,
    });
    expect(rpc).toHaveBeenCalledWith('brand_save_report_narrative', {
      session_id: TAKE,
      level: 'advanced',
      facts_digest: DIGEST,
      content: NARRATIVE,
      model: 'glm-4.7-flash',
      prompt_version: 2,
    });
  });

  it('throws a refused save by its code: another account’s take, or a level not finished', async () => {
    const { client } = fakeClient({ data: null, error: null }, { data: null, error: { message: 'x', code: 'P0002' } });
    await expect(
      createSupabaseNarrativeStore(client).saveNarrative({
        sessionId: TAKE,
        level: 'basic',
        factsDigest: DIGEST,
        content: NARRATIVE,
        model: 'm',
        promptVersion: 1,
      }),
    ).rejects.toThrow('brand_save_report_narrative failed (P0002)');
  });
});

describe('sha256Hex (#636)', () => {
  it('is SHA-256 in 64 lowercase hex digits, as the database checks it', async () => {
    expect(await sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(await sha256Hex('é')).toMatch(/^[0-9a-f]{64}$/);
  });
});
