import { describe, expect, it } from 'vitest';
import {
  ANALYSIS_ABOUT,
  ANALYSIS_KINDS,
  ANALYSIS_NAMES,
  type AnalysisBasis,
  type AnalysisSummary,
  INPUTS_VERSION,
  analysisCards,
  anyMissing,
  anyOutdated,
  inputsOf,
  isAnalysisKind,
  parseAnalysisContent,
  readBasis,
  sameBasis,
  titleOf,
} from './analyses';

const BASIS: AnalysisBasis = {
  sessions: { archetypes: 's-a', 'big-five': 's-b', values: 's-v', professional: 's-p' },
  interview: 'i-1',
};

const CONTENT = {
  key: 'archetype',
  title: 'Your archetype analysis',
  blocks: [{ type: 'paragraph', text: 'Your answers point most strongly to the Sage.' }],
};

describe('the three analyses (#542)', () => {
  it('are the archetype, personality and professional, each named and described', () => {
    expect(ANALYSIS_KINDS).toEqual(['archetype', 'personality', 'professional']);
    for (const kind of ANALYSIS_KINDS) {
      expect(ANALYSIS_NAMES[kind]).toMatch(/analysis$/);
      expect(ANALYSIS_ABOUT[kind]).toMatch(/\.$/);
    }
    expect(isAnalysisKind('personality')).toBe(true);
    for (const value of ['mbti', '', null, 1, ['archetype']]) expect(isAnalysisKind(value)).toBe(false);
  });
});

describe('an analysis’s content (#542)', () => {
  it('is its kind, a title and the brand book’s blocks', () => {
    expect(parseAnalysisContent(CONTENT, 'archetype')).toEqual(CONTENT);
  });

  it('refuses another kind, no blocks, unknown fields, HTML, or what isn’t one', () => {
    expect(parseAnalysisContent(CONTENT, 'personality')).toBeNull();
    expect(parseAnalysisContent({ ...CONTENT, blocks: [] }, 'archetype')).toBeNull();
    expect(parseAnalysisContent({ ...CONTENT, extra: 1 }, 'archetype')).toBeNull();
    expect(parseAnalysisContent({ ...CONTENT, title: '<b>Yours</b>' }, 'archetype')).toBeNull();
    expect(
      parseAnalysisContent({ ...CONTENT, blocks: [{ type: 'paragraph', text: '<script>x</script>' }] }, 'archetype'),
    ).toBeNull();
    expect(parseAnalysisContent('text', 'archetype')).toBeNull();
    expect(parseAnalysisContent(null, 'archetype')).toBeNull();
  });

  it('keeps a stored title that can be shown, else uses the kind’s name', () => {
    expect(titleOf('archetype', 'Your archetype analysis')).toBe('Your archetype analysis');
    expect(titleOf('archetype', '')).toBe('Archetype analysis');
    expect(titleOf('personality', '<i>x</i>')).toBe('Personality analysis');
    expect(titleOf('professional', 42)).toBe('Professional analysis');
    expect(titleOf('professional', undefined)).toBe('Professional analysis');
  });
});

describe('what an analysis was built from (#542)', () => {
  it('stores the four takes’ sessions and the interview, with the shape’s version', () => {
    expect(inputsOf(BASIS)).toEqual({ version: INPUTS_VERSION, sessions: BASIS.sessions, interview: 'i-1' });
    expect(readBasis(inputsOf(BASIS))).toEqual(BASIS);
  });

  it('reads nothing from another shape or version', () => {
    expect(readBasis({})).toBeNull();
    expect(readBasis(null)).toBeNull();
    expect(readBasis({ ...inputsOf(BASIS), version: 2 })).toBeNull();
    expect(readBasis({ ...inputsOf(BASIS), sessions: { archetypes: 's-a' } })).toBeNull();
    expect(readBasis({ ...inputsOf(BASIS), interview: '' })).toBeNull();
  });

  it('compares two bases by every take and the interview', () => {
    expect(sameBasis(BASIS, { ...BASIS, sessions: { ...BASIS.sessions } })).toBe(true);
    expect(sameBasis(BASIS, { ...BASIS, interview: 'i-2' })).toBe(false);
    expect(sameBasis(BASIS, { ...BASIS, sessions: { ...BASIS.sessions, values: 's-v2' } })).toBe(false);
  });
});

describe('the analyses page’s cards (#542)', () => {
  const summary = (id: string, kind: AnalysisSummary['kind'], day: number, basis: AnalysisBasis | null = BASIS) => ({
    id,
    kind,
    title: ANALYSIS_NAMES[kind],
    createdAt: `2026-12-0${String(day)}T10:00:00Z`,
    basis,
  });

  it('has one card per kind, in order, with the newest first and every earlier one', () => {
    const cards = analysisCards(
      [summary('old', 'archetype', 1), summary('new', 'archetype', 2), summary('p', 'professional', 1)],
      BASIS,
    );
    expect(cards.map((card) => card.kind)).toEqual(ANALYSIS_KINDS);
    expect(cards[0]?.latest?.id).toBe('new');
    expect(cards[0]?.history.map((s) => s.id)).toEqual(['new', 'old']);
    expect(cards[1]).toEqual({ kind: 'personality', latest: null, outdated: false, history: [] });
    expect(anyMissing(cards)).toBe(true);
    expect(anyOutdated(cards)).toBe(false);
  });

  it('marks one out of date when a newer take or interview exists than it was built from', () => {
    const retaken = { ...BASIS, sessions: { ...BASIS.sessions, archetypes: 's-a2' } };
    const cards = analysisCards(
      ANALYSIS_KINDS.map((kind, i) => summary(kind, kind, i + 1)),
      retaken,
    );
    expect(cards.every((card) => card.outdated)).toBe(true);
    expect(anyOutdated(cards)).toBe(true);
    expect(anyMissing(cards)).toBe(false);
  });

  it('doesn’t, when its inputs can’t be read or there is nothing to compare with', () => {
    const cards = analysisCards([summary('x', 'archetype', 1, null)], { ...BASIS, interview: 'i-2' });
    expect(cards[0]?.outdated).toBe(false);
    expect(analysisCards([summary('x', 'archetype', 1)], null)[0]?.outdated).toBe(false);
  });

  it('orders two of the same time by id, so the newest is always the same one', () => {
    const cards = analysisCards([summary('a', 'archetype', 1), summary('b', 'archetype', 1)], BASIS);
    expect(cards[0]?.latest?.id).toBe('b');
  });
});
