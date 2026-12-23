'use client';
// The dashboard Overview's card for the brand book (#544), while the brand book is on and until it is ready: *Get your
// brand book* for a person who never started, their next step for one on their way. It leads to the brand roadmap
// (#565), where every step and the next one are. In the dashboard's card style, on Fluent UI (ADR-0019).
import { makeStyles, tokens, typographyStyles } from '@fluentui/react-components';
import { BookStar20Regular } from '@fluentui/react-icons';
import { ButtonLink } from '@/shared/ui/links';
import type { BrandCard } from '../domain/journey';
import { BRAND_ROUTES } from '../domain/routes';
import { CARD_LEAD, CARD_LEAD_FIVE, CARD_NEXT } from './content';

const useStyles = makeStyles({
  card: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: tokens.spacingHorizontalL,
    boxSizing: 'border-box',
    padding: tokens.spacingHorizontalXL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
    borderRadius: tokens.borderRadius2XLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  icon: {
    display: 'grid',
    placeItems: 'center',
    flexShrink: 0,
    width: '40px',
    height: '40px',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorBrandBackground2,
    color: tokens.colorBrandForeground1,
  },
  body: { flex: '1 1 240px', minWidth: 0 },
  title: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  text: {
    margin: `${tokens.spacingVerticalXXS} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
});

/** The card: what the brand book is, or the person's next step, and the way to the brand roadmap (#565). */
export function BrandBookCard({ card }: { card: BrandCard }) {
  const s = useStyles();
  return (
    <section className={s.card} aria-labelledby="brand-card-title">
      <span className={s.icon} aria-hidden>
        <BookStar20Regular />
      </span>
      <div className={s.body}>
        <h2 id="brand-card-title" className={s.title}>
          {card.started ? 'Your brand book' : 'Get your brand book'}
        </h2>
        <p className={s.text}>
          {card.started ? `${CARD_NEXT} ${card.next.label}.` : card.testSet === 'five' ? CARD_LEAD_FIVE : CARD_LEAD}
        </p>
      </div>
      <ButtonLink href={BRAND_ROUTES.journey} appearance="primary">
        {card.started ? 'Open your journey' : 'Get your brand book'}
      </ButtonLink>
    </section>
  );
}
