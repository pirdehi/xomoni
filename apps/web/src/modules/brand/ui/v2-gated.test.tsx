// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { renderPart } from '@test/v2-parts';
import type { GatedPart } from '../domain/answers-v2';
import { CONSENT_V2_WORDS } from '../domain/consent-v2';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import { SUPPORT_WORDS } from '../domain/support';
import { type GateConsent, GatedSection, SupportCard, keysInside } from './v2-gated';

const GATED = SAMPLE_PUBLIC_TEST.parts.find((p): p is GatedPart => p.kind === 'gated')!;
const OPEN = { optIn: true, adult: true, confirmed: ['ok-optional', 'ok-not-therapy'] };

describe('GatedSection (#617)', () => {
  it('opens only once every box and 18 or over are ticked', async () => {
    const { changes } = renderPart(GatedSection, GATED, { level: 'advanced' });
    const open = screen.getByRole('button', { name: 'Open this section' });
    expect(open).toHaveAttribute('aria-disabled', 'true');
    for (const box of screen.getAllByRole('checkbox')) await userEvent.click(box);
    expect(screen.getByRole('checkbox', { name: 'I am 18 or over.' })).toBeChecked();
    await userEvent.click(open);
    expect(changes).toHaveBeenLastCalledWith('unlived', OPEN, undefined);
  });

  it('can be skipped, and opened after all', async () => {
    const { changes } = renderPart(GatedSection, GATED, { level: 'advanced' });
    await userEvent.click(screen.getByRole('button', { name: 'Skip this section' }));
    expect(changes).toHaveBeenLastCalledWith('unlived', { optIn: false }, undefined);
    expect(screen.getByText('You skipped this section.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Open it after all' }));
    expect(changes).toHaveBeenLastCalledWith('unlived', null, undefined);
  });

  it('asks the mood before, then the questions and the mood after', async () => {
    const { changes } = renderPart(GatedSection, GATED, { level: 'advanced', start: { unlived: OPEN } });
    expect(screen.queryByRole('textbox')).toBeNull();
    await userEvent.click(screen.getAllByRole('radio', { name: 'Good' })[0]!);
    expect(changes).toHaveBeenLastCalledWith('mood-before', 4, undefined);
    expect(screen.getByRole('textbox', { name: /road you didn’t take/ })).toBeInTheDocument();
    expect(screen.getByRole('radiogroup', { name: 'And how are you feeling now?' })).toBeInTheDocument();
  });

  it('offers the support card when the mood after is low or fell by two, with the helpline in a new tab', () => {
    renderPart(GatedSection, GATED, {
      level: 'advanced',
      start: { unlived: OPEN, 'mood-before': 5, 'mood-after': 3 },
    });
    const card = screen.getByRole('status', { name: SUPPORT_WORDS.title });
    expect(within(card).getByText(SUPPORT_WORDS.lead.dropped)).toBeInTheDocument();
    expect(within(card).getByText(SUPPORT_WORDS.crisis)).toBeInTheDocument();
    const link = within(card).getByRole('link', { name: SUPPORT_WORDS.link });
    expect(link).toHaveAttribute('href', 'https://findahelpline.com');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('gives no support card for a steady mood', () => {
    renderPart(GatedSection, GATED, { level: 'advanced', start: { unlived: OPEN, 'mood-before': 4, 'mood-after': 4 } });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('asks before leaving: Stay changes nothing, Leave clears the section and records the leaving', async () => {
    const start = { unlived: OPEN, 'mood-before': 4, 'road-1': { text: 'Mine.' } };
    const { changes } = renderPart(GatedSection, GATED, { level: 'advanced', start });
    await userEvent.click(screen.getByRole('button', { name: 'Leave this section' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stay' }));
    expect(changes).not.toHaveBeenCalled();
    // Assistive technology reaches the page again just after the dialog closes, as in a browser.
    await userEvent.click(await screen.findByRole('button', { name: 'Leave this section' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Leave and clear it' }));
    expect(changes.mock.calls.map(([key, value]) => [key, value])).toEqual([
      ['mood-before', null],
      ['road-1', null],
      ['unlived', { optIn: false }],
    ]);
  });

  it('knows every key inside the section, and the card stands alone', () => {
    expect(keysInside(GATED)).toEqual(['mood-before', 'road-1', 'mood-after']);
    renderPart(() => <SupportCard reason="low-after" />, null);
    expect(screen.getByText(SUPPORT_WORDS.lead['low-after'])).toBeInTheDocument();
    expect(screen.getByText(SUPPORT_WORDS.nonClinical)).toBeInTheDocument();
  });
});

describe('GatedSection’s consents and support (#622)', () => {
  const gateWith = (moodGiven: boolean, answer: { error?: string } = {}) => ({
    moodGiven,
    open: vi.fn<GateConsent['open']>(() => Promise.resolve(answer)),
  });

  it('asks for the mood checks in a box of their own, and gives both consents before the opt-in is saved', async () => {
    const gate = gateWith(false);
    const { changes } = renderPart((props) => <GatedSection {...props} gate={gate} />, GATED, { level: 'advanced' });
    const open = screen.getByRole('button', { name: 'Open this section' });
    expect(screen.getByRole('group', { name: CONSENT_V2_WORDS.mood.legend })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('checkbox', { name: 'I am 18 or over.' }));
    for (const c of GATED.gate.confirm) await userEvent.click(screen.getByRole('checkbox', { name: c.text }));
    expect(open).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(screen.getByRole('checkbox', { name: CONSENT_V2_WORDS.mood.agree }));
    await userEvent.click(open);
    expect(gate.open).toHaveBeenCalledWith('unlived', true);
    expect(changes).toHaveBeenLastCalledWith('unlived', OPEN, undefined);
  });

  it('doesn’t ask for the mood checks again once given', async () => {
    const gate = gateWith(true);
    renderPart((props) => <GatedSection {...props} gate={gate} />, GATED, { level: 'advanced' });
    expect(screen.queryByRole('checkbox', { name: CONSENT_V2_WORDS.mood.agree })).toBeNull();
    expect(screen.getByText(CONSENT_V2_WORDS.mood.given)).toBeInTheDocument();
    for (const box of screen.getAllByRole('checkbox')) await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'Open this section' }));
    expect(gate.open).toHaveBeenCalledWith('unlived', false);
  });

  it('keeps the section shut and says why when the consent can’t be given', async () => {
    const gate = gateWith(true, { error: 'We couldn’t save that.' });
    const { changes } = renderPart((props) => <GatedSection {...props} gate={gate} />, GATED, { level: 'advanced' });
    for (const box of screen.getAllByRole('checkbox')) await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'Open this section' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t save that.');
    expect(changes).not.toHaveBeenCalled();
  });

  it('shows the card above the section when the mood before is low, and none for a steady one', () => {
    renderPart(GatedSection, GATED, { level: 'advanced', start: { unlived: OPEN, 'mood-before': 2 } });
    const card = screen.getByRole('status', { name: SUPPORT_WORDS.title });
    expect(card).toHaveAttribute('data-support', 'low-before');
    expect(within(card).getByText(SUPPORT_WORDS.lead['low-before'])).toBeInTheDocument();
  });

  it('shows the card after a low mood after', () => {
    renderPart(GatedSection, GATED, { level: 'advanced', start: { unlived: OPEN, 'mood-before': 3, 'mood-after': 1 } });
    expect(screen.getByRole('status', { name: SUPPORT_WORDS.title })).toHaveAttribute('data-support', 'low-after');
  });
});
