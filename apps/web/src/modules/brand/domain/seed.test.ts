import fixtureForm from '@test/fixtures/brand-rater-form.json';
import { describe, expect, it } from 'vitest';
import { instrumentSchema } from './instrument';
import { raterFormSchema } from './rater-form';
import {
  FRAMEWORK_LAYERS,
  KB_SLUG_PATTERN,
  KB_TAG_PATTERN,
  PROMPT_KEYS,
  type Seed,
  isPromptKey,
  kbFrontmatterSchema,
  promptFrontmatterSchema,
  seedProblems,
} from './seed';

/** A note's frontmatter in the contract's shape; `over` replaces fields. */
function note(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    slug: 'archetype-sage',
    title: 'The Sage archetype',
    tags: ['layer:self', 'topic:archetypes', 'section:primary-archetype', 'section:secondary-archetype'],
    sources: [{ cite: 'Mark, M., & Pearson, C. S. (2001). The Hero and the Outlaw. McGraw-Hill.', url: '' }],
    version: 1,
    ...over,
  };
}

/** The first problem with a note's frontmatter, or null. */
function noteProblem(json: unknown): string | null {
  const result = kbFrontmatterSchema.safeParse(json);
  if (result.success) return null;
  const issue = result.error.issues[0]!;
  return `${issue.path.join('.')}: ${issue.message}`;
}

const likert = (key: string) =>
  instrumentSchema.parse({
    key,
    version: 1,
    kind: 'likert',
    title: 'T',
    intro: 'I',
    scale: { min: 1, max: 2, labels: ['No', 'Yes'] },
    dimensions: [{ key: 'd', name: 'D', description: 'D.' }],
    items: [{ key: 'i', text: 'I.', dimension: 'd' }],
  });

const professional = instrumentSchema.parse({
  key: 'professional',
  version: 1,
  kind: 'questionnaire',
  title: 'T',
  intro: 'I',
  items: [{ key: 'role', text: 'Role?', type: 'text' }],
});

/** A complete seed: the four tests, every prompt and one note. */
function completeSeed(): Seed {
  return {
    instruments: [likert('archetypes'), likert('big-five'), likert('values'), professional],
    kb: [{ slug: 'n', title: 'N', body: 'B', tags: ['t'], sources: [{ cite: 'C', url: '' }], version: 1 }],
    prompts: PROMPT_KEYS.map((key) => ({ key, version: 1, body: 'P' })),
    raterForms: [],
  };
}

/** The synthetic rater form, `over` replacing fields. */
const raterForm = (over: Record<string, unknown> = {}) => raterFormSchema.parse({ ...fixtureForm, ...over });

describe('the prompt keys', () => {
  it('are the seven task prompts, the reports’ two (#636) and one per section', () => {
    expect(PROMPT_KEYS.slice(0, 9)).toEqual([
      'analysis.archetype',
      'analysis.personality',
      'analysis.professional',
      'interview',
      'coach',
      'guardrail.classify',
      'guardrail.refusal',
      'report.basic',
      'report.advanced',
    ]);
    expect(PROMPT_KEYS).toHaveLength(29);
    expect(PROMPT_KEYS).toContain('book.cover');
    expect(PROMPT_KEYS).toContain('book.plan-90');
    expect(new Set(PROMPT_KEYS).size).toBe(29);
  });

  it('are told apart from anything else', () => {
    expect(isPromptKey('coach')).toBe(true);
    expect(isPromptKey('book.appendix')).toBe(false);
    expect(isPromptKey('system')).toBe(false);
    expect(isPromptKey(1)).toBe(false);
  });
});

describe('a knowledge-base note’s frontmatter', () => {
  it('passes the contract’s example', () => {
    expect(noteProblem(note())).toBeNull();
    expect(noteProblem(note({ sources: [{ cite: 'A source.', url: 'https://ipip.ori.org/' }] }))).toBeNull();
  });

  it('takes slugs and tags of the documented shape', () => {
    expect('archetype-sage').toMatch(KB_SLUG_PATTERN);
    expect('Archetype').not.toMatch(KB_SLUG_PATTERN);
    expect('a'.repeat(81)).not.toMatch(KB_SLUG_PATTERN);
    expect('topic:archetypes').toMatch(KB_TAG_PATTERN);
    expect('evidence').toMatch(KB_TAG_PATTERN);
    expect('topic:').not.toMatch(KB_TAG_PATTERN);
    expect('a:b:c').not.toMatch(KB_TAG_PATTERN);
    expect('Topic:x').not.toMatch(KB_TAG_PATTERN);
    expect(FRAMEWORK_LAYERS).toEqual(['self', 'substance', 'position', 'expression', 'foundation']);
  });

  it('refuses a tag for a section or a layer that doesn’t exist, and a repeated tag', () => {
    expect(noteProblem(note({ tags: ['section:appendix'] }))).toBe('tags.0: No section "appendix".');
    expect(noteProblem(note({ tags: ['layer:soul'] }))).toBe('tags.0: No layer "soul".');
    expect(noteProblem(note({ tags: ['layer:foundation', 'topic:ethics'] }))).toBeNull();
    expect(noteProblem(note({ tags: ['topic:voice', 'topic:voice'] }))).toBe(
      'tags.1: The tag "topic:voice" is there twice.',
    );
  });

  it('refuses a note without tags or sources, or with a source link that isn’t a web page', () => {
    expect(noteProblem(note({ tags: [] }))).toMatch(/^tags: /);
    expect(noteProblem(note({ sources: [] }))).toMatch(/^sources: /);
    expect(noteProblem(note({ sources: [{ cite: 'X', url: 'javascript:alert(1)' }] }))).toMatch(/^sources\.0\.url: /);
    expect(noteProblem(note({ sources: [{ cite: 'X', url: 'ftp://example.com/x' }] }))).toMatch(/^sources\.0\.url: /);
    expect(noteProblem(note({ sources: [{ cite: ' ', url: '' }] }))).toMatch(/^sources\.0\.cite: /);
    expect(noteProblem(note({ sources: [{ cite: 'X' }] }))).toMatch(/^sources\.0\.url: /);
  });

  it('refuses a field the contract doesn’t have, and a bad version', () => {
    expect(noteProblem(note({ author: 'Someone' }))).not.toBeNull();
    expect(noteProblem(note({ version: 0 }))).toMatch(/^version: /);
    expect(noteProblem(note({ version: '1' }))).toMatch(/^version: /);
  });
});

describe('a prompt’s frontmatter', () => {
  it('names one of the prompt keys and a version', () => {
    expect(promptFrontmatterSchema.safeParse({ key: 'book.voice', version: 3 }).success).toBe(true);
    expect(promptFrontmatterSchema.safeParse({ key: 'book.appendix', version: 1 }).success).toBe(false);
    expect(promptFrontmatterSchema.safeParse({ key: 'coach' }).success).toBe(false);
    expect(promptFrontmatterSchema.safeParse({ key: 'coach', version: 1, model: 'x' }).success).toBe(false);
  });
});

describe('seedProblems', () => {
  it('passes a complete seed', () => {
    expect(seedProblems(completeSeed())).toEqual([]);
  });

  it('wants the four tests, every prompt and a note', () => {
    const seed = completeSeed();
    expect(
      seedProblems({
        instruments: seed.instruments.slice(1),
        kb: [],
        prompts: seed.prompts.filter((prompt) => prompt.key !== 'coach'),
        raterForms: [],
      }),
    ).toEqual([
      'instruments/archetypes.json: missing; the brand book has four tests.',
      'prompts/coach.md: missing.',
      'kb/: no notes; the brand AI draws only on its knowledge base.',
    ]);
  });

  it('lets a partial seed leave things out', () => {
    expect(seedProblems({ instruments: [], kb: [], prompts: [], raterForms: [] }, { partial: true })).toEqual([]);
  });

  it('takes the raters’ form, and refuses any other key, even in a partial seed (#619)', () => {
    expect(seedProblems({ ...completeSeed(), raterForms: [raterForm()] })).toEqual([]);
    expect(
      seedProblems(
        { instruments: [], kb: [], prompts: [], raterForms: [raterForm({ key: 'friends-form' })] },
        { partial: true },
      ),
    ).toEqual(['rater-forms/friends-form.json: not the raters\' form; links are made for "perception-rater" only.']);
  });

  it('refuses a test that isn’t one of the four, or has the wrong kind, even in a partial seed', () => {
    const wrongKind = { ...likert('professional') };
    expect(
      seedProblems(
        { instruments: [likert('mbti'), wrongKind], kb: [], prompts: [], raterForms: [] },
        { partial: true },
      ),
    ).toEqual([
      'instruments/mbti.json: not one of the four tests (archetypes, big-five, values, professional).',
      'instruments/professional.json: "professional" is a questionnaire test.',
    ]);
  });
});
