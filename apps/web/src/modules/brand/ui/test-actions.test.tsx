// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { startTest } from '../server/actions';
import { RetakeTestButton, StartTestButton } from './test-actions';

vi.mock('../server/actions', () => ({ startTest: vi.fn() }));
const start = vi.mocked(startTest);

// Found, not got: a dialog takes a moment to open, and Fluent keeps the page aria-hidden for a moment after it closes.
const dialog = () => screen.findByRole('dialog', { name: 'Retake Values?' });

describe('the test buttons (#541)', () => {
  beforeEach(() => {
    start.mockReset();
    start.mockResolvedValue({});
  });

  it('Start opens the test, named for screen readers', async () => {
    render(<StartTestButton testKey="values" title="Values" />);
    await userEvent.click(screen.getByRole('button', { name: 'Start Values' }));
    expect(start).toHaveBeenCalledWith('values');
  });

  it('Start is primary unless the page makes another action primary (#690)', () => {
    const { unmount } = render(<StartTestButton testKey="values" title="Values" />);
    expect(screen.getByRole('button', { name: 'Start Values' })).toHaveAttribute('data-appearance', 'primary');
    unmount();
    render(<StartTestButton testKey="values" title="Values" appearance="secondary" />);
    expect(screen.getByRole('button', { name: 'Start Values' })).toHaveAttribute('data-appearance', 'secondary');
  });

  it('Start says why the test didn’t open', async () => {
    start.mockResolvedValue({ error: BRAND_PROBLEM_MESSAGES.no_such_test });
    render(<StartTestButton testKey="values" title="Values" />);
    await userEvent.click(screen.getByRole('button', { name: 'Start Values' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.no_such_test);
  });

  it('Retake asks first, saying the earlier result is kept, then opens a new take', async () => {
    render(<RetakeTestButton testKey="values" title="Values" />);
    await userEvent.click(screen.getByRole('button', { name: 'Retake Values' }));
    expect(await dialog()).toHaveTextContent('Your earlier result is kept');
    expect(start).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Retake the test' }));
    expect(start).toHaveBeenCalledWith('values');
  });

  it('Cancel closes the dialog and retakes nothing', async () => {
    render(<RetakeTestButton testKey="values" title="Values" />);
    await userEvent.click(screen.getByRole('button', { name: 'Retake Values' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it('Retake says when the session ended', async () => {
    start.mockResolvedValue({ error: BRAND_PROBLEM_MESSAGES.signed_out });
    render(<RetakeTestButton testKey="values" title="Values" />);
    await userEvent.click(screen.getByRole('button', { name: 'Retake Values' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Retake the test' }, { timeout: 5_000 }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again');
  });
});
