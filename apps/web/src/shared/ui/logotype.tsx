// The name Xomoni as its logotype, inside a line of text (ADR-0054, decision 3; #613, #623): the mark in its four
// colours stands for the X, then the letters "omoni" in the text's colour. For a title or a page's main heading; running
// text, labels, buttons and the small titles of cards, steps and dialogs keep the word (`docs/brand/README.md`).
import type { ReactNode } from 'react';
import css from './logotype.module.css';

/** The name the logotype draws. */
const NAME = 'Xomoni';

/**
 * The logotype in a line of text, its baseline on the line's, with the logotype's own proportions. Both parts are
 * pictures from `public` (the mark's colour file, and the letters as a mask in the text's colour), so no id in them can
 * meet another copy in the page; the word stays in the text, out of sight, for screen readers and copying.
 *
 * Its em is 0.9 of the text's, where its letters stand about as tall as a title's lowercase and the line grows no
 * taller. The mark is then 16 pixels tall, the brand's smallest, in text of 19 pixels: smaller text keeps the word.
 */
export function Logotype() {
  return (
    <span className={css.logotype} data-logotype="">
      <span className={css.mark} aria-hidden data-logotype-mark="" />
      <span className={css.letters} aria-hidden data-logotype-letters="" />
      <span className={css.name}>{NAME}</span>
    </span>
  );
}

/** `text` with each whole word Xomoni drawn as the {@link Logotype}. */
export function withLogotype(text: string): ReactNode[] {
  return text
    .split(new RegExp(`\\b(${NAME})\\b`))
    .filter((part) => part !== '')
    .map((part, i) => (part === NAME ? <Logotype key={i} /> : part));
}

/** Whether `word` is the name the logotype draws, so a heading can keep it out of its italic. */
export function isLogotypeName(word: string): boolean {
  return word === NAME;
}
