import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brandPerson } from './brand';
import { PASSWORD } from './flows';
import { apiSignIn } from './two-factor';
import { BRAND_CONSENT_VERSION } from '../../src/modules/brand/domain/start';

/**
 * The interview and the analyses (#542) on the local stack. The site runs with the fake AI (`BRAND_AI_FAKE=1` in
 * playwright.config.ts), which answers in each prompt's shape and plays a failure for a marker in the person's data
 * (`[[fake-ai:429]]`, …, `modules/brand-ai/README.md`). The prompts it runs still come from the database, so the
 * synthetic seed's are written here with the stack's service-role key, as the maintainer's seed tool writes the real
 * ones. A person gets to their interview through the database's own functions, as themselves, the way the test pages
 * would take them there, only quicker.
 */

const PROMPTS = path.join(__dirname, '..', '..', 'test', 'fixtures', 'brand-seed', 'prompts');

/**
 * The prompts the interview, the analyses, the coach (#546, with the guardrail's two) and the five tests' reports'
 * narrative (#636) run.
 */
const PROMPT_KEYS = [
  'interview',
  'analysis.archetype',
  'analysis.personality',
  'analysis.professional',
  'coach',
  'guardrail.classify',
  'guardrail.refusal',
  'report.basic',
  'report.advanced',
] as const;

/** The consent's version the start page records (`domain/start.ts`). */
const CONSENT_VERSION = BRAND_CONSENT_VERSION;

/** The questions the fake AI asks, in order. */
export const FAKE_QUESTIONS = [
  'What do people come to you for first?',
  'Which piece of work are you proudest of, and what changed because of it?',
  'Who do you most want to reach in the next year?',
  'Which moment made you choose this work?',
  'Which part of your work would you rather be known less for?',
  'What would make the next 90 days a success for your brand?',
] as const;

/** The fake AI's markers that play a failure (`modules/brand-ai/infrastructure/fake-model.ts`). */
export const MARKERS = {
  busy: '[[fake-ai:429]]',
  timeout: '[[fake-ai:timeout]]',
  invalidJson: '[[fake-ai:invalid-json]]',
  upstream: '[[fake-ai:500]]',
} as const;

const api = () => process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';

/** Calls the local stack's Data API with its service-role key, as the maintainer's tools do (#542, #543). */
export async function rest<T>(route: string, init: { method: string; body?: unknown; prefer?: string }): Promise<T> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key)
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set; playwright.config.ts reads it from `supabase status`.');
  const response = await fetch(`${api()}/rest/v1/${route}`, {
    method: init.method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!response.ok) throw new Error(`${init.method} ${route}: ${String(response.status)} ${await response.text()}`);
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

let seeded = false;

/** Writes the synthetic seed's interview and analysis prompts, active, unless a version of each is active already. */
export async function seedBrandPrompts(): Promise<void> {
  if (seeded) return;
  for (const key of PROMPT_KEYS) {
    const active = await rest<unknown[]>(`brand_prompts?key=eq.${key}&active=is.true&select=version`, {
      method: 'GET',
    });
    if (active.length > 0) continue;
    const file = readFileSync(path.join(PROMPTS, `${key}.md`), 'utf8');
    const version = Number(/^version:\s*(\d+)/m.exec(file)?.[1] ?? '1');
    const body = file.replace(/^---[\s\S]*?---\s*/, '').trim();
    await rest('brand_prompts?on_conflict=key,version', {
      method: 'POST',
      body: { key, version, body, active: true },
      prefer: 'resolution=merge-duplicates,return=minimal',
    });
  }
  seeded = true;
}

/** Throws a Supabase call's error with what was asked, or gives back its data. */
function must<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/** One session of a test as `brand_test_session` gives it: enough to answer each item. */
interface SessionJson {
  instrument: { kind: 'likert' | 'questionnaire'; items: { key: string; type?: string; options?: string[] }[] };
}

/** Takes the test `key` to the end through the database's functions, as the person: every item answered. */
export async function takeTest(client: SupabaseClient, key: string, likert = 4): Promise<string> {
  const id = must('brand_start_test', await client.rpc('brand_start_test', { key })) as string;
  const session = must('brand_test_session', await client.rpc('brand_test_session', { session_id: id })) as SessionJson;
  const answerOf = (item: SessionJson['instrument']['items'][number]): string | number | null => {
    if (session.instrument.kind === 'likert') return likert;
    if (item.type === 'text') return 'Technical writer';
    if (item.type === 'choice') return item.options?.[0] ?? null;
    if (item.type === 'number') return 9;
    return null;
  };
  const rows = session.instrument.items.flatMap((item) => {
    const value = answerOf(item);
    return value === null ? [] : [{ session_id: id, item_key: item.key, value }];
  });
  must('brand_test_answers', await client.from('brand_test_answers').upsert(rows));
  must('brand_complete_test', await client.rpc('brand_complete_test', { session_id: id }));
  return id;
}

/** A person signed in on `page` who agreed and finished the four fixture tests; their id and their own API client. */
export async function testedPerson(
  page: Page,
  label: string,
  goal = 'Be known for clear product writing',
): Promise<{ id: string; email: string; client: SupabaseClient }> {
  await seedBrandPrompts();
  const { id, email } = await brandPerson(page, label);
  const client = await apiSignIn(email, PASSWORD);
  must(
    'brand_start',
    await client.rpc('brand_start', {
      goal,
      role: 'Technical writer',
      career_stage: 'Mid-career',
      consent_version: CONSENT_VERSION,
    }),
  );
  for (const key of ['archetypes', 'big-five', 'values', 'professional']) await takeTest(client, key);
  return { id, email, client };
}

/**
 * Adds a finished interview through the database, as the person: the fake AI's six questions, one by one, then
 * `answers` (each as given, the rest made up), and its finish. Returns the interview's id, its first question's.
 */
export async function finishedInterview(client: SupabaseClient, answers: readonly string[] = []): Promise<string> {
  const ids: string[] = [];
  for (const content of FAKE_QUESTIONS) {
    const row = must(
      'brand_interview_turns',
      await client.from('brand_interview_turns').insert({ role: 'assistant', content }).select('id').single(),
    ) as { id: string };
    ids.push(row.id);
  }
  for (let i = 0; i < FAKE_QUESTIONS.length; i++)
    must(
      'brand_interview_turns',
      await client
        .from('brand_interview_turns')
        .insert({ role: 'user', content: answers[i] ?? `My answer ${String(i + 1)}.` }),
    );
  must(
    'brand_record_event',
    await client.rpc('brand_record_event', {
      kind: 'interview_done',
      detail: { interview: ids[0], questions: ids.length },
    }),
  );
  return ids[0] ?? '';
}

/** The person's stage, read with the service-role key. */
export async function stageOf(userId: string): Promise<string> {
  const rows = await rest<{ stage: string }[]>(`brand_profiles?user_id=eq.${userId}&select=stage`, { method: 'GET' });
  return rows[0]?.stage ?? '';
}

/** The person's interview turns in order, read with the service-role key. */
export async function turnsOf(userId: string): Promise<{ role: string; content: string }[]> {
  return rest(`brand_interview_turns?user_id=eq.${userId}&select=role,content&order=created_at.asc,id.asc`, {
    method: 'GET',
  });
}

/** The person's analyses, newest first, read with the service-role key. */
export async function analysesOf(
  userId: string,
): Promise<{ id: string; kind: string; inputs: { sessions?: Record<string, string>; interview?: string } }[]> {
  return rest(`brand_analyses?user_id=eq.${userId}&select=id,kind,inputs&order=created_at.desc`, { method: 'GET' });
}

/** Uses up the person's brand AI calls for today but `left`, as the gateway counts them (`brand_ai_usage`). */
export async function useAiCalls(userId: string, left: number, daily = 60): Promise<void> {
  const used = await rest<unknown[]>(
    `brand_ai_usage?user_id=eq.${userId}&created_at=gte.${new Date().toISOString().slice(0, 10)}&select=id`,
    { method: 'GET' },
  );
  const rows = Array.from({ length: Math.max(0, daily - left - used.length) }, () => ({
    user_id: userId,
    purpose: 'e2e.filler',
    model: 'fake',
    tokens_in: 0,
    tokens_out: 0,
    ms: 0,
    ok: true,
  }));
  if (rows.length > 0) await rest('brand_ai_usage', { method: 'POST', body: rows, prefer: 'return=minimal' });
}

/** Gives the person's brand AI calls back, as a new day would. */
export async function freeAiCalls(userId: string): Promise<void> {
  await rest(`brand_ai_usage?user_id=eq.${userId}&purpose=eq.e2e.filler`, { method: 'DELETE' });
}
