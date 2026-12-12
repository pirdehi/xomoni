// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROFILE } from '@test/fakes/brand';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { START_PROBLEMS } from '../domain/start';
import { startBrand } from '../server/actions';
import { CONSENT_POINTS, START_LEAD, START_LEAD_V2 } from './content';
import { StartForm } from './start-form';

vi.mock('../server/actions', () => ({ startBrand: vi.fn() }));
const start = vi.mocked(startBrand);

/** Fills in every field and ticks both boxes. */
async function fillIn() {
  await userEvent.type(screen.getByRole('textbox', { name: /What do you want your brand to do/ }), 'Be known');
  await userEvent.type(screen.getByRole('textbox', { name: /Your role/ }), 'Writer');
  await userEvent.click(screen.getByRole('radio', { name: 'Mid-career' }));
  await userEvent.click(screen.getByRole('checkbox', { name: 'I am 18 or over.' }));
  await userEvent.click(screen.getByRole('checkbox', { name: /I agree to how my brand data is used/ }));
}

describe('StartForm (#541)', () => {
  beforeEach(() => {
    start.mockReset();
    start.mockResolvedValue({});
  });

  it('sends the goal, role, stage, age and consent to the server', async () => {
    render(<StartForm profile={null} started={false} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Start your brand book' })).toBeInTheDocument();
    await fillIn();
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }));
    expect(start).toHaveBeenCalledTimes(1);
    const form = start.mock.calls[0]?.[1];
    expect(Object.fromEntries(form?.entries() ?? [])).toEqual({
      goal: 'Be known',
      role: 'Writer',
      careerStage: 'Mid-career',
      adult: 'on',
      consent: 'on',
    });
  });

  it('says what is stored, who can see it, the AI processor, deleting and downloading, and links the policy', () => {
    render(<StartForm profile={null} started={false} />);
    const consent = screen.getByRole('region', { name: 'How your brand data is used' });
    for (const point of CONSENT_POINTS) expect(consent).toHaveTextContent(point);
    expect(consent).toHaveTextContent('Xomoni’s technical and support team can see your answers');
    expect(consent).toHaveTextContent('unless a court order legally requires it');
    expect(consent).toHaveTextContent('Z.ai');
    expect(within(consent).getByRole('link', { name: /privacy policy/ })).toHaveAttribute(
      'href',
      '/privacy#brand-book',
    );
  });

  it('announces the four tests, or the five with their basic and advanced times while they are on (#617)', () => {
    const { rerender } = render(<StartForm profile={null} started={false} />);
    expect(screen.getByText(START_LEAD)).toBeInTheDocument();
    rerender(<StartForm profile={null} started={false} fiveTests />);
    expect(screen.queryByText(START_LEAD)).toBeNull();
    const lead = screen.getByText(START_LEAD_V2);
    expect(lead).toHaveTextContent('Five tests follow');
    expect(lead).toHaveTextContent('about 35 minutes for all five');
    expect(lead).toHaveTextContent('about two hours for all five');
    expect(lead.textContent).not.toMatch(/Four|25 minutes/);
  });

  it('starts empty, and says what each field needs without sending anything', async () => {
    render(<StartForm profile={null} started={false} />);
    expect(screen.getByRole('textbox', { name: /What do you want your brand to do/ })).toHaveValue('');
    expect(screen.getByRole('checkbox', { name: 'I am 18 or over.' })).not.toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }));
    for (const message of Object.values(START_PROBLEMS)) expect(screen.getByText(message)).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it('never goes on without the age and the consent ticked', async () => {
    render(<StartForm profile={PROFILE} started={false} />);
    await userEvent.click(screen.getByRole('radio', { name: 'Mid-career' }));
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }));
    expect(screen.getByText(START_PROBLEMS.adult)).toBeInTheDocument();
    expect(screen.getByText(START_PROBLEMS.consent)).toBeInTheDocument();
    expect(start).not.toHaveBeenCalled();
  });

  it('fills in what the person gave before, and offers their tests once they agreed', () => {
    render(<StartForm profile={PROFILE} started />);
    expect(screen.getByRole('textbox', { name: /What do you want your brand to do/ })).toHaveValue(PROFILE.goal);
    expect(screen.getByRole('textbox', { name: /Your role/ })).toHaveValue(PROFILE.role);
    expect(screen.getByRole('radio', { name: 'Mid-career' })).toBeChecked();
    expect(screen.getByRole('link', { name: 'Go to your tests' })).toHaveAttribute('href', '/brand/tests');
  });

  it('offers the five tests once they agreed, while the five are on (#680)', () => {
    render(<StartForm profile={PROFILE} started fiveTests />);
    expect(screen.getByRole('link', { name: 'Go to your tests' })).toHaveAttribute('href', '/brand/tests/v2');
  });

  it('shows the server’s field messages and its errors, keeping what was typed', async () => {
    start.mockResolvedValueOnce({ fields: { role: START_PROBLEMS.role } });
    render(<StartForm profile={null} started={false} />);
    await fillIn();
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }));
    expect(await screen.findByText(START_PROBLEMS.role)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Your role/ })).toHaveValue('Writer');

    start.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.failed });
    await userEvent.click(await screen.findByRole('button', { name: 'Agree and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
  });

  it('says so when the session ended, without losing the form', async () => {
    start.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.signed_out });
    render(<StartForm profile={null} started={false} />);
    await fillIn();
    await userEvent.click(screen.getByRole('button', { name: 'Agree and continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again');
    expect(screen.getByRole('checkbox', { name: 'I am 18 or over.' })).toBeChecked();
  });
});
