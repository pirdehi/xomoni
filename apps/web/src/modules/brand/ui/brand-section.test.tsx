// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetNavigation } from '@test/fakes/navigation';
import { BUILT_PAGES } from '../domain/journey';
import { BrandMenuProvider } from './brand-menu';
import { ChannelSection, MyBrandBookSection } from './brand-section';

beforeEach(() => {
  resetNavigation();
  // The sidebar's folds last for the tab (modules/dashboard's menu-folds.ts): each test starts from the defaults.
  window.sessionStorage.clear();
});

describe('MyBrandBookSection (#544, #565, #630)', () => {
  it('sits in the dashboard’s own menus, brand first, with its place current', () => {
    render(
      <MyBrandBookSection tab="roadmap">
        <h1>Page</h1>
      </MyBrandBookSection>,
    );

    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1, name: 'Page' }));
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    const links = within(sidebar).getAllByRole('link');
    expect(links[0]).toHaveTextContent('Journey');
    expect(links[0]).toHaveAttribute('href', '/journey');
    expect(links[0]).toHaveAttribute('aria-current', 'page');
    // My brand is open; X's places are under X, inside My Channels, both closed (#676, #694).
    expect(within(sidebar).getByRole('button', { name: 'My brand' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar).getByRole('button', { name: 'My Channels' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar).getByRole('button', { name: 'X', hidden: true })).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar).getByRole('link', { name: 'Overview', hidden: true })).toHaveAttribute('href', '/dashboard');
    expect(within(sidebar).getByRole('link', { name: 'Overview', hidden: true })).not.toHaveAttribute('aria-current');
    const bar = screen.getByRole('navigation', { name: 'Dashboard, on a phone' });
    expect(within(bar).getAllByRole('link')[0]).toHaveTextContent('Journey');
  });

  it('shows My brand’s six places as tabs, in order, the coming ones marked (Cloud open, #698), and the current one', () => {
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
      `Brand Book${BUILT_PAGES.book ? '' : 'Soon'}`,
      'Discovery',
      `Analysis${BUILT_PAGES.analyses ? '' : 'Soon'}`,
      'CalendarComing',
      'ContentComing',
      'Cloud',
    ]);
    expect(within(tabs).getByRole('link', { name: 'Discovery' })).toHaveAttribute('aria-current', 'page');
    expect(tabs.querySelectorAll('[aria-current]')).toHaveLength(1);
    expect(within(tabs).getByRole('link', { name: 'Calendar Coming' })).toHaveAttribute('href', '/calendar');
    expect(within(tabs).getByRole('link', { name: 'Content Coming' })).toHaveAttribute('href', '/content');
    expect(within(tabs).getByRole('link', { name: 'Cloud' })).toHaveAttribute('href', '/cloud');
    // Cloud loads as a new document, for its own Content-Security-Policy (#698); every other tab moves in the page.
    expect(
      within(tabs)
        .getAllByRole('link')
        .filter((link) => link.hasAttribute('data-full-load'))
        .map((link) => link.textContent),
    ).toEqual(['Cloud']);
    if (!BUILT_PAGES.book) expect(within(tabs).queryByRole('link', { name: /Brand Book/ })).not.toBeInTheDocument();
    else expect(within(tabs).getByRole('link', { name: 'Brand Book' })).toHaveAttribute('href', '/book');
    // The roadmap and the coach are the bar's and More's, not tabs.
    expect(within(tabs).queryByRole('link', { name: /Roadmap|coach/ })).not.toBeInTheDocument();
    // The sidebar marks the same place.
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(within(sidebar).getByRole('link', { name: 'Discovery' })).toHaveAttribute('aria-current', 'page');
  });

  it('marks the tab and the place of a page under it as current, not as the page', () => {
    render(
      <MyBrandBookSection tab="analyses" within>
        <p>A result</p>
      </MyBrandBookSection>,
    );
    const tabs = screen.getByRole('navigation', { name: 'My brand' });
    expect(within(tabs).getByRole('link', { name: 'Analysis' })).toHaveAttribute('aria-current', 'true');
    expect(within(tabs).getByRole('link', { name: 'Discovery' })).not.toHaveAttribute('aria-current');
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(within(sidebar).getByRole('link', { name: 'Analysis' })).toHaveAttribute('aria-current', 'true');
    expect(within(sidebar).queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
  });

  it('marks a coming place’s own page as current in the tabs and the sidebar', () => {
    render(
      <MyBrandBookSection tab="calendar">
        <h1>Calendar</h1>
      </MyBrandBookSection>,
    );
    const tabs = screen.getByRole('navigation', { name: 'My brand' });
    expect(within(tabs).getByRole('link', { current: 'page' })).toHaveTextContent('Calendar');
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(within(sidebar).getByRole('link', { current: 'page' })).toHaveTextContent('Calendar');
  });

  it('leads Discovery where the server’s switch says, in the tabs, the sidebar and the bar alike', () => {
    const hrefs = () =>
      ['My brand', 'Dashboard', 'Dashboard, on a phone'].map((name) =>
        within(screen.getByRole('navigation', { name })).getByRole('link', { name: 'Discovery' }).getAttribute('href'),
      );
    const { unmount } = render(
      <BrandMenuProvider switches={{ testsV2: true }}>
        <MyBrandBookSection tab="tests">
          <p>Five tests</p>
        </MyBrandBookSection>
      </BrandMenuProvider>,
    );
    expect(hrefs()).toEqual(['/tests/v2', '/tests/v2', '/tests/v2']);
    unmount();
    render(
      <BrandMenuProvider switches={{ testsV2: false }}>
        <MyBrandBookSection tab="tests">
          <p>Four tests</p>
        </MyBrandBookSection>
      </BrandMenuProvider>,
    );
    expect(hrefs()).toEqual(['/tests', '/tests', '/tests']);
  });

  it('lets your brand book’s page be wider than the column, its tabs and menus as on every brand page (#760)', () => {
    const { unmount } = render(
      <MyBrandBookSection tab="book">
        <h1>Your brand book</h1>
      </MyBrandBookSection>,
    );
    const column = screen.getByRole('heading', { level: 1 }).parentElement?.className;
    unmount();
    render(
      <MyBrandBookSection tab="book" wide>
        <h1>Your brand book</h1>
      </MyBrandBookSection>,
    );
    const wide = screen.getByRole('heading', { level: 1 }).parentElement?.className;
    expect(wide).not.toBe(column);
    expect(screen.getByRole('navigation', { name: 'My brand' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'My brand' })).getByRole('link', { name: 'Brand Book' }),
    ).toHaveAttribute('aria-current', 'page');
  });
});

describe('ChannelSection (#676)', () => {
  it('sits in the dashboard’s menus with its channel current, and no My brand tabs', () => {
    render(
      <ChannelSection channel="linkedin">
        <h1>LinkedIn</h1>
      </ChannelSection>,
    );
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { level: 1, name: 'LinkedIn' }));
    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    // My Channels, which holds it, is closed until the person opens it (#694).
    expect(within(sidebar).getByRole('button', { name: 'My Channels' })).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar).getByRole('link', { name: 'LinkedIn Soon', hidden: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sidebar).getAllByRole('link', { current: 'page', hidden: true })).toHaveLength(1);
    expect(within(sidebar).getByRole('link', { name: 'Instagram Soon', hidden: true })).not.toHaveAttribute(
      'aria-current',
    );
    expect(screen.queryByRole('navigation', { name: 'My brand' })).not.toBeInTheDocument();
    // Not in the phone's bar: More is the way to it, so none of the bar's links is marked.
    const bar = screen.getByRole('navigation', { name: 'Dashboard, on a phone' });
    expect(bar.querySelectorAll('[aria-current]')).toHaveLength(0);
  });

  it('leaves the phone’s tabs out when asked, as Your journey does, its map first (#736)', () => {
    render(
      <MyBrandBookSection tab="roadmap" tabs={false}>
        <h1>Your journey</h1>
      </MyBrandBookSection>,
    );
    expect(screen.queryByRole('navigation', { name: 'My brand' })).not.toBeInTheDocument();
    // The same places are in the phone's bar.
    expect(screen.getByRole('navigation', { name: 'Dashboard, on a phone' })).toBeInTheDocument();
  });
});
