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

beforeEach(() => {
  resetNavigation();
  // The sidebar's folds last for the tab (menu-folds.ts): each test starts from the defaults.
  window.sessionStorage.clear();
});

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

describe('the brand-first menus (#544, #565, #630, #676)', () => {
  const sidebar = () => screen.getByRole('navigation', { name: 'Dashboard' });
  const bar = () => screen.getByRole('navigation', { name: 'Dashboard, on a phone' });
  /** X's disclosure in the sidebar. */
  const xButton = () => within(sidebar()).getByRole('button', { name: 'X' });
  /** The list X's disclosure shows and hides, by its `aria-controls`. */
  const xList = () => document.getElementById(xButton().getAttribute('aria-controls') ?? '') as HTMLElement;
  /** A group's heading that folds it: My brand or My Channels. */
  const fold = (name: string) => within(sidebar()).getByRole('button', { name });
  /** The list a group's heading shows and hides. */
  const foldList = (name: string) =>
    document.getElementById(fold(name).getAttribute('aria-controls') ?? '') as HTMLElement;
  /** Opens My Channels, as the person would, to see what it holds. */
  const openChannels = () => userEvent.click(fold('My Channels'));
  /** The brand's links in the sidebar: the two guides and the five places of My brand. */
  const BRAND_LINKS = 8;
  /** X's eleven places, under its disclosure, in order. */
  const X_LABELS = [
    'Overview',
    'Audience',
    'Content',
    'Engagement',
    'Reach',
    'Library',
    'Comments',
    'Cleanup',
    'Watch',
    'Activity',
    'Account health',
  ];

  it('opens with the roadmap and the brand coach, then My brand, My Channels and Account', async () => {
    renderFrame('audience', 'period=7d', ['ada'], true, true);

    const labels = within(sidebar())
      .getAllByText(/^(My brand|My Channels|Tools for X|Account|Insights|Manage|History & account)$/)
      .map((label) => label.textContent);
    expect(labels).toEqual(['My brand', 'My Channels', 'Account']);
    // My Channels is closed, even on one of X's places: the brand's places, then the account's.
    expect(within(sidebar()).getAllByRole('link')).toHaveLength(BRAND_LINKS + 3);
    await openChannels();
    await userEvent.click(xButton());
    const links = within(sidebar()).getAllByRole('link');
    // The brand's places, the report, X's eleven, the two channels coming, and the account's.
    expect(links).toHaveLength(BRAND_LINKS + 1 + X_LABELS.length + 2 + 3);
    expect(links.slice(0, BRAND_LINKS).map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Roadmap', '/brand'],
      ['Brand coach', '/brand/coach'],
      ['My Brand Book', '/brand/book'],
      ['My Discovery', '/brand/tests'],
      ['My Analyses', '/brand/analyses'],
      ['My CalendarComing', '/brand/calendar'],
      ['My ContentComing', '/brand/content'],
      ['My Cloud', '/brand/cloud'],
    ]);
    // My brand's six sit under its heading, in the founder's order.
    const group = foldList('My brand');
    expect(
      within(group)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['My Brand Book', 'My Discovery', 'My Analyses', 'My CalendarComing', 'My ContentComing', 'My Cloud']);
    expect(links.at(-3)).toHaveTextContent('Browsers');
    expect(links.at(-2)).toHaveTextContent('Settings');
    expect(links.at(-1)).toHaveTextContent('Your account');
    expect(links.at(-1)).toHaveAttribute('href', '/account');
    expect(within(sidebar()).getByRole('link', { current: 'page' })).toHaveTextContent('Audience');
  });

  it('lists My Channels in the founder’s order: Report, X, LinkedIn and Instagram', async () => {
    renderFrame('overview', 'period=7d', ['ada'], true, true);
    await openChannels();

    const channels = foldList('My Channels');
    const rows = [...channels.children].map((item) => item.firstElementChild as HTMLElement);
    expect(rows.map((row) => [row.tagName, row.textContent])).toEqual([
      ['A', 'Report All channels'],
      ['BUTTON', 'X'],
      ['A', 'LinkedInSoon'],
      ['A', 'InstagramSoon'],
    ]);
    // The report keeps the account and period, at Reports' own address.
    expect(rows[0]).toHaveAttribute('href', '/dashboard/reports?period=7d');
    expect(rows[2]).toHaveAttribute('href', '/brand/channels/linkedin');
    expect(rows[3]).toHaveAttribute('href', '/brand/channels/instagram');
  });

  it('opens My brand and closes My Channels and X on every page, even one of X’s, after sign-in', () => {
    renderFrame('overview', '', ['ada'], true, true);
    expect(fold('My brand')).toHaveAttribute('aria-expanded', 'true');
    expect(fold('My brand')).toHaveAttribute('type', 'button');
    expect(foldList('My brand')).not.toHaveAttribute('hidden');
    expect(fold('My Channels')).toHaveAttribute('aria-expanded', 'false');
    expect(foldList('My Channels')).toHaveAttribute('hidden');
    expect(within(sidebar()).queryByRole('button', { name: 'X' })).not.toBeInTheDocument();
    expect(within(sidebar()).getByRole('button', { name: 'X', hidden: true })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(within(sidebar()).queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(within(sidebar()).queryByRole('link', { name: 'Report All channels' })).not.toBeInTheDocument();
  });

  it('marks a closed group that holds the page in the brand’s colour, and an open one not', async () => {
    renderFrame('audience', '', ['ada'], true, true);
    const holding = fold('My Channels').className;
    expect(holding).not.toBe(fold('My brand').className);
    await openChannels();
    expect(fold('My Channels').className).not.toBe(holding);
    expect(fold('My Channels').className).toBe(fold('My brand').className);
  });

  it('marks My brand when folded on one of its places, and not on a guide’s page', async () => {
    setLocation('/brand/book');
    const { rerender } = render(
      <DashboardLayout current={{ brand: 'book' }} brandBook>
        <h1>Your brand book</h1>
      </DashboardLayout>,
    );
    await userEvent.click(fold('My brand'));
    expect(fold('My brand')).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar()).queryByRole('link', { name: 'My Brand Book' })).not.toBeInTheDocument();
    const holding = fold('My brand').className;
    rerender(
      <DashboardLayout current={{ brand: 'roadmap' }} brandBook>
        <h1>Roadmap</h1>
      </DashboardLayout>,
    );
    expect(fold('My brand').className).not.toBe(holding);
    expect(fold('My brand').className).toBe(fold('My Channels').className);
  });

  it('opens X on a click: its eleven places under it, the current one marked, the report not among them', async () => {
    renderFrame('audience', 'period=7d', ['ada'], true, true);
    await openChannels();
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(xButton());

    expect(xButton()).toHaveAttribute('aria-expanded', 'true');
    expect(xButton()).toHaveAttribute('type', 'button');
    const list = xList();
    expect(list.tagName).toBe('UL');
    expect(xButton().closest('li')).toContainElement(list);
    expect(list).not.toHaveAttribute('hidden');
    const places = within(list).getAllByRole('link');
    expect(places.map((link) => link.textContent)).toEqual(X_LABELS);
    expect(places.find((link) => link.textContent === 'Audience')).toHaveAttribute('aria-current', 'page');
    expect(places.find((link) => link.textContent === 'Activity')).toHaveAttribute(
      'href',
      '/dashboard/activity?period=7d',
    );
    expect(within(list).queryByRole('link', { name: /^Reports?/ })).not.toBeInTheDocument();
  });

  it('keeps the person’s folds on the next page: a place picked under X shows with X open', async () => {
    const first = renderFrame('overview', '', ['ada'], true, true);
    await openChannels();
    await userEvent.click(xButton());
    await userEvent.click(fold('My brand'));
    first.unmount();
    // The next page draws a new frame, as Next.js does between the dashboard and the brand's pages.
    renderFrame('activity', '', ['ada'], true, true);
    expect(fold('My brand')).toHaveAttribute('aria-expanded', 'false');
    expect(fold('My Channels')).toHaveAttribute('aria-expanded', 'true');
    expect(xButton()).toHaveAttribute('aria-expanded', 'true');
    expect(within(xList()).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/dashboard/activity');
  });

  it('opens and closes My brand and My Channels with the keyboard alone, the focus staying put', async () => {
    renderFrame('reports', '', ['ada'], true, true);
    fold('My Channels').focus();
    await userEvent.keyboard('{Enter}');
    expect(fold('My Channels')).toHaveAttribute('aria-expanded', 'true');
    expect(fold('My Channels')).toHaveFocus();
    expect(within(sidebar()).getByRole('link', { current: 'page' })).toHaveAttribute('href', '/dashboard/reports');
    fold('My brand').focus();
    await userEvent.keyboard(' ');
    expect(fold('My brand')).toHaveAttribute('aria-expanded', 'false');
    expect(fold('My brand')).toHaveFocus();
    expect(router.push).not.toHaveBeenCalled();
  });

  it.each(['reports', 'browsers', 'settings'] as const)('keeps X closed on %s, which is not one of X’s', async (id) => {
    renderFrame(id, '', ['ada'], true, true);
    await openChannels();
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    expect(xList()).toHaveAttribute('hidden');
    expect(within(sidebar()).queryByRole('link', { name: 'Audience' })).not.toBeInTheDocument();
    expect(within(sidebar()).getByRole('link', { current: 'page' })).toHaveAttribute('href', `/dashboard/${id}`);
  });

  it('opens and closes X on a click, without leaving the page', async () => {
    setLocation('/brand');
    render(
      <DashboardLayout current={{ brand: 'roadmap' }} brandBook>
        <h1>Your brand roadmap</h1>
      </DashboardLayout>,
    );
    await openChannels();
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar()).queryByRole('link', { name: 'Library' })).not.toBeInTheDocument();

    await userEvent.click(xButton());
    expect(xButton()).toHaveAttribute('aria-expanded', 'true');
    expect(within(sidebar()).getByRole('link', { name: 'Library' })).toHaveAttribute('href', '/dashboard/library');
    expect(within(xList()).queryByRole('link', { current: 'page' })).not.toBeInTheDocument();

    await userEvent.click(xButton());
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    expect(within(sidebar()).queryByRole('link', { name: 'Library' })).not.toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
    expect(within(sidebar()).getByRole('link', { name: 'Roadmap' })).toHaveAttribute('aria-current', 'page');
  });

  it('works with the keyboard alone: Enter opens X, its first place comes next, Space closes it', async () => {
    setLocation('/brand');
    render(
      <DashboardLayout current={{ brand: 'book' }} brandBook>
        <h1>Your brand book</h1>
      </DashboardLayout>,
    );
    await openChannels();
    // A native button: Enter and Space work, and the focus stays on it. (Which hidden links Tab skips is the browser's
    // to prove: e2e/my-channels.spec.ts.)
    xButton().focus();
    await userEvent.keyboard('{Enter}');
    expect(xButton()).toHaveAttribute('aria-expanded', 'true');
    expect(xButton()).toHaveFocus();
    // Open, X's first place is the next thing to focus: right after the button, in its list, with no tabindex of its own.
    const overview = within(sidebar()).getByRole('link', { name: 'Overview' });
    expect(xList().querySelector('a')).toBe(overview);
    expect(xButton().compareDocumentPosition(overview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(overview).not.toHaveAttribute('tabindex');
    await userEvent.keyboard(' ');
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    expect(xButton()).toHaveFocus();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('leaves X as the person set it when the page changes, on X’s places or not', async () => {
    setLocation('/brand');
    const { rerender } = render(
      <DashboardLayout current={{ brand: 'roadmap' }} brandBook>
        <h1>Roadmap</h1>
      </DashboardLayout>,
    );
    await openChannels();
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    rerender(
      <DashboardLayout current="content" brandBook>
        <h1>Content</h1>
      </DashboardLayout>,
    );
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(xButton());
    expect(within(xList()).getByRole('link', { current: 'page' })).toHaveTextContent('Content');
    rerender(
      <DashboardLayout current="reports" brandBook>
        <h1>Report</h1>
      </DashboardLayout>,
    );
    expect(xButton()).toHaveAttribute('aria-expanded', 'true');
  });

  it('marks only LinkedIn and Instagram Soon, and My Calendar and My Content Coming, all linked to their pages', async () => {
    renderFrame('overview', '', ['ada'], true, true);
    await openChannels();
    const soon = within(sidebar())
      .getAllByText('Soon')
      .map((badge) => badge.closest('a'));
    expect(soon.map((link) => link?.getAttribute('href'))).toEqual([
      '/brand/channels/linkedin',
      '/brand/channels/instagram',
    ]);
    const coming = within(sidebar())
      .getAllByText('Coming')
      .map((badge) => badge.closest('a'));
    expect(coming.map((link) => link?.getAttribute('href'))).toEqual(['/brand/calendar', '/brand/content']);
    expect(within(sidebar()).getByRole('link', { name: 'My Calendar Coming' })).toBeInTheDocument();
    // My Cloud is open since #698: a link to its page that loads it as a new document, for its own policy.
    expect(within(sidebar()).getByRole('link', { name: 'My Cloud' })).toHaveAttribute('href', '/brand/cloud');
    expect(
      within(sidebar())
        .getAllByRole('link')
        .filter((link) => link.hasAttribute('data-full-load'))
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/brand/cloud']);
    // The Soon badge is the Coming badge's own style.
    const [soonBadge] = within(sidebar()).getAllByText('Soon');
    const [comingBadge] = within(sidebar()).getAllByText('Coming');
    expect(soonBadge?.className).toBe(comingBadge?.className);
  });

  it('marks a channel coming on its page, X closed, and More, which holds it on a phone', async () => {
    setLocation('/brand/channels/instagram');
    render(
      <DashboardLayout current={{ channel: 'instagram' }} brandBook>
        <h1>Instagram</h1>
      </DashboardLayout>,
    );
    await openChannels();
    expect(
      within(sidebar())
        .getAllByRole('link', { current: 'page' })
        .map((link) => link.textContent),
    ).toEqual(['InstagramSoon']);
    expect(xButton()).toHaveAttribute('aria-expanded', 'false');
    expect(bar().querySelectorAll('[aria-current]')).toHaveLength(0);
    await userEvent.click(within(bar()).getByRole('button', { name: 'More' }));
    const current = (await screen.findAllByRole('menuitem')).filter((item) => item.hasAttribute('aria-current'));
    expect(current.map((item) => [item.textContent, item.getAttribute('aria-current')])).toEqual([
      ['InstagramSoon', 'page'],
    ]);
  });

  it('heads Reports as Report, across all channels, with no row of X’s places on a phone', async () => {
    renderFrame('reports', '', ['ada'], true, true);
    await openChannels();
    expect(screen.getByRole('heading', { level: 1, name: 'Report' })).toBeInTheDocument();
    expect(screen.getByText(/all your channels/)).toHaveTextContent('Today only X has data');
    expect(within(sidebar()).getByRole('link', { current: 'page' })).toHaveTextContent('Report');
    expect(screen.queryByRole('navigation', { name: 'Insights' })).not.toBeInTheDocument();
  });

  it('leaves the report out of the row of X’s places on a phone', () => {
    renderFrame('content', '', ['ada'], true, true);
    const tabs = screen.getByRole('navigation', { name: 'Insights' });
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((l) => l.textContent),
    ).toEqual(['Audience', 'Content', 'Engagement', 'Reach']);
  });

  it('leads My Discovery to the five tests while the server says BRAND_TESTS_V2 is on', () => {
    setLocation('/dashboard');
    render(
      <BrandMenuProvider switches={{ testsV2: true }}>
        <DashboardLayout current="overview" brandBook>
          <h1>Overview</h1>
        </DashboardLayout>
      </BrandMenuProvider>,
    );
    expect(within(sidebar()).getByRole('link', { name: 'My Discovery' })).toHaveAttribute('href', '/brand/tests/v2');
    expect(within(bar()).getByRole('link', { name: 'My Discovery' })).toHaveAttribute('href', '/brand/tests/v2');
  });

  it('gives a phone Roadmap, My Brand Book, My Discovery, My Analyses and More, with the rest in More by group', async () => {
    renderFrame('audience', 'period=7d', ['ada'], true, true);

    expect(
      within(bar())
        .getAllByRole('link')
        .map((l) => [l.textContent, l.getAttribute('href')]),
    ).toEqual([
      ['Roadmap', '/brand'],
      ['My Brand Book', '/brand/book'],
      ['My Discovery', '/brand/tests'],
      ['My Analyses', '/brand/analyses'],
    ]);
    await userEvent.click(within(bar()).getByRole('button', { name: 'More' }));
    // X is closed in More as in the sidebar, whose fold it shares, until the person opens it.
    const x = await screen.findByRole('menuitem', { name: 'X' });
    expect(x).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(x);
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Brand coach',
      'My CalendarComing',
      'My ContentComing',
      'My Cloud',
      'ReportAll channels',
      'X',
      ...X_LABELS,
      'LinkedInSoon',
      'InstagramSoon',
      'Browsers',
      'Settings',
      'Your account',
    ]);
    // More's items are plain anchors, so My Cloud loads as a new document there too, for its own policy (#698).
    const cloud = items.find((item) => item.textContent === 'My Cloud');
    expect(cloud?.tagName).toBe('A');
    expect(cloud).toHaveAttribute('href', '/brand/cloud');
    expect(items.find((item) => item.textContent === 'Audience')).toHaveAttribute(
      'href',
      '/dashboard/audience?period=7d',
    );
    // More marks the page it holds.
    expect(items.find((item) => item.textContent === 'Audience')).toHaveAttribute('aria-current', 'page');
    expect(items.filter((item) => item.hasAttribute('aria-current'))).toHaveLength(1);
    for (const group of ['My brand', 'My Channels', 'Account'])
      expect(screen.getByRole('menu')).toHaveTextContent(group);
    expect(screen.getByRole('menu')).not.toHaveTextContent('Tools for X');
  });

  it('shows and hides X’s places in More without closing it, closed on a brand page', async () => {
    setLocation('/brand');
    render(
      <DashboardLayout current={{ brand: 'roadmap' }} brandBook>
        <h1>Your brand roadmap</h1>
      </DashboardLayout>,
    );
    await userEvent.click(within(bar()).getByRole('button', { name: 'More' }));
    const x = await screen.findByRole('menuitem', { name: 'X' });
    expect(x).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(x.getAttribute('aria-controls') ?? '')).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Audience' })).not.toBeInTheDocument();
    await userEvent.click(x);
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(x).toHaveAttribute('aria-expanded', 'true');
    const group = document.getElementById(x.getAttribute('aria-controls') ?? '') as HTMLElement;
    expect(
      within(group)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(X_LABELS);
    expect(within(group).getByRole('menuitem', { name: 'Audience' })).toHaveAttribute('href', '/dashboard/audience');
    await userEvent.click(x);
    expect(x).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menuitem', { name: 'Audience' })).not.toBeInTheDocument();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('is nowhere while the brand book is off: the menus exactly as before, Reports and all', () => {
    renderFrame('reports');
    for (const word of ['My brand', 'Roadmap', 'My Channels', 'Your account', 'Brand coach', 'My Discovery', 'Coming'])
      expect(screen.queryByText(word)).not.toBeInTheDocument();
    for (const word of ['LinkedIn', 'Instagram', 'All channels'])
      expect(screen.queryByText(word)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'X' })).not.toBeInTheDocument();
    expect(within(sidebar()).getAllByRole('link')).toHaveLength(SECTIONS.length);
    expect(screen.getByRole('heading', { level: 1, name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByText('Your account in one page, to keep or share.')).toBeInTheDocument();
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
    expect(within(sidebar()).getByRole('link', { name: 'Activity', hidden: true })).toHaveAttribute(
      'href',
      '/dashboard/activity',
    );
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
