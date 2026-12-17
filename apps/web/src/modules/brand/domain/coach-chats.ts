// Xomoni's chats (#748, ADR-0072): the brand coach's one conversation became chats, as the founder asked on 2026-12-17,
// the way ChatGPT and Claude keep them: a list of the person's chats, newest first, a new one started by its first
// question, any earlier one opened again, and each with its own memory, as the agent reads only the chat's own
// messages as its history. This file holds what a chat is, how its title is made from its first question, and which
// ids a chat can have. Pure.
import { charCount } from './text';

/** One chat, as the history lists it. */
export interface CoachChat {
  readonly id: string;
  /** Its first question, cut short ({@link chatTitle}), or *Earlier chat* for the messages from before chats. */
  readonly title: string;
  /** When its last message was added: the history is newest first. */
  readonly updatedAt: string;
}

/** How long a chat's title is at most, in characters, as the history shows it. */
export const CHAT_TITLE_CHARS = 60;

/** How many chats the history lists, newest first. */
export const CHATS_SHOWN = 50;

/** The title of the chat that holds the messages from before chats (the migration's). */
export const EARLIER_CHAT_TITLE = 'Earlier chat';

/** A title for a question that has no words to make one from. */
export const UNTITLED_CHAT = 'New chat';

/**
 * A chat's title from its first question: its words on one line, without repeated spaces, cut at a word to at most
 * {@link CHAT_TITLE_CHARS} characters with an ellipsis, counted in code points so an emoji or a Persian letter is never
 * split.
 */
export function chatTitle(question: string): string {
  const words = question.replace(/\s+/gu, ' ').trim();
  if (words === '') return UNTITLED_CHAT;
  if (charCount(words) <= CHAT_TITLE_CHARS) return words;
  const cut = firstPoints(words, CHAT_TITLE_CHARS - 1);
  const space = cut.lastIndexOf(' ');
  const head = space >= CHAT_TITLE_CHARS / 2 ? cut.slice(0, space) : cut;
  return `${head.replace(/[\s.,;:!?-]+$/u, '')}…`;
}

/** The first `n` code points of `text`, so a letter made of two code units is never split. */
function firstPoints(text: string, n: number): string {
  let out = '';
  let taken = 0;
  for (const point of text) {
    if (taken === n) break;
    out += point;
    taken += 1;
  }
  return out;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether `value`, from the browser, can be a chat's id: a UUID, never anything else sent to the database. */
export function isChatId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

/** The chats newest first, then by id, so two of the same time keep one order. */
export function newestFirst(chats: readonly CoachChat[]): CoachChat[] {
  return [...chats].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
}
