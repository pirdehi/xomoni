// @vitest-environment happy-dom
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthDialogClose } from './auth-dialog-close';
import type * as Navigation from './navigation';
import { loadPage } from './navigation';

vi.mock('./navigation', async (actual) => ({
  ...(await actual<typeof Navigation>()),
  loadPage: vi.fn(),
}));

describe('AuthDialogClose, the close of the dialog over the painting (#608)', () => {
  beforeEach(() => vi.mocked(loadPage).mockReset());

  it('is a link to the page it closes to, named Close, so it works before any script has run', () => {
    render(<AuthDialogClose href="/" />);

    const close = screen.getByRole('link', { name: 'Close' });
    expect(close).toHaveAttribute('href', '/');
    expect(close).toHaveAttribute('data-nav', 'reload');
  });

  it('follows the link on Escape, from anywhere on the page', () => {
    render(
      <>
        <input aria-label="6-digit code" />
        <AuthDialogClose href="/" />
      </>,
    );

    fireEvent.keyDown(screen.getByLabelText('6-digit code'), { key: 'Escape' });

    expect(loadPage).toHaveBeenCalledExactlyOnceWith('/');
  });

  it('leaves other keys alone, an Escape something else has handled, and one that ends a composition', () => {
    render(<AuthDialogClose href="/" />);

    fireEvent.keyDown(document, { key: 'Enter' });
    const handled = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true, bubbles: true });
    handled.preventDefault();
    document.dispatchEvent(handled);
    fireEvent.keyDown(document, { key: 'Escape', isComposing: true });

    expect(loadPage).not.toHaveBeenCalled();
  });

  it('stops listening once it is gone', () => {
    const { unmount } = render(<AuthDialogClose href="/" />);
    unmount();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(loadPage).not.toHaveBeenCalled();
  });
});
