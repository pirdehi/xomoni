import { describe, expect, it } from 'vitest';
import { CHAT_TITLE_CHARS, type CoachChat, UNTITLED_CHAT, chatTitle, isChatId, newestFirst } from './coach-chats';
import { charCount } from './text';

describe('a chat’s title from its first question (#748)', () => {
  it('is the question itself when it is short, on one line', () => {
    expect(chatTitle('How should my voice sound?')).toBe('How should my voice sound?');
    expect(chatTitle('  Which audience\n\nfirst?  ')).toBe('Which audience first?');
  });

  it('is cut at a word, with an ellipsis, to at most the title’s length', () => {
    const long = 'What should my personal brand be known for, based on my results and my analyses so far?';
    const title = chatTitle(long);
    expect(charCount(title)).toBeLessThanOrEqual(CHAT_TITLE_CHARS);
    expect(title).toBe('What should my personal brand be known for, based on my…');
  });

  it('never splits a letter made of more than one code unit, and cuts a word without spaces', () => {
    const persian = 'برند شخصی من باید به چه چیزی شناخته شود و مخاطب اصلی من چه کسانی هستند و صدای من چطور باشد';
    const title = chatTitle(persian);
    expect(charCount(title)).toBeLessThanOrEqual(CHAT_TITLE_CHARS);
    expect(title.endsWith('…')).toBe(true);
    expect(chatTitle('🌟'.repeat(80))).toBe(`${'🌟'.repeat(CHAT_TITLE_CHARS - 1)}…`);
  });

  it('is New chat for a question with no words', () => {
    expect(chatTitle('   \n ')).toBe(UNTITLED_CHAT);
  });
});

describe('a chat’s id from the browser (#748)', () => {
  it('is a UUID, and nothing else reaches the database', () => {
    expect(isChatId('00000000-0000-4000-b000-0000000000c1')).toBe(true);
    for (const bad of [null, undefined, 1, '', 'not-an-id', "1' or '1'='1", '00000000-0000-4000-b000-0000000000c1x'])
      expect(isChatId(bad), String(bad)).toBe(false);
  });
});

describe('the history’s order (#748)', () => {
  it('is newest first, then by id', () => {
    const chats: CoachChat[] = [
      { id: 'a', title: 'A', updatedAt: '2026-12-17T10:00:00Z' },
      { id: 'c', title: 'C', updatedAt: '2026-12-17T11:00:00Z' },
      { id: 'b', title: 'B', updatedAt: '2026-12-17T11:00:00Z' },
    ];
    expect(newestFirst(chats).map((chat) => chat.id)).toEqual(['c', 'b', 'a']);
    expect(chats.map((chat) => chat.id)).toEqual(['a', 'c', 'b']);
  });
});
