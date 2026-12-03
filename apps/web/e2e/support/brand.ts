import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { type BrowserContext, type Page, expect } from '@playwright/test';
import { BRAND_CONSENT_VERSION } from '../../src/modules/brand/domain/start';
import { createConfirmedUser } from './admin';
import { hydrated } from './hydration';
import { PASSWORD, expectDashboard, followEmailLink, signIn, signUp, uniqueEmail } from './flows';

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

// ── My Brand Book and the sign-up journey (#544) ────────────────────────────────────────────────────────────────────

/** The tests' cookie that turns the brand book off for one browser, which only the local test build honours. */
export async function brandBookOff(context: BrowserContext): Promise<void> {
  await context.addCookies([{ name: 'xomoni-e2e-brand-book', value: 'off', url: 'http://localhost:3000' }]);
}

/** The id of the account signed in on `context`, read from its Supabase session cookie. */
export async function userIdOf(context: BrowserContext): Promise<string> {
  const chunks = (await context.cookies())
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split('.')[1] ?? 0) - Number(b.name.split('.')[1] ?? 0));
  const value = chunks.map((c) => c.value).join('');
  if (!value.startsWith('base64-')) throw new Error('no Supabase session cookie in this browser');
  const session = JSON.parse(Buffer.from(value.slice('base64-'.length), 'base64url').toString('utf8')) as {
    user: { id: string };
  };
  return session.user.id;
}

/** The kinds of the brand events recorded for `userId`, oldest first, read with the service-role key. */
export async function brandEventsOf(userId: string): Promise<string[]> {
  const rows = await rest<{ kind: string }[]>(
    `brand_events?user_id=eq.${userId}&select=kind&order=created_at.asc,id.asc`,
    { method: 'GET' },
  );
  return rows.map((row) => row.kind);
}

/** The stage `brand_profiles` keeps for `userId`, or null without a profile. */
export async function brandStageOf(userId: string): Promise<string | null> {
  const rows = await rest<{ stage: string }[]>(`brand_profiles?user_id=eq.${userId}&select=stage`, { method: 'GET' });
  return rows[0]?.stage ?? null;
}

/**
 * Gives `userId` a brand profile at `stage`, agreed to the current consent, as the database's functions would leave it
 * after the work of each stage: what My Brand Book shows depends on the stage alone.
 */
export async function seedBrandStage(userId: string, stage: string): Promise<void> {
  await rest('brand_profiles?on_conflict=user_id', {
    method: 'POST',
    body: {
      user_id: userId,
      goal: 'Be known for clear product writing',
      role: 'Technical writer',
      career_stage: 'Mid-career',
      stage,
      consent_at: new Date().toISOString(),
      consent_version: BRAND_CONSENT_VERSION,
    },
    prefer: 'resolution=merge-duplicates,return=minimal',
  });
}

/** Signs up on `path` with a fresh address and confirms it from the email; returns the address. Ends where it lands. */
export async function signUpAndConfirm(page: Page, label: string, path = '/signup'): Promise<string> {
  const email = uniqueEmail(`brand-${label}`);
  await signUp(page, email, PASSWORD, 'Test Person', path);
  await followEmailLink(page, email, 'Confirm your Xomoni account');
  return email;
}

/** An account that already exists, signed in with its password on `page`, on the dashboard; its email and id. */
export async function existingAccount(page: Page, label: string): Promise<{ email: string; id: string }> {
  const email = uniqueEmail(`brand-${label}`);
  const id = await createConfirmedUser(email, PASSWORD);
  await signIn(page, email, PASSWORD);
  await expectDashboard(page);
  return { email, id };
}
