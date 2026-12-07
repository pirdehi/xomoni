// The five tests' words on their pages (#617), in one place: the levels, the privacy note under a private prompt, the
// advanced level's locked preview (a neutral call to action, never a price: #620 sets the price in configuration), the
// support card after a low mood, and the sources' heading.

/** The words of the five tests' pages. */
export const V2_WORDS = {
  overviewTitle: 'Your five brand tests',
  overviewLead:
    'Each test has a free basic level. The advanced level goes deeper and continues where basic stopped, so nothing is asked twice. Every answer is saved as you give it: stop any time and pick up on any device.',
  level: { basic: 'Basic', advanced: 'Advanced' },
  privateNote: 'Private: kept for you, and left out of your reports unless you choose to share it.',
  basicDone: 'Basic level done',
  advancedDone: 'Advanced level done',
  doneLead: 'Your answers are saved. Your report is on its way in a coming update.',
  continueAdvanced: 'Continue to advanced',
  lockedTitle: 'Advanced level',
  lockedLead: 'Goes deeper and continues where basic stopped, so nothing you answered is asked again.',
  lockedCta: 'Available with Advanced',
  lockedNote: 'The advanced level opens with Xomoni’s paid plan for the brand tests, coming soon.',
  expiredNote: 'Your Advanced access has ended. Renewing it opens the advanced level again.',
  sourcesTitle: 'Scientific and research sources',
  supportTitle: 'Take a moment',
  supportText:
    'Thoughts like these can stir things up. That’s normal. If you’re finding things hard, talking to someone can help. You can stop here; everything you’ve written is kept.',
  supportLink: 'Find a helpline near you',
  supportUrl: 'https://findahelpline.com',
  sampleNote: 'Sample for review: synthetic questions, and nothing you answer here is saved.',
} as const;
