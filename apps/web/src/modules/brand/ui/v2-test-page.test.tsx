// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BASIC_ANSWERS, V2_KEY, V2_TAKE_ID, v2Take } from '@test/fakes/brand-v2';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import { continueTestV2Advanced, finishTestV2, startTestV2 } from '../server/actions';
import { V2_WORDS } from './v2-content';
import { TestV2Page, takeKey } from './v2-test-page';

vi.mock('../server/actions', () => ({
  startTestV2: vi.fn(),
  finishTestV2: vi.fn(),
  continueTestV2Advanced: vi.fn(),
  openSectionV2: vi.fn(),
}));

describe('takeKey (#617)', () => {
  it('changes when the take’s answers, level or state change, so the runner opens afresh', () => {
    const base = takeKey(v2Take({ answers: { v01: 4 } }));
    expect(takeKey(v2Take({ answers: { v01: 4 } }))).toBe(base);
    expect(takeKey(v2Take({ answers: { v01: 5 } }))).not.toBe(base);
    expect(takeKey(v2Take({ answers: { v01: 4 }, level: 'advanced' }))).not.toBe(base);
    expect(takeKey(v2Take({ answers: { v01: 4 }, status: 'completed' }))).not.toBe(base);
  });
});

describe('TestV2Page (#617)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('before a take: what the test is, basic free, Start, what advanced adds after it, and its sources', async () => {
    vi.mocked(startTestV2).mockResolvedValue({ error: 'This test isn’t available right now.' });
    render(<TestV2Page test={SAMPLE_PUBLIC_TEST} take={null} access="active" />);
    expect(screen.getByRole('heading', { level: 2, name: 'Basic level, free' })).toBeInTheDocument();
    expect(screen.getByText(/14 questions, about 6 minutes/)).toBeInTheDocument();
    expect(screen.getByText(/the advanced level: 10 more questions/)).toBeInTheDocument();
    expect(screen.queryByText(/Available with|locked/i)).toBeNull();
    expect(screen.getByRole('region', { name: V2_WORDS.sourcesTitle })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: V2_WORDS.backToTests })).toHaveAttribute('href', '/brand/tests/v2');
    await userEvent.click(screen.getByRole('button', { name: 'Start the basic level' }));
    expect(startTestV2).toHaveBeenCalledWith(V2_KEY);
    expect(await screen.findByRole('alert')).toHaveTextContent('This test isn’t available right now.');
  });

  it('says calmly when the request didn’t get through', async () => {
    vi.mocked(startTestV2).mockRejectedValue(new TypeError('offline'));
    render(<TestV2Page test={SAMPLE_PUBLIC_TEST} take={null} access="active" />);
    await userEvent.click(screen.getByRole('button', { name: 'Start the basic level' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn’t save that|Check your connection/);
  });

  it('with a take: the runner, wired to finish and continue with the take’s id', async () => {
    vi.mocked(finishTestV2).mockResolvedValue({});
    vi.mocked(continueTestV2Advanced).mockResolvedValue({});
    const { unmount } = render(
      <TestV2Page test={SAMPLE_PUBLIC_TEST} take={v2Take({ answers: BASIC_ANSWERS })} access="active" />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Finish the basic level' }));
    await waitFor(() => expect(finishTestV2).toHaveBeenCalledWith(V2_KEY, V2_TAKE_ID));
    unmount();
    render(
      <TestV2Page
        test={SAMPLE_PUBLIC_TEST}
        take={v2Take({ status: 'completed', answers: BASIC_ANSWERS })}
        access="active"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: V2_WORDS.continueAdvanced }));
    await waitFor(() => expect(continueTestV2Advanced).toHaveBeenCalledWith(V2_KEY, V2_TAKE_ID));
  });

  it('once done, offers the next test by its address', () => {
    render(
      <TestV2Page
        test={SAMPLE_PUBLIC_TEST}
        take={v2Take({ status: 'completed', answers: BASIC_ANSWERS })}
        access="active"
        next={{ key: 'archetype-shadow', title: 'Archetype and shadow' }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Archetype and shadow' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/archetype-shadow',
    );
  });
});
