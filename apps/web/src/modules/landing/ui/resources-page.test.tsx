// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RESOURCE_CHANNELS } from '../domain/resources';
import { ResourcesPage } from './resources-page';

// A visitor: the session cookie names no one.
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null) => void) => {
    onChange(null);
    return () => undefined;
  },
}));

const main = () => screen.getByRole('main');

describe('ResourcesPage (#688)', () => {
  it('has one h1, its kicker and lead, and the three channels’ cards, each leading to its section', () => {
    render(<ResourcesPage />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Learn to build your brand');
    expect(main()).toHaveTextContent('Resources');
    expect(main()).toHaveTextContent(
      'Articles, conversations and videos on knowing your brand and showing it: on LinkedIn, on X and wherever you work.',
    );
    const cards = within(screen.getByRole('list', { name: 'Channels' })).getAllByRole('listitem');
    expect(cards.map((card) => within(card).getByRole('link').textContent)).toEqual(['Blog', 'Podcast', 'Videos']);
    expect(cards.map((card) => within(card).getByRole('link').getAttribute('href'))).toEqual([
      '#blog',
      '#podcast',
      '#videos',
    ]);
    for (const card of cards) expect(card).toHaveTextContent('Coming soon');
    // Each card's emblem is decoration beside its name.
    for (const card of cards) expect(card.querySelector('svg')?.closest('[aria-hidden]')).not.toBeNull();
  });

  it('gives each channel a section, named by its heading, with its honest empty state and nothing listed', () => {
    render(<ResourcesPage />);
    for (const channel of RESOURCE_CHANNELS) {
      const section = within(main()).getByRole('region', { name: channel.name });
      expect(section).toHaveAttribute('id', channel.id);
      expect(section).toHaveTextContent(`${channel.empty.title} ${channel.empty.body}`);
      expect(within(section).queryByRole('list')).not.toBeInTheDocument();
      expect(within(section).queryByRole('link')).not.toBeInTheDocument();
    }
  });

  it('links nowhere outside the page from its body: no invented post, episode or video', () => {
    render(<ResourcesPage />);
    const hrefs = within(main())
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['#blog', '#podcast', '#videos']);
  });
});
