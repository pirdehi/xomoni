import { describe, expect, it, vi } from 'vitest';
import { supabaseBrandDataStore } from './supabase-brand-data';

const SECOND_FACTOR = { message: 'Enter a code from your authenticator app first.', hint: 'second_factor_required' };

/** A scripted client: `brand_profiles` answers `profile`, and each function answers from `rpcs`. */
function scripted(
  profile: { data: unknown; error: unknown } = { data: null, error: null },
  rpcs: Record<string, { data: unknown; error: unknown }> = {},
) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => profile),
  };
  const client = {
    from: vi.fn(() => query),
    rpc: vi.fn(async (name: string) => rpcs[name] ?? { data: null, error: { message: 'no such function' } }),
  };
  return { client, query, store: supabaseBrandDataStore(client as never) };
}

describe('supabaseBrandDataStore (#547)', () => {
  it('finds the person’s own brand profile, filtered to their id on top of Row Level Security', async () => {
    const { client, query, store } = scripted({ data: { user_id: 'u1' }, error: null });
    await expect(store.hasBrandData('u1')).resolves.toBe(true);
    expect(client.from).toHaveBeenCalledWith('brand_profiles');
    expect(query.select).toHaveBeenCalledWith('user_id');
    expect(query.eq).toHaveBeenCalledWith('user_id', 'u1');
  });

  it('has no brand data without a profile, and doesn’t know when the read failed', async () => {
    await expect(scripted({ data: null, error: null }).store.hasBrandData('u1')).resolves.toBe(false);
    await expect(scripted({ data: null, error: SECOND_FACTOR }).store.hasBrandData('u1')).resolves.toBeNull();
  });

  it('exports with brand_export_my_data(), which takes no id: only the caller’s', async () => {
    const body = { format: 'xomoni-brand-export', version: 1 };
    const { client, store } = scripted(undefined, { brand_export_my_data: { data: body, error: null } });
    await expect(store.exportMyData()).resolves.toEqual(body);
    expect(client.rpc).toHaveBeenCalledWith('brand_export_my_data');
  });

  it('gives no export when the function refused or failed', async () => {
    const refused = scripted(undefined, { brand_export_my_data: { data: null, error: SECOND_FACTOR } });
    await expect(refused.store.exportMyData()).resolves.toBeNull();
  });

  it('deletes with brand_delete_my_data(), which takes no id, and says whether it worked', async () => {
    const { client, store } = scripted(undefined, { brand_delete_my_data: { data: null, error: null } });
    await expect(store.deleteMyData()).resolves.toBe(true);
    expect(client.rpc).toHaveBeenCalledWith('brand_delete_my_data');
    const refused = scripted(undefined, { brand_delete_my_data: { data: null, error: { message: 'Sign in first.' } } });
    await expect(refused.store.deleteMyData()).resolves.toBe(false);
  });
});
