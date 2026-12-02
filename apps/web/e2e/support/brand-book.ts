import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { finishedInterview, rest, testedPerson } from './brand-ai';

/**
 * The brand book (#543) on the local stack. The site runs with the fake AI (`BRAND_AI_FAKE=1` in playwright.config.ts),
 * which writes each section in its shape and plays a failure for a marker in the person's data. Its prompts still come
 * from the database, so the synthetic seed's twenty `book.*` prompts are written here with the stack's service-role key.
 * A person gets to their analyses, and when a test needs it to their made book, through the database's own functions,
 * as themselves: the way the pages would take them there, only quicker.
 */

const PROMPTS = path.join(__dirname, '..', '..', 'test', 'fixtures', 'brand-seed', 'prompts');

/** The twenty sections, in order, with the titles they start with (`modules/brand/domain/book.ts`). */
export const SECTIONS = [
  ['cover', 'Cover'],
  ['at-a-glance', 'Brand at a glance'],
  ['story', 'Your story'],
  ['primary-archetype', 'Primary archetype'],
  ['secondary-archetype', 'Secondary archetype and the blend'],
  ['personality', 'Personality profile'],
  ['values', 'Values and motivations'],
  ['strengths', 'Strengths and expertise'],
  ['identity-prism', 'Identity prism'],
  ['audience', 'Audience: who you serve'],
  ['positioning', 'Positioning and differentiation'],
  ['promise-proof', 'Promise and proof'],
  ['pillars', 'Content pillars'],
  ['voice', 'Voice and tone'],
  ['messages', 'Key messages and elevator pitch'],
  ['bios', 'Bios and headline'],
  ['visual', 'Visual direction'],
  ['channels', 'Channel strategy'],
  ['plan-90', '90-day starter plan'],
  ['guardrails', 'Guardrails and how to measure'],
] as const;

/** Throws a Supabase call's error with what was asked, or gives back its data. */
function must<T>(what: string, result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(`${what}: ${result.error.message}`);
  return result.data;
}

let seeded = false;

/** Writes the synthetic seed's twenty `book.*` prompts, active, unless a version of each is active already. */
export async function seedBookPrompts(): Promise<void> {
  if (seeded) return;
  for (const [section] of SECTIONS) {
    const key = `book.${section}`;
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

/**
 * A person signed in on `page` who finished the four tests and the interview and has their three analyses: at
 * `analysed`, ready for their brand book. Their id and their own API client.
 */
export async function analysedPerson(
  page: Page,
  label: string,
  goal?: string,
): Promise<{ id: string; email: string; client: SupabaseClient }> {
  await seedBookPrompts();
  const person = await testedPerson(page, `book-${label}`, goal);
  await finishedInterview(person.client);
  for (const kind of ['archetype', 'personality', 'professional'])
    must(
      'brand_save_analysis',
      await person.client.rpc('brand_save_analysis', {
        kind,
        inputs: {},
        content: {
          key: kind,
          title: `Your ${kind} analysis`,
          blocks: [{ type: 'paragraph', text: `A made-up ${kind} analysis.` }],
        },
        model: 'fake',
        prompt_version: 1,
      }),
    );
  return person;
}

/** A made-up section of `key` in the blocks' shape; the visual direction has colour swatches. */
export function madeUpSection(key: string, title: string) {
  return {
    key,
    title,
    blocks: [
      { type: 'heading', text: key === 'cover' ? 'Your brand book' : `${title}, in short` },
      { type: 'paragraph', text: `A made-up paragraph for ${title}.` },
      { type: 'list', items: ['A first point', 'A second point'] },
      ...(key === 'visual'
        ? [
            {
              type: 'swatches',
              items: [
                { name: 'Ink', hex: '#1F2937' },
                { name: 'Accent', hex: '#2563EB' },
              ],
            },
          ]
        : []),
    ],
  };
}

/**
 * Makes the person's book through the database's functions, as the page would with the brand AI, with `section` for
 * each section's content: queued, each section run and done, then put together as its first version. Its ids.
 */
export async function madeBook(
  client: SupabaseClient,
  section: (key: string, title: string) => unknown = madeUpSection,
): Promise<{ bookId: string; versionId: string }> {
  const book = must(
    'brand_books',
    await client.from('brand_books').insert({ title: 'My brand book' }).select('id').single(),
  ) as { id: string };
  must('brand_queue_book', await client.rpc('brand_queue_book', { book_id: book.id }));
  for (const [key, title] of SECTIONS) {
    must(
      'brand_update_section_job',
      await client.rpc('brand_update_section_job', { book_id: book.id, section_key: key, status: 'running' }),
    );
    must(
      'brand_update_section_job',
      await client.rpc('brand_update_section_job', {
        book_id: book.id,
        section_key: key,
        status: 'done',
        section: section(key, title),
      }),
    );
  }
  const versionId = must('brand_finish_book', await client.rpc('brand_finish_book', { book_id: book.id })) as string;
  return { bookId: book.id, versionId };
}

/** A person at their made book: analysed, then their book made with its first version. */
export async function bookPerson(page: Page, label: string) {
  const person = await analysedPerson(page, label);
  return { ...person, ...(await madeBook(person.client)) };
}

/** The person's book, read with the service-role key. */
export async function bookOf(
  userId: string,
): Promise<{ id: string; title: string; current_version_id: string } | null> {
  const rows = await rest<{ id: string; title: string; current_version_id: string }[]>(
    `brand_books?user_id=eq.${userId}&select=id,title,current_version_id&order=created_at.desc&limit=1`,
    { method: 'GET' },
  );
  return rows[0] ?? null;
}

/** A book's section jobs, read with the service-role key. */
export async function jobsOf(
  bookId: string,
): Promise<{ section_key: string; status: string; attempts: number; error: string | null }[]> {
  return rest(`brand_book_sections_jobs?book_id=eq.${bookId}&select=section_key,status,attempts,error`, {
    method: 'GET',
  });
}

/** A book's versions, oldest first, read with the service-role key. */
export async function versionsOf(
  bookId: string,
): Promise<{ id: string; source: string; sections: { key: string; title: string; blocks: unknown[] }[] }[]> {
  return rest(`brand_book_versions?book_id=eq.${bookId}&select=id,source,sections&order=created_at.asc`, {
    method: 'GET',
  });
}

/** How many brand AI calls the person's book made, as the gateway logged them (`book.<section>`). */
export async function bookCallsOf(userId: string): Promise<string[]> {
  const rows = await rest<{ purpose: string }[]>(
    `brand_ai_usage?user_id=eq.${userId}&purpose=like.book.*&select=purpose&order=created_at.asc`,
    { method: 'GET' },
  );
  return rows.map((row) => row.purpose);
}

/** The person's events of `kind`, read with the service-role key. */
export async function eventsOf(userId: string, kind: string): Promise<{ detail: Record<string, unknown> }[]> {
  return rest(`brand_events?user_id=eq.${userId}&kind=eq.${kind}&select=detail`, { method: 'GET' });
}

/** Saves an edit of the book as the person, through the database: `change` applied to each section. */
export async function editedVersion(client: SupabaseClient, bookId: string, sections: unknown[]): Promise<string> {
  return must(
    'brand_save_book_version',
    await client.rpc('brand_save_book_version', { book_id: bookId, sections }),
  ) as string;
}
