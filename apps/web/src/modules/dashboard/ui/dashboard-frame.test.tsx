// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import { resetNavigation, router, setLocation } from '@test/fakes/navigation';
import { SECTIONS, type SectionId } from '../domain/sections';
import { BrandMenuProvider } from '@/modules/brand/ui/brand-menu';
import { DashboardFrame, DashboardLayout } from './dashboard-frame';

const place = (id: SectionId) => SECTIONS.find((section) => section.id === id)!;

function renderFrame(id: SectionId, query = '', accounts = ['ada', 'bob'], live = true, brandBook?: boolean) {
  const path = id === 'overview' ? '/dashboard' : `/dashboard/${id}`;
  setLocation(path, query);
  // The address the browser holds, which a change reads and writes (#452).
  window.history.replaceState(null, '', query ? `${path}?${query}` : path);
  return render(
    <DashboardFrame section={place(id)} accounts={accounts} live={live} brandBook={brandBook}>
      <p>Page content</p>
    </DashboardFrame>,
  );
}

beforeEach(() => resetNavigation());

describe('DashboardFrame (#245)', () => {
  it('lists every place in the sidebar by group, marks the current one and the ones not built yet', () => {
    renderFrame('audience');

    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(sidebar).toHaveTextContent('Insights');
    expect(sidebar).toHaveTextContent('Manage');
    expect(sidebar).toHaveTextContent('History & account');
    const links = within(sidebar).getAllByRole('link');
    expect(links).toHaveLength(SECTIONS.length);
    const current = within(sidebar).getByRole('link', { current: 'page' });
    expect(current).toHaveTextContent('Audience');
    expect(within(sidebar).getByRole('link', { name: /^Overview/ })).not.toHaveTextContent('Soon');
    expect(within(sidebar).getByRole('link', { name: /^Comments/ })).not.toHaveTextContent('Soon');
    // Every place is built now (#257): none is marked Soon.
    expect(within(sidebar).queryByText('Soon')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Audience' })).toBeInTheDocument();
    expect(screen.getByText('Who follows you, and how that changes.')).toBeInTheDocument();
    expect(screen.getByText('Page content')).toBeInTheDocument();
  });

  it('keeps the account and period in every link', () => {
    renderFrame('overview', 'account=ada&period=7d');

    const sidebar = screen.getByRole('navigation', { name: 'Dashboard' });
    expect(within(sidebar).getByRole('link', { name: /^Activity/ })).toHaveAttribute(
      'href',
      '/dashboard/activity?account=ada&period=7d',
    );
    expect(within(sidebar).getByRole('link', { name: /^Overview/ })).toHaveAttribute(
      'href',
      '/dashboard?account=ada&period=7d',
    );
  });

  /** The address as the browser holds it now: path and query. */
  const address = () => `${window.location.pathname}${window.location.search}`;

  it('changes the period in the address, in place, leaving out the default', async () => {
    renderFrame('activity', 'period=7d');

    const period = screen.getByRole('combobox', { name: 'Period' });
    expect(period).toHaveValue('7d');
    await userEvent.selectOptions(period, 'Last 30 days');
    expect(address()).toBe('/dashboard/activity');
    await userEvent.selectOptions(period, 'All time');
    expect(address()).toBe('/dashboard/activity?period=all');
    // In place: no navigation, so nothing is asked of the server and the page isn't scrolled.
    expect(router.replace).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  // Two quick changes, the second before the page draws the first, both land (#452). The old code built each change
  // from the scope the page last drew, so the period put the account back to All accounts.
  it('keeps the first of two quick changes, made before the page draws it', async () => {
    renderFrame('activity');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'X account' }), '@ada');
    // The page hasn't drawn the account yet: what it draws still says All accounts.
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Period' }), 'Last 7 days');

    expect(address()).toBe('/dashboard/activity?account=ada&period=7d');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'X account' }), 'All accounts');
    expect(address()).toBe('/dashboard/activity?period=7d');
  });

  it('keeps a place’s own answers in the address when the scope changes', async () => {
    renderFrame('cleanup', 'what=posts&before=2021-01-01');

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'X account' }), '@bob');

    expect(address()).toBe('/dashboard/cleanup?what=posts&before=2021-01-01&account=bob');
  });

  it('shows the other places of the group as links on a phone, and a bottom bar with More', async () => {
    renderFrame('content');

    const tabs = screen.getByRole('navigation', { name: 'Insights' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Audience', 'Content', 'Engagement', 'Reports', 'Reach']);
    const bar = screen.getByRole('navigation', { name: 'Dashboard, on a phone' });
    expect(
      within(bar)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Overview', 'Insights', 'Comments']);
    await userEvent.click(within(bar).getByRole('button', { name: 'More' }));
    expect(await screen.findByRole('menuitem', { name: 'Settings' })).toHaveAttribute('href', '/dashboard/settings');
  });

  it('has no group links for Overview, which is alone in its group', () => {
    renderFrame('overview');
    expect(screen.queryByRole('navigation', { name: 'Overview' })).not.toBeInTheDocument();
  });

  it('names the address’s account in the picker even when no job here ran on it (#345)', () => {
    renderFrame('activity', 'account=cy');
    const picker = screen.getByRole('combobox', { name: 'X account' });
    expect(picker).toHaveValue('cy');
    expect(
      within(picker)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['All accounts', '@ada', '@bob', '@cy']);
  });

  it('says when the page isn’t live', () => {
    renderFrame('overview', '', [], false);
    expect(screen.getByRole('status')).toHaveTextContent('Connecting…');
    expect(within(screen.getByRole('combobox', { name: 'X account' })).getAllByRole('option')).toHaveLength(1);
  });
});

describe('the brand-first menus (#544, #565, #630)', () => {
  const sidebar = () => screen.getByRole('navigation', { name: 'Dashboard' });
  const bar = () => screen.getByRole('navigation', { name: 'Dashboard, on a phone' });
  /** The brand's links in the sidebar: the two guides and the five places of My brand. */
  const BRAND_LINKS = 7;

  it('opens with the roadmap and the brand coach, then My brand, Tools for X and Account', () => {
    renderFrame('audience', 'period=7d', ['ada'], true, true);

    const labels = within(sidebar())
      .getAllByText(/^(My brand|Tools for X|Account|Insights|Manage|History & account)$/)
      .map((label) => label.textContent);
    expect(labels).toEqual(['My brand', 'Tools for X', 'Account']);
    const links = within(sidebar()).getAllByRole('link');
    // The brand's places, every dashboard place, and the account page: none removed.
    expect(links).toHaveLength(BRAND_LINKS + SECTIONS.length + 1);
    expect(links.slice(0, BRAND_LINKS).map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Roadmap', '/brand'],
      ['Brand coach', '/brand/coach'],
      ['My Brand Book', '/brand/book'],
      ['My Tests', '/brand/tests'],
      ['My Analyses', '/brand/analyses'],
      ['My CalendarComing', '/brand/calendar'],
      ['My ContentComing', '/brand/content'],
    ]);
    // My brand's five sit under its heading, in the founder's order.
    const group = within(sidebar()).getByText('My brand').nextElementSibling as HTMLElement;
    expect(
      within(group)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['My Brand Book', 'My Tests', 'My Analyses', 'My CalendarComing', 'My ContentComing']);
    // The brand isn't scoped to an X account or a period; the dashboard's places keep them.
    expect(links[BRAND_LINKS]).toHaveTextContent('Overview');
    expect(links[BRAND_LINKS]).toHaveAttribute('href', '/dashboard?period=7d');
    expect(links.at(-3)).toHaveTextContent('Browsers');
    expect(links.at(-2)).toHaveTextContent('Settings');
    expect(links.at(-1)).toHaveTextContent('Your account');
    expect(links.at(-1)).toHaveAttribute('href', '/account');
    expect(within(sidebar()).getByRole('link', { current: 'page' })).toHaveTextContent('Audience');
  });

  it('marks only My Calendar and My Content as Coming, and still links them to their pages', () => {
    renderFrame('overview', '', ['ada'], true, true);
    const coming = within(sidebar())
      .getAllByText('Coming')
      .map((badge) => badge.closest('a'));
    expect(coming.map((link) => link?.getAttribute('href'))).toEqual(['/brand/calendar', '/brand/content']);
    expect(within(sidebar()).getByRole('link', { name: 'My Calendar Coming' })).toBeInTheDocument();
  });

  it('leads My Tests to the five tests while the server says BRAND_TESTS_V2 is on', () => {
    setLocation('/dashboard');
    render(
      <BrandMenuProvider switches={{ testsV2: true }}>
        <DashboardLayout current="overview" brandBook>
          <h1>Overview</h1>
        </DashboardLayout>
      </BrandMenuProvider>,
    );
    expect(within(sidebar()).getByRole('link', { name: 'My Tests' })).toHaveAttribute('href', '/brand/tests/v2');
    expect(within(bar()).getByRole('link', { name: 'My Tests' })).toHaveAttribute('href', '/brand/tests/v2');
  });

  it('gives a phone Roadmap, My Brand Book, My Tests, My Analyses and More, with the rest in More by group', async () => {
    renderFrame('audience', 'period=7d', ['ada'], true, true);

    expect(
      within(bar())
        .getAllByRole('link')
        .map((l) => [l.textContent, l.getAttribute('href')]),
    ).toEqual([
      ['Roadmap', '/brand'],
      ['My Brand Book', '/brand/book'],
      ['My Tests', '/brand/tests'],
      ['My Analyses', '/brand/analyses'],
    ]);
    await userEvent.click(within(bar()).getByRole('button', { name: 'More' }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Brand coach',
      'My CalendarComing',
      'My ContentComing',
      ...SECTIONS.map((section) => section.label),
      'Your account',
    ]);
    expect(items.find((item) => item.textContent === 'Audience')).toHaveAttribute(
      'href',
      '/dashboard/audience?period=7d',
    );
    // More marks the page it holds.
    expect(items.find((item) => item.textContent === 'Audience')).toHaveAttribute('aria-current', 'page');
    expect(items.filter((item) => item.hasAttribute('aria-current'))).toHaveLength(1);
    for (const group of ['My brand', 'Tools for X', 'Account'])
      expect(screen.getByRole('menu')).toHaveTextContent(group);
  });

  it('is nowhere while the brand book is off: the menus exactly as before', () => {
    renderFrame('overview');
    for (const word of ['My brand', 'Roadmap', 'Tools for X', 'Your account', 'Brand coach', 'My Tests', 'Coming'])
      expect(screen.queryByText(word)).not.toBeInTheDocument();
    expect(within(sidebar()).getAllByRole('link')).toHaveLength(SECTIONS.length);
    expect(
      within(bar())
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Overview', 'Insights', 'Comments']);
  });

  it('frames a brand page in the same menus, with its place current and no pickers', () => {
    setLocation('/brand');
    render(
      <DashboardLayout current={{ brand: 'roadmap' }} brandBook>
        <h1>Your brand roadmap</h1>
      </DashboardLayout>,
    );

    expect(within(sidebar()).getByRole('link', { name: 'Roadmap' })).toHaveAttribute('aria-current', 'page');
    expect(within(sidebar()).getAllByRole('link', { current: 'page' })).toHaveLength(1);
    expect(within(sidebar()).getByRole('link', { name: 'Activity' })).toHaveAttribute('href', '/dashboard/activity');
    expect(within(bar()).getByRole('link', { name: 'Roadmap' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'My Brand Book' })).not.toHaveAttribute('aria-current');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('marks the place of a page under it, such as a test’s result under My Analyses, as current but not the page', () => {
    setLocation('/brand/tests/x/results');
    render(
      <DashboardLayout current={{ brand: 'analyses', within: true }} brandBook>
        <h1>Result</h1>
      </DashboardLayout>,
    );
    expect(within(sidebar()).getByRole('link', { name: 'My Analyses' })).toHaveAttribute('aria-current', 'true');
    expect(within(sidebar()).queryByRole('link', { current: 'page' })).not.toBeInTheDocument();
    expect(within(bar()).getByRole('link', { name: 'My Analyses' })).toHaveAttribute('aria-current', 'true');
    expect(bar().querySelectorAll('[aria-current]')).toHaveLength(1);
  });

  it('marks a coming place on its page, in the sidebar, and in More, which it lives in on a phone', async () => {
    setLocation('/brand/content');
    render(
      <DashboardLayout current={{ brand: 'content' }} brandBook>
        <h1>My Content</h1>
      </DashboardLayout>,
    );
    expect(within(sidebar()).getByRole('link', { current: 'page' })).toHaveTextContent('My Content');
    // Not in the bar: More is the way to it, so More is marked, and the bar's links are not.
    expect(bar().querySelectorAll('[aria-current]')).toHaveLength(0);
    await userEvent.click(within(bar()).getByRole('button', { name: 'More' }));
    const current = (await screen.findAllByRole('menuitem')).filter((item) => item.hasAttribute('aria-current'));
    expect(current.map((item) => [item.textContent, item.getAttribute('aria-current')])).toEqual([
      ['My ContentComing', 'page'],
    ]);
  });
});
