// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { ChoicePart, inGrid, pickHint } from './v2-choice';

const WORDS = sampleByKey('choice', 'words');

describe('ChoicePart (#617)', () => {
  it('asks a question that takes several as checkboxes, the rest disabled at its most', async () => {
    const { changes } = renderPart(ChoicePart, WORDS);
    const group = screen.getByRole('group', { name: /which words describe you today/ });
    expect(group).toHaveAccessibleDescription(/Choose up to 2\./);
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Bold' })[0]!);
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Warm' })[0]!);
    expect(changes).toHaveBeenLastCalledWith('w-now', ['bold', 'warm'], undefined);
    expect(screen.getAllByRole('checkbox', { name: 'Curious' })[0]).toBeDisabled();
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Bold' })[0]!);
    await userEvent.click(screen.getAllByRole('checkbox', { name: 'Warm' })[0]!);
    expect(changes).toHaveBeenLastCalledWith('w-now', null, undefined);
  });

  it('asks a question that takes one as a radio group, says when it is optional, and clears it', async () => {
    const { changes } = renderPart(ChoicePart, WORDS);
    const group = screen.getByRole('radiogroup', { name: /\(optional\)$/ });
    expect(group).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('radio', { name: 'Steady' })[0]!);
    expect(changes).toHaveBeenLastCalledWith('w-maybe', ['steady'], undefined);
    await userEvent.click(screen.getByRole('button', { name: 'Clear this answer' }));
    expect(changes).toHaveBeenLastCalledWith('w-maybe', null, undefined);
  });

  it('says what is wrong under the question', () => {
    renderPart(ChoicePart, WORDS, { problems: { 'w-now': 'Choose one of the options.' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Choose one of the options.');
  });

  it('says how many a question takes: a number, a range, or at most (#617: never “up to 7” under “5 to 7”)', () => {
    expect(pickHint({ min: 5, max: 5 })).toBe('Choose 5.');
    expect(pickHint({ min: 5, max: 7 })).toBe('Choose 5 to 7.');
    expect(pickHint({ min: 1, max: 3 })).toBe('Choose up to 3.');
  });

  it('puts many short options in a grid of columns, and sentences in one column', () => {
    const words = Array.from({ length: 50 }, (_, i) => ({ text: `Word ${String(i)}` }));
    expect(inGrid(words)).toBe(true);
    expect(inGrid(words.slice(0, 6))).toBe(false);
    expect(inGrid([...words, { text: 'A whole sentence that would not fit a narrow column.' }])).toBe(false);
  });

  it('asks a question of many words as a grid, with its range and how many are chosen', async () => {
    const options = Array.from({ length: 12 }, (_, i) => ({ key: `w${String(i)}`, text: `Word ${String(i)}` }));
    const part = {
      ...WORDS,
      options,
      items: [{ ...WORDS.items[0]!, key: 'words-now', text: 'Pick 5 to 7 words.', pick: { min: 5, max: 7 } }],
    };
    renderPart(ChoicePart, part);
    const group = screen.getByRole('group', { name: 'Pick 5 to 7 words.' });
    expect(group).toHaveAccessibleDescription(/^Choose 5 to 7\./);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Word 3' }));
    expect(group).toHaveAccessibleDescription(/Choose 5 to 7\. 1 chosen\./);
  });
});
