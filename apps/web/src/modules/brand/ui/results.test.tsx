// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DONE_SESSION, QUESTIONS_SESSION, RECORDS } from '@test/fakes/brand';
import type { TestSession } from '../domain/session';
import { TestResults } from './results';

vi.mock('../server/actions', () => ({ startTest: vi.fn() }));

const rows = () => within(screen.getByRole('region', { name: 'Your scores' })).getAllByRole('listitem');

describe('TestResults (#541)', () => {
  it('shows the archetypes’ primary and secondary, and every score as a whole number, highest first', () => {
    render(<TestResults session={DONE_SESSION} previous={null} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Made-up archetypes: your results' })).toBeInTheDocument();
    expect(screen.getByText('Taken on 1 December 2026.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Your primary archetype' })).toHaveTextContent(
      'The FoxQuick and curious.',
    );
    expect(screen.getByRole('region', { name: 'Your secondary archetype' })).toHaveTextContent('The Elk');
    expect(rows().map((row) => row.textContent)).toEqual([
      'The Fox88 out of 100 · Very like youQuick and curious.',
      'The Elk63 out of 100 · Somewhat like youSteady and strong.',
      'The Owl50 out of 100 · Somewhat like youWise and calm.',
    ]);
    expect(screen.getByText('Brand insight, not a psychological assessment.')).toBeInTheDocument();
  });

  it('shows the change since the take before', () => {
    render(<TestResults session={DONE_SESSION} previous={RECORDS[0]!} />);
    expect(screen.getByText(/Compared with your take on 1 November 2026\./)).toBeInTheDocument();
    expect(rows()[0]).toHaveTextContent('+25 since last time');
    expect(rows()[1]).toHaveTextContent('+13 since last time');
    expect(rows()[2]).toHaveTextContent('−13 since last time');
  });

  it('shows a test other than the archetypes without a primary', () => {
    const traits: TestSession = {
      ...DONE_SESSION,
      instrument: { ...DONE_SESSION.instrument, key: 'big-five', title: 'Made-up traits' },
      scores: { dimensions: { owl: 10 } },
    };
    render(<TestResults session={traits} previous={null} />);
    expect(screen.queryByRole('region', { name: 'Your primary archetype' })).not.toBeInTheDocument();
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('10 out of 100 · Less like you');
  });

  it('shows a questionnaire’s own answers, and those left out', () => {
    const done: TestSession = {
      ...QUESTIONS_SESSION,
      status: 'completed',
      completedAt: '2026-12-02T10:30:00Z',
      answers: { role: 'Writer', stage: 'Late', skills: ['Writing', 'Design'], years: 12 },
      scores: {},
    };
    render(<TestResults session={done} previous={null} />);
    const answers = screen.getByRole('region', { name: 'Your answers' });
    expect(answers).toHaveTextContent('Your role?Writer');
    expect(answers).toHaveTextContent('Your skills?Writing, Design');
    expect(answers).toHaveTextContent('How many years?12');
    expect(answers).toHaveTextContent('Your story?Not answered');
    expect(screen.queryByRole('region', { name: 'Your scores' })).not.toBeInTheDocument();
  });

  it('offers the way back and a retake', () => {
    render(<TestResults session={DONE_SESSION} previous={null} />);
    expect(screen.getByRole('link', { name: 'Back to your tests' })).toHaveAttribute('href', '/brand/tests');
    expect(screen.getByRole('button', { name: 'Retake Made-up archetypes' })).toBeInTheDocument();
  });

  it('shows no scores it doesn’t have', () => {
    render(<TestResults session={{ ...DONE_SESSION, scores: null, completedAt: null }} previous={null} />);
    expect(within(screen.getByRole('region', { name: 'Your scores' })).queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.queryByText(/Taken on/)).not.toBeInTheDocument();
  });
});
