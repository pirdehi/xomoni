// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BODY_SAMPLE, BRAND_FONTS, HEADING_SAMPLE, SPECIMEN_GLYPHS } from '../domain/fonts';
import { fontFamilyOf } from './fonts';
import { FontPair, FontSpecimen, specimenName } from './type-specimen';

describe('a font’s specimen (#566)', () => {
  it('draws the font’s name, a sample and its letters in the font itself, with its kind and character', () => {
    render(<FontSpecimen role="heading" font="Playfair Display" why="Elegant, like your Lover side." />);
    const figure = screen.getByRole('figure', { name: 'Heading font: Playfair Display' });
    for (const text of ['Playfair Display', HEADING_SAMPLE, SPECIMEN_GLYPHS])
      expect(within(figure).getByText(text).style.fontFamily, text).toContain('Playfair Display');
    expect(figure).toHaveTextContent('Headings');
    expect(figure).toHaveTextContent('Serif · A high-contrast display serif: elegant and assured. Best for headings.');
    expect(figure).toHaveTextContent('Elegant, like your Lover side.');
  });

  it('shows a body font with a paragraph to read, and a compact one with its name only', () => {
    const { unmount } = render(<FontSpecimen role="body" font="Lora" />);
    expect(screen.getByText(BODY_SAMPLE).style.fontFamily).toContain('Lora');
    expect(fontFamilyOf('Lora')).toContain('Lora');
    unmount();
    render(<FontSpecimen role="body" font="Lora" why="Warm." compact />);
    const figure = screen.getByRole('figure', { name: 'Body font: Lora' });
    expect(within(figure).queryByText(BODY_SAMPLE)).toBeNull();
    expect(within(figure).queryByText('Warm.')).toBeNull();
    expect(within(figure).getByText('Lora')).toBeInTheDocument();
  });

  it('can draw every font of the list, each in a family of its own', () => {
    const families = new Set<string>();
    for (const font of BRAND_FONTS) {
      const { unmount } = render(<FontSpecimen role="heading" font={font.name} />);
      const name = within(screen.getByRole('figure', { name: specimenName('heading', font.name) })).getByText(
        font.name,
      );
      expect(name.style.fontFamily).toContain(font.name);
      families.add(name.style.fontFamily);
      unmount();
    }
    expect(families.size).toBe(BRAND_FONTS.length);
  });

  it('draws nothing for a name outside the list', () => {
    const { container } = render(<FontSpecimen role="heading" font={'Comic Sans' as never} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('pairs a heading font and a body font in a list', () => {
    render(<FontPair heading={{ font: 'Fraunces' }} body={{ font: 'Inter', why: 'Calm.' }} />);
    const list = screen.getByRole('list', { name: 'Fonts' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByRole('figure', { name: 'Body font: Inter' })).toHaveTextContent('Calm.');
  });
});
