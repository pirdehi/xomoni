import type { CoachInput, PromptInput } from '../domain/ai-input';
import type { AnalysisContent, AnalysisKind, AnalysisRecord, AnalysisSummary } from '../domain/analyses';
import type { AnswerChanges } from '../domain/answer-write';
import type { CoachMessage, CoachRole, CoachTurn } from '../domain/coach';
import type { CoachChat } from '../domain/coach-chats';
import type { TestRecord } from '../domain/history';
import type { FinishedInterview, InterviewTurn, TurnRole } from '../domain/interview';
import type { TestScores } from '../domain/scoring';
import type { ActiveInstrument, TestSession } from '../domain/session';
import type { BrandProfile, StartInput } from '../domain/start';

/**
 * A person's brand data (#541), read and written as the signed-in person: their profile, the active tests, their
 * sessions and answers. Every write the database makes on their behalf goes through its `brand_*` functions, which
 * check the caller, the consent and the shape; answers are written to the person's own session in progress, which Row
 * Level Security and the answers' trigger check. A call that fails throws a `BrandError` with its problem.
 */
export interface BrandStore {
  /** The person's profile, or null when they never started. */
  profile(): Promise<BrandProfile | null>;
  /** Records the goal, role and career stage, and the consent to `consentVersion` (`brand_start`). */
  start(input: StartInput, consentVersion: string): Promise<void>;
  /** The active tests, in the order they are taken. */
  activeInstruments(): Promise<ActiveInstrument[]>;
  /** Starts a test, or returns the session already in progress of it; its id. */
  startTest(key: string): Promise<string>;
  /** One of the person's own sessions, or null when there is no such session of theirs. */
  session(id: string): Promise<TestSession | null>;
  /** Saves answers in one of the person's sessions in progress: a value is written, `null` clears it. */
  saveAnswers(sessionId: string, answers: AnswerChanges): Promise<void>;
  /** Finishes one of the person's sessions in progress; the scores the database computed. */
  completeTest(sessionId: string): Promise<TestScores>;
  /** Every take of every test the person began, with scores or progress. */
  tests(): Promise<TestRecord[]>;
  /**
   * Records that the person signed up (`brand_record_event('signed_up')`, #544), for the super-admin's funnel and
   * timeline. It makes their profile, at `signed_up`, when they have none; the landing calls it once, for a new account.
   */
  recordSignedUp(): Promise<void>;

  // The interview and the analyses (#542).
  /** Every turn of every interview the person had, oldest first. */
  interviewTurns(): Promise<InterviewTurn[]>;
  /** Adds one turn to the person's interview (a question or an answer); the turn as stored, with its id and time. */
  addInterviewTurn(role: TurnRole, content: string): Promise<InterviewTurn>;
  /** The interviews the person finished: each `interview_done` event, with the interview it names. */
  finishedInterviews(): Promise<FinishedInterview[]>;
  /** Records that the person finished the interview `interviewId` (`brand_record_event`), which moves them on. */
  finishInterview(interviewId: string, questions: number): Promise<void>;
  /** Every analysis the person has, without its content, newest first. */
  analyses(): Promise<AnalysisSummary[]>;
  /** One of the person's analyses, whole, or null when there is no such analysis of theirs. */
  analysis(id: string): Promise<AnalysisRecord | null>;
  /** Keeps a new analysis (`brand_save_analysis`); its id. The database moves the person on once all three exist. */
  saveAnalysis(analysis: {
    kind: AnalysisKind;
    inputs: Readonly<Record<string, unknown>>;
    content: AnalysisContent;
    model: string;
    promptVersion: number;
  }): Promise<string>;

  // The brand coach (#546), Xomoni since #748, in chats.
  /** The person's latest `limit` coach messages, oldest first; with `chatId`, that chat's alone (#748). */
  coachMessages(limit: number, chatId?: string): Promise<CoachMessage[]>;
  /**
   * Adds one message to the person's conversation with the coach, with the guardrail's verdict, in the chat `chatId`
   * when given (#748); the message as stored. A chat that isn't the person's refuses it.
   */
  addCoachMessage(role: CoachRole, content: string, inDomain: boolean, chatId?: string): Promise<CoachMessage>;
  /** The person's chats with Xomoni (#748), newest first, at most `limit`. */
  coachChats(limit: number): Promise<CoachChat[]>;
  /** One of the person's chats (#748), or null when it doesn't exist or isn't theirs. */
  coachChat(id: string): Promise<CoachChat | null>;
  /** Starts a chat of the person's titled `title` (#748); the chat as stored. */
  startCoachChat(title: string): Promise<CoachChat>;
  /** Deletes one of the person's chats and its messages (#748); whether there was one of theirs to delete. */
  deleteCoachChat(id: string): Promise<boolean>;
  /** The sections of the person's brand book's current version, as stored, or null before there is one (#543). */
  currentBook(): Promise<unknown>;
}

/** Whether a person (by key) may write now; when not, how long until they may. */
export type RateLimiter = (
  key: string,
) => { readonly ok: true } | { readonly ok: false; readonly retryAfterMs: number };

/**
 * What the brand AI answered: the value with the model and the prompt's version that made it, or the gateway's
 * failure kind (`rate_limited`, `timeout`, `budget_exhausted`, …), which the use cases turn into a problem to show.
 */
export type AiOutcome<T> =
  | { readonly ok: true; readonly value: T; readonly model: string; readonly promptVersion: number }
  | { readonly ok: false; readonly failure: string };

/**
 * Xomoni's brand AI (#540), as the interview and the analyses use it (#542): the gateway checks the session, the
 * budget, the size, the output's shape and the clinical rules itself, and answers a failure rather than throwing.
 */
export interface BrandAi {
  /** Five to eight follow-up questions for the person, from their profile, scores and questionnaire. */
  interview(input: PromptInput): Promise<AiOutcome<readonly string[]>>;
  /** One analysis of `kind` from the person's data and interview, as the brand book's blocks. */
  analysis(kind: AnalysisKind, input: PromptInput): Promise<AiOutcome<unknown>>;
  /**
   * The coach's answer to `question` (#546), with the conversation so far and the person's data, behind the domain
   * guardrail on the question and on the answer: the answer, the fixed refusal, or the safe fallback. Costs two calls.
   */
  coach(question: string, history: readonly CoachTurn[], input: CoachInput): Promise<AiOutcome<CoachReply>>;
  /** How many brand AI calls the person has left today, or null when that can't be told. Never calls the model. */
  callsLeftToday(): Promise<number | null>;
  /** What the coach answers instead of a clinical, diagnostic or medical statement, as the gateway words it. */
  readonly safeFallback: string;
}

/**
 * The coach's answer as the person sees it (#546): the model's answer (`none`), the fixed refusal for a question
 * outside the brand domain (`refused`, never the model's words), or the safe fallback for an answer that made a
 * clinical statement (`unsafe`). `inDomain` is what `brand_coach_messages.in_domain` keeps for the exchange.
 */
export interface CoachReply {
  readonly answer: string;
  readonly inDomain: boolean;
  readonly guarded: 'none' | 'refused' | 'unsafe';
}

/**
 * Runs one piece of work per key at a time in this server process, such as one person's interview writes: a second
 * call while the first runs is told `busy` rather than run. Enough to stop a double click or a second tab from making
 * the same AI call twice; the database's rules stand behind it.
 */
export type OneAtATime = <T>(
  key: string,
  work: () => Promise<T>,
) => Promise<{ busy: true } | { busy: false; value: T }>;
