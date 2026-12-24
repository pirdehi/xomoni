// The brand book's words (#543): making it, reading it, editing it, its versions and its print view. Plain and calm;
// what the brand AI writes is brand insight, never a diagnosis (ADR-0052), and every version is kept.

/** The note on every page of the book, and in the printed book. */
export const BOOK_NOT_A_DIAGNOSIS = 'Brand insight, not a diagnosis.';

/** The way on from the analyses, once all three are ready. */
export const GO_TO_BOOK = 'Go on to your brand book';

/** The book's page before the book is made. */
export const BOOK_INTRO =
  'Your brand book puts your tests, interview and analyses together in twenty sections: your story, your archetypes, your audience, your positioning, your voice, your bios, a 90-day plan and more. Xomoni’s brand AI writes it one section at a time, and every section is yours to edit.';

/** How the book is made, under the intro. */
export const BOOK_HOW =
  'It takes a few minutes. Each section is saved as soon as it is made, so you can close this page and come back: it goes on where it stopped.';

/** While the book is being made. */
export const BOOK_MAKING_LEAD =
  'Xomoni’s brand AI is writing your book one section at a time. Each section is saved as soon as it is made; you can close this page and come back, and it goes on where it stopped.';

/** What the page says of the day's brand AI requests, when it knows how many are left. */
export function callsLeftText(left: number, needed: number): string {
  if (left === 0)
    return 'You’ve used today’s brand AI requests. Come back tomorrow to make your book; nothing you’ve done is lost.';
  if (left < needed)
    return `Your book needs ${String(needed)} requests to Xomoni’s brand AI, and you have ${String(left)} left today. The rest is made tomorrow; every section made today is kept.`;
  return `Your book needs ${String(needed)} requests to Xomoni’s brand AI. You have ${String(left)} left today.`;
}

/** While a section is being made in another tab. */
export const WAITING_FOR_OTHER_TAB = 'Waiting for a section that is being made in another tab…';

/** Once all twenty sections are made, while they are put together. */
export const PUTTING_TOGETHER = 'Putting your brand book together…';

/** On the reader, when the book is made. */
export const BOOK_READER_LEAD =
  'Your personal brand book, in twenty sections. Edit any of it, keep every version, and print it or save it as a PDF.';

/** The editor's lead. */
export const EDITOR_LEAD =
  'Change any block, add new ones, move them or delete them. Saving keeps your changes as a new version; every earlier version is kept.';

/** The editor's note on the cover: the name and the title stay the person's own. */
export const COVER_PRIVATE =
  'Your book’s title and the name on its cover are never sent to Xomoni’s brand AI. The other sections are, when Xomoni, your brand agent, answers you, so keep your name to the cover.';

/** When the person leaves the editor with changes not saved. */
export const LEAVE_UNSAVED =
  'You have changes you haven’t saved. If you leave now, they are lost; your saved versions are kept.';

/** The versions page's lead. */
export const VERSIONS_LEAD =
  'Every version of your brand book is kept: the one Xomoni’s brand AI made, each one you saved, and each one you restored. Restoring an earlier version makes it a new version, so nothing is lost.';

/** What restoring does, in the dialog that asks first. */
export const RESTORE_EXPLAINED =
  'This version becomes your brand book again, as a new version. The version you have now is kept, with every other.';

/** The print view's lead, on screen only. */
export const PRINT_LEAD =
  'Download PDF opens your browser’s print dialog: choose Save as PDF as the destination. The book prints on A4 pages.';

/** Your brand book before it can be written (#760): the edition its outline shows. */
export const OUTLINE_EDITION = 'Free edition';

/** The outline's lead, under its title. */
export const OUTLINE_LEAD =
  'Your book fills in as you go. Finish the four steps below to get its first version: twenty sections, written for you.';

/** On the outline's empty cover. */
export const OUTLINE_COVER_NOTE = 'A book about you, made from your own answers. Its pages are still blank.';

/** Under the empty cover: what a section's mark means, and when the book is written. */
export const OUTLINE_HOW =
  'Each section shows the step it waits for. Xomoni’s brand AI writes them all once the four steps are done, and every section is yours to edit.';

/** How many of the book's sections are ready: `2 of 20 sections ready`. */
export function readyText(ready: number, total: number): string {
  return `${String(ready)} of ${String(total)} sections ready`;
}

/**
 * The Premium edition (#760), locked: what it adds, never its chapters' names, and that it is coming. Its button leads
 * to the pricing page until it can be bought.
 */
export const PREMIUM = {
  edition: 'Premium edition',
  title: 'There is more to your book',
  text: 'More chapters, written from the advanced level of your tests, and an action plan. You can read and fill them once you unlock Premium.',
  action: 'Unlock Premium',
  soon: 'Coming soon',
  terms: 'One purchase, valid six months.',
  locked: 'Premium chapters, locked until you unlock Premium',
} as const;
