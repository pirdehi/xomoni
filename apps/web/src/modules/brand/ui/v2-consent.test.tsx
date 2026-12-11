// @vitest-environment happy-dom
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CONSENT_V2_WORDS, type TestsConsentState } from '../domain/consent-v2';
import { v2Consent } from '@test/fakes/brand-v2';
import { TestsConsentForm, TestsV2Home } from './v2-consent';

vi.mock('../server/actions', () => ({ agreeToTestsV2: vi.fn() }));

const words = CONSENT_V2_WORDS.tests;

function renderForm(answer: TestsConsentState = {}, renewal = false) {
  const agree = vi.fn<(state: TestsConsentState, form: FormData) => Promise<TestsConsentState>>(() =>
    Promise.resolve(answer),
  );
  render(<TestsConsentForm renewal={renewal} agree={agree} />);
  return agree;
}

describe('TestsConsentForm (#622)', () => {
  it('says what the tests are and are not, and asks for the age and the consent in two boxes', () => {
    renderForm();
    expect(screen.getByRole('heading', { level: 1, name: words.title })).toBeInTheDocument();
    for (const point of words.points) expect(screen.getByText(point)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: words.adult })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: words.agree })).not.toBeChecked();
    expect(screen.getByRole('link', { name: /privacy policy/ })).toHaveAttribute('href', '/privacy#brand-book');
  });

  it('sends the form once both boxes are ticked', async () => {
    const agree = renderForm();
    await userEvent.click(screen.getByRole('checkbox', { name: words.adult }));
    await userEvent.click(screen.getByRole('checkbox', { name: words.agree }));
    await userEvent.click(screen.getByRole('button', { name: words.submit }));
    await waitFor(() => expect(agree).toHaveBeenCalledTimes(1));
    const form = agree.mock.calls[0]![1];
    expect(form.get('adult')).toBe('on');
    expect(form.get('agree')).toBe('on');
  });

  it('says which box is empty and sends nothing', async () => {
    const agree = renderForm();
    await userEvent.click(screen.getByRole('checkbox', { name: words.agree }));
    await userEvent.click(screen.getByRole('button', { name: words.submit }));
    expect(screen.getByText(CONSENT_V2_WORDS.problems.adult)).toBeInTheDocument();
    expect(screen.queryByText(CONSENT_V2_WORDS.problems.agree)).toBeNull();
    expect(agree).not.toHaveBeenCalled();
  });

  it('shows the server’s refusal', async () => {
    renderForm({ error: 'We couldn’t save that.' });
    for (const box of screen.getAllByRole('checkbox')) await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: words.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent('We couldn’t save that.');
  });

  it('says the words changed when asking again', () => {
    renderForm({}, true);
    expect(screen.getByText(words.renewed)).toBeInTheDocument();
  });
});

describe('TestsV2Home (#622)', () => {
  it('asks for the consent first, again when the words changed, then shows the tests', () => {
    const first = render(<TestsV2Home consents={[]} cards={[]} />);
    expect(screen.getByRole('heading', { level: 1, name: words.title })).toBeInTheDocument();
    expect(screen.queryByText(words.renewed)).toBeNull();
    first.unmount();
    const again = render(<TestsV2Home consents={[v2Consent('tests', { version: 'old' })]} cards={[]} />);
    expect(screen.getByText(words.renewed)).toBeInTheDocument();
    again.unmount();
    render(<TestsV2Home consents={[v2Consent('tests')]} cards={[]} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your five brand tests' })).toBeInTheDocument();
  });
});
