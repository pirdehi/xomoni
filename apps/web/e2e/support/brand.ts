import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { type Page, expect } from '@playwright/test';
import { createConfirmedUser } from './admin';
import { hydrated } from './hydration';
import { PASSWORD, signIn, uniqueEmail } from './flows';

/**
 * The brand book's tests (#541) on the local stack. The instruments are the synthetic seed's
 * (`test/fixtures/brand-seed/instruments`), made-up tests in the real tests' shape: the private content never reaches a
 * test. They are written with the local stack's service-role key, as the maintainer's seed tool writes the real ones
 * (ADR-0051), once per stack; a stack that already has another active version of a test fails loudly instead of
 * testing against it.
 */

const FIXTURES = path.join(__dirname, '..', '..', 'test', 'fixtures', 'brand-seed', 'instruments');

/** The fixture tests' titles, as the pages show them. */
export const FIXTURE_TESTS = {
  archetypes: 'Fixture archetype inventory',
  bigFive: 'Fixture trait inventory',
  values: 'Fixture values exercise',
  professional: 'Fixture professional questionnaire',
} as const;

/** How many statements the fixture archetype inventory has. */
export const ARCHETYPE_STATEMENTS = 6;

const api = () => process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';

async function rest<T>(route: string, init: { method: string; body?: unknown; prefer?: string }): Promise<T> {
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

/** Writes the four fixture tests to the local stack, active, unless they are there already. */
export async function seedBrandTests(): Promise<void> {
  if (seeded) return;
  for (const file of readdirSync(FIXTURES).filter((name) => name.endsWith('.json'))) {
    const definition = JSON.parse(readFileSync(path.join(FIXTURES, file), 'utf8')) as {
      key: string;
      version: number;
      kind: string;
    };
    const active = await rest<{ version: number }[]>(
      `brand_instruments?key=eq.${definition.key}&active=is.true&select=version`,
      { method: 'GET' },
    );
    if (active.length > 0) {
      if (active[0]?.version !== definition.version)
        throw new Error(
          `The local stack has another active version of "${definition.key}"; the tests use the fixture's.`,
        );
      continue;
    }
    await rest('brand_instruments?on_conflict=key,version', {
      method: 'POST',
      body: { key: definition.key, version: definition.version, kind: definition.kind, definition, active: true },
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
  }
  seeded = true;
}

/** The answers stored for a session, by item key, read with the service-role key. */
export async function storedAnswers(sessionId: string): Promise<Record<string, unknown>> {
  const rows = await rest<{ item_key: string; value: unknown }[]>(
    `brand_test_answers?session_id=eq.${sessionId}&select=item_key,value`,
    { method: 'GET' },
  );
  return Object.fromEntries(rows.map((row) => [row.item_key, row.value]));
}

/** A new account, signed in on `page`, with the fixture tests seeded; its email and id. */
export async function brandPerson(page: Page, label: string): Promise<{ email: string; id: string }> {
  await seedBrandTests();
  const email = uniqueEmail(`brand-${label}`);
  const id = await createConfirmedUser(email, PASSWORD);
  await signIn(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/);
  return { email, id };
}

/** Fills in the start page and agrees, ending on the tests' overview. */
export async function startBrand(page: Page): Promise<void> {
  await page.goto('/brand/start');
  const form = page.getByRole('form', { name: 'Start your brand book' });
  await hydrated(form.getByRole('button', { name: 'Agree and continue' }));
  await form.getByLabel('What do you want your brand to do for you?').fill('Be known for clear product writing');
  await form.getByLabel('Your role').fill('Technical writer');
  await form.getByRole('radio', { name: 'Mid-career' }).check();
  await form.getByRole('checkbox', { name: 'I am 18 or over.' }).check();
  await form.getByRole('checkbox', { name: /I agree to how my brand data is used/ }).check();
  await form.getByRole('button', { name: 'Agree and continue' }).click();
  await expect(page).toHaveURL(/\/brand\/tests$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Your brand tests' })).toBeVisible();
}

/** The overview's card of the test called `title`. */
export const testCard = (page: Page, title: string) =>
  page.getByRole('region', { name: new RegExp(`\\d\\. ${title}$`) });

/** Starts (or retakes, through its dialog) the test `title` from the overview; ends on its page, returning the session id. */
export async function openTest(page: Page, title: string, how: 'start' | 'retake' = 'start'): Promise<string> {
  const card = testCard(page, title);
  if (how === 'start') {
    await (await hydrated(card.getByRole('button', { name: `Start ${title}` }))).click();
  } else {
    await (await hydrated(card.getByRole('button', { name: `Retake ${title}` }))).click();
    const dialog = page.getByRole('dialog', { name: `Retake ${title}?` });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Retake the test' }).click();
  }
  await expect(page).toHaveURL(/\/brand\/tests\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  return sessionIdOf(page);
}

/** The session id in the page's address. */
export function sessionIdOf(page: Page): string {
  const match = /\/brand\/tests\/([0-9a-f-]{36})/.exec(page.url());
  if (!match?.[1]) throw new Error(`no session in ${page.url()}`);
  return match[1];
}

/** The radio group of statement `number` (1-based) on the test page. */
export const statement = (page: Page, number: number) =>
  page.getByRole('radiogroup', { name: new RegExp(`^${String(number)}\\. `) });

/** Answers statements `from` to `to` (1-based) with the scale's `label`, waiting for each to be saved. */
export async function answerStatements(page: Page, from: number, to: number, label: string): Promise<void> {
  await hydrated(statement(page, from).getByRole('radio', { name: label, exact: true }));
  for (let number = from; number <= to; number++) {
    await statement(page, number).getByRole('radio', { name: label, exact: true }).check();
  }
  await expect(page.getByText('All answers saved.')).toBeVisible();
}

/** Finishes the test on the page, ending on its results. */
export async function finishTest(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Finish and see results' }).click();
  await expect(page).toHaveURL(/\/brand\/tests\/[0-9a-f-]{36}\/results$/);
}

/**
 * Posts a write of answers to the site's route with the page's own cookies, from the page's origin (the page must have
 * opened a page of the site) unless `origin` names another.
 */
export async function postAnswers(page: Page, body: unknown, origin = new URL(page.url()).origin) {
  return page.request.post('/api/brand/answers', {
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    data: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
