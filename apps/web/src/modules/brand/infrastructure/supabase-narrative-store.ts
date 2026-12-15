// The five tests' reports' words on Supabase (#636, ADR-0071), as the signed-in person: the words kept for one of
// their takes at one level, read from `brand_report_narratives` (Row Level Security keeps every row to its owner), and
// kept through `brand_save_report_narrative`, which takes only the caller's own take at the level it reports and
// replaces what was kept before. The facts' digest is SHA-256 by the platform's WebCrypto.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@xomoni/db';
import type { NarrativeStore } from '../application/report-narrative-v2';
import { DIGEST_PATTERN } from '../domain/report-narrative-v2';

type Client = SupabaseClient<Database>;

/** A failure of the narratives' store: the database's function or table, and its code, never its words or data. */
export class NarrativeStoreError extends Error {
  constructor(what: string, code: string | undefined) {
    super(`${what} failed (${code ?? 'unknown'})`);
    this.name = 'NarrativeStoreError';
  }
}

/** The narratives' store on `supabase`, as the person whose session it carries. */
export function createSupabaseNarrativeStore(supabase: Pick<Client, 'from' | 'rpc'>): NarrativeStore {
  return {
    async narrative(sessionId, level) {
      const { data, error } = await supabase
        .from('brand_report_narratives')
        .select('facts_digest, content')
        .eq('session_id', sessionId)
        .eq('level', level)
        .maybeSingle();
      if (error) throw new NarrativeStoreError('brand_report_narratives', error.code);
      if (!data || !DIGEST_PATTERN.test(data.facts_digest)) return null;
      return { factsDigest: data.facts_digest, content: data.content };
    },
    async saveNarrative(narrative) {
      const { error } = await supabase.rpc('brand_save_report_narrative', {
        session_id: narrative.sessionId,
        level: narrative.level,
        facts_digest: narrative.factsDigest,
        content: narrative.content as unknown as Json,
        model: narrative.model,
        prompt_version: narrative.promptVersion,
      });
      if (error) throw new NarrativeStoreError('brand_save_report_narrative', error.code);
    },
  };
}

/** The SHA-256 of `text` (UTF-8) in 64 lowercase hex digits, as `brand_report_narratives.facts_digest` keeps it. */
export async function sha256Hex(text: string): Promise<string> {
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
