// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MADE_BOOK, VERSIONS, sampleBook, version } from '@test/fakes/brand-book';
import { BOOK_SECTIONS } from '../domain/book';
import { BOOK_NOT_A_DIAGNOSIS } from './book-content';
import { BookContents, BookReader, sectionAnchor, versionLine } from './book-reader';

describe('the brand book to read (#543)', () => {
  it('shows its title, the version shown, the way on, and that it is insight', () => {
    render(
      <BookReader
        book={{ ...MADE_BOOK, title: 'Ada’s brand' }}
        version={version(VERSIONS.edited, { source: 'edited' })}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Ada’s brand' })).toBeInTheDocument();
    expect(screen.getByText('Version of 2 December 2026 · Edited by you')).toBeInTheDocument();
    expect(screen.getByText(BOOK_NOT_A_DIAGNOSIS)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit your book' })).toHaveAttribute('href', '/brand/book/edit');
    expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', '/brand/book/print');
    expect(screen.getByRole('link', { name: 'Versions' })).toHaveAttribute('href', '/brand/book/versions');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('has a table of contents of the twenty sections, each a link to its section', () => {
    const { container } = render(<BookReader book={MADE_BOOK} version={version()} />);
    const contents = screen.getByRole('navigation', { name: 'Contents' });
    const links = within(contents).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(BOOK_SECTIONS.map((section) => section.title));
    expect(links[13]).toHaveAttribute('href', '#section-voice');
    expect(container.querySelector(`#${sectionAnchor('voice')}`)).toHaveTextContent('Voice and tone');
    expect(screen.getByRole('heading', { level: 2, name: '14. Voice and tone' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Voice and tone, in short' })).toBeInTheDocument();
  });

  it('shows text that looks like markup as the text it is, never as HTML', () => {
    const sections = sampleBook().map((section) =>
      section.key === 'story'
        ? { ...section, blocks: [{ type: 'paragraph' as const, text: 'I wrote <img src=x onerror=alert(1)> once.' }] }
        : section,
    );
    const { container } = render(<BookContents sections={sections} />);
    expect(screen.getByText('I wrote <img src=x onerror=alert(1)> once.')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows a version that can’t be read as stored, with no contents', () => {
    render(<BookContents sections={{ odd: true }} />);
    expect(screen.queryByRole('navigation', { name: 'Contents' })).not.toBeInTheDocument();
    expect(screen.getByText(/in a shape the page can’t show/)).toBeInTheDocument();
  });

  it('says a version has no sections when it is empty', () => {
    render(<BookContents sections={[]} />);
    expect(screen.getByText('This version has no sections.')).toBeInTheDocument();
  });

  it('words a version’s date and source', () => {
    expect(versionLine(version())).toBe('2 December 2026 · Made by the brand AI');
    expect(versionLine(version(VERSIONS.edited, { source: 'restored' }))).toBe(
      '2 December 2026 · Restored from an earlier version',
    );
  });
});
