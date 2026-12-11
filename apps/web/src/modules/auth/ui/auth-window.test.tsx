// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  AuthDialogPage,
  AuthWindow,
  AuthWindowNote,
  AuthWindowPage,
  type AuthWindowPlace,
  authWindowTitleId,
} from './auth-window';
import css from './auth-window.module.css';

const win = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-auth-window]')!;

describe('AuthWindow, the sign-in window (#605, ADR-0059)', () => {
  it('shows the eyebrow, the title as an h1 with the id a dialog names itself by, the description and the form', () => {
    const { container } = render(
      <AuthWindow eyebrow="Welcome back" title="Sign in to Xomoni" description="Follow your cleanups.">
        <button type="submit">Sign in</button>
      </AuthWindow>,
    );

    const w = within(win(container));
    expect(w.getByText('Welcome back')).toBeInTheDocument();
    expect(w.getAllByRole('heading')).toHaveLength(1);
    const title = w.getByRole('heading', { level: 1, name: 'Sign in to Xomoni' });
    expect(title).toHaveAttribute('id', authWindowTitleId('page'));
    // The name is the logotype, never the italic word (#613).
    expect(title.querySelector('[data-logotype]')).not.toBeNull();
    expect(title.querySelector('em')).toBeNull();
    expect(w.getByText('Follow your cleanups.')).toBeInTheDocument();
    expect(w.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('in the dialog over a page, which has its own h1, titles itself with an h2 and fits the screen', () => {
    const { container } = render(
      <AuthWindow eyebrow="Start here" title="Create your Xomoni account" place="dialog">
        <span>Form</span>
      </AuthWindow>,
    );

    expect(
      within(win(container)).getByRole('heading', { level: 2, name: 'Create your Xomoni account' }),
    ).toHaveAttribute('id', authWindowTitleId('dialog'));
    expect(container.querySelector('h1')).toBeNull();
    expect(win(container)).toHaveClass(css.fit!);
    expect(win(container)).toHaveAttribute('data-auth-window', 'dialog');
  });

  it('over the painting, where it is the page’s whole content, titles itself with the h1 again and fits the screen', () => {
    const { container } = render(
      <AuthWindow eyebrow="One more step" title="Two-step verification" place="painting">
        <span>Form</span>
      </AuthWindow>,
    );

    expect(within(win(container)).getByRole('heading', { level: 1, name: 'Two-step verification' })).toHaveAttribute(
      'id',
      authWindowTitleId('painting'),
    );
    expect(win(container)).toHaveClass(css.fit!);
    expect(win(container)).toHaveAttribute('data-auth-window', 'painting');
  });

  it('on a page of its own, is as tall as its form: the page scrolls', () => {
    const { container } = render(
      <AuthWindow eyebrow="E" title="T">
        <span>Form</span>
      </AuthWindow>,
    );

    expect(win(container)).not.toHaveClass(css.fit!);
    expect(win(container)).toHaveAttribute('data-auth-window', 'page');
  });

  it('shares no id between the windows of its three places, which can be in one document at once', () => {
    const ids = (place: AuthWindowPlace) => {
      const { container, unmount } = render(
        <AuthWindow eyebrow="E" title="Sign in to Xomoni" place={place}>
          <span>Form</span>
        </AuthWindow>,
      );
      const found = [...win(container).querySelectorAll('[data-door-vignette] [id], h1[id], h2[id]')].map((e) => e.id);
      unmount();
      return found;
    };
    const page = ids('page');
    const dialog = ids('dialog');
    const painting = ids('painting');

    expect(page.length).toBeGreaterThan(10);
    expect(new Set([...page, ...dialog, ...painting]).size).toBe(page.length + dialog.length + painting.length);
    expect(new Set((['page', 'dialog', 'painting'] as const).map(authWindowTitleId)).size).toBe(3);
  });

  it('paints the hero’s door beside the title, as decoration', () => {
    const { container } = render(
      <AuthWindow eyebrow="E" title="T">
        <span>Form</span>
      </AuthWindow>,
    );

    const door = container.querySelector('[data-door-vignette]');
    expect(door).toHaveAttribute('aria-hidden', 'true');
    expect(door?.querySelector('[data-part="door-light"]')).not.toBeNull();
    expect(door?.closest(`.${css.card!}`)).toBeNull();
  });

  it('puts the description and the form on the glass card, on the painted theme', () => {
    const { container } = render(
      <AuthWindow eyebrow="E" title="T" description="Lead">
        <button type="submit">Go</button>
      </AuthWindow>,
    );

    const painted = container.querySelector<HTMLElement>(`.${css.card!} [data-painted]`)!;
    expect(within(painted).getByText('Lead')).toBeInTheDocument();
    expect(within(painted).getByRole('button', { name: 'Go' })).toBeInTheDocument();
  });

  it('leaves out the description when there is none', () => {
    const { container } = render(
      <AuthWindow eyebrow="E" title="T">
        <span>Form</span>
      </AuthWindow>,
    );

    expect(container.querySelectorAll(`.${css.card!} p`)).toHaveLength(0);
  });
});

describe('AuthWindowNote', () => {
  it('is a line of its own under the form', () => {
    render(
      <AuthWindowNote>
        New to Xomoni? <a href="/signup">Create an account</a>
      </AuthWindowNote>,
    );

    const link = screen.getByRole('link', { name: 'Create an account' });
    expect(link.closest('p')).toHaveTextContent('New to Xomoni? Create an account');
  });
});

describe('AuthWindowPage, the page a window stands on when its address is opened directly', () => {
  it('is the page’s main, with the logo linking home and the window in it', () => {
    render(
      <AuthWindowPage>
        <AuthWindow eyebrow="Welcome back" title="Sign in to Xomoni">
          <span>Form</span>
        </AuthWindow>
      </AuthWindowPage>,
    );

    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('data-auth-page');
    expect(within(main).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(within(main).getByRole('heading', { level: 1, name: 'Sign in to Xomoni' })).toBeInTheDocument();
    expect(main.querySelector('[data-auth-window]')).not.toBeNull();
  });
});

describe('AuthDialogPage, a window opened directly over the hero’s painting (#608)', () => {
  function renderOverPainting() {
    return render(
      <AuthDialogPage>
        <AuthWindow eyebrow="One more step" title="Two-step verification" place="painting">
          <button type="submit">Verify</button>
        </AuthWindow>
      </AuthDialogPage>,
    );
  }

  it('is the page’s main: a modal dialog named by the window’s title, with the window and its close button', () => {
    renderOverPainting();

    const main = screen.getByRole('main');
    expect(main).toHaveAttribute('data-auth-dialog-page');
    const dialog = within(main).getByRole('dialog', { name: 'Two-step verification' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(within(dialog).getByRole('heading', { level: 1, name: 'Two-step verification' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Verify' })).toBeInTheDocument();
    // The close button comes after the window, so the first thing in the dialog is the window's own.
    const close = within(dialog).getByRole('link', { name: 'Close' });
    expect(close).toHaveAttribute('href', '/');
    const verify = within(dialog).getByRole('button', { name: 'Verify' });
    expect(verify.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('paints the hero’s scene behind the dialog, as decoration, under ids of its own', () => {
    const { container } = renderOverPainting();

    const painting = container.querySelector(`.${css.painting!}`)!;
    expect(painting).toHaveAttribute('aria-hidden', 'true');
    for (const part of ['door', 'door-light', 'stairs', 'traveller']) {
      expect(painting.querySelector(`[data-part="${part}"]`), part).not.toBeNull();
    }
    expect(painting.contains(screen.getByRole('dialog'))).toBe(false);
    const ids = [...painting.querySelectorAll('[id]')].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(20);
    for (const id of ids) expect(id.startsWith('painting-'), id).toBe(true);
  });
});
