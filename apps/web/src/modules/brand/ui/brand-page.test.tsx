// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { LOAD_FAILED_MESSAGE } from '../domain/problems';
import { BrandLoadError, BrandMain, BrandSkeleton, NonClinicalNote } from './brand-page';
import { NON_CLINICAL_NOTE } from './content';

describe('the brand pages’ frame (#541)', () => {
  it('puts a page in the main column', () => {
    render(
      <BrandMain>
        <h1>Your brand tests</h1>
      </BrandMain>,
    );
    expect(screen.getByRole('main')).toContainElement(screen.getByRole('heading', { name: 'Your brand tests' }));
  });

  it('stands in while the server reads, busy for screen readers', () => {
    render(<BrandSkeleton label="Loading your tests" />);
    expect(screen.getByLabelText('Loading your tests')).toHaveAttribute('aria-busy', 'true');
  });

  it('says when the page couldn’t be read, and loads it again', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
    try {
      render(<BrandLoadError title="Your brand tests" message={LOAD_FAILED_MESSAGE} />);
      expect(screen.getByRole('heading', { level: 1, name: 'Your brand tests' })).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent(LOAD_FAILED_MESSAGE);
      await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
      expect(reload).toHaveBeenCalled();
    } finally {
      reload.mockRestore();
    }
  });

  it('notes that the tests are insight, not an assessment', () => {
    render(<NonClinicalNote />);
    expect(screen.getByText(NON_CLINICAL_NOTE)).toBeInTheDocument();
    expect(NON_CLINICAL_NOTE).toBe('Brand insight, not a psychological assessment.');
  });
});
