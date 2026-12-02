'use client';
// xomoni.com's landing page on Fluent UI (ADR-0019), telling Xomoni as *Your Brand Management System* (#548, the
// founder's direction of 2026-12-02; #528 and #313 before): a service that designs the person's brand with them, gives
// them their brand book and helps them live it on LinkedIn and X. The hero and its calls to action, how it works in
// four steps, the brand book, the tools for LinkedIn and X (with everything about X: how the extension works there, its
// safety rules, the risk and the install button), privacy for both, questions and a closing call to action.
//
// `brandBook` is the `BRAND_BOOK` switch, read on the server and passed down, so the page stays static (#548). Off, the
// brand book is *opening soon* everywhere and its calls to action become *Create your account*; nothing says it is
// open. The install button is `InstallButton` (#304): a link to /install today, the store's own button once a store
// lists Xomoni. On a phone or tablet, `InstallOrSend` puts *Send to my computer* in its place (#243).
import {
  Accordion,
  AccordionHeader,
  AccordionItem,
  AccordionPanel,
  Badge,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import {
  BookOpen24Regular,
  CheckmarkCircle16Filled,
  CheckmarkCircle20Filled,
  Cloud24Regular,
  DismissCircle20Filled,
  LockClosed20Regular,
  LockClosed24Regular,
  Prohibited24Regular,
  ShieldCheckmark16Regular,
  ShieldCheckmark24Regular,
  ShieldPerson20Regular,
  Warning20Regular,
} from '@fluentui/react-icons';
import { getImageProps } from 'next/image';
import { type ReactNode, useId } from 'react';
import { BRAND_BOOK_CONTENTS, BRAND_BOOK_LINKS, BRAND_BOOK_SECTION_COUNT } from '@/modules/brand/ui/facts';
import { ButtonLink, TextLink } from '@/shared/ui/links';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';
import {
  PRODUCT_TITLE,
  SERVICE_STATUS_LABEL,
  SERVICE_STEPS,
  type ServiceStatus,
  partText,
  statusOf,
} from '../domain/home';
import { listedStores, storeInSentence } from '../domain/store-install';
import { TOOLS, TOOL_STATUS_LABEL, type ToolStatus } from '../domain/tools';
import {
  ALWAYS,
  BRAND_DATA,
  BRAND_PRIVACY_LINE,
  BRAND_PRIVACY_LINK,
  type Feature,
  HERO_FACTS,
  LIMITS,
  NEVER,
  NOT_A_DIAGNOSIS,
  RISK_LINE,
  STAYS,
  SYNCS,
  TOOL_ICONS,
  X_STEPS,
  closingFor,
  faqFor,
  homeActions,
  stepIcon,
} from './content';
import { InstallOrSend } from './install-or-send';
import { InstallButton, useStoreListings } from './store-install';

const WIDE = '@media (min-width: 640px)';
const TWO_COLUMNS = '@media (min-width: 768px)';
const LARGE = '@media (min-width: 1024px)';

const useStyles = makeStyles({
  container: {
    boxSizing: 'border-box',
    maxWidth: '1152px',
    margin: '0 auto',
    // Sides only, so sections can set their own top and bottom padding at every width.
    paddingLeft: tokens.spacingHorizontalL,
    paddingRight: tokens.spacingHorizontalL,
    [WIDE]: { paddingLeft: tokens.spacingHorizontalXXL, paddingRight: tokens.spacingHorizontalXXL },
  },

  hero: {
    overflow: 'hidden',
    backgroundImage: `radial-gradient(70% 50% at 50% 0%, ${tokens.colorBrandBackground2} 0%, transparent 100%)`,
  },
  heroText: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    paddingTop: '64px',
    paddingBottom: '80px',
    textAlign: 'center',
    [WIDE]: { paddingTop: '96px', paddingBottom: '96px' },
  },
  title: {
    maxWidth: '920px',
    margin: `${tokens.spacingVerticalXXL} 0 0`,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero800,
    fontWeight: tokens.fontWeightBold,
    lineHeight: '1.1',
    letterSpacing: '-0.03em',
    textWrapStyle: 'balance',
    [WIDE]: { fontSize: tokens.fontSizeHero900 },
    [LARGE]: { fontSize: tokens.fontSizeHero1000 },
  },
  titleAccent: { color: tokens.colorBrandForeground1 },
  lead: {
    maxWidth: '680px',
    margin: `${tokens.spacingVerticalXL} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: tokens.lineHeightBase400,
    textWrapStyle: 'pretty',
    [WIDE]: { fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500 },
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    marginTop: tokens.spacingVerticalXXXL,
  },
  centered: { justifyContent: 'center' },
  note: {
    margin: `${tokens.spacingVerticalM} 0 0`,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    lineHeight: tokens.lineHeightBase200,
  },
  risk: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: tokens.spacingHorizontalS,
    boxSizing: 'border-box',
    maxWidth: '832px',
    margin: `${tokens.spacingVerticalXL} 0 0`,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
    textAlign: 'start',
  },
  riskIcon: { flexShrink: 0, color: tokens.colorStatusWarningForeground1, fontSize: '20px' },
  riskText: { margin: 0 },
  facts: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXL}`,
    margin: `${tokens.spacingVerticalXXL} 0 0`,
    padding: 0,
    listStyleType: 'none',
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
  },
  fact: { display: 'inline-flex', alignItems: 'center', gap: tokens.spacingHorizontalXS },
  success: { color: tokens.colorStatusSuccessForeground1, flexShrink: 0 },
  danger: { color: tokens.colorStatusDangerForeground1, flexShrink: 0 },
  frame: {
    overflow: 'hidden',
    marginTop: tokens.spacingVerticalXXL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
    borderRadius: tokens.borderRadius2XLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow16,
  },
  frameBar: {
    display: 'flex',
    alignItems: 'center',
    gap: tokens.spacingHorizontalS,
    height: '36px',
    padding: `0 ${tokens.spacingHorizontalM}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  frameDot: {
    width: '10px',
    height: '10px',
    borderRadius: tokens.borderRadiusCircular,
    backgroundColor: tokens.colorNeutralStroke1,
  },
  frameTitle: {
    flexGrow: 1,
    // Balances the three dots on the left, so the title sits in the middle of the bar.
    marginRight: '46px',
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    textAlign: 'center',
  },
  shotImage: { display: 'block', width: '100%', height: 'auto' },

  section: {
    scrollMarginTop: '64px',
    borderTop: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  sectionInner: {
    paddingTop: '80px',
    paddingBottom: '80px',
    [WIDE]: { paddingTop: '96px', paddingBottom: '96px' },
  },
  // An old address's fragment (`/#what`), kept at the top of the section that took its place, clear of the header.
  anchor: { display: 'block', height: 0, scrollMarginTop: '64px' },
  eyebrowRow: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalM },
  eyebrow: {
    margin: 0,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightBase300,
  },
  heading: {
    maxWidth: '760px',
    margin: `${tokens.spacingVerticalS} 0 0`,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero700,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: '1.2',
    letterSpacing: '-0.02em',
    textWrapStyle: 'balance',
    [WIDE]: { fontSize: tokens.fontSizeHero900 },
  },
  intro: {
    maxWidth: '680px',
    margin: `${tokens.spacingVerticalL} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase500,
    lineHeight: tokens.lineHeightBase500,
  },
  sectionBody: { marginTop: '48px' },

  grid: { display: 'grid', gap: tokens.spacingHorizontalL, margin: 0, padding: 0, listStyleType: 'none' },
  two: { [TWO_COLUMNS]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } },
  // Two columns on a tablet, three from 1024 px. The ranges don't overlap, so the order of the rules doesn't matter.
  twoThenThree: {
    '@media (min-width: 768px) and (max-width: 1023.98px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    [LARGE]: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  },
  // Two columns on a tablet, four from 1024 px.
  twoThenFour: {
    '@media (min-width: 768px) and (max-width: 1023.98px)': { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' },
    [LARGE]: { gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' },
  },
  card: {
    boxSizing: 'border-box',
    padding: tokens.spacingHorizontalXXL,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadius2XLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
  },
  compact: { padding: tokens.spacingHorizontalXL },
  stack: { display: 'flex', flexDirection: 'column' },
  // A part that isn't open yet is drawn as an outline: it is on the way, not here.
  outline: {
    ...shorthands.borderStyle('dashed'),
    ...shorthands.borderColor(tokens.colorNeutralStroke1),
    backgroundColor: 'transparent',
    boxShadow: 'none',
  },
  cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tokens.spacingHorizontalM },
  tile: {
    display: 'inline-flex',
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
    width: '44px',
    height: '44px',
    borderRadius: tokens.borderRadiusXLarge,
    fontSize: '24px',
  },
  tileBrand: { backgroundColor: tokens.colorBrandBackground2, color: tokens.colorBrandForeground1 },
  tileDanger: { backgroundColor: tokens.colorStatusDangerBackground1, color: tokens.colorStatusDangerForeground1 },
  tileSuccess: { backgroundColor: tokens.colorStatusSuccessBackground1, color: tokens.colorStatusSuccessForeground1 },
  tileNeutral: { backgroundColor: tokens.colorNeutralBackground3, color: tokens.colorNeutralForeground3 },
  cardTitle: {
    ...typographyStyles.subtitle2,
    margin: `${tokens.spacingVerticalL} 0 0`,
    color: tokens.colorNeutralForeground1,
  },
  flush: { margin: 0 },
  cardText: {
    margin: `${tokens.spacingVerticalS} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.6',
  },
  smallText: { fontSize: tokens.fontSizeBase300, lineHeight: '1.55' },
  stepNumber: {
    margin: 0,
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
    fontVariantNumeric: 'tabular-nums',
  },
  stepNumberTop: { marginTop: tokens.spacingVerticalL, marginBottom: tokens.spacingVerticalXXS },
  // A step's part with its own status, such as the coach: under the step's words, set off by a quiet background.
  stepPart: {
    margin: `${tokens.spacingVerticalM} 0 0`,
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalL}`,
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground2,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeBase300,
    lineHeight: '1.55',
  },

  // The brand book's contents: what it opens with, then the four layers, each with its sections.
  opening: {
    margin: 0,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.6',
  },
  layers: { marginTop: tokens.spacingVerticalXL },
  layerName: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  layerQuestion: {
    margin: `${tokens.spacingVerticalXXS} 0 0`,
    color: tokens.colorBrandForeground1,
    fontSize: tokens.fontSizeBase300,
    fontWeight: tokens.fontWeightSemibold,
  },
  sectionList: {
    display: 'grid',
    gap: tokens.spacingVerticalXS,
    margin: `${tokens.spacingVerticalM} 0 0`,
    paddingLeft: tokens.spacingHorizontalXL,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    lineHeight: '1.5',
  },
  // The brand book's two lines that must always show: not a diagnosis, and how its data is kept.
  notes: {
    display: 'grid',
    gap: tokens.spacingVerticalM,
    maxWidth: '832px',
    marginTop: tokens.spacingVerticalXXL,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXL}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadiusXLarge,
    backgroundColor: tokens.colorNeutralBackground2,
  },
  noteLine: {
    display: 'flex',
    gap: tokens.spacingHorizontalS,
    margin: 0,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    lineHeight: '1.55',
  },
  noteIcon: { flexShrink: 0, marginTop: '1px', color: tokens.colorBrandForeground1, fontSize: '20px' },
  strong: { color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },

  // A part of a section, such as Safety on X (`#safety`). Its top lands just under the header when the header links to
  // it, so its own padding keeps the heading clear of the header's border.
  part: { marginTop: '40px', paddingTop: '24px', scrollMarginTop: '64px' },
  partTitle: {
    ...typographyStyles.subtitle1,
    margin: 0,
    color: tokens.colorNeutralForeground1,
  },
  partIntro: {
    maxWidth: '680px',
    margin: `${tokens.spacingVerticalS} 0 ${tokens.spacingVerticalXL}`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.6',
  },
  xSteps: {
    display: 'grid',
    gap: tokens.spacingVerticalL,
    margin: 0,
    padding: 0,
    listStyleType: 'none',
    [TWO_COLUMNS]: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: tokens.spacingHorizontalXXL },
  },
  xStep: { display: 'flex', gap: tokens.spacingHorizontalL },
  xStepTitle: { display: 'block', color: tokens.colorNeutralForeground1, fontWeight: tokens.fontWeightSemibold },

  listHeader: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalM },
  list: {
    display: 'grid',
    gap: tokens.spacingVerticalM,
    margin: `${tokens.spacingVerticalXL} 0 0`,
    padding: 0,
    listStyleType: 'none',
  },
  listItem: {
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.5',
  },
  listIcon: { marginTop: '2px' },
  dot: {
    flexShrink: 0,
    width: '6px',
    height: '6px',
    marginTop: '9px',
    borderRadius: tokens.borderRadiusCircular,
  },
  dotSuccess: { backgroundColor: tokens.colorStatusSuccessForeground1 },
  dotNeutral: { backgroundColor: tokens.colorNeutralForeground3 },
  dotBrand: { backgroundColor: tokens.colorBrandForeground1 },
  // The default pace: three figures in one card, side by side from 768 px.
  pace: {
    display: 'grid',
    margin: `${tokens.spacingVerticalL} 0 0`,
    padding: 0,
    listStyleType: 'none',
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
    borderRadius: tokens.borderRadius2XLarge,
    backgroundColor: tokens.colorNeutralBackground1,
    boxShadow: tokens.shadow2,
    [TWO_COLUMNS]: { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' },
  },
  paceItem: {
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalL} ${tokens.spacingHorizontalXL}`,
    ':not(:last-child)': {
      borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
      [TWO_COLUMNS]: {
        borderBottom: 'none',
        borderRight: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
      },
    },
  },
  paceIcon: { flexShrink: 0, marginTop: '4px', color: tokens.colorNeutralForeground3, fontSize: '24px' },
  paceValue: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero700,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightHero700,
    letterSpacing: '-0.02em',
    fontVariantNumeric: 'tabular-nums',
  },
  paceLabel: {
    margin: `${tokens.spacingVerticalXXS} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase300,
    lineHeight: tokens.lineHeightBase300,
  },
  install: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    marginTop: '48px',
  },
  aside: {
    maxWidth: '832px',
    margin: `${tokens.spacingVerticalXXL} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.6',
  },
  asideSmall: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase300 },

  faq: { maxWidth: '832px', padding: `${tokens.spacingVerticalXS} ${tokens.spacingHorizontalS}` },
  faqItem: {
    ':not(:last-child)': { borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}` },
  },
  faqAnswer: {
    margin: `0 0 ${tokens.spacingVerticalL}`,
    padding: `0 ${tokens.spacingHorizontalM}`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.6',
  },
  faqMore: { marginTop: `-${tokens.spacingVerticalS}` },

  closing: { paddingBottom: '96px' },
  closingPanel: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: tokens.spacingVerticalXXL,
    padding: `40px ${tokens.spacingHorizontalXXL}`,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorBrandStroke2}`,
    borderRadius: tokens.borderRadius3XLarge,
    backgroundImage: `linear-gradient(135deg, ${tokens.colorBrandBackground2} 0%, ${tokens.colorNeutralBackground1} 100%)`,
    [TWO_COLUMNS]: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '48px',
    },
  },
  closingTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontSize: tokens.fontSizeHero700,
    fontWeight: tokens.fontWeightSemibold,
    lineHeight: tokens.lineHeightHero700,
    letterSpacing: '-0.02em',
    [WIDE]: { fontSize: tokens.fontSizeHero800, lineHeight: tokens.lineHeightHero800 },
  },
  closingText: {
    maxWidth: '560px',
    margin: `${tokens.spacingVerticalS} 0 0`,
    color: tokens.colorNeutralForeground2,
    fontSize: tokens.fontSizeBase400,
    lineHeight: '1.6',
  },
  closingActions: { flexShrink: 0, marginTop: 0 },
});

/**
 * The landing page at `/`: everything between the site header and footer. `brandBook` is the `BRAND_BOOK` switch as
 * the server read it (`modules/landing/server/home.ts`).
 */
export function HomePage({ brandBook }: { brandBook: boolean }) {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero brandBook={brandBook} />
        <HowItWorks brandBook={brandBook} />
        <BrandBook brandBook={brandBook} />
        <Tools />
        <Privacy brandBook={brandBook} />
        <Faq brandBook={brandBook} />
        <ClosingCta brandBook={brandBook} />
      </main>
      <SiteFooter />
    </>
  );
}

function Section({
  id,
  anchors = [],
  eyebrow,
  status,
  title,
  intro,
  children,
}: {
  id: string;
  /** Older addresses' fragments for this section (#548 kept #528's links working), as empty anchors at its top. */
  anchors?: readonly string[];
  eyebrow: string;
  status?: ReactNode;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  const s = useStyles();
  const headingId = useId();
  return (
    <section id={id} className={s.section} aria-labelledby={headingId}>
      {anchors.map((anchor) => (
        <span key={anchor} id={anchor} className={s.anchor} />
      ))}
      <div className={mergeClasses(s.container, s.sectionInner)}>
        <div className={s.eyebrowRow}>
          <p className={s.eyebrow}>{eyebrow}</p>
          {status}
        </div>
        <h2 id={headingId} className={s.heading}>
          {title}
        </h2>
        {intro && <p className={s.intro}>{intro}</p>}
        <div className={s.sectionBody}>{children}</div>
      </div>
    </section>
  );
}

type Tone = 'brand' | 'danger' | 'success' | 'neutral';

function Tile({ icon: Icon, tone }: { icon: Feature['icon']; tone: Tone }) {
  const s = useStyles();
  const toneClass = { brand: s.tileBrand, danger: s.tileDanger, success: s.tileSuccess, neutral: s.tileNeutral }[tone];
  return (
    <span className={mergeClasses(s.tile, toneClass)} data-tone={tone} aria-hidden>
      <Icon />
    </span>
  );
}

/** Where a part of the service or a tool stands, as a chip: filled in green once open, an outline until then. */
function StatusBadge({ status }: { status: ServiceStatus | ToolStatus }) {
  const open = status === 'open' || status === 'x-today';
  const label = status === 'x-today' || status === 'coming' ? TOOL_STATUS_LABEL[status] : SERVICE_STATUS_LABEL[status];
  return (
    <Badge shape="rounded" appearance={open ? 'tint' : 'outline'} color={open ? 'success' : 'informative'}>
      {label}
    </Badge>
  );
}

/** The calls to action for the switch: the brand book's way in, or an account while it opens soon, and *Sign in*. */
function Actions({ brandBook, className }: { brandBook: boolean; className?: string }) {
  const { primary, secondary } = homeActions(brandBook);
  return (
    <div className={className}>
      <ButtonLink href={primary.href} appearance="primary" size="large">
        {primary.label}
      </ButtonLink>
      <ButtonLink href={secondary.href} size="large">
        {secondary.label}
      </ButtonLink>
    </div>
  );
}

function Hero({ brandBook }: { brandBook: boolean }) {
  const s = useStyles();
  return (
    <section className={s.hero}>
      <div className={mergeClasses(s.container, s.heroText)}>
        <Badge appearance="tint" color="brand" shape="circular" size="extra-large" icon={<ShieldCheckmark16Regular />}>
          {PRODUCT_TITLE}
        </Badge>
        <h1 className={s.title}>
          Design your personal brand. <span className={s.titleAccent}>Then live it, every day.</span>
        </h1>
        <p className={s.lead}>
          Xomoni designs your personal brand with you, gives you your brand book, and guides you step by step to create
          content that fits it on LinkedIn and X.
        </p>
        <Actions brandBook={brandBook} className={mergeClasses(s.actions, s.centered)} />
        <p className={s.note}>{homeActions(brandBook).note}</p>
        <ul className={s.facts} aria-label="At a glance">
          {HERO_FACTS.map((fact) => (
            <li key={fact} className={s.fact}>
              <CheckmarkCircle16Filled className={s.success} aria-hidden />
              {fact}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * The service in four steps (#548), each with where it stands: the first three open with the brand book, and the
 * content help of the fourth comes after it, while its coach opens with the book. A step not open yet is an outline.
 */
function HowItWorks({ brandBook }: { brandBook: boolean }) {
  const s = useStyles();
  return (
    <Section
      id="how"
      anchors={['brand']}
      eyebrow="How it works"
      title="From who you are to what you post, in four steps."
      intro="Xomoni starts with you, not with a network: your brand is designed first, and everything you create follows it."
    >
      <ol className={mergeClasses(s.grid, s.twoThenFour)} aria-label="How Xomoni works, step by step">
        {SERVICE_STEPS.map((step, i) => {
          const status = statusOf(step.opens, brandBook);
          return (
            <li
              key={step.id}
              className={mergeClasses(s.card, s.compact, s.stack, status !== 'open' && s.outline)}
              data-status={status}
            >
              <div className={s.cardHead}>
                <Tile icon={stepIcon(step)} tone={status === 'open' ? 'brand' : 'neutral'} />
                <StatusBadge status={status} />
              </div>
              <p className={mergeClasses(s.stepNumber, s.stepNumberTop)}>Step {i + 1}</p>
              <h3 className={mergeClasses(s.cardTitle, s.flush)}>{step.title}</h3>
              <p className={mergeClasses(s.cardText, s.smallText)}>{step.body}</p>
              {step.part && (
                <p className={s.stepPart} data-status={statusOf(step.part.opens, brandBook)}>
                  {partText(step.part, brandBook)}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

/**
 * The brand book (#548): what it holds, by the framework's four layers and in the book's own sections, and the two
 * lines it must always carry: not a diagnosis, for adults; and how its data is kept, linking the privacy policy's
 * section. Shown in both states of the switch; off, it is *opening soon* and offers no way in.
 */
function BrandBook({ brandBook }: { brandBook: boolean }) {
  const s = useStyles();
  const { opening, layers } = BRAND_BOOK_CONTENTS;
  return (
    <Section
      id="brand-book"
      eyebrow="Your brand book"
      status={<StatusBadge status={statusOf('with-brand-book', brandBook)} />}
      title={`${String(BRAND_BOOK_SECTION_COUNT)} sections about you, written for you, yours to edit.`}
      intro="Xomoni’s brand AI writes it from your tests and your interview, section by section. Edit any part, keep its versions and download it as a PDF."
    >
      <p className={s.opening}>
        It opens with a {opening.map((title) => title.toLowerCase()).join(' and your ')}, then four parts:
      </p>
      <ul className={mergeClasses(s.grid, s.twoThenFour, s.layers)} aria-label="What your brand book holds">
        {layers.map((layer) => (
          <li key={layer.key} className={mergeClasses(s.card, s.compact)}>
            <h3 className={s.layerName}>{layer.name}</h3>
            <p className={s.layerQuestion}>{layer.question}</p>
            <ul className={s.sectionList}>
              {layer.sections.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <div className={s.notes}>
        <p className={s.noteLine}>
          <ShieldPerson20Regular className={s.noteIcon} aria-hidden />
          <span className={s.strong}>{NOT_A_DIAGNOSIS}</span>
        </p>
        <p className={s.noteLine}>
          <LockClosed20Regular className={s.noteIcon} aria-hidden />
          <span>
            {BRAND_PRIVACY_LINE} <TextLink href={BRAND_BOOK_LINKS.privacy}>{BRAND_PRIVACY_LINK}</TextLink>
          </span>
        </p>
      </div>
      {brandBook && (
        <div className={s.actions}>
          <ButtonLink href={BRAND_BOOK_LINKS.signUp} appearance="primary" size="large">
            Get your brand book
          </ButtonLink>
        </div>
      )}
    </Section>
  );
}

/**
 * Today's Home in the extension (#239), taken from `npm run preview:ui` at 1440 × 1000, light and dark. On a phone, the
 * same Home in a 700 × 900 window, its main column's top 460 × 580 at twice the pixels (#243): the whole page shrunk
 * to a phone's width can't be read. The words fit both.
 */
const SHOT_ALT =
  'Xomoni’s Home for an X account: a paused job to resume, and what is still on the account and what Xomoni removed.';

/** Up to this width (the page's own narrow layout), the screenshot is the narrow one, which reads on a phone. */
const NARROW_SHOT = '(max-width: 639px)';

/**
 * The extension's dashboard, light or dark to match the visitor's system, and the narrow one on a phone. A <picture>
 * lets the browser fetch only the one it shows; below the fold since #548, so it loads lazily. Each <source> has its
 * own size, so the page keeps the right space for whichever is shown.
 */
function DashboardShot({ className }: { className: string }) {
  const common = { alt: SHOT_ALT, width: 1440, height: 1000, sizes: '(min-width: 1152px) 1104px, 100vw' };
  const narrow = { alt: SHOT_ALT, width: 920, height: 1160, sizes: '100vw' };
  const narrowDark = getImageProps({ ...narrow, src: '/screens/overview-narrow-dark.png' }).props.srcSet;
  const narrowLight = getImageProps({ ...narrow, src: '/screens/overview-narrow.png' }).props.srcSet;
  const dark = getImageProps({ ...common, src: '/screens/overview-dark.png' }).props.srcSet;
  const { props: light } = getImageProps({ ...common, src: '/screens/overview.png', loading: 'lazy' });
  return (
    <picture>
      <source
        media={`${NARROW_SHOT} and (prefers-color-scheme: dark)`}
        srcSet={narrowDark}
        width={narrow.width}
        height={narrow.height}
      />
      <source media={NARROW_SHOT} srcSet={narrowLight} width={narrow.width} height={narrow.height} />
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img {...light} alt={SHOT_ALT} className={className} />
    </picture>
  );
}

/**
 * Where Xomoni comes from, under the install button: the stores that list it, or, until one does, that the Chrome Web
 * Store listing is coming.
 */
function useWhereFrom(): string {
  const stores = listedStores(useStoreListings()).map(storeInSentence);
  return stores.length === 0
    ? 'For Chrome, Edge and Brave on desktop. Chrome Web Store listing coming soon.'
    : `For Chrome, Edge and Brave on desktop, from ${stores.join(' or ')}.`;
}

/**
 * The tools for LinkedIn and X (#548), each with where it stands, then everything about X in one place: how the
 * extension works there with the dashboard's screenshot, its safety rules (`#safety`, which the header links to) with
 * the risk, the install button and that Xomoni isn't X's or LinkedIn's. `#what` and `#places` (#528) land here.
 */
function Tools() {
  const s = useStyles();
  const whereFrom = useWhereFrom();
  return (
    <Section
      id="tools"
      anchors={['what', 'places']}
      eyebrow="Tools for LinkedIn and X"
      title="Run your brand where you post."
      intro="Tools that support your brand on the networks themselves. What works today is for X, through the Xomoni extension in your browser. LinkedIn is coming, through its official routes only."
    >
      <ul className={mergeClasses(s.grid, s.twoThenThree)} aria-label="Tools">
        {TOOLS.map((tool) => {
          const today = tool.status === 'x-today';
          return (
            <li
              key={tool.id}
              className={mergeClasses(s.card, s.compact, s.stack, !today && s.outline)}
              data-status={tool.status}
            >
              <div className={s.cardHead}>
                <Tile icon={TOOL_ICONS[tool.id]} tone={today ? 'success' : 'neutral'} />
                <StatusBadge status={tool.status} />
              </div>
              <h3 className={s.cardTitle}>{tool.title}</h3>
              <p className={mergeClasses(s.cardText, s.smallText)}>{tool.body}</p>
            </li>
          );
        })}
      </ul>
      <XHow />
      <XSafety />
      <div className={s.install}>
        <InstallOrSend>
          <InstallButton>Get the extension</InstallButton>
        </InstallOrSend>
        <p className={s.note}>{whereFrom}</p>
      </div>
      <p className={mergeClasses(s.aside, s.asideSmall)}>
        Xomoni is an independent project, not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn
        Corporation.
      </p>
    </Section>
  );
}

/** How the extension works on X, in four short steps, with the website's part and the dashboard's screenshot. */
function XHow() {
  const s = useStyles();
  const headingId = useId();
  return (
    <div className={s.part} role="group" aria-labelledby={headingId}>
      <h3 id={headingId} className={s.partTitle}>
        How it works on X
      </h3>
      <p className={s.partIntro}>
        A careful assistant in your browser, not a bot on a server: Xomoni never sends its own requests to X. The
        extension does the work, in the X tab on your computer and only after you type DELETE; xomoni.com shows and
        plans, but can’t start or approve a deletion.
      </p>
      <ol className={s.xSteps} aria-label="How Xomoni works on X">
        {X_STEPS.map((step) => (
          <li key={step.title} className={s.xStep}>
            <Tile icon={step.icon} tone="brand" />
            <p className={mergeClasses(s.cardText, s.smallText, s.flush)}>
              <span className={s.xStepTitle}>{step.title}</span> {step.body}
            </p>
          </li>
        ))}
      </ol>
      <figure className={mergeClasses(s.frame, s.flush)}>
        <div className={s.frameBar} aria-hidden>
          <span className={s.frameDot} />
          <span className={s.frameDot} />
          <span className={s.frameDot} />
          <span className={s.frameTitle}>Xomoni dashboard</span>
        </div>
        <DashboardShot className={s.shotImage} />
      </figure>
    </div>
  );
}

function RuleList({ title, items, kind }: { title: string; items: string[]; kind: 'always' | 'never' }) {
  const s = useStyles();
  const headingId = useId();
  const [Header, Item, tone] =
    kind === 'always'
      ? [ShieldCheckmark24Regular, CheckmarkCircle20Filled, 'success' as const]
      : [Prohibited24Regular, DismissCircle20Filled, 'danger' as const];
  return (
    <div className={s.card}>
      <div className={s.listHeader}>
        <Tile icon={Header} tone={tone} />
        <h4 id={headingId} className={mergeClasses(s.cardTitle, s.flush)}>
          {title}
        </h4>
      </div>
      <ul className={s.list} aria-labelledby={headingId}>
        {items.map((item) => (
          <li key={item} className={s.listItem}>
            <Item className={mergeClasses(s.listIcon, s[tone])} aria-hidden />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Safety on X (`#safety`): what Xomoni always and never does there, its default pace, and the one line about risk with
 * the risks page. It says *limits*, never *rules*: X's rules forbid automating its website.
 */
function XSafety() {
  const s = useStyles();
  const headingId = useId();
  return (
    <div id="safety" className={s.part} role="group" aria-labelledby={headingId}>
      <h3 id={headingId} className={s.partTitle}>
        Safety on X
      </h3>
      <p className={s.partIntro}>
        Under your oversight, within each platform’s limits. No feature and no speed is worth breaking them.
      </p>
      <div className={mergeClasses(s.grid, s.two)}>
        <RuleList title="On X, Xomoni always" items={ALWAYS} kind="always" />
        <RuleList title="On X, Xomoni never" items={NEVER} kind="never" />
      </div>
      <ul className={s.pace} aria-label="Default pace on X">
        {LIMITS.map(({ icon: Icon, value, label }) => (
          <li key={value} className={s.paceItem}>
            <Icon className={s.paceIcon} aria-hidden />
            <div>
              <p className={s.paceValue}>{value}</p>
              <p className={s.paceLabel}>{label}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className={s.risk} role="note" aria-label="The risk">
        <Warning20Regular className={s.riskIcon} aria-hidden />
        <p className={s.riskText}>
          {RISK_LINE} Only X decides what happens to an account. <TextLink href="/risks">Read the risks</TextLink>
        </p>
      </div>
    </div>
  );
}

function DataList({
  title,
  items,
  kind,
  status,
  children,
}: {
  title: string;
  items: string[];
  kind: 'stays' | 'syncs' | 'brand';
  status?: ReactNode;
  children?: ReactNode;
}) {
  const s = useStyles();
  const headingId = useId();
  const tile = { stays: LockClosed24Regular, syncs: Cloud24Regular, brand: BookOpen24Regular }[kind];
  const dot = { stays: s.dotSuccess, syncs: s.dotNeutral, brand: s.dotBrand }[kind];
  return (
    <div className={mergeClasses(s.card, s.stack)}>
      <div className={s.cardHead}>
        <div className={s.listHeader}>
          <Tile icon={tile} tone={kind === 'stays' ? 'success' : 'brand'} />
          <h3 id={headingId} className={mergeClasses(s.cardTitle, s.flush)}>
            {title}
          </h3>
        </div>
        {status}
      </div>
      <ul className={s.list} aria-labelledby={headingId}>
        {items.map((item) => (
          <li key={item} className={s.listItem}>
            <span className={mergeClasses(s.dot, dot)} aria-hidden />
            {item}
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

/** Privacy for both: X's data stays on the computer; the brand book's is kept on Xomoni's server, as BB.10 says. */
function Privacy({ brandBook }: { brandBook: boolean }) {
  const s = useStyles();
  return (
    <Section
      id="privacy"
      eyebrow="Privacy"
      title="Your X posts never touch our servers. Your brand data is yours to download or delete."
      intro="Two kinds of data, kept two different ways. An account is optional for the tools for X: the extension works without one."
    >
      <div className={mergeClasses(s.grid, s.twoThenThree)}>
        <DataList title="Stays on your computer" items={STAYS} kind="stays" />
        <DataList title="Synced when you sign in" items={SYNCS} kind="syncs" />
        <DataList
          title="Your brand book"
          items={BRAND_DATA}
          kind="brand"
          status={brandBook ? undefined : <StatusBadge status="soon" />}
        >
          <p className={mergeClasses(s.cardText, s.smallText)}>
            <TextLink href={BRAND_BOOK_LINKS.privacy}>{BRAND_PRIVACY_LINK}</TextLink>
          </p>
        </DataList>
      </div>
      <p className={s.aside}>
        Delete your account at any time from the dashboard; everything above goes with it. Read the{' '}
        <TextLink href="/privacy">privacy policy</TextLink>.
      </p>
    </Section>
  );
}

function Faq({ brandBook }: { brandBook: boolean }) {
  const s = useStyles();
  return (
    <Section id="faq" eyebrow="FAQ" title="Questions people ask first.">
      <div className={mergeClasses(s.card, s.faq)}>
        <Accordion multiple collapsible>
          {faqFor(brandBook).map(({ q, a, more }) => (
            <AccordionItem key={q} value={q} className={s.faqItem}>
              <AccordionHeader as="h3" size="large" expandIconPosition="end">
                {q}
              </AccordionHeader>
              <AccordionPanel>
                <p className={s.faqAnswer}>{a}</p>
                {more && (
                  <p className={mergeClasses(s.faqAnswer, s.faqMore)}>
                    <TextLink href={more.href}>{more.label}</TextLink>
                  </p>
                )}
              </AccordionPanel>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Section>
  );
}

function ClosingCta({ brandBook }: { brandBook: boolean }) {
  const s = useStyles();
  const headingId = useId();
  const { title, text } = closingFor(brandBook);
  return (
    <section className={s.closing} aria-labelledby={headingId}>
      <div className={s.container}>
        <div className={s.closingPanel}>
          <div>
            <h2 id={headingId} className={s.closingTitle}>
              {title}
            </h2>
            <p className={s.closingText}>{text}</p>
          </div>
          <Actions brandBook={brandBook} className={mergeClasses(s.actions, s.closingActions)} />
        </div>
      </div>
    </section>
  );
}
