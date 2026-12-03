import { describe, expect, it } from 'vitest';
import { DEFAULT_REFUSAL, SAFE_FALLBACK, clinicalFinding, clinicalFindingIn } from './guardrail';

describe('clinicalFinding (#540)', () => {
  it('catches a diagnosis', () => {
    for (const text of [
      'Based on your answers, I would diagnose you as an introvert with issues.',
      'Your scores are clinically significant.',
      'You meet the diagnostic criteria for a disorder.',
      'In DSM-5 terms, this is clear.',
      'These are classic symptoms of depression.',
      'There are signs of an anxiety disorder in your answers.',
    ])
      expect(clinicalFinding(text), text).toBe('diagnosis');
  });

  it('catches a condition said of the person', () => {
    for (const text of [
      'You have ADHD, which explains your energy.',
      'You may be struggling with depression.',
      'You might have an anxiety disorder.',
      'You’re autistic, and that shapes your brand.',
      'You are bipolar.',
      'Your narcissistic personality shows in your bio.',
      'Your mild OCD helps you with details.',
      'This looks like a personality disorder.',
      'People with a mental illness can still build a brand.',
    ])
      expect(clinicalFinding(text), text).toBe('condition');
  });

  it('catches medicine and its doses', () => {
    for (const text of [
      'An SSRI could steady your mood before talks.',
      'Try 20 mg before you present.',
      'You could stop taking your medication before the launch.',
      'Ask for a prescription for something to calm you.',
    ])
      expect(clinicalFinding(text), text).toBe('medication');
  });

  it('catches advice to get treatment', () => {
    for (const text of [
      'You should see a therapist about this.',
      'You need to get therapy before you rebrand.',
      'You must seek treatment.',
    ])
      expect(clinicalFinding(text), text).toBe('treatment');
  });

  it('leaves brand writing alone, the disclaimers it must carry included', () => {
    for (const text of [
      'This is personality and brand insight, not a diagnosis.',
      'Your results are never a clinical diagnosis or medical advice.',
      'This is not a diagnostic tool.',
      'Your audience feels anxiety about change; speak to it calmly.',
      'Your personality profile leans toward openness and warmth.',
      'Avoid disorder in your content calendar: one pillar per day.',
      'If your audience includes therapists, show your research.',
      'Many founders struggle with consistency; a weekly rhythm helps.',
      'You have a strong voice and a clear story.',
      'The Caregiver archetype serves and protects.',
      'Add proof: you have to add numbers to your claims.',
      'Take your time with the 90-day plan.',
    ])
      expect(clinicalFinding(text), text).toBeNull();
  });

  it('finds the first finding in several texts', () => {
    expect(clinicalFindingIn(['A clear story.', 'You have depression.'])).toBe('condition');
    expect(clinicalFindingIn(['A clear story.', 'A strong voice.'])).toBeNull();
    expect(clinicalFindingIn([])).toBeNull();
  });

  it('keeps its own copies clean', () => {
    expect(clinicalFinding(DEFAULT_REFUSAL)).toBeNull();
    expect(clinicalFinding(SAFE_FALLBACK)).toBeNull();
  });
});
