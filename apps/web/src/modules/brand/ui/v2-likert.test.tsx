// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart, sampleByKey } from '@test/v2-parts';
import { LikertPart } from './v2-likert';

const VALUES = sampleByKey('likert', 'values');
const LIFE = sampleByKey('likert', 'life');

describe('LikertPart (#617)', () => {
  it('asks each statement at the level as a radio group on its scale, never naming its facet', async () => {
    const { changes } = renderPart(LikertPart, VALUES);
    const groups = screen.getAllByRole('radiogroup');
    expect(groups).toHaveLength(3);
    expect(screen.getByRole('radiogroup', { name: /^1\. Sample: helping/ })).toBeInTheDocument();
    expect(screen.queryByText(/Care|Drive|Freedom/)).toBeNull();
    await userEvent.click(screen.getAllByRole('radio', { name: 'Like me' })[0]!);
    expect(changes).toHaveBeenCalledWith('v01', 5, undefined);
  });

  it('asks the advanced statements at advanced', () => {
    renderPart(LikertPart, VALUES, { level: 'advanced' });
    expect(screen.getAllByRole('radiogroup')).toHaveLength(4);
  });

  it('moves along the scale with the arrow keys', async () => {
    const { changes } = renderPart(LikertPart, VALUES, { start: { v01: 3 } });
    const checked = screen.getAllByRole('radio', { name: 'A little like me' })[0]!;
    expect(checked).toBeChecked();
    checked.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(changes).toHaveBeenCalledWith('v01', 4, undefined);
  });

  it('says what is wrong with an answer, tied to its group', () => {
    renderPart(LikertPart, VALUES, { problems: { v01: 'Choose one point of the scale.' } });
    expect(screen.getByRole('radiogroup', { name: /^1\./ })).toHaveAccessibleDescription(
      'Choose one point of the scale.',
    );
  });
});

describe('LikertPart with columns and can’t say', () => {
  it('asks each column as its own named group, adding to the answer column by column', async () => {
    const { changes } = renderPart(LikertPart, LIFE);
    const now = screen.getAllByRole('radiogroup', { name: /Sample: my work feels like mine\. Now/ })[0]!;
    expect(now).toBeInTheDocument();
    expect(screen.getAllByRole('radio', { name: '1, Not at all' }).length).toBeGreaterThan(0);
    await userEvent.click(screen.getAllByRole('radio', { name: '4, Partly' })[0]!);
    expect(changes).toHaveBeenLastCalledWith('l-work', { now: 4 }, undefined);
    await userEvent.click(screen.getAllByRole('radio', { name: 'Can’t say' })[1]!);
    expect(changes).toHaveBeenLastCalledWith('l-work', { now: 4, later: 'unknown' }, undefined);
  });

  it('shows a finished take’s answers without letting them change', () => {
    renderPart(LikertPart, LIFE, { start: { 'l-work': { now: 2 } }, readOnly: true });
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
  });
});
