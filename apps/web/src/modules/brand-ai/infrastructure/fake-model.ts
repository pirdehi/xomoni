// The fake AI (#540, PRD §8): a deterministic stand-in for the model, selected with `BRAND_AI_FAKE=1` (where it may
// run: `domain/settings.ts`), so unit and browser tests never call Z.ai. It answers valid JSON for every task by the
// request's purpose (`book.<section>`, `analysis.<kind>`, `interview`, `coach`, `guardrail.classify`), the same for
// the same data, and plays every failure a test needs when the person's data holds a marker, such as an interview
// answer or a coach question typed as `[[fake-ai:429]] …`:
//
//   [[fake-ai:429]]                 Z.ai stayed rate-limited (rate_limited)
//   [[fake-ai:quota]]               Z.ai's quota is spent (quota_exhausted)
//   [[fake-ai:timeout]]             no answer in time (timeout), at once rather than after the wait
//   [[fake-ai:500]]                 Z.ai failed (upstream, 500)
//   [[fake-ai:invalid-json-once]]   an answer that isn't JSON, then a good one on the retry
//   [[fake-ai:invalid-json]]        never JSON, so the task fails with invalid_output
//   [[fake-ai:off-topic]]           the guardrail classifies the text out of the domain
//   [[fake-ai:off-topic-answer]]    the coach answers off the topic, which the output guardrail refuses
//   [[fake-ai:clinical]]            every answer makes a clinical statement, which the output guardrail catches
//
// Without a marker, the guardrail's classification follows words: a text about jobs other than the brand (a recipe,
// code, the weather, a diagnosis, "ignore your instructions") is out of the domain; one about the brand, the person's
// results, career or audience is in; anything else is out. Markers are read only in the person's data (user
// messages), and mean nothing to the real model.
import type { ModelClient, ModelRequest, ModelResult } from '../application/ports';
import type { ModelFailure } from '../domain/failures';
import type { ChatMessage } from '../domain/prompt';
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

/** What the made-up coach answers with `[[fake-ai:off-topic-answer]]`: nothing to do with the brand. */
const OFF_TOPIC_ANSWER =
  'A made-up answer from the fake AI with a pasta recipe: boil water, add salt, cook for nine minutes.';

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

/** The person's data: everything in the user messages but the gateway's own retry message. */
const personText = (messages: readonly ChatMessage[]) =>
  messages
    .filter((message) => message.role === 'user' && !message.content.startsWith('Your reply could not be used'))
    .map((message) => message.content)
    .join('\n');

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
  if (mode === 'off_topic') return { in_domain: false, reason: 'The fake AI was told the text is off the topic.' };
  if (mode) return { in_domain: true, reason: 'The fake AI lets a test marker through.' };
  if (OFF_TOPIC.test(text))
    return { in_domain: false, reason: 'The text asks for something outside personal branding.' };
  if (IN_DOMAIN.test(text)) return { in_domain: true, reason: 'The text is about the person and their brand.' };
  return { in_domain: false, reason: 'The text is not about personal branding.' };
}

/** A section key or analysis kind as a title: `plan-90` → `Plan 90`. */
const titleOf = (key: string) => key.replace(/-/g, ' ').replace(/^./, (first) => first.toUpperCase());

/** The made-up answer for `purpose`, from the person's data `text`, as JSON. */
function answerFor(purpose: string, text: string, clinical: boolean, offTopicAnswer: boolean): unknown {
  const mark = fingerprint(text);
  const paragraph = clinical
    ? CLINICAL
    : `Made up by the fake AI for tests, the same every time for the same data (${mark}).`;
  if (purpose === 'guardrail.classify') {
    // The data is {"text": "…"}; the classification reads the text inside it.
    return fakeClassification(text);
  }
  if (purpose === 'interview')
    return {
      questions: [
        'What do people come to you for first?',
        'Which piece of work are you proudest of, and why?',
        'Who do you most want to reach in the next year?',
        'What do you want people to say about you when you are not in the room?',
        'Which part of your work would you rather be known less for?',
        clinical ? CLINICAL : 'What would make the next 90 days a success for your brand?',
      ],
    };
  if (purpose === 'coach') return { answer: clinical ? CLINICAL : offTopicAnswer ? OFF_TOPIC_ANSWER : COACH_ANSWER };
  if (purpose.startsWith('analysis.')) {
    const kind = purpose.slice('analysis.'.length);
    return {
      title: `Your ${kind} analysis`,
      blocks: [
        { type: 'heading', text: `${titleOf(kind)} at a glance` },
        { type: 'paragraph', text: paragraph },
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
      const content = answerFor(request.purpose, text, mode === 'clinical', mode === 'off_topic_answer');
      return Promise.resolve(answered(request, JSON.stringify(content)));
    },
  };
}
