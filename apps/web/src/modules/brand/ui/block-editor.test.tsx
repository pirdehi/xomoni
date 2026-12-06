// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { Block, BookSection } from '../domain/blocks';
import { BLOCKS_FULL, ITEMS_FULL } from '../domain/book-editor';
import { SectionEditor } from './block-editor';

/** The section editor with its own state, and the section as it is now. */
function Harness({ initial }: { initial: BookSection }) {
  const [section, setSection] = useState(initial);
  return (
    <>
      <SectionEditor section={section} onChange={setSection} />
      <output data-testid="section">{JSON.stringify(section)}</output>
    </>
  );
}

const sectionOf = (blocks: Block[], title = 'Voice and tone'): BookSection => ({ key: 'voice', title, blocks });
const now = () => JSON.parse(screen.getByTestId('section').textContent) as BookSection;
const block = (n: number, name: string) => screen.getByRole('group', { name: `Block ${String(n)}: ${name}` });

/** Replaces a field's text with `text`, as a person would by selecting it all and typing or pasting. */
async function replace(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  if (text) {
    await userEvent.click(field);
    await userEvent.paste(text);
  }
}

describe('a section’s title and blocks (#543)', () => {
  it('edits the title, and says when it is empty or too long', async () => {
    render(<Harness initial={sectionOf([])} />);
    const title = screen.getByRole('textbox', { name: /Section title/ });
    await replace(title, 'How I sound');
    expect(now().title).toBe('How I sound');
    await replace(title, '');
    expect(screen.getByText('Write something here.')).toBeInTheDocument();
    await replace(title, 'x'.repeat(201));
    expect(screen.getByText('At most 200 characters.')).toBeInTheDocument();
    expect(screen.getByText('This section has no blocks. Add one below.')).toBeInTheDocument();
  });

  it('adds each kind of block at the end from Add a block', async () => {
    render(<Harness initial={sectionOf([])} />);
    for (const name of ['Heading', 'Paragraph', 'List', 'Quote', 'Label and value pairs', 'Colour swatches', 'Fonts']) {
      await userEvent.click(screen.getByRole('button', { name: 'Add a block' }));
      await userEvent.click(await screen.findByRole('menuitem', { name }));
    }
    expect(now().blocks.map((b) => b.type)).toEqual([
      'heading',
      'paragraph',
      'list',
      'quote',
      'pairs',
      'swatches',
      'typography',
    ]);
    expect(block(6, 'Colour swatches')).toBeInTheDocument();
    expect(block(7, 'Fonts')).toBeInTheDocument();
  });

  it('moves and deletes blocks, never off either end', async () => {
    render(
      <Harness
        initial={sectionOf([
          { type: 'heading', text: 'One' },
          { type: 'paragraph', text: 'Two' },
          { type: 'paragraph', text: 'Three' },
        ])}
      />,
    );
    expect(within(block(1, 'Heading')).getByRole('button', { name: 'Move block 1 up' })).toBeDisabled();
    expect(within(block(3, 'Paragraph')).getByRole('button', { name: 'Move block 3 down' })).toBeDisabled();
    await userEvent.click(within(block(1, 'Heading')).getByRole('button', { name: 'Move block 1 down' }));
    expect(now().blocks.map((b) => ('text' in b ? b.text : ''))).toEqual(['Two', 'One', 'Three']);
    await userEvent.click(within(block(3, 'Paragraph')).getByRole('button', { name: 'Move block 3 up' }));
    expect(now().blocks.map((b) => ('text' in b ? b.text : ''))).toEqual(['Two', 'Three', 'One']);
    await userEvent.click(within(block(1, 'Paragraph')).getByRole('button', { name: 'Delete block 1' }));
    expect(now().blocks.map((b) => ('text' in b ? b.text : ''))).toEqual(['Three', 'One']);
  });

  it('holds a section to 40 blocks, saying so', () => {
    render(<Harness initial={sectionOf(Array.from({ length: 40 }, () => ({ type: 'paragraph', text: 'x' })))} />);
    expect(screen.queryByRole('button', { name: 'Add a block' })).not.toBeInTheDocument();
    expect(screen.getByText(BLOCKS_FULL)).toBeInTheDocument();
  });
});

describe('each kind of block (#543)', () => {
  it('edits a heading and a paragraph as text, with no HTML and within 2,000 characters', async () => {
    render(
      <Harness
        initial={sectionOf([
          { type: 'heading', text: 'Hi' },
          { type: 'paragraph', text: 'Body' },
        ])}
      />,
    );
    const heading = within(block(1, 'Heading')).getByRole('textbox', { name: 'Heading' });
    await replace(heading, 'Plain & clear <3');
    expect(now().blocks[0]).toEqual({ type: 'heading', text: 'Plain & clear <3' });
    const paragraph = within(block(2, 'Paragraph')).getByRole('textbox', { name: 'Paragraph' });
    await replace(paragraph, 'Line one\nLine two');
    expect(now().blocks[1]).toEqual({ type: 'paragraph', text: 'Line one\nLine two' });
    await replace(paragraph, '<b>bold</b>');
    expect(within(block(2, 'Paragraph')).getByText('Plain text only, with no HTML tags.')).toBeInTheDocument();
    await replace(paragraph, 'x'.repeat(2001));
    expect(within(block(2, 'Paragraph')).getByText('At most 2000 characters.')).toBeInTheDocument();
    await replace(paragraph, '');
    expect(within(block(2, 'Paragraph')).getByText('Write something here.')).toBeInTheDocument();
  });

  it('edits a quote, keeping who said it only when written', async () => {
    render(<Harness initial={sectionOf([{ type: 'quote', text: 'Say less.' }])} />);
    const by = within(block(1, 'Quote')).getByRole('textbox', { name: 'Said by (optional)' });
    await replace(by, 'Ada');
    expect(now().blocks[0]).toEqual({ type: 'quote', text: 'Say less.', by: 'Ada' });
    await replace(within(block(1, 'Quote')).getByRole('textbox', { name: 'Quote' }), 'Say more.');
    expect(now().blocks[0]).toEqual({ type: 'quote', text: 'Say more.', by: 'Ada' });
    await replace(by, '');
    expect(now().blocks[0]).toEqual({ type: 'quote', text: 'Say more.' });
  });

  it('adds, edits, moves and removes a list’s items, keeping at least one', async () => {
    render(<Harness initial={sectionOf([{ type: 'list', items: ['Clear'] }])} />);
    const list = block(1, 'List');
    expect(within(list).getByRole('button', { name: 'Delete item 1' })).toBeDisabled();
    await userEvent.click(within(list).getByRole('button', { name: 'Add an item' }));
    expect(within(list).getByText('Write something here.')).toBeInTheDocument();
    await replace(within(list).getByRole('textbox', { name: 'Item 2' }), 'Kind');
    await userEvent.click(within(list).getByRole('button', { name: 'Move item 2 up' }));
    expect(now().blocks[0]).toEqual({ type: 'list', items: ['Kind', 'Clear'] });
    await userEvent.click(within(list).getByRole('button', { name: 'Move item 1 down' }));
    await userEvent.click(within(list).getByRole('button', { name: 'Delete item 1' }));
    expect(now().blocks[0]).toEqual({ type: 'list', items: ['Kind'] });
  });

  it('holds a list to 30 items, saying so', () => {
    render(
      <Harness
        initial={sectionOf([{ type: 'list', items: Array.from({ length: 30 }, (_, i) => `Item ${String(i)}`) }])}
      />,
    );
    expect(screen.getByRole('button', { name: 'Add an item' })).toBeDisabled();
    expect(screen.getByText(ITEMS_FULL)).toBeInTheDocument();
  });

  it('edits label and value rows', async () => {
    render(<Harness initial={sectionOf([{ type: 'pairs', items: [{ label: 'Role', value: 'Writer' }] }])} />);
    const pairs = block(1, 'Label and value pairs');
    await userEvent.click(within(pairs).getByRole('button', { name: 'Add a row' }));
    await replace(within(pairs).getByRole('textbox', { name: 'Label 2' }), 'For');
    await replace(within(pairs).getByRole('textbox', { name: 'Value 2' }), 'Founders');
    await replace(within(pairs).getByRole('textbox', { name: 'Value 1' }), 'Technical writer');
    expect(now().blocks[0]).toEqual({
      type: 'pairs',
      items: [
        { label: 'Role', value: 'Technical writer' },
        { label: 'For', value: 'Founders' },
      ],
    });
    await userEvent.click(within(pairs).getByRole('button', { name: 'Move row 2 up' }));
    await userEvent.click(within(pairs).getByRole('button', { name: 'Delete row 2' }));
    expect(now().blocks[0]).toEqual({ type: 'pairs', items: [{ label: 'For', value: 'Founders' }] });
  });

  it('edits colour swatches, checking each colour is #RRGGBB before it reaches a style', async () => {
    render(<Harness initial={sectionOf([{ type: 'swatches', items: [{ name: 'Ink', hex: '#1F2937' }] }])} />);
    const swatches = block(1, 'Colour swatches');
    const chip = () => swatches.querySelector('span[aria-hidden="true"]') as HTMLElement;
    expect(chip().style.backgroundColor).not.toBe('');
    const hex = within(swatches).getByRole('textbox', { name: 'Colour 1 (#RRGGBB)' });
    await replace(hex, 'red; background:url(x)');
    expect(within(swatches).getByText('A colour is #RRGGBB.')).toBeInTheDocument();
    expect(chip().getAttribute('style')).toBeNull();
    await replace(hex, '#2563EB');
    expect(within(swatches).queryByText('A colour is #RRGGBB.')).not.toBeInTheDocument();
    await userEvent.click(within(swatches).getByRole('button', { name: 'Add a colour' }));
    await replace(within(swatches).getByRole('textbox', { name: 'Colour name 2' }), 'Paper');
    expect(now().blocks[0]).toEqual({
      type: 'swatches',
      items: [
        { name: 'Ink', hex: '#2563EB' },
        { name: 'Paper', hex: '#808080' },
      ],
    });
    await userEvent.click(within(swatches).getByRole('button', { name: 'Move colour 1 down' }));
    await userEvent.click(within(swatches).getByRole('button', { name: 'Delete colour 2' }));
    expect(now().blocks[0]).toEqual({ type: 'swatches', items: [{ name: 'Paper', hex: '#808080' }] });
  });

  it('uses fields and buttons only: nothing editable as HTML', () => {
    const { container } = render(
      <Harness
        initial={sectionOf([
          { type: 'heading', text: 'h' },
          { type: 'paragraph', text: 'p' },
          { type: 'list', items: ['l'] },
          { type: 'quote', text: 'q' },
          { type: 'pairs', items: [{ label: 'a', value: 'b' }] },
          { type: 'swatches', items: [{ name: 'n', hex: '#000000' }] },
        ])}
      />,
    );
    expect(container.querySelector('[contenteditable]')).toBeNull();
  });
});

describe('the fonts and the palette (#566)', () => {
  const pair: Block = {
    type: 'typography',
    heading: { font: 'Fraunces', why: 'Soft and crafted.' },
    body: { font: 'Inter' },
  };

  it('picks each role’s font from the list only, grouped by kind, with a live specimen of each', async () => {
    render(<Harness initial={sectionOf([pair])} />);
    const fonts = block(1, 'Fonts');
    const heading = within(fonts).getByRole('combobox', { name: 'Heading font' });
    expect(heading).toHaveValue('Fraunces');
    expect(within(heading).getAllByRole('option')).toHaveLength(15);
    expect([...heading.querySelectorAll('optgroup')].map((group) => group.label)).toEqual([
      'Serif',
      'Sans serif',
      'Distinctive',
    ]);
    await userEvent.selectOptions(heading, 'Playfair Display');
    await userEvent.selectOptions(within(fonts).getByRole('combobox', { name: 'Body font' }), 'Source Sans 3');
    expect(now().blocks[0]).toEqual({
      type: 'typography',
      heading: { font: 'Playfair Display', why: 'Soft and crafted.' },
      body: { font: 'Source Sans 3' },
    });
    const specimen = within(fonts).getByRole('figure', { name: 'Heading font: Playfair Display' });
    expect(within(specimen).getByText('Playfair Display').style.fontFamily).toContain('Playfair Display');
    expect(within(fonts).getByRole('figure', { name: 'Body font: Source Sans 3' })).toBeInTheDocument();
  });

  it('keeps why a font fits as typed, an emptied field as none, and says when it breaks the rules', async () => {
    render(<Harness initial={sectionOf([pair])} />);
    const fonts = block(1, 'Fonts');
    await replace(within(fonts).getByRole('textbox', { name: /Why the body font fits/ }), 'Calm for long reading.');
    expect(now().blocks[0]).toMatchObject({ body: { font: 'Inter', why: 'Calm for long reading.' } });
    await replace(within(fonts).getByRole('textbox', { name: /Why the heading font fits/ }), '');
    expect(now().blocks[0]).toMatchObject({ heading: { font: 'Fraunces' } });
    expect((now().blocks[0] as Extract<Block, { type: 'typography' }>).heading).not.toHaveProperty('why');
    await replace(within(fonts).getByRole('textbox', { name: /Why the body font fits/ }), '<style>*{}</style>');
    expect(within(fonts).getByText('Plain text only, with no HTML tags.')).toBeInTheDocument();
  });

  it('says a stored font outside the list can’t be kept, and never draws it', () => {
    const forged = { ...pair, heading: { font: 'Comic Sans' } } as unknown as Block;
    render(<Harness initial={sectionOf([forged])} />);
    const fonts = block(1, 'Fonts');
    expect(within(fonts).getByText('Choose a font from the list.')).toBeInTheDocument();
    expect(within(fonts).queryByRole('figure', { name: /Comic Sans/ })).toBeNull();
  });

  it('checks the palette as it is edited, and takes the suggestion with Use', async () => {
    render(
      <Harness
        initial={sectionOf([
          {
            type: 'swatches',
            items: [
              { name: 'Ink', hex: '#1F2937' },
              { name: 'Paper', hex: '#FAFAF7' },
            ],
          },
        ])}
      />,
    );
    const swatches = block(1, 'Colour swatches');
    expect(within(swatches).getByRole('note')).toHaveTextContent('Text and background read well');
    await replace(within(swatches).getByRole('textbox', { name: 'Colour 1 (#RRGGBB)' }), '#9A8F80');
    const note = within(swatches).getByRole('note', { name: 'Contrast to check' });
    expect(note).toHaveTextContent('Ink (#9A8F80) on Paper (#FAFAF7) is 3.0:1.');
    const use = within(note).getByRole('button', { name: /^Use #[0-9A-F]{6}$/ });
    const hex = use.textContent.replace('Use ', '');
    await userEvent.click(use);
    expect(now().blocks[0]).toEqual({
      type: 'swatches',
      items: [
        { name: 'Ink', hex },
        { name: 'Paper', hex: '#FAFAF7' },
      ],
    });
    expect(within(swatches).getByRole('note')).toHaveTextContent('Text and background read well');
  });
});
