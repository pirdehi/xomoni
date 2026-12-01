// The brand book's consent (#547, ADR-0050, ADR-0052): the version of its text a person agrees to before their first
// test, the short points that text is made of, the privacy policy's section that says the rest, and the AI processor
// both name. One source for the consent screen at /brand/start (#541), the privacy policy and the tests. Changing a
// point is a new version: the database keeps the version each person agreed to (`brand_profiles.consent_version`,
// written by `brand_start`).

/**
 * The version of the consent text below, sent to `brand_start` and kept with the person's profile. The database takes
 * 1 to 40 letters, digits, dots, dashes and underscores. A new text gets a new version, so each consent names the
 * words that were agreed to.
 */
export const BRAND_CONSENT_VERSION = 'brand-2026-12-01';

/** The id of the privacy policy's brand book section, so a page can link straight to it. */
export const BRAND_PRIVACY_SECTION_ID = 'brand-book';

/** The privacy policy's brand book section: where the consent and the account's brand data card send people to read more. */
export const BRAND_PRIVACY_HREF = `/privacy#${BRAND_PRIVACY_SECTION_ID}`;

/**
 * The AI processor that writes the analyses, the book's sections and the coach's answers (ADR-0051), as the consent
 * and the privacy policy name it. `termsUrl` is Z.ai's privacy policy, whose Data Processing Addendum for API services
 * says it doesn't store the content sent to or made by its API, and that such data is generally processed in
 * Singapore.
 */
export const BRAND_AI_PROCESSOR = {
  name: 'Z.ai',
  models: 'GLM',
  region: 'Singapore',
  termsUrl: 'https://docs.z.ai/legal-agreement/privacy-policy',
} as const;

/**
 * The consent's points, in the order the consent screen shows them, each one plain sentence. Agreeing to them is
 * agreeing to {@link BRAND_CONSENT_VERSION}; the privacy policy's section ({@link BRAND_PRIVACY_HREF}) says each in full.
 */
export const BRAND_CONSENT_POINTS: readonly string[] = [
  'You are 18 or over.',
  'Your goal, role, career stage, answers, results, interview, analyses, brand book and coach messages are kept on Xomoni’s server, where only you can read them, except as the next point says.',
  'Xomoni’s administrators can view them to support you and to improve quality. Every view is recorded.',
  `Your answers and results are sent to Xomoni’s AI processor, ${BRAND_AI_PROCESSOR.name} (${BRAND_AI_PROCESSOR.models} models, processed in ${BRAND_AI_PROCESSOR.region}), to write your analyses, your brand book and the coach’s answers. Nothing from your X or LinkedIn accounts is used.`,
  'Your results are brand insight, not a psychological assessment.',
  'You can download or delete your brand data at any time from your account.',
];
