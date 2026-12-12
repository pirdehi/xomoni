import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { type Page, expect } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type AnswersV2,
  type JsonValue,
  answerV2Problem,
  levelKeysV2,
  locateKey,
  rankCount,
  rankableCards,
} from '../../src/modules/brand/domain/answers-v2';
import { type ConsentScope, currentVersion } from '../../src/modules/brand/domain/consent-v2';
import { type PublicInstrumentV2, parseInstrumentV2 } from '../../src/modules/brand/domain/instrument-v2';
import { parseMyTestV2 } from '../../src/modules/brand/domain/session-v2';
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

// ── The five tests in the journey (#635) ─────────────────────────────────────────────────────────────────────────────

/** Throws a Supabase call's error with what was asked, or gives back its data. */
function must<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/**
 * A basic-level answer to `key` of `test`, given the answers so far, that the database accepts: a Likert item's top
 * point (every column's), a choice's first options, a card in the first pile with room (the ranked piles first), the
 * ranked cards in order, and a few written words. Undefined for what the basic level never asks.
 */
function basicAnswer(test: PublicInstrumentV2, key: string, answers: AnswersV2): JsonValue | undefined {
  const found = locateKey(test, key);
  if (!found) return undefined;
  if (found.role === 'rank')
    return { order: rankableCards(found.part, 'basic', answers).slice(0, rankCount(found.part, 'basic')) };
  if (found.role !== 'item') return undefined;
  const { part } = found;
  switch (part.kind) {
    case 'likert':
      return part.columns
        ? Object.fromEntries(part.columns.map((column) => [column.key, part.scale.max]))
        : part.scale.max;
    case 'choice': {
      const item = part.items.find((candidate) => candidate.key === key);
      const options = (item?.options ?? part.options ?? []).map((option) => option.key);
      return options.slice(0, Math.max(1, item?.pick.min ?? 1));
    }
    case 'cards': {
      const ranked = part.rank?.from ?? [];
      const piles = [...part.piles.map((pile) => pile.key)].sort(
        (a, b) => Number(ranked.includes(b)) - Number(ranked.includes(a)),
      );
      return piles.find((pile) => answerV2Problem(test, 'basic', answers, key, pile) === null);
    }
    case 'written':
      return { text: 'Clear writing that helps people decide.' };
    default:
      return undefined;
  }
}

/**
 * Finishes the basic level of the five test `key` as the person whose own client is `client`, the way the test's
 * pages would, only quicker: starts (or opens) the take, answers every question the basic level asks, each answer
 * checked as the website checks it, and finishes the level. `given` answers some questions as a test needs them, by
 * key (#680: the archetype a person's answers lead to); the rest get the helper's own. The take's id.
 */
export async function finishV2Basic(
  client: SupabaseClient,
  key: string,
  given: Readonly<Record<string, JsonValue>> = {},
): Promise<string> {
  const id = must('brand_start_test_v2', await client.rpc('brand_start_test_v2', { key })) as string;
  const mine = parseMyTestV2(must('brand_my_test_v2', await client.rpc('brand_my_test_v2', { key })));
  if (!mine) throw new Error(`brand_my_test_v2: no test "${key}"`);
  const answers: Record<string, JsonValue> = {};
  for (const item of levelKeysV2(mine.instrument, 'basic')) {
    const value = item in given ? given[item] : basicAnswer(mine.instrument, item, answers);
    if (value === undefined) continue;
    const problem = answerV2Problem(mine.instrument, 'basic', answers, item, value);
    if (problem) throw new Error(`${key}/${item}: ${problem}`);
    answers[item] = value;
  }
  const rows = Object.entries(answers).map(([item_key, value]) => ({ session_id: id, item_key, value }));
  must(
    'brand_test_answers',
    await client.from('brand_test_answers').upsert(rows, { onConflict: 'session_id,item_key' }),
  );
  must('brand_complete_test_v2', await client.rpc('brand_complete_test_v2', { session_id: id }));
  return id;
}

/** Begins the basic level of the five test `key` as the person, answering nothing; the take's id. */
export async function beginV2Test(client: SupabaseClient, key: string): Promise<string> {
  return must('brand_start_test_v2', await client.rpc('brand_start_test_v2', { key })) as string;
}
