// Answers to the five tests (#617, ADR-0060): what each kind of question stores under the contract's keys, whether an
// answer fits, whether it counts as given, and how far a person is at each level. The database checks every answer the
// same way before it stores it (`brand_v2_checked_answer`, called by the answers' trigger, with these codes as its
// hints), and finishes a level only when `brand_v2_done` holds for every key; this is the same rule for the server and
// the pages, which say what is wrong before anything is sent. It reads the test as a person sees it
// (`PublicInstrumentV2`), which has every key, level, scale, option, pile and rank count, but no scoring key. Pure.
//
// | Key | Value |
// | --- | --- |
// | a Likert item | a point of the scale, or `"unknown"` where the part has a can't-say label; with columns, `{ column: point }` |
// | a choice item | 1 to `pick.max` distinct option keys |
// | a forced-choice block | `{ most?, least? }`, two different statements of the block |
// | a card | its pile's key; a pile with a `maxShare` holds at most that share of the cards asked |
// | a cards part (its ranking) | `{ order, notes? }`: cards from the ranked piles, at most the level's count; notes where the part has them |
// | a slider | `{ value, importance? }` |
// | a written prompt | `{ text }` (stored with `private` as the prompt says), or `{ skipped: true }` when skippable |
// | a gated section | `{ optIn: true, adult: true, confirmed }` with every confirmation, or `{ optIn: false }` |
// | its mood checks | a point of the mood's scale: before needs the opt-in, after needs before |
import type { Level, PublicInstrumentV2, PublicPart, PublicSimplePart } from './instrument-v2';
import { charCount } from './text';

/** Any JSON value, as an answer is stored (`brand_test_answers.value`). */
export type JsonValue = string | number | boolean | null | readonly JsonValue[] | { readonly [key: string]: JsonValue };

/** A test's answers so far, by key. */
export type AnswersV2 = Readonly<Record<string, JsonValue>>;

/** The can't-say answer to a Likert item whose part has an `unknownLabel`. */
export const UNKNOWN = 'unknown';

/** Why an answer doesn't fit its question: the database's hint for it. */
export type AnswerV2Problem =
  | 'unknown_item'
  | 'not_this_level'
  | 'bad_shape'
  | 'not_on_scale'
  | 'not_text'
  | 'blank'
  | 'too_long'
  | 'not_an_option'
  | 'repeated_option'
  | 'no_option'
  | 'too_many_options'
  | 'same_most_least'
  | 'pile_full'
  | 'not_ranked_pile'
  | 'too_many_ranked'
  | 'not_skippable'
  | 'gate_closed'
  | 'gate_unconfirmed'
  | 'gate_has_answers';

/** What each problem means, in words a person can act on. */
export const ANSWER_V2_PROBLEMS: Readonly<Record<AnswerV2Problem, string>> = {
  unknown_item: 'This test has no such question.',
  not_this_level: 'This question is part of the advanced level.',
  bad_shape: 'That answer doesn’t fit this question.',
  not_on_scale: 'Choose one point of the scale.',
  not_text: 'Write your answer as text.',
  blank: 'Write something here, or skip it.',
  too_long: 'That answer is too long.',
  not_an_option: 'Choose one of the options.',
  repeated_option: 'Choose each option once.',
  no_option: 'Choose at least one option.',
  too_many_options: 'You’ve chosen more options than this question takes.',
  same_most_least: 'One statement can’t be both most and least like you.',
  pile_full: 'That pile is full. Move a card out of it first.',
  not_ranked_pile: 'Rank only cards from the piles shown.',
  too_many_ranked: 'You’ve ranked more cards than this step takes.',
  not_skippable: 'This question can’t be skipped.',
  gate_closed: 'Open this section first.',
  gate_unconfirmed: 'Tick every box to open this section.',
  gate_has_answers: 'Clear your answers in this section before you leave it.',
};

/** Whether `value` is one of the problem codes. */
export function isAnswerV2Problem(value: unknown): value is AnswerV2Problem {
  return typeof value === 'string' && Object.hasOwn(ANSWER_V2_PROBLEMS, value);
}

/** A gated section as a person sees it. */
export type GatedPart = Extract<PublicPart, { kind: 'gated' }>;

/** A part of one kind. */
export type PartOf<K extends PublicSimplePart['kind']> = Extract<PublicSimplePart, { kind: K }>;

/** Where an answer key is in a test. */
export type Located =
  | {
      readonly role: 'item';
      readonly part: PublicSimplePart;
      /** The item, block or card. */
      readonly key: string;
      readonly level: Level;
      readonly gated: GatedPart | null;
    }
  | { readonly role: 'rank'; readonly part: PartOf<'cards'>; readonly level: Level; readonly gated: GatedPart | null }
  | { readonly role: 'gate' | 'mood-before' | 'mood-after'; readonly gated: GatedPart };

/** Whether something at level `own` is asked at `level`: advanced asks everything, basic only what is basic. */
export function askedAt(own: Level, level: Level): boolean {
  return level === 'advanced' || own === 'basic';
}

/** The questions of a simple part: its items, blocks or cards, each with its key and level. */
export function entriesOf(part: PublicSimplePart): readonly { readonly key: string; readonly level: Level }[] {
  switch (part.kind) {
    case 'forced-choice':
      return part.blocks;
    case 'cards':
      return part.cards;
    default:
      return part.items;
  }
}

/** How many cards a cards part ranks at `level` (0 when it doesn't rank there). */
export function rankCount(part: PartOf<'cards'>, level: Level): number {
  if (!part.rank) return 0;
  return level === 'advanced' ? part.rank.advanced : (part.rank.basic ?? 0);
}

/** The keys one simple part asks at `level`, in order: its questions', and its ranking's when it ranks there. */
function simpleKeys(part: PublicSimplePart, level: Level): string[] {
  const keys = entriesOf(part)
    .filter((entry) => askedAt(entry.level, level))
    .map((entry) => entry.key);
  if (part.kind === 'cards' && part.rank && keys.length > 0 && rankCount(part, level) > 0) keys.push(part.key);
  return keys;
}

/**
 * Every key a person answers at `level`, in the order asked (instrument-v2.ts's `levelKeys`, for the test as a person
 * sees it): a gated section's own key (its opt-in), its mood before, its parts' keys and its mood after. Rater forms are
 * other people's (#619).
 */
export function levelKeysV2(test: PublicInstrumentV2, level: Level): string[] {
  const keys: string[] = [];
  for (const part of test.parts) {
    if (part.kind === 'rater-form' || !askedAt(part.level, level)) continue;
    if (part.kind === 'gated') {
      keys.push(
        part.key,
        part.mood.before.key,
        ...part.parts.flatMap((p) => simpleKeys(p, level)),
        part.mood.after.key,
      );
      continue;
    }
    keys.push(...simpleKeys(part, level));
  }
  return keys;
}

/** Where `key` is in `test`, or null when it is none of the person's keys. */
export function locateKey(test: PublicInstrumentV2, key: string): Located | null {
  const inSimple = (part: PublicSimplePart, gated: GatedPart | null): Located | null => {
    if (part.kind === 'cards' && part.rank && part.key === key) return { role: 'rank', part, level: part.level, gated };
    const entry = entriesOf(part).find((candidate) => candidate.key === key);
    return entry ? { role: 'item', part, key, level: part.level, gated } : null;
  };
  for (const part of test.parts) {
    if (part.kind === 'rater-form') continue;
    if (part.kind === 'gated') {
      if (part.key === key) return { role: 'gate', gated: part };
      if (part.mood.before.key === key) return { role: 'mood-before', gated: part };
      if (part.mood.after.key === key) return { role: 'mood-after', gated: part };
      for (const inner of part.parts) {
        const found = inSimple(inner, part);
        if (found) return found;
      }
      continue;
    }
    const found = inSimple(part, null);
    if (found) return found;
  }
  return null;
}

const isRecord = (value: unknown): value is Readonly<Record<string, JsonValue>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether `value`'s keys are among `allowed` (and it is an object). */
const keysWithin = (value: Readonly<Record<string, JsonValue>>, allowed: readonly string[]) =>
  Object.keys(value).every((k) => allowed.includes(k));

/** Whether `value` is a whole point from `min` to `max`, or can't-say when allowed. */
export function onScale(value: unknown, scale: { min: number; max: number }, unknownAllowed = false): boolean {
  if (unknownAllowed && value === UNKNOWN) return true;
  return typeof value === 'number' && Number.isInteger(value) && value >= scale.min && value <= scale.max;
}

/** How many cards of `part` are asked at `level`. */
function cardsAsked(part: PartOf<'cards'>, level: Level): number {
  return part.cards.filter((card) => askedAt(card.level, level)).length;
}

/** The most cards pile `pileKey` holds at `level`, or null when it has no limit. */
export function pileCapacity(part: PartOf<'cards'>, level: Level, pileKey: string): number | null {
  const pile = part.piles.find((p) => p.key === pileKey);
  if (pile?.maxShare === undefined) return null;
  return Math.max(1, Math.floor(pile.maxShare * cardsAsked(part, level)));
}

/** The cards of `part` asked at `level` that are in one of the ranked piles now, in the cards' order. */
export function rankableCards(part: PartOf<'cards'>, level: Level, answers: AnswersV2): string[] {
  const from = part.rank?.from ?? [];
  return part.cards
    .filter((card) => askedAt(card.level, level))
    .map((card) => card.key)
    .filter((key) => {
      const pile = answers[key];
      return typeof pile === 'string' && from.includes(pile);
    });
}

/** Whether `part` takes notes on its ranked cards at `level`. */
export function notesAt(part: PartOf<'cards'>, level: Level): boolean {
  return part.note !== undefined && askedAt(part.note.level, level);
}

/** A written answer's problem. */
function writtenProblem(item: PartOf<'written'>['items'][number], value: JsonValue): AnswerV2Problem | null {
  if (!isRecord(value)) return 'bad_shape';
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === 'skipped') {
    if (value.skipped !== true) return 'bad_shape';
    return item.skippable ? null : 'not_skippable';
  }
  if (!('text' in value) || !keysWithin(value, ['text', 'private'])) return 'bad_shape';
  if (typeof value.text !== 'string') return 'not_text';
  if (value.text.trim() === '') return 'blank';
  return charCount(value.text) > item.maxLength ? 'too_long' : null;
}

/** A ranking's problem. */
function rankProblem(
  part: PartOf<'cards'>,
  level: Level,
  value: JsonValue,
  answers: AnswersV2,
): AnswerV2Problem | null {
  if (!isRecord(value) || !('order' in value) || !keysWithin(value, ['order', 'notes']) || !Array.isArray(value.order))
    return 'bad_shape';
  if ('notes' in value && (!notesAt(part, level) || !isRecord(value.notes))) return 'bad_shape';
  const order: readonly JsonValue[] = value.order;
  if (order.length === 0) return 'no_option';
  const asked = part.cards.filter((card) => askedAt(card.level, level)).map((card) => card.key);
  const cards = order.filter((key): key is string => typeof key === 'string');
  if (cards.length !== order.length || cards.some((key) => !asked.includes(key))) return 'not_an_option';
  if (new Set(cards).size !== cards.length) return 'repeated_option';
  const from = part.rank?.from ?? [];
  if (
    cards.some((key) => {
      const pile = answers[key];
      return typeof pile !== 'string' || !from.includes(pile);
    })
  )
    return 'not_ranked_pile';
  if (order.length > rankCount(part, level)) return 'too_many_ranked';
  if (isRecord(value.notes)) {
    const notes = Object.entries(value.notes);
    if (notes.some(([key]) => !cards.includes(key))) return 'not_an_option';
    const texts = notes.map(([, note]) => note).filter((note): note is string => typeof note === 'string');
    if (texts.length !== notes.length) return 'not_text';
    if (texts.some((note) => note.trim() === '')) return 'blank';
    if (texts.some((note) => charCount(note) > (part.note?.maxLength ?? 0))) return 'too_long';
  }
  return null;
}

/** A question's problem, `key` being one of `part`'s questions. */
function itemProblem(
  part: PublicSimplePart,
  key: string,
  level: Level,
  value: JsonValue,
  answers: AnswersV2,
): AnswerV2Problem | null {
  switch (part.kind) {
    case 'likert': {
      const unknown = part.unknownLabel !== undefined;
      if (part.columns) {
        if (!isRecord(value) || Object.keys(value).length === 0) return 'bad_shape';
        const columns = part.columns.map((c) => c.key);
        if (!keysWithin(value, columns)) return 'bad_shape';
        return Object.values(value).every((point) => onScale(point, part.scale, unknown)) ? null : 'not_on_scale';
      }
      return onScale(value, part.scale, unknown) ? null : 'not_on_scale';
    }
    case 'choice': {
      const item = part.items.find((candidate) => candidate.key === key);
      const options = (item?.options ?? part.options ?? []).map((o) => o.key);
      if (!Array.isArray(value)) return 'not_an_option';
      const picked: readonly JsonValue[] = value;
      if (picked.length === 0) return 'no_option';
      if (picked.some((o) => typeof o !== 'string' || !options.includes(o))) return 'not_an_option';
      if (new Set(picked).size !== picked.length) return 'repeated_option';
      return picked.length > (item?.pick.max ?? 1) ? 'too_many_options' : null;
    }
    case 'forced-choice': {
      if (!isRecord(value) || Object.keys(value).length === 0 || !keysWithin(value, ['most', 'least']))
        return 'bad_shape';
      const statements = (part.blocks.find((b) => b.key === key)?.statements ?? []).map((s) => s.key);
      if (Object.values(value).some((s) => typeof s !== 'string' || !statements.includes(s))) return 'not_an_option';
      return value.most !== undefined && value.most === value.least ? 'same_most_least' : null;
    }
    case 'cards': {
      if (typeof value !== 'string' || !part.piles.some((p) => p.key === value)) return 'not_an_option';
      const capacity = pileCapacity(part, level, value);
      if (capacity === null) return null;
      const others = part.cards.filter((card) => card.key !== key && answers[card.key] === value).length;
      return others + 1 > capacity ? 'pile_full' : null;
    }
    case 'sliders': {
      const allowed = part.importance ? ['value', 'importance'] : ['value'];
      if (!isRecord(value) || !('value' in value) || !keysWithin(value, allowed)) return 'bad_shape';
      if (!onScale(value.value, part.scale)) return 'not_on_scale';
      if ('importance' in value && !onScale(value.importance, { min: 1, max: part.importance?.max ?? 0 }))
        return 'not_on_scale';
      return null;
    }
    case 'written': {
      const item = part.items.find((candidate) => candidate.key === key);
      return item ? writtenProblem(item, value) : 'unknown_item';
    }
  }
}

/** Whether a gated section is open: its opt-in given and, when `needMood`, its mood check before. */
export function gateOpen(gated: GatedPart, answers: AnswersV2, needMood: boolean): boolean {
  const gate = answers[gated.key];
  return isRecord(gate) && gate.optIn === true && (!needMood || answers[gated.mood.before.key] !== undefined);
}

/** Whether the person left a gated section (`{ optIn: false }`). */
export function gateDeclined(gated: GatedPart, answers: AnswersV2): boolean {
  const gate = answers[gated.key];
  return isRecord(gate) && gate.optIn === false;
}

/** The opt-in's problem. */
function gateProblem(gated: GatedPart, value: JsonValue, answers: AnswersV2): AnswerV2Problem | null {
  if (!isRecord(value) || typeof value.optIn !== 'boolean' || !keysWithin(value, ['optIn', 'adult', 'confirmed']))
    return 'bad_shape';
  if (!value.optIn) {
    const inside = [
      gated.mood.before.key,
      ...gated.parts.flatMap((p) => simpleKeys(p, 'advanced')),
      gated.mood.after.key,
    ];
    return inside.some((k) => answers[k] !== undefined) ? 'gate_has_answers' : null;
  }
  const wanted = gated.gate.confirm.map((c) => c.key);
  const confirmed = value.confirmed;
  if (value.adult !== true || !Array.isArray(confirmed)) return 'gate_unconfirmed';
  const given: readonly JsonValue[] = confirmed;
  if (given.length !== wanted.length || !wanted.every((k) => given.includes(k))) return 'gate_unconfirmed';
  return null;
}

/**
 * The problem with `value` as the answer under `key` in a take at `level` whose other answers are `answers`, or null
 * when it fits: the same order of checks as the database's.
 */
export function answerV2Problem(
  test: PublicInstrumentV2,
  level: Level,
  answers: AnswersV2,
  key: string,
  value: JsonValue,
): AnswerV2Problem | null {
  if (!levelKeysV2(test, level).includes(key))
    return levelKeysV2(test, 'advanced').includes(key) ? 'not_this_level' : 'unknown_item';
  const found = locateKey(test, key);
  if (!found) return 'unknown_item';
  const others = Object.fromEntries(Object.entries(answers).filter(([k]) => k !== key));
  switch (found.role) {
    case 'gate':
      return gateProblem(found.gated, value, others);
    case 'mood-before':
    case 'mood-after':
      if (!gateOpen(found.gated, others, found.role === 'mood-after')) return 'gate_closed';
      return onScale(value, found.gated.mood.scale) ? null : 'not_on_scale';
    case 'rank':
      if (found.gated && !gateOpen(found.gated, others, true)) return 'gate_closed';
      return rankProblem(found.part, level, value, others);
    case 'item':
      if (found.gated && !gateOpen(found.gated, others, true)) return 'gate_closed';
      return itemProblem(found.part, key, level, value, others);
  }
}

/**
 * Whether the answer under `key` counts as given at `level` (the database's `brand_v2_done`): a Likert item's every
 * column, a choice's least pick (an optional one may stay empty), a block's most and least, a slider's value and its
 * importance where asked, a ranking of as many cards as the level ranks and the ranked piles hold, a prompt answered or
 * skipped; everything inside a gated section once the person left it.
 */
export function isDoneV2(test: PublicInstrumentV2, level: Level, answers: AnswersV2, key: string): boolean {
  const found = locateKey(test, key);
  if (!found) return false;
  const gated = found.role === 'gate' ? null : found.gated;
  if (gated && gateDeclined(gated, answers)) return true;
  const value = answers[key];
  if (found.role === 'rank') {
    const wanted = Math.min(rankCount(found.part, level), rankableCards(found.part, level, answers).length);
    const order = isRecord(value) && Array.isArray(value.order) ? value.order.length : 0;
    return wanted === 0 || order >= wanted;
  }
  if (found.role === 'item' && found.part.kind === 'choice') {
    const item = found.part.items.find((candidate) => candidate.key === key);
    if (value === undefined) return item ? !item.required : false;
    return Array.isArray(value) && value.length >= (item?.pick.min ?? 1);
  }
  if (value === undefined) return false;
  if (found.role !== 'item') return true;
  const { part } = found;
  switch (part.kind) {
    case 'likert':
      return !part.columns || (isRecord(value) && part.columns.every((c) => value[c.key] !== undefined));
    case 'forced-choice':
      return isRecord(value) && value.most !== undefined && value.least !== undefined;
    case 'sliders':
      return isRecord(value) && value.value !== undefined && (!part.importance || value.importance !== undefined);
    default:
      return true;
  }
}

/** How far a take is at one level. */
export interface LevelProgress {
  /** Questions answered (or skipped, or left with their section). */
  readonly done: number;
  readonly total: number;
  readonly complete: boolean;
  /** The first key not done, in the order asked, or null. */
  readonly next: string | null;
}

/** How far `answers` go at `level`. */
export function progressV2(test: PublicInstrumentV2, level: Level, answers: AnswersV2): LevelProgress {
  const keys = levelKeysV2(test, level);
  const open = keys.filter((key) => !isDoneV2(test, level, answers, key));
  return { done: keys.length - open.length, total: keys.length, complete: open.length === 0, next: open[0] ?? null };
}

/**
 * Whether the mood check calls for the support card (#617, #622): the mood after is at or below the section's low
 * mark, or it fell by two points or more since before. Null moods (not given) call for nothing.
 */
export function needsSupport(gated: GatedPart, answers: AnswersV2): boolean {
  const before = answers[gated.mood.before.key];
  const after = answers[gated.mood.after.key];
  if (typeof after !== 'number') return false;
  if (after <= gated.mood.lowAt) return true;
  return typeof before === 'number' && before - after >= 2;
}

/** The simple parts a person answers at `level`, in order, each with its gated section around it (or null). */
export function partsAt(
  test: PublicInstrumentV2,
  level: Level,
): { readonly part: PublicSimplePart | GatedPart; readonly gated: GatedPart | null }[] {
  const shown: { part: PublicSimplePart | GatedPart; gated: GatedPart | null }[] = [];
  for (const part of test.parts) {
    if (part.kind === 'rater-form' || !askedAt(part.level, level)) continue;
    if (part.kind === 'gated') {
      shown.push({ part, gated: null });
      continue;
    }
    if (simpleKeys(part, level).length > 0) shown.push({ part, gated: null });
  }
  return shown;
}
