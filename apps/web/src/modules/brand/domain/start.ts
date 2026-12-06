// Starting the brand book (#541): the person's goal, role and career stage, that they are 18 or over, and their consent
// to how their brand data is used, recorded with the version of the consent they read (`brand_start`, ADR-0050,
// ADR-0052). The limits are the database's own checks on `brand_profiles`. Pure.
import { z } from 'zod';
import { charCount } from './text';

/**
 * The version of the consent text the start page shows. `brand_start` records it with the time, and a person whose
 * recorded version is another one is asked to read and agree again before a test. Change it whenever the text changes.
 */
export const BRAND_CONSENT_VERSION = 'brand-2026-12-04';

/** The longest goal, in characters, as `brand_profiles.goal` allows. */
export const GOAL_MAX = 500;

/** The longest role, in characters, as `brand_profiles.role` allows. */
export const ROLE_MAX = 200;

/** The stages of a career a person chooses from; each is stored as written, within `career_stage`'s 100 characters. */
export const CAREER_STAGES = [
  'Studying or just starting',
  'Early career',
  'Mid-career',
  'Senior or expert',
  'Founder or executive',
  'Changing careers',
] as const;

/** One of {@link CAREER_STAGES}. */
export type CareerStage = (typeof CAREER_STAGES)[number];

/** The start form's fields. */
export type StartField = 'goal' | 'role' | 'careerStage' | 'adult' | 'consent';

/** What the start form records, checked and trimmed. The age and the consent are true by then. */
export interface StartInput {
  readonly goal: string;
  readonly role: string;
  readonly careerStage: CareerStage;
}

/** What a person sees when a field is wrong. */
export const START_PROBLEMS: Readonly<Record<StartField, string>> = {
  goal: `Say what you want your brand to do for you, in at most ${GOAL_MAX} characters.`,
  role: `Say what you do, in at most ${ROLE_MAX} characters.`,
  careerStage: 'Choose where you are in your career.',
  adult: 'The brand book is for people 18 or over.',
  consent: 'Agree to how your brand data is used to go on.',
};

/** Checking the start form: what it records, or each wrong field with its message. */
export type StartCheck =
  | { readonly ok: true; readonly input: StartInput }
  | { readonly ok: false; readonly fields: Partial<Record<StartField, string>> };

const text = (max: number) =>
  z
    .string()
    .transform((value) => value.trim())
    .refine((value) => value !== '' && charCount(value) <= max);

/** A checkbox as a form sends it: `on` (or `true`) when ticked, missing otherwise. */
const ticked = z.union([z.literal('on'), z.literal('true'), z.literal(true)]);

const startSchema = z.object({
  goal: text(GOAL_MAX),
  role: text(ROLE_MAX),
  careerStage: z.enum(CAREER_STAGES),
  adult: ticked,
  consent: ticked,
});

/**
 * Checks the start form's fields, as a form or a request sends them (anything may be missing or of the wrong type). The
 * goal and the role are trimmed; the career stage must be one of {@link CAREER_STAGES}; the age and the consent must be
 * ticked. Unknown fields are ignored.
 */
export function readStart(fields: Readonly<Record<string, unknown>>): StartCheck {
  const result = startSchema.safeParse(fields);
  if (result.success)
    return {
      ok: true,
      input: { goal: result.data.goal, role: result.data.role, careerStage: result.data.careerStage },
    };
  const wrong: Partial<Record<StartField, string>> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as StartField;
    wrong[field] = START_PROBLEMS[field];
  }
  return { ok: false, fields: wrong };
}

/** A person's brand profile, as `brand_profiles` holds it; a person who never started has none. */
export interface BrandProfile {
  readonly goal: string | null;
  readonly role: string | null;
  readonly careerStage: string | null;
  /** One of the journey's stages (`stages.ts`). */
  readonly stage: string;
  /** When they agreed, or null before. */
  readonly consentAt: string | null;
  /** The version of the consent they agreed to, or null before. */
  readonly consentVersion: string | null;
}

/** Whether `profile` agreed to the consent the start page shows now: only then may its tests begin. */
export function hasCurrentConsent(profile: BrandProfile | null): boolean {
  return profile !== null && profile.consentAt !== null && profile.consentVersion === BRAND_CONSENT_VERSION;
}
