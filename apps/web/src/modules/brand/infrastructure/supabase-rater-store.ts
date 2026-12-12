import 'server-only';
// Other people's view in Supabase (#619, ADR-0061). The person's links through `brand_rater_overview`,
// `brand_rater_invite`, `brand_rater_revoke` and `brand_rater_close_round` (#637), and their round as the perception
// report reads it through `brand_rater_results`, with their own session: the functions work on the caller alone and
// check the consent and the two-step rule themselves. A rater's link through `brand_rater_open`, `brand_rater_submit`
// and `brand_rater_withdraw`, which anyone holding the token may call, signed in or not: the token is what allows it,
// and nothing of the caller is recorded. No table is read directly: none is granted to anyone but these functions.
import type { ServerSupabase } from '@/shared/supabase/server';
import type { RaterLinkStore, RaterStore } from '../application/raters';
import type { RaterRoundPort } from '../application/results-v2';
import { parseRaterResults } from '../domain/raters-release';
import {
  RaterError,
  type RaterDbError,
  parseClosedRound,
  parseMadeLinks,
  parseRaterLink,
  parseRaterOverview,
  raterProblemOf,
} from '../domain/raters';

type Client = Pick<ServerSupabase, 'rpc'>;

function fail(what: string, error: RaterDbError, problem = raterProblemOf(error)): never {
  throw new RaterError(problem, `${what}: ${error.message ?? 'failed'}`);
}

/** The person's links, on a client bound to their session. */
export function supabaseRaterStore(supabase: Client): RaterStore {
  return {
    async overview() {
      const { data, error } = await supabase.rpc('brand_rater_overview');
      if (error) fail('brand_rater_overview', error);
      const overview = parseRaterOverview(data);
      if (!overview) throw new RaterError('failed', 'brand_rater_overview: not an overview');
      return overview;
    },
    async invite(count, shownName, labels) {
      const { data, error } = await supabase.rpc('brand_rater_invite', {
        how_many: count,
        shown_name: shownName,
        // A Postgres text[] takes nulls; the generated types say string[].
        labels: labels as string[],
      });
      if (error) fail('brand_rater_invite', error);
      const made = parseMadeLinks(data);
      if (!made) throw new RaterError('failed', 'brand_rater_invite: not a list of links');
      return made;
    },
    async revoke(linkId) {
      const { error } = await supabase.rpc('brand_rater_revoke', { invite_id: linkId });
      if (error) fail('brand_rater_revoke', error);
    },
    async closeRound() {
      const { data, error } = await supabase.rpc('brand_rater_close_round');
      if (error) fail('brand_rater_close_round', error);
      const closed = parseClosedRound(data);
      if (!closed) throw new RaterError('failed', 'brand_rater_close_round: not a closed round');
      return closed;
    },
  };
}

/**
 * The person's raters' round for their perception report (#637), on a client bound to their session: the database
 * answers for the caller, so the ids the port is given only say whose report asks. Its state and count, and for a
 * closed round with three answers or more its pooled view; a failure throws, and the report's page shows it.
 */
export function supabaseRaterRound(supabase: Client): RaterRoundPort {
  return {
    async round() {
      const { data, error } = await supabase.rpc('brand_rater_results');
      if (error) fail('brand_rater_results', error);
      const round = parseRaterResults(data);
      if (!round) throw new RaterError('failed', 'brand_rater_results: not a round');
      return round;
    },
  };
}

/** A rater's link, on a client with or without a session: only the token counts. */
export function supabaseRaterLinkStore(supabase: Client): RaterLinkStore {
  return {
    async open(token) {
      const { data, error } = await supabase.rpc('brand_rater_open', { token });
      if (error) fail('brand_rater_open', error, raterProblemOf(error, 'no_link'));
      if (data === null) return null;
      const view = parseRaterLink(data);
      if (!view) throw new RaterError('failed', 'brand_rater_open: not a link');
      return view;
    },
    async submit(token, answers, adult) {
      const { error } = await supabase.rpc('brand_rater_submit', { token, answers: answers as never, adult });
      if (error) {
        const problem = raterProblemOf(error, 'no_link');
        // For a rater, an answered link is one answered already, not the person's refusal to revoke it.
        fail('brand_rater_submit', error, problem === 'answered' ? 'already_answered' : problem);
      }
    },
    async withdraw(token) {
      const { data, error } = await supabase.rpc('brand_rater_withdraw', { token });
      if (error) fail('brand_rater_withdraw', error, raterProblemOf(error, 'no_link'));
      return data;
    },
  };
}
