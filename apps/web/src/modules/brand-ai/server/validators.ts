import 'server-only';
// The one place that chooses the schema of the brand book's sections and analyses for the gateway (#540). Until
// `modules/brand` (#539) merges with its block schema, it is the local copy in `domain/blocks.ts`; then it is brand's,
// imported here through brand's public surface, and the local copy goes.
import type { OutputValidators } from '../application/run-task';
import { type AnalysisContent, type Section, analysisSchema, isSectionKey, sectionSchema } from '../domain/blocks';
import { validatorOf } from '../domain/output';

export type { AnalysisContent, Block, Section } from '../domain/blocks';

const section = validatorOf(sectionSchema);
const analysis = validatorOf(analysisSchema);

/** The validators the gateway checks a section and an analysis with. */
export const BRAND_OUTPUT_VALIDATORS: OutputValidators<Section, AnalysisContent> = {
  /** Every section by the same schema; the runner sets its `key` to the one asked for first. */
  section: () => section,
  /** Every analysis by the same schema: its kind as `key`, a title and its blocks; the runner sets the key first. */
  analysis: () => analysis,
  /** One of the brand book's 20 sections. */
  isSectionKey,
};
