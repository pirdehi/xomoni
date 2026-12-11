import { describe, expect, it } from 'vitest';
import fixture from '@test/fixtures/brand-rater-form.json';
import {
  MAX_RATER_ANSWERS_BYTES,
  NAME_PLACEHOLDER,
  RATER_ANSWER_MESSAGES,
  RATER_FORM_KEY,
  type RaterForm,
  checkRaterForm,
  isAnswered,
  raterAnswerProblems,
  raterFormSchema,
  withName,
} from './rater-form';

/** The synthetic form, checked. */
function form(): RaterForm {
  const check = checkRaterForm(fixture);
  if (!check.ok) throw new Error(check.problems.join('\n'));
  return check.form;
}

/** A copy of the fixture with `change` applied to it. */
function changed(change: (copy: Record<string, unknown> & { questions: Record<string, unknown>[] }) => void) {
  const copy = structuredClone(fixture) as unknown as Record<string, unknown> & {
    questions: Record<string, unknown>[];
  };
  change(copy);
  return copy;
}

/** Answers that fit the synthetic form. */
const GOOD = {
  circle: 'desk',
  years: 'long',
  closeness: 4,
  words: ['amber', 'cedar'],
  marks: { glow: 5, hum: null },
  moment: 'A synthetic moment.',
};

describe('the rater form’s shape (#619)', () => {
  it('takes the synthetic form, with its key and the name placeholder', () => {
    expect(form().key).toBe(RATER_FORM_KEY);
    expect(form().title).toContain(NAME_PLACEHOLDER);
    expect(raterFormSchema.safeParse(fixture).success).toBe(true);
    expect(MAX_RATER_ANSWERS_BYTES).toBe(16_000);
  });

  it.each([
    [
      'a choice of one option',
      (f: ReturnType<typeof changed>) => {
        f.questions[0] = { ...f.questions[0], options: [{ key: 'only', label: 'Only' }] };
      },
    ],
    [
      'two questions with one key',
      (f: ReturnType<typeof changed>) => {
        f.questions[1] = { ...f.questions[1], key: 'circle' };
      },
    ],
    [
      'two relationship groups',
      (f: ReturnType<typeof changed>) => {
        f.questions[1] = { ...f.questions[1], group: true };
      },
    ],
    [
      'a label missing from a scale',
      (f: ReturnType<typeof changed>) => {
        f.questions[2] = { ...f.questions[2], scale: { min: 1, max: 5, labels: ['One', 'Two'] } };
      },
    ],
    [
      'a pick of more than its options',
      (f: ReturnType<typeof changed>) => {
        f.questions[3] = { ...f.questions[3], max: 9 };
      },
    ],
    [
      'a field it doesn’t know',
      (f: ReturnType<typeof changed>) => {
        f.score = 'secret';
      },
    ],
    [
      'an unknown kind',
      (f: ReturnType<typeof changed>) => {
        f.questions[5] = { ...f.questions[5], kind: 'essay' };
      },
    ],
    [
      'an anchor off the scale',
      (f: ReturnType<typeof changed>) => {
        f.questions[4] = { ...f.questions[4], scale: { min: 1, max: 7, anchors: { '9': 'Nine' } } };
      },
    ],
    [
      'a scale that doesn’t go up',
      (f: ReturnType<typeof changed>) => {
        f.questions[2] = { ...f.questions[2], scale: { min: 5, max: 5 } };
      },
    ],
    [
      'a blank title',
      (f: ReturnType<typeof changed>) => {
        f.title = '   ';
      },
    ],
    [
      'an option key with capitals',
      (f: ReturnType<typeof changed>) => {
        f.questions[1] = {
          ...f.questions[1],
          options: [
            { key: 'Short', label: 'A' },
            { key: 'long', label: 'B' },
          ],
        };
      },
    ],
  ])('refuses %s, with where', (_name, change) => {
    const check = checkRaterForm(changed(change));
    expect(check.ok).toBe(false);
    if (!check.ok) expect(check.problems.length).toBeGreaterThan(0);
  });

  it('puts the chosen name in every placeholder', () => {
    expect(withName('How do you see [name]? Is [name] kind?', 'Ada')).toBe('How do you see Ada? Is Ada kind?');
    expect(withName('No name here.', 'Ada')).toBe('No name here.');
  });
});

describe('raterAnswerProblems (#619)', () => {
  it('finds nothing wrong with answers that fit, optional ones left out', () => {
    expect(raterAnswerProblems(form(), GOOD)).toEqual({});
    expect(raterAnswerProblems(form(), { ...GOOD, extra: 'More, synthetic.' })).toEqual({});
    expect(raterAnswerProblems(form(), { ...GOOD, extra: null })).toEqual({});
  });

  it('refuses what isn’t an object of answers', () => {
    for (const value of [null, 'text', [], 3])
      expect(raterAnswerProblems(form(), value)).toEqual({ answers: 'invalid' });
  });

  it('names an unknown question and every required one left out', () => {
    const { moment: _moment, circle: _circle, ...rest } = GOOD;
    expect(raterAnswerProblems(form(), { ...rest, score: 9 })).toEqual({
      score: 'unknown',
      circle: 'required',
      moment: 'required',
    });
  });

  it('takes a choice only among its options, and a scale only as a whole point on it', () => {
    expect(raterAnswerProblems(form(), { ...GOOD, circle: 'nowhere' })).toEqual({ circle: 'invalid' });
    expect(raterAnswerProblems(form(), { ...GOOD, circle: 1 })).toEqual({ circle: 'invalid' });
    for (const closeness of [0, 6, 2.5, '3'])
      expect(raterAnswerProblems(form(), { ...GOOD, closeness })).toEqual({ closeness: 'invalid' });
  });

  it('takes a pick of min to max different options', () => {
    for (const words of [
      ['amber'],
      ['amber', 'birch', 'cedar', 'delta'],
      ['amber', 'amber'],
      ['amber', 'zinc'],
      'amber',
      [1, 2],
    ])
      expect(raterAnswerProblems(form(), { ...GOOD, words }), JSON.stringify(words)).toEqual({ words: 'invalid' });
    expect(raterAnswerProblems(form(), { ...GOOD, words: ['amber', 'birch', 'cedar'] })).toEqual({});
  });

  it('takes a rating with every item on the scale, or can’t say where it is offered', () => {
    for (const marks of [{ glow: 5 }, { glow: 5, hum: 3, buzz: 2 }, { glow: 8, hum: 3 }, { glow: 5, hum: '3' }, [5, 3]])
      expect(raterAnswerProblems(form(), { ...GOOD, marks }), JSON.stringify(marks)).toEqual({ marks: 'invalid' });
    const strict = checkRaterForm(changed((f) => (f.questions[4] = { ...f.questions[4], allowUnknown: false })));
    if (!strict.ok) throw new Error('form');
    expect(raterAnswerProblems(strict.form, GOOD)).toEqual({ marks: 'invalid' });
  });

  it('counts a written answer in code points, and refuses a blank one or one too long', () => {
    expect(raterAnswerProblems(form(), { ...GOOD, moment: '😀'.repeat(300) })).toEqual({});
    expect(raterAnswerProblems(form(), { ...GOOD, moment: '😀'.repeat(301) })).toEqual({ moment: 'too_long' });
    expect(raterAnswerProblems(form(), { ...GOOD, moment: '   ' })).toEqual({ moment: 'blank' });
    expect(raterAnswerProblems(form(), { ...GOOD, moment: 42 })).toEqual({ moment: 'invalid' });
  });

  it('has words for every problem', () => {
    for (const problem of ['unknown', 'required', 'invalid', 'too_long', 'blank'] as const)
      expect(RATER_ANSWER_MESSAGES[problem]).toMatch(/\S/);
  });
});

describe('isAnswered (#619)', () => {
  it('is true only for an answer that fits its question', () => {
    const [circle, , , words, marks] = form().questions;
    if (!circle || !words || !marks) throw new Error('form');
    expect(isAnswered(circle, undefined)).toBe(false);
    expect(isAnswered(circle, 'desk')).toBe(true);
    expect(isAnswered(words, ['amber'])).toBe(false);
    expect(isAnswered(marks, { glow: 1 })).toBe(false);
    expect(isAnswered(marks, { glow: 1, hum: null })).toBe(true);
  });
});
