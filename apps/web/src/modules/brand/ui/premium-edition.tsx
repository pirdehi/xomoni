// The Premium edition of the brand book (#760), locked: what it adds, never its chapters' names (the founder's choice
// of 2026-12-18: nothing of it shows until it is bought), and a way to the pricing page, which says it is coming. Shown
// under the book's outline, and under the book while it is made and once it is read. In Sky material (ADR-0064).
import NextLink from 'next/link';
import { PREMIUM } from './book-content';
import s from './book-outline.module.css';

/** Where *Unlock Premium* leads until Premium can be bought: the plans. */
export const PREMIUM_HREF = '/pricing';

/** The widths of the locked chapters' grey lines: bars, never words, so nothing of a chapter can be read. */
const LOCKED_LINES = ['72%', '56%', '80%', '48%'] as const;

/** A closed padlock, a picture beside words that say the same. */
function Lock({ className }: { className?: string }) {
  return (
    <svg className={className} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="5" y="11" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** The Premium edition, locked, with *Unlock Premium*, coming soon. */
export function PremiumEdition() {
  return (
    <section className={s.premium} aria-labelledby="premium-edition-title">
      <div className={s.premiumBody}>
        <p className={s.premiumEdition}>
          <Lock />
          {PREMIUM.edition}
        </p>
        <h2 id="premium-edition-title" className={s.premiumTitle}>
          {PREMIUM.title}
        </h2>
        <p className={s.premiumText}>{PREMIUM.text}</p>
        <div className={s.premiumActions}>
          <NextLink href={PREMIUM_HREF} className={s.premiumAction}>
            {PREMIUM.action}
            <span className={s.premiumSoon}>{PREMIUM.soon}</span>
          </NextLink>
          <span className={s.premiumTerms}>{PREMIUM.terms}</span>
        </div>
      </div>
      <div className={s.lockedChapters} role="img" aria-label={PREMIUM.locked}>
        {LOCKED_LINES.map((width) => (
          <div key={width} className={s.lockedChapter}>
            <Lock className={s.lockedIcon} />
            <span className={s.lockedLine} style={{ width }} />
          </div>
        ))}
      </div>
    </section>
  );
}
