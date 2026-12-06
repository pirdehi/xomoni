// A title as the home page's hero writes its questions (ADR-0058): the last word in the hero's italic, over its orange
// squiggle, and the name Xomoni as its logotype (ADR-0054, #613). Only the words: each painted frame (`sky-auth.tsx`,
// `auth-window.tsx`) puts them in its own heading.
import type { ReactNode } from 'react';
import css from './painted-title.module.css';

/** The name a painted title shows as the logotype, never as a word. */
const BRAND_NAME = 'Xomoni';

/** The squiggle under the title's last word, as under the hero's first question. */
function Squiggle() {
  return (
    <svg className={css.squiggle} viewBox="0 0 400 22" preserveAspectRatio="none" focusable="false" aria-hidden>
      <path
        d="M6 12 C 40 2, 70 22, 104 12 S 168 2, 202 12 S 266 22, 300 12 S 364 2, 394 12"
        fill="none"
        stroke="#e8622c"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * The name as its logotype, in a line of the title (ADR-0054, decision 3): the mark in its four colours stands for the
 * X, then the letters *omoni* in the title's ink, with the logotype's own proportions, its baseline on the title's.
 * Both are pictures from `public` (the mark's colour file, and the letters as a mask), so no id in them can meet
 * another copy in the page. The name stays in the text, hidden from sight, for screen readers and copying.
 */
function Logotype() {
  return (
    <span className={css.logotype} data-logotype="">
      <span className={css.mark} aria-hidden data-logotype-mark="" />
      <span className={css.letters} aria-hidden data-logotype-letters="" />
      <span className={css.name}>{BRAND_NAME}</span>
    </span>
  );
}

/** `text` with each whole word {@link BRAND_NAME} drawn as the logotype. */
function withLogotype(text: string): ReactNode[] {
  return text
    .split(new RegExp(`\\b(${BRAND_NAME})\\b`))
    .filter((part) => part !== '')
    .map((part, i) => (part === BRAND_NAME ? <Logotype key={i} /> : part));
}

/**
 * `title`'s words for a painted heading: the name Xomoni as its logotype (#613), and the last word in italic over the
 * squiggle. The logotype is never slanted or underlined, so a title that ends with the name has no italic word, and a
 * title of one word stays plain. The text is `title` exactly, so the heading's name is too: the italic and the
 * logotype are only a look.
 */
export function PaintedTitle({ title }: { title: string }) {
  const cut = title.lastIndexOf(' ');
  const last = title.slice(cut + 1);
  if (cut < 0 || last === BRAND_NAME) return withLogotype(title);
  return (
    <>
      {withLogotype(title.slice(0, cut + 1))}
      <span className={css.accent} data-accent="">
        <em>{last}</em>
        <Squiggle />
      </span>
    </>
  );
}
