'use client';

import { Badge, makeStyles, mergeClasses, tokens, typographyStyles } from '@fluentui/react-components';
import { Open12Regular } from '@fluentui/react-icons';
import Link from 'next/link';
import { useEffect, type ReactNode } from 'react';
import {
  APPROVED_COMPONENTS,
  CANVAS_PAGES,
  COMPONENT_STATE_LABELS,
  DESIGN_CANVAS_URL,
  DESIGN_RULES,
  DESIGN_STATUS,
  FONTS_REPLACED_BY,
  MATERIALS_SECTIONS,
  MATERIAL_COLOURS,
  MATERIAL_FONTS,
  REPLACED_FONTS,
  SKY_CANVAS_PAGE,
  SKY_COLOURS,
  SKY_PROPERTIES,
  SKY_STATE,
  SKY_TYPE,
  TO_DECIDE,
  canvasPageUrl,
  type ComponentState,
  type DecisionRef,
  type SkyToken,
} from '../domain/materials';
import { TYPEFACE_FAMILIES } from './brand-book-fonts';
import { ConsolePage } from './page-frame';

/**
 * A paper card in Sky material (ADR-0064), as the overview's tiles: a 1 px soft edge rather than a shadow, and the
 * class `sky-squircle` from `sky.css` for its corner (the panel's 28 px as a squircle, or the round corner that draws
 * the same weight where a browser has no `corner-shape`), which a corner set here would outrank.
 */
const CARD = { boxShadow: '0 0 0 1px var(--sky-line-soft)', backgroundColor: tokens.colorNeutralBackground1 } as const;

const useStyles = makeStyles({
  contents: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalL,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  link: {
    color: tokens.colorBrandForegroundLink,
    textDecorationLine: 'underline',
    ':hover': { textDecorationLine: 'none' },
    ':focus-visible': { outline: `${tokens.strokeWidthThick} solid ${tokens.colorStrokeFocus2}`, outlineOffset: '2px' },
  },
  external: { marginInlineStart: tokens.spacingHorizontalXXS, verticalAlign: 'middle' },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, scrollMarginTop: '72px' },
  h2: { ...typographyStyles.subtitle1, margin: 0, color: tokens.colorNeutralForeground1 },
  h3: { ...typographyStyles.subtitle2, margin: 0, color: tokens.colorNeutralForeground1 },
  h4: { ...typographyStyles.body1Strong, margin: 0, color: tokens.colorNeutralForeground1 },
  text: { margin: 0, maxWidth: '72ch', color: tokens.colorNeutralForeground2 },
  lead: { ...typographyStyles.body2, margin: 0, maxWidth: '72ch', color: tokens.colorNeutralForeground1 },
  stack: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalL,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 240px), 1fr))',
    gap: tokens.spacingHorizontalL,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalS,
    minWidth: 0,
    margin: 0,
    padding: tokens.spacingHorizontalXL,
    ...CARD,
    scrollMarginTop: '72px',
  },
  head: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
  swatch: {
    display: 'flex',
    alignItems: 'center',
    paddingInline: tokens.spacingHorizontalL,
    height: '64px',
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  // An hour's deep tone drawn on its wash, as text will be.
  sample: { fontSize: '28px', lineHeight: '32px', fontWeight: tokens.fontWeightSemibold },
  chips: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: tokens.spacingHorizontalM,
    margin: 0,
    padding: 0,
    listStyle: 'none',
  },
  chip: { display: 'flex', alignItems: 'center', gap: tokens.spacingHorizontalS },
  dot: {
    width: '24px',
    height: '24px',
    flexShrink: 0,
    borderRadius: tokens.borderRadiusMedium,
    border: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke1}`,
  },
  name: { margin: 0, fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  note: { margin: 0, color: tokens.colorNeutralForeground2, fontSize: tokens.fontSizeBase200 },
  values: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS, margin: 0 },
  code: { fontFamily: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace", color: tokens.colorNeutralForeground1 },
  // 32 px: Gloock is drawn only at display sizes (ADR-0064).
  specimen: {
    margin: 0,
    fontSize: '32px',
    lineHeight: '40px',
    color: tokens.colorNeutralForeground1,
    overflowWrap: 'anywhere',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    margin: 0,
    paddingInlineStart: tokens.spacingHorizontalXL,
    maxWidth: '72ch',
    color: tokens.colorNeutralForeground1,
  },
  columns: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))',
    columnGap: tokens.spacingHorizontalXXL,
    rowGap: tokens.spacingVerticalXS,
    margin: 0,
    paddingInlineStart: tokens.spacingHorizontalXL,
    color: tokens.colorNeutralForeground1,
  },
  refs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM, margin: 0 },
});

/** The badge each state of an approved component carries, in words as well as colour. */
const STATE_COLOURS: Readonly<Record<ComponentState, 'success' | 'warning'>> = { built: 'success', chosen: 'warning' };

/** A section of the page: its heading, with the anchor the contents link to, and its content. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={s.section}>
      <h2 id={`${id}-title`} className={s.h2}>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A link that opens apart, in a new tab, telling no one where it came from, and saying so to a screen reader. */
function External({ href, children }: { href: string; children: ReactNode }) {
  const s = useStyles();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={s.link}>
      {children}
      <Open12Regular className={s.external} aria-label="(opens in a new tab)" />
    </a>
  );
}

/** The day something was decided. */
function Decided({ day, what = 'Decided' }: { day: string; what?: string }) {
  const s = useStyles();
  return (
    <p className={s.note}>
      {`${what} `}
      <time dateTime={day}>{day}</time>
    </p>
  );
}

/** Where a decision was made: its issues, pull requests and ADRs on GitHub. */
function Refs({ refs }: { refs: readonly DecisionRef[] | undefined }) {
  const s = useStyles();
  if (!refs?.length) return null;
  return (
    <p className={s.refs}>
      {refs.map((ref) => (
        <External key={ref.href} href={ref.href}>
          {ref.label}
        </External>
      ))}
    </p>
  );
}

/** A canvas page's link, named by what the page holds. */
function CanvasLink({ anchor }: { anchor: string }) {
  const page = CANVAS_PAGES.find((each) => each.anchor === anchor);
  if (!page) return null;
  return <External href={canvasPageUrl(page.anchor)}>{page.title}</External>;
}

/** A group of the sky material's colours: each swatch beside its name, values and role; an hour shows its deep tone. */
function SkyGroup({ id, title, tokens: group }: { id: string; title: string; tokens: readonly SkyToken[] }) {
  const s = useStyles();
  return (
    <>
      <h3 className={s.h3} id={id}>
        {title}
      </h3>
      <ul className={s.grid} aria-labelledby={id}>
        {group.map((token) => (
          <li key={token.name} className={mergeClasses(s.card, 'sky-squircle')}>
            <div className={s.swatch} style={{ backgroundColor: token.hex }} aria-hidden data-sky={token.name}>
              {token.deep && (
                <span className={s.sample} style={{ color: token.deep }}>
                  Aa
                </span>
              )}
            </div>
            <p className={s.name}>{token.name}</p>
            <p className={s.values}>
              <code className={s.code}>{token.hex}</code>
              {token.deep && <code className={s.code}>{`deep ${token.deep}`}</code>}
            </p>
            <p className={s.note}>{token.role}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * The element an address's anchor names, such as `#rules`, or null. The anchor is read as an id, never as a selector,
 * and one that can't be decoded names nothing.
 */
function anchored(hash: string): HTMLElement | null {
  if (hash.length < 2) return null;
  try {
    return document.getElementById(decodeURIComponent(hash.slice(1)));
  } catch {
    return null;
  }
}

/**
 * Xomoni's design material in the console (#643): the one place the design system is documented while it is
 * designed. Where it stands, with the design canvas and its pages; the rules decided, each with its day, the banned
 * defaults of the AI look, the logo's colours and the issues, pull requests and ADRs behind them; the sky material, the
 * design system being drawn (its grounds, text, hours, night, sun and danger with their values, its type, corners,
 * depth, focus and icons); the colours and fonts the site is painted with today, each marked as today's and to be
 * replaced, the fonts drawn in themselves and marked as banned; the components approved so far; and what is still to
 * decide. A link to one of its sections, such as `#rules`, brings that section into view once the page has streamed
 * in, which the browser alone does too early. View-only: everything is `domain/materials.ts`'s plain data, so a
 * decision changes the data and never this layout. Only a super-admin sees it, as every console page.
 */
export function Materials() {
  const s = useStyles();
  useEffect(() => {
    anchored(window.location.hash)?.scrollIntoView();
  }, []);
  return (
    <ConsolePage
      title="Sky material"
      description="Xomoni’s design system and design material in one place: what is decided, what is in use today, and what is still open."
    >
      <nav aria-label="On this page">
        <ul className={s.contents}>
          {MATERIALS_SECTIONS.map((section) => (
            <li key={section.id}>
              <a href={`#${section.id}`} className={s.link}>
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Section id="status" title="Status">
        <p className={s.lead}>{DESIGN_STATUS}</p>
        <p className={s.text}>
          <External href={DESIGN_CANVAS_URL}>Open the design canvas</External>
        </p>
        <h3 className={s.h3} id="canvas-pages">
          Its pages
        </h3>
        <ul className={s.list} aria-labelledby="canvas-pages">
          {CANVAS_PAGES.map((page) => (
            <li key={page.anchor}>
              <CanvasLink anchor={page.anchor} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="rules" title="Rules decided">
        <ul className={s.stack} aria-label="Rules">
          {DESIGN_RULES.map((rule) => (
            <li key={rule.id} id={rule.id} className={mergeClasses(s.card, 'sky-squircle')}>
              <h3 className={s.h3}>{rule.title}</h3>
              <Decided day={rule.decided} />
              <p className={s.text}>{rule.text}</p>
              {rule.list && (
                <>
                  <h4 className={s.h4} id={`${rule.id}-list`}>
                    {rule.list.title}
                  </h4>
                  <ul className={s.columns} aria-labelledby={`${rule.id}-list`}>
                    {rule.list.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </>
              )}
              {rule.colours && (
                <ul className={s.chips} aria-label="The logo’s colours">
                  {rule.colours.map((colour) => (
                    <li key={colour.hex} className={s.chip}>
                      <span className={s.dot} style={{ backgroundColor: colour.hex }} aria-hidden />
                      <span className={s.name}>{colour.name}</span>
                      <code className={s.code}>{colour.hex}</code>
                    </li>
                  ))}
                </ul>
              )}
              {rule.page && (
                <p className={s.text}>
                  <Link href={rule.page.href} className={s.link}>
                    {rule.page.label}
                  </Link>
                </p>
              )}
              <Refs refs={rule.refs} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="sky" title="Sky material (the design system)">
        <div className={s.head}>
          <p className={s.text}>The material of the Time of day direction, drawn element by element.</p>
          <Badge appearance="tint" color="warning">
            {SKY_STATE}
          </Badge>
        </div>
        <p className={s.text}>
          <CanvasLink anchor={SKY_CANVAS_PAGE} />
        </p>
        {SKY_COLOURS.map((group, index) => (
          <SkyGroup key={group.title} id={`sky-group-${index}`} title={group.title} tokens={group.tokens} />
        ))}
        <h3 className={s.h3} id="sky-type">
          Type
        </h3>
        <ul className={s.grid} aria-labelledby="sky-type">
          {SKY_TYPE.map((face) => (
            <li key={face.name} className={mergeClasses(s.card, 'sky-squircle')}>
              <p className={s.name}>{face.name}</p>
              <p className={s.note}>{face.use}</p>
              <p className={s.note}>{face.license}</p>
            </li>
          ))}
        </ul>
        <h3 className={s.h3} id="sky-properties">
          Corners, depth, focus and icons
        </h3>
        <ul className={s.grid} aria-labelledby="sky-properties">
          {SKY_PROPERTIES.map((property) => (
            <li key={property.title} className={mergeClasses(s.card, 'sky-squircle')}>
              <p className={s.name}>{property.title}</p>
              <p className={s.note}>{property.text}</p>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="today" title="The material today">
        <div className={s.head}>
          <p className={s.text}>
            What the home page is painted with now: its colours, still to be replaced, and its fonts.
          </p>
          <Badge appearance="tint" color="informative">
            Today, to be replaced by the design system
          </Badge>
        </div>
        <h3 className={s.h3} id="today-colours">
          Colours
        </h3>
        <ul className={s.grid} aria-labelledby="today-colours">
          {MATERIAL_COLOURS.map((colour) => (
            <li key={colour.name} className={mergeClasses(s.card, 'sky-squircle')}>
              <div className={s.swatch} style={{ background: colour.paint }} aria-hidden data-swatch={colour.name} />
              <p className={s.name}>{colour.name}</p>
              <p className={s.values}>
                {colour.values.map((value) => (
                  <code key={value} className={s.code}>
                    {value}
                  </code>
                ))}
              </p>
              <p className={s.note}>{colour.role}</p>
            </li>
          ))}
        </ul>
        <h3 className={s.h3} id="today-fonts">
          Fonts
        </h3>
        <p className={s.text}>
          {`Sky material’s own since #645. ${FONTS_REPLACED_BY.join(' and ')} replaced ${REPLACED_FONTS.slice(0, -1).join(', ')} and ${REPLACED_FONTS.slice(-1).join('')}, each on the banned list.`}
        </p>
        <ul className={s.grid} aria-labelledby="today-fonts">
          {MATERIAL_FONTS.map((font) => (
            <li key={font.id} className={mergeClasses(s.card, 'sky-squircle')}>
              <p className={s.specimen} style={{ fontFamily: TYPEFACE_FAMILIES[font.id] }} data-typeface={font.id}>
                {font.name}
              </p>
              <p className={s.note}>{font.use}</p>
              <div>
                <Badge appearance="tint" color="success">
                  Sky material
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="components" title="Approved components">
        <ul className={s.grid} aria-label="Approved components">
          {APPROVED_COMPONENTS.map((component) => (
            <li key={component.id} id={component.id} className={mergeClasses(s.card, 'sky-squircle')}>
              <h3 className={s.h3}>{component.name}</h3>
              <div>
                <Badge appearance="tint" color={STATE_COLOURS[component.state]}>
                  {COMPONENT_STATE_LABELS[component.state]}
                </Badge>
              </div>
              <Decided day={component.decided} what="Approved" />
              <ul className={s.list}>
                {component.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              {component.canvas && (
                <p className={s.text}>
                  <CanvasLink anchor={component.canvas} />
                </p>
              )}
              <Refs refs={component.refs} />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="to-decide" title="To decide">
        <p className={s.text}>What the design system leaves open today.</p>
        <ul className={s.list} aria-label="Open questions">
          {TO_DECIDE.map((question) => (
            <li key={question.title}>
              <div className={s.head}>
                <strong>{question.title}</strong>
                <Badge appearance="tint" color="informative">
                  Open
                </Badge>
              </div>
              {question.note && <p className={s.note}>{question.note}</p>}
              {question.canvas && (
                <p className={s.note}>
                  <CanvasLink anchor={question.canvas} />
                </p>
              )}
            </li>
          ))}
        </ul>
      </Section>
    </ConsolePage>
  );
}
