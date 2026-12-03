// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetNavigation } from '@test/fakes/navigation';
import { BUILT_PAGES } from '../domain/journey';
import { MyBrandBookSection } from './brand-section';

beforeEach(() => resetNavigation());

describe('MyBrandBookSection (#544, #565)', () => {
  it('sits in the dashboard’s own menus, brand first, with its place current', () => {
    render(
      <MyBrandBookSection tab="roadmap">
        <h1>Page</h1>
      </MyBrandBookSection>,
    );

    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1, name: 'Page' }));
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    const links = within(sidebar).getAllByRole('link');
    expect(links[0]).toHaveTextContent('Roadmap');
    expect(links[0]).toHaveAttribute('href', '/brand');
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar).getByRole('link', { name: 'Overview' })).toHaveAttribute('href', '/dashboard');
    expect(within(sidebar).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current');
    const bar = screen.getByRole('navigation', { name: 'Dashboard, on a phone' });
    expect(within(bar).getAllByRole('link')[0]).toHaveTextContent('Roadmap');
  });

  it('shows the places as tabs, links only the pages in this build, and marks the current one', () => {
    render(
      <MyBrandBookSection tab="tests">
        <p>Tests</p>
      </MyBrandBookSection>,
    );

    const tabs = screen.getByRole('navigation', { name: 'My brand' });
    expect(
      within(tabs)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Roadmap',
      `Brand book${BUILT_PAGES.book ? '' : 'Soon'}`,
      'Tests',
      `Analyses${BUILT_PAGES.analyses ? '' : 'Soon'}`,
      `Coach${BUILT_PAGES.coach ? '' : 'Soon'}`,
    ]);
    expect(within(tabs).getByRole('link', { name: 'Roadmap' })).toHaveAttribute('href', '/brand');
    expect(within(tabs).getByRole('link', { name: 'Tests' })).toHaveAttribute('aria-current', 'page');
    if (!BUILT_PAGES.book) expect(within(tabs).queryByRole('link', { name: /Brand book/ })).not.toBeInTheDocument();
    else expect(within(tabs).getByRole('link', { name: 'Brand book' })).toHaveAttribute('href', '/brand/book');
    if (!BUILT_PAGES.analyses) expect(within(tabs).queryByRole('link', { name: /Analyses/ })).not.toBeInTheDocument();
    // The sidebar marks the same place.
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(within(sidebar).getByRole('link', { name: 'Tests' })).toHaveAttribute('aria-current', 'page');
  });

  it('marks the tab and the place of a page under it as current, not as the page', () => {
    render(
      <MyBrandBookSection tab="tests" within>
        <p>A result</p>
      </MyBrandBookSection>,
    );
    const tabs = screen.getByRole('navigation', { name: 'My brand' });
    expect(within(tabs).getByRole('link', { name: 'Tests' })).toHaveAttribute('aria-current', 'true');
    expect(within(tabs).getByRole('link', { name: 'Roadmap' })).not.toHaveAttribute('aria-current');
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(within(sidebar).getByRole('link', { name: 'Tests' })).toHaveAttribute('aria-current', 'true');
  });
});
