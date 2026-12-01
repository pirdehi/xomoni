/**
 * The brand book's journey, seeded on the local stack as a person makes it (#545): signed in with their password, they
 * call the database's own functions and write only what they may type, so every stage, event and score is the
 * database's doing, as on xomoni.com. Only the tests' instruments, which nobody but the maintainer writes, are added
 * with the local stack's service-role key (a fixed development key, never a production secret), from the synthetic
 * seed in `test/fixtures/brand-seed`, and only when no active version of a test is there yet.
 */
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const api = () => process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321';

function key(name: 'SUPABASE_SERVICE_ROLE_KEY' | 'SUPABASE_PUBLISHABLE_KEY'): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; playwright.config.ts reads it from \`supabase status\`.`);
  return value;
}

/** A failed request to the local stack, with the database's code, such as `42501`. */
export class StackError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(
  route: string,
  init: { method: string; token: string; body?: unknown; prefer?: string; apikey?: string },
): Promise<T> {
  const response = await fetch(`${api()}${route}`, {
    method: init.method,
    headers: {
      apikey: init.apikey ?? key('SUPABASE_PUBLISHABLE_KEY'),
      Authorization: `Bearer ${init.token}`,
      'Content-Type': 'application/json',
      ...(init.prefer ? { Prefer: init.prefer } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const text = await response.text();
  if (!response.ok) {
    let code: string | undefined;
    try {
      code = (JSON.parse(text) as { code?: string }).code;
    } catch {
      code = undefined;
    }
    throw new StackError(response.status, code, `${init.method} ${route}: ${response.status} ${text}`);
  }
  return (text ? JSON.parse(text) : undefined) as T;
}

const asService = <T>(route: string, init: { method: string; body?: unknown; prefer?: string }) =>
  request<T>(route, { ...init, token: key('SUPABASE_SERVICE_ROLE_KEY'), apikey: key('SUPABASE_SERVICE_ROLE_KEY') });

/** The four tests, in the order a person takes them. */
export const TEST_KEYS = ['archetypes', 'big-five', 'values', 'professional'] as const;

const SEED = path.join(__dirname, '..', '..', 'test', 'fixtures', 'brand-seed', 'instruments');

/**
 * Makes sure each of the four tests has an active version on the local stack: the synthetic seed's, added when none is
 * there. A version people took is never changed, so another test run's instruments stay as they are.
 */
export async function ensureBrandInstruments(): Promise<void> {
  for (const file of readdirSync(SEED).filter((f) => f.endsWith('.json'))) {
    const definition = JSON.parse(readFileSync(path.join(SEED, file), 'utf8')) as {
      key: string;
      version: number;
      kind: string;
    };
    const active = await asService<unknown[]>(
      `/rest/v1/brand_instruments?key=eq.${encodeURIComponent(definition.key)}&active=is.true&select=id`,
      { method: 'GET' },
    );
    if (active.length > 0) continue;
    await asService('/rest/v1/brand_instruments?on_conflict=key,version', {
      method: 'POST',
      body: { key: definition.key, version: definition.version, kind: definition.kind, definition, active: true },
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
  }
}

/** Cloudflare's Turnstile test token, which its always-pass test secret (the local stack's) accepts. */
const TEST_CAPTCHA_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';

/** A person signed in to the local stack with their password, calling what the website calls for them. */
export class Person {
  private constructor(
    readonly id: string,
    readonly token: string,
  ) {}

  /**
   * Signs in with email and password, as the browser does, with the security check's token: the local stack checks it
   * with Cloudflare's test secret, which passes Cloudflare's test token.
   */
  static async signIn(email: string, password: string): Promise<Person> {
    const session = await request<{ access_token: string; user: { id: string } }>(
      '/auth/v1/token?grant_type=password',
      {
        method: 'POST',
        token: key('SUPABASE_PUBLISHABLE_KEY'),
        body: { email, password, gotrue_meta_security: { captcha_token: TEST_CAPTCHA_TOKEN } },
      },
    );
    return new Person(session.user.id, session.access_token);
  }

  /** Calls one of the database's functions as this person. */
  rpc<T = unknown>(fn: string, body: Record<string, unknown> = {}): Promise<T> {
    return request<T>(`/rest/v1/rpc/${fn}`, { method: 'POST', token: this.token, body });
  }

  /** Inserts rows the person may write (what they type), returning them when asked. */
  insert<T = unknown>(table: string, rows: unknown, returning = false): Promise<T> {
    return request<T>(`/rest/v1/${table}`, {
      method: 'POST',
      token: this.token,
      body: rows,
      prefer: returning ? 'return=representation' : 'return=minimal',
    });
  }
}

/** One item of a test as the person sees it (`brand_instrument`): its words and, for a questionnaire, its kind. */
interface Item {
  key: string;
  text: string;
  type?: string;
  options?: string[];
  maxLength?: number;
}

/** What the professional questionnaire's first answer says, so a test can look for it. */
export const PROFESSIONAL_ANSWER = 'Pastry chef in Lyon, teaching on Saturdays';

/** An answer for each item: points spread over the scale, or words, a choice or a number for a questionnaire. */
function answerFor(item: Item, index: number, scale: { min: number; max: number } | null): unknown {
  if (scale) return scale.min + ((index * 3 + 1) % (scale.max - scale.min + 1));
  switch (item.type) {
    case 'choice':
      return item.options?.[0] ?? 'Yes';
    case 'multichoice':
      return item.options?.slice(0, 2) ?? ['Yes'];
    case 'number':
      return 7;
    case 'longtext':
      return 'I bake for a living and teach on Saturdays.'.slice(0, item.maxLength ?? 2000);
    default:
      return index === 0 ? PROFESSIONAL_ANSWER.slice(0, item.maxLength ?? 500) : 'Teaching';
  }
}

/** Takes one test from start to finish; returns its session's id and its title as the person saw it. */
async function takeTest(person: Person, testKey: string): Promise<{ session: string; title: string }> {
  const instrument = await person.rpc<{
    kind: string;
    title: string;
    scale?: { min: number; max: number };
    items: Item[];
  }>('brand_instrument', { key: testKey });
  const session = await person.rpc<string>('brand_start_test', { key: testKey });
  const scale = instrument.kind === 'likert' && instrument.scale ? instrument.scale : null;
  await person.insert(
    'brand_test_answers',
    instrument.items.map((item, i) => ({ session_id: session, item_key: item.key, value: answerFor(item, i, scale) })),
  );
  await person.rpc('brand_complete_test', { session_id: session });
  return { session, title: instrument.title };
}

/** The words a seeded brand book's sections say, so a test can look for them. */
export const BOOK_WORDS = {
  cover: 'Grace Hopper, pastry chef',
  edited: 'Edited by the person: warmer words.',
  guardrails: 'Never promise a result you can’t bake.',
} as const;

const SECTION_KEYS = [
  'cover',
  'at-a-glance',
  'story',
  'primary-archetype',
  'secondary-archetype',
  'personality',
  'values',
  'strengths',
  'identity-prism',
  'audience',
  'positioning',
  'promise-proof',
  'pillars',
  'voice',
  'messages',
  'bios',
  'visual',
  'channels',
  'plan-90',
  'guardrails',
] as const;

/** One section in the blocks' shape, each kind of block somewhere in the book; `long` makes the story long. */
function sectionOf(sectionKey: string, index: number, opts: { edited: boolean; long: boolean }) {
  const blocks: Record<string, unknown>[] = [{ type: 'heading', text: `Part ${index + 1}` }];
  if (sectionKey === 'cover') blocks.push({ type: 'paragraph', text: BOOK_WORDS.cover });
  else if (sectionKey === 'story' && opts.long)
    blocks.push({ type: 'paragraph', text: 'Croissantsandmorecroissants'.repeat(70).slice(0, 1900) });
  else if (sectionKey === 'guardrails') blocks.push({ type: 'list', items: [BOOK_WORDS.guardrails, 'Be kind.'] });
  else if (sectionKey === 'visual')
    blocks.push({
      type: 'swatches',
      items: [
        { name: 'Flour', hex: '#F5F0E6' },
        { name: 'Crust', hex: '#8A4B1F' },
      ],
    });
  else if (sectionKey === 'at-a-glance')
    blocks.push({ type: 'pairs', items: [{ label: 'Archetype', value: 'The Sage' }] });
  else if (sectionKey === 'voice') blocks.push({ type: 'quote', text: 'Butter first.', by: 'Grace' });
  else blocks.push({ type: 'paragraph', text: `About ${sectionKey}.` });
  if (opts.edited && sectionKey === 'story') blocks.push({ type: 'paragraph', text: BOOK_WORDS.edited });
  return { key: sectionKey, title: `Section ${index + 1}`, blocks };
}

/** The analysis the seed saves for each kind, in blocks. */
export const ANALYSIS_WORDS = {
  archetype: 'You lead with knowledge, and teach what you know.',
  personality: 'Open to new recipes, and careful with each one.',
  professional: 'Ten years of pastry, five of teaching.',
} as const;

/** How far to take a seeded journey. */
export type SeedUntil = 'signed_up' | 'started' | 'tested' | 'book_edited';

/** What a seeded journey made: its tests' sessions and titles by key, and its book. */
export interface SeededJourney {
  person: Person;
  sessions: Partial<Record<(typeof TEST_KEYS)[number], string>>;
  titles: Partial<Record<(typeof TEST_KEYS)[number], string>>;
  bookId: string | null;
}

/**
 * Takes a person along the brand journey, as far as `until`, through the database's functions as the website would:
 * the start and consent, the four tests answered and finished, the interview, the three analyses, a book written
 * section by section, then edited, and three messages to the coach, one of them outside the brand domain.
 */
export async function seedBrandJourney(
  email: string,
  password: string,
  until: SeedUntil,
  opts: { longStory?: boolean } = {},
): Promise<SeededJourney> {
  const person = await Person.signIn(email, password);
  const journey: SeededJourney = { person, sessions: {}, titles: {}, bookId: null };
  if (until === 'signed_up') return journey;
  await person.rpc('brand_start', {
    goal: 'Be known for French pastry',
    role: 'Pastry chef',
    career_stage: 'Mid-career',
    consent_version: 'v1',
  });
  if (until === 'started') return journey;
  await ensureBrandInstruments();
  for (const testKey of TEST_KEYS) {
    const { session, title } = await takeTest(person, testKey);
    journey.sessions[testKey] = session;
    journey.titles[testKey] = title;
  }
  if (until === 'tested') return journey;

  // One message at a time, as the interview goes: rows written together would share their time.
  await person.insert('brand_interview_turns', { role: 'assistant', content: 'What do you bake best?' });
  await person.insert('brand_interview_turns', { role: 'user', content: 'Croissants, and I teach on Saturdays.' });
  await person.rpc('brand_record_event', { kind: 'interview_done' });
  for (const kind of ['archetype', 'personality', 'professional'] as const) {
    await person.rpc('brand_save_analysis', {
      kind,
      inputs: {},
      content: { title: `Your ${kind}`, blocks: [{ type: 'paragraph', text: ANALYSIS_WORDS[kind] }] },
      model: 'fake-brand-ai',
      prompt_version: 1,
    });
  }

  const [book] = await person.insert<{ id: string }[]>('brand_books', { title: 'Grace’s brand book' }, true);
  if (!book) throw new Error('brand_books: no row returned');
  journey.bookId = book.id;
  await person.rpc('brand_queue_book', { book_id: book.id });
  for (const [i, sectionKey] of SECTION_KEYS.entries()) {
    await person.rpc('brand_update_section_job', { book_id: book.id, section_key: sectionKey, status: 'running' });
    await person.rpc('brand_update_section_job', {
      book_id: book.id,
      section_key: sectionKey,
      status: 'done',
      section: sectionOf(sectionKey, i, { edited: false, long: opts.longStory ?? false }),
    });
  }
  await person.rpc('brand_finish_book', { book_id: book.id });
  await person.rpc('brand_save_book_version', {
    book_id: book.id,
    sections: SECTION_KEYS.map((k, i) => sectionOf(k, i, { edited: true, long: opts.longStory ?? false })),
  });

  for (const message of [
    { role: 'user', content: 'How do I sound warmer?', in_domain: true },
    { role: 'assistant', content: 'Tell one story a week.', in_domain: null },
    { role: 'user', content: 'What is the capital of France?', in_domain: false },
  ]) {
    await person.insert('brand_coach_messages', message);
  }
  return journey;
}

/** The audit log's lines one super-admin wrote, oldest first, read with the service-role key. */
export async function auditLinesOf(
  actorId: string,
): Promise<{ action: string; target: string | null; detail: Record<string, unknown> }[]> {
  return asService(`/rest/v1/admin_audit?actor=eq.${actorId}&select=action,target,detail&order=id.asc`, {
    method: 'GET',
  });
}
