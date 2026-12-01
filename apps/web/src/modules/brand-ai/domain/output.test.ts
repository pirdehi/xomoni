import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  classificationSchema,
  coachAnswerSchema,
  describeIssues,
  interviewSchema,
  parseModelJson,
  textsOf,
  validatorOf,
} from './output';

describe('parseModelJson (#540)', () => {
  it('reads one JSON object', () => {
    expect(parseModelJson('{"a": 1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseModelJson('  \n{"a": [1, 2]}\n')).toEqual({ ok: true, value: { a: [1, 2] } });
  });

  it('reads the object out of a Markdown fence or a sentence around it', () => {
    expect(parseModelJson('```json\n{"a": 1}\n```')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseModelJson('Here it is: {"a": {"b": 2}} Hope it helps.')).toEqual({ ok: true, value: { a: { b: 2 } } });
  });

  it('refuses an empty reply, text, an array, a bare value and a broken object', () => {
    expect(parseModelJson('')).toEqual({ ok: false, problem: 'the reply was empty' });
    for (const content of ['not JSON', '[1, 2]', '42', '"text"', 'null', '{"a": 1', '{"a": }'])
      expect(parseModelJson(content), content).toEqual({ ok: false, problem: 'the reply was not one JSON object' });
  });
});

describe('validatorOf and describeIssues (#540)', () => {
  const schema = z.strictObject({ name: z.string().max(3), items: z.array(z.number()) });

  it('answers the value when it fits', () => {
    expect(validatorOf(schema)({ name: 'abc', items: [1] })).toEqual({ ok: true, value: { name: 'abc', items: [1] } });
  });

  it('names each issue by its path, without the value itself', () => {
    const result = validatorOf(schema)({ name: 'a secret too long', items: ['x'] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problem).toContain('name:');
    expect(result.problem).toContain('items.0:');
    expect(result.problem).not.toContain('a secret too long');
  });

  it('names at most eight issues and keeps the problem short', () => {
    const many = z.strictObject(Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}`, z.string()])));
    const parsed = many.safeParse({});
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const problem = describeIssues(parsed.error);
    expect(problem).toContain('and 4 more');
    expect(problem.length).toBeLessThanOrEqual(600);
  });
});

describe("the gateway's own schemas (#540)", () => {
  it('takes five to eight interview questions, each with its text, purpose and one to three sections', () => {
    const question = (i: number) => ({ text: `Question ${i}?`, purpose: 'Fills the story gap.', sections: ['story'] });
    const five = Array.from({ length: 5 }, (_, i) => question(i));
    expect(interviewSchema.safeParse({ questions: five }).success).toBe(true);
    expect(interviewSchema.safeParse({ questions: five.slice(0, 4) }).success).toBe(false);
    expect(interviewSchema.safeParse({ questions: [...five, ...five] }).success).toBe(false);
    expect(interviewSchema.safeParse({ questions: ['Why?', 'How?', 'What?', 'Who?', 'When?'] }).success).toBe(false);
    const swap = (patch: object) => ({ questions: [...five.slice(1), { ...question(9), ...patch }] });
    expect(interviewSchema.safeParse(swap({ text: 'a'.repeat(221) })).success).toBe(false);
    expect(interviewSchema.safeParse(swap({ text: '<b>Why?</b>' })).success).toBe(false);
    expect(interviewSchema.safeParse(swap({ sections: [] })).success).toBe(false);
    expect(interviewSchema.safeParse(swap({ sections: ['story', 'voice', 'bios', 'cover'] })).success).toBe(false);
    expect(interviewSchema.safeParse(swap({ sections: ['Story'] })).success).toBe(false);
    expect(interviewSchema.safeParse(swap({ purpose: undefined })).success).toBe(false);
    expect(interviewSchema.safeParse(swap({ extra: 1 })).success).toBe(false);
  });

  it("reads the guardrail's classification in the gateway's words", () => {
    expect(classificationSchema.parse({ in_domain: false, reason: 'A recipe.' })).toEqual({
      inDomain: false,
      reason: 'A recipe.',
    });
    expect(classificationSchema.safeParse({ in_domain: 'yes', reason: 'x' }).success).toBe(false);
    expect(classificationSchema.safeParse({ in_domain: true }).success).toBe(false);
    expect(classificationSchema.safeParse({ in_domain: true, reason: 'x', extra: 1 }).success).toBe(false);
  });

  it("reads the coach's answer with its domain flag and notes", () => {
    expect(
      coachAnswerSchema.parse({ in_domain: true, answer: 'Lead with one promise.', notes: ['bio-formulas'] }),
    ).toEqual({
      inDomain: true,
      answer: 'Lead with one promise.',
      notes: ['bio-formulas'],
    });
    expect(coachAnswerSchema.parse({ in_domain: false, answer: '', notes: [] })).toEqual({
      inDomain: false,
      answer: '',
      notes: [],
    });
    expect(coachAnswerSchema.parse({ in_domain: true, answer: 'A.' })).toMatchObject({ notes: [] });
  });

  it("refuses a coach's answer that is empty within the domain, too long, HTML, or with odd notes", () => {
    expect(coachAnswerSchema.safeParse({ in_domain: true, answer: ' ', notes: [] }).success).toBe(false);
    expect(coachAnswerSchema.safeParse({ in_domain: true, answer: 'a'.repeat(4_001), notes: [] }).success).toBe(false);
    expect(coachAnswerSchema.safeParse({ in_domain: true, answer: '<p>Hi</p>', notes: [] }).success).toBe(false);
    expect(coachAnswerSchema.safeParse({ in_domain: true, answer: 'A.', notes: ['Not A Slug'] }).success).toBe(false);
    expect(coachAnswerSchema.safeParse({ answer: 'A.', notes: [] }).success).toBe(false);
    expect(coachAnswerSchema.safeParse({ in_domain: true, answer: 'A.', notes: [], extra: 1 }).success).toBe(false);
  });
});

describe('textsOf (#540)', () => {
  it('collects every string of a nested value', () => {
    expect(textsOf({ a: 'one', b: [{ c: 'two' }, 3, null, true], d: { e: 'three' } })).toEqual(['one', 'two', 'three']);
    expect(textsOf(5)).toEqual([]);
  });
});
