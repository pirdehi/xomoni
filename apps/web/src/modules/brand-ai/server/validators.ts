import 'server-only';
// The one place that chooses the schemas the gateway checks the brand book's sections and analyses with (#540): the
// brand module's own content model (`modules/brand`, #539), through its public surface, so there is one copy of the
// blocks and the section keys. An analysis is the same blocks under its kind and a title. A section must also meet
// its brief: the visual one holds one palette of four to six colours and one typography block (#566), so the model is
// asked again, with what it missed, rather than a book stored without its colours or fonts. A report's narrative
// (#636) is held to the brand module's grounding checks against the facts it was written from.
import type { z } from 'zod';
import {
  type BookSection,
  type ReportNarrative,
  analysisContentSchema,
  checkNarrativeInput,
  isBookSectionKey,
  parseSection,
  sectionBriefProblems,
} from '@/modules/brand/server/content';
import type { OutputValidators } from '../application/run-task';
import { validatorOf } from '../domain/output';

export type { Block, ReportNarrative } from '@/modules/brand/server/content';

/** One section of the brand book, as the brand module defines it. */
export type Section = BookSection;

/**
 * One analysis (#538's output): its kind as `key`, a title and one to 40 of the brand book's blocks, by the brand
 * module's own schema (#542), as `brand_analyses.content` keeps it.
 */
export type AnalysisContent = z.infer<typeof analysisContentSchema>;

/** At most this many problems are named, and a problem is at most this long, as `describeIssues` keeps them. */
const MAX_PROBLEMS = 8;
const MAX_PROBLEM = 600;

const analysis = validatorOf(analysisContentSchema);

/** The validators the gateway checks a section, an analysis and a report's narrative with, and the book's section keys. */
export const BRAND_OUTPUT_VALIDATORS: OutputValidators<Section, AnalysisContent, ReportNarrative> = {
  /**
   * A section by the brand module's `parseSection`, which also checks that it is the section asked for, then by its
   * brief (`sectionBriefProblems`).
   */
  section: (key) => (value) => {
    if (!isBookSectionKey(key)) return { ok: false, problem: `no section "${key}"` };
    const checked = parseSection(value, key);
    const problems = checked.ok ? sectionBriefProblems(checked.value) : checked.problems;
    return checked.ok && problems.length === 0
      ? checked
      : { ok: false, problem: problems.slice(0, MAX_PROBLEMS).join('; ').slice(0, MAX_PROBLEM) };
  },
  /** Every analysis by the same schema: its kind as `key`, a title and its blocks; the runner sets the key first. */
  analysis: () => analysis,
  /** One of the brand book's 20 sections. */
  isSectionKey: isBookSectionKey,
  /**
   * A report's narrative (#636) by the brand module's own grounding checks against the facts it was asked from
   * (`data.report`), its first problems named on the retry.
   */
  report: (data) => (value) => {
    const checked = checkNarrativeInput(value, data.report);
    return checked.ok
      ? checked
      : { ok: false, problem: checked.problems.slice(0, MAX_PROBLEMS).join('; ').slice(0, MAX_PROBLEM) };
  },
};
