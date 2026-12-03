// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BOOK_SECTIONS } from '../domain/book';
import { BrandBlocks, BrandBookView, BrandContentView } from './blocks';

const ALL_KINDS = [
  { type: 'heading', text: 'Who I am' },
  { type: 'paragraph', text: 'A pastry chef in Lyon.\nTeaching on Saturdays.' },
  { type: 'list', items: ['Croissants', 'Teaching'] },
  { type: 'quote', text: 'Butter first.', by: 'Grace' },
  { type: 'pairs', items: [{ label: 'Archetype', value: 'The Sage' }] },
  { type: 'swatches', items: [{ name: 'Flour', hex: '#F5F0E6' }] },
] as const;

describe('BrandBlocks (#545)', () => {
  it('draws each of the six kinds of block', () => {
    const { container } = render(
      <BrandBlocks blocks={[...ALL_KINDS].map((b) => ({ ...b }) as never)} headingLevel={4} />,
    );
    expect(screen.getByRole('heading', { level: 4, name: 'Who I am' })).toBeInTheDocument();
    expect(container.querySelector('p')).toHaveTextContent('A pastry chef in Lyon. Teaching on Saturdays.', {
      normalizeWhitespace: true,
    });
    const lists = screen.getAllByRole('list');
    expect(
      within(lists[0]!)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Croissants', 'Teaching']);
    expect(container.querySelector('blockquote')).toHaveTextContent('Butter first.');
    expect(container.querySelector('figcaption')).toHaveTextContent('— Grace');
    expect(container.querySelector('dt')).toHaveTextContent('Archetype');
    expect(container.querySelector('dd')).toHaveTextContent('The Sage');
    const colours = screen.getByRole('list', { name: 'Colours' });
    expect(colours).toHaveTextContent('Flour#F5F0E6');
    // The colour is never alone: its name and value are words; the chip itself is hidden from screen readers.
    const chip = colours.querySelector('[aria-hidden]') as HTMLElement;
    expect(chip.style.backgroundColor).not.toBe('');
  });
});

describe('BrandBookView', () => {
  const book = BOOK_SECTIONS.map((s) => ({
    key: s.key,
    title: s.title,
    blocks: [{ type: 'paragraph', text: `About ${s.key}` }],
  }));

  it('draws every section of a version with its number and title, in order', () => {
    render(<BrandBookView sections={book} headingLevel={4} />);
    const headings = screen.getAllByRole('heading', { level: 4 });
    expect(headings).toHaveLength(20);
    expect(headings[0]).toHaveTextContent('1. Cover');
    expect(headings[19]).toHaveTextContent('20. Guardrails and how to measure');
    expect(screen.getByRole('region', { name: '14. Voice and tone' })).toHaveTextContent('About voice');
  });

  it('shows stored text as text, never as HTML', () => {
    const { container } = render(
      <BrandBookView
        sections={[
          { key: 'cover', title: '<b>Bold</b>', blocks: [{ type: 'paragraph', text: '<img src=x onerror=alert(1)>' }] },
        ]}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '1. <b>Bold</b>' })).toBeInTheDocument();
  });

  it('keeps long text whole', () => {
    const long = 'Pâtisserie '.repeat(180).trim();
    render(
      <BrandBookView sections={[{ key: 'story', title: 'Your story', blocks: [{ type: 'paragraph', text: long }] }]} />,
    );
    expect(screen.getByText(long)).toBeInTheDocument();
  });

  it('says what it left out, and shows odd sections as far as it can', () => {
    render(
      <BrandBookView
        sections={[
          {
            key: 'cover',
            blocks: [{ type: 'video' }, { type: 'heading', text: 'Grace' }, { type: 'list', items: [1, 'Two'] }],
          },
          { key: 'story', title: 'Your story', blocks: [] },
          null,
        ]}
      />,
    );
    expect(screen.getByRole('heading', { name: '1. Cover' })).toBeInTheDocument();
    expect(screen.getByText('2 parts couldn’t be shown.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '3. Your story' })).toHaveTextContent('Nothing in this section.');
  });

  it('says a version is empty, and shows content it can’t read as the stored JSON', () => {
    const { unmount } = render(<BrandBookView sections={[]} />);
    expect(screen.getByText('This version has no sections.')).toBeInTheDocument();
    unmount();
    render(<BrandBookView sections={{ odd: '<script>x</script>' }} />);
    expect(screen.getByRole('note')).toHaveTextContent('can’t show');
    expect(document.querySelector('pre')).toHaveTextContent('"odd": "<script>x</script>"');
    expect(document.querySelector('script')).toBeNull();
  });
});

describe('BrandContentView', () => {
  it('draws an analysis of blocks under its title', () => {
    render(<BrandContentView content={{ title: 'Your archetype', blocks: ALL_KINDS }} headingLevel={4} />);
    expect(screen.getByRole('heading', { level: 4, name: 'Your archetype' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 5, name: 'Who I am' })).toBeInTheDocument();
  });

  it('draws plain text, and says when there is nothing', () => {
    const { unmount } = render(<BrandContentView content={{ text: 'A Sage at heart.' }} />);
    expect(screen.getByText('A Sage at heart.')).toBeInTheDocument();
    unmount();
    render(<BrandContentView content={null} />);
    expect(screen.getByText('This has no content.')).toBeInTheDocument();
  });

  it('never draws a heading deeper than h6', () => {
    render(
      <BrandContentView content={{ title: 'Deep', blocks: [{ type: 'heading', text: 'Deeper' }] }} headingLevel={6} />,
    );
    expect(screen.getByRole('heading', { level: 6, name: 'Deep' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 6, name: 'Deeper' })).toBeInTheDocument();
  });
});

describe('the visual identity in the book (#566)', () => {
  const pair = {
    type: 'typography',
    heading: { font: 'Fraunces', why: 'Soft and crafted.' },
    body: { font: 'Inter' },
  } as const;

  it('draws a typography block as two specimens, each in its own font, with why it fits', () => {
    render(<BrandBlocks blocks={[pair]} />);
    const fonts = screen.getByRole('list', { name: 'Fonts' });
    const heading = within(fonts).getByRole('figure', { name: 'Heading font: Fraunces' });
    const body = within(fonts).getByRole('figure', { name: 'Body font: Inter' });
    expect(within(heading).getByText('Fraunces').style.fontFamily).toContain('Fraunces');
    expect(within(body).getByText('Inter').style.fontFamily).toContain('Inter');
    expect(heading).toHaveTextContent('Soft and crafted.');
    expect(heading).toHaveTextContent('Distinctive · A soft, characterful old-style serif');
    expect(body).toHaveTextContent('Body text');
  });

  it('never draws a stored font outside the list, nor a style that rode along', () => {
    const { container } = render(
      <BrandBookView
        sections={[
          {
            key: 'visual',
            title: 'Visual direction',
            blocks: [
              { type: 'typography', heading: { font: 'Inter; background: url(x)' }, body: { font: 'Inter' } },
              { type: 'typography', heading: { font: 'Inter', style: 'color: red' }, body: { font: 'Lora' }, css: 'x' },
            ],
          },
        ]}
      />,
    );
    expect(screen.queryByRole('figure', { name: /background/ })).toBeNull();
    expect(screen.getByRole('figure', { name: 'Heading font: Inter' })).toBeInTheDocument();
    expect(screen.getByText('1 part couldn’t be shown.')).toBeInTheDocument();
    expect(container.innerHTML).not.toContain('url(x)');
    expect(container.innerHTML).not.toContain('color: red');
  });

  it('checks a palette under it: quietly when it reads, calmly with a suggestion when it doesn’t', () => {
    const { unmount } = render(
      <BrandBlocks
        blocks={[
          {
            type: 'swatches',
            items: [
              { name: 'Ink', hex: '#1F2937' },
              { name: 'Paper', hex: '#FAFAF7' },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByRole('note')).toHaveTextContent(
      'Text and background read well. Ink (#1F2937) on Paper (#FAFAF7): 14.0:1, above the 4.5:1 that WCAG AA asks for body text.',
    );
    unmount();
    render(
      <BrandBlocks
        blocks={[
          {
            type: 'swatches',
            items: [
              { name: 'Stone', hex: '#9A8F80' },
              { name: 'Paper', hex: '#FAFAF7' },
            ],
          },
        ]}
      />,
    );
    const note = screen.getByRole('note', { name: 'Contrast to check' });
    expect(note).toHaveTextContent('Stone (#9A8F80) on Paper (#FAFAF7) is 3.0:1.');
    expect(note).toHaveTextContent(/A darker Stone, #[0-9A-F]{6}, gives 4\.\d:1\./);
    // Read-only: the book suggests, only the editor changes.
    expect(within(note).queryByRole('button')).toBeNull();
  });

  it('says nothing of contrast for a single colour', () => {
    render(<BrandBlocks blocks={[{ type: 'swatches', items: [{ name: 'Ink', hex: '#1F2937' }] }]} />);
    expect(screen.queryByRole('note')).toBeNull();
  });
});
