// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BRAND_BOOK_LINKS } from '@/modules/brand/ui/facts';
import { INSTALL_URL } from '@/shared/config/site';
import { SERVICE_MENU } from '@/shared/ui/site-chrome';
import { SERVICE_STATUS_LABEL } from '../domain/home';
import { SERVICES, SERVICES_HUB, serviceById, servicePath } from '../domain/services';
import { serviceActions } from './actions';
import { ServicePage, ServicesHubPage } from './services-page';

// A visitor: the session cookie names no one.
vi.mock('@/shared/supabase/browser-session', () => ({
  watchSessionEmail: (onChange: (email: string | null) => void) => {
    onChange(null);
    return () => undefined;
  },
}));

const ON = true;
const OFF = false;

const main = () => screen.getByRole('main');
const region = (name: string) => within(main()).getByRole('region', { name });
const chipsIn = (element: HTMLElement) =>
  Array.from(element.querySelectorAll('[data-status]'))
    .filter((el) => el.tagName === 'SPAN')
    .map((el) => el.textContent);

describe('the header’s Services menu and the services (#638)', () => {
  it('names only services, each by its name at its address, in the journey’s order', () => {
    // Every row of the menu is a service, in the journey's order. Discovery (#688) is a service before the header's
    // menu lists it: the new header (#687) adds its row, so this holds on either branch and once both are merged.
    const rows = SERVICE_MENU.items.map((item) => [item.label, item.href]);
    const services = SERVICES.map((service) => [service.name, servicePath(service.id)]);
    expect(services).toEqual(expect.arrayContaining(rows));
    const order = rows.map((row) => services.findIndex(([name]) => name === row[0]));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(rows.length).toBeGreaterThanOrEqual(SERVICES.length - 1);
    // The menu lists the services alone, by name: no line under each, and no link to the hub (2026-12-11).
    expect(Object.keys(SERVICE_MENU)).toEqual(['label', 'items']);
  });
});

describe('serviceActions', () => {
  it('takes the home page’s way in for the brand book and Planning, with the switch on and off', () => {
    expect(serviceActions('brand-book', ON).primary).toEqual({
      label: 'Get your brand book',
      href: BRAND_BOOK_LINKS.signUp,
    });
    expect(serviceActions('planning', ON).primary.href).toBe(BRAND_BOOK_LINKS.signUp);
    expect(serviceActions('brand-book', OFF).primary).toEqual({ label: 'Create your account', href: '/signup' });
    expect(serviceActions('planning', OFF).primary).toEqual({ label: 'Create your account', href: '/signup' });
  });

  it('sends Footprint to the extension’s install page whatever the switch says', () => {
    for (const on of [ON, OFF])
      expect(serviceActions('footprint', on).primary).toEqual({ label: 'Install the extension', href: INSTALL_URL });
  });

  it('offers All services beside a service’s way in, and the journey beside the hub’s', () => {
    expect(serviceActions('footprint', ON).secondary).toEqual({ label: 'All services', href: '/services' });
    expect(serviceActions(null, ON).secondary).toEqual({ label: 'See the journey', href: '#journey' });
  });
});

describe('ServicesHubPage', () => {
  it('has one h1, and the four services as one journey, each linking to its page with where it stands', () => {
    render(<ServicesHubPage brandBook={ON} fiveTests={ON} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Four services, one brand.');
    expect(main()).toHaveTextContent(SERVICES_HUB.subline);
    const journey = within(region('One journey, four steps')).getByRole('list', { name: 'Xomoni’s services' });
    const cards = within(journey).getAllByRole('listitem');
    expect(cards.map((card) => within(card).getByRole('link').getAttribute('href'))).toEqual([
      '/services/discovery',
      '/services/brand-book',
      '/services/footprint',
      '/services/planning',
    ]);
    expect(cards.map((card) => within(card).getByRole('heading', { level: 3 }).textContent)).toEqual([
      'Discovery',
      'Brand book',
      'Footprint',
      'Planning',
    ]);
    expect(chipsIn(journey)).toEqual(['Available now', 'Available now', 'Available on X today', 'Available now']);
    // Each card in its hour, with its emblem hidden from assistive technology beside its name.
    expect(cards.map((card) => card.getAttribute('data-hour'))).toEqual(['dawn', 'morning', 'dusk', 'noon']);
    for (const card of cards) expect(card.querySelector('[data-hour] svg')?.closest('[aria-hidden]')).not.toBeNull();
  });

  it('never says the brand book or Planning is open while the switch is off', () => {
    render(<ServicesHubPage brandBook={OFF} />);
    const journey = within(region('One journey, four steps')).getByRole('list');
    expect(chipsIn(journey)).toEqual(['Opening soon', 'Opening soon', 'Available on X today', 'Opening soon']);
    expect(main()).not.toHaveTextContent('Available now');
  });

  it('never says Discovery is open while the brand book still runs on the four first tests (#688)', () => {
    render(<ServicesHubPage brandBook={ON} />);
    const journey = within(region('One journey, four steps')).getByRole('list');
    expect(chipsIn(journey)).toEqual(['Opening soon', 'Available now', 'Available on X today', 'Available now']);
  });

  it('puts the header over its sky, with Create your account leading to the way in’s sign-up (#687)', async () => {
    render(<ServicesHubPage brandBook={ON} />);
    const banner = screen.getByRole('banner');
    expect(banner).toHaveAttribute('data-look', 'clear');
    expect(await within(banner).findByRole('link', { name: 'Create your account' })).toHaveAttribute(
      'href',
      BRAND_BOOK_LINKS.signUp,
    );
  });
});

describe('ServicePage', () => {
  it('counts the brand book’s time for the five tests while they are on, and the four’s else (#680)', async () => {
    const user = userEvent.setup();
    const service = serviceById('brand-book')!;
    const { unmount } = render(<ServicePage service={service} brandBook={ON} fiveTests />);
    const questions = region('Questions');
    await user.click(within(questions).getByText('How long does it take?'));
    expect(questions).toHaveTextContent('About 35 minutes for the five tests at their basic level');
    expect(questions).not.toHaveTextContent('25 minutes');
    unmount();
    render(<ServicePage service={service} brandBook={ON} />);
    expect(region('Questions')).toHaveTextContent('About 25 minutes for the tests and the interview');
  });

  it.each(SERVICES)('$name: the template’s sections in order, each named by its heading', (service) => {
    render(<ServicePage service={service} brandBook={ON} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      `${service.headline.lead} ${service.headline.em}`,
    );
    expect(main()).toHaveAttribute('data-service', service.id);
    const names = within(main())
      .getAllByRole('region')
      .map((section) => section.getAttribute('aria-labelledby'));
    expect(names).toEqual([
      'service-title',
      'problem-title',
      'what-you-get-title',
      'how-title',
      'levels-title',
      'privacy-title',
      'questions-title',
      'more-title',
      'closing-title',
    ]);
    expect(within(region('How it works')).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region('Sound familiar?')).getAllByRole('listitem')).toHaveLength(3);
    expect(within(region('Your data')).getByRole('link', { name: 'Read the privacy policy' })).toHaveAttribute(
      'href',
      '/privacy',
    );
  });

  it.each(SERVICES)('$name: links the other three services, never itself', (service) => {
    render(<ServicePage service={service} brandBook={ON} />);
    const links = within(region('The other services'))
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(links).toHaveLength(3);
    expect(links).not.toContain(servicePath(service.id));
  });

  it('Brand book: open with the switch on, Advanced coming; opening soon with it off, never available', () => {
    const service = serviceById('brand-book')!;
    const { unmount } = render(<ServicePage service={service} brandBook={ON} />);
    expect(chipsIn(region('Free, and Advanced'))).toEqual(['Available now', 'Coming next']);
    expect(within(main()).getAllByText('Available now').length).toBeGreaterThan(0);
    unmount();
    render(<ServicePage service={service} brandBook={OFF} />);
    expect(main()).not.toHaveTextContent('Available now');
    expect(chipsIn(region('Free, and Advanced'))).toEqual(['Opening soon', 'Coming next']);
    expect(chipsIn(region('Know who you are, in words you can use.'))).toEqual(['Opening soon']);
  });

  it('Discovery: the five tests open only with both switches on, the advanced level coming next (#688)', () => {
    const service = serviceById('discovery')!;
    const { unmount } = render(<ServicePage service={service} brandBook={ON} fiveTests={ON} />);
    expect(main()).toHaveAttribute('data-service', 'discovery');
    const hero = region('Know yourself first, then your brand.');
    expect(chipsIn(hero)).toEqual(['Available now']);
    expect(hero.querySelector('[data-hour="dawn"]')).not.toBeNull();
    const gets = within(region('What you get')).getAllByRole('listitem');
    expect(gets.map((card) => within(card).getByRole('heading').textContent)).toEqual([
      'Personality',
      'Values and why',
      'Strengths and career',
      'Archetype and shadow',
      'Brand perception',
    ]);
    expect(gets.map((card) => chipsIn(card)[0])).toEqual(Array(5).fill('Available now'));
    expect(chipsIn(region('Basic, and Advanced'))).toEqual(['Available now', 'Coming next']);
    // Its way in is the brand book's: sign-up, then the start page, where the tests begin.
    expect(within(hero).getByRole('link', { name: 'Get your brand book' })).toHaveAttribute(
      'href',
      BRAND_BOOK_LINKS.signUp,
    );
    unmount();
    for (const [book, five] of [
      [ON, OFF],
      [OFF, ON],
      [OFF, OFF],
    ] as const) {
      const { unmount: again } = render(<ServicePage service={service} brandBook={book} fiveTests={five} />);
      expect(chipsIn(region('Know yourself first, then your brand.'))).toEqual(['Opening soon']);
      expect(chipsIn(region('What you get'))).toEqual(Array(5).fill('Opening soon'));
      expect(chipsIn(region('Basic, and Advanced'))).toEqual(['Opening soon', 'Coming next']);
      again();
    }
  });

  it('Discovery: says it is a self-reflection for people 18 or over, not a psychological assessment', async () => {
    render(<ServicePage service={serviceById('discovery')!} brandBook={ON} fiveTests={ON} />);
    const questions = region('Questions');
    await userEvent.click(within(questions).getByText('Is it a psychological test?'));
    expect(questions).toHaveTextContent('not a psychological assessment or a diagnosis');
    expect(region('Your data')).toHaveTextContent('opt-in, for people 18 or over');
    expect(main().textContent).not.toMatch(/[$€£]\s?\d/);
  });

  it('Footprint: the review and cleanup on X today, the analysis and LinkedIn coming, switch on or off', () => {
    const service = serviceById('footprint')!;
    for (const on of [ON, OFF]) {
      const { unmount } = render(<ServicePage service={service} brandBook={on} />);
      const gets = region('What you get');
      const cards = within(gets).getAllByRole('listitem');
      expect(cards.map((card) => [within(card).getByRole('heading').textContent, chipsIn(card)[0]])).toEqual([
        ['Review your past on X', SERVICE_STATUS_LABEL['x-today']],
        ['Tidy what no longer fits', SERVICE_STATUS_LABEL['x-today']],
        ['Analysis against your brand book', SERVICE_STATUS_LABEL.next],
        ['Your LinkedIn history', SERVICE_STATUS_LABEL.next],
      ]);
      expect(within(main()).getAllByRole('link', { name: 'Install the extension' })[0]).toHaveAttribute(
        'href',
        INSTALL_URL,
      );
      expect(
        within(region('Questions')).getByRole('link', { name: 'Read the risks before you start.' }),
      ).toHaveAttribute('href', '/risks');
      unmount();
    }
  });

  it('Planning: the plan opens with the brand book, the rhythm and publishing coming next', () => {
    const service = serviceById('planning')!;
    const { unmount } = render(<ServicePage service={service} brandBook={ON} />);
    const coming = (root: HTMLElement) =>
      within(root)
        .getAllByRole('listitem')
        .filter((card) => card.getAttribute('data-status') === 'next')
        .map((card) => within(card).getByRole('heading').textContent);
    expect(coming(region('What you get'))).toEqual(['A weekly publishing rhythm', 'Publishing with your approval']);
    expect(chipsIn(region('Today, and next'))).toEqual(['Available now', 'Coming next']);
    unmount();
    render(<ServicePage service={service} brandBook={OFF} />);
    expect(main()).not.toHaveTextContent('Available now');
    expect(chipsIn(region('Today, and next'))).toEqual(['Opening soon', 'Coming next']);
  });

  it('opens a question with the keyboard, as a native fold', async () => {
    render(<ServicePage service={serviceById('planning')!} brandBook={ON} />);
    const question = within(region('Questions')).getByText('Is Planning about paid ads?');
    const fold = question.closest('details')!;
    expect(fold.open).toBe(false);
    question.focus();
    await userEvent.click(question);
    expect(fold.open).toBe(true);
    expect(fold).toHaveTextContent('No ad buying.');
  });

  it('leads back to the hub from its eyebrow and its closing section', () => {
    render(<ServicePage service={serviceById('brand-book')!} brandBook={ON} />);
    const hero = region('Know who you are, in words you can use.');
    expect(within(hero).getByRole('link', { name: 'Services' })).toHaveAttribute('href', '/services');
    expect(within(hero).getByRole('link', { name: 'How it works' })).toHaveAttribute('href', '#how');
    const closing = region('Start with who you are.');
    expect(within(closing).getByRole('link', { name: 'All services' })).toHaveAttribute('href', '/services');
  });
});
