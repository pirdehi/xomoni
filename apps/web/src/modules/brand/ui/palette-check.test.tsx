// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { checkPalette } from '../domain/contrast';
import { PaletteCheckNote } from './palette-check';

const READS = checkPalette([
  { name: 'Ink', hex: '#1F2937' },
  { name: 'Paper', hex: '#FAFAF7' },
]);
const FAILS = checkPalette([
  { name: 'Stone', hex: '#9A8F80' },
  { name: 'Paper', hex: '#FAFAF7' },
]);

describe('a palette’s check, said calmly (#566)', () => {
  it('is a quiet line when the text and background read well', () => {
    render(<PaletteCheckNote check={READS} />);
    expect(screen.getByRole('note')).toHaveTextContent('Text and background read well. Ink (#1F2937) on Paper');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('names a failing pair, its ratio, what WCAG AA asks and the nearest fix, with its colour', () => {
    render(<PaletteCheckNote check={FAILS} />);
    const note = screen.getByRole('note', { name: 'Contrast to check' });
    expect(note).toHaveTextContent(
      'Stone (#9A8F80) on Paper (#FAFAF7) is 3.0:1. Body text reads best at 4.5:1 or more (WCAG AA).',
    );
    expect(note).toHaveTextContent(`A darker Stone, ${FAILS?.suggestion?.hex ?? ''}, gives`);
    const chips = [...note.querySelectorAll<HTMLElement>('span[aria-hidden]')];
    expect(chips.some((chip) => chip.style.backgroundColor !== '')).toBe(true);
    expect(within(note).queryByRole('button')).toBeNull();
  });

  it('offers Use for the suggestion in the editor', async () => {
    const onUse = vi.fn();
    render(<PaletteCheckNote check={FAILS} onUse={onUse} />);
    await userEvent.click(screen.getByRole('button', { name: `Use ${FAILS?.suggestion?.hex ?? ''}` }));
    expect(onUse).toHaveBeenCalledWith(FAILS?.suggestion);
  });

  it('is nothing for a palette of fewer than two colours', () => {
    const { container } = render(<PaletteCheckNote check={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
