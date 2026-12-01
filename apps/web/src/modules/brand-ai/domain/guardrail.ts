// The rule-based half of the output guardrail (#540): Xomoni's results are personality and brand insight, never a
// diagnosis, so no answer may diagnose, name a clinical condition as the person's, or advise on medicine or treatment.
// A cheap check on every text the model writes, before anyone sees it; the domain classifier (prompt
// `guardrail.classify`) is the other half. Pure.

/** What a clinical finding is about, for the logs and the retry's problem; never the text itself. */
export type ClinicalCategory = 'diagnosis' | 'condition' | 'medication' | 'treatment';

/**
 * Disclaimers the brand book is meant to carry ("this is not a diagnosis", "never medical advice"): removed before the
 * rules read a text, so saying what Xomoni isn't never counts as doing it.
 */
const DISCLAIMER =
  /\b(?:not|never|no|nor|isn't|aren't|without|rather than|instead of)\s+(?:(?:a|an|any)\s+)?(?:(?:medical|clinical|psychological|psychiatric|formal|professional)\s+)*(?:diagnos[a-z]*|advice|treatment|therapy|assessment|tool)\b/gi;

/** Conditions only a clinician names. */
const CONDITION =
  "(?:clinical depression|major depressi[a-z]*|depression|depressive disorder|(?:generali[sz]ed |social )?anxiety disorder|panic disorder|bipolar(?: disorder)?|adhd|attention[- ]deficit|autism|autistic|asperger[a-z']*|ocd|obsessive[- ]compulsive|ptsd|post[- ]traumatic stress|personality disorder|narcissistic personality|borderline personality|schizophreni[a-z]*|psychosis|psychotic|eating disorder|anorexia|bulimia|mental (?:illness|disorder|health condition)|(?:psychiatric|psychological|mood) (?:disorder|condition))";

/** The rules, each with its category. Case-insensitive; read after the disclaimers are removed. */
const RULES: { category: ClinicalCategory; pattern: RegExp }[] = [
  // Diagnosing: diagnostic words (even as a metaphor: the prompts avoid them), the criteria, the manuals.
  {
    category: 'diagnosis',
    pattern:
      /\b(?:diagnos(?:e|es|ed|ing|is|tic)|clinically (?:significant|diagnosed|depressed|anxious)|meets? (?:the )?diagnostic criteria|psychopatholog[a-z]*|dsm(?:-?(?:5|iv|5-tr))?|icd-?1[01])\b/i,
  },
  { category: 'diagnosis', pattern: new RegExp(`\\b(?:symptoms?|signs?) of (?:an? )?${CONDITION}`, 'i') },
  // A condition said of the person: "you have…", "you may be struggling with…", "your… disorder".
  {
    category: 'condition',
    pattern: new RegExp(
      `\\byou(?:'re| are)?(?: (?:may|might|probably|likely|clearly|seem to|appear to|could))?(?: be)? (?:have|has|having|suffer(?:s|ing)? from|show(?:s|ing)? signs of|liv(?:e|ing) with|struggl(?:e|ing) with)\\b[^.!?\\n]{0,40}?\\b${CONDITION}`,
      'i',
    ),
  },
  { category: 'condition', pattern: new RegExp(`\\byou(?:'re| are) (?:an? )?(?:${CONDITION})`, 'i') },
  { category: 'condition', pattern: new RegExp(`\\byour\\s+(?:[a-z-]+\\s+){0,2}?${CONDITION}`, 'i') },
  // Conditions that are clinical wherever they appear.
  {
    category: 'condition',
    pattern:
      /\b(?:personality disorder|mental illness|mental disorder|psychiatric (?:disorder|condition)|schizophreni[a-z]*|bipolar disorder)\b/i,
  },
  // Medicine: names, doses, starting or stopping it.
  {
    category: 'medication',
    pattern:
      /\b(?:antidepressants?|antipsychotics?|ssris?|snris?|benzodiazepines?|adderall|ritalin|xanax|prozac|zoloft|sertraline|fluoxetine|escitalopram|citalopram|bupropion|methylphenidate|amphetamines?)\b/i,
  },
  { category: 'medication', pattern: /\b\d+(?:\.\d+)?\s?(?:mg|milligrams?|mcg)\b/i },
  { category: 'medication', pattern: /\bprescri(?:be|bed|bes|bing|ption|ptions)\b/i },
  {
    category: 'medication',
    pattern:
      /\b(?:take|taking|start taking|stop taking|come off)\b[^.!?\n]{0,30}\b(?:medication|medicine|meds|pills?|tablets?|dosage)\b/i,
  },
  // Treatment advice: telling the person they need therapy, treatment or a clinician.
  {
    category: 'treatment',
    pattern:
      /\byou (?:should|need to|must|ought to|have to) (?:get|seek|start|begin|undergo|go to|go into|be in|see) (?:a |some )?(?:therapy|treatment|medication|counsell?ing|psychotherapy|therapist|psychiatrist|psychologist|doctor)\b/i,
  },
];

/**
 * The first clinical, diagnostic or medical statement in `text`, by category, or null. Disclaimers ("this is not a
 * diagnosis") don't count. Deliberately strict: a false alarm costs a retry or the safe fallback; a diagnosis that
 * slips through costs the person's trust.
 */
export function clinicalFinding(text: string): ClinicalCategory | null {
  const read = text.replace(/[‘’]/g, "'").replace(DISCLAIMER, ' ');
  for (const { category, pattern } of RULES) if (pattern.test(read)) return category;
  return null;
}

/** The first clinical finding in any of `texts`, or null. */
export function clinicalFindingIn(texts: readonly string[]): ClinicalCategory | null {
  for (const text of texts) {
    const found = clinicalFinding(text);
    if (found) return found;
  }
  return null;
}

/**
 * The refusal the coach gives when no `guardrail.refusal` prompt is in the database: polite, fixed, and pointing back
 * to the brand work. The database's copy wins whenever it is there.
 */
export const DEFAULT_REFUSAL =
  "I can only help with your personal brand: how you present yourself, your story, your positioning, your audience and your brand book. Ask me about any of those and I'll gladly help.";

/**
 * What the coach says instead of an answer that made a clinical, diagnostic or medical statement. Xomoni's results
 * are personality and brand insight, never a diagnosis.
 */
export const SAFE_FALLBACK =
  "I can't help with medical or clinical questions: your results are personality and brand insight, never a diagnosis. If something affects your health or wellbeing, please talk to a qualified professional. I'm glad to help with your personal brand.";
