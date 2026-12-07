// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SkyAuth } from './sky-auth';
import css from './sky-auth.module.css';

const page = () => screen.getByRole('main');

describe('SkyAuth, a sign-in page on the home page’s painting (ADR-0058)', () => {
  it('shows the logo, the eyebrow, the title as the one h1, the description, the form and the footer', () => {
    render(
      <SkyAuth
        eyebrow="For Xomoni’s team"
        title="Xomoni console"
        description="Sign in with your Xomoni account."
        footer={<a href="/login">Sign in to your account</a>}
      >
        <button type="submit">Open the console</button>
      </SkyAuth>,
    );

    expect(within(page()).getByRole('link', { name: 'Xomoni' })).toHaveAttribute('href', '/');
    expect(within(page()).getByText('For Xomoni’s team')).toBeInTheDocument();
    expect(within(page()).getAllByRole('heading')).toHaveLength(1);
    expect(within(page()).getByRole('heading', { level: 1, name: 'Xomoni console' })).toBeInTheDocument();
    expect(within(page()).getByText('Sign in with your Xomoni account.')).toBeInTheDocument();
    expect(within(page()).getByRole('button', { name: 'Open the console' })).toBeInTheDocument();
    expect(within(page()).getByRole('link', { name: 'Sign in to your account' })).toHaveAttribute('href', '/login');
  });

  it('sets the title’s last word in the hero’s italic over a squiggle, without changing the heading’s text', () => {
    render(
      <SkyAuth eyebrow="Team" title="Xomoni console">
        <span>Form</span>
      </SkyAuth>,
    );

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading.textContent).toBe('Xomoni console');
    expect(heading.querySelector('em')?.textContent).toBe('console');
    // The name before it is the logotype (#613).
    expect(heading.querySelector('[data-logotype]')?.textContent).toBe('Xomoni');
    const squiggle = heading.querySelector('svg');
    expect(squiggle).toHaveAttribute('aria-hidden', 'true');
    expect(squiggle).toHaveAttribute('focusable', 'false');
  });

  it('leaves a one-word title plain', () => {
    render(
      <SkyAuth eyebrow="Team" title="Console">
        <span>Form</span>
      </SkyAuth>,
    );

    const heading = screen.getByRole('heading', { level: 1, name: 'Console' });
    expect(heading.querySelector('em')).toBeNull();
    expect(heading.querySelector('svg')).toBeNull();
  });

  it('paints the hero’s scene behind the page, hidden from assistive technology', () => {
    render(
      <SkyAuth eyebrow="Team" title="Xomoni console">
        <span>Form</span>
      </SkyAuth>,
    );

    const scene = page().querySelector(`.${css.sceneBox}`);
    expect(scene).toHaveAttribute('aria-hidden', 'true');
    for (const part of ['door', 'door-light', 'stairs', 'traveller']) {
      expect(scene?.querySelector(`[data-part="${part}"]`), part).not.toBeNull();
    }
    // Its own ids (#608): none of the home page's hero, which Next.js may keep in the same document.
    const ids = [...(scene?.querySelectorAll('[id]') ?? [])].map((element) => element.id);
    expect(ids.length).toBeGreaterThan(20);
    for (const id of ids) expect(id.startsWith('sky-auth-'), id).toBe(true);
    // The words and the form are outside it, so they stay readable.
    expect(scene?.contains(screen.getByRole('heading', { level: 1 }))).toBe(false);
    expect(scene?.contains(screen.getByText('Form'))).toBe(false);
  });

  it('never starts the hero’s motion: nothing on the page asks for it, so no pause control is owed', () => {
    render(
      <SkyAuth eyebrow="Team" title="Xomoni console">
        <span>Form</span>
      </SkyAuth>,
    );

    expect(document.querySelector('[data-motion]')).toBeNull();
    expect(within(page()).queryByRole('button', { name: /motion/i })).toBeNull();
  });

  it('puts the description, the form and the footer on the painted theme, inside the glass card', () => {
    render(
      <SkyAuth eyebrow="Team" title="Xomoni console" description="Lead" footer="Foot">
        <span>Form</span>
      </SkyAuth>,
    );

    const card = page().querySelector(`.${css.card}`);
    const painted = card?.querySelector('[data-painted]');
    expect(painted).not.toBeNull();
    for (const text of ['Lead', 'Form', 'Foot']) expect(painted).toHaveTextContent(text);
    // The title and the logo are on the sky itself, in the painting's ink.
    expect(painted?.contains(screen.getByRole('heading', { level: 1 }))).toBe(false);
  });

  it('leaves out the description and the footer when there are none', () => {
    render(
      <SkyAuth eyebrow="Team" title="Xomoni console">
        <span>Form</span>
      </SkyAuth>,
    );

    const card = page().querySelector(`.${css.card}`);
    expect(card?.querySelectorAll('p')).toHaveLength(0);
  });
});
