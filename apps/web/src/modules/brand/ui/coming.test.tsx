// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COMING_PAGES, ComingPlace, NOT_OPEN_YET } from './coming';

describe('the page of a coming place (#630)', () => {
  it('shows My Calendar marked Coming, what it will hold, and that it holds nothing yet', () => {
    render(<ComingPlace place="calendar" />);
    expect(screen.getByRole('heading', { level: 1, name: 'My Calendar' })).toBeInTheDocument();
    expect(screen.getByText('Coming')).toBeInTheDocument();
    expect(screen.getByText(NOT_OPEN_YET)).toBeInTheDocument();
    const holds = screen.getByRole('region', { name: 'What it will hold' });
    expect(
      within(holds)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(COMING_PAGES.calendar.holds);
    expect(within(holds).getByText('Nothing posted without your approval')).toBeInTheDocument();
  });

  it('leads to what there is today instead: the brand book and the coach', () => {
    render(<ComingPlace place="calendar" />);
    const today = screen.getByRole('region', { name: 'Until then' });
    expect(
      within(today)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Read your 90-day plan in My Brand Book', '/brand/book'],
      ['Ask your brand coach', '/brand/coach'],
    ]);
  });

  it('shows My Content, with the way to the brand book and to the posts on X today', () => {
    render(<ComingPlace place="content" />);
    expect(screen.getByRole('heading', { level: 1, name: 'My Content' })).toBeInTheDocument();
    expect(screen.getByText('Coming')).toBeInTheDocument();
    expect(screen.getByText('Nothing published without your approval')).toBeInTheDocument();
    const today = screen.getByRole('region', { name: 'Until then' });
    expect(within(today).getByRole('link', { name: 'See your posts on X in Tools for X' })).toHaveAttribute(
      'href',
      '/dashboard/content',
    );
  });

  it('shows no made-up data: no number, no date, and nothing to fill in', () => {
    for (const place of ['calendar', 'content'] as const) {
      const { container, unmount } = render(<ComingPlace place={place} />);
      // The only digits are the brand book's 90-day plan, a section's name.
      expect(container.textContent.replace('90-day', '')).not.toMatch(/\d/);
      expect(container.querySelectorAll('input, textarea, select, button, table, time')).toHaveLength(0);
      unmount();
    }
  });
});
