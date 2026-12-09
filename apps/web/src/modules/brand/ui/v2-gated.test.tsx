// @vitest-environment happy-dom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { renderPart } from '@test/v2-parts';
import type { GatedPart } from '../domain/answers-v2';
import { SAMPLE_PUBLIC_TEST } from '../domain/sample-test-v2';
import { V2_WORDS } from './v2-content';
import { GatedSection, SupportCard, keysInside } from './v2-gated';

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
    const card = screen.getByRole('status', { name: V2_WORDS.supportTitle });
    const link = within(card).getByRole('link', { name: V2_WORDS.supportLink });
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
    await userEvent.click(screen.getByRole('button', { name: 'Leave this section' }));
    await userEvent.click(screen.getByRole('button', { name: 'Leave and clear it' }));
    expect(changes.mock.calls.map(([key, value]) => [key, value])).toEqual([
      ['mood-before', null],
      ['road-1', null],
      ['unlived', { optIn: false }],
    ]);
  });

  it('knows every key inside the section, and the card stands alone', () => {
    expect(keysInside(GATED)).toEqual(['mood-before', 'road-1', 'mood-after']);
    renderPart(() => <SupportCard />, null);
    expect(screen.getByText(V2_WORDS.supportText)).toBeInTheDocument();
  });
});
