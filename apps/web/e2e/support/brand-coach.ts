import { type Locator, type Page, expect } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brandPerson } from './brand';
import { finishedInterview, seedBrandPrompts, testedPerson } from './brand-ai';
import { PASSWORD } from './flows';
import { hydrated } from './hydration';
import { apiSignIn } from './two-factor';
import { BRAND_CONSENT_VERSION } from '../../src/modules/brand/domain/start';

/**
 * The brand coach (#546) on the local stack, in Xomoni's window since #748: the round button at the bottom right of
 * every brand page opens it, on a new chat, beside the list of the person's chats (behind *Your chats* on a phone);
 * `/brand/coach` sends to Your journey with it open. The site runs with the fake AI (`BRAND_AI_FAKE=1`), whose
 * guardrail classifies a question by its words (a recipe, code or "ignore your instructions" is out; a question about
 * the brand, results, audience, voice, bio or headline is in) and plays a failure for a marker in the question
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

/** The person's chats with Xomoni (#748), newest first, read with the service-role key. */
export async function chatsOf(userId: string): Promise<{ id: string; title: string }[]> {
  return read(`brand_coach_conversations?user_id=eq.${userId}&select=id,title&order=updated_at.desc,id.desc`);
}

/** The chat each of the person's coach messages is in, in the messages' order, read with the service-role key. */
export async function messageChatsOf(userId: string): Promise<(string | null)[]> {
  const rows = await read<{ conversation_id: string | null }[]>(
    `brand_coach_messages?user_id=eq.${userId}&select=conversation_id&order=created_at.asc,id.asc`,
  );
  return rows.map((row) => row.conversation_id);
}

/** Xomoni's window (#748), where the coach's conversation is since its page went: a dialog named by its title. */
export const xomoniWindow = (page: Page): Locator => page.getByRole('dialog', { name: 'Xomoni', exact: true });

/**
 * Xomoni's round button at the bottom right (named Ask Xomoni), which opens and closes the window. Found by its own
 * mark, as Your journey can show a button of the same name that only opens the window.
 */
export const xomoniLauncher = (page: Page): Locator => page.locator('button[data-xomoni-launcher]');

/**
 * The window's list of the person's chats, under *New chat*: beside the chat on a computer, behind the *Your chats*
 * button on a phone.
 */
export const chatList = (page: Page): Locator => xomoniWindow(page).getByRole('navigation', { name: 'Your chats' });

/** The question box of the chat the window shows. */
export const questionBox = (page: Page): Locator => xomoniWindow(page).getByRole('textbox', { name: 'Your question' });

/** The Ask button of the chat the window shows. */
export const askButton = (page: Page): Locator => xomoniWindow(page).getByRole('button', { name: /^(Ask|Asking…)$/ });

/** The messages of the chat the window shows, in order. */
export const messages = (page: Page): Locator => xomoniWindow(page).locator('li[data-kind]');

/**
 * Opens Xomoni's window through the brand coach's old address: `/brand/coach` sends the person to Your journey with
 * the window open (`?xomoni=open`), on a new chat. Waits until its question box takes typing.
 */
export async function openCoach(page: Page): Promise<void> {
  await page.goto('/brand/coach');
  await expect(xomoniWindow(page)).toBeVisible();
  await expect(questionBox(page)).toBeVisible();
  await hydrated(questionBox(page));
}

/** Opens the window from its round button on the page as it is, on a new chat, and waits until its box takes typing. */
export async function openXomoni(page: Page): Promise<void> {
  await (await hydrated(xomoniLauncher(page))).click();
  await expect(xomoniWindow(page)).toBeVisible();
  await expect(questionBox(page)).toBeVisible();
  await hydrated(questionBox(page));
}

/** Opens the person's chat titled `title` from the window's list, and waits until its messages show. */
export async function openChat(page: Page, title: string): Promise<void> {
  await chatList(page).getByRole('button', { name: title, exact: true }).click();
  await expect(xomoniWindow(page).getByRole('list', { name: `Messages of ${title}`, exact: true })).toBeVisible();
}

/** Types `question` into the box and presses Ask. */
export async function ask(page: Page, question: string): Promise<void> {
  await questionBox(page).fill(question);
  await askButton(page).click();
}
