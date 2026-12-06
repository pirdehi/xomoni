// A title as the home page's hero writes its questions (ADR-0058): the last word in the hero's italic, over its orange
// squiggle. Only the words: each painted frame (`sky-auth.tsx`, `auth-window.tsx`) puts them in its own heading.
import css from './painted-title.module.css';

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
 * `title`'s words for a painted heading: its last word in italic over the squiggle; a title of one word stays plain.
 * The text is `title` exactly, so the heading's name is too: the italic is only a look.
 */
export function PaintedTitle({ title }: { title: string }) {
  const cut = title.lastIndexOf(' ');
  if (cut < 0) return title;
  return (
    <>
      {title.slice(0, cut + 1)}
      <span className={css.accent} data-accent="">
        <em>{title.slice(cut + 1)}</em>
        <Squiggle />
      </span>
    </>
  );
}
