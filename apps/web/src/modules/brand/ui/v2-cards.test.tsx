// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { CardsPart, rankingOf, rankingValue } from './v2-cards';

const CARDS = sampleByKey('cards', 'value-cards');
const pileGroup = (name: string) => screen.getByRole('radiogroup', { name });

describe('CardsPart (#617): sorting', () => {
  it('sorts each card into a pile with a radio group, and marks a full pile', async () => {
    const { changes } = renderPart(CardsPart, CARDS);
    expect(screen.getAllByRole('radiogroup')).toHaveLength(4);
    await userEvent.click(within(pileGroup('Family')).getByRole('radio', { name: 'Very important' }));
    await userEvent.click(within(pileGroup('Mastery')).getByRole('radio', { name: 'Very important' }));
    expect(changes).toHaveBeenLastCalledWith('c-mastery', 'very', undefined);
    const full = within(pileGroup('Calm')).getByRole('radio', { name: 'Very important (full)' });
    expect(full).toBeDisabled();
  });

  it('sorts by keyboard: the arrow keys move a card between piles', async () => {
    const { changes } = renderPart(CardsPart, CARDS, { start: { 'c-calm': 'some' } });
    const some = within(pileGroup('Calm')).getByRole('radio', { name: 'Somewhat important' });
    some.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(changes).toHaveBeenLastCalledWith('c-calm', 'not', undefined);
  });
});

describe('CardsPart: ranking', () => {
  const sorted = { 'c-family': 'very', 'c-mastery': 'some', 'c-adventure': 'very', 'c-calm': 'not' };

  it('adds cards from the ranked piles, up to the level’s count, and moves them with buttons', async () => {
    const { changes, latest } = renderPart(CardsPart, CARDS, { start: sorted });
    const ranking = screen.getByRole('region', { name: 'Rank your top 2' });
    expect(within(ranking).queryByRole('button', { name: 'Add Calm to your ranking' })).toBeNull();
    await userEvent.click(within(ranking).getByRole('button', { name: 'Add Mastery to your ranking' }));
    await userEvent.click(within(ranking).getByRole('button', { name: 'Add Family to your ranking' }));
    expect(within(ranking).getByRole('button', { name: 'Add Adventure to your ranking' })).toBeDisabled();
    expect(latest.answers['value-cards']).toEqual({ order: ['c-mastery', 'c-family'] });
    await userEvent.click(within(ranking).getByRole('button', { name: 'Move Family up' }));
    expect(changes).toHaveBeenLastCalledWith('value-cards', { order: ['c-family', 'c-mastery'] }, { defer: false });
    await userEvent.click(within(ranking).getByRole('button', { name: 'Remove Family from your ranking' }));
    expect(latest.answers['value-cards']).toEqual({ order: ['c-mastery'] });
  });

  it('drops a card from the ranking when it leaves the ranked piles', async () => {
    const { latest } = renderPart(CardsPart, CARDS, {
      start: { ...sorted, 'value-cards': { order: ['c-family'] } },
    });
    await userEvent.click(within(pileGroup('Family')).getByRole('radio', { name: 'Not important' }));
    expect(latest.answers['c-family']).toBe('not');
    expect(latest.answers['value-cards']).toBeUndefined();
  });

  it('takes a note for each ranked card at advanced, saved after a pause', async () => {
    const { changes } = renderPart(CardsPart, CARDS, {
      start: { ...sorted, 'value-cards': { order: ['c-family'] } },
      level: 'advanced',
    });
    expect(screen.getByRole('region', { name: 'Rank your top 3' })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: /Family, optional/ }), 'Hi');
    expect(changes).toHaveBeenLastCalledWith(
      'value-cards',
      { order: ['c-family'], notes: { 'c-family': 'Hi' } },
      {
        defer: true,
      },
    );
  });

  it('reads and writes a ranking, empty as null', () => {
    expect(rankingOf({ order: ['a', 3], notes: { a: 'x', b: 2 } })).toEqual({ order: ['a'], notes: { a: 'x' } });
    expect(rankingOf('nope')).toEqual({ order: [], notes: {} });
    expect(rankingValue({ order: [], notes: {} })).toBeNull();
    expect(rankingValue({ order: ['a'], notes: { b: 'x' } })).toEqual({ order: ['a'] });
  });
});
