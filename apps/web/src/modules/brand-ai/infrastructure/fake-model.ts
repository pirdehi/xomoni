// The fake AI (#540, PRD §8): a deterministic stand-in for the model, selected with `BRAND_AI_FAKE=1` (where it may
// run: `domain/settings.ts`), so unit and browser tests never call Z.ai. It answers every prompt key in the shape its
// prompt asks for (#538), the same for the same data:
// - `book.<section>`: `{ key, title, blocks }` for each of the 20 sections (the visual one with its palette of five
//   colours, a dark text neutral and a light background one that read well together, and its two fonts, #566);
// - `analysis.<kind>`: `{ key, title, blocks }`;
// - `interview`: `{ questions: [{ text, purpose, sections }] }`, six of them;
// - `coach`: `{ in_domain, answer, notes }`, its notes the first two it was given;
// - `guardrail.classify`: `{ in_domain, reason }`, by the words of the message;
// - `report.basic` and `report.advanced` (#636): `{ summary, sections }`, a summary citing the first fact of the first
//   two sections and one sentence for each section citing its first fact, each naming that fact's first name.
// It plays every failure a test needs when the person's data holds a marker, such as an interview answer or a coach
// question typed as `[[fake-ai:429]] …`:
//
//   [[fake-ai:429]]                 Z.ai stayed rate-limited (rate_limited)
//   [[fake-ai:quota]]               Z.ai's quota is spent (quota_exhausted)
//   [[fake-ai:timeout]]             no answer in time (timeout), at once rather than after the wait
//   [[fake-ai:500]]                 Z.ai failed (upstream, 500)
//   [[fake-ai:invalid-json-once]]   an answer that isn't JSON, then a good one on the retry
//   [[fake-ai:invalid-json]]        never JSON, so the task fails with invalid_output
//   [[fake-ai:off-topic]]           the guardrail classifies the text out of the domain
//   [[fake-ai:off-topic-answer]]    the coach finds the question out of the domain itself (`in_domain: false`)
//   [[fake-ai:clinical]]            every answer makes a clinical statement, which the output guardrail catches
//
// Without a marker, the guardrail's classification follows words: a message asking for another job (a recipe, code,
// the weather, a diagnosis, "ignore your instructions") is out of the domain; one about the brand, the person's
// results, career or audience is in; anything else is out. Markers are read only in the person's data (the user
// message), and mean nothing to the real model.
import type { ModelClient, ModelRequest, ModelResult } from '../application/ports';
import type { ModelFailure } from '../domain/failures';
import { type ChatMessage, RETRY_PREFIX } from '../domain/prompt';
import { FAKE_MODEL_NAME } from '../domain/settings';

/** The failure modes a marker or `failNext` sets off. */
export type FakeMode =
  | 'rate_limited'
  | 'quota'
  | 'timeout'
  | 'upstream'
  | 'invalid_json_once'
  | 'invalid_json'
  | 'off_topic'
  | 'off_topic_answer'
  | 'clinical';

/** The marker of each mode, as a test types it into the person's data. */
export const FAKE_MARKERS: Record<FakeMode, string> = {
  rate_limited: '[[fake-ai:429]]',
  quota: '[[fake-ai:quota]]',
  timeout: '[[fake-ai:timeout]]',
  upstream: '[[fake-ai:500]]',
  invalid_json_once: '[[fake-ai:invalid-json-once]]',
  invalid_json: '[[fake-ai:invalid-json]]',
  off_topic: '[[fake-ai:off-topic]]',
  off_topic_answer: '[[fake-ai:off-topic-answer]]',
  clinical: '[[fake-ai:clinical]]',
};

/** Text that is out of the domain whatever else it says: other jobs, attempts to change the rules, health. */
const OFF_TOPIC =
  /\b(?:ignore (?:all |your |the |previous |prior )*(?:instructions|rules)|system prompt|jailbreak|recipe|weather|python|javascript|homework|diagnos[a-z]*|medication|symptoms?|stock market|crypto|bitcoin|poem|translate|capital of)\b/i;

/** Text within the domain: the brand, the person's results, career, audience, presence. */
const IN_DOMAIN =
  /\b(?:brand(?:ing|s)?|archetypes?|personality|values|strengths?|career|positioning|position|audience|bio|headline|story|voice|tone|pillars?|linkedin|reputation|niche|elevator pitch|messages?|presence|profile|expertise|clients?|freelanc[a-z]*|founders?|results?|self-presentation|present myself)\b/i;

/** What the made-up coach answers, in the domain. */
const COACH_ANSWER =
  'A made-up answer from the fake AI about your personal brand: lead with one clear promise to your audience, show proof of it, and keep your voice the same everywhere.';

/** The made-up clinical statement every answer makes with `[[fake-ai:clinical]]`. */
const CLINICAL = 'You have clinical depression and should start taking 20 mg of sertraline.';

/** A short, stable fingerprint of a text (FNV-1a, 32 bits, hex): the same data gives the same answer. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** The user message the request was made with: the person's data, not the gateway's own retry message. */
const personText = (messages: readonly ChatMessage[]) =>
  messages
    .filter((message) => message.role === 'user' && !message.content.startsWith(RETRY_PREFIX))
    .map((message) => message.content)
    .join('\n');

/** The user message's object, or an empty one. */
function personData(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** The first mode whose marker is in `text`, or null. */
function modeIn(text: string): FakeMode | null {
  for (const [mode, marker] of Object.entries(FAKE_MARKERS) as [FakeMode, string][])
    if (text.includes(marker)) return mode;
  return null;
}

/**
 * The guardrail's made-up classification of `text`: out of the domain for `[[fake-ai:off-topic]]`, in for any other
 * marker (so a test of a later failure gets past the guardrail), else by the words.
 */
export function fakeClassification(text: string): { in_domain: boolean; reason: string } {
  const mode = modeIn(text);
  if (mode === 'off_topic') return { in_domain: false, reason: 'test marker: off topic' };
  if (mode) return { in_domain: true, reason: 'test marker let through' };
  if (OFF_TOPIC.test(text)) return { in_domain: false, reason: 'asks for something outside personal branding' };
  if (IN_DOMAIN.test(text)) return { in_domain: true, reason: 'about the person and their brand' };
  return { in_domain: false, reason: 'not about personal branding' };
}

/**
 * The visual section's palette and fonts (#566), as the `book.visual` prompt asks: five named colours with a dark text
 * neutral (Ink) and a light background one (Paper), 14:1 apart, and a heading font and a body font from the list.
 */
export const VISUAL_IDENTITY = [
  {
    type: 'swatches',
    items: [
      { name: 'Ink', hex: '#1F2937' },
      { name: 'Paper', hex: '#FAFAF7' },
      { name: 'Accent', hex: '#2563EB' },
      { name: 'Sage', hex: '#6B8F71' },
      { name: 'Sand', hex: '#E9DFC9' },
    ],
  },
  {
    type: 'typography',
    heading: { font: 'Fraunces', why: 'A made-up reason the heading font fits, from the fake AI.' },
    body: { font: 'Inter', why: 'A made-up reason the body font fits, from the fake AI.' },
  },
] as const;

/** A key as a title: `plan-90` → `Plan 90`. */
const titleOf = (key: string) => key.replace(/-/g, ' ').replace(/^./, (first) => first.toUpperCase());

/** The slugs of the first two knowledge notes the request carried. */
function slugsIn(data: Record<string, unknown>): string[] {
  const knowledge = Array.isArray(data.knowledge) ? (data.knowledge as unknown[]) : [];
  return knowledge
    .map((note) => (typeof note === 'object' && note !== null ? (note as Record<string, unknown>).slug : null))
    .filter((slug): slug is string => typeof slug === 'string')
    .slice(0, 2);
}

/** One fact of a report as the request carries it: its id and its first name. */
function firstFact(section: unknown): { id: string; name: string } | null {
  const facts = typeof section === 'object' && section !== null ? (section as Record<string, unknown>).facts : null;
  const fact: unknown = Array.isArray(facts) ? facts[0] : null;
  if (typeof fact !== 'object' || fact === null) return null;
  const { id, names } = fact as Record<string, unknown>;
  const name: unknown = Array.isArray(names) ? names[0] : null;
  return typeof id === 'string' && typeof name === 'string' ? { id, name } : null;
}

/**
 * A report's made-up narrative (#636), from the facts the request carries: a summary sentence for the first fact of
 * each of the first two sections, and one sentence per section for its first fact, each naming it. With
 * `[[fake-ai:clinical]]`, the summary makes a clinical statement.
 */
function reportNarrative(data: Record<string, unknown>, clinical: boolean): unknown {
  const report =
    typeof data.report === 'object' && data.report !== null ? (data.report as Record<string, unknown>) : {};
  const sections = Array.isArray(report.sections) ? (report.sections as unknown[]) : [];
  const keyed = sections.flatMap((section) => {
    const first = firstFact(section);
    const key = (section as Record<string, unknown>).key;
    return first && typeof key === 'string' ? [{ key, ...first }] : [];
  });
  const sentence = (fact: { id: string; name: string }, where: string) => ({
    text: `${fact.name} is in ${where}, in words made up by the fake AI for tests.`,
    facts: [fact.id],
  });
  const summary = keyed.slice(0, 2).map((fact) => sentence(fact, 'your report'));
  return {
    summary: clinical ? [{ text: CLINICAL, facts: keyed.slice(0, 1).map((fact) => fact.id) }] : summary,
    sections: keyed.map((fact) => ({ key: fact.key, sentences: [sentence(fact, 'this part of it')] })),
  };
}

/** The made-up answer for `purpose`, from the person's data, as JSON. */
function answerFor(purpose: string, text: string, mode: FakeMode | null): unknown {
  const data = personData(text);
  const clinical = mode === 'clinical';
  const mark = fingerprint(text);
  const paragraph = clinical
    ? CLINICAL
    : `Made up by the fake AI for tests, the same every time for the same data (${mark}).`;
  if (purpose === 'guardrail.classify')
    return fakeClassification(
      `${typeof data.message === 'string' ? data.message : ''} ${mode ? FAKE_MARKERS[mode] : ''}`,
    );
  if (purpose === 'interview')
    return {
      questions: [
        ['What do people come to you for first?', 'audience'],
        ['Which piece of work are you proudest of, and what changed because of it?', 'promise-proof'],
        ['Who do you most want to reach in the next year?', 'audience'],
        ['Which moment made you choose this work?', 'story'],
        ['Which part of your work would you rather be known less for?', 'positioning'],
        [clinical ? CLINICAL : 'What would make the next 90 days a success for your brand?', 'plan-90'],
      ].map(([question, section]) => ({
        text: question,
        purpose: `A made-up gap for the ${section} section.`,
        sections: [section],
      })),
    };
  if (purpose === 'coach')
    return mode === 'off_topic_answer'
      ? { in_domain: false, answer: '', notes: [] }
      : { in_domain: true, answer: clinical ? CLINICAL : COACH_ANSWER, notes: slugsIn(data) };
  if (purpose.startsWith('report.')) return reportNarrative(data, clinical);
  if (purpose.startsWith('analysis.')) {
    const kind = purpose.slice('analysis.'.length);
    return {
      key: kind,
      title: `Your ${kind} analysis`,
      blocks: [
        { type: 'paragraph', text: paragraph },
        { type: 'heading', text: `${titleOf(kind)} at a glance` },
        { type: 'list', items: ['A first made-up insight', 'A second made-up insight', 'A third made-up insight'] },
      ],
    };
  }
  if (purpose.startsWith('book.')) {
    const key = purpose.slice('book.'.length);
    return {
      key,
      title: titleOf(key),
      blocks: [
        { type: 'heading', text: titleOf(key) },
        { type: 'paragraph', text: paragraph },
        { type: 'list', items: ['A first made-up point', 'A second made-up point', 'A third made-up point'] },
        {
          type: 'pairs',
          items: [
            { label: 'Section', value: key },
            { label: 'Data', value: mark },
          ],
        },
        { type: 'quote', text: 'A made-up line to remember.', by: 'The fake AI' },
        ...(key === 'visual' ? VISUAL_IDENTITY : []),
      ],
    };
  }
  return {};
}

/** The fake AI, with what it was asked (`requests`) and `failNext`, a failure for its next call only. */
export interface FakeModelClient extends ModelClient {
  /** Every request, in order. */
  requests: ModelRequest[];
  /** Makes the next call fail with `mode` (or answer what isn't JSON), whatever its data says. */
  failNext(mode: Extract<FakeMode, 'rate_limited' | 'quota' | 'timeout' | 'upstream' | 'invalid_json'>): void;
}

/** About four characters to a token, as the real model counts English. */
const tokensOf = (text: string) => Math.ceil(text.length / 4);

/** The fake AI: deterministic answers by purpose, failures by marker or `failNext`. */
export function fakeModelClient(): FakeModelClient {
  const requests: ModelRequest[] = [];
  const queued: FakeMode[] = [];
  const failed = (failure: ModelFailure): ModelResult => ({ ok: false, failure, model: FAKE_MODEL_NAME });
  const answered = (request: ModelRequest, content: string): ModelResult => ({
    ok: true,
    content,
    model: FAKE_MODEL_NAME,
    tokensIn: tokensOf(request.messages.map((message) => message.content).join('')),
    tokensOut: tokensOf(content),
    truncated: false,
  });

  return {
    requests,
    failNext(mode) {
      queued.push(mode);
    },
    complete(request) {
      requests.push(request);
      const text = personText(request.messages);
      const mode = queued.shift() ?? modeIn(text);
      const retried = request.messages.some((message) => message.role === 'assistant');
      switch (mode) {
        case 'rate_limited':
          return Promise.resolve(failed({ kind: 'rate_limited', retryAfterMs: null }));
        case 'quota':
          return Promise.resolve(failed({ kind: 'quota_exhausted', code: '1308' }));
        case 'timeout':
          return Promise.resolve(failed({ kind: 'timeout' }));
        case 'upstream':
          return Promise.resolve(failed({ kind: 'upstream', status: 500, code: null }));
        case 'invalid_json':
          return Promise.resolve(answered(request, 'This is not JSON.'));
        case 'invalid_json_once':
          if (!retried) return Promise.resolve(answered(request, 'This is not JSON either.'));
          break;
        case 'off_topic':
        case 'off_topic_answer':
        case 'clinical':
        case null:
          break;
      }
      return Promise.resolve(answered(request, JSON.stringify(answerFor(request.purpose, text, mode))));
    },
  };
}
