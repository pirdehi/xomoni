// The brand coach's use cases (#546), Xomoni's since #748, in chats: the person's chats, newest first; one chat's
// messages; asking one question, in a chat or as the first of a new one; and deleting a chat. Each chat has its own
// memory: the agent's history is that chat's messages alone. A question needs the person's consent, and nothing else: the coach answers at every stage of the journey, better once the analyses are made. Each
// question carries what the domain's builder makes of the person's data (never their name or email), the latest
// exchanges as context, and fits the gateway's size cap; the gateway classifies it, answers it and checks the answer.
// The question and the answer are stored only once the brand AI answered, with the guardrail's verdict; a failure
// stores nothing, and the person asks again. A person's questions run one at a time and within their rate limit.
import { coachInput } from '../domain/ai-input';
import { ANALYSIS_KINDS, type AnalysisKind, type AnalysisSummary } from '../domain/analyses';
import {
  COACH_LIMITS,
  type CoachEntry,
  type CoachEntryKind,
  type CoachNextStep,
  checkQuestion,
  coachEntries,
  coachHistory,
  coachNextStep,
  fitCoachRequest,
  questionsLeft,
} from '../domain/coach';
import { CHATS_SHOWN, type CoachChat, chatTitle, isChatId } from '../domain/coach-chats';
import { latestFinished } from '../domain/interview';
import { aiProblemOf } from '../domain/problems';
import { testsV2Input } from '../domain/results-ai-v2';
import { hasCurrentConsent } from '../domain/start';
import { journeyTests, professionalAnswers, readJourney } from './journey';
import type { BrandAi, BrandStore, CoachReply, OneAtATime, RateLimiter } from './ports';
import type { TestsV2Store } from './tests-v2';
import { type BrandResult, guard, ok, refused } from './use-cases';

/** What asking the coach needs: the store and the brand AI as the person, their rate limit, and one at a time. */
export interface CoachDeps {
  readonly store: BrandStore;
  readonly ai: BrandAi;
  /** The person's limit on coach questions. */
  readonly allow: RateLimiter;
  readonly once: OneAtATime;
  /** The five tests' finished takes (#621), whose readings the coach reads beside the four tests' scores. */
  readonly results?: Pick<TestsV2Store, 'resultInput'>;
}

/** What Xomoni's window shows before a chat is opened (#748): the person's chats and where they are. */
export interface CoachOverview {
  /** Whether the person agreed to the current consent: without it, the agent can't be asked yet. */
  readonly consented: boolean;
  /** The person's chats, newest first, at most {@link CHATS_SHOWN}. */
  readonly chats: readonly CoachChat[];
  /** How many questions are left today, or null when that can't be told. */
  readonly questionsLeft: number | null;
  /** Where the journey goes next for better answers, or null once the analyses are made. */
  readonly nextStep: CoachNextStep;
  /** Which tests the journey is on (#680): the five while they are on, whose page the tests' step leads to. */
  readonly testSet: 'four' | 'five';
}

/** One chat opened (#748): the chat, and its messages as the window shows them, oldest first. */
export interface CoachChatView {
  readonly chat: CoachChat;
  /** At most {@link COACH_LIMITS.shownMessages} messages: the chat's latest. */
  readonly entries: readonly CoachEntry[];
}

/**
 * One question answered: the chat it is in (a new one when the question started it, #748), the question and the answer
 * as the window shows them, and the questions left today.
 */
export interface CoachExchange {
  readonly chat: CoachChat;
  readonly question: CoachEntry;
  readonly answer: CoachEntry;
  readonly questionsLeft: number | null;
}

/** The most recent messages read to find the history's exchanges: room for refused ones among them. */
const HISTORY_SCAN = 60;

/** The key the person's questions run under, one at a time. */
const coachKey = (userId: string) => `${userId}:coach`;

/**
 * Xomoni's window (#748): whether the person can ask, their chats newest first, the questions left today and the
 * journey's next step. With `results` (the five tests' store, given only while `BRAND_TESTS_V2` is on, #680), the tests'
 * step is the five, done once each has a finished level.
 */
export async function loadXomoni(
  store: BrandStore,
  ai: BrandAi,
  results?: Pick<TestsV2Store, 'resultInput'>,
): Promise<BrandResult<CoachOverview>> {
  return guard(async () => {
    const [profile, chats, callsLeft] = await Promise.all([
      store.profile(),
      store.coachChats(CHATS_SHOWN),
      ai.callsLeftToday(),
    ]);
    const tests = await journeyTests(profile, results);
    return ok({
      consented: hasCurrentConsent(profile),
      chats,
      questionsLeft: questionsLeft(callsLeft),
      nextStep: coachNextStep(profile?.stage ?? '', tests),
      testSet: tests.five ? 'five' : 'four',
    });
  });
}

/** One of the person's chats and its latest messages (#748); `not_found` for an id that isn't one of their chats. */
export async function loadChat(store: BrandStore, ai: BrandAi, chatId: unknown): Promise<BrandResult<CoachChatView>> {
  if (!isChatId(chatId)) return refused('not_found');
  return guard(async () => {
    const chat = await store.coachChat(chatId);
    if (!chat) return refused('not_found');
    const messages = await store.coachMessages(COACH_LIMITS.shownMessages, chat.id);
    return ok({ chat, entries: coachEntries(messages, ai.safeFallback) });
  });
}

/** Deletes one of the person's chats and its messages (#748); `not_found` when it isn't one of theirs. */
export async function deleteChat(store: BrandStore, chatId: unknown): Promise<BrandResult<{ readonly id: string }>> {
  if (!isChatId(chatId)) return refused('not_found');
  return guard(async () => ((await store.deleteCoachChat(chatId)) ? ok({ id: chatId }) : refused('not_found')));
}

/** The newest analysis of each kind among `summaries`. */
function latestOfEach(summaries: readonly AnalysisSummary[]): AnalysisSummary[] {
  return ANALYSIS_KINDS.flatMap((kind) => {
    const latest = summaries
      .filter((summary) => summary.kind === kind)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id))[0];
    return latest ? [latest] : [];
  });
}

/** The content of the newest analysis of each kind the person has, read whole. */
async function analysesContent(store: BrandStore): Promise<Partial<Record<AnalysisKind, unknown>>> {
  const records = await Promise.all(latestOfEach(await store.analyses()).map((summary) => store.analysis(summary.id)));
  return Object.fromEntries(records.flatMap((record) => (record ? [[record.kind, record.content]] : [])));
}

/** How a reply is shown: the answer, the fixed refusal, or the safe fallback. */
const kindOf = (reply: CoachReply): CoachEntryKind =>
  reply.guarded === 'refused' ? 'refusal' : reply.guarded === 'unsafe' ? 'safety' : 'answer';

/**
 * Asks the coach the person's `question` (untrusted), as typed: at most {@link COACH_LIMITS.questionChars} characters,
 * not blank, kept exactly as given, in the chat `chatId` (untrusted; one of the person's, else `not_found`), or, when it
 * is null or left out, as the first question of a new chat titled after it (#748), started only once the agent answered.
 * The agent's history is that chat's own messages. Needs the consent. The brand AI gets the person's data as the domain builds it and
 * the latest exchanges as context, shortened to fit the gateway's cap; its failures come back as problems the person
 * can act on (busy, tomorrow, unavailable, try again), and nothing is stored. Answered, the question and the answer
 * (or the fixed refusal, or the safe fallback) are stored in that order with the guardrail's verdict, `in_domain`.
 */
export async function askCoach(
  deps: CoachDeps,
  userId: string,
  question: unknown,
  chatId: unknown = null,
): Promise<BrandResult<CoachExchange>> {
  if (chatId !== null && chatId !== undefined && !isChatId(chatId)) return refused('not_found');
  const allowed = deps.allow(userId);
  if (!allowed.ok) return refused('rate_limited', { retryAfterMs: allowed.retryAfterMs });
  const checked = checkQuestion(question);
  if (!checked.ok)
    return refused(
      checked.problem === 'blank' ? 'blank_answer' : checked.problem === 'too_long' ? 'too_large' : 'bad_input',
    );
  const text = checked.text;
  return guard(async () => {
    const run = await deps.once(coachKey(userId), async (): Promise<BrandResult<CoachExchange>> => {
      const { store, ai } = deps;
      const existing = typeof chatId === 'string' ? await store.coachChat(chatId) : null;
      if (typeof chatId === 'string' && !existing) return refused('not_found');
      const [journey, messages, analyses, book] = await Promise.all([
        readJourney(store, deps.results),
        // The chat's own memory: a new chat has none.
        existing ? store.coachMessages(HISTORY_SCAN, existing.id) : Promise.resolve([]),
        analysesContent(store),
        store.currentBook(),
      ]);
      const { profile, takes } = journey;
      if (!hasCurrentConsent(profile) || profile === null) return refused('consent_required');

      const testsV2 = testsV2Input(journey.testsV2);
      const input = coachInput({
        profile,
        takes,
        professional: await professionalAnswers(store, takes),
        interview: latestFinished(journey.interviews, journey.finished),
        analyses,
        book,
        ...(testsV2 ? { testsV2 } : {}),
      });
      const fitted = fitCoachRequest(input, coachHistory(messages, ai.safeFallback), text);
      const outcome = await ai.coach(text, fitted.history, fitted.data);
      if (!outcome.ok) return refused(aiProblemOf(outcome.failure), { detail: `coach: ${outcome.failure}` });

      const reply = outcome.value;
      // A new chat starts only now, answered, so a failure leaves no empty chat behind.
      const chat = existing ?? (await store.startCoachChat(chatTitle(text)));
      // In this order, one after the other, so the question is always stored before its answer.
      const asked = await store.addCoachMessage('user', text, reply.inDomain, chat.id);
      const answered = await store.addCoachMessage('assistant', reply.answer, reply.inDomain, chat.id);
      return ok({
        chat: { ...chat, updatedAt: answered.createdAt },
        question: { id: asked.id, kind: 'question', text: asked.content, at: asked.createdAt },
        answer: { id: answered.id, kind: kindOf(reply), text: answered.content, at: answered.createdAt },
        questionsLeft: questionsLeft(await ai.callsLeftToday()),
      });
    });
    return run.busy ? refused('busy') : run.value;
  });
}
