// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import fixture from '@test/fixtures/brand-rater-form.json';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendRaterAnswers, withdrawRaterAnswers } from '../client/rater-client';
import { RATER_ANSWER_MESSAGES, checkRaterForm } from '../domain/rater-form';
import { RATER_PROBLEM_MESSAGES, type RaterLinkView } from '../domain/raters';
import { RaterLinkPage } from './rater-form';
import { ANSWERED_BEFORE, CLOSED_LINK, RATER_FOOTNOTE, SENT_WITHDRAW, WITHDRAWN } from './raters-content';

vi.mock('../client/rater-client', () => ({ sendRaterAnswers: vi.fn(), withdrawRaterAnswers: vi.fn() }));
const send = vi.mocked(sendRaterAnswers);
const withdraw = vi.mocked(withdrawRaterAnswers);

const TOKEN = 'T'.repeat(43);
const checked = checkRaterForm(fixture);
if (!checked.ok) throw new Error('fixture');
const OPEN: RaterLinkView = { state: 'open', name: 'Ada', expiresAt: '2026-12-15T09:00:00Z', form: checked.form };

window.scrollTo = vi.fn();
Element.prototype.scrollIntoView = vi.fn();

/** Answers every required question of the synthetic form. */
async function answerAll(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('radio', { name: 'Fixture desk: Fixture helper for desk.' }));
  await user.click(screen.getByRole('radio', { name: 'Fixture long' }));
  await user.click(screen.getByRole('radio', { name: '4 · Fixture 4' }));
  await user.click(screen.getByRole('checkbox', { name: 'Amber' }));
  await user.click(screen.getByRole('checkbox', { name: 'Cedar' }));
  const glow = screen.getByRole('radiogroup', { name: 'Glow: Fixture: Ada glows.' });
  await user.click(within(glow).getByRole('radio', { name: '7 · Fixture high' }));
  const hum = screen.getByRole('radiogroup', { name: 'Hum: Fixture: Ada hums.' });
  await user.click(within(hum).getByRole('radio', { name: "Fixture can't say" }));
  await user.click(screen.getByRole('textbox', { name: /Fixture: a moment with Ada\./ }));
  await user.paste('A synthetic moment.');
}

describe('RaterLinkPage, an open link (#619)', () => {
  beforeEach(() => {
    send.mockReset();
    withdraw.mockReset();
  });

  it('shows the form with the person’s chosen name, its privacy notice and every question', () => {
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Fixture: how you see Ada' })).toBeInTheDocument();
    expect(screen.getByText('Fixture welcome for Ada. Made-up words for the tests only.')).toBeInTheDocument();
    expect(
      screen.getByText(/About 5 minutes\. No account needed\. This link works until 15 December 2026\./),
    ).toBeInTheDocument();
    const privacy = screen.getByRole('region', { name: 'Fixture privacy notice' });
    expect(within(privacy).getByText('Fixture point one: Ada sees answers only pooled.')).toBeInTheDocument();
    expect(within(privacy).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('radiogroup', { name: /Fixture: where do you know Ada from\?/ })).toBeInTheDocument();
    expect(screen.getAllByRole('checkbox', { name: /Amber|Birch|Cedar|Delta|Ember/ })).toHaveLength(5);
    expect(
      screen.getByRole('checkbox', { name: 'Fixture consent: I am 18 or older and agree to take part.' }),
    ).not.toBeChecked();
    expect(screen.getByText(RATER_FOOTNOTE)).toBeInTheDocument();
    expect(screen.queryByText(/\[name\]/)).not.toBeInTheDocument();
  });

  it('refuses an empty form, saying what is missing and that the 18+ box is needed, and sends nothing', async () => {
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    await user.click(screen.getByRole('button', { name: 'Send my view' }));
    expect(await screen.findByText('Some answers need another look.')).toBeInTheDocument();
    expect(screen.getAllByText(RATER_ANSWER_MESSAGES.required).length).toBeGreaterThanOrEqual(5);
    expect(screen.getByText('Confirm this to send your view.')).toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('shows every problem in one style, the groups’ (words, ratings) as Fluent’s own error message (#619)', async () => {
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    await user.click(screen.getByRole('button', { name: 'Send my view' }));
    await screen.findByText('Some answers need another look.');
    const messages = [
      ...screen.getAllByText(RATER_ANSWER_MESSAGES.required),
      screen.getByText('Confirm this to send your view.'),
    ];
    // Seven questions are required, the words and the ratings among them, plus the 18+ box: each one Fluent's red
    // validation message, announced as an alert, none in the page's grey.
    expect(messages).toHaveLength(7);
    for (const message of messages) {
      expect(message).toHaveClass('fui-Field__validationMessage');
      expect(message).toHaveAttribute('role', 'alert');
    }
    const words = screen.getByRole('group', { name: /Fixture: pick 2 to 3 words for Ada\./ });
    expect(words).toHaveAccessibleDescription(`Pick 2 to 3: 0 picked. ${RATER_ANSWER_MESSAGES.required}`);
    const marks = screen.getByRole('group', { name: /Fixture: how true is each\?/ });
    expect(marks).toHaveAccessibleDescription(RATER_ANSWER_MESSAGES.required);
  });

  it('keeps each point’s whole name in a rated item’s radio group, with the scale’s end words for a phone’s row', () => {
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    const glow = screen.getByRole('radiogroup', { name: 'Glow: Fixture: Ada glows.' });
    expect(
      within(glow)
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['1', '2', '3', '4', '5', '6', '7', 'unknown']);
    for (const name of ['1 · Fixture low', '2', '6', '7 · Fixture high', "Fixture can't say"])
      expect(within(glow).getByRole('radio', { name })).toBeInTheDocument();
    // The row above the points, shown below 480 px: the ends' words, hidden from screen readers, who hear each radio's.
    const ends = glow.parentElement?.querySelector('[aria-hidden="true"]');
    expect(ends).toHaveTextContent(/^Fixture lowFixture high$/);
  });

  it('needs the 18+ confirmation even with every answer given', async () => {
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    await answerAll(user);
    await user.click(screen.getByRole('button', { name: 'Send my view' }));
    expect(await screen.findByText('Confirm this to send your view.')).toBeInTheDocument();
    expect(screen.queryByText('Some answers need another look.')).not.toBeInTheDocument();
    expect(send).not.toHaveBeenCalled();
  });

  it('lets a pick go only up to its most', async () => {
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    for (const word of ['Amber', 'Birch', 'Cedar']) await user.click(screen.getByRole('checkbox', { name: word }));
    expect(screen.getByText('Pick 2 to 3: 3 picked.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Delta' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Birch' }));
    expect(screen.getByRole('checkbox', { name: 'Delta' })).toBeEnabled();
  });

  it('sends every answer with the confirmation, then thanks the rater and offers to withdraw', async () => {
    send.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    await answerAll(user);
    await user.click(screen.getByRole('checkbox', { name: /Fixture consent/ }));
    await user.click(screen.getByRole('button', { name: 'Send my view' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Thank you' })).toBeInTheDocument();
    expect(screen.getByText("Fixture thanks, from Ada's page.")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Withdraw my answers' })).toBeInTheDocument();
    expect(send).toHaveBeenCalledWith(
      TOKEN,
      {
        circle: 'desk',
        years: 'long',
        closeness: 4,
        words: ['amber', 'cedar'],
        marks: { glow: 7, hum: null },
        moment: 'A synthetic moment.',
      },
      true,
    );
  });

  it('shows the server’s refusal, with each question’s problem', async () => {
    send.mockResolvedValue({
      ok: false,
      problem: 'invalid_answers',
      message: RATER_PROBLEM_MESSAGES.invalid_answers,
      answers: { moment: 'too_long' },
    });
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    await answerAll(user);
    await user.click(screen.getByRole('checkbox', { name: /Fixture consent/ }));
    await user.click(screen.getByRole('button', { name: 'Send my view' }));
    expect(await screen.findByText(RATER_PROBLEM_MESSAGES.invalid_answers)).toBeInTheDocument();
    expect(screen.getByText(RATER_ANSWER_MESSAGES.too_long)).toBeInTheDocument();
    send.mockResolvedValue({ ok: false, problem: 'closed', message: RATER_PROBLEM_MESSAGES.closed });
    await user.click(await screen.findByRole('button', { name: 'Send my view' }));
    expect(await screen.findByText(RATER_PROBLEM_MESSAGES.closed)).toBeInTheDocument();
    expect(screen.queryByText(RATER_ANSWER_MESSAGES.too_long)).not.toBeInTheDocument();
  });

  it('lets a rater decline, after asking, or keep the form', async () => {
    withdraw.mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={OPEN} />);
    await user.click(screen.getByRole('button', { name: 'I’d rather not take part' }));
    const dialog = await screen.findByRole('dialog', { name: 'Decline and close this link?' });
    await user.click(within(dialog).getByRole('button', { name: 'Keep them' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(withdraw).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'I’d rather not take part' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, withdraw' }));
    expect(await screen.findByText(WITHDRAWN)).toBeInTheDocument();
    expect(withdraw).toHaveBeenCalledWith(TOKEN);
  });
});

describe('the rater page’s own words (#619, ADR-0061)', () => {
  it('never promise an email or a reminder: Xomoni keeps no rater’s address and sends raters nothing', () => {
    const own = [RATER_FOOTNOTE, SENT_WITHDRAW, WITHDRAWN, ANSWERED_BEFORE, CLOSED_LINK];
    const said = [...own, ...Object.values(RATER_PROBLEM_MESSAGES), ...Object.values(RATER_ANSWER_MESSAGES)];
    for (const text of said) expect(text).not.toMatch(/e-?mail|remind|confirmation/i);
    expect(SENT_WITHDRAW).toMatch(/with this same link/);
  });
});

describe('RaterLinkPage, a link answered or closed (#619)', () => {
  beforeEach(() => withdraw.mockReset());

  it('says an answered link was answered, never shows the answer, and offers to withdraw', async () => {
    withdraw.mockResolvedValueOnce({ ok: false, problem: 'failed', message: RATER_PROBLEM_MESSAGES.failed });
    withdraw.mockResolvedValueOnce({ ok: true });
    const user = userEvent.setup();
    render(<RaterLinkPage token={TOKEN} link={{ state: 'answered', name: 'Ada' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'This link was answered' })).toBeInTheDocument();
    expect(screen.getByText(ANSWERED_BEFORE)).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Withdraw my answers' }));
    const dialog = await screen.findByRole('dialog', { name: 'Withdraw my answers?' });
    await user.click(within(dialog).getByRole('button', { name: 'Yes, withdraw' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(RATER_PROBLEM_MESSAGES.failed);
    await user.click(await within(dialog).findByRole('button', { name: 'Yes, withdraw' }));
    // The page behind the dialog stays hidden from assistive technology until the dialog has closed: wait for that.
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Your link is closed' }, { timeout: 5_000 }),
    ).toBeInTheDocument();
  });

  it('says a closed link is closed, with nothing to do', () => {
    render(<RaterLinkPage token={TOKEN} link={{ state: 'closed', name: 'Ada' }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'This link is closed' })).toBeInTheDocument();
    expect(screen.getByText(CLOSED_LINK)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
