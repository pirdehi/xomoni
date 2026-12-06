// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ARCHETYPES, QUESTIONNAIRE } from '@test/fakes/brand';
import type { Question } from '../domain/instrument';
import { LikertQuestion, QuestionField } from './questions';

const item = (key: string): Question => {
  const found = QUESTIONNAIRE.items.find((candidate) => candidate.key === key);
  if (!found) throw new Error(key);
  return found;
};

describe('LikertQuestion (#541)', () => {
  it('is a radio group named by its statement, one radio per point of the scale', async () => {
    const onAnswer = vi.fn();
    render(
      <LikertQuestion
        item={ARCHETYPES.items[0]!}
        number={1}
        scale={ARCHETYPES.scale}
        value={undefined}
        onAnswer={onAnswer}
      />,
    );
    const group = screen.getByRole('radiogroup', { name: '1. Made-up statement 1.' });
    expect(group).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    expect(screen.getAllByRole('radio').some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
    await userEvent.click(screen.getByRole('radio', { name: 'Agree' }));
    expect(onAnswer).toHaveBeenCalledWith('a01', 4);
  });

  it('shows the answer given, and moves along the scale with the arrow keys', async () => {
    const onAnswer = vi.fn();
    render(
      <LikertQuestion item={ARCHETYPES.items[0]!} number={1} scale={ARCHETYPES.scale} value={3} onAnswer={onAnswer} />,
    );
    const neutral = screen.getByRole('radio', { name: 'Neutral' });
    expect(neutral).toBeChecked();
    neutral.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onAnswer).toHaveBeenCalledWith('a01', 4);
  });

  it('says what is wrong with the answer, tied to its group', () => {
    render(
      <LikertQuestion
        item={ARCHETYPES.items[0]!}
        number={1}
        scale={{ min: 0, max: 1, labels: ['No'] }}
        value={undefined}
        problem="Choose one point of the scale."
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.getByRole('radiogroup')).toHaveAccessibleDescription('Choose one point of the scale.');
    // A point without its label is named by its number.
    expect(screen.getByRole('radio', { name: '1' })).toBeInTheDocument();
  });
});

describe('QuestionField', () => {
  it('a line of text: saved after a pause, cleared when emptied, sent when left', async () => {
    const onAnswer = vi.fn();
    const onLeave = vi.fn();
    const { rerender } = render(
      <QuestionField item={item('role')} value={undefined} onAnswer={onAnswer} onLeave={onLeave} />,
    );
    const input = screen.getByRole('textbox', { name: /Your role\?/ });
    expect(input).toHaveAttribute('maxlength', '40');
    expect(screen.getByText('Up to 40 characters.')).toBeInTheDocument();
    await userEvent.type(input, 'W');
    expect(onAnswer).toHaveBeenLastCalledWith('role', 'W', { defer: true });
    rerender(<QuestionField item={item('role')} value="W" onAnswer={onAnswer} onLeave={onLeave} />);
    await userEvent.clear(input);
    expect(onAnswer).toHaveBeenLastCalledWith('role', null, { defer: true });
    await userEvent.tab();
    expect(onLeave).toHaveBeenCalled();
  });

  it('a paragraph, marked optional, keeps spaces as typed', async () => {
    const onAnswer = vi.fn();
    render(<QuestionField item={item('story')} value="Once" onAnswer={onAnswer} onLeave={vi.fn()} />);
    const area = screen.getByRole('textbox', { name: 'Your story? (optional)' });
    expect(area).toHaveValue('Once');
    await userEvent.type(area, ' ');
    expect(onAnswer).toHaveBeenLastCalledWith('story', 'Once ', { defer: true });
  });

  it('one option, saved at once', async () => {
    const onAnswer = vi.fn();
    render(<QuestionField item={item('stage')} value="Early" onAnswer={onAnswer} onLeave={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'Early' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Late' }));
    expect(onAnswer).toHaveBeenCalledWith('stage', 'Late');
  });

  it('several options, in the list’s order, cleared when none is left', async () => {
    const onAnswer = vi.fn();
    const { rerender } = render(
      <QuestionField item={item('skills')} value={undefined} onAnswer={onAnswer} onLeave={vi.fn()} />,
    );
    expect(screen.getByRole('group', { name: 'Your skills? (optional)' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Design' }));
    expect(onAnswer).toHaveBeenLastCalledWith('skills', ['Design']);
    rerender(<QuestionField item={item('skills')} value={['Design']} onAnswer={onAnswer} onLeave={vi.fn()} />);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Writing' }));
    expect(onAnswer).toHaveBeenLastCalledWith('skills', ['Writing', 'Design']);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Design' }));
    expect(onAnswer).toHaveBeenLastCalledWith('skills', null);
  });

  it('several options, with the server’s problem shown', () => {
    render(
      <QuestionField
        item={item('skills')}
        value={['Design']}
        problem="Choose each option once."
        onAnswer={vi.fn()}
        onLeave={vi.fn()}
      />,
    );
    expect(screen.getByText('Choose each option once.')).toBeInTheDocument();
  });

  it('a number: saved after a pause, cleared when emptied, and never saved when it isn’t one', async () => {
    const onAnswer = vi.fn();
    const onLeave = vi.fn();
    render(<QuestionField item={item('years')} value={12} onAnswer={onAnswer} onLeave={onLeave} />);
    const input = screen.getByRole('textbox', { name: /How many years\?/ });
    expect(input).toHaveValue('12');
    expect(input).toHaveAttribute('inputmode', 'decimal');
    await userEvent.clear(input);
    expect(onAnswer).toHaveBeenLastCalledWith('years', null, { defer: true });
    await userEvent.type(input, '7');
    expect(onAnswer).toHaveBeenLastCalledWith('years', 7, { defer: true });
    await userEvent.tab();
    expect(onLeave).toHaveBeenCalled();
  });

  it('a number that isn’t one says so, and isn’t saved', async () => {
    const onAnswer = vi.fn();
    render(<QuestionField item={item('years')} value={undefined} onAnswer={onAnswer} onLeave={vi.fn()} />);
    await userEvent.type(screen.getByRole('textbox', { name: /How many years\?/ }), 'ten');
    expect(screen.getByText('Enter a number.')).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
  });
});
