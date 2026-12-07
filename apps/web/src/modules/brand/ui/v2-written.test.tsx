// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { V2_WORDS } from './v2-content';
import { WrittenPart, readWritten } from './v2-written';

const WHY = sampleByKey('written', 'why');

describe('WrittenPart (#617)', () => {
  it('saves typed text after a pause, says it is private, and counts its characters', async () => {
    const { changes } = renderPart(WrittenPart, WHY);
    const box = screen.getByRole('textbox', { name: /free year/ });
    await userEvent.type(box, 'Sail');
    expect(changes).toHaveBeenLastCalledWith('why-1', { text: 'Sail' }, { defer: true });
    expect(screen.getByText(V2_WORDS.privateNote)).toBeInTheDocument();
    expect(box).toHaveAccessibleDescription(/4 of 2000 characters/);
  });

  it('skips a skippable prompt, and answers it after all', async () => {
    const { changes } = renderPart(WrittenPart, WHY);
    await userEvent.click(screen.getByRole('button', { name: 'Skip this question' }));
    expect(changes).toHaveBeenLastCalledWith('why-1', { skipped: true }, undefined);
    expect(screen.getByText('You skipped this question.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Answer it instead' }));
    expect(changes).toHaveBeenLastCalledWith('why-1', null, undefined);
  });

  it('clears an answer emptied, and shows the advanced prompt as one line at advanced', async () => {
    const { changes } = renderPart(WrittenPart, WHY, { start: { 'why-1': { text: 'A' } }, level: 'advanced' });
    await userEvent.clear(screen.getByRole('textbox', { name: /free year/ }));
    expect(changes).toHaveBeenLastCalledWith('why-1', null, { defer: true });
    expect(screen.getByRole('textbox', { name: /thank you for/ }).tagName).toBe('INPUT');
  });

  it('reads a stored answer', () => {
    expect(readWritten({ text: 'x', private: true })).toEqual({ text: 'x', skipped: false });
    expect(readWritten({ skipped: true })).toEqual({ text: '', skipped: true });
    expect(readWritten(null)).toEqual({ text: '', skipped: false });
  });
});
