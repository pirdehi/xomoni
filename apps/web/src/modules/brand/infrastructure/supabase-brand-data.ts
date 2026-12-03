import 'server-only';
// The person's brand data in Supabase (#547, ADR-0050), always with their own session: Row Level Security shows them
// only their own profile, and `brand_export_my_data()` and `brand_delete_my_data()` work on the caller alone
// (`auth.uid()`), checking the two-step rule themselves (ADR-0036). No id is passed to either function, so no request
// can point them at anyone else.
import type { ServerSupabase } from '@/shared/supabase/server';
import type { BrandDataStore } from '../application/my-data';

/** The brand data store over a Supabase client bound to the request's session. */
export function supabaseBrandDataStore(supabase: Pick<ServerSupabase, 'from' | 'rpc'>): BrandDataStore {
  return {
    async hasBrandData(userId) {
      const { data, error } = await supabase
        .from('brand_profiles')
        .select('user_id')
        .eq('user_id', userId)
        .maybeSingle();
      if (error) return null;
      return data !== null;
    },
    async exportMyData() {
      const { data, error } = await supabase.rpc('brand_export_my_data');
      return error ? null : data;
    },
    async deleteMyData() {
      const { error } = await supabase.rpc('brand_delete_my_data');
      return !error;
    },
  };
}
