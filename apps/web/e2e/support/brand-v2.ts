import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { type Page, expect } from '@playwright/test';
import { type ConsentScope, currentVersion } from '../../src/modules/brand/domain/consent-v2';
import { parseInstrumentV2 } from '../../src/modules/brand/domain/instrument-v2';
import { brandPerson, rest, startBrand } from './brand';
import { hydrated } from './hydration';

/**
 * The five tests (#617) on the local stack. The tests are the synthetic seed's (`test/fixtures/brand-seed-v2`),
 * made-up tests in contract v2, checked with the contract and written as the seed tool writes them (levels and
 * defaults filled in, `schema_version` 2, the kind `parts`), with the local stack's service-role key, once per stack.
 * `playwright.config.ts` sets `BRAND_TESTS_V2=on`.
 */

const FIXTURES = path.join(__dirname, '..', '..', 'test', 'fixtures', 'brand-seed-v2', 'instruments');

/** The fixture tests' titles, as the pages show them. */
export const V2_TESTS = {
  personality: 'Fixture personality test',
  values: 'Fixture values and why test',
} as const;

let seeded = false;

/** Writes the five fixture tests to the local stack, active, unless they are there already. */
export async function seedV2Tests(): Promise<void> {
  if (seeded) return;
  for (const file of readdirSync(FIXTURES).filter((name) => name.endsWith('.json'))) {
    const checked = parseInstrumentV2(JSON.parse(readFileSync(path.join(FIXTURES, file), 'utf8')));
    if (!checked.ok) throw new Error(`${file}: ${checked.problems.join('; ')}`);
    const definition = checked.instrument;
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
      body: {
        key: definition.key,
        version: definition.version,
        schema_version: 2,
        kind: 'parts',
        definition,
        active: true,
      },
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
  }
  seeded = true;
}

/**
 * Gives `userId`'s consent of `scope` with the service-role key (#622), to the current words unless `version` says
 * otherwise, as `brand_give_consent` would store it; for tests whose subject isn't the consent itself.
 */
export async function giveV2Consent(
  userId: string,
  scope: ConsentScope,
  version = currentVersion(scope),
): Promise<void> {
  await rest('brand_consents', {
    method: 'POST',
    body: { user_id: userId, scope, version, adult: true },
    prefer: 'return=minimal',
  });
}

/** `userId`'s consents as `scope version end_reason|active`, oldest first, read with the service-role key. */
export async function consentsOf(userId: string): Promise<string[]> {
  const rows = await rest<{ scope: string; version: string; end_reason: string | null }[]>(
    `brand_consents?user_id=eq.${userId}&select=scope,version,end_reason&order=given_at.asc`,
    { method: 'GET' },
  );
  return rows.map((row) => `${row.scope} ${row.version} ${row.end_reason ?? 'active'}`);
}

/**
 * A new account, signed in on `page`, agreed to the brand book's consent and, unless `testsConsent` is false, to the
 * five tests' own (#622), the five tests seeded; its email and id.
 */
export async function v2Person(
  page: Page,
  label: string,
  { testsConsent = true }: { testsConsent?: boolean } = {},
): Promise<{ email: string; id: string }> {
  await seedV2Tests();
  const person = await brandPerson(page, `v2-${label}`);
  await startBrand(page);
  if (testsConsent) await giveV2Consent(person.id, 'tests');
  return person;
}

/** `userId`'s take of the test `key`: its id, level and state, read with the service-role key; null before one. */
export async function takeOf(
  userId: string,
  key: string,
): Promise<{ id: string; level: string; status: string } | null> {
  const rows = await rest<{ id: string; level: string; status: string; brand_instruments: { key: string } }[]>(
    `brand_test_sessions?user_id=eq.${userId}&select=id,level,status,brand_instruments(key)&order=started_at.desc`,
    { method: 'GET' },
  );
  const found = rows.find((row) => row.brand_instruments.key === key);
  return found ? { id: found.id, level: found.level, status: found.status } : null;
}

/** The answers stored in the take `sessionId`, by key, read with the service-role key. */
export async function storedV2Answers(sessionId: string): Promise<Record<string, unknown>> {
  const rows = await rest<{ item_key: string; value: unknown }[]>(
    `brand_test_answers?session_id=eq.${sessionId}&select=item_key,value`,
    { method: 'GET' },
  );
  return Object.fromEntries(rows.map((row) => [row.item_key, row.value]));
}

/** Opens the test `key` and starts its basic level, ending on its first page. */
export async function startV2Test(page: Page, key: string, title: string): Promise<void> {
  await page.goto(`/brand/tests/v2/${key}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await (await hydrated(page.getByRole('button', { name: 'Start the basic level' }))).click();
  await expect(v2Step(page)).toBeVisible();
}

/** The heading of the page of a test in progress (a part's title, or its kind's words when it has none). */
export const v2Step = (page: Page) => page.locator('#v2-step');

/** The radio group of Likert statement `number` (1-based) on the page. */
export const v2Statement = (page: Page, number: number) =>
  page.getByRole('radiogroup', { name: new RegExp(`^${String(number)}\\. `) });

/** Posts a write to the five tests' route with the page's cookies, from its origin unless `origin` names another. */
export async function postV2Answers(page: Page, body: unknown, origin = new URL(page.url()).origin) {
  return page.request.post('/api/brand/v2/answers', {
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    data: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
