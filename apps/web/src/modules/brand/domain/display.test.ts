import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS } from './book';
import { EMPTY_DOCUMENT, readBlock, readBlocks, readBook, readDocument, readSection } from './display';

const ALL_KINDS = [
  { type: 'heading', text: 'Who I am' },
  { type: 'paragraph', text: 'A pastry chef in Lyon.' },
  { type: 'list', items: ['Croissants', 'Teaching'] },
  { type: 'quote', text: 'Butter first.', by: 'Grace' },
  { type: 'pairs', items: [{ label: 'Archetype', value: 'The Sage' }] },
  { type: 'swatches', items: [{ name: 'Flour', hex: '#F5F0E6' }] },
];

describe('readBlock (#545)', () => {
  it('reads each of the six kinds of block as stored', () => {
    expect(ALL_KINDS.map((b) => readBlock(b))).toEqual(ALL_KINDS.map((block) => ({ block, skipped: 0 })));
  });

  it('keeps text exactly as written, HTML included, as plain text', () => {
    const html = '<img src=x onerror=alert(1)> **bold**  ';
    expect(readBlock({ type: 'paragraph', text: html }).block).toEqual({ type: 'paragraph', text: html });
  });

  it('drops a quote’s blank author and ignores unknown fields', () => {
    expect(readBlock({ type: 'quote', text: 'Hi', by: '  ', style: 'red' }).block).toEqual({
      type: 'quote',
      text: 'Hi',
    });
  });

  it('leaves out and counts what it can’t read, never throwing', () => {
    for (const odd of [
      null,
      7,
      'text',
      [],
      {},
      { type: 'video', url: 'x' },
      { type: 'heading' },
      { type: 'paragraph', text: ' ' },
    ]) {
      expect(readBlock(odd)).toEqual({ block: null, skipped: 1 });
    }
    expect(readBlock({ type: 'list', items: 'not a list' })).toEqual({ block: null, skipped: 1 });
    expect(readBlock({ type: 'list', items: [] })).toEqual({ block: null, skipped: 1 });
  });

  it('drops the entries of a list, pairs or swatches it can’t read, and counts them', () => {
    expect(readBlock({ type: 'list', items: ['One', 2, null, ''] })).toEqual({
      block: { type: 'list', items: ['One'] },
      skipped: 3,
    });
    expect(readBlock({ type: 'pairs', items: [{ label: 'A', value: 'B' }, { label: 'C' }, 'x'] })).toEqual({
      block: { type: 'pairs', items: [{ label: 'A', value: 'B' }] },
      skipped: 2,
    });
  });

  it('never takes a colour that isn’t #RRGGBB, so nothing but a colour reaches a style', () => {
    expect(
      readBlock({
        type: 'swatches',
        items: [
          { name: 'Ink', hex: '#112233' },
          { name: 'Bad', hex: 'red; background: url(x)' },
          { name: 'Short', hex: '#123' },
        ],
      }),
    ).toEqual({ block: { type: 'swatches', items: [{ name: 'Ink', hex: '#112233' }] }, skipped: 2 });
    expect(readBlock({ type: 'swatches', items: [{ name: 'Bad', hex: 'javascript:1' }] })).toEqual({
      block: null,
      skipped: 2,
    });
  });
});

describe('readBlocks and readSection', () => {
  it('keeps the readable blocks in order and counts the rest', () => {
    expect(readBlocks([ALL_KINDS[0], { type: 'nope' }, ALL_KINDS[1]])).toEqual({
      blocks: [ALL_KINDS[0], ALL_KINDS[1]],
      skipped: 1,
    });
    expect(readBlocks('not blocks')).toEqual({ blocks: [], skipped: 0 });
  });

  it('numbers one of the book’s sections and takes its title from the book when it has none', () => {
    expect(readSection({ key: 'voice', blocks: [] })).toEqual({
      key: 'voice',
      number: 14,
      title: 'Voice and tone',
      blocks: [],
      skipped: 0,
    });
    expect(readSection({ key: 'cover', title: 'My cover', blocks: [ALL_KINDS[0]] }).title).toBe('My cover');
  });

  it('reads an odd section as far as it can', () => {
    expect(readSection(null)).toEqual({ key: null, number: null, title: '', blocks: [], skipped: 0 });
    expect(readSection({ key: 'extra', title: 7, blocks: [ALL_KINDS[1]] })).toEqual({
      key: 'extra',
      number: null,
      title: '',
      blocks: [ALL_KINDS[1]],
      skipped: 0,
    });
  });
});

describe('readBook', () => {
  it('reads all twenty sections of a version, in the stored order', () => {
    const book = readBook(BOOK_SECTIONS.map((s) => ({ key: s.key, title: s.title, blocks: [ALL_KINDS[1]] })));
    expect(book.sections.map((s) => s.number)).toEqual(BOOK_SECTIONS.map((_, i) => i + 1));
    expect(book).toMatchObject({ skipped: 0, unreadable: false });
  });

  it('is empty for nothing, and unreadable for something that isn’t a list of sections', () => {
    expect(readBook(null)).toEqual(EMPTY_DOCUMENT);
    expect(readBook([])).toEqual(EMPTY_DOCUMENT);
    expect(readBook({ sections: 'x' })).toEqual({ ...EMPTY_DOCUMENT, unreadable: true });
    expect(readBook([7, 'x'])).toEqual({ ...EMPTY_DOCUMENT, unreadable: true });
  });

  it('counts what it left out across sections', () => {
    expect(
      readBook([
        { key: 'cover', blocks: [{ type: 'x' }, ALL_KINDS[0]] },
        { key: 'story', blocks: [{}] },
      ]).skipped,
    ).toBe(2);
  });
});

describe('readDocument (an analysis, whatever its shape)', () => {
  it('reads { title, blocks }', () => {
    expect(readDocument({ title: 'Your archetype', blocks: ALL_KINDS })).toEqual({
      sections: [{ key: null, number: null, title: 'Your archetype', blocks: ALL_KINDS, skipped: 0 }],
      skipped: 0,
      unreadable: false,
    });
  });

  it('reads { sections } and a list of sections', () => {
    const sections = [
      { key: 'summary', title: 'Summary', blocks: [ALL_KINDS[1]] },
      { key: 'strengths', title: 'Strengths', blocks: [ALL_KINDS[2]] },
    ];
    expect(readDocument({ sections }).sections.map((s) => s.title)).toEqual(['Summary', 'Strengths']);
    expect(readDocument(sections).sections.map((s) => s.title)).toEqual(['Summary', 'Strengths']);
  });

  it('reads a bare list of blocks', () => {
    expect(readDocument(ALL_KINDS).sections).toEqual([
      { key: null, number: null, title: '', blocks: ALL_KINDS, skipped: 0 },
    ]);
  });

  it('reads plain text: a string, or { text | summary | body | content }', () => {
    expect(readDocument('A Sage at heart.').sections[0]?.blocks).toEqual([
      { type: 'paragraph', text: 'A Sage at heart.' },
    ]);
    expect(readDocument({ text: 'A Sage at heart.' }).sections[0]?.blocks).toEqual([
      { type: 'paragraph', text: 'A Sage at heart.' },
    ]);
    expect(readDocument({ title: 'T', summary: 'S', body: 'B' }).sections).toEqual([
      {
        key: null,
        number: null,
        title: 'T',
        blocks: [
          { type: 'paragraph', text: 'S' },
          { type: 'paragraph', text: 'B' },
        ],
        skipped: 0,
      },
    ]);
  });

  it('is empty for nothing and unreadable for content it can’t read, never throwing', () => {
    expect(readDocument(null)).toEqual(EMPTY_DOCUMENT);
    expect(readDocument(undefined)).toEqual(EMPTY_DOCUMENT);
    expect(readDocument('  ')).toEqual(EMPTY_DOCUMENT);
    expect(readDocument([])).toEqual(EMPTY_DOCUMENT);
    expect(readDocument({})).toEqual(EMPTY_DOCUMENT);
    expect(readDocument(42)).toEqual({ ...EMPTY_DOCUMENT, unreadable: true });
    expect(readDocument({ scores: { sage: 80 } })).toEqual({ ...EMPTY_DOCUMENT, unreadable: true });
    expect(readDocument([{ type: 'video' }])).toEqual({ sections: [], skipped: 1, unreadable: true });
  });

  it('keeps long text whole', () => {
    const long = 'word '.repeat(400);
    expect(readDocument({ blocks: [{ type: 'paragraph', text: long }] }).sections[0]?.blocks[0]).toEqual({
      type: 'paragraph',
      text: long,
    });
  });
});

describe('readBlock’s typography block (#566)', () => {
  const pair = {
    type: 'typography',
    heading: { font: 'Fraunces', why: 'Soft and crafted.' },
    body: { font: 'Inter' },
  };

  it('reads a heading font and a body font of the list, with why each fits when there is a text', () => {
    expect(readBlock(pair)).toEqual({ block: pair, skipped: 0 });
    expect(readBlock({ ...pair, body: { font: 'Inter', why: '  ' }, extra: 1 })).toEqual({
      block: pair,
      skipped: 0,
    });
  });

  it('never takes a font outside the list, so a stored name can’t reach a style', () => {
    for (const font of ['Comic Sans', 'inter', 'Inter; background: url(x)', '', 3, null])
      expect(readBlock({ ...pair, heading: { font } }), String(font)).toEqual({ block: null, skipped: 1 });
  });

  it('needs both roles, each an object', () => {
    expect(readBlock({ type: 'typography', heading: { font: 'Inter' } })).toEqual({ block: null, skipped: 1 });
    expect(readBlock({ type: 'typography', heading: 'Inter', body: { font: 'Inter' } })).toEqual({
      block: null,
      skipped: 1,
    });
  });
});
