// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COMING_PAGES, ComingPlace, NOT_OPEN_YET, SEE_POSTS_ON_X, comingMark, isComingChannel } from './coming';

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
    expect(within(today).getByRole('link', { name: 'See your posts on X in My Channels' })).toHaveAttribute(
      'href',
      '/dashboard/content',
    );
  });

  it('shows My Cloud (#696): the files from Telegram, folders, the memori folder and uploads, with nothing in it yet', () => {
    render(<ComingPlace place="cloud" />);
    expect(screen.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeInTheDocument();
    expect(screen.getByText('Coming')).toBeInTheDocument();
    expect(screen.getByText(NOT_OPEN_YET)).toBeInTheDocument();
    const holds = screen.getByRole('region', { name: 'What it will hold' });
    expect(
      within(holds)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(COMING_PAGES.cloud.holds);
    expect(within(holds).getByText(/folder named memori on your computer/)).toBeInTheDocument();
    const today = screen.getByRole('region', { name: 'Until then' });
    expect(
      within(today)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Open My Brand Book', '/brand/book'],
      ['Ask your brand coach', '/brand/coach'],
    ]);
  });

  it('keeps Telegram’s name out of its title: Telegram is only where the files are', () => {
    // The Telegram API's terms (2.3): an app's title may not carry Telegram's name. The place's title is Xomoni's own.
    expect(COMING_PAGES.cloud.title).not.toMatch(/telegram/i);
  });

  it('shows no made-up data: no number, no date, and nothing to fill in', () => {
    for (const place of ['calendar', 'content', 'cloud', 'linkedin', 'instagram'] as const) {
      const { container, unmount } = render(<ComingPlace place={place} />);
      // The only digits are the brand book's 90-day plan, a section's name.
      expect(container.textContent.replace('90-day', '')).not.toMatch(/\d/);
      expect(container.querySelectorAll('input, textarea, select, button, table, time')).toHaveLength(0);
      unmount();
    }
  });
});

describe('the page of a channel coming in My Channels (#676)', () => {
  it.each([
    ['linkedin', 'LinkedIn'],
    ['instagram', 'Instagram'],
  ] as const)(
    'shows %s marked Soon, saying its tools will live in My Channels, and holding nothing',
    (place, title) => {
      render(<ComingPlace place={place} />);
      expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      expect(screen.getByText('Soon')).toBeInTheDocument();
      expect(screen.queryByText('Coming')).not.toBeInTheDocument();
      expect(screen.getByText(`Your tools for ${title} will live here, in My Channels, beside X.`)).toBeInTheDocument();
      expect(screen.getByText(NOT_OPEN_YET)).toBeInTheDocument();
      const holds = screen.getByRole('region', { name: 'What it will hold' });
      expect(
        within(holds)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(COMING_PAGES[place].holds);
      expect(within(holds).getByText('Nothing posted without your approval')).toBeInTheDocument();
      expect(within(holds).getByText(/official/)).toBeInTheDocument();
    },
  );

  it('leads to X’s posts in My Channels and to the brand book, what there is today', () => {
    render(<ComingPlace place="linkedin" />);
    const today = screen.getByRole('region', { name: 'Until then' });
    expect(
      within(today)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      [SEE_POSTS_ON_X, '/dashboard/content'],
      ['Read your content pillars in My Brand Book', '/brand/book'],
    ]);
  });

  it('tells a channel from My brand’s places, and marks each as its menu does', () => {
    expect(isComingChannel('linkedin')).toBe(true);
    expect(isComingChannel('instagram')).toBe(true);
    expect(isComingChannel('calendar')).toBe(false);
    expect(isComingChannel('content')).toBe(false);
    expect(isComingChannel('cloud')).toBe(false);
    expect([comingMark('linkedin'), comingMark('instagram')]).toEqual(['Soon', 'Soon']);
    expect([comingMark('calendar'), comingMark('content'), comingMark('cloud')]).toEqual([
      'Coming',
      'Coming',
      'Coming',
    ]);
  });

  it('never says Tools for X', () => {
    for (const page of Object.values(COMING_PAGES)) expect(JSON.stringify(page)).not.toContain('Tools for X');
  });
});
