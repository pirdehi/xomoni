import 'server-only';
// The one place that chooses the schemas the gateway checks the brand book's sections and analyses with (#540): the
// brand module's own content model (`modules/brand`, #539), through its public surface, so there is one copy of the
// blocks and the section keys. An analysis is the same blocks under its kind and a title.
import { z } from 'zod';
import {
  BLOCK_LIMITS,
  type BookSection,
  blockSchema,
  isBookSectionKey,
  parseSection,
  plainText,
} from '@/modules/brand/server/content';
import type { OutputValidators } from '../application/run-task';
import { validatorOf } from '../domain/output';
import { ANALYSIS_KINDS } from '../domain/tasks';

export type { Block } from '@/modules/brand/server/content';

/** One section of the brand book, as the brand module defines it. */
export type Section = BookSection;

/** The longest analysis title, as long as a section's. */
const TITLE_LENGTH = 200;

/** One analysis (#538's output): its kind as `key`, a title and one to 40 of the brand book's blocks. */
const analysisSchema = z.strictObject({
  key: z.enum(ANALYSIS_KINDS),
  title: plainText(TITLE_LENGTH),
  blocks: z.array(blockSchema).min(1).max(BLOCK_LIMITS.blocksPerSection),
});

/** One analysis's content, as `brand_analyses.content` keeps it. */
export type AnalysisContent = z.infer<typeof analysisSchema>;

/** At most this many problems are named, and a problem is at most this long, as `describeIssues` keeps them. */
const MAX_PROBLEMS = 8;
const MAX_PROBLEM = 600;

const analysis = validatorOf(analysisSchema);

/** The validators the gateway checks a section and an analysis with, and the book's section keys. */
export const BRAND_OUTPUT_VALIDATORS: OutputValidators<Section, AnalysisContent> = {
  /** A section by the brand module's `parseSection`, which also checks that it is the section asked for. */
  section: (key) => (value) => {
    if (!isBookSectionKey(key)) return { ok: false, problem: `no section "${key}"` };
    const checked = parseSection(value, key);
    return checked.ok
      ? checked
      : { ok: false, problem: checked.problems.slice(0, MAX_PROBLEMS).join('; ').slice(0, MAX_PROBLEM) };
  },
  /** Every analysis by the same schema: its kind as `key`, a title and its blocks; the runner sets the key first. */
  analysis: () => analysis,
  /** One of the brand book's 20 sections. */
  isSectionKey: isBookSectionKey,
};
