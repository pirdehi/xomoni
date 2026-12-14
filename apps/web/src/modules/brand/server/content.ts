import 'server-only';
// The brand book's content model, for other modules' servers (#540): the brand AI gateway checks every section and
// analysis the model writes against the same schema the book stores, so there is one copy of it (`domain/blocks.ts`,
// `domain/book.ts`, `domain/text.ts`, and an analysis's in `domain/analyses.ts`, #542), and what the brand AI's visual
// section must hold, its palette and its two fonts (`domain/visual.ts`, #566), and the checks a report's narrative
// must pass against its facts (`domain/report-narrative-v2.ts`, #636). Modules reach another module only through its
// `server/` or `ui/`.

export { BLOCK_LIMITS, type Block, type BookSection, blockSchema, parseSection } from '../domain/blocks';
export { BOOK_SECTION_KEYS, type BookSectionKey, isBookSectionKey } from '../domain/book';
export { issueLines, plainText } from '../domain/text';
export { analysisContentSchema } from '../domain/analyses';
export { sectionBriefProblems } from '../domain/visual';
export { type ReportNarrative, checkNarrativeInput } from '../domain/report-narrative-v2';
