import 'server-only';
// My Cloud's sealed rows in Supabase (ADR-0069 §4), always with the person's own session: Row Level Security shows and
// changes only their own row of `my_cloud_sessions`, whose owner is the database's `auth.uid()` (a column default no
// grant lets a client set), so nothing here names a person. `my_cloud_take_unlock()` counts the caller's unlocks
// atomically. Every Supabase error is thrown, never read as "no row", so a failure can't look like a missing session.
import type { ServerSupabase } from '@/shared/supabase/server';
import type { SessionStore } from '../application/ports';

/** Why a call to Supabase failed: its code and message, never a sealed value. */
function failure(action: string, error: { code?: string; message: string }): Error {
  return new Error(`my-cloud: ${action} failed (${error.code ?? 'no code'}): ${error.message}`);
}

/** The session store over a Supabase client bound to the request's session (the person's own). */
export function supabaseSessionStore(supabase: Pick<ServerSupabase, 'from' | 'rpc'>): SessionStore {
  return {
    async get() {
      const { data, error } = await supabase.from('my_cloud_sessions').select('sealed, key_version').maybeSingle();
      if (error) throw failure('read', error);
      return data ? { sealed: data.sealed, keyVersion: data.key_version } : null;
    },
    async put(row) {
      const { error } = await supabase
        .from('my_cloud_sessions')
        .upsert({ sealed: row.sealed, key_version: row.keyVersion }, { onConflict: 'user_id' });
      if (error) throw failure('save', error);
    },
    async remove() {
      // Row Level Security keeps the delete to the caller's own row; the filter only satisfies PostgREST, which
      // refuses a delete with none.
      const { error } = await supabase.from('my_cloud_sessions').delete().not('user_id', 'is', null);
      if (error) throw failure('delete', error);
    },
    async takeUnlock() {
      const { data, error } = await supabase.rpc('my_cloud_take_unlock');
      if (error) throw failure('unlock', error);
      return data;
    },
  };
}
