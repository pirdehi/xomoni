// The sealed rows in Supabase (ADR-0069 §4), over a scripted client: what each method asks for, what it maps back,
// and that every Supabase error is thrown rather than read as "no row".
import { describe, expect, it, vi } from 'vitest';
import { supabaseSessionStore } from './supabase-sessions';

type Answer = { data: unknown; error: { code?: string; message: string } | null };
const OK: Answer = { data: null, error: null };
const DENIED: Answer = { data: null, error: { code: '42501', message: 'permission denied' } };

/** A scripted client: the table's every call answers `table`, and the unlock function answers `unlock`. */
function scripted(table: Answer = OK, unlock: Answer = { data: true, error: null }) {
  const query = {
    select: vi.fn(() => query),
    maybeSingle: vi.fn(async () => table),
    upsert: vi.fn(async () => table),
    delete: vi.fn(() => query),
    not: vi.fn(async () => table),
  };
  const client = { from: vi.fn(() => query), rpc: vi.fn(async () => unlock) };
  return { client, query, store: supabaseSessionStore(client as never) };
}

describe('supabaseSessionStore (ADR-0069 §4)', () => {
  it('reads the caller’s own row, naming nobody: Row Level Security picks it', async () => {
    const { client, query, store } = scripted({ data: { sealed: 'S', key_version: 3 }, error: null });
    await expect(store.get()).resolves.toEqual({ sealed: 'S', keyVersion: 3 });
    expect(client.from).toHaveBeenCalledWith('my_cloud_sessions');
    expect(query.select).toHaveBeenCalledWith('sealed, key_version');
  });

  it('has no row when the caller has none', async () => {
    await expect(scripted({ data: null, error: null }).store.get()).resolves.toBeNull();
  });

  it('saves or replaces the row with only the sealed value and its key version: the owner is the database’s', async () => {
    const { query, store } = scripted();
    await store.put({ sealed: 'S', keyVersion: 2 });
    expect(query.upsert).toHaveBeenCalledWith({ sealed: 'S', key_version: 2 }, { onConflict: 'user_id' });
  });

  it('deletes the caller’s row', async () => {
    const { client, query, store } = scripted();
    await store.remove();
    expect(client.from).toHaveBeenCalledWith('my_cloud_sessions');
    expect(query.delete).toHaveBeenCalledOnce();
  });

  it('counts an unlock with my_cloud_take_unlock(), which takes no id, and passes on its answer', async () => {
    const allowed = scripted(OK, { data: true, error: null });
    await expect(allowed.store.takeUnlock()).resolves.toBe(true);
    expect(allowed.client.rpc).toHaveBeenCalledWith('my_cloud_take_unlock');
    await expect(scripted(OK, { data: false, error: null }).store.takeUnlock()).resolves.toBe(false);
  });

  it('throws on every Supabase error, with its code and never a sealed value', async () => {
    const { store } = scripted(DENIED, DENIED);
    await expect(store.get()).rejects.toThrow('my-cloud: read failed (42501): permission denied');
    await expect(store.put({ sealed: 'SECRET', keyVersion: 1 })).rejects.toThrow(/save failed/);
    await expect(store.put({ sealed: 'SECRET', keyVersion: 1 })).rejects.not.toThrow(/SECRET/);
    await expect(store.remove()).rejects.toThrow(/delete failed/);
    await expect(store.takeUnlock()).rejects.toThrow(/unlock failed/);
    await expect(scripted(OK, { data: null, error: { message: 'down' } }).store.takeUnlock()).rejects.toThrow(
      'my-cloud: unlock failed (no code): down',
    );
  });
});
