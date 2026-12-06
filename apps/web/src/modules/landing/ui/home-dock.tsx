'use client';
// The home page's dock on a phone (the redesign of 2026-12-05): its one call to action fixed at the bottom of the
// screen, under the thumb, all the way down the long page. It steps aside while a call to action of the page itself is
// on screen (any element marked `data-dock-hide`: the hero's buttons and the last section's), so the same button is
// never shown twice, and while the site's footer is, so it never covers the footer's links. Wider screens never show it (`home-story.module.css`).
import { useEffect, useState } from 'react';
import type { Action } from './actions';
import css from './home-story.module.css';

/**
 * The dock, with `action` (the hero's way in). Hidden until the browser has measured what is on screen, then shown
 * whenever no `data-dock-hide` element is in view. Without IntersectionObserver it stays hidden: the page's own
 * buttons are always there.
 */
export function HomeDock({ action }: { action: Action }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const visible = new Set<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      setShown(visible.size === 0);
    });
    for (const target of document.querySelectorAll('[data-dock-hide], footer')) observer.observe(target);
    return () => observer.disconnect();
  }, []);
  return (
    <div className={css.dock} data-shown={shown ? '' : undefined} aria-hidden={!shown} inert={!shown}>
      <a href={action.href} className={`${css.pill} ${css.pillPrimary} ${css.dockButton}`}>
        {action.label}
        <span className={css.arrow} aria-hidden>
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            focusable="false"
          >
            <path d="M3 8h10M9 4l4 4-4 4" />
          </svg>
        </span>
      </a>
    </div>
  );
}
