import { describe, expect, it } from 'vitest';
import { memoryBudget, memoryKnowledge, memoryPrompts, memoryUsageLog } from './memory';

describe('the in-memory adapters (#540)', () => {
  it('answers a prompt by key, or null', async () => {
    const prompts = memoryPrompts([{ key: 'coach', version: 2, body: 'Coach.' }]);
    expect(await prompts.get('coach')).toEqual({ key: 'coach', version: 2, body: 'Coach.' });
    expect(await prompts.get('interview')).toBeNull();
  });

  it('finds notes by any of their tags, within the limit, without their tags', async () => {
    const knowledge = memoryKnowledge([
      { slug: 'a', title: 'A', body: 'Voice.', tags: ['section:voice'] },
      { slug: 'b', title: 'B', body: 'Bios.', tags: ['section:bios', 'section:voice'] },
      { slug: 'c', title: 'C', body: 'Other.', tags: ['section:plan-90'] },
    ]);
    expect(await knowledge.byTags(['section:voice'], 5)).toEqual([
      { slug: 'a', title: 'A', body: 'Voice.' },
      { slug: 'b', title: 'B', body: 'Bios.' },
    ]);
    expect(await knowledge.byTags(['section:voice'], 1)).toHaveLength(1);
    expect(await knowledge.byTags(['section:none'], 5)).toEqual([]);
  });

  it('searches by matching words, best first', async () => {
    const knowledge = memoryKnowledge([
      { slug: 'tone', title: 'Tone of voice', body: 'Formal or casual.', tags: [] },
      { slug: 'bio', title: 'Bios', body: 'A short bio with a clear voice and tone.', tags: [] },
      { slug: 'plan', title: 'Plans', body: 'Ninety days.', tags: [] },
    ]);
    expect((await knowledge.search('voice and tone in my bio', 5)).map((note) => note.slug)).toEqual(['bio', 'tone']);
    expect(await knowledge.search('quantum', 5)).toEqual([]);
  });

  it("keeps usage rows and counts a person's budget from them", async () => {
    const usage = memoryUsageLog();
    const budget = memoryBudget(2, usage);
    expect(await budget.callsLeftToday('u1')).toBe(2);
    const row = { userId: 'u1', purpose: 'coach', model: 'm', tokensIn: 1, tokensOut: 2, ms: 3, ok: true };
    await usage.record(row);
    await usage.record({ ...row, userId: 'u2' });
    expect(usage.rows).toHaveLength(2);
    expect(await budget.callsLeftToday('u1')).toBe(1);
    await usage.record(row);
    await usage.record(row);
    expect(await budget.callsLeftToday('u1')).toBe(0);
  });
});
