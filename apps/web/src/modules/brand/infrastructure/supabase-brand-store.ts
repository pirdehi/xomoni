import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '@xomoni/db';
import type { BrandStore } from '../application/ports';
import {
  type AnalysisKind,
  type AnalysisRecord,
  type AnalysisSummary,
  isAnalysisKind,
  readBasis,
  titleOf,
} from '../domain/analyses';
import type { CoachMessage } from '../domain/coach';
import type { CoachChat } from '../domain/coach-chats';
import type { TestRecord } from '../domain/history';
import type { FinishedInterview, InterviewTurn } from '../domain/interview';
import { BrandError, type BrandProblem, isAnswerProblem } from '../domain/problems';
import { progress } from '../domain/scoring';
import { type TestSession, parseActiveInstruments, parseScores, parseTestSession } from '../domain/session';

type Client = SupabaseClient<Database>;

/** What a Supabase call fails with: Postgres's code, message and hint (the database's own reason code). */
interface DbError {
  readonly message: string;
  readonly code?: string;
  readonly hint?: string | null;
}

/** The most sessions the overview reads: four tests with many retakes each. */
const MAX_SESSIONS = 200;

/** The most interview turns read: about sixty interviews of eight questions and answers. */
const MAX_TURNS = 1000;

/** The most analyses the page lists: three kinds with many updates each. */
const MAX_ANALYSES = 200;

/** A row of `brand_interview_turns`. */
interface TurnRow {
  readonly id: string;
  readonly role: string;
  readonly content: string;
  readonly created_at: string;
}

/** A turn from its row; a role the table doesn't allow is read as the person's. */
const turnOf = (row: TurnRow): InterviewTurn => ({
  id: row.id,
  role: row.role === 'assistant' ? 'assistant' : 'user',
  content: row.content,
  createdAt: row.created_at,
});

/** A row of `brand_coach_messages`. */
interface CoachRow {
  readonly id: string;
  readonly role: string;
  readonly content: string;
  readonly in_domain: boolean | null;
  readonly created_at: string;
}

/** A coach message from its row; a role the table doesn't allow is read as the person's. */
const coachMessageOf = (row: CoachRow): CoachMessage => ({
  id: row.id,
  role: row.role === 'assistant' ? 'assistant' : 'user',
  content: row.content,
  inDomain: row.in_domain,
  createdAt: row.created_at,
});

/** A row of `brand_coach_conversations` (#748). */
interface ChatRow {
  readonly id: string;
  readonly title: string;
  readonly updated_at: string;
}

/** A chat from its row. */
const chatOf = (row: ChatRow): CoachChat => ({ id: row.id, title: row.title, updatedAt: row.updated_at });

/** A row of `brand_analyses`, with its content's title only, or whole. */
interface AnalysisRow {
  readonly id: string;
  readonly kind: string;
  readonly inputs: unknown;
  readonly created_at: string;
}

/** An analysis's summary from its row and its content's title, or null for a kind this version doesn't know. */
function summaryOf(row: AnalysisRow, title: unknown): AnalysisSummary | null {
  if (!isAnalysisKind(row.kind)) return null;
  const kind: AnalysisKind = row.kind;
  return { id: row.id, kind, title: titleOf(kind, title), createdAt: row.created_at, basis: readBasis(row.inputs) };
}

/** The title an analysis's stored content gives, if it has one. */
const contentTitle = (content: unknown): unknown =>
  typeof content === 'object' && content !== null && !Array.isArray(content)
    ? (content as Record<string, unknown>).title
    : undefined;

/**
 * The problem behind a database error from the brand functions and tables (#541):
 * - the hints the functions give: `consent_required` (no consent yet), `incomplete` (not every question answered), and
 *   answers.ts's codes from the answers' trigger (`22023`), an answer that doesn't fit its question;
 * - `42501` (insufficient privilege): signed out, or a session owing a code from an authenticator app;
 * - `P0002` (no data found): no such test, or no such session in progress of the caller's;
 * - `22P02` (invalid text): an id that can't be one.
 * Anything else failed.
 */
export function problemOfDbError(error: DbError): BrandProblem {
  if (error.hint === 'consent_required') return 'consent_required';
  if (error.hint === 'incomplete') return 'incomplete';
  if (error.code === '22023' && isAnswerProblem(error.hint)) return 'invalid_answer';
  if (error.code === '42501') return 'signed_out';
  if (error.code === 'P0002' || error.code === '22P02') return 'not_found';
  return 'failed';
}

function fail(what: string, error: DbError, problem: BrandProblem = problemOfDbError(error)): never {
  throw new BrandError(problem, `${what}: ${error.message}`);
}

/**
 * The brand store on Supabase (#541), as the signed-in person. The profile, sessions, results and answers are read from
 * their tables, where Row Level Security gives each person only their own rows; everything else goes through the
 * database's `brand_*` functions. Answers are upserted into the person's own session in progress, which the table's
 * policies and the trigger `brand_check_answer` check, and cleared by deleting them.
 */
export function createSupabaseBrandStore(supabase: Client): BrandStore {
  async function session(id: string): Promise<TestSession | null> {
    const { data, error } = await supabase.rpc('brand_test_session', { session_id: id });
    if (error) {
      // An id that isn't a uuid can't name a session.
      if (error.code === '22P02') return null;
      fail('brand_test_session', error);
    }
    return parseTestSession(data);
  }

  return {
    async profile() {
      const { data, error } = await supabase
        .from('brand_profiles')
        .select('goal, role, career_stage, stage, consent_at, consent_version')
        .maybeSingle();
      if (error) fail('brand_profiles', error);
      return data
        ? {
            goal: data.goal,
            role: data.role,
            careerStage: data.career_stage,
            stage: data.stage,
            consentAt: data.consent_at,
            consentVersion: data.consent_version,
          }
        : null;
    },

    async start(input, consentVersion) {
      const { error } = await supabase.rpc('brand_start', {
        goal: input.goal,
        role: input.role,
        career_stage: input.careerStage,
        consent_version: consentVersion,
      });
      if (error) fail('brand_start', error, error.code === '22023' ? 'bad_input' : problemOfDbError(error));
    },

    async activeInstruments() {
      const { data, error } = await supabase.rpc('brand_active_instruments');
      if (error) fail('brand_active_instruments', error);
      return parseActiveInstruments(data);
    },

    async startTest(key) {
      const { data, error } = await supabase.rpc('brand_start_test', { key });
      if (error) fail('brand_start_test', error, error.code === 'P0002' ? 'no_such_test' : problemOfDbError(error));
      return data;
    },

    session,

    async saveAnswers(sessionId, answers) {
      const entries = Object.entries(answers);
      const rows = entries.flatMap(([itemKey, value]) =>
        value === null ? [] : [{ session_id: sessionId, item_key: itemKey, value: value as Json }],
      );
      const cleared = entries.filter(([, value]) => value === null).map(([itemKey]) => itemKey);
      if (rows.length > 0) {
        const { error } = await supabase.from('brand_test_answers').upsert(rows, { onConflict: 'session_id,item_key' });
        if (error) {
          // A row the policies refuse: the session was finished meanwhile (another tab), or isn't the caller's.
          if (error.code === '42501' && /row-level security/i.test(error.message))
            fail('brand_test_answers', error, 'finished');
          const problem = problemOfDbError(error);
          if (problem === 'invalid_answer')
            throw new BrandError(problem, `brand_test_answers: ${error.message}`, {
              key: rows.length === 1 ? (rows[0]?.item_key ?? null) : null,
              problem: isAnswerProblem(error.hint) ? error.hint : null,
            });
          fail('brand_test_answers', error, problem);
        }
      }
      if (cleared.length > 0) {
        const { error } = await supabase
          .from('brand_test_answers')
          .delete()
          .eq('session_id', sessionId)
          .in('item_key', cleared);
        if (error) fail('brand_test_answers', error);
      }
    },

    async completeTest(sessionId) {
      const { data, error } = await supabase.rpc('brand_complete_test', { session_id: sessionId });
      if (error) fail('brand_complete_test', error);
      return parseScores(data);
    },

    async tests() {
      const [sessions, results] = await Promise.all([
        supabase
          .from('brand_test_sessions')
          .select('id, instrument_id, status, started_at, completed_at')
          .order('started_at', { ascending: false })
          .limit(MAX_SESSIONS),
        supabase.from('brand_test_results').select('session_id, scores'),
      ]);
      if (sessions.error) fail('brand_test_sessions', sessions.error);
      if (results.error) fail('brand_test_results', results.error);
      const scores = new Map(results.data.map((row) => [row.session_id, row.scores]));

      // The instruments' keys aren't readable directly (ADR-0051): each session in progress is read whole, for its
      // progress, and one session of every other version taken, for the version's key.
      const open = sessions.data.filter((row) => row.status === 'in_progress');
      const covered = new Set(open.map((row) => row.instrument_id));
      const others = new Map<number, string>();
      for (const row of sessions.data)
        if (!covered.has(row.instrument_id) && !others.has(row.instrument_id)) others.set(row.instrument_id, row.id);
      const ids = [...open.map((row) => row.id), ...others.values()];
      const read = await Promise.all(ids.map((id) => session(id)));
      const byId = new Map(read.flatMap((found) => (found ? [[found.id, found] as const] : [])));
      const instruments = new Map<number, TestSession['instrument']>();
      for (const row of sessions.data) {
        const found = byId.get(row.id);
        if (found) instruments.set(row.instrument_id, found.instrument);
      }

      return sessions.data.flatMap((row): TestRecord[] => {
        const instrument = instruments.get(row.instrument_id);
        if (!instrument) return [];
        const status = row.status === 'completed' ? 'completed' : 'in_progress';
        const found = byId.get(row.id);
        const stored = scores.get(row.id);
        return [
          {
            id: row.id,
            key: instrument.key,
            version: instrument.version,
            status,
            startedAt: row.started_at,
            completedAt: row.completed_at,
            scores: status === 'completed' && stored !== undefined ? parseScores(stored) : null,
            progress: status === 'in_progress' && found ? progress(found.instrument, found.answers) : null,
          },
        ];
      });
    },

    async recordSignedUp() {
      const { error } = await supabase.rpc('brand_record_event', { kind: 'signed_up' });
      if (error) fail('brand_record_event', error);
    },

    async interviewTurns() {
      const { data, error } = await supabase
        .from('brand_interview_turns')
        .select('id, role, content, created_at')
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .limit(MAX_TURNS);
      if (error) fail('brand_interview_turns', error);
      return data.map(turnOf);
    },

    async addInterviewTurn(role, content) {
      const { data, error } = await supabase
        .from('brand_interview_turns')
        .insert({ role, content })
        .select('id, role, content, created_at')
        .single();
      if (error) fail('brand_interview_turns', error, error.code === '23514' ? 'too_large' : problemOfDbError(error));
      return turnOf(data);
    },

    async finishedInterviews() {
      const { data, error } = await supabase
        .from('brand_events')
        .select('detail, created_at')
        .eq('kind', 'interview_done')
        .order('created_at', { ascending: true })
        .limit(MAX_TURNS);
      if (error) fail('brand_events', error);
      return data.flatMap((row): FinishedInterview[] => {
        const detail = row.detail;
        const id =
          typeof detail === 'object' && detail !== null && !Array.isArray(detail) ? detail.interview : undefined;
        return typeof id === 'string' ? [{ interviewId: id, at: row.created_at }] : [];
      });
    },

    async finishInterview(interviewId, questions) {
      const { error } = await supabase.rpc('brand_record_event', {
        kind: 'interview_done',
        detail: { interview: interviewId, questions },
      });
      if (error) fail('brand_record_event', error);
    },

    async analyses() {
      const { data, error } = await supabase
        .from('brand_analyses')
        .select('id, kind, inputs, created_at, title:content->title')
        .order('created_at', { ascending: false })
        .limit(MAX_ANALYSES);
      if (error) fail('brand_analyses', error);
      return data.flatMap((row) => summaryOf(row, row.title) ?? []);
    },

    async analysis(id) {
      const { data, error } = await supabase
        .from('brand_analyses')
        .select('id, kind, inputs, content, model, prompt_version, created_at')
        .eq('id', id)
        .maybeSingle();
      if (error) {
        // An id that isn't a uuid can't name an analysis.
        if (error.code === '22P02') return null;
        fail('brand_analyses', error);
      }
      if (!data) return null;
      const summary = summaryOf(data, contentTitle(data.content));
      return summary
        ? ({
            ...summary,
            content: data.content,
            model: data.model,
            promptVersion: data.prompt_version,
          } satisfies AnalysisRecord)
        : null;
    },

    async saveAnalysis({ kind, inputs, content, model, promptVersion }) {
      const { data, error } = await supabase.rpc('brand_save_analysis', {
        kind,
        inputs: inputs as Json,
        content: content as unknown as Json,
        model,
        prompt_version: promptVersion,
      });
      if (error) fail('brand_save_analysis', error, error.code === '22023' ? 'bad_input' : problemOfDbError(error));
      return data;
    },

    async coachMessages(limit, chatId) {
      const query = supabase.from('brand_coach_messages').select('id, role, content, in_domain, created_at');
      const { data, error } = await (chatId === undefined ? query : query.eq('conversation_id', chatId))
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(Math.max(1, Math.min(1000, Math.floor(limit))));
      if (error) fail('brand_coach_messages', error);
      return data.map(coachMessageOf).reverse();
    },

    async addCoachMessage(role, content, inDomain, chatId) {
      const { data, error } = await supabase
        .from('brand_coach_messages')
        .insert({ role, content, in_domain: inDomain, ...(chatId === undefined ? {} : { conversation_id: chatId }) })
        .select('id, role, content, in_domain, created_at')
        .single();
      if (error) fail('brand_coach_messages', error, error.code === '23514' ? 'too_large' : problemOfDbError(error));
      return coachMessageOf(data);
    },

    async coachChats(limit) {
      const { data, error } = await supabase
        .from('brand_coach_conversations')
        .select('id, title, updated_at')
        .order('updated_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(Math.max(1, Math.min(200, Math.floor(limit))));
      if (error) fail('brand_coach_conversations', error);
      return data.map(chatOf);
    },

    async coachChat(id) {
      const { data, error } = await supabase
        .from('brand_coach_conversations')
        .select('id, title, updated_at')
        .eq('id', id)
        .maybeSingle();
      if (error) fail('brand_coach_conversations', error);
      return data ? chatOf(data) : null;
    },

    async startCoachChat(title) {
      const { data, error } = await supabase
        .from('brand_coach_conversations')
        .insert({ title })
        .select('id, title, updated_at')
        .single();
      if (error)
        fail('brand_coach_conversations', error, error.code === '23514' ? 'too_large' : problemOfDbError(error));
      return chatOf(data);
    },

    async deleteCoachChat(id) {
      const { data, error } = await supabase.from('brand_coach_conversations').delete().eq('id', id).select('id');
      if (error) fail('brand_coach_conversations', error);
      return data.length > 0;
    },

    async currentBook() {
      const { data, error } = await supabase
        .from('brand_books')
        .select('current:brand_book_versions!brand_books_current_version_id_fkey(sections)')
        .not('current_version_id', 'is', null)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) fail('brand_books', error);
      return data?.current?.sections ?? null;
    },
  };
}
