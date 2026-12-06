// What the brand book's privacy texts share (#547, ADR-0050, ADR-0051): the id of the privacy policy's brand book
// section, which the consent at /brand/start and the account page link to (`BRAND_ROUTES.privacy`), and the AI
// processor that section, the consent and the terms name. The consent's version and points are the start page's
// (`start.ts`, `ui/content.ts`, #541). Pure.

/** The id of the privacy policy's brand book section: `/privacy#brand-book`. */
export const BRAND_PRIVACY_SECTION_ID = 'brand-book';

/**
 * The AI processor that writes the analyses, the book's sections and the coach's answers (ADR-0051), as the privacy
 * policy and the consent name it. `termsUrl` is Z.ai's privacy policy, whose Data Processing Addendum for API services
 * says it doesn't store the content sent to or made by its API, and that such data is generally processed in
 * Singapore.
 */
export const BRAND_AI_PROCESSOR = {
  name: 'Z.ai',
  models: 'GLM',
  region: 'Singapore',
  termsUrl: 'https://docs.z.ai/legal-agreement/privacy-policy',
} as const;
