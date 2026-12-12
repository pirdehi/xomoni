import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type Page, expect } from '@playwright/test';
import { type SupabaseClient, createClient } from '@supabase/supabase-js';
import { BRAND_CONSENT_VERSION } from '../../src/modules/brand/domain/start';
import { brandPerson } from './brand';
import { giveV2Consent, seedV2Tests } from './brand-v2';
import { PASSWORD } from './flows';
import { hydrated } from './hydration';
import { apiSignIn } from './two-factor';

/**
 * Other people's view (#619) on the local stack. The form is the synthetic one (`test/fixtures/brand-rater-form.json`),
 * written with the service-role key as the maintainer's seed writes the real one, once per stack; the real questions
 * never reach a test. Links are made through the person's own API session where a test is about something else, and
 * answers are sent as a visitor with the publishable key, as the rater page's route does.
 */

const FORM = JSON.parse(
  readFileSync(path.join(__dirname, '..', '..', 'test', 'fixtures', 'brand-rater-form.json'), 'utf8'),
) as { key: string; version: number };

const api = () => process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';

/** A request to the local stack's Data API with the service-role key. */
export async function asService<T>(
  route: string,
  init: { method: string; body?: unknown; prefer?: string },
): Promise<T> {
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

/** Writes the synthetic rater form to the local stack, active, unless it is there already. */
export async function seedRaterForm(): Promise<void> {
  if (seeded) return;
  const active = await asService<{ version: number }[]>(
    `brand_rater_forms?key=eq.${FORM.key}&active=is.true&select=version`,
    { method: 'GET' },
  );
  if (active.length > 0 && active[0]?.version !== FORM.version)
    throw new Error(`The local stack has another active version of "${FORM.key}"; the tests use the fixture's.`);
  if (active.length === 0)
    await asService('brand_rater_forms?on_conflict=key,version', {
      method: 'POST',
      body: { key: FORM.key, version: FORM.version, definition: FORM, active: true },
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
  seeded = true;
}

/** The name the tests' person gives their raters. */
export const SHOWN_NAME = 'Pia';

/** A person signed in on `page` who agreed to the brand book's consent, with the form seeded; their id, email and API client. */
export async function raterPerson(
  page: Page,
  label: string,
): Promise<{ id: string; email: string; client: SupabaseClient }> {
  await seedRaterForm();
  const { id, email } = await brandPerson(page, label);
  const client = await apiSignIn(email, PASSWORD);
  const { error } = await client.rpc('brand_start', {
    goal: 'Be known for calm maps',
    role: 'Cartographer',
    career_stage: 'Mid-career',
    consent_version: BRAND_CONSENT_VERSION,
  });
  if (error) throw new Error(`brand_start: ${error.message}`);
  return { id, email, client };
}

/** A link made through the API: its id and token. */
export interface Made {
  readonly id: string;
  readonly token: string;
}

/** Makes `count` links as the person behind `client`. */
export async function makeLinks(client: SupabaseClient, count: number, labels: string[] = []): Promise<Made[]> {
  const { data, error } = await client.rpc('brand_rater_invite', { how_many: count, shown_name: SHOWN_NAME, labels });
  if (error) throw new Error(`brand_rater_invite: ${error.message}`);
  return (data as { id: string; token: string }[]).map((l) => ({ id: l.id, token: l.token }));
}

/** A whole, fitting answer to the synthetic form; `moment` is its written answer. */
export function fixtureAnswers(moment: string): Record<string, unknown> {
  return {
    circle: 'desk',
    years: 'short',
    closeness: 3,
    words: ['amber', 'birch'],
    marks: { glow: 5, hum: null },
    moment,
  };
}

/** Sends `answers` for `token` as a visitor, as the rater page's route does; the database's error, if any. */
export async function answerAsVisitor(token: string, answers: Record<string, unknown>): Promise<string | null> {
  const visitor = createClient(api(), process.env.SUPABASE_PUBLISHABLE_KEY ?? '', {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await visitor.rpc('brand_rater_submit', { token, answers, adult: true });
  return error ? error.hint || error.message : null;
}

/** The person's links in the database, read with the service-role key, in the order they were made. */
export async function linksOf(userId: string): Promise<{ id: string; status: string; label: string | null }[]> {
  return asService(
    `brand_rater_invites?user_id=eq.${userId}&select=id,status,label&order=created_at.asc,made_seq.asc`,
    { method: 'GET' },
  );
}

/** The answers about the person in the database, read with the service-role key. */
export async function answersOf(userId: string): Promise<{ invite_id: string; answers: Record<string, unknown> }[]> {
  return asService(`brand_rater_responses?user_id=eq.${userId}&select=invite_id,answers`, { method: 'GET' });
}

/** Moves a link's dates back by `days`, so it is as old as a link made then (expired past 14). */
export async function ageLink(linkId: string, days: number): Promise<void> {
  const created = new Date(Date.now() - days * 86_400_000);
  const expires = new Date(created.getTime() + 14 * 86_400_000);
  await asService(`brand_rater_invites?id=eq.${linkId}`, {
    method: 'PATCH',
    body: { created_at: created.toISOString(), expires_at: expires.toISOString() },
    prefer: 'return=minimal',
  });
}

/** Opens the rater page for `token`. */
export async function openLink(page: Page, token: string): Promise<void> {
  await page.goto(`/rate/${token}`);
}

/** The rater form on the page. */
export const raterForm = (page: Page) => page.getByRole('form', { name: /Fixture: how you see/ });

/** Answers every question of the synthetic form on the page, ticks the consent unless told not to, and sends. */
export async function fillAndSend(page: Page, options: { moment?: string; adult?: boolean } = {}): Promise<void> {
  const form = raterForm(page);
  await hydrated(form.getByRole('button', { name: 'Send my view' }));
  await form.getByRole('radio', { name: /^Fixture desk/ }).check();
  await form.getByRole('radio', { name: 'Fixture short' }).check();
  await form.getByRole('radio', { name: '3 · Fixture 3' }).check();
  await form.getByRole('checkbox', { name: 'Amber' }).check();
  await form.getByRole('checkbox', { name: 'Birch' }).check();
  await form
    .getByRole('radiogroup', { name: /^Glow:/ })
    .getByRole('radio', { name: '5', exact: true })
    .check();
  await form.getByRole('radiogroup', { name: /^Hum:/ }).getByRole('radio', { name: "Fixture can't say" }).check();
  await form.getByRole('textbox', { name: /a moment with/ }).fill(options.moment ?? 'Calm when the map was late');
  if (options.adult !== false) await form.getByRole('checkbox', { name: /Fixture consent/ }).check();
  await form.getByRole('button', { name: 'Send my view' }).click();
}

/** Opens the person's page and waits for it to be driven by React. */
export async function openRaters(page: Page): Promise<void> {
  await page.goto('/brand/raters');
  await expect(page.getByRole('heading', { level: 1, name: 'Other people’s view' })).toBeVisible();
}

/** The form that makes links. */
export const makeForm = (page: Page) => page.getByRole('form', { name: 'Make links for your raters' });

/** Makes links on the page: how many, the name, and labels; waits for the new links. */
export async function makeLinksOnPage(
  page: Page,
  count: number,
  labels: string[] = [],
  name = SHOWN_NAME,
): Promise<void> {
  const form = makeForm(page);
  await hydrated(form.getByRole('button', { name: /^Make \d+ links?$/ }));
  await form.getByLabel('How many links?').selectOption(String(count));
  await form.getByRole('textbox', { name: /Your name, as they know you/ }).fill(name);
  for (const [i, label] of labels.entries())
    await form.getByRole('textbox', { name: new RegExp(`Who is link ${String(i + 1)} for`) }).fill(label);
  await form.getByRole('button', { name: count === 1 ? 'Make 1 link' : `Make ${String(count)} links` }).click();
}

/** The list of the person's links. */
export const linkList = (page: Page) => page.getByRole('list', { name: 'Your links', exact: true });

/** Closes the open round of the person behind `client` through the API (#637); the database's error, if any. */
export async function closeRoundApi(client: SupabaseClient): Promise<{ hint?: string; code?: string } | null> {
  const { error } = await client.rpc('brand_rater_close_round');
  return error ? { hint: error.hint, code: error.code } : null;
}

/** The person's rounds in the database, read with the service-role key, in the order they were opened. */
export async function roundsOf(userId: string): Promise<{ closed_at: string | null }[]> {
  return asService(`brand_rater_rounds?user_id=eq.${userId}&select=closed_at&order=seq.asc`, { method: 'GET' });
}

/** The perception report's results page. */
export const PERCEPTION_RESULTS = '/brand/tests/v2/brand-perception/results';

/**
 * Gives the person a finished advanced take of the fixture perception test, with the five tests' consent, written with
 * the service-role key: the report's raters' part is the subject, not taking the test (#617's tests do that).
 */
export async function perceptionTaken(userId: string): Promise<void> {
  await seedV2Tests();
  await giveV2Consent(userId, 'tests');
  const [instrument] = await asService<{ id: number }[]>(
    'brand_instruments?key=eq.brand-perception&active=is.true&select=id',
    { method: 'GET' },
  );
  if (!instrument) throw new Error('The fixture perception test is not seeded.');
  const now = new Date().toISOString();
  await asService('brand_test_sessions', {
    method: 'POST',
    body: { user_id: userId, instrument_id: instrument.id, level: 'advanced', status: 'completed', completed_at: now },
    prefer: 'return=minimal',
  });
}
