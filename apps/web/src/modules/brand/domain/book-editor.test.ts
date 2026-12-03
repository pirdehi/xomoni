import { describe, expect, it } from 'vitest';
import type { Block, BookSection } from './blocks';
import {
  BLOCKS_FULL,
  BLOCK_NAMES,
  BLOCK_TYPES,
  BOOK_SAVE_MAX_BYTES,
  DEFAULT_BOOK_TITLE,
  ITEMS_FULL,
  NEW_TYPOGRAPHY,
  applyChanges,
  blockProblems,
  canAddBlock,
  canAddItem,
  canRemoveItem,
  changedSections,
  checkBookSave,
  draftValid,
  insertAt,
  jsonBytes,
  moveItem,
  nameOnCover,
  newBlock,
  removeAt,
  replaceAt,
  sameSection,
  sectionProblemCount,
  titleProblem,
  withCoverName,
  withFont,
  withFontWhy,
  withQuoteBy,
} from './book-editor';
import { BOOK_ID, VERSIONS, sampleBook, sampleSection } from '@test/fakes/brand-book';

describe('new blocks (#543)', () => {
  it('offers the seven kinds, each with its name, the fonts last (#566)', () => {
    expect(BLOCK_TYPES).toEqual(['heading', 'paragraph', 'list', 'quote', 'pairs', 'swatches', 'typography']);
    expect(BLOCK_NAMES.typography).toBe('Fonts');
    for (const type of BLOCK_TYPES) expect(BLOCK_NAMES[type]).toBeTruthy();
  });

  it('starts each kind empty, for the person to fill in', () => {
    expect(newBlock('heading')).toEqual({ type: 'heading', text: '' });
    expect(newBlock('paragraph')).toEqual({ type: 'paragraph', text: '' });
    expect(newBlock('quote')).toEqual({ type: 'quote', text: '' });
    expect(newBlock('list')).toEqual({ type: 'list', items: [''] });
    expect(newBlock('pairs')).toEqual({ type: 'pairs', items: [{ label: '', value: '' }] });
    expect(newBlock('swatches')).toEqual({ type: 'swatches', items: [{ name: '', hex: '#808080' }] });
    // A font pair has no empty state: it starts on a plain pair of the list, which the person changes.
    expect(newBlock('typography')).toEqual({
      type: 'typography',
      heading: { font: NEW_TYPOGRAPHY.heading },
      body: { font: NEW_TYPOGRAPHY.body },
    });
    expect(blockProblems(newBlock('typography'))).toEqual({});
  });

  it('says an empty new block can’t be saved yet, and where', () => {
    expect(blockProblems(newBlock('paragraph'))).toEqual({ text: 'Write something here.' });
    expect(blockProblems(newBlock('pairs'))).toEqual({
      'items.0.label': 'Write something here.',
      'items.0.value': 'Write something here.',
    });
    expect(blockProblems(newBlock('swatches'))).toEqual({ 'items.0.name': 'Write something here.' });
  });
});

describe('moving, adding and removing (#543)', () => {
  const list = ['a', 'b', 'c'];

  it('inserts, removes and replaces at a place, leaving the list as it was otherwise', () => {
    expect(insertAt(list, 1, 'x')).toEqual(['a', 'x', 'b', 'c']);
    expect(insertAt(list, 99, 'x')).toEqual(['a', 'b', 'c', 'x']);
    expect(insertAt(list, -3, 'x')).toEqual(['x', 'a', 'b', 'c']);
    expect(removeAt(list, 1)).toEqual(['a', 'c']);
    expect(removeAt(list, 7)).toEqual(list);
    expect(replaceAt(list, 2, 'z')).toEqual(['a', 'b', 'z']);
    expect(replaceAt(list, 5, 'z')).toEqual(list);
    expect(list).toEqual(['a', 'b', 'c']);
  });

  it('moves an entry up and down, and refuses a move off either end', () => {
    expect(moveItem(list, 0, 1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(list, 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moveItem(list, 0, -1)).toEqual(list);
    expect(moveItem(list, 2, 3)).toEqual(list);
    expect(moveItem(list, 5, 0)).toEqual(list);
    expect(moveItem(list, 1, 1)).toEqual(list);
  });

  it('holds a section to 40 blocks and a list to 30 entries, keeping at least one entry', () => {
    const block: Block = { type: 'paragraph', text: 'x' };
    expect(canAddBlock(Array.from({ length: 39 }, () => block))).toBe(true);
    expect(canAddBlock(Array.from({ length: 40 }, () => block))).toBe(false);
    expect(canAddItem(Array.from({ length: 29 }, () => 'x'))).toBe(true);
    expect(canAddItem(Array.from({ length: 30 }, () => 'x'))).toBe(false);
    expect(canRemoveItem(['x'])).toBe(false);
    expect(canRemoveItem(['x', 'y'])).toBe(true);
    expect(BLOCKS_FULL).toContain('at most 40 blocks');
    expect(ITEMS_FULL).toContain('at most 30 entries');
  });

  it('keeps a quote’s attribution only when one is written', () => {
    const quote = { type: 'quote' as const, text: 'Say less.', by: 'Ada' };
    expect(withQuoteBy(quote, '')).toEqual({ type: 'quote', text: 'Say less.' });
    expect(withQuoteBy(quote, 'Grace')).toEqual({ type: 'quote', text: 'Say less.', by: 'Grace' });
  });
});

describe('a block’s problems (#543)', () => {
  it('names each broken field in the blocks’ own words', () => {
    expect(blockProblems({ type: 'heading', text: 'Fine' })).toEqual({});
    expect(blockProblems({ type: 'paragraph', text: 'x'.repeat(2001) })).toEqual({ text: 'At most 2000 characters.' });
    expect(blockProblems({ type: 'paragraph', text: '<script>alert(1)</script>' })).toEqual({
      text: 'Plain text only, with no HTML tags.',
    });
    expect(blockProblems({ type: 'quote', text: 'Yes.', by: '   ' })).toEqual({ by: 'Write something here.' });
    expect(blockProblems({ type: 'list', items: ['fine', ''] })).toEqual({ 'items.1': 'Write something here.' });
    expect(blockProblems({ type: 'swatches', items: [{ name: 'Ink', hex: 'blue' }] })).toEqual({
      'items.0.hex': 'A colour is #RRGGBB.',
    });
  });

  it('lets a literal < in prose through, and counts characters as the database does', () => {
    expect(blockProblems({ type: 'paragraph', text: 'Clients with < 5 years, x <= 3, <3' })).toEqual({});
    expect(blockProblems({ type: 'paragraph', text: '😀'.repeat(2000) })).toEqual({});
  });

  it('says when a list holds too many entries or none', () => {
    expect(blockProblems({ type: 'list', items: Array.from({ length: 31 }, () => 'x') })).toHaveProperty('items');
    expect(blockProblems({ type: 'list', items: [] })).toHaveProperty('items');
  });

  it('checks a section’s title, and counts a section’s problems', () => {
    expect(titleProblem('Your story')).toBeNull();
    expect(titleProblem('')).toBe('Write something here.');
    expect(titleProblem('x'.repeat(201))).toBe('At most 200 characters.');
    const section: BookSection = {
      key: 'story',
      title: '',
      blocks: [newBlock('paragraph'), { type: 'heading', text: 'ok' }, newBlock('pairs')],
    };
    expect(sectionProblemCount(section)).toBe(4);
    expect(draftValid([section])).toBe(false);
    expect(draftValid(sampleBook())).toBe(true);
  });
});

describe('what changed (#543)', () => {
  it('finds the sections that differ, field by field', () => {
    const base = sampleBook();
    const draft = base.map((section) => (section.key === 'voice' ? { ...section, title: 'How I sound' } : section));
    expect(Object.keys(changedSections(base, draft))).toEqual(['voice']);
    expect(changedSections(base, base)).toEqual({});
    expect(sameSection(sampleSection('story'), sampleSection('story'))).toBe(true);
    expect(sameSection(sampleSection('story'), sampleSection('story', 'Another'))).toBe(false);
  });

  it('puts the changes in place of their sections, in the book’s order', () => {
    const base = sampleBook();
    const voice = sampleSection('voice', 'How I sound');
    const merged = applyChanges(base, { voice });
    expect(merged).toHaveLength(20);
    expect(merged.find((section) => section.key === 'voice')).toEqual(voice);
    expect(merged.map((section) => section.key)).toEqual(base.map((section) => section.key));
  });

  it('reads and sets the name on the cover: its first heading, or one put first', () => {
    const cover = sampleSection('cover');
    expect(nameOnCover(cover)).toBe('Your brand book');
    const named = withCoverName(cover, 'Ada Lovelace');
    expect(nameOnCover(named)).toBe('Ada Lovelace');
    expect(named.blocks).toHaveLength(cover.blocks.length);
    const bare: BookSection = { key: 'cover', title: 'Cover', blocks: [{ type: 'paragraph', text: 'Hi' }] };
    expect(nameOnCover(bare)).toBe('');
    expect(withCoverName(bare, 'Ada').blocks[0]).toEqual({ type: 'heading', text: 'Ada' });
    const full: BookSection = {
      key: 'cover',
      title: 'Cover',
      blocks: Array.from({ length: 40 }, () => ({ type: 'paragraph' as const, text: 'x' })),
    };
    expect(withCoverName(full, 'Ada')).toEqual(full);
  });
});

describe('what a save sends (#543)', () => {
  const save = (over: Record<string, unknown> = {}) => ({
    book: BOOK_ID,
    base: VERSIONS.generated,
    sections: { voice: sampleSection('voice', 'How I sound') },
    ...over,
  });

  it('takes the book, the version it started from, the title and the changed sections', () => {
    const check = checkBookSave(save({ title: 'Ada’s brand' }));
    expect(check).toEqual({
      ok: true,
      save: { book: BOOK_ID, base: VERSIONS.generated, title: 'Ada’s brand', sections: save().sections },
    });
    expect(checkBookSave({ book: BOOK_ID, base: VERSIONS.generated, title: 'Only the title' })).toMatchObject({
      ok: true,
      save: { sections: {} },
    });
    expect(DEFAULT_BOOK_TITLE).toBe('My brand book');
  });

  it('refuses what isn’t a save: bad, missing or extra fields, nothing to change, unknown sections', () => {
    for (const bad of [
      null,
      'save',
      [save()],
      {},
      save({ book: 'not-an-id' }),
      save({ base: undefined }),
      save({ extra: true }),
      { book: BOOK_ID, base: VERSIONS.generated },
      save({ sections: { nonsense: sampleSection('voice') } }),
      save({ sections: { voice: sampleSection('story') } }),
      save({ sections: 'voice' }),
      save({ sections: { voice: 'text' } }),
    ])
      expect(checkBookSave(bad), JSON.stringify(bad)).toEqual({ ok: false, problem: 'bad_input' });
  });

  it('refuses a section or title that breaks the blocks’ rules: HTML, an empty field, the limits', () => {
    const html = { ...sampleSection('voice'), blocks: [{ type: 'paragraph', text: '<img src=x onerror=alert(1)>' }] };
    const empty = { ...sampleSection('voice'), blocks: [{ type: 'heading', text: '' }] };
    const long = { ...sampleSection('voice'), blocks: [{ type: 'paragraph', text: 'x'.repeat(2001) }] };
    const many = {
      ...sampleSection('voice'),
      blocks: Array.from({ length: 41 }, () => ({ type: 'paragraph', text: 'x' })),
    };
    const items = {
      ...sampleSection('voice'),
      blocks: [{ type: 'list', items: Array.from({ length: 31 }, () => 'x') }],
    };
    const colour = { ...sampleSection('voice'), blocks: [{ type: 'swatches', items: [{ name: 'Ink', hex: 'red' }] }] };
    const unknown = { ...sampleSection('voice'), blocks: [{ type: 'html', text: 'x' }] };
    for (const section of [html, empty, long, many, items, colour, unknown])
      expect(checkBookSave(save({ sections: { voice: section } }))).toEqual({ ok: false, problem: 'invalid_book' });
    for (const title of ['', '<b>Me</b>', 'x'.repeat(201), 42])
      expect(checkBookSave(save({ title }))).toEqual({ ok: false, problem: 'invalid_book' });
  });

  it('refuses a save too large to send at once', () => {
    const huge = { ...sampleSection('voice'), blocks: [{ type: 'paragraph', text: 'x'.repeat(BOOK_SAVE_MAX_BYTES) }] };
    expect(checkBookSave(save({ sections: { voice: huge } }))).toEqual({ ok: false, problem: 'book_too_large' });
    expect(jsonBytes({ text: 'é' })).toBe(13);
  });
});

describe('a typography block in the editor (#566)', () => {
  const pair: Extract<Block, { type: 'typography' }> = {
    type: 'typography',
    heading: { font: 'Fraunces', why: 'Soft and crafted.' },
    body: { font: 'Inter' },
  };

  it('changes one role’s font from the list and keeps why it fits', () => {
    expect(withFont(pair, 'heading', 'Playfair Display')).toEqual({
      ...pair,
      heading: { font: 'Playfair Display', why: 'Soft and crafted.' },
    });
    expect(withFont(pair, 'body', 'Source Sans 3')).toEqual({ ...pair, body: { font: 'Source Sans 3' } });
  });

  it('keeps why a font fits as typed, and an empty field as none', () => {
    expect(withFontWhy(pair, 'body', 'Calm and clear.')).toEqual({
      ...pair,
      body: { font: 'Inter', why: 'Calm and clear.' },
    });
    expect(withFontWhy(pair, 'heading', '')).toEqual({ ...pair, heading: { font: 'Fraunces' } });
  });

  it('says where a why breaks the rules: blank, HTML or too long', () => {
    expect(blockProblems(withFontWhy(pair, 'heading', '   '))).toEqual({ 'heading.why': 'Write something here.' });
    expect(blockProblems(withFontWhy(pair, 'body', '<style>p{}</style>'))).toEqual({
      'body.why': 'Plain text only, with no HTML tags.',
    });
    expect(blockProblems(withFontWhy(pair, 'body', 'x'.repeat(2001)))).toEqual({
      'body.why': 'At most 2000 characters.',
    });
  });

  it('says a font outside the list can’t be saved', () => {
    const forged = { ...pair, heading: { font: 'Comic Sans' } } as unknown as Block;
    expect(blockProblems(forged)).toEqual({ 'heading.font': 'Choose a font from the list.' });
  });

  it('takes a save with a typography block, and refuses one with a font outside the list or an injected style', () => {
    const visual = (block: unknown) => ({ key: 'visual', title: 'Visual direction', blocks: [block] });
    const save = (block: unknown) => ({ book: BOOK_ID, base: VERSIONS.generated, sections: { visual: visual(block) } });
    expect(checkBookSave(save(pair))).toMatchObject({ ok: true, save: { sections: { visual: visual(pair) } } });
    expect(checkBookSave(save({ ...pair, body: { font: 'Inter; background: url(x)' } }))).toEqual({
      ok: false,
      problem: 'invalid_book',
    });
    expect(checkBookSave(save({ ...pair, style: 'color: red' }))).toEqual({ ok: false, problem: 'invalid_book' });
    expect(checkBookSave(save({ ...pair, heading: { font: 'Fraunces', css: 'x' } }))).toEqual({
      ok: false,
      problem: 'invalid_book',
    });
  });

  it('starts a new pair on two fonts of the list, a serif for headings and a sans for text', () => {
    expect(NEW_TYPOGRAPHY).toEqual({ heading: 'Source Serif 4', body: 'Inter' });
  });
});
