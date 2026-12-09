// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { ForcedChoicePart } from './v2-forced-choice';

const PART = sampleByKey('forced-choice', 'most-least');
const FIRST = 'Sample: I make sure everyone is heard.';

describe('ForcedChoicePart (#617)', () => {
  it('lists each statement once, in a table with a most and a least column of named radio buttons', async () => {
    const { changes } = renderPart(ForcedChoicePart, PART);
    const table = screen.getByRole('table', { name: 'Group 1' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Statement', 'Most like me', 'Least like me']);
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((h) => h.textContent),
    ).toEqual(PART.blocks[0]!.statements.map((statement) => statement.text));
    expect(screen.getAllByText(FIRST)).toHaveLength(1);
    await userEvent.click(screen.getByRole('radio', { name: `Most like me ${FIRST}` }));
    expect(changes).toHaveBeenLastCalledWith('fc1', { most: 'fc1-a' }, undefined);
    expect(screen.getByRole('radio', { name: `Least like me ${FIRST}` })).toBeDisabled();
    await userEvent.click(screen.getByRole('radio', { name: 'Least like me Sample: I keep my options open.' }));
    expect(changes).toHaveBeenLastCalledWith('fc1', { most: 'fc1-a', least: 'fc1-c' }, undefined);
  });

  it('makes each column one radio group: the arrow keys move the choice within it, by keyboard alone', async () => {
    const { changes } = renderPart(ForcedChoicePart, PART, { start: { fc1: { most: 'fc1-b' } } });
    const chosen = screen.getByRole('radio', { name: 'Most like me Sample: I push to finish first.' });
    expect(chosen).toBeChecked();
    const most = screen
      .getAllByRole('radio')
      .filter((radio) => radio.getAttribute('name') === chosen.getAttribute('name'));
    expect(most).toHaveLength(3);
    chosen.focus();
    await userEvent.keyboard('{ArrowDown}');
    expect(changes).toHaveBeenLastCalledWith('fc1', { most: 'fc1-c' }, undefined);
  });

  it('says what is wrong under the group, and shows a finished take without changing it', () => {
    renderPart(ForcedChoicePart, PART, {
      start: { fc1: { most: 'fc1-a', least: 'fc1-b' } },
      problems: { fc1: 'One statement can’t be both most and least like you.' },
      readOnly: true,
    });
    expect(screen.getByRole('alert')).toHaveTextContent('both most and least');
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
  });
});
