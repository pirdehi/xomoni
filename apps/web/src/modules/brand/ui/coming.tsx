'use client';
// The page of a place that is coming (#630, #676, #696): My Calendar, My Content and My Cloud in My brand, and LinkedIn and Instagram in
// the dashboard's *My Channels*. Short and honest: what the place will hold, that it isn't open yet and holds nothing,
// and what there is today instead. No sample, no made-up data, and no date. On Fluent UI (ADR-0019).
import { Badge, makeStyles, mergeClasses } from '@fluentui/react-components';
import { ButtonLink } from '@/shared/ui/links';
import type { ComingChannelId, ComingPageId } from '../domain/menu';
import { BRAND_ROUTES } from '../domain/routes';
import { useBrandStyles } from './brand-page';
import { COMING_LABEL, SOON_LABEL } from './menu-entry';

/** A coming place's words: its title, what it is, what it will hold, and the ways to what there is today. */
export interface ComingPage {
  readonly title: string;
  readonly lead: string;
  readonly holds: readonly string[];
  readonly today: readonly { readonly label: string; readonly href: string }[];
}

const useStyles = makeStyles({
  // Touch targets of at least 44 px where the phone's menus are (#565).
  touch: { '@media (max-width: 1023.98px)': { minHeight: '44px' } },
  // A button's words stay on one line, and the longest here is wider than the card on a 360 px phone: they wrap
  // inside the card instead of widening the page.
  wrap: { maxWidth: '100%', whiteSpace: 'normal', textAlign: 'center' },
});

/** Where a person's posts on X are today: X's Content in *My Channels* (`modules/dashboard`'s `/dashboard/content`). */
const X_CONTENT_PATH = '/dashboard/content';

/** The words of the way to a person's posts on X today, X's Content in *My Channels* (#676). */
export const SEE_POSTS_ON_X = 'See your posts on X in My Channels';

/**
 * The coming places' words: My brand's three and the two channels coming (#676). Nothing here says when they open: they
 * open when they are built. LinkedIn and Instagram only ever through their official exports and APIs.
 */
export const COMING_PAGES: Readonly<Record<ComingPageId, ComingPage>> = {
  calendar: {
    title: 'My Calendar',
    lead: 'Your content calendar: what to share, where and when, week by week on LinkedIn and X.',
    holds: [
      'The days you choose to post, and where',
      'Each post you plan, with its draft from My Content',
      'Nothing posted without your approval',
    ],
    today: [
      { label: 'Read your 90-day plan in My Brand Book', href: BRAND_ROUTES.book },
      { label: 'Ask your brand coach', href: BRAND_ROUTES.coach },
    ],
  },
  content: {
    title: 'My Content',
    lead: 'Your drafts and published posts, in one place, written in your own voice from your brand book.',
    holds: [
      'Your drafts for LinkedIn and X, to edit until they read like you',
      'The posts you published, with where and when',
      'Nothing published without your approval',
    ],
    today: [
      { label: 'Read your content pillars in My Brand Book', href: BRAND_ROUTES.book },
      { label: SEE_POSTS_ON_X, href: X_CONTENT_PATH },
    ],
  },
  cloud: {
    title: 'My Cloud',
    lead: 'Your brand’s files in your own cloud on Telegram: seen here, kept in folders, and opened on your computer.',
    holds: [
      'Your files from Telegram’s Saved Messages, each with its name and an icon for its kind',
      'Folders you make, to keep your files in order',
      'A file opens once it is saved to a folder named memori on your computer',
      'Files you upload from your computer or from Xomoni',
    ],
    today: [
      { label: 'Open My Brand Book', href: BRAND_ROUTES.book },
      { label: 'Ask your brand coach', href: BRAND_ROUTES.coach },
    ],
  },
  linkedin: {
    title: 'LinkedIn',
    lead: 'Your tools for LinkedIn will live here, in My Channels, beside X.',
    holds: [
      'Your LinkedIn posts and how people respond to them, only through LinkedIn’s official export and APIs',
      'LinkedIn in your report across all your channels',
      'Nothing posted without your approval',
    ],
    today: [
      { label: SEE_POSTS_ON_X, href: X_CONTENT_PATH },
      { label: 'Read your content pillars in My Brand Book', href: BRAND_ROUTES.book },
    ],
  },
  instagram: {
    title: 'Instagram',
    lead: 'Your tools for Instagram will live here, in My Channels, beside X.',
    holds: [
      'Your Instagram posts and how people respond to them, only through Instagram’s official APIs',
      'Instagram in your report across all your channels',
      'Nothing posted without your approval',
    ],
    today: [
      { label: SEE_POSTS_ON_X, href: X_CONTENT_PATH },
      { label: 'Read your content pillars in My Brand Book', href: BRAND_ROUTES.book },
    ],
  },
};

const CHANNELS: Readonly<Record<ComingPageId, boolean>> = {
  calendar: false,
  content: false,
  cloud: false,
  linkedin: true,
  instagram: true,
};

/** Whether a coming page is a channel's (#676), which *My Channels* lists, rather than one of My brand's places. */
export function isComingChannel(place: ComingPageId): place is ComingChannelId {
  return CHANNELS[place];
}

/** The mark beside a coming page's title, the menu's own: *Soon* for a channel (#676), *Coming* for My brand's place. */
export function comingMark(place: ComingPageId): string {
  return isComingChannel(place) ? SOON_LABEL : COMING_LABEL;
}

/** The sentence that says a coming place holds nothing yet. */
export const NOT_OPEN_YET = 'It isn’t open yet, so there is nothing here today.';

/**
 * The page of a coming place (`place`): its title marked as the menu marks it (*Coming*, or *Soon* for a channel), what
 * it will hold, and what there is today.
 */
export function ComingPlace({ place }: { place: ComingPageId }) {
  const s = useBrandStyles();
  const own = useStyles();
  const page = COMING_PAGES[place];
  const holdsId = `coming-${place}-holds`;
  const todayId = `coming-${place}-today`;
  return (
    <>
      <div className={s.row}>
        <h1 className={s.title}>{page.title}</h1>
        <Badge appearance="tint" color="informative">
          {comingMark(place)}
        </Badge>
      </div>
      <p className={s.lead}>{page.lead}</p>
      <p className={s.text}>{NOT_OPEN_YET}</p>
      <section className={s.card} aria-labelledby={holdsId}>
        <h2 id={holdsId} className={s.subtitle}>
          What it will hold
        </h2>
        <ul className={s.list}>
          {page.holds.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <section className={s.card} aria-labelledby={todayId}>
        <h2 id={todayId} className={s.subtitle}>
          Until then
        </h2>
        <div className={s.row}>
          {page.today.map((link, index) => (
            <ButtonLink
              key={link.href}
              href={link.href}
              appearance={index === 0 ? 'primary' : 'secondary'}
              className={mergeClasses(own.touch, own.wrap)}
            >
              {link.label}
            </ButtonLink>
          ))}
        </div>
      </section>
    </>
  );
}
