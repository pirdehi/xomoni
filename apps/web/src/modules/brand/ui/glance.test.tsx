// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PALETTE, visualBook } from '@test/fakes/brand-book';
import { type BrandGlance, brandGlance } from '../domain/glance';
import { EDIT_VISUAL_HREF, VISUAL_SECTION_HREF, BrandGlanceCard } from './glance';

const GLANCE = brandGlance({
  sections: visualBook(),
  goal: 'Be known for clear writing',
  primaryArchetype: 'The Fox',
}) as BrandGlance;

const card = () => screen.getByRole('region', { name: 'Your brand at a glance' });

describe('your brand at a glance (#566)', () => {
  it('shows the archetype, the personality, the goal and the first step, each with its label', () => {
    render(<BrandGlanceCard glance={GLANCE} />);
    const facts = within(card())
      .getAllByRole('definition')
      .map((dd) => dd.textContent);
    expect(
      within(card())
        .getAllByRole('term')
        .map((dt) => dt.textContent),
    ).toEqual(['Primary archetype', 'Personality', 'Your goal', 'First step of your 90-day plan']);
    expect(facts).toEqual([
      'The Fox',
      'You explain hard things simply.',
      'Be known for clear writing',
      'Rewrite your headline around clear writing.',
    ]);
    expect(card()).toHaveTextContent('Brand insight, not a diagnosis.');
  });

  it('shows the palette with names and values, its check, and the two fonts as specimens in themselves', () => {
    render(<BrandGlanceCard glance={GLANCE} />);
    const palette = within(card()).getByRole('list', { name: 'Your palette' });
    expect(
      within(palette)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(PALETTE.map((colour) => `${colour.name}${colour.hex}`));
    expect(within(card()).getByRole('note')).toHaveTextContent('Text on background: 14.0:1, easy to read.');
    const heading = within(card()).getByRole('figure', { name: 'Heading font: Fraunces' });
    expect(within(heading).getByText('Fraunces').style.fontFamily).toContain('Fraunces');
    expect(within(card()).getByRole('figure', { name: 'Body font: Inter' })).toBeInTheDocument();
    // Compact: no reasons or samples on the card; the book has them.
    expect(card()).not.toHaveTextContent('Soft and crafted');
  });

  it('says calmly when the palette’s text doesn’t read, and links to the suggestion', () => {
    const failing = brandGlance({
      sections: visualBook([
        { name: 'Stone', hex: '#9A8F80' },
        { name: 'Paper', hex: '#FAFAF7' },
      ]),
      goal: null,
      primaryArchetype: null,
    }) as BrandGlance;
    render(<BrandGlanceCard glance={failing} />);
    const note = within(card()).getByRole('note');
    expect(note).toHaveTextContent(
      'Contrast to check: Stone on Paper is 3.0:1, under the 4.5:1 body text needs. See the suggestion',
    );
    expect(within(note).getByRole('link', { name: 'See the suggestion' })).toHaveAttribute('href', VISUAL_SECTION_HREF);
  });

  it('leads on to the book and to editing the colours and fonts', () => {
    render(<BrandGlanceCard glance={GLANCE} />);
    expect(within(card()).getByRole('link', { name: 'Open your brand book' })).toHaveAttribute('href', '/brand/book');
    expect(within(card()).getByRole('link', { name: 'Edit your colours and fonts' })).toHaveAttribute(
      'href',
      EDIT_VISUAL_HREF,
    );
    expect(EDIT_VISUAL_HREF).toBe('/brand/book/edit?section=visual');
    expect(VISUAL_SECTION_HREF).toBe('/brand/book#section-visual');
  });

  it('leaves out each part the book doesn’t hold', () => {
    const bare: BrandGlance = {
      primaryArchetype: null,
      personality: null,
      palette: [],
      paletteCheck: null,
      fonts: null,
      goal: 'Be known for clear writing',
      firstStep: null,
    };
    render(<BrandGlanceCard glance={bare} />);
    expect(
      within(card())
        .getAllByRole('term')
        .map((dt) => dt.textContent),
    ).toEqual(['Your goal']);
    expect(within(card()).queryByRole('list', { name: 'Your palette' })).toBeNull();
    expect(within(card()).queryByRole('list', { name: 'Fonts' })).toBeNull();
    expect(within(card()).queryByRole('note')).toBeNull();
  });

  it('shows what the person wrote as text, never as HTML', () => {
    const html = { ...GLANCE, goal: '<img src=x onerror=alert(1)>', personality: '<b>bold</b>' };
    const { container } = render(<BrandGlanceCard glance={html} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(card()).toHaveTextContent('<img src=x onerror=alert(1)>');
  });
});
