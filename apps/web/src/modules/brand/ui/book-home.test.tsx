// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MADE_BOOK, NEW_BOOK, jobs, version } from '@test/fakes/brand-book';
import { finishBrandBook, generateBookSection } from '../server/actions';
import { BookHome } from './book-home';

vi.mock('../server/actions', () => ({
  createBrandBook: vi.fn(),
  generateBookSection: vi.fn(),
  finishBrandBook: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(generateBookSection).mockReturnValue(new Promise(() => undefined));
  vi.mocked(finishBrandBook).mockReturnValue(new Promise(() => undefined));
});

describe('the brand book’s page (#543)', () => {
  it('shows the book to read once it has a version', () => {
    render(<BookHome book={MADE_BOOK} jobs={[]} current={version()} callsLeft={null} />);
    expect(screen.getByRole('navigation', { name: 'Contents' })).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('shows the book being made until then, and the way to create it before', () => {
    const { unmount } = render(<BookHome book={NEW_BOOK} jobs={jobs(2)} current={null} callsLeft={50} />);
    expect(screen.getByRole('progressbar', { name: 'Sections made' })).toBeInTheDocument();
    unmount();
    render(<BookHome book={null} jobs={[]} current={null} callsLeft={50} />);
    expect(screen.getByRole('button', { name: 'Create my brand book' })).toBeInTheDocument();
  });
});
