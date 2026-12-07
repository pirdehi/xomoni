// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { V2_WORDS } from './v2-content';
import { TestsV2Sample, sampleCards } from './v2-sample';

describe('TestsV2Sample (#617)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the overview with a test in each state, its links to the sample’s test', () => {
    render(<TestsV2Sample view="overview" />);
    expect(screen.getByText(V2_WORDS.sampleNote)).toBeInTheDocument();
    expect(screen.getAllByRole('region')).toHaveLength(3);
    for (const link of screen.getAllByRole('link', { name: /Start|Continue|Open/ }))
      expect(link).toHaveAttribute('href', '/brand/tests/v2/sample?view=test');
    expect(sampleCards()).toHaveLength(3);
  });

  it('plays the test without sending anything, finishing and continuing here', async () => {
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    render(<TestsV2Sample view="test" />);
    await userEvent.click(screen.getAllByRole('radio', { name: 'Like me' })[0]!);
    await waitFor(() => expect(screen.getByText('All answers saved.')).toBeInTheDocument());
    expect(fetcher).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('radio', { name: 'With Advanced' }));
    expect(screen.getByRole('radio', { name: 'With Advanced' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Start the sample again' }));
    expect(screen.getAllByRole('radio', { name: 'Like me' })[0]).not.toBeChecked();
  });
});
