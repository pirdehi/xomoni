// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { SlidersPart, sliderWords } from './v2-sliders';

const SLIDERS = sampleByKey('sliders', 'lifestyle');

describe('SlidersPart (#617)', () => {
  it('is a slider between two poles, not set until moved, its value said in words', async () => {
    const { changes } = renderPart(SlidersPart, SLIDERS, { level: 'advanced' });
    const slider = screen.getByRole('slider', { name: 'A calm pace or A fast pace?' });
    expect(slider).toHaveAttribute('aria-valuetext', 'Not set yet');
    expect(slider).toHaveAttribute('type', 'range');
    expect(slider).toHaveAttribute('step', '1');
    // A native range input: the browser moves it with the arrow keys, Home and End; here its change is played.
    fireEvent.change(slider, { target: { value: '1' } });
    expect(changes).toHaveBeenLastCalledWith('sl-pace', { value: 1 }, undefined);
    expect(slider).toHaveAttribute('aria-valuetext', '1 of 3 toward A fast pace');
  });

  it('keeps it in the middle without moving it, then asks how much it matters', async () => {
    const { changes } = renderPart(SlidersPart, SLIDERS, { level: 'advanced' });
    const importance = screen.getAllByRole('radiogroup', { name: /How much this matters to you/ })[0]!;
    expect(importance.querySelector('input')).toBeDisabled();
    await userEvent.click(screen.getAllByRole('button', { name: 'Keep it in the middle' })[0]!);
    expect(changes).toHaveBeenLastCalledWith('sl-pace', { value: 0 }, undefined);
    await userEvent.click(
      screen.getAllByRole('radiogroup', { name: /How much/ })[0]!.querySelector('input[value="4"]')!,
    );
    expect(changes).toHaveBeenLastCalledWith('sl-pace', { value: 0, importance: 4 }, undefined);
  });

  it('says where a value sits', () => {
    expect(sliderWords(0, 3, 'L', 'R')).toBe('In the middle, between L and R');
    expect(sliderWords(-2, 3, 'L', 'R')).toBe('2 of 3 toward L');
  });
});
