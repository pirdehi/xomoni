import { describe, expect, it } from 'vitest';
import { memoryBudget, memoryKnowledge, memoryPrompts, memoryUsageLog } from './memory';

describe('the in-memory adapters (#540)', () => {
  it('answers a prompt by key, or null', async () => {
    const prompts = memoryPrompts([{ key: 'coach', version: 2, body: 'Coach.' }]);
    expect(await prompts.get('coach')).toEqual({ key: 'coach', version: 2, body: 'Coach.' });
    expect(await prompts.get('interview')).toBeNull();
  });

  const knowledge = memoryKnowledge([
    {
      slug: 'write-voice',
      title: 'How to write the Voice section',
      body: 'Formal or casual.',
      tags: ['section:voice'],
    },
    {
      slug: 'bio-length',
      title: 'Bios',
      body: 'A short bio with a clear voice and tone.',
      tags: ['section:bios', 'section:voice'],
    },
    { slug: 'plan', title: 'Plans', body: 'Ninety days.', tags: ['section:plan-90'] },
  ]);

  it('finds notes by any of their tags in slug order, within the limit, without their tags', async () => {
    expect(await knowledge.find({ tags: ['section:voice'], query: null, limit: 5 })).toEqual([
      { slug: 'bio-length', title: 'Bios', body: 'A short bio with a clear voice and tone.' },
      { slug: 'write-voice', title: 'How to write the Voice section', body: 'Formal or casual.' },
    ]);
    expect(await knowledge.find({ tags: ['section:voice'], query: null, limit: 1 })).toHaveLength(1);
    expect(await knowledge.find({ tags: ['section:none'], query: null, limit: 5 })).toEqual([]);
    expect(await knowledge.find({ tags: [], query: null, limit: 5 })).toHaveLength(3);
  });

  it('matches every word of a query, or any word joined by or, best first, the title counting twice', async () => {
    const slugs = async (tags: string[], query: string) =>
      (await knowledge.find({ tags, query, limit: 5 })).map((note) => note.slug);
    expect(await slugs(['section:voice'], 'write voice')).toEqual(['write-voice']);
    expect(await slugs([], 'voice or tone')).toEqual(['bio-length', 'write-voice']);
    expect(await slugs([], 'how should my voice')).toEqual(['write-voice', 'bio-length']);
    expect(await slugs([], 'quantum')).toEqual([]);
    expect(await slugs(['section:plan-90'], 'voice')).toEqual([]);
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
