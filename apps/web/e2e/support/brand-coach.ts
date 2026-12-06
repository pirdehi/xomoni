import { type Locator, type Page, expect } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brandPerson } from './brand';
import { finishedInterview, seedBrandPrompts, testedPerson } from './brand-ai';
import { PASSWORD } from './flows';
import { hydrated } from './hydration';
import { apiSignIn } from './two-factor';
import { BRAND_CONSENT_VERSION } from '../../src/modules/brand/domain/start';

/**
 * The brand coach (#546) on the local stack. The site runs with the fake AI (`BRAND_AI_FAKE=1`), whose guardrail
 * classifies a question by its words (a recipe, code or "ignore your instructions" is out; a question about the brand,
 * results, audience, voice, bio or headline is in) and plays a failure for a marker in the question
 * (`[[fake-ai:429]]`, …, `modules/brand-ai/README.md`). The coach's prompts and the fixed refusal are the synthetic
 * seed's, written by `seedBrandPrompts`. A person gets as far as a test needs through the database's own functions,
 * as themselves.
 */

/** The consent's version the start page records (`domain/start.ts`). */
const CONSENT_VERSION = BRAND_CONSENT_VERSION;

const api = () => process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';

/** A read with the stack's service-role key. */
async function read<T>(route: string): Promise<T> {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key)
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set; playwright.config.ts reads it from `supabase status`.');
  const response = await fetch(`${api()}/rest/v1/${route}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  if (!response.ok) throw new Error(`GET ${route}: ${String(response.status)} ${await response.text()}`);
  return (await response.json()) as T;
}

/** Throws a Supabase call's error with what was asked, or gives back its data. */
function must<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/** A person signed in on `page` who agreed to the consent and took no test yet; their id, email and API client. */
export async function consentedPerson(
  page: Page,
  label: string,
): Promise<{ id: string; email: string; client: SupabaseClient }> {
  await seedBrandPrompts();
  const { id, email } = await brandPerson(page, label);
  const client = await apiSignIn(email, PASSWORD);
  must(
    'brand_start',
    await client.rpc('brand_start', {
      goal: 'Be known for clear product writing',
      role: 'Technical writer',
      career_stage: 'Mid-career',
      consent_version: CONSENT_VERSION,
    }),
  );
  return { id, email, client };
}

/** A person who took the four tests, finished the interview and has the three analyses: `analysed`. */
export async function analysedPerson(page: Page, label: string): Promise<{ id: string; client: SupabaseClient }> {
  const { id, client } = await testedPerson(page, label);
  await finishedInterview(client);
  for (const kind of ['archetype', 'personality', 'professional'])
    must(
      'brand_save_analysis',
      await client.rpc('brand_save_analysis', {
        kind,
        inputs: {},
        content: {
          key: kind,
          title: `Your ${kind} analysis`,
          blocks: [{ type: 'paragraph', text: `A made-up ${kind} analysis for the coach.` }],
        },
        model: 'fake',
        prompt_version: 1,
      }),
    );
  return { id, client };
}

/** The person's coach messages in order, read with the service-role key. */
export async function coachOf(userId: string): Promise<{ role: string; content: string; in_domain: boolean | null }[]> {
  return read(`brand_coach_messages?user_id=eq.${userId}&select=role,content,in_domain&order=created_at.asc,id.asc`);
}

/** What the person's brand AI calls today were for, oldest first, read with the service-role key; never any text. */
export async function aiPurposesOf(userId: string): Promise<string[]> {
  const rows = await read<{ purpose: string }[]>(
    `brand_ai_usage?user_id=eq.${userId}&purpose=neq.e2e.filler&select=purpose&order=created_at.asc,id.asc`,
  );
  return rows.map((row) => row.purpose);
}

/** The fixed refusal as the coach gives it: the active `guardrail.refusal` prompt, trimmed. */
export async function refusalCopy(): Promise<string> {
  const rows = await read<{ body: string }[]>('brand_prompts?key=eq.guardrail.refusal&active=is.true&select=body');
  const body = rows[0]?.body.trim();
  if (!body) throw new Error('no active guardrail.refusal prompt');
  return body;
}

/** The coach's question box. */
export const questionBox = (page: Page) => page.getByRole('textbox', { name: 'Your question' });

/** The coach's Ask button. */
export const askButton = (page: Page) => page.getByRole('button', { name: /^(Ask|Asking…)$/ });

/** The conversation's messages, in order. */
export const messages = (page: Page): Locator =>
  page.getByRole('region', { name: 'Your conversation' }).locator('li[data-kind]');

/** Opens the coach and waits until the question box takes typing. */
export async function openCoach(page: Page): Promise<void> {
  await page.goto('/brand/coach');
  await expect(page.getByRole('heading', { level: 1, name: 'Your brand coach' })).toBeVisible();
  await hydrated(questionBox(page));
}

/** Types `question` into the box and presses Ask. */
export async function ask(page: Page, question: string): Promise<void> {
  await questionBox(page).fill(question);
  await askButton(page).click();
}
