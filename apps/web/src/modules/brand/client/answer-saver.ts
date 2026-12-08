// Saving a test's answers from the browser (#541): each answer goes to `POST /api/brand/answers` as it is given (a
// Likert answer at once, a typed answer after a pause), one request at a time so they arrive in order, and the latest
// value of an item replaces any older one not sent yet. A failed save keeps every answer to send again, ahead of those
// given meanwhile and in the order given (#617: a section's opt-in must reach the server before the questions inside
// it), and the page shows it with *Try again*. A write is saved whole or not at all, so when the server refuses some
// answers of a write the rest go again at once: an answer refused as not fitting its question is set aside with its
// message until it is changed, never sent again as it is; one refused only for coming too early (`retryable`, the
// five tests' "open this section first") goes again after the others, a bounded number of times, before it is set
// aside too. Nothing is dropped unseen. As the page closes or hides, what isn't saved yet goes with `keepalive`, which
// the browser delivers after the page is gone.
import { ANSWERS_API_PATH, type AnswerChanges } from '../domain/answer-write';
import type { AnswerValue } from '../domain/answers';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';

/** What one save came to: saved, or the server's message, with the answers it refused and how long to wait. */
export type SaveOutcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly error: string;
      /** Answers that don't fit their question, by item key, with their messages. */
      readonly problems?: Readonly<Record<string, string>>;
      /** After too many writes: when to try again, in milliseconds. */
      readonly retryAfterMs?: number;
    };

/** Sends one write of answers to the server (the four tests' values by default; the five tests' JSON, #617). */
export type SendAnswers<V = AnswerValue> = (
  sessionId: string,
  answers: Readonly<Record<string, V | null>>,
  options: { readonly keepalive: boolean },
) => Promise<SaveOutcome>;

const isRecordOfStrings = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' &&
  value !== null &&
  !Array.isArray(value) &&
  Object.values(value).every((entry) => typeof entry === 'string');

/** The longest wait after too many writes before trying again by itself. */
const MAX_RETRY_WAIT_MS = 60_000;

/**
 * Posts answers to the site's route with the page's own cookies; a network failure or an answer the server doesn't
 * understand reads as a failed save with the site's message.
 */
export async function sendAnswers(
  sessionId: string,
  answers: AnswerChanges,
  { keepalive }: { readonly keepalive: boolean },
  fetcher: typeof fetch = fetch,
): Promise<SaveOutcome> {
  return postAnswers(ANSWERS_API_PATH, { sessionId, answers }, keepalive, fetcher);
}

/**
 * Posts one write (`body`) to the answers' route at `path`: the outcome, with the server's message, the answers it
 * refused and how long to wait after too many writes.
 */
export async function postAnswers(
  path: string,
  body: Readonly<Record<string, unknown>>,
  keepalive: boolean,
  fetcher: typeof fetch = fetch,
): Promise<SaveOutcome> {
  try {
    const response = await fetcher(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
      keepalive,
    });
    if (response.ok) return { ok: true };
    const answer = (await response.json().catch(() => null)) as { error?: unknown; problems?: unknown } | null;
    const wait = Number(response.headers.get('Retry-After'));
    return {
      ok: false,
      error: typeof answer?.error === 'string' ? answer.error : BRAND_PROBLEM_MESSAGES.failed,
      ...(isRecordOfStrings(answer?.problems) ? { problems: answer.problems } : {}),
      ...(response.status === 429 && wait > 0 ? { retryAfterMs: Math.min(wait * 1000, MAX_RETRY_WAIT_MS) } : {}),
    };
  } catch {
    return { ok: false, error: BRAND_PROBLEM_MESSAGES.failed };
  }
}

/** Where saving stands, for the page to show. */
export interface SaverState {
  /** Nothing sent yet, a save on its way, everything saved, or the last save failed or left answers refused. */
  readonly status: 'idle' | 'saving' | 'saved' | 'error';
  /** The last failure's message, while it stands. */
  readonly error: string | null;
  /** How many answers aren't saved yet (on their way or waiting to go); refused ones are in `problems` instead. */
  readonly unsaved: number;
  /**
   * Answers the server refused, by item key, with their messages: not saved, and not sent again until the answer
   * changes, which clears its entry.
   */
  readonly problems: Readonly<Record<string, string>>;
}

/** The saver of one test session's answers. */
export interface AnswerSaver<V = AnswerValue> {
  /** Saves an answer, or clears it with `null`: at once, or after a pause in typing with `defer`. */
  set(itemKey: string, value: V | null, options?: { readonly defer?: boolean }): void;
  /** Sends what isn't saved yet and waits: true once every answer is saved and none was refused. */
  flush(): Promise<boolean>;
  /** The page is closing or hiding: sends what isn't saved yet with `keepalive`, without waiting. */
  leave(): void;
  /** Where saving stands now. */
  state(): SaverState;
}

/** How a saver is made: its session, and what tests replace. */
export interface AnswerSaverOptions<V = AnswerValue> {
  readonly sessionId: string;
  /** Sends a write; the four tests' route by default (the five tests' pages give their own, #617). */
  readonly send?: SendAnswers<V>;
  /** The pause in typing before a deferred answer is sent, in milliseconds. */
  readonly delayMs?: number;
  /** Called after every change of state. */
  readonly onChange?: (state: SaverState) => void;
  /**
   * Whether the server's refusal of an answer (its key and message) says only that it came too early, another answer
   * having to be saved first: such an answer goes again after the rest rather than being set aside. None by default.
   */
  readonly retryable?: (itemKey: string, message: string) => boolean;
  /** Called with each write the server saved, in the order saved: what the server now holds besides the earlier. */
  readonly onSaved?: (answers: Readonly<Record<string, V | null>>) => void;
}

/** How many times an answer refused for coming too early goes again before it is set aside with its message. */
export const MAX_EARLY_RETRIES = 2;

/** A saver for `sessionId`'s answers; see the file's comment for how it sends them. */
export function createAnswerSaver<V = AnswerValue>({
  sessionId,
  // The default posts the four tests' values; a saver of other values is given its own `send`.
  send = sendAnswers as unknown as SendAnswers<V>,
  delayMs = 800,
  onChange,
  retryable = () => false,
  onSaved,
}: AnswerSaverOptions<V>): AnswerSaver<V> {
  type Changes = Readonly<Record<string, V | null>>;
  const pending = new Map<string, V | null>();
  // How often each answer was refused for coming too early, since it was last given.
  const early = new Map<string, number>();
  let sending: Changes | null = null;
  let running: Promise<boolean> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let current: SaverState = { status: 'idle', error: null, unsaved: 0, problems: {} };
  // The message of the last write that refused answers, shown while any of them stands.
  let refusal: string | null = null;

  const unsaved = () => {
    const keys = new Set([...pending.keys(), ...Object.keys(sending ?? {})]);
    return keys.size;
  };
  const update = (patch: Partial<SaverState>) => {
    current = { ...current, ...patch, unsaved: unsaved() };
    onChange?.(current);
  };
  /** Where saving stands once nothing is on its way: refused answers keep it at `error` with their message. */
  const settled = (): Partial<SaverState> =>
    Object.keys(current.problems).length > 0
      ? { status: 'error', error: refusal ?? BRAND_PROBLEM_MESSAGES.invalid_answer }
      : { status: 'saved', error: null };
  /**
   * Puts a write that wasn't saved back ahead of the answers given meanwhile, in the order it was sent, less what was
   * given anew (the newer value goes where it was given) and what is set aside; `after` goes last of all.
   */
  const requeue = (batch: Changes, setAside: ReadonlySet<string>, after: ReadonlySet<string> = new Set()) => {
    const newer = [...pending];
    pending.clear();
    const again = Object.entries(batch).filter(([key]) => !setAside.has(key) && !newer.some(([k]) => k === key));
    for (const [key, value] of again) if (!after.has(key)) pending.set(key, value);
    for (const [key, value] of newer) pending.set(key, value);
    for (const [key, value] of again) if (after.has(key)) pending.set(key, value);
  };
  const stopTimer = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const later = (ms: number) => {
    stopTimer();
    timer = setTimeout(() => void pump(), ms);
  };

  async function drain(): Promise<boolean> {
    while (pending.size > 0) {
      const batch: Changes = Object.fromEntries(pending);
      pending.clear();
      sending = batch;
      update({ status: 'saving', error: null });
      const outcome = await send(sessionId, batch, { keepalive: false });
      sending = null;
      if (outcome.ok) {
        for (const key of Object.keys(batch)) early.delete(key);
        onSaved?.(batch);
        continue;
      }
      const refused = Object.entries(outcome.problems ?? {}).filter(([key]) => Object.hasOwn(batch, key));
      if (refused.length === 0) {
        // Not saved for a reason that is no one answer's (offline, the server down, too many writes): all of it goes
        // again, first, on *Try again*, the next answer or the wait the server asked for.
        requeue(batch, new Set());
        update({ status: 'error', error: outcome.error });
        if (outcome.retryAfterMs !== undefined) later(outcome.retryAfterMs);
        return false;
      }
      const tooEarly = new Set<string>();
      const setAside: Record<string, string> = {};
      for (const [key, message] of refused) {
        // Answered anew meanwhile: the newer answer goes instead.
        if (pending.has(key)) continue;
        const tries = early.get(key) ?? 0;
        if (retryable(key, message) && tries < MAX_EARLY_RETRIES) {
          early.set(key, tries + 1);
          tooEarly.add(key);
        } else {
          early.delete(key);
          setAside[key] = message;
        }
      }
      // The rest was refused only because a write is saved whole: it goes again at once, what came too early last.
      requeue(batch, new Set(Object.keys(setAside)), tooEarly);
      refusal = outcome.error;
      update({ problems: { ...current.problems, ...setAside } });
    }
    update(settled());
    return true;
  }

  function pump(): Promise<boolean> {
    stopTimer();
    running ??= drain().finally(() => {
      running = null;
    });
    return running;
  }

  return {
    set(itemKey, value, { defer = false } = {}) {
      // Last given goes last, so a write keeps the order answers were given in (a card, then the ranking after it).
      pending.delete(itemKey);
      pending.set(itemKey, value);
      early.delete(itemKey);
      const { [itemKey]: _cleared, ...problems } = current.problems;
      update({ problems });
      if (defer) later(delayMs);
      else void pump();
    },
    async flush() {
      let saved = await pump();
      // An answer given while the last save was on its way is sent too.
      while (saved && pending.size > 0) saved = await pump();
      return saved && Object.keys(current.problems).length === 0;
    },
    leave() {
      const batch: Changes = { ...(sending ?? {}), ...Object.fromEntries(pending) };
      if (Object.keys(batch).length === 0) return;
      stopTimer();
      void send(sessionId, batch, { keepalive: true }).then((outcome) => {
        if (!outcome.ok) return;
        onSaved?.(batch);
        // Saved: what is still the same need not go again, should the page come back.
        for (const [itemKey, value] of Object.entries(batch))
          if (pending.get(itemKey) === value) pending.delete(itemKey);
        update(pending.size > 0 ? { status: current.status } : settled());
      });
    },
    state: () => current,
  };
}
