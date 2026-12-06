import { describe, expect, it } from 'vitest';
import {
  INTERVIEW_LIMITS,
  type InterviewTurn,
  canRetakeInterview,
  checkAnswerText,
  finishOf,
  interviewPairs,
  interviewStatus,
  interviewView,
  latestFinished,
  questionsToStore,
  splitInterviews,
} from './interview';

/** A turn at minute `minute` of 1 December 2026. */
function turn(id: string, role: InterviewTurn['role'], content: string, minute: number): InterviewTurn {
  return { id, role, content, createdAt: `2026-12-01T10:${String(minute).padStart(2, '0')}:00.000000+00:00` };
}

/** Two questions answered, then a second interview of two questions with one answered. */
const TURNS: InterviewTurn[] = [
  turn('q1', 'assistant', 'What do people come to you for?', 0),
  turn('q2', 'assistant', 'Which work are you proudest of?', 1),
  turn('a1', 'user', 'Clear docs.', 2),
  turn('a2', 'user', 'The API guide.', 3),
  turn('r1', 'assistant', 'Who do you want to reach?', 10),
  turn('r2', 'assistant', 'Which moment made you choose this?', 11),
  turn('b1', 'user', 'Founders.', 12),
];

describe('the interview’s turns (#542)', () => {
  it('splits a person’s turns into interviews: questions, then their answers in order', () => {
    const [first, second, ...rest] = splitInterviews(TURNS);
    expect(rest).toEqual([]);
    expect(first).toMatchObject({ id: 'q1', startedAt: TURNS[0]?.createdAt });
    expect(first?.questions.map((q) => q.text)).toEqual([
      'What do people come to you for?',
      'Which work are you proudest of?',
    ]);
    expect(first?.answers.map((a) => a.text)).toEqual(['Clear docs.', 'The API guide.']);
    expect(second).toMatchObject({ id: 'r1' });
    expect(second?.answers.map((a) => a.id)).toEqual(['b1']);
  });

  it('puts turns in the order they were stored, whatever order they come in, a tie by id', () => {
    const shuffled = [...TURNS].reverse();
    expect(splitInterviews(shuffled)).toEqual(splitInterviews(TURNS));
    const tie = [turn('z', 'assistant', 'Second?', 0), turn('a', 'assistant', 'First?', 0)];
    expect(splitInterviews(tie)[0]?.questions.map((q) => q.text)).toEqual(['First?', 'Second?']);
  });

  it('has no interview without turns', () => {
    expect(splitInterviews([])).toEqual([]);
  });

  it('leaves out an answer with no question to answer, or before any question', () => {
    const [only] = splitInterviews([
      turn('x', 'user', 'Stray.', 0),
      turn('q', 'assistant', 'One?', 1),
      turn('a', 'user', 'One.', 2),
      turn('extra', 'user', 'Again.', 3),
    ]);
    expect(only?.answers.map((a) => a.id)).toEqual(['a']);
  });

  it('pairs each answered question with its answer, for the brand AI', () => {
    const [first, second] = splitInterviews(TURNS);
    expect(interviewPairs(first!)).toEqual([
      { question: 'What do people come to you for?', answer: 'Clear docs.' },
      { question: 'Which work are you proudest of?', answer: 'The API guide.' },
    ]);
    expect(interviewPairs(second!)).toEqual([{ question: 'Who do you want to reach?', answer: 'Founders.' }]);
  });
});

describe('where an interview is (#542)', () => {
  const [first, second] = splitInterviews(TURNS);
  const done = [{ interviewId: 'q1', at: '2026-12-01T10:04:00Z' }];

  it('is finished only once its finish event names it, answered or not', () => {
    expect(interviewStatus(first!, done)).toBe('finished');
    expect(finishOf(first!, done)).toEqual(done[0]);
    expect(interviewStatus(first!, [])).toBe('answered');
    expect(interviewStatus(second!, done)).toBe('in_progress');
    expect(finishOf(second!, done)).toBeNull();
  });

  it('finds the latest finished interview, or none', () => {
    expect(latestFinished([first!, second!], done)?.id).toBe('q1');
    expect(latestFinished([first!, second!], [...done, { interviewId: 'r1', at: 'x' }])?.id).toBe('r1');
    expect(latestFinished([first!, second!], [])).toBeNull();
    expect(latestFinished([], done)).toBeNull();
  });

  it('shows an interview as its words, its status and when it was finished', () => {
    expect(interviewView(first!, done)).toEqual({
      id: 'q1',
      startedAt: TURNS[0]?.createdAt,
      questions: ['What do people come to you for?', 'Which work are you proudest of?'],
      answers: ['Clear docs.', 'The API guide.'],
      status: 'finished',
      finishedAt: '2026-12-01T10:04:00Z',
    });
    expect(interviewView(second!, done)).toMatchObject({ status: 'in_progress', finishedAt: null });
  });
});

describe('retaking the interview (#542)', () => {
  const finished = {
    id: 'q1',
    startedAt: '2026-12-01T10:00:00.000000+00:00',
    questions: ['Q?'],
    answers: ['A.'],
    status: 'finished' as const,
    finishedAt: '2026-12-01T10:05:00Z',
  };

  it('is allowed once a test was finished after the interview began', () => {
    expect(canRetakeInterview(finished, ['2026-12-01T09:00:00Z', '2026-12-01T11:00:00Z'])).toBe(true);
    // The same moment in another time zone's notation is compared as a time, not as text.
    expect(canRetakeInterview(finished, ['2026-12-01T12:00:01+02:00'])).toBe(true);
  });

  it('isn’t, when every test was finished before it began, or none is known', () => {
    expect(canRetakeInterview(finished, ['2026-12-01T09:59:59Z', null])).toBe(false);
    expect(canRetakeInterview(finished, [])).toBe(false);
  });

  it('isn’t, while an interview is open or there is none', () => {
    expect(canRetakeInterview({ ...finished, status: 'answered' }, ['2026-12-02T00:00:00Z'])).toBe(false);
    expect(canRetakeInterview({ ...finished, status: 'in_progress' }, ['2026-12-02T00:00:00Z'])).toBe(false);
    expect(canRetakeInterview(null, ['2026-12-02T00:00:00Z'])).toBe(false);
  });
});

describe('an answer as typed (#542)', () => {
  it('is kept exactly as given, untrimmed, up to the limit in characters', () => {
    expect(checkAnswerText('  Clear docs.\n')).toEqual({ ok: true, text: '  Clear docs.\n' });
    expect(checkAnswerText('🦉'.repeat(INTERVIEW_LIMITS.answerChars))).toMatchObject({ ok: true });
    expect(checkAnswerText('<b>bold</b> is how I typed it')).toMatchObject({ ok: true });
  });

  it('refuses nothing written, too long, or not text', () => {
    expect(checkAnswerText('')).toEqual({ ok: false, problem: 'blank' });
    expect(checkAnswerText(' \n\t')).toEqual({ ok: false, problem: 'blank' });
    expect(checkAnswerText('x'.repeat(INTERVIEW_LIMITS.answerChars + 1))).toEqual({ ok: false, problem: 'too_long' });
    for (const value of [undefined, null, 5, ['a'], { text: 'a' }])
      expect(checkAnswerText(value)).toEqual({ ok: false, problem: 'not_text' });
  });
});

describe('the questions to store (#542)', () => {
  const five = ['One?', 'Two?', 'Three?', 'Four?', 'Five?'];

  it('keeps five to eight questions as written', () => {
    expect(questionsToStore(five)).toEqual(five);
    expect(questionsToStore([...five, 'Six?', 'Seven?', 'Eight?'])).toHaveLength(8);
  });

  it('refuses too few, too many, blank, oversized or what isn’t text', () => {
    expect(questionsToStore(five.slice(0, 4))).toBeNull();
    expect(questionsToStore([...five, '6', '7', '8', '9'])).toBeNull();
    expect(questionsToStore([...five.slice(0, 4), '  '])).toBeNull();
    expect(questionsToStore([...five.slice(0, 4), 'x'.repeat(INTERVIEW_LIMITS.questionChars + 1)])).toBeNull();
    expect(questionsToStore([...five.slice(0, 4), 5])).toBeNull();
  });
});
