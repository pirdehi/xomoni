import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BRAND_CONSENT_VERSION } from '../../src/modules/brand/domain/start';
import { createConfirmedUser } from './admin';
import { seedBrandTests } from './brand';
import { rest, takeTest } from './brand-ai';
import { PASSWORD, signIn, uniqueEmail } from './flows';
import { apiSignIn } from './two-factor';

/**
 * The brand roadmap (#565) on the local stack: people at each point of the way, made through the database's own
 * functions as themselves, the way the brand pages would take them there, only quicker.
 */

/** Throws a Supabase call's error with what was asked, or gives back its data. */
function must<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

/** An account that exists and has never been signed in on `page`: its email, id and own API client. */
export async function freshAccount(label: string): Promise<{ email: string; id: string; client: SupabaseClient }> {
  await seedBrandTests();
  const email = uniqueEmail(`roadmap-${label}`);
  const id = await createConfirmedUser(email, PASSWORD);
  return { email, id, client: await apiSignIn(email, PASSWORD) };
}

/** Gives the goal and agrees to the current consent, as the start page does. */
export async function agree(client: SupabaseClient): Promise<void> {
  must(
    'brand_start',
    await client.rpc('brand_start', {
      goal: 'Be known for clear product writing',
      role: 'Technical writer',
      career_stage: 'Mid-career',
      consent_version: BRAND_CONSENT_VERSION,
    }),
  );
}

/** Begins the test `key` and answers its first `answered` statements with 4; the session's id. */
export async function beginTest(client: SupabaseClient, key: string, answered: number): Promise<string> {
  const id = must('brand_start_test', await client.rpc('brand_start_test', { key })) as string;
  const session = must('brand_test_session', await client.rpc('brand_test_session', { session_id: id })) as {
    instrument: { items: { key: string }[] };
  };
  const rows = session.instrument.items
    .slice(0, answered)
    .map((item) => ({ session_id: id, item_key: item.key, value: 4 }));
  if (rows.length > 0) must('brand_test_answers', await client.from('brand_test_answers').upsert(rows));
  return id;
}

/**
 * A person midway through their tests: agreed, the archetype test finished, the Big Five begun with two statements
 * answered, the other two not started. Signed in on `page` with no page asked for, so on their roadmap.
 */
export async function midwayPerson(page: Page, label: string) {
  const person = await freshAccount(label);
  await agree(person.client);
  const done = await takeTest(person.client, 'archetypes');
  const open = await beginTest(person.client, 'big-five', 2);
  await signIn(page, person.email, PASSWORD);
  return { ...person, done, open };
}

/** Sets the consent `userId` agreed to, with the service-role key: an older version asks them to agree again. */
export async function setConsentVersion(userId: string, version: string): Promise<void> {
  await rest(`brand_profiles?user_id=eq.${userId}`, {
    method: 'PATCH',
    body: { consent_version: version },
    prefer: 'return=minimal',
  });
}

/** How many test sessions `userId` has, every test and take, read with the service-role key. */
export async function sessionsOf(userId: string): Promise<number> {
  const rows = await rest<{ id: string }[]>(`brand_test_sessions?user_id=eq.${userId}&select=id`, { method: 'GET' });
  return rows.length;
}
