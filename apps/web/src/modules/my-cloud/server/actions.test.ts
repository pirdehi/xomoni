// My Cloud's Server Actions as a page calls them (ADR-0069 §4, §5): wired to the brand module's switch and session
// check, the environment and the person's own Supabase session. The refusals in detail are in vault.test.ts.
import { NavigationThrow } from '@test/fakes/navigation';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PBKDF2_ITERATIONS, serializeEnvelope } from '../domain/envelope';

const active = vi.fn<() => Promise<boolean>>();
const currentViewer = vi.fn<() => Promise<{ id: string } | null>>();
vi.mock('@/modules/brand/server/access', () => ({
  brandDeps: { active: () => active(), currentViewer: () => currentViewer() },
}));

/** One row in a scripted Supabase client: what each table call and the unlock function answer. */
const table = {
  row: null as { sealed: string; key_version: number } | null,
  error: null as { message: string } | null,
};
const calls: string[] = [];
const query = {
  select: () => query,
  maybeSingle: async () => ({ data: table.row, error: table.error }),
  upsert: async (value: { sealed: string; key_version: number }) => {
    calls.push('upsert');
    if (!table.error) table.row = value;
    return { error: table.error };
  },
  delete: () => query,
  not: async () => {
    calls.push('delete');
    if (!table.error) table.row = null;
    return { error: table.error };
  },
};
vi.mock('@/shared/supabase/server', () => ({
  createServerSupabase: async () => ({
    from: () => query,
    rpc: async (name: string) => {
      calls.push(name);
      return { data: true, error: table.error };
    },
  }),
}));

const { forgetMyCloudSession, openMyCloudSession, saveMyCloudSession } = await import('./actions');

const ANA = '00000000-0000-4000-a000-0000000000a1';
const b64 = (bytes: number) => Buffer.alloc(bytes, 9).toString('base64');
const ENVELOPE = serializeEnvelope({ v: 1, iterations: PBKDF2_ITERATIONS, salt: b64(16), iv: b64(12), ct: b64(32) });

describe('My Cloud’s Server Actions (ADR-0069)', () => {
  beforeEach(() => {
    active.mockResolvedValue(true);
    currentViewer.mockResolvedValue({ id: ANA });
    table.row = null;
    table.error = null;
    calls.length = 0;
    vi.stubEnv('MY_CLOUD_TELEGRAM_API_ID', '');
    vi.stubEnv('MY_CLOUD_SEAL_KEY', '');
    vi.stubEnv('XOMONI_E2E_FAKE_TELEGRAM', '1');
    vi.stubEnv('VERCEL_ENV', '');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('save, open and forget a session end to end with the fake Telegram’s test key', async () => {
    await expect(saveMyCloudSession(ENVELOPE)).resolves.toEqual({ ok: true });
    expect(table.row?.key_version).toBe(1);
    expect(table.row?.sealed).not.toContain(b64(32));
    await expect(openMyCloudSession()).resolves.toEqual({ ok: true, envelope: ENVELOPE });
    expect(calls).toEqual(['upsert', 'my_cloud_take_unlock']);
    await expect(forgetMyCloudSession()).resolves.toEqual({ ok: true });
    expect(table.row).toBeNull();
    await expect(openMyCloudSession()).resolves.toEqual({ ok: false, error: 'none' });
  });

  it('refuses a malformed envelope', async () => {
    await expect(saveMyCloudSession('{"v":1}')).resolves.toEqual({ ok: false, error: 'invalid' });
    expect(calls).toEqual([]);
  });

  it('is unavailable without Telegram settings, on Vercel’s production even with the fake asked for', async () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    await expect(saveMyCloudSession(ENVELOPE)).resolves.toEqual({ ok: false, error: 'unavailable' });
    await expect(openMyCloudSession()).resolves.toEqual({ ok: false, error: 'unavailable' });
    // Forgetting still works.
    await expect(forgetMyCloudSession()).resolves.toEqual({ ok: true });
  });

  it('answers the site’s 404 while the brand book is off, except to forget', async () => {
    active.mockResolvedValue(false);
    await expect(saveMyCloudSession(ENVELOPE)).rejects.toBeInstanceOf(NavigationThrow);
    await expect(openMyCloudSession()).rejects.toBeInstanceOf(NavigationThrow);
    await expect(forgetMyCloudSession()).resolves.toEqual({ ok: true });
  });

  it('refuses a signed-out visitor', async () => {
    currentViewer.mockResolvedValue(null);
    await expect(saveMyCloudSession(ENVELOPE)).resolves.toEqual({ ok: false, error: 'unauthenticated' });
    await expect(openMyCloudSession()).resolves.toEqual({ ok: false, error: 'unauthenticated' });
    await expect(forgetMyCloudSession()).resolves.toEqual({ ok: false, error: 'unauthenticated' });
    expect(calls).toEqual([]);
  });

  it('answers failed when Supabase fails, logging no envelope', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    table.error = { message: 'boom' };
    await expect(saveMyCloudSession(ENVELOPE)).resolves.toEqual({ ok: false, error: 'failed' });
    await expect(forgetMyCloudSession()).resolves.toEqual({ ok: false, error: 'failed' });
    expect(log).toHaveBeenCalledWith('my-cloud: save failed', expect.stringContaining('boom'));
    expect(JSON.stringify(log.mock.calls)).not.toContain(b64(32));
    log.mockRestore();
  });
});
