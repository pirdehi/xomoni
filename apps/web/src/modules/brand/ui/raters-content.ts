// The words of other people's view (#619, ADR-0061): the person's page and the rater's. The rater form's own words are
// the form's, seeded privately; these are the frame around it.

/** The tests page's card that leads to the person's raters (#619). */
export const RATERS_ENTRY =
  'Ask 3 to 10 people who know your work how they see you, by a personal link they answer on their phone. You only ' +
  'ever see their answers pooled, once three have answered.';

/** The person's page's title. */
export const RATERS_TITLE = 'Other people’s view';

/** What the person's page is for, and the one rule that protects the raters. */
export const RATERS_LEAD =
  'Ask 3 to 10 people who know your work how they see you. Each gets a personal link and answers on their phone in ' +
  'about ten minutes, with no account. You never see what one person said: nothing is shown until three have ' +
  'answered, and then only pooled.';

/** How the raters are protected, as the person's page tells them before they invite anyone. */
export const RATER_PROTECTIONS: readonly string[] = [
  'Nothing they say is shown to you until at least three people have answered.',
  'Answers are pooled. A group (such as clients) is shown on its own only with three or more people in it.',
  'Written comments come in a random order, with no dates and no names.',
  'You see whether a link was answered, never what its answer was or when it came.',
  'Each person can withdraw their answers at any time with the same link.',
  'Their answers are used only for your brand report, never to train AI, and never for hiring, pay or credit decisions.',
];

/** Said once links are made: they can't be shown again. */
export const COPY_NOW =
  'Copy each link now and send it yourself, by message or email. Xomoni keeps only a fingerprint of each link, so it ' +
  'can’t show it again. If you lose one, revoke it and make a new one.';

/** The first card's title before any link is made, in place of a count of answers and four empty states. */
export const NO_LINKS_TITLE = 'No links yet';

/** What to do first, before any link is made. */
export const NO_LINKS_YET =
  'You haven’t made a link yet. Start with three below and send each one yourself: nothing is shown until three ' +
  'people have answered, and then only pooled.';

/** Said while fewer than three answered. */
export const UNDER_MINIMUM =
  'Nothing is shown until three people have answered. Their view then goes, pooled, into your perception report.';

/** Said once three or more answered. */
export const RELEASED = 'Enough people answered. Their view, pooled, goes into your perception report.';

/** Said when the form isn't seeded yet. */
export const NOT_READY = 'Inviting others isn’t open yet. Come back a little later.';

/** Said when no more links can be made now. */
export const NO_LINKS_LEFT =
  'You have 10 links waiting or answered, the most at a time. Revoke one that wasn’t answered to make another.';

/** The rater page's note under the form: who sees what. */
export const RATER_FOOTNOTE =
  'Xomoni is a brand service. This form is a self-reflection tool for the person who invited you, not a psychological ' +
  'assessment, and must not be used for hiring, promotion, pay or credit decisions.';

/** Said after a rater sent their answers, under the form's own thanks. */
export const SENT_WITHDRAW =
  'Changed your mind? You can withdraw your answers at any time with this same link: they are then deleted.';

/** Said once a rater withdrew or declined. */
export const WITHDRAWN = 'Done. Any answers sent with this link are deleted, and the link is closed for good.';

/** A link that was answered, opened again. */
export const ANSWERED_BEFORE =
  'This link was answered. For privacy, answers are never shown again here, to you or to anyone else holding the link.';

/** A closed link. */
export const CLOSED_LINK =
  'This link is closed: it expired, or was withdrawn or revoked. If you meant to answer, ask the person who sent it for ' +
  'a new one.';
