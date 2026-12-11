// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { v2Consent } from '@test/fakes/brand-v2';
import { CONSENT_V2_WORDS, type WithdrawState, sectionScope } from '../domain/consent-v2';
import { ConsentsCard } from './consents-card';

vi.mock('../server/actions', () => ({ withdrawConsent: vi.fn() }));

const SECTION = sectionScope('values-why', 'unlived');
const CONSENTS = [
  v2Consent(SECTION, { testTitle: 'Values and why', sectionTitle: 'The unlived life' }),
  v2Consent('mood'),
  v2Consent('tests'),
  v2Consent('tests', { id: 'old', version: 'old', endedAt: '2026-12-08T10:00:00Z', endReason: 'renewed' }),
];

function renderCard(answer: WithdrawState = { withdrawn: true }, consents = CONSENTS) {
  const withdraw = vi.fn(() => Promise.resolve(answer));
  render(<ConsentsCard consents={consents} withdraw={withdraw} />);
  return withdraw;
}

const names = () =>
  within(screen.getByRole('list', { name: 'Active consents' }))
    .getAllByRole('listitem')
    .map((item) => item.querySelector('p')?.textContent);

describe('ConsentsCard (#622)', () => {
  it('lists each active consent, the five tests first, with its day and version, and counts the ended ones', () => {
    renderCard();
    expect(screen.getByRole('region', { name: 'Your consents to the five tests' })).toBeInTheDocument();
    expect(names()).toEqual(['The five tests', 'The mood checks', 'Values and why: The unlived life']);
    expect(screen.getAllByText(/Agreed on 8 December 2026, 18 or over confirmed/)).toHaveLength(3);
    expect(screen.getByText('One earlier consent is in your brand data download.')).toBeInTheDocument();
  });

  it('draws nothing without a consent, or when they couldn’t be read', () => {
    const { container } = render(<ConsentsCard consents={[]} />);
    expect(container).toBeEmptyDOMElement();
    const unread = render(<ConsentsCard consents={null} />);
    expect(unread.container).toBeEmptyDOMElement();
  });

  it('says what withdrawing deletes, and Keep it changes nothing', async () => {
    const withdraw = renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw: The mood checks' }));
    const dialog = await screen.findByRole('dialog', { name: 'Withdraw your consent?' });
    expect(dialog).toHaveTextContent(CONSENT_V2_WORDS.withdraw.mood);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep it' }));
    expect(withdraw).not.toHaveBeenCalled();
    await waitFor(() => expect(names()).toHaveLength(3));
  });

  it('withdraws the mood checks, and the sections go with them', async () => {
    const withdraw = renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw: The mood checks' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw and delete' }));
    expect(withdraw).toHaveBeenCalledWith('mood');
    expect(await screen.findByRole('status')).toHaveTextContent('Withdrawn.');
    await waitFor(() => expect(names()).toEqual(['The five tests']));
    expect(screen.getByText('3 earlier consents are in your brand data download.')).toBeInTheDocument();
  });

  it('withdraws the five tests, and nothing is left active', async () => {
    renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw: The five tests' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(CONSENT_V2_WORDS.withdraw.tests);
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw and delete' }));
    expect(await screen.findByText('You have no active consent to the five tests.')).toBeInTheDocument();
  });

  it('keeps the consent and says why when the withdrawal fails', async () => {
    renderCard({ error: 'We couldn’t save that.' });
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw: The five tests' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Withdraw and delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t save that.');
    await waitFor(() => expect(names()).toHaveLength(3));
  });
});
