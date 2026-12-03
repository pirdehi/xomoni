// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BOOK_ID, MADE_BOOK, sampleBook, sampleSection, version } from '@test/fakes/brand-book';
import { BOOK_SECTIONS } from '../domain/book';
import { recordBookExport } from '../server/actions';
import { BOOK_NOT_A_DIAGNOSIS } from './book-content';
import { BookPrint } from './book-print';

vi.mock('../server/actions', () => ({ recordBookExport: vi.fn() }));
const record = vi.mocked(recordBookExport);
const print = vi.fn();

beforeEach(() => {
  record.mockReset();
  record.mockResolvedValue({ recorded: true });
  print.mockReset();
  vi.stubGlobal('print', print);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const named = () =>
  version(undefined, {
    sections: sampleBook().map((section) =>
      section.key === 'cover'
        ? {
            ...sampleSection('cover'),
            blocks: [{ type: 'heading' as const, text: 'Ada Lovelace' }, ...section.blocks.slice(1)],
          }
        : section,
    ),
  });

describe('the brand book’s print view (#543)', () => {
  it('has a cover page with the title, the name on the cover, the date and the note', () => {
    render(<BookPrint book={{ ...MADE_BOOK, title: 'Ada’s brand' }} version={named()} />);
    const cover = screen.getByRole('region', { name: 'Ada’s brand' });
    expect(within(cover).getByText('Personal brand book')).toBeInTheDocument();
    expect(within(cover).getByRole('heading', { level: 2, name: 'Ada Lovelace' })).toBeInTheDocument();
    expect(within(cover).getByText('Version of 2 December 2026')).toBeInTheDocument();
    expect(within(cover).getByText(BOOK_NOT_A_DIAGNOSIS)).toBeInTheDocument();
  });

  it('lists the contents and every section after the cover, on its own page, with no site chrome', () => {
    const { container } = render(<BookPrint book={MADE_BOOK} version={named()} />);
    const contents = screen.getByRole('navigation', { name: 'Contents' });
    expect(
      within(contents)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(BOOK_SECTIONS.slice(1).map((section) => section.title));
    for (const section of BOOK_SECTIONS.slice(1))
      expect(
        screen.getByRole('heading', { level: 2, name: new RegExp(`\\. ${section.title.replace(/[()?]/g, '.')}$`) }),
      ).toBeInTheDocument();
    expect(container.querySelector('[data-print="book"]')).not.toBeNull();
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
    expect(screen.getByText(`${BOOK_NOT_A_DIAGNOSIS} Made with Xomoni.`)).toBeInTheDocument();
  });

  it('keeps its bar off paper', () => {
    render(<BookPrint book={MADE_BOOK} version={named()} />);
    expect(screen.getByRole('region', { name: 'Print your brand book' })).toHaveAttribute('data-print', 'hide');
    expect(screen.getByRole('link', { name: 'Back to your brand book' })).toHaveAttribute('href', '/brand/book');
  });

  it('records the export, then opens the print dialog', async () => {
    render(<BookPrint book={MADE_BOOK} version={named()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(record).toHaveBeenCalledWith(BOOK_ID);
    expect(record.mock.invocationCallOrder[0]).toBeLessThan(print.mock.invocationCallOrder[0] ?? 0);
  });

  it('prints even when the export couldn’t be recorded', async () => {
    record.mockRejectedValueOnce(new Error('offline'));
    render(<BookPrint book={MADE_BOOK} version={named()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });

  it('shows a version that can’t be read as stored', () => {
    render(<BookPrint book={MADE_BOOK} version={version(undefined, { sections: 'odd' })} />);
    expect(screen.getByText(/in a shape the page can’t show/)).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Contents' })).not.toBeInTheDocument();
  });
});
