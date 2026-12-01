// One answer to one item of a test (#539). The database checks every answer the same way before it stores it
// (`brand_check_answer`, a trigger on `brand_test_answers`), so a test can only ever hold answers that fit its items;
// this is the same rule for the server and the pages, which say what is wrong before anything is sent. Pure.
import type { Instrument, LikertInstrument, PublicInstrument, Question } from './instrument';
import { charCount } from './text';

/** An answer as stored (`brand_test_answers.value`): a point of the scale, a text, an option, options, or a number. */
export type AnswerValue = number | string | readonly string[];

/** A test's answers so far, by item key. */
export type Answers = Readonly<Record<string, AnswerValue>>;

/** Why an answer doesn't fit its item. */
export type AnswerProblem =
  | 'unknown_item'
  | 'not_on_scale'
  | 'not_text'
  | 'blank'
  | 'too_long'
  | 'not_an_option'
  | 'repeated_option'
  | 'no_option'
  | 'not_a_number';

/** What each problem means, for the pages and for the seed tool's messages. */
export const ANSWER_PROBLEMS: Readonly<Record<AnswerProblem, string>> = {
  unknown_item: 'This test has no such question.',
  not_on_scale: 'Choose one point of the scale.',
  not_text: 'Write your answer as text.',
  blank: 'Write something here.',
  too_long: 'That answer is too long.',
  not_an_option: 'Choose one of the options.',
  repeated_option: 'Choose each option once.',
  no_option: 'Choose at least one option.',
  not_a_number: 'Enter a number.',
};

/**
 * A test whose answers can be checked: its whole definition, or what a person taking it sees (`brand_instrument`,
 * `brand_test_session`), which has every item and the scale but not the scoring key (#541).
 */
export type AnswerableInstrument = Instrument | PublicInstrument;

/** A point of a Likert scale, or the problem with `value`. */
function scaleProblem(scale: LikertInstrument['scale'], value: AnswerValue): AnswerProblem | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= scale.min && value <= scale.max
    ? null
    : 'not_on_scale';
}

/** The problem with `value` as an answer to the questionnaire's `item`, or null when it fits. */
function questionProblem(item: Question, value: AnswerValue): AnswerProblem | null {
  switch (item.type) {
    case 'text':
    case 'longtext':
      if (typeof value !== 'string') return 'not_text';
      if (value.trim() === '') return 'blank';
      return charCount(value) > (item.maxLength ?? 0) ? 'too_long' : null;
    case 'choice':
      return typeof value === 'string' && (item.options ?? []).includes(value) ? null : 'not_an_option';
    case 'multichoice': {
      if (!Array.isArray(value)) return 'not_an_option';
      const chosen: readonly unknown[] = value;
      if (chosen.length === 0) return 'no_option';
      if (chosen.some((option) => typeof option !== 'string' || !(item.options ?? []).includes(option)))
        return 'not_an_option';
      return new Set(chosen).size === chosen.length ? null : 'repeated_option';
    }
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? null : 'not_a_number';
  }
}

/** The problem with `value` as the answer to item `itemKey` of `instrument`, or null when it fits. */
export function answerProblem(
  instrument: AnswerableInstrument,
  itemKey: string,
  value: AnswerValue,
): AnswerProblem | null {
  if (instrument.kind === 'likert')
    return instrument.items.some((item) => item.key === itemKey)
      ? scaleProblem(instrument.scale, value)
      : 'unknown_item';
  const item = instrument.items.find((candidate) => candidate.key === itemKey);
  return item ? questionProblem(item, value) : 'unknown_item';
}
