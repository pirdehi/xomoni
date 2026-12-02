import { describe, expect, it } from 'vitest';
// The brand module's own list, which the console's copy must match (tests may cross a module's surface).
import * as brandStages from '@/modules/brand/domain/stages';
import {
  BRAND_STAGES,
  LAST_STAGE,
  STAGE_LABELS,
  analysisName,
  bookSourceLabel,
  describeBrandEvent,
  humanize,
  isBrandStage,
  jobStatusLabel,
  speakerLabel,
  stageLabel,
  stageNumber,
  testName,
  testStatusLabel,
  versionLabel,
} from './brand';

describe('the stages (#545)', () => {
  it('are the brand module’s, in its order, with its labels', () => {
    expect(BRAND_STAGES).toEqual(brandStages.BRAND_STAGES);
    expect(STAGE_LABELS).toEqual(brandStages.STAGE_LABELS);
    expect(LAST_STAGE).toBe(7);
  });

  it('are known by name only, and numbered 0 to 7', () => {
    expect(isBrandStage('testing')).toBe(true);
    for (const odd of ['Testing', 'done', '', null, 3]) expect(isBrandStage(odd)).toBe(false);
    expect(stageNumber('signed_up')).toBe(0);
    expect(stageNumber('book_edited')).toBe(7);
    expect(stageNumber('later_stage')).toBeNull();
  });

  it('read in plain words, a stage the console doesn’t know in the database’s own', () => {
    expect(stageLabel('tested')).toBe('All four tests done');
    expect(stageLabel('book_shared')).toBe('Book shared');
    expect(humanize('')).toBe('—');
  });
});

describe('the journey’s words', () => {
  it('name the four tests, and any other by its key', () => {
    expect(['archetypes', 'big-five', 'values', 'professional'].map(testName)).toEqual([
      'Archetypes',
      'Personality (Big Five)',
      'Values',
      'Professional questionnaire',
    ]);
    expect(testName('strengths-v2')).toBe('Strengths v2');
  });

  it('name the analyses, versions, speakers and states', () => {
    expect(analysisName('archetype')).toBe('Archetype analysis');
    expect(analysisName('voice')).toBe('Voice analysis');
    expect(['generated', 'edited', 'restored', 'imported'].map(bookSourceLabel)).toEqual([
      'Written by Xomoni',
      'Edited',
      'Restored from an earlier version',
      'Imported',
    ]);
    expect(['assistant', 'user', 'system'].map(speakerLabel)).toEqual(['Brand AI', 'Person', 'System']);
    expect(['completed', 'in_progress', 'abandoned'].map(testStatusLabel)).toEqual([
      'Finished',
      'In progress',
      'Abandoned',
    ]);
    expect(['done', 'running', 'queued', 'failed', 'paused'].map(jobStatusLabel)).toEqual([
      'Done',
      'Being written',
      'Waiting',
      'Failed',
      'Paused',
    ]);
    expect(versionLabel(2)).toBe('version 2');
    expect(versionLabel('3')).toBe('version 3');
    expect(versionLabel(null)).toBe('');
  });
});

describe('describeBrandEvent', () => {
  const words = (kind: string, detail: Record<string, unknown> = {}) => describeBrandEvent({ kind, detail });

  it('says each event of the journey in plain words, with what its detail adds', () => {
    expect(words('signed_up')).toBe('Signed up');
    expect(words('started', { consent_version: 'v1' })).toBe('Gave a goal and consented (consent v1)');
    expect(words('started')).toBe('Gave a goal and consented');
    expect(words('test_started', { instrument: 'values', retake: false })).toBe('Started the Values test');
    expect(words('test_started', { instrument: 'archetypes', retake: true })).toBe(
      'Started the Archetypes test again (a retake)',
    );
    expect(words('test_completed', { instrument: 'big-five' })).toBe('Finished the Personality (Big Five) test');
    expect(words('tests_completed')).toBe('Finished all four tests');
    expect(words('interview_done')).toBe('Finished the interview');
    expect(words('analysis_saved', { kind: 'personality' })).toBe('Got the personality analysis');
    expect(words('analysed')).toBe('Got all three analyses');
    expect(words('book_queued')).toBe('The brand book was queued to be written');
    expect(words('book_ready')).toBe('The brand book was ready');
    expect(words('book_edited')).toBe('Edited the brand book');
    expect(words('book_restored')).toBe('Restored an earlier version of the brand book');
    expect(words('book_exported', { format: 'pdf' })).toBe('Exported the brand book (PDF)');
    expect(words('book_exported')).toBe('Exported the brand book');
  });

  it('reads odd details as nothing, and a kind it doesn’t know in the database’s words', () => {
    expect(words('test_completed', { instrument: 7 })).toBe('Finished a test');
    expect(words('test_started', { retake: 'yes' })).toBe('Started a test');
    expect(words('analysis_saved', { kind: null })).toBe('Got an analysis');
    expect(words('coach_opened')).toBe('Coach opened');
  });
});
