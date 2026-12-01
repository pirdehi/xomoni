import { describe, expect, it } from 'vitest';
import {
  BRAND_EVENT_KINDS,
  BRAND_STAGES,
  EVENT_STAGE,
  REPORTED_EVENT_KINDS,
  STAGE_LABELS,
  advanceStage,
  isBrandEventKind,
  isBrandStage,
  stageRank,
} from './stages';

describe('the stages', () => {
  it('are the eight of the contract, numbered 0 to 7', () => {
    expect(BRAND_STAGES).toEqual([
      'signed_up',
      'started',
      'testing',
      'tested',
      'interviewed',
      'analysed',
      'book_ready',
      'book_edited',
    ]);
    expect(BRAND_STAGES.map(stageRank)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('each have a label', () => {
    expect(Object.keys(STAGE_LABELS)).toEqual([...BRAND_STAGES]);
  });

  it('are told apart from anything else', () => {
    expect(isBrandStage('tested')).toBe(true);
    expect(isBrandStage('Tested')).toBe(false);
    expect(isBrandStage('done')).toBe(false);
    expect(isBrandStage(3)).toBe(false);
    expect(isBrandStage(null)).toBe(false);
  });
});

describe('the events', () => {
  it('are the database’s list, each with the stage it moves to or none', () => {
    expect(BRAND_EVENT_KINDS).toEqual([
      'signed_up',
      'started',
      'test_started',
      'test_completed',
      'tests_completed',
      'interview_done',
      'analysis_saved',
      'analysed',
      'book_queued',
      'book_ready',
      'book_edited',
      'book_restored',
      'book_exported',
    ]);
    expect(Object.keys(EVENT_STAGE)).toEqual([...BRAND_EVENT_KINDS]);
    for (const stage of Object.values(EVENT_STAGE)) if (stage !== null) expect(isBrandStage(stage)).toBe(true);
  });

  it('reach every stage', () => {
    const reached = new Set(Object.values(EVENT_STAGE));
    for (const stage of BRAND_STAGES) expect(reached.has(stage)).toBe(true);
  });

  it('that the website reports itself are few, and each a known event', () => {
    expect(REPORTED_EVENT_KINDS).toEqual(['signed_up', 'interview_done', 'book_exported']);
    for (const kind of REPORTED_EVENT_KINDS) expect(isBrandEventKind(kind)).toBe(true);
  });

  it('are told apart from anything else', () => {
    expect(isBrandEventKind('book_ready')).toBe(true);
    expect(isBrandEventKind('book_deleted')).toBe(false);
    expect(isBrandEventKind(undefined)).toBe(false);
  });
});

describe('advanceStage', () => {
  it('moves forward to the event’s stage', () => {
    expect(advanceStage('signed_up', 'started')).toBe('started');
    expect(advanceStage('started', 'test_started')).toBe('testing');
    expect(advanceStage('testing', 'tests_completed')).toBe('tested');
    expect(advanceStage('analysed', 'book_ready')).toBe('book_ready');
    expect(advanceStage('book_ready', 'book_exported')).toBe('book_edited');
  });

  it('may skip stages', () => {
    expect(advanceStage('signed_up', 'book_ready')).toBe('book_ready');
  });

  it('never moves back: a retake keeps "tested", a new sign-up event keeps the stage', () => {
    expect(advanceStage('tested', 'test_started')).toBe('tested');
    expect(advanceStage('book_edited', 'book_ready')).toBe('book_edited');
    expect(advanceStage('interviewed', 'signed_up')).toBe('interviewed');
  });

  it('doesn’t move for an event that only goes on the timeline', () => {
    expect(advanceStage('tested', 'analysis_saved')).toBe('tested');
    expect(advanceStage('analysed', 'book_queued')).toBe('analysed');
  });

  it('stays put for an event of the same stage', () => {
    expect(advanceStage('testing', 'test_completed')).toBe('testing');
  });
});
