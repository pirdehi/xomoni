// A title as the home page's hero writes its questions (ADR-0058): the last word in the hero's italic, over its orange
// squiggle, and the name Xomoni as its logotype (ADR-0054, #613; `shared/ui/logotype.tsx`). Only the words: each painted
// frame (`sky-auth.tsx`, `auth-window.tsx`) puts them in its own heading.
import { isLogotypeName, withLogotype } from '@/shared/ui/logotype';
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
 * `title`'s words for a painted heading: the name Xomoni as its logotype (#613), and the last word in italic over the
 * squiggle. The logotype is never slanted or underlined, so a title that ends with the name has no italic word, and a
 * title of one word stays plain. The text is `title` exactly, so the heading's name is too: the italic and the
 * logotype are only a look.
 */
export function PaintedTitle({ title }: { title: string }) {
  const cut = title.lastIndexOf(' ');
  const last = title.slice(cut + 1);
  if (cut < 0 || isLogotypeName(last)) return withLogotype(title);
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
