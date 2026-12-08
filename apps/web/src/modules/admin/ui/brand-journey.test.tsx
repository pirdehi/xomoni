// @vitest-environment happy-dom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
  ARCHETYPES_SESSION,
  BRAND_EMPTY_JSON,
  BRAND_JSON,
  GRACE_ID,
  RETAKE_SESSION,
  bookSectionsJson,
} from '@test/fakes/admin-console';
import { parseBrandJourney, type BrandJourney } from '../domain/brand-journey';
import { showTestAnswers } from '../server/actions';
import { BrandJourneySection, FIRST_LINES } from './brand-journey';

vi.mock('../server/actions', () => ({ showTestAnswers: vi.fn(() => Promise.resolve({ error: 'x' })) }));

const grace = parseBrandJourney(BRAND_JSON) as BrandJourney;
const card = (name: string) => screen.getByRole('region', { name });

function journey(overrides: Record<string, unknown>): BrandJourney {
  return parseBrandJourney({ ...BRAND_JSON, ...overrides }) as BrandJourney;
}

describe('BrandJourneySection (#545): a whole journey', () => {
  it('names the stage in plain words, how far along it is, and the profile', () => {
    render(<BrandJourneySection brand={grace} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Brand journey' })).toBeInTheDocument();
    const stage = card('Stage and profile');
    expect(stage).toHaveTextContent('Brand book edited or exported');
    expect(within(stage).getByRole('progressbar', { name: 'Progress through the brand journey' })).toHaveAttribute(
      'aria-valuetext',
      'Stage 7 of 7',
    );
    expect(stage).toHaveTextContent('GoalBe known for French pastry');
    expect(stage).toHaveTextContent('RolePastry chef');
    expect(stage).toHaveTextContent('Career stageMid-career');
    expect(stage).toHaveTextContent('Consent20 Nov 2026, 10:00 UTC, version v1');
    expect(stage).toHaveTextContent('Calls to the brand AI30 in all, 2 failed, 1 today');
    expect(stage).toHaveTextContent('Tokens42,000 sent, 21,000 received');
  });

  it('tells the timeline in plain words, newest first', () => {
    render(<BrandJourneySection brand={grace} />);
    const lines = within(card('Timeline'))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(lines[0]).toBe('30 Nov 2026, 16:00 UTC' + 'Edited the brand book');
    expect(lines).toContain('26 Nov 2026, 12:00 UTC' + 'Finished all four tests');
    expect(lines).toContain('30 Nov 2026, 09:00 UTC' + 'Started the Archetypes test again (a retake)');
    expect(lines.at(-1)).toBe('20 Nov 2026, 10:00 UTC' + 'Gave a goal and consented (consent v1)');
  });

  it('lists each test with its dates and scores, highest first, and its answers only on a click', () => {
    render(<BrandJourneySection brand={grace} />);
    const tests = within(card('Tests')).getAllByRole('article');
    expect(tests).toHaveLength(3);
    const [retake, professional, archetypes] = tests;
    expect(retake).toHaveTextContent('In progress');
    expect(retake).toHaveTextContent('FinishedNot yet');
    expect(retake).toHaveTextContent('No scores until the test is finished.');
    expect(professional).toHaveTextContent('This test has no scores: its answers are what it gives.');
    expect(archetypes).toHaveTextContent('Archetypesprimary Sage, secondary Creator');
    const scores = within(archetypes!).getByRole('region', { name: 'Archetype inventory: scores' });
    expect(
      within(scores)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual(['DimensionScore (0–100)', 'Sage87.5', 'Creator75', 'Hero62.5']);
    expect(within(archetypes!).getByRole('button', { name: 'Show answers to Archetype inventory' })).toBeEnabled();
    expect(showTestAnswers).not.toHaveBeenCalled();
    expect(screen.queryByText('I look things up.')).not.toBeInTheDocument();
  });

  it('asks for one test’s answers, by its session, when its button is pressed', async () => {
    render(<BrandJourneySection brand={grace} />);
    const archetypes = within(card('Tests')).getAllByRole('article')[2]!;
    await userEvent.click(within(archetypes).getByRole('button', { name: /Show answers to/ }));
    expect(showTestAnswers).toHaveBeenCalledWith(GRACE_ID, ARCHETYPES_SESSION);
    expect(showTestAnswers).not.toHaveBeenCalledWith(GRACE_ID, RETAKE_SESSION);
  });

  it('shows the interview in order, and the coach with the guardrail’s answer in words', () => {
    render(<BrandJourneySection brand={grace} />);
    const interview = within(card('Interview')).getAllByRole('listitem');
    expect(interview[0]).toHaveTextContent('Brand AI');
    expect(interview[0]).toHaveTextContent('What do you bake best?');
    expect(interview[1]).toHaveTextContent('Person');
    const coach = card('Brand coach');
    expect(coach).toHaveTextContent('3 messages, newest first; 1 question outside the brand domain.');
    const messages = within(coach).getAllByRole('listitem');
    expect(messages[0]).toHaveTextContent('What is the capital of France?');
    expect(messages[0]).toHaveTextContent('Outside the brand domain');
    expect(messages[1]).not.toHaveTextContent('domain');
    expect(messages[2]).toHaveTextContent('In the brand domain');
  });

  it('draws the newest analysis from its blocks, the others a click away', async () => {
    render(<BrandJourneySection brand={grace} />);
    const analyses = card('Analyses');
    expect(within(analyses).getByRole('heading', { name: /Archetype analysis · 28 Nov 2026/ })).toBeInTheDocument();
    expect(within(analyses).getByRole('heading', { level: 5, name: 'The Sage, with the Creator' })).toBeInTheDocument();
    expect(analyses).toHaveTextContent('You lead with knowledge.');
    expect(analyses).toHaveTextContent('Model glm-4.7-flash, prompt version 2');
    expect(analyses).not.toHaveTextContent('Open and conscientious.');
    await userEvent.click(within(analyses).getByRole('button', { name: /Personality analysis/ }));
    expect(analyses).toHaveTextContent('Open and conscientious.');
  });

  it('shows the book’s versions and its sections’ failures, and its current version on a click', async () => {
    render(<BrandJourneySection brand={grace} />);
    const book = card('Brand book');
    expect(book).toHaveTextContent('Sections written1 of 2 done, 1 failed');
    expect(within(book).getByRole('list', { name: 'Sections that failed' })).toHaveTextContent(
      'Brand at a glance: Failed after 3 tries (Timed out)',
    );
    const versions = within(book).getByRole('region', { name: 'Grace’s brand book: versions' });
    expect(
      within(versions)
        .getAllByRole('row')
        .map((r) => r.textContent),
    ).toEqual([
      'VersionHowSavedShown',
      '3Edited30 Nov 2026, 16:00 UTCCurrent',
      '2Restored from an earlier version30 Nov 2026, 12:00 UTC',
      '1Written by Xomoni29 Nov 2026, 12:00 UTC',
    ]);
    await userEvent.click(within(book).getByRole('button', { name: /Read the current version \(Edited/ }));
    expect(within(book).getAllByRole('region', { name: /^\d+\. / })).toHaveLength(20);
    expect(within(book).getByRole('region', { name: '20. Guardrails and how to measure' })).toHaveTextContent(
      'About guardrails.',
    );
  });
});

describe('BrandJourneySection: empty, odd and long', () => {
  it('says what isn’t there yet for a person who did nothing but sign up', () => {
    render(<BrandJourneySection brand={parseBrandJourney(BRAND_EMPTY_JSON)} />);
    expect(card('Stage and profile')).toHaveTextContent('Signed up');
    expect(card('Stage and profile')).toHaveTextContent('Hasn’t started the brand book yet: no goal, role or consent.');
    expect(card('Stage and profile')).toHaveTextContent('Calls to the brand AINone');
    expect(card('Timeline')).toHaveTextContent('Nothing on the timeline yet.');
    expect(card('Tests')).toHaveTextContent('No test taken yet.');
    expect(card('Interview')).toHaveTextContent('No interview yet.');
    expect(card('Analyses')).toHaveTextContent('No analysis yet.');
    expect(card('Brand coach')).toHaveTextContent('No message to the brand coach yet.');
    expect(card('Brand book')).toHaveTextContent('No brand book yet.');
  });

  it('says when the database had no brand data, or couldn’t give it', () => {
    const { unmount } = render(<BrandJourneySection brand={null} />);
    expect(screen.getByText('No brand data for this account.')).toBeInTheDocument();
    unmount();
    render(<BrandJourneySection brand="failed" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Couldn’t load the brand journey.');
  });

  it('shows odd JSON as far as it can, never throwing', () => {
    const odd = parseBrandJourney({
      id: GRACE_ID,
      stage: 'book_shared',
      profile: { goal: null },
      events: [{ kind: 'coach_opened', detail: 'x' }],
      tests: [{ instrument: {}, status: 'abandoned', answers: 0, scores: { dimensions: 'x' } }],
      analyses: [{ kind: 'voice', content: { scores: [1, 2] } }],
      coach: [{ role: 'system', content: 'Hi', in_domain: 'maybe' }],
      books: [{ title: 'Odd', current: { source: 'imported', sections: 'not sections' }, versions: [{}] }],
    }) as BrandJourney;
    render(<BrandJourneySection brand={odd} />);
    expect(card('Stage and profile')).toHaveTextContent('Book shared');
    expect(within(card('Stage and profile')).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(card('Stage and profile')).toHaveTextContent('Consent—'.replace('—', 'Not given yet'));
    expect(card('Timeline')).toHaveTextContent('Coach opened');
    expect(card('Tests')).toHaveTextContent('Abandoned');
    expect(card('Tests')).toHaveTextContent('No answer yet.');
    expect(card('Analyses')).toHaveTextContent('Voice analysis');
    expect(card('Analyses')).toHaveTextContent('This content is in a shape the page can’t show.');
    expect(card('Brand coach')).toHaveTextContent('System');
    expect(card('Brand book')).toHaveTextContent('Sections writtenNone queued');
  });

  it('keeps long text whole', () => {
    const long = 'I bake croissants for a living and teach others. '.repeat(40).trim();
    render(
      <BrandJourneySection
        brand={journey({ interview: [{ id: 'i1', role: 'user', content: long, created_at: '2026-11-27T11:00:00Z' }] })}
      />,
    );
    expect(within(card('Interview')).getByText(long)).toBeInTheDocument();
  });

  it('shows the first lines of a long timeline and coach, and all of them on request', async () => {
    const events = Array.from({ length: 45 }, (_, i) => ({
      id: i + 1,
      kind: 'test_completed',
      detail: { instrument: 'values' },
      created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
    }));
    const coach = Array.from({ length: 30 }, (_, i) => ({
      id: `c${i}`,
      role: 'user',
      content: `Question ${i + 1}`,
      in_domain: true,
      created_at: new Date(Date.UTC(2026, 10, 2, 0, i)).toISOString(),
    }));
    render(<BrandJourneySection brand={journey({ events, coach })} />);
    const timeline = card('Timeline');
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(FIRST_LINES);
    await userEvent.click(within(timeline).getByRole('button', { name: 'Show all 45' }));
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(45);
    await userEvent.click(within(timeline).getByRole('button', { name: `Show the first ${FIRST_LINES}` }));
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(FIRST_LINES);

    const coachCard = card('Brand coach');
    expect(within(coachCard).getAllByRole('listitem')[0]).toHaveTextContent('Question 30');
    await userEvent.click(within(coachCard).getByRole('button', { name: 'Show all 30' }));
    expect(within(coachCard).getAllByRole('listitem')).toHaveLength(30);
  });

  it('lists many versions of a book, the current one marked', () => {
    const versions = Array.from({ length: 60 }, (_, i) => ({
      id: `v${60 - i}`,
      source: i % 2 ? 'generated' : 'edited',
      created_at: new Date(Date.UTC(2026, 10, 30, 0, 60 - i)).toISOString(),
    }));
    render(
      <BrandJourneySection
        brand={journey({
          books: [
            {
              id: 'b1',
              title: 'Busy book',
              current: {
                id: 'v60',
                source: 'edited',
                created_at: versions[0]!.created_at,
                sections: bookSectionsJson(),
              },
              versions,
              jobs: [],
            },
          ],
        })}
      />,
    );
    const table = screen.getByRole('region', { name: 'Busy book: versions' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(61);
    expect(rows[1]).toHaveTextContent(/^60Edited.*Current$/);
    expect(rows.filter((r) => r.textContent.endsWith('Current'))).toHaveLength(1);
    expect(screen.getByRole('heading', { name: 'Versions (60)' })).toBeInTheDocument();
  });

  it('says a book has no version yet while it is being written', () => {
    render(
      <BrandJourneySection
        brand={journey({
          books: [
            {
              id: 'b2',
              title: 'New book',
              current: null,
              versions: [],
              jobs: [
                { section_key: 'cover', status: 'running', attempts: 1 },
                { section_key: 'story', status: 'queued', attempts: 0 },
              ],
            },
          ],
        })}
      />,
    );
    const book = card('Brand book');
    expect(book).toHaveTextContent('Sections written0 of 2 done, 1 being written, 1 waiting');
    expect(book).toHaveTextContent('No version yet: the book is still being written.');
    expect(book).toHaveTextContent('No version is shown yet.');
  });
});

describe('BrandJourneySection: the five tests (#622)', () => {
  it('shows each take’s level and every consent with its state', () => {
    render(
      <BrandJourneySection
        brand={journey({
          consents: [
            {
              scope: 'mood',
              version: 'mood-1',
              adult: true,
              given_at: '2026-12-08T10:00:00Z',
              ended_at: '2026-12-08T11:00:00Z',
              end_reason: 'withdrawn',
            },
            {
              scope: 'tests',
              version: 'tests-1',
              adult: true,
              given_at: '2026-12-08T09:00:00Z',
              ended_at: null,
              end_reason: null,
            },
          ],
          tests: [
            {
              id: 't1',
              instrument: { key: 'values-why', kind: 'parts', title: 'Values' },
              level: 'advanced',
              status: 'in_progress',
              answers: 3,
            },
          ],
        })}
      />,
    );
    const consents = card('Consents to the five tests');
    const rows = within(consents)
      .getAllByRole('row')
      .map((r) => r.textContent);
    expect(rows[1]).toMatch(/^The mood checksmood-1.*18 or overWithdrawn/);
    expect(rows[2]).toMatch(/^The five teststests-1.*Active$/);
    expect(screen.getByText('Advanced level')).toBeInTheDocument();
  });

  it('says when there is no consent', () => {
    render(<BrandJourneySection brand={grace} />);
    expect(within(card('Consents to the five tests')).getByText('No consent to the five tests.')).toBeInTheDocument();
  });
});
