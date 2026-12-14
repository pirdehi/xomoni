// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResultSources } from '../domain/results-v2';
import { scoreTestV2 } from '../application/score-v2';
import { ECHOES_NOTE, type ReportV2, type ScoreRow, buildReportV2, ordinal } from '../domain/report-v2';
import type { NormUse } from '../domain/results-v2';
import { BRAND_ROUTES, testV2Path, testV2ResultsPath } from '../domain/routes';
import { sampleResultInputV2 } from '../domain/sample-results-v2';
import { V2_WORDS } from './v2-content';
import { NARRATIVE_NOTE, NARRATIVE_TITLE, type ReportNarrative, reportFacts } from '../domain/report-narrative-v2';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { writeReportNarrative } from '../server/actions';
import { NoResultsYet, ResultsV2View, SampleResultsView } from './v2-results';

vi.mock('../server/actions', () => ({ writeReportNarrative: vi.fn() }));
const write = vi.mocked(writeReportNarrative);

/** The sample's test `key` at `level`, scored against `group`: its report, its sources and its norms. */
function sample(key: Parameters<typeof sampleResultInputV2>[0], level: 'basic' | 'advanced', group: string | null) {
  const input = sampleResultInputV2(key, level);
  const result = scoreTestV2(input, { group });
  const report = buildReportV2(input.instrument, result);
  const { references, attribution } = input.instrument;
  const sources: ResultSources = { references, ...(attribution ? { attribution } : {}) };
  const norms: NormUse | null = result.outcome.test === 'personality' ? result.outcome.norms : null;
  return { report, sources, norms };
}

/** The first row of the report's first scores block. */
function firstRow(report: ReportV2): ScoreRow {
  for (const section of report.sections)
    for (const block of section.blocks) if (block.kind === 'scores' && block.rows[0]) return block.rows[0];
  throw new Error('no scores');
}

const PERSONALITY_RESULTS = testV2ResultsPath('personality');

function show(view: ReturnType<typeof sample>) {
  return render(
    <ResultsV2View
      report={view.report}
      sources={view.sources}
      norms={view.norms}
      action={PERSONALITY_RESULTS}
      backHref={testV2Path('personality')}
    />,
  );
}

describe('ResultsV2View (#621)', () => {
  const advanced = sample('personality', 'advanced', 'women-25-34');

  it('shows the report’s title, lead and every section as a heading', () => {
    show(advanced);
    expect(screen.getByRole('heading', { level: 1, name: advanced.report.title })).toBeInTheDocument();
    expect(screen.getByText(advanced.report.lead)).toBeInTheDocument();
    for (const section of advanced.report.sections)
      expect(screen.getByRole('heading', { level: 2, name: section.title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the test' })).toHaveAttribute(
      'href',
      '/brand/tests/v2/personality',
    );
  });

  it('phrases the population comparison exactly, with the group picked', () => {
    show(advanced);
    const phrases = screen.getAllByText(
      /compared with more than 25,000 people internationally who took this test, among them only the group women aged 25 to 34/,
    );
    expect(phrases.length).toBeGreaterThan(0);
  });

  it('shows each row’s percentile and the person’s own position', () => {
    show(advanced);
    const row = firstRow(advanced.report);
    expect(row.percentile).toBeDefined();
    expect(row.place).toBeDefined();
    const said = screen.getAllByText(
      (_, element) =>
        element?.tagName === 'P' &&
        element.textContent === `${ordinal(row.percentile ?? 0)} percentile · Your own position: ${row.place ?? ''}`,
    );
    expect(said.length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\d+(st|nd|rd|th) percentile/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Your own position: \d+(st|nd|rd|th) of your/).length).toBeGreaterThan(0);
  });

  it('keeps the sections a person may prefer to open themselves in a closed disclosure', () => {
    const { container } = show(advanced);
    const collapsed = advanced.report.sections.filter((section) => section.collapsed);
    expect(collapsed.map((section) => section.key)).toContain('shadow');
    for (const section of collapsed) {
      const region = container.querySelector(`#results-${section.key}`);
      const details = region?.querySelector('details');
      expect(details).not.toBeNull();
      expect(details?.open).toBe(false);
      expect(details?.querySelector('summary')).toHaveTextContent(section.title);
    }
    for (const section of advanced.report.sections.filter((s) => !s.collapsed))
      expect(container.querySelector(`#results-${section.key} details`)).toBeNull();
  });

  it('says what each reading is based on', () => {
    show(advanced);
    const based = screen.getAllByText(/^Based on: /);
    expect(based.length).toBeGreaterThan(0);
    const row = firstRow(advanced.report);
    expect(
      screen.getByText(`Based on: ${row.name}: ${row.shown}; ${ordinal(row.percentile ?? 0)} percentile.`),
    ).toBeInTheDocument();
  });

  it('names the echoes, by name only, with their disclaimer', () => {
    show(advanced);
    const section = screen.getByRole('region', { name: 'Echoes' });
    expect(within(section).getByText('Sample myth figure')).toBeInTheDocument();
    expect(within(section).getByText('Sample film character')).toBeInTheDocument();
    expect(section).toHaveTextContent('Sample film character (A sample film): a placeholder reason, by name only.');
    expect(within(section).getByText(ECHOES_NOTE)).toBeInTheDocument();
  });

  it('offers the norm groups as a form the address keeps, the picked group selected', () => {
    const { container } = show(advanced);
    const form = container.querySelector('form');
    expect(form).toHaveAttribute('method', 'get');
    expect(form).toHaveAttribute('action', PERSONALITY_RESULTS);
    const select = screen.getByRole('combobox', { name: 'Compare with' });
    expect(select).toHaveAttribute('name', 'group');
    expect(select).toHaveValue('women-25-34');
    const options = within(select).getAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Everyone',
      'women aged 25 to 34',
      'men aged 25 to 34',
    ]);
    expect(options[0]).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Compare' })).toHaveAttribute('type', 'submit');
    expect(screen.getByText(/isn’t saved/)).toBeInTheDocument();
  });

  it('selects Everyone without a group, and shows no picker for a test without norms', () => {
    const { unmount } = show(sample('personality', 'basic', null));
    expect(screen.getByRole('combobox', { name: 'Compare with' })).toHaveValue('');
    expect(
      screen.getAllByText(/compared with more than 25,000 people internationally who took this test\./).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/among them only the group/)).toBeNull();
    unmount();
    show(sample('values-why', 'basic', null));
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByText(/\d+(st|nd|rd|th) percentile/)).toBeNull();
    expect(screen.queryByText(/people internationally/)).toBeNull();
  });

  it('quotes the person’s shared words and never their private ones', () => {
    show(sample('values-why', 'basic', null));
    expect(screen.getByText('Sample words: helping small teams ship work they are proud of.')).toBeInTheDocument();
    expect(screen.getByText('Sample: what you want to be known for.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Sample private words');
    expect(document.body.textContent).not.toContain('Sample: a private reflection.');
  });

  it('closes with the sources, every link nofollow in a new tab, the norm sample’s credit among them', () => {
    show(advanced);
    const section = screen.getByRole('region', { name: V2_WORDS.sourcesTitle });
    const items = within(section).getAllByRole('listitem');
    expect(items).toHaveLength(advanced.sources.references.length + 1);
    const credit = items.filter((item) =>
      item.textContent.includes('population comparison from a made-up norm sample, licensed CC BY 4.0'),
    );
    expect(credit).toHaveLength(1);
    const links = within(section).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://example.org/study',
      'https://example.org/norm-sample',
    ]);
    for (const link of links) {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'nofollow noopener noreferrer');
    }
  });

  it('shows the report without a picker when no norms are given', () => {
    render(
      <ResultsV2View report={advanced.report} sources={advanced.sources} action={PERSONALITY_RESULTS} backHref="/x" />,
    );
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: advanced.report.title })).toBeInTheDocument();
  });
});

describe('NoResultsYet (#621)', () => {
  it('says the results come once basic is finished, links the test, and lists its sources', () => {
    const { sources } = sample('values-why', 'basic', null);
    render(<NoResultsYet title="Your values" testKey="values-why" sources={sources} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Your values: your results' })).toBeInTheDocument();
    expect(screen.getByText('Your results show here once you finish the basic level.')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'Go to the test' });
    expect(link).toHaveAttribute('href', '/brand/tests/v2/values-why');
    expect(link).toHaveAttribute('data-appearance', 'primary');
    expect(screen.getByRole('region', { name: V2_WORDS.sourcesTitle })).toBeInTheDocument();
  });

  it('shows no sources list for a test without sources', () => {
    render(<NoResultsYet title="T" testKey="t" sources={{ references: [] }} />);
    expect(screen.queryByRole('region', { name: V2_WORDS.sourcesTitle })).toBeNull();
  });
});

describe('SampleResultsView (#621)', () => {
  const base = BRAND_ROUTES.testsV2SampleResults;

  function showSample(key: Parameters<typeof sampleResultInputV2>[0], level: 'basic' | 'advanced') {
    const view = sample(key, level, null);
    render(<SampleResultsView testKey={key} level={level} report={view.report} sources={view.sources} />);
    return view;
  }

  it('switches between the five tests, the current one primary, and says it is a sample', () => {
    const view = showSample('values-why', 'basic');
    expect(
      screen.getByText(/Sample for review: made-up answers, norms, lines and echoes\. Nothing here is saved\./),
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Sample results' });
    const tests = within(nav)
      .getAllByRole('listitem')
      .map((item) => within(item).getByRole('link'));
    expect(tests.map((link) => link.textContent)).toEqual([
      'Personality',
      'Values and why',
      'Strengths and careers',
      'Archetype and shadow',
      'Brand perception',
    ]);
    expect(tests.map((link) => link.getAttribute('href'))).toEqual([
      `${base}?test=personality&level=basic`,
      `${base}?test=values-why&level=basic`,
      `${base}?test=strengths-career&level=basic`,
      `${base}?test=archetype-shadow&level=basic`,
      `${base}?test=brand-perception&level=basic`,
    ]);
    expect(tests.map((link) => link.getAttribute('data-appearance'))).toEqual([
      'secondary',
      'primary',
      'secondary',
      'secondary',
      'secondary',
    ]);
    expect(within(nav).getByRole('link', { name: 'see the advanced report' })).toHaveAttribute(
      'href',
      `${base}?test=values-why&level=advanced`,
    );
    expect(screen.getByRole('heading', { level: 1, name: view.report.title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the test' })).toHaveAttribute('href', BRAND_ROUTES.testsV2Sample);
  });

  it('links back to the basic report from the advanced one, and keeps the test', () => {
    showSample('archetype-shadow', 'advanced');
    const nav = screen.getByRole('navigation', { name: 'Sample results' });
    expect(within(nav).getByRole('link', { name: 'see the basic report' })).toHaveAttribute(
      'href',
      `${base}?test=archetype-shadow&level=basic`,
    );
    expect(within(nav).queryByRole('link', { name: 'see the advanced report' })).toBeNull();
    expect(within(nav).getByRole('link', { name: 'Personality' })).toHaveAttribute(
      'href',
      `${base}?test=personality&level=advanced`,
    );
  });

  it('shows no group picker on the sample', () => {
    showSample('personality', 'basic');
    expect(screen.queryByRole('combobox')).toBeNull();
  });
});

describe('ResultsV2View with the brand AI’s words (#636)', () => {
  const basic = sample('personality', 'basic', null);
  const facts = reportFacts(basic.report);
  const first = facts.sections[0];
  const fact = first?.facts[0];
  const WORDS: ReportNarrative = {
    summary: [{ text: `${fact?.names[0] ?? ''} leads your report, in the AI’s words.`, facts: [fact?.id ?? ''] }],
    sections: [
      { key: first?.key ?? '', sentences: [{ text: 'A sentence for this section.', facts: [fact?.id ?? ''] }] },
    ],
  };

  beforeEach(() => write.mockReset());

  function showWith(narrative: ReportNarrative | null, writeNarrative: boolean) {
    return render(
      <ResultsV2View
        report={basic.report}
        sources={basic.sources}
        norms={basic.norms}
        narrative={narrative}
        writeNarrative={writeNarrative}
      />,
    );
  }

  it('shows kept words first, each section’s above its facts, with what they rest on, and asks for none', () => {
    showWith(WORDS, false);
    const summary = screen.getByRole('region', { name: NARRATIVE_TITLE });
    expect(summary).toHaveTextContent(WORDS.summary[0]?.text ?? '');
    expect(summary).toHaveTextContent(NARRATIVE_NOTE);
    expect(summary).toHaveTextContent(`Based on: ${fact?.basedOn[0] ?? ''}`);
    const section = screen.getByRole('region', { name: first?.title ?? '' });
    expect(section.querySelector('[data-narrative]')).toHaveTextContent('A sentence for this section.');
    expect(screen.getAllByRole('region').map((r) => r.id)[0]).toBe('results-narrative');
    expect(write).not.toHaveBeenCalled();
  });

  it('shows the report from its scores at once, asks for words once as it opens, then shows them', async () => {
    write.mockResolvedValue({ narrative: WORDS });
    showWith(null, true);
    expect(screen.getByRole('status')).toHaveTextContent(V2_WORDS.narrativeWriting);
    expect(screen.getByRole('region', { name: first?.title ?? '' })).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: NARRATIVE_TITLE })).toBeInTheDocument();
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('personality');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('keeps the report as it is when the AI can’t write, and offers to try again', async () => {
    write.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.ai_unavailable, problem: 'ai_unavailable' });
    showWith(null, true);
    expect(await screen.findByText(V2_WORDS.narrativeFallback)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: NARRATIVE_TITLE })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: first?.title ?? '' })).toBeInTheDocument();
    write.mockResolvedValueOnce({ narrative: WORDS });
    await userEvent.click(screen.getByRole('button', { name: V2_WORDS.narrativeRetry }));
    expect(await screen.findByRole('region', { name: NARRATIVE_TITLE })).toBeInTheDocument();
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('offers no retry for a problem trying again won’t fix, and survives a crash of the call', async () => {
    write.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.not_found, problem: 'not_found' });
    const { unmount } = showWith(null, true);
    expect(await screen.findByText(V2_WORDS.narrativeFallback)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: V2_WORDS.narrativeRetry })).not.toBeInTheDocument();
    unmount();
    write.mockRejectedValueOnce(new Error('network'));
    showWith(null, true);
    expect(await screen.findByRole('button', { name: V2_WORDS.narrativeRetry })).toBeInTheDocument();
  });

  it('says nothing when the report has nothing to write from', async () => {
    write.mockResolvedValue({ narrative: null });
    showWith(null, true);
    await waitFor(() => expect(screen.getByRole('status')).toBeEmptyDOMElement());
    expect(screen.queryByText(V2_WORDS.narrativeFallback)).not.toBeInTheDocument();
  });

  it('asks for nothing without the page’s word, as on the sample', () => {
    showWith(null, false);
    expect(write).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
