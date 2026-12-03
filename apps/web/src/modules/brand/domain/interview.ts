// The interview (#542): five to eight follow-up questions from the brand AI, asked once the four tests are done, and
// the person's answers, one at a time. It is stored as turns (`brand_interview_turns`): each question an `assistant`
// turn and each answer a `user` turn, insert-only, so a retake adds a new interview and keeps every earlier one. An
// interview is a run of questions, stored one after another when it starts, followed by its answers in order: the
// first answer answers the first question. Finishing it is an `interview_done` event that names it, so it is finished
// only once the person said so, not merely answered. Pure.
import { charCount } from './text';

/** The interview's limits. */
export const INTERVIEW_LIMITS = {
  /** The fewest questions the brand AI asks. */
  minQuestions: 5,
  /** The most questions the brand AI asks. */
  maxQuestions: 8,
  /** The longest question stored, in characters: the table's own limit (the gateway already keeps them to 220). */
  questionChars: 4000,
  /** The longest answer, in characters: room for a story with numbers, well inside the table's 4,000. */
  answerChars: 2000,
} as const;

/** Who wrote a turn: the brand AI's question, or the person's answer. */
export type TurnRole = 'assistant' | 'user';

/** One stored turn, as `brand_interview_turns` keeps it. */
export interface InterviewTurn {
  readonly id: string;
  readonly role: TurnRole;
  readonly content: string;
  /** When it was stored, as the database gives it. */
  readonly createdAt: string;
}

/** A question or an answer of an interview. */
export interface InterviewEntry {
  /** Its turn's id. */
  readonly id: string;
  readonly text: string;
  /** When it was stored. */
  readonly at: string;
}

/** One interview: its questions, and the answers so far, in order. */
export interface Interview {
  /** Its first question's turn id, which names it in its finish event and in an analysis's inputs. */
  readonly id: string;
  /** When its first question was stored. */
  readonly startedAt: string;
  readonly questions: readonly InterviewEntry[];
  /** The answers so far: the first answers the first question, and there are never more than questions. */
  readonly answers: readonly InterviewEntry[];
}

/** An `interview_done` event: which interview the person finished, and when. */
export interface FinishedInterview {
  /** The interview's id ({@link Interview.id}). */
  readonly interviewId: string;
  /** When it was finished. */
  readonly at: string;
}

/** Where an interview is: questions left, every question answered but not finished yet, or finished. */
export type InterviewStatus = 'in_progress' | 'answered' | 'finished';

/** Turns in the order they were stored: by time, then by id, so two of the same time keep one order. */
function inOrder(turns: readonly InterviewTurn[]): InterviewTurn[] {
  return [...turns].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/**
 * Every interview in a person's turns, oldest first. A question after an answer begins a new interview; an answer with
 * no question left to answer (or before any question) is not counted. Turns of the same time are put in a stable order.
 */
export function splitInterviews(turns: readonly InterviewTurn[]): Interview[] {
  const interviews: { id: string; startedAt: string; questions: InterviewEntry[]; answers: InterviewEntry[] }[] = [];
  let current: (typeof interviews)[number] | null = null;
  for (const turn of inOrder(turns)) {
    const entry: InterviewEntry = { id: turn.id, text: turn.content, at: turn.createdAt };
    if (turn.role === 'assistant') {
      if (current === null || current.answers.length > 0) {
        current = { id: turn.id, startedAt: turn.createdAt, questions: [], answers: [] };
        interviews.push(current);
      }
      current.questions.push(entry);
    } else if (current !== null && current.answers.length < current.questions.length) {
      current.answers.push(entry);
    }
  }
  return interviews;
}

/** The finish of `interview`, if the person finished it: its `interview_done` event. */
export function finishOf(interview: Interview, finished: readonly FinishedInterview[]): FinishedInterview | null {
  return finished.find((event) => event.interviewId === interview.id) ?? null;
}

/** Where `interview` is, given the person's finish events. */
export function interviewStatus(interview: Interview, finished: readonly FinishedInterview[]): InterviewStatus {
  if (finishOf(interview, finished)) return 'finished';
  return interview.answers.length >= interview.questions.length ? 'answered' : 'in_progress';
}

/** The latest interview the person finished, or null when they never finished one. */
export function latestFinished(
  interviews: readonly Interview[],
  finished: readonly FinishedInterview[],
): Interview | null {
  for (let i = interviews.length - 1; i >= 0; i--) {
    const interview = interviews[i];
    if (interview && finishOf(interview, finished)) return interview;
  }
  return null;
}

/** Each answered question with its answer, in order, as the brand AI's prompts read an interview. */
export function interviewPairs(interview: Interview): { question: string; answer: string }[] {
  return interview.answers.map((answer, index) => ({
    question: interview.questions[index]?.text ?? '',
    answer: answer.text,
  }));
}

/** An interview as its page shows it: the words of each question and answer, where it is, and when it was finished. */
export interface InterviewView {
  readonly id: string;
  readonly startedAt: string;
  readonly questions: readonly string[];
  readonly answers: readonly string[];
  readonly status: InterviewStatus;
  /** When it was finished, or null before. */
  readonly finishedAt: string | null;
}

/** `interview` as its page shows it. */
export function interviewView(interview: Interview, finished: readonly FinishedInterview[]): InterviewView {
  return {
    id: interview.id,
    startedAt: interview.startedAt,
    questions: interview.questions.map((question) => question.text),
    answers: interview.answers.map((answer) => answer.text),
    status: interviewStatus(interview, finished),
    finishedAt: finishOf(interview, finished)?.at ?? null,
  };
}

/** Milliseconds since the epoch of an ISO time, or NaN when it isn't one. */
const timeOf = (iso: string) => Date.parse(iso);

/**
 * Whether the person may take the interview again: only once their latest interview is finished, and only when a test
 * was finished after it began, so its questions were asked of results that have changed since (a retake).
 */
export function canRetakeInterview(latest: InterviewView | null, testsFinishedAt: readonly (string | null)[]): boolean {
  if (latest?.status !== 'finished') return false;
  const began = timeOf(latest.startedAt);
  return testsFinishedAt.some((at) => at !== null && timeOf(at) > began);
}

/** Why an answer can't be saved: nothing written, too long, or not text at all. */
export type AnswerTextProblem = 'blank' | 'too_long' | 'not_text';

/**
 * Checks one answer as the person typed it: text, not blank, at most {@link INTERVIEW_LIMITS.answerChars} characters.
 * The answer is kept exactly as given, never trimmed.
 */
export function checkAnswerText(
  value: unknown,
): { ok: true; text: string } | { ok: false; problem: AnswerTextProblem } {
  if (typeof value !== 'string') return { ok: false, problem: 'not_text' };
  if (value.trim() === '') return { ok: false, problem: 'blank' };
  if (charCount(value) > INTERVIEW_LIMITS.answerChars) return { ok: false, problem: 'too_long' };
  return { ok: true, text: value };
}

/**
 * The questions the brand AI wrote, as they will be stored, or null when they can't all be: five to eight, each text
 * that isn't blank and fits the table. The gateway checks them first; this keeps the store's own rule.
 */
export function questionsToStore(questions: readonly unknown[]): string[] | null {
  if (questions.length < INTERVIEW_LIMITS.minQuestions || questions.length > INTERVIEW_LIMITS.maxQuestions) return null;
  const texts: string[] = [];
  for (const question of questions) {
    if (typeof question !== 'string' || question.trim() === '') return null;
    if (charCount(question) > INTERVIEW_LIMITS.questionChars) return null;
    texts.push(question);
  }
  return texts;
}
