// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { ForcedChoicePart } from './v2-forced-choice';

const PART = sampleByKey('forced-choice', 'most-least');

describe('ForcedChoicePart (#617)', () => {
  it('asks most and least like me as two named groups over the same statements', async () => {
    const { changes } = renderPart(ForcedChoicePart, PART);
    const most = screen.getByRole('radiogroup', { name: 'Group 1 Most like me' });
    const least = screen.getByRole('radiogroup', { name: 'Group 1 Least like me' });
    await userEvent.click(most.querySelector('input[value="fc1-a"]')!);
    expect(changes).toHaveBeenLastCalledWith('fc1', { most: 'fc1-a' }, undefined);
    expect(least.querySelector('input[value="fc1-a"]')).toBeDisabled();
    await userEvent.click(least.querySelector('input[value="fc1-c"]')!);
    expect(changes).toHaveBeenLastCalledWith('fc1', { most: 'fc1-a', least: 'fc1-c' }, undefined);
  });

  it('moves the choice with the arrow keys, by keyboard alone', async () => {
    const { changes } = renderPart(ForcedChoicePart, PART, { start: { fc1: { most: 'fc1-b' } } });
    const chosen = screen
      .getByRole('radiogroup', { name: 'Group 1 Most like me' })
      .querySelector<HTMLInputElement>('input[value="fc1-b"]')!;
    expect(chosen).toBeChecked();
    chosen.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(changes).toHaveBeenLastCalledWith('fc1', { most: 'fc1-c' }, undefined);
  });
});
