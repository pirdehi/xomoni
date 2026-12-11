// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetNavigation, router, setLocation } from '@test/fakes/navigation';
import { INTERFACE_COLOURS, LOGO_COLOURS, LOGO_RULES, TYPEFACES, UPCOMING_PARTS } from '../domain/brand-book';
import { BrandBook } from './brand-book';
import { TYPEFACE_FAMILIES } from './brand-book-fonts';

const PATH = '/product/brand-book';

/** The cards of a list on the page, by the list's name. */
const cards = (name: string) => within(screen.getByRole('list', { name })).getAllByRole('listitem');

/** Replaces the browser's clipboard for one test. */
function clipboard(writeText: ((text: string) => Promise<void>) | null) {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: writeText ? { writeText } : undefined });
}

beforeEach(() => {
  resetNavigation();
  setLocation(PATH);
});
afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('BrandBook (#599)', () => {
  it('names the page and links each of its sections, in order', () => {
    render(<BrandBook />);
    expect(screen.getByRole('heading', { level: 1, name: 'Brand book' })).toBeInTheDocument();
    const contents = within(screen.getByRole('navigation', { name: 'On this page' })).getAllByRole('link');
    expect(contents.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Logo', '#logo'],
      ['Colours', '#colours'],
      ['Typography', '#typography'],
      ['Rules', '#rules'],
      ['To decide', '#to-decide'],
      ['Not written yet', '#not-written-yet'],
    ]);
    for (const link of contents) {
      const region = screen.getByRole('region', { name: link.textContent });
      expect(region).toHaveAttribute('id', link.getAttribute('href')?.slice(1));
    }
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(
      contents.map((link) => link.textContent),
    );
  });

  it('shows the logo on a light ground first: colour and black, each with its SVG to download', () => {
    render(<BrandBook />);
    expect(screen.getByRole('radio', { name: 'Light ground' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Dark ground' })).not.toBeChecked();
    const logos = cards('The logo on a light ground');
    expect(logos.map((card) => within(card).getByRole('img').getAttribute('alt'))).toEqual([
      'Xomoni mark, colour',
      'Xomoni logotype, colour',
      'Xomoni mark, black',
      'Xomoni logotype, black',
    ]);
    const first = logos[1]!;
    expect(within(first).getByRole('img')).toHaveAttribute('src', '/brand-kit/xomoni-logotype-colour.svg');
    const download = within(first).getByRole('link', { name: 'Download SVG: Logotype, colour' });
    expect(download).toHaveAttribute('href', '/brand-kit/xomoni-logotype-colour.svg');
    expect(download).toHaveAttribute('download', 'xomoni-logotype-colour.svg');
    for (const card of logos) {
      expect(card.querySelector('[data-ground]')).toHaveAttribute('data-ground', 'light');
      expect(card.querySelector('[data-ground]')).toHaveStyle({ backgroundColor: '#FFFFFF' });
    }
  });

  it('shows the versions for a dark ground when the address asks for it, on the logo’s ink', () => {
    setLocation(PATH, 'ground=dark');
    render(<BrandBook />);
    expect(screen.getByRole('radio', { name: 'Dark ground' })).toBeChecked();
    const logos = cards('The logo on a dark ground');
    expect(logos.map((card) => within(card).getByRole('img').getAttribute('src'))).toEqual([
      '/brand-kit/xomoni-mark-colour.svg',
      '/brand-kit/xomoni-logotype-colour-on-dark.svg',
      '/brand-kit/xomoni-mark-white.svg',
      '/brand-kit/xomoni-logotype-white.svg',
    ]);
    for (const card of logos) expect(card.querySelector('[data-ground]')).toHaveStyle({ backgroundColor: '#121514' });
    expect(screen.queryByRole('list', { name: 'The logo on a light ground' })).not.toBeInTheDocument();
  });

  it('reads an unknown ground in the address as the light one', () => {
    setLocation(PATH, 'ground=purple');
    render(<BrandBook />);
    expect(screen.getByRole('radio', { name: 'Light ground' })).toBeChecked();
    expect(screen.getByRole('list', { name: 'The logo on a light ground' })).toBeInTheDocument();
  });

  it('puts the chosen ground in the address without scrolling, and takes it out again for the light one', async () => {
    render(<BrandBook />);
    await userEvent.click(screen.getByRole('radio', { name: 'Dark ground' }));
    expect(router.push).toHaveBeenLastCalledWith('/product/brand-book?ground=dark', { scroll: false });
  });

  it('goes back to the page’s own address from the dark ground', async () => {
    setLocation(PATH, 'ground=dark');
    render(<BrandBook />);
    await userEvent.click(screen.getByRole('radio', { name: 'Light ground' }));
    expect(router.push).toHaveBeenLastCalledWith('/product/brand-book', { scroll: false });
  });

  it('links the whole pack on GitHub in a new tab, and shows the mark down to 16 pixels', () => {
    render(<BrandBook />);
    const pack = screen.getByRole('link', { name: /The whole pack on GitHub: SVG, PNG and PDF/ });
    expect(pack).toHaveAttribute('href', 'https://github.com/pirdehi/xomoni/tree/main/docs/brand/logo');
    expect(pack).toHaveAttribute('target', '_blank');
    expect(pack).toHaveAttribute('rel', 'noopener noreferrer');
    expect(pack).toHaveAccessibleName('The whole pack on GitHub: SVG, PNG and PDF (opens in a new tab)');
    const sizes = cards('The mark at small sizes');
    expect(sizes.map((size) => size.textContent)).toEqual(['128 px', '48 px', '32 px', '16 px']);
    expect(within(sizes[3]!).getByRole('img', { name: 'The mark at 16 pixels' })).toHaveAttribute('height', '16');
  });

  it('lists each colour with its values, where it is used and how it reads, never by colour alone', () => {
    render(<BrandBook />);
    const logo = cards('The logo’s colours');
    expect(logo).toHaveLength(LOGO_COLOURS.length);
    const red = logo[0]!;
    expect(red).toHaveTextContent('Red');
    expect(red).toHaveTextContent('#F04438');
    expect(red).toHaveTextContent('rgb(240, 68, 56)');
    expect(red).toHaveTextContent('The upper left arm, and the head.');
    expect(red).toHaveTextContent('On white 3.7:1, large text and shapes only.');
    expect(red).toHaveTextContent('On ink 4.8:1, carries text.');
    expect(within(red).getByRole('button', { name: 'Copy #F04438, Red' })).toBeInTheDocument();
    expect(cards('The interface’s colours')).toHaveLength(INTERFACE_COLOURS.length);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('copies a colour’s value and says so, the newest copy replacing the last', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    clipboard(writeText);
    render(<BrandBook />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy #F04438, Red' }));
    expect(writeText).toHaveBeenCalledWith('#F04438');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied #F04438.'));
    await userEvent.click(screen.getByRole('button', { name: 'Copy #161B3D, Night' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied #161B3D.'));
    expect(screen.getByRole('status')).not.toHaveTextContent('#F04438');
  });

  it('says to copy by hand when the browser refuses, and clears that once a copy works', async () => {
    const writeText = vi.fn((): Promise<void> => Promise.reject(new Error('NotAllowedError')));
    clipboard(writeText);
    render(<BrandBook />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy #12B76A, Green' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The browser didn’t allow copying. Select #12B76A and copy it yourself.',
    );
    expect(screen.getByRole('status')).toBeEmptyDOMElement();

    writeText.mockImplementation(() => Promise.resolve());
    await userEvent.click(screen.getByRole('button', { name: 'Copy #12B76A, Green' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Copied #12B76A.'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says to copy by hand in a browser with no clipboard at all', async () => {
    clipboard(null);
    render(<BrandBook />);
    await userEvent.click(screen.getByRole('button', { name: 'Copy #121514, Ink' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Select #121514 and copy it yourself.');
  });

  it('draws each typeface’s line in that typeface, with its use and license', () => {
    render(<BrandBook />);
    const faces = cards('Typefaces');
    expect(faces).toHaveLength(TYPEFACES.length);
    TYPEFACES.forEach((typeface, i) => {
      const card = faces[i]!;
      const specimen = card.querySelector(`[data-typeface="${typeface.id}"]`);
      expect(specimen).toHaveTextContent(typeface.sample);
      // The DOM may drop a family's quotes; the stack is the same.
      expect((specimen as HTMLElement).style.fontFamily.replaceAll(/['"]/g, '')).toBe(
        TYPEFACE_FAMILIES[typeface.id].replaceAll("'", ''),
      );
      expect((specimen as HTMLElement).style.fontWeight).toBe(String(typeface.weight));
      expect(card).toHaveTextContent(typeface.name);
      expect(card).toHaveTextContent(typeface.use);
      expect(card).toHaveTextContent('SIL Open Font License 1.1');
    });
    expect(TYPEFACE_FAMILIES.outfit).toContain("'Outfit'");
    // Sky material's three, as the root layout declares them (ADR-0064).
    expect(TYPEFACE_FAMILIES.gloock).toMatch(/^var\(--font-sky-display\)/);
    expect(TYPEFACE_FAMILIES.onest).toMatch(/^var\(--font-sky-ui\)/);
    expect(TYPEFACE_FAMILIES.vazirmatn).toMatch(/^var\(--font-sky-fa\)/);
    // The Persian line is marked as Persian, right to left; the others are the page's English.
    const persian = faces[3]!.querySelector('[data-typeface="vazirmatn"]');
    expect(persian).toHaveAttribute('lang', 'fa');
    expect(persian).toHaveAttribute('dir', 'rtl');
    expect(faces[1]!.querySelector('[data-typeface="gloock"]')).not.toHaveAttribute('lang');
  });

  it('lists the rules, what is open, and each part not written yet with its label', () => {
    render(<BrandBook />);
    const rules = within(screen.getByRole('region', { name: 'Rules' })).getAllByRole('listitem');
    expect(rules.map((rule) => rule.textContent)).toEqual([...LOGO_RULES]);
    expect(within(screen.getByRole('region', { name: 'To decide' })).getAllByRole('listitem')[0]).toHaveTextContent(
      'Whether and when the extension takes Sky material',
    );
    const upcoming = within(screen.getByRole('region', { name: 'Not written yet' })).getAllByRole('listitem');
    expect(upcoming).toHaveLength(UPCOMING_PARTS.length);
    for (const [i, part] of UPCOMING_PARTS.entries()) {
      expect(upcoming[i]).toHaveTextContent(part.title);
      expect(upcoming[i]).toHaveTextContent('Not written yet');
      expect(upcoming[i]).toHaveTextContent(part.note);
    }
  });
});
