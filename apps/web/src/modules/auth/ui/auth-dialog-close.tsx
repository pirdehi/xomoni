'use client';
// The close button of a window's dialog (#605, #608), the same in both: a small glass circle at the window's top right,
// in the painting's ink. Over a page it goes back in the history (`auth-modal.tsx`). Over the painting, where an
// address was opened directly and there is no page to go back to, it is a link to the home page, and Escape follows it.
import { makeStyles } from '@fluentui/react-components';
import { Dismiss20Regular } from '@fluentui/react-icons';
import { useEffect } from 'react';
import { loadPage } from './navigation';

/** The painting's ink, for the close button: the same in light and dark (ADR-0053). */
const INK = '#10302a';

/** The close button's look, the same in both dialogs: placed at the top right of the window it closes. */
export const useCloseStyles = makeStyles({
  close: {
    position: 'absolute',
    top: '24px',
    right: '24px',
    zIndex: 2,
    display: 'grid',
    placeItems: 'center',
    boxSizing: 'border-box',
    width: '36px',
    height: '36px',
    padding: 0,
    border: '1px solid rgba(16, 48, 42, 0.22)',
    borderRadius: '50%',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    color: INK,
    cursor: 'pointer',
    ':hover': { backgroundColor: '#ffffff', border: '1px solid rgba(16, 48, 42, 0.5)' },
    ':focus-visible': { outline: `3px solid ${INK}`, outlineOffset: '2px' },
    '@media (max-width: 759px)': { top: '12px', right: '12px', backgroundColor: 'rgba(255, 255, 255, 0.8)' },
  },
});

/**
 * The close of the dialog over the painting (`AuthDialogPage`): a link to `href`, the home page, which loads it anew,
 * and Escape, anywhere on the page, follows it. A link, so it works before any script has run.
 */
export function AuthDialogClose({ href }: { href: string }) {
  const s = useCloseStyles();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      loadPage(href);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [href]);
  return (
    <a href={href} className={s.close} aria-label="Close" data-nav="reload">
      <Dismiss20Regular aria-hidden />
    </a>
  );
}
