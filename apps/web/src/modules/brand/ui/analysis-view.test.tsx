// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { analysisRecord } from '@test/fakes/brand';
import { AnalysisView } from './analysis-view';
import { NOT_A_DIAGNOSIS } from './content';

describe('one analysis, read-only (#542)', () => {
  it('shows its kind, when it was made, the note, its title and its blocks as written', () => {
    render(<AnalysisView analysis={analysisRecord('personality')} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Personality analysis' })).toBeInTheDocument();
    expect(screen.getByText('Made on 1 December 2026.')).toBeInTheDocument();
    expect(screen.getByText(NOT_A_DIAGNOSIS)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Your personality analysis' })).toBeInTheDocument();
    expect(screen.getByText('A made-up personality analysis.')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['One insight', 'Another insight']);
    expect(screen.getByRole('link', { name: 'All your analyses' })).toHaveAttribute('href', '/brand/analyses');
  });

  it('has nothing to edit', () => {
    render(<AnalysisView analysis={analysisRecord('archetype')} />);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows text that looks like HTML as text, never as markup', () => {
    const html = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    const { container } = render(
      <AnalysisView
        analysis={analysisRecord('archetype', {
          content: { key: 'archetype', title: 'T', blocks: [{ type: 'paragraph', text: html }] },
        })}
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(html)).toBeInTheDocument();
  });

  it('still shows an analysis kept in a shape the page doesn’t read, as stored', () => {
    render(<AnalysisView analysis={analysisRecord('professional', { content: 42 })} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Professional analysis' })).toBeInTheDocument();
    expect(screen.getByText(/in a shape the page can’t show/)).toBeInTheDocument();
  });
});
