import { describe, expect, it } from 'vitest';
import { TOOLS, TOOL_STATUS_LABEL, isAvailableToday, type Tool } from './tools';

const tool = (id: Tool['id']): Tool => TOOLS.find((t) => t.id === id)!;

describe('the tools for LinkedIn and X (#548)', () => {
  it('list what works on X today first, then what is coming', () => {
    expect(TOOLS.map((t) => t.id)).toEqual(['history', 'activity', 'archive', 'replies', 'linkedin']);
    const statuses = TOOLS.map((t) => t.status);
    expect(statuses).toEqual([...statuses].sort((a, b) => (a === b ? 0 : a === 'x-today' ? -1 : 1)));
  });

  it('mark as available on X today only what the extension ships: the cleanup, the numbers and replies, the archive', () => {
    expect(TOOLS.filter(isAvailableToday).map((t) => t.id)).toEqual(['history', 'activity', 'archive']);
    expect(TOOL_STATUS_LABEL).toEqual({ 'x-today': 'Available on X today', coming: 'Coming' });
  });

  it('never mark LinkedIn, or replying, as available', () => {
    expect(isAvailableToday(tool('linkedin'))).toBe(false);
    expect(isAvailableToday(tool('replies'))).toBe(false);
  });

  it('keep LinkedIn to its official export and APIs, never its pages, and every post to the person’s approval', () => {
    const linkedin = tool('linkedin').body;
    expect(linkedin).toContain('only through LinkedIn’s official data export and APIs');
    expect(linkedin).toContain('Xomoni never runs on LinkedIn’s pages');
    expect(linkedin).toContain('nothing is posted without your approval');
  });

  it('send a reply only once the person approves it, and only through the network’s official API', () => {
    expect(tool('replies').body).toContain('only after you approve it, and only through the network’s official API');
  });

  it('say nothing of today, a date or a feature that works, for a tool that is coming', () => {
    for (const t of TOOLS.filter((x) => !isAvailableToday(x))) {
      expect(t.body).not.toMatch(/\b(today|now|available|20\d\d)\b/i);
    }
  });

  it('say the archive stays on the computer, as the vault keeps it', () => {
    expect(tool('archive').body).toContain('None of it reaches our servers.');
  });
});
