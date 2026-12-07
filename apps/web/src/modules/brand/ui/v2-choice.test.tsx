// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { ChoicePart } from './v2-choice';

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
});
