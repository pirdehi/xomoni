import { describe, expect, it } from 'vitest';
import { BLOCK_LIMITS, HEX_COLOUR, blockSchema, parseBook, parseSection } from './blocks';
import { BOOK_SECTION_KEYS } from './book';

/** A section with `blocks`, as the AI returns it. */
function section(blocks: unknown[], key = 'voice'): Record<string, unknown> {
  return { key, title: 'Voice and tone', blocks };
}

/** Whether one block passes. */
function passes(block: unknown): boolean {
  return blockSchema.safeParse(block).success;
}

/** A whole book: every section in order, each with one paragraph. */
function book(): Record<string, unknown>[] {
  return BOOK_SECTION_KEYS.map((key) => section([{ type: 'paragraph', text: `About ${key}.` }], key));
}

describe('the blocks', () => {
  it('are the six kinds of the contract', () => {
    expect(passes({ type: 'heading', text: 'Who you are' })).toBe(true);
    expect(passes({ type: 'paragraph', text: 'You explain things.' })).toBe(true);
    expect(passes({ type: 'list', items: ['Clear', 'Warm'] })).toBe(true);
    expect(passes({ type: 'quote', text: 'Know thyself.' })).toBe(true);
    expect(passes({ type: 'quote', text: 'Know thyself.', by: 'Delphi' })).toBe(true);
    expect(passes({ type: 'pairs', items: [{ label: 'Tone', value: 'Warm' }] })).toBe(true);
    expect(passes({ type: 'swatches', items: [{ name: 'Ink', hex: '#1A2b3C' }] })).toBe(true);
  });

  it('refuse any other kind, or a field a kind doesn’t have', () => {
    expect(passes({ type: 'html', text: '<b>hi</b>' })).toBe(false);
    expect(passes({ type: 'image', src: 'x.png' })).toBe(false);
    expect(passes({ type: 'paragraph', text: 'Hi', html: '<b>hi</b>' })).toBe(false);
    expect(passes({ type: 'heading', text: 'Hi', level: 2 })).toBe(false);
    expect(passes({ text: 'Hi' })).toBe(false);
    expect(passes('Hi')).toBe(false);
  });

  it('keep text as plain text, at most 2,000 characters and never blank', () => {
    expect(passes({ type: 'paragraph', text: '<script>alert(1)</script>' })).toBe(false);
    expect(passes({ type: 'list', items: ['Fine', 'Bold <b>this</b>'] })).toBe(false);
    expect(passes({ type: 'pairs', items: [{ label: '<i>Tone</i>', value: 'Warm' }] })).toBe(false);
    expect(passes({ type: 'paragraph', text: 'Under 5 years: < 5, and growing' })).toBe(true);
    expect(passes({ type: 'paragraph', text: 'x'.repeat(BLOCK_LIMITS.textLength) })).toBe(true);
    expect(passes({ type: 'paragraph', text: 'x'.repeat(BLOCK_LIMITS.textLength + 1) })).toBe(false);
    expect(passes({ type: 'paragraph', text: '🦉'.repeat(BLOCK_LIMITS.textLength) })).toBe(true);
    expect(passes({ type: 'heading', text: '   ' })).toBe(false);
    expect(passes({ type: 'quote', text: 'Hi', by: '' })).toBe(false);
    expect(passes({ type: 'list', items: ['ok', 'x'.repeat(2001)] })).toBe(false);
    expect(passes({ type: 'pairs', items: [{ label: 'Tone', value: '' }] })).toBe(false);
  });

  it('hold 1 to 30 items in a list, pairs or swatches', () => {
    const thirty = Array.from({ length: BLOCK_LIMITS.listItems }, (_, i) => `Item ${i}`);
    expect(passes({ type: 'list', items: thirty })).toBe(true);
    expect(passes({ type: 'list', items: [...thirty, 'One more'] })).toBe(false);
    expect(passes({ type: 'list', items: [] })).toBe(false);
    expect(passes({ type: 'pairs', items: [] })).toBe(false);
    const swatches = Array.from({ length: 31 }, (_, i) => ({ name: `C${i}`, hex: '#000000' }));
    expect(passes({ type: 'swatches', items: swatches })).toBe(false);
  });

  it('take a colour only as #RRGGBB', () => {
    expect('#a1B2c3').toMatch(HEX_COLOUR);
    for (const hex of ['#abc', 'a1b2c3', '#a1b2c3ff', '#g1b2c3', 'red', '#a1b2c3 '])
      expect(passes({ type: 'swatches', items: [{ name: 'Bad', hex }] })).toBe(false);
  });
});

describe('parseSection', () => {
  it('passes a section of the contract’s shape', () => {
    const result = parseSection(section([{ type: 'heading', text: 'Voice' }]), 'voice');
    expect(result).toEqual({
      ok: true,
      value: { key: 'voice', title: 'Voice and tone', blocks: [{ type: 'heading', text: 'Voice' }] },
    });
  });

  it('takes up to 40 blocks, and none', () => {
    const forty = Array.from({ length: BLOCK_LIMITS.blocksPerSection }, () => ({ type: 'paragraph', text: 'P.' }));
    expect(parseSection(section(forty)).ok).toBe(true);
    expect(parseSection(section([...forty, { type: 'paragraph', text: 'One more.' }])).ok).toBe(false);
    expect(parseSection(section([])).ok).toBe(true);
  });

  it('says where a block is wrong', () => {
    const result = parseSection(
      section([
        { type: 'paragraph', text: 'Fine.' },
        { type: 'list', items: [] },
      ]),
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems[0]).toMatch(/^blocks\.1\.items: /);
  });

  it('refuses an unknown section, a blank or long title, and a missing list of blocks', () => {
    expect(parseSection(section([], 'appendix'))).toEqual({ ok: false, problems: ['key: No such section.'] });
    expect(parseSection({ key: 'voice', title: ' ', blocks: [] }).ok).toBe(false);
    expect(parseSection({ key: 'voice', title: 'x'.repeat(201), blocks: [] }).ok).toBe(false);
    expect(parseSection({ key: 'voice', title: 'Voice' }).ok).toBe(false);
    expect(parseSection({ key: 'voice', title: 'Voice', blocks: [], extra: 1 }).ok).toBe(false);
    expect(parseSection(null).ok).toBe(false);
  });

  it('refuses another section than the one asked for', () => {
    expect(parseSection(section([]), 'bios')).toEqual({ ok: false, problems: ['key: Expected the section "bios".'] });
  });
});

describe('parseBook', () => {
  it('passes all twenty sections in order', () => {
    const result = parseBook(book());
    expect(result.ok).toBe(true);
    expect(result.ok && result.value.map((s) => s.key)).toEqual(BOOK_SECTION_KEYS);
  });

  it('refuses a book with a section missing, repeated or out of order', () => {
    const sections = book();
    expect(parseBook(sections.slice(1))).toEqual({
      ok: false,
      problems: ['A book has all twenty sections, each once, in order.'],
    });
    expect(parseBook([sections[0], ...sections.slice(0, 19)]).ok).toBe(false);
    expect(parseBook([sections[1], sections[0], ...sections.slice(2)]).ok).toBe(false);
    expect(parseBook([...sections, sections[0]]).ok).toBe(false);
    expect(parseBook([]).ok).toBe(false);
  });

  it('refuses a book with a bad block', () => {
    const sections = book();
    sections[3] = section([{ type: 'swatches', items: [{ name: 'X', hex: 'blue' }] }], 'primary-archetype');
    const result = parseBook(sections);
    expect(!result.ok && result.problems[0]).toMatch(/^3\.blocks\.0\.items\.0\.hex: /);
  });

  it('refuses what isn’t a list', () => {
    expect(parseBook({ cover: {} }).ok).toBe(false);
  });
});

describe('the typography block (#566)', () => {
  const pair = { type: 'typography', heading: { font: 'Fraunces', why: 'Soft and crafted.' }, body: { font: 'Inter' } };

  it('takes a heading font and a body font from the list, each with an optional why', () => {
    expect(passes(pair)).toBe(true);
    expect(
      passes({ ...pair, heading: { font: 'Playfair Display' }, body: { font: 'Source Serif 4', why: 'Calm.' } }),
    ).toBe(true);
  });

  it('refuses a font outside the list, named any other way, or a CSS value in its place', () => {
    for (const font of ['Comic Sans MS', 'inter', 'INTER', ' Inter', 'Inter; background: url(x)', 'serif', '', 7]) {
      expect(passes({ ...pair, heading: { font } }), String(font)).toBe(false);
      expect(passes({ ...pair, body: { font } }), String(font)).toBe(false);
    }
    expect(blockSchema.safeParse({ ...pair, body: { font: 'Comic Sans MS' } }).error?.issues[0]?.message).toBe(
      'Choose a font from the list.',
    );
  });

  it('refuses a role or a field it doesn’t have: a style, a URL, a weight', () => {
    expect(passes({ type: 'typography', heading: { font: 'Inter' } })).toBe(false);
    expect(passes({ ...pair, style: 'font-family: x' })).toBe(false);
    expect(passes({ ...pair, heading: { font: 'Inter', url: 'https://fonts.googleapis.com/css2?family=Inter' } })).toBe(
      false,
    );
    expect(passes({ ...pair, body: { font: 'Inter', weight: 700 } })).toBe(false);
    expect(passes({ ...pair, heading: 'Inter' })).toBe(false);
  });

  it('keeps why a font fits as plain text, at most 2,000 characters and never blank', () => {
    expect(passes({ ...pair, body: { font: 'Inter', why: '<style>body{}</style>' } })).toBe(false);
    expect(passes({ ...pair, body: { font: 'Inter', why: 'x'.repeat(2001) } })).toBe(false);
    expect(passes({ ...pair, body: { font: 'Inter', why: '🦉'.repeat(2000) } })).toBe(true);
    expect(passes({ ...pair, body: { font: 'Inter', why: ' ' } })).toBe(false);
  });

  it('is a block like any other in a section, within its 40', () => {
    expect(parseSection(section([pair], 'visual'), 'visual').ok).toBe(true);
    expect(
      parseSection(
        section(
          Array.from({ length: 41 }, () => pair),
          'visual',
        ),
      ).ok,
    ).toBe(false);
  });
});
