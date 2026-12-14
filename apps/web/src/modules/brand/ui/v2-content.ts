// The five tests' words on their pages (#617), in one place: the levels, the privacy note under a private prompt, the
// way on to the advanced level (open to everyone until the payment task, #620: no price, no paywall), the sources'
// heading, a part's heading when it has no title, and what the page says about answers left or refused. The support
// card's words are the domain's (`domain/support.ts`, #622). And what a report says while the brand AI writes its words
// (#636), and when it couldn't.

/** The words of the five tests' pages. */
export const V2_WORDS = {
  overviewTitle: 'Your five brand tests',
  overviewLead:
    'Each test has a free basic level. The advanced level goes deeper and continues where basic stopped, so nothing is asked twice. Every answer is saved as you give it: stop any time and pick up on any device.',
  level: { basic: 'Basic', advanced: 'Advanced' },
  privateNote: 'Private: kept for you, and left out of your reports unless you choose to share it.',
  basicDone: 'Basic level done',
  advancedDone: 'Advanced level done',
  doneLead: 'Your answers are saved, and your results are ready.',
  seeResults: 'See your results',
  continueAdvanced: 'Continue to advanced',
  advancedLead:
    'The advanced level goes deeper and continues where basic stopped, so nothing you answered is asked again:',
  sourcesTitle: 'Scientific and research sources',
  /** A report while the brand AI writes its words, when it couldn't, and the way to ask again (#636). */
  narrativeWriting: 'Xomoni’s brand AI is putting your report into words. Your scores are all here already.',
  narrativeFallback:
    'Your report shows from your scores alone this time: the brand AI couldn’t put it into words just now.',
  narrativeRetry: 'Try the words again',
  sampleNote: 'Sample for review: synthetic questions, and nothing you answer here is saved.',
  /** A part's heading when the test gives it no title, by its kind: never the test's title again. */
  partTitle: {
    likert: 'Statements',
    choice: 'Choices',
    'forced-choice': 'Most and least like you',
    cards: 'Cards',
    sliders: 'Between two ends',
    written: 'In your own words',
  },
  nextTest: 'Next test:',
  backToTests: 'Back to your tests',
  notSavedYet: 'Your last answers aren’t saved yet. Try again in a moment.',
  /** Answers the server refused, which stay marked under their questions until they are changed. */
  refused: (count: number) =>
    count === 1
      ? 'One answer isn’t saved: it doesn’t fit its question. Change it to save it.'
      : `${String(count)} answers aren’t saved: they don’t fit their questions. Change them to save them.`,
  andMore: (count: number) => `and ${String(count)} more`,
} as const;
