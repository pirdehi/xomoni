import { describe, expect, it } from 'vitest';
import { ANSWER_PROBLEMS, answerProblem } from './answers';
import { instrumentSchema, publicInstrument } from './instrument';

const likert = instrumentSchema.parse({
  key: 'values',
  version: 1,
  kind: 'likert',
  title: 'Values',
  intro: 'Rate each.',
  scale: { min: 0, max: 4, labels: ['0', '1', '2', '3', '4'] },
  dimensions: [{ key: 'calm', name: 'Calm', description: 'Calm.' }],
  items: [{ key: 'v01', text: 'I like calm.', dimension: 'calm' }],
});

const questionnaire = instrumentSchema.parse({
  key: 'professional',
  version: 1,
  kind: 'questionnaire',
  title: 'Work',
  intro: 'About your work.',
  items: [
    { key: 'role', text: 'Role?', type: 'text', maxLength: 5 },
    { key: 'story', text: 'Story?', type: 'longtext' },
    { key: 'stage', text: 'Stage?', type: 'choice', options: ['Early', 'Late'] },
    { key: 'skills', text: 'Skills?', type: 'multichoice', options: ['Writing', 'Design', 'Code'] },
    { key: 'years', text: 'Years?', type: 'number' },
  ],
});

describe('answerProblem: a Likert item', () => {
  it('takes each whole point of the scale, its ends included', () => {
    for (const value of [0, 1, 2, 3, 4]) expect(answerProblem(likert, 'v01', value)).toBeNull();
  });

  it('refuses a point off the scale, a fraction, or anything but a number', () => {
    expect(answerProblem(likert, 'v01', -1)).toBe('not_on_scale');
    expect(answerProblem(likert, 'v01', 5)).toBe('not_on_scale');
    expect(answerProblem(likert, 'v01', 2.5)).toBe('not_on_scale');
    expect(answerProblem(likert, 'v01', Number.NaN)).toBe('not_on_scale');
    expect(answerProblem(likert, 'v01', '3')).toBe('not_on_scale');
    expect(answerProblem(likert, 'v01', ['3'])).toBe('not_on_scale');
  });

  it('refuses an item the test doesn’t have', () => {
    expect(answerProblem(likert, 'v02', 3)).toBe('unknown_item');
  });
});

describe('answerProblem: a questionnaire', () => {
  it('takes text up to the item’s maxLength, counted in characters', () => {
    expect(answerProblem(questionnaire, 'role', 'Chef')).toBeNull();
    expect(answerProblem(questionnaire, 'role', '🦉🦉🦉🦉🦉')).toBeNull();
    expect(answerProblem(questionnaire, 'role', 'Writer')).toBe('too_long');
    expect(answerProblem(questionnaire, 'story', 'x'.repeat(4000))).toBeNull();
    expect(answerProblem(questionnaire, 'story', 'x'.repeat(4001))).toBe('too_long');
  });

  it('refuses blank text and what isn’t text', () => {
    expect(answerProblem(questionnaire, 'role', '  ')).toBe('blank');
    expect(answerProblem(questionnaire, 'role', 3)).toBe('not_text');
    expect(answerProblem(questionnaire, 'story', ['a'])).toBe('not_text');
  });

  it('takes one of a choice’s options and nothing else', () => {
    expect(answerProblem(questionnaire, 'stage', 'Early')).toBeNull();
    expect(answerProblem(questionnaire, 'stage', 'early')).toBe('not_an_option');
    expect(answerProblem(questionnaire, 'stage', ['Early'])).toBe('not_an_option');
    expect(answerProblem(questionnaire, 'stage', 1)).toBe('not_an_option');
  });

  it('takes one or more different options of a multiple choice', () => {
    expect(answerProblem(questionnaire, 'skills', ['Code'])).toBeNull();
    expect(answerProblem(questionnaire, 'skills', ['Design', 'Writing', 'Code'])).toBeNull();
    expect(answerProblem(questionnaire, 'skills', [])).toBe('no_option');
    expect(answerProblem(questionnaire, 'skills', ['Code', 'Code'])).toBe('repeated_option');
    expect(answerProblem(questionnaire, 'skills', ['Code', 'Cooking'])).toBe('not_an_option');
    expect(answerProblem(questionnaire, 'skills', [1] as unknown as string[])).toBe('not_an_option');
    expect(answerProblem(questionnaire, 'skills', 'Code')).toBe('not_an_option');
  });

  it('takes any finite number', () => {
    expect(answerProblem(questionnaire, 'years', 0)).toBeNull();
    expect(answerProblem(questionnaire, 'years', 12.5)).toBeNull();
    expect(answerProblem(questionnaire, 'years', -3)).toBeNull();
    expect(answerProblem(questionnaire, 'years', Number.POSITIVE_INFINITY)).toBe('not_a_number');
    expect(answerProblem(questionnaire, 'years', Number.NaN)).toBe('not_a_number');
    expect(answerProblem(questionnaire, 'years', '12')).toBe('not_a_number');
  });

  it('refuses an item the questionnaire doesn’t have', () => {
    expect(answerProblem(questionnaire, 'salary', 'x')).toBe('unknown_item');
  });
});

describe('answerProblem: the test as a person sees it (#541)', () => {
  it('checks against the public instrument, which has no scoring key, exactly as against the whole one', () => {
    const seen = publicInstrument(likert);
    expect(answerProblem(seen, 'v01', 4)).toBeNull();
    expect(answerProblem(seen, 'v01', 5)).toBe('not_on_scale');
    expect(answerProblem(seen, 'v99', 1)).toBe('unknown_item');
    const asked = publicInstrument(questionnaire);
    expect(answerProblem(asked, 'role', 'Chef')).toBeNull();
    expect(answerProblem(asked, 'role', 'Head chef')).toBe('too_long');
    expect(answerProblem(asked, 'skills', [])).toBe('no_option');
  });
});

describe('ANSWER_PROBLEMS', () => {
  it('words every problem', () => {
    for (const message of Object.values(ANSWER_PROBLEMS)) expect(message).toMatch(/\.$/);
    expect(Object.keys(ANSWER_PROBLEMS)).toHaveLength(9);
  });
});
