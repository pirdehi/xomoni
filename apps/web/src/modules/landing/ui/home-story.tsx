// The home page below How it works (the redesign the founder approved on 2026-12-05, desktop and phone): the hero's sky
// carried on through a day, telling the founder's story in order. Each step has its chapter, then why Xomoni exists,
// how data is kept, the questions people ask first, and the last call to action:
//   noon         the brand book (`#brand-book`)
//   afternoon    the content strategy (`#strategy`)
//   golden hour  the publishing rhythm (`#rhythm`)
//   dusk         the digital footprint (`#footprint`), with everything about X: the tools, how the extension works there,
//                its safety rules (`#safety`, an older address), the risk and the install button
//   night        the values (`#values`), privacy (`#privacy`) and the questions (`#faq`)
//   dawn         the first step (`#start`), with the hero's door far away
//
// A server component, painted as the hero is (ADR-0053, ADR-0056): static SVG from the seeded geometry of
// `domain/day-sky.ts` and the pictures of `story-art.tsx`, styled by `home-story.module.css`. Only the install button,
// which reads the device and the stores, runs in the browser (`story-install.tsx`). Nothing here moves, so it needs no
// pause control (WCAG 2.2.2).
//
// The words that say where a part of the service stands, the brand book's two required lines, the safety rules, the
// default pace, the risk, what is kept where and the questions are the same as before the redesign (`content.ts`,
// `domain/`), so the page still never says the brand book is open while its switch (`BRAND_BOOK`) is off.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BRAND_BOOK_CONTENTS, BRAND_BOOK_LINKS, BRAND_BOOK_SECTION_COUNT } from '@/modules/brand/ui/facts';
import { type BandSky, type SkyBand, bandSky } from '../domain/day-sky';
import {
  SERVICE_STATUS_LABEL,
  SERVICE_STEPS,
  type ServiceStatus,
  type ServiceStep,
  partText,
  statusOf,
  stepById,
} from '../domain/home';
import { TOOLS, TOOL_STATUS_LABEL } from '../domain/tools';
import { type Action, homeActions } from './actions';
import {
  ALWAYS,
  BRAND_DATA,
  BRAND_PRIVACY_LINE,
  BRAND_PRIVACY_LINK,
  LIMITS,
  NEVER,
  NOT_A_DIAGNOSIS,
  RISK_LINE,
  STAYS,
  SYNCS,
  X_STEPS,
  closingFor,
  faqFor,
} from './content';
import { DashboardShot } from './dashboard-shot';
import { HERO_FONT_CLASSES } from './hero-fonts';
import { CloudBody } from './hero-scene';
import css from './home-story.module.css';
import {
  BookArt,
  Constellation,
  DoorArt,
  EXAMPLE_PILLARS,
  FootprintsArt,
  IslandsArt,
  StoryDefinitions,
  SunArc,
  WEEK,
} from './story-art';
import { HomeDock } from './home-dock';
import { StoryInstall } from './story-install';

/** Each band's two skies, computed once per server process: they are the same every time. */
const SKIES = Object.fromEntries(
  (['book', 'strategy', 'rhythm', 'footprint', 'values', 'trust', 'questions', 'start'] as const).map((band) => [
    band,
    { wide: bandSky(band, 'wide'), narrow: bandSky(band, 'narrow') },
  ]),
) as Record<SkyBand, { wide: BandSky; narrow: BandSky }>;

const GLOW: Readonly<Record<BandSky['glows'][number]['tint'], [string, number]>> = {
  sun: ['#fff1d0', 0.6],
  violet: ['#7b6fb0', 0.22],
  dawn: ['#ffe7b8', 0.85],
};

/** One canvas of a band's sky: its glows, stars and clouds over the band's own colours. */
function SkyCanvas({ sky, size }: { sky: BandSky; size: 'wide' | 'narrow' }) {
  const { width, height } = sky.canvas;
  const paint = size === 'wide' ? 'story' : 'story-fine';
  return (
    <svg
      className={size === 'wide' ? css.skyWide : css.skyNarrow}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
      aria-hidden
    >
      {sky.glows.map((g, i) => {
        const [colour, opacity] = GLOW[g.tint];
        const id = `glow-${size}-${g.tint}-${i}-${g.cx}-${g.cy}`;
        return (
          <g key={id}>
            <defs>
              <radialGradient id={id}>
                <stop offset="0" stopColor={colour} stopOpacity={opacity} />
                <stop offset="1" stopColor={colour} stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse cx={g.cx} cy={g.cy} rx={g.rx} ry={g.ry} fill={`url(#${id})`} />
          </g>
        );
      })}
      {sky.stars.map((s) => (
        <circle key={`${s.x}-${s.y}`} cx={s.x} cy={s.y} r={s.r} fill={s.warm ? '#ffe9c4' : '#ffffff'} opacity="0.8" />
      ))}
      {sky.clouds.map(({ cloud, light }) => (
        <g key={cloud.id} opacity={cloud.spec.opacity}>
          <CloudBody cloud={cloud} light={light} filter={cloud.spec.soft ? `${paint}-paint-soft` : `${paint}-paint`} />
        </g>
      ))}
    </svg>
  );
}

/** A band: its sky behind, then its content. `dark` sets cream words for the dusk, night and dawn bands. */
function Band({
  band,
  id,
  labelledBy,
  dark = false,
  className,
  children,
}: {
  band: SkyBand;
  id: string;
  labelledBy: string;
  dark?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const sky = SKIES[band];
  return (
    <section
      id={id}
      className={[css.band, css[band], dark ? css.dark : '', className].filter(Boolean).join(' ')}
      aria-labelledby={labelledBy}
    >
      <div className={css.sky} aria-hidden>
        <SkyCanvas sky={sky.wide} size="wide" />
        <SkyCanvas sky={sky.narrow} size="narrow" />
      </div>
      {children}
    </section>
  );
}

/** A status chip, in the words `SERVICE_STATUS_LABEL` gives it. */
function Chip({ status }: { status: ServiceStatus }) {
  return (
    <span className={css.chip} data-status={status}>
      {SERVICE_STATUS_LABEL[status]}
    </span>
  );
}

/** A chapter's eyebrow: the step's number, then its name in italics. */
function StepEyebrow({ id }: { id: ServiceStep['id'] }) {
  const step = stepById(id);
  return (
    <p className={css.eyebrow}>
      Step {SERVICE_STEPS.indexOf(step) + 1} <b className={css.eyebrowName}>· {step.title.toLowerCase()}</b>
    </p>
  );
}

/** An arrow in a pill button's round end. */
function Arrow({ down = false }: { down?: boolean }) {
  return (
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
        <path d={down ? 'M8 3v10M4 9l4 4 4-4' : 'M3 8h10M9 4l4 4-4 4'} />
      </svg>
    </span>
  );
}

/**
 * A call to action as a pill, as the hero draws them: a site page through next/link, as the hero's own (so *Sign in*
 * and the way to an account open their window over this page, #605), the page's own section as a plain link.
 */
function Pill({ action, primary = false }: { action: Action; primary?: boolean }) {
  const className = `${css.pill} ${primary ? css.pillPrimary : css.pillGhost}`;
  const content = (
    <>
      {action.label}
      <Arrow down={action.href.startsWith('#')} />
    </>
  );
  return action.href.startsWith('/') ? (
    <Link href={action.href} className={className}>
      {content}
    </Link>
  ) : (
    <a href={action.href} className={className}>
      {content}
    </a>
  );
}

/** A row that scrolls sideways on a phone, its cards snapping in place, and lays out as a grid on a wide screen. */
function Swipe({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    // Focusable, so a keyboard can scroll it on a phone-sized window (axe: scrollable-region-focusable).
    <div className={[css.swipe, className].filter(Boolean).join(' ')} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/** The brand book's chapter, at noon (`#brand-book`): what it holds, by its four layers, and the two required lines. */
function BookChapter({ brandBook }: { brandBook: boolean }) {
  const { opening, layers } = BRAND_BOOK_CONTENTS;
  return (
    <Band band="book" id="brand-book" labelledBy="book-title" className={css.chapter}>
      <div className={css.split}>
        <div className={css.art}>
          <BookArt />
          <div className={css.mocks} aria-label="From an example brand book" role="group">
            <div className={`${css.mock} ${css.glass}`} data-at="top-left">
              <span className={css.mockKey}>Archetype</span>
              <span className={css.mockTitle}>The Guide</span>
              <span className={css.mockText}>Calm, clear, generous with what you know.</span>
            </div>
            <div className={`${css.mock} ${css.glass}`} data-at="top-right">
              <span className={css.mockKey}>Core values</span>
              <span className={css.valueChips}>
                <span>Curiosity</span>
                <span>Craft</span>
                <span>Generosity</span>
                <span>Courage</span>
              </span>
            </div>
            <div className={`${css.mock} ${css.glass}`} data-at="bottom-right">
              <span className={css.mockKey}>Palette · contrast checked</span>
              <span className={css.swatches} aria-hidden>
                {['#173a34', '#c24a1c', '#f7c67e', '#f4efe6', '#5a7fd6'].map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
            </div>
          </div>
        </div>
        <div className={css.words}>
          <StepEyebrow id="brand-book" />
          <h2 id="book-title" className={css.title}>
            Who you are, <em>written down.</em>
          </h2>
          <p className={css.lede}>
            Xomoni’s brand AI writes it from your tests and your interview, section by section:{' '}
            {BRAND_BOOK_SECTION_COUNT} sections about you, yours to edit, keep in versions and download as a PDF.
          </p>
          <p className={css.status}>
            <Chip status={statusOf('with-brand-book', brandBook)} />
          </p>
          {brandBook && (
            <div className={css.actions}>
              <Pill action={{ label: 'Get your brand book', href: BRAND_BOOK_LINKS.signUp }} primary />
            </div>
          )}
        </div>
      </div>
      <div className={css.inner}>
        <p className={css.swipeHint}>
          It opens with a {opening.map((title) => title.toLowerCase()).join(' and your ')}, then four parts
        </p>
      </div>
      <Swipe label="What your brand book holds" className={css.layers}>
        {layers.map((layer) => (
          <div key={layer.key} className={`${css.layer} ${css.glass}`}>
            <h3 className={css.cardTitle}>{layer.name}</h3>
            <p className={css.layerQuestion}>{layer.question}</p>
            <ul className={css.sectionList}>
              {layer.sections.map((title) => (
                <li key={title}>{title}</li>
              ))}
            </ul>
          </div>
        ))}
      </Swipe>
      <div className={`${css.inner} ${css.notes}`}>
        <p className={css.noteStrong}>{NOT_A_DIAGNOSIS}</p>
        <p className={css.note}>
          {BRAND_PRIVACY_LINE} <a href={BRAND_BOOK_LINKS.privacy}>{BRAND_PRIVACY_LINK}</a>
        </p>
      </div>
    </Band>
  );
}

/** The content strategy's chapter, in the afternoon (`#strategy`): the pillars and plan the brand book holds. */
function StrategyChapter({ brandBook }: { brandBook: boolean }) {
  return (
    <Band band="strategy" id="strategy" labelledBy="strategy-title" className={css.chapter}>
      <div className={`${css.split} ${css.flip}`}>
        <div className={css.art}>
          <IslandsArt />
          <figure className={`${css.pillars} ${css.glass}`}>
            <figcaption className={css.mockKey}>Example pillars</figcaption>
            {EXAMPLE_PILLARS.map((p) => (
              <div key={p.name} className={css.pillar}>
                <span className={css.pillarName}>{p.name}</span>
                <span>{p.share}%</span>
                <span className={css.bar} aria-hidden>
                  <i style={{ width: `${p.share}%` }} />
                </span>
              </div>
            ))}
          </figure>
        </div>
        <div className={css.words}>
          <StepEyebrow id="strategy" />
          <h2 id="strategy-title" className={css.title}>
            What you stand for, <em>turned into what you say.</em>
          </h2>
          <p className={css.lede}>
            Your brand book turns into a plan for LinkedIn and X: the pillars you speak about, your key messages, a bio
            for each profile and a 90-day starter plan.
          </p>
          <ul className={css.tags} aria-label="In your plan">
            <li>Content pillars</li>
            <li>Key messages</li>
            <li>Bios</li>
            <li>90-day starter plan</li>
          </ul>
          <p className={css.status}>
            <Chip status={statusOf(stepById('strategy').opens, brandBook)} />
          </p>
        </div>
      </div>
    </Band>
  );
}

/** The example week's posts, as the rhythm's card lists them. */
const EXAMPLE_POSTS = [
  {
    when: 'Tue · 08:40',
    network: 'LinkedIn',
    what: 'The day I stopped saying yes to everything',
    why: 'Lessons learned · your readers open LinkedIn before work',
  },
  {
    when: 'Thu · 12:30',
    network: 'X',
    what: 'Three things I check before I ship',
    why: 'Craft · a short thread at lunch',
  },
  {
    when: 'Fri · 17:10',
    network: 'LinkedIn',
    what: 'A photo from the studio, and why it matters',
    why: 'Behind the work · the end of the week',
  },
] as const;

/** The publishing rhythm's chapter, at golden hour (`#rhythm`): what to share and when, coming after the brand book. */
function RhythmChapter({ brandBook }: { brandBook: boolean }) {
  const step = stepById('rhythm');
  return (
    <Band band="rhythm" id="rhythm" labelledBy="rhythm-title" className={css.chapter}>
      <div className={css.inner}>
        <div className={css.arc}>
          <SunArc />
        </div>
        <ol className={css.week} aria-label="An example week: posts on Tuesday, Thursday and Friday">
          {WEEK.map((d) => (
            <li
              key={d.day}
              className={css.day}
              data-post={d.post ? '' : undefined}
              data-sun={'sun' in d ? '' : undefined}
            >
              <span className={css.orb} aria-hidden />
              <span>{d.day}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className={css.split}>
        <div className={css.words}>
          <StepEyebrow id="rhythm" />
          <h2 id="rhythm-title" className={css.title}>
            What to share, <em>and when.</em>
          </h2>
          <p className={css.lede}>
            Next, Xomoni will suggest each week what to post, where, and at the hour your audience is listening. Write
            it yourself or start from a draft in your voice. You approve every post and its time, and it goes out only
            through LinkedIn’s or X’s official API.
          </p>
          <p className={css.status}>
            <Chip status={statusOf(step.opens, brandBook)} />
          </p>
          {step.part && <p className={css.part}>{partText(step.part, brandBook)}</p>}
        </div>
        <div>
          <p className={css.swipeHint}>An example week</p>
          <Swipe label="An example week of posts" className={css.posts}>
            {EXAMPLE_POSTS.map((p) => (
              <div key={p.when} className={`${css.post} ${css.glass}`}>
                <div className={css.postWhen}>
                  <span>{p.when}</span>
                  <span className={css.network}>{p.network}</span>
                </div>
                <p className={css.postWhat}>{p.what}</p>
                <p className={css.postWhy}>{p.why}</p>
              </div>
            ))}
          </Swipe>
        </div>
      </div>
    </Band>
  );
}

/**
 * A list of rules or facts in a glass panel, with its own heading, one level under the heading it sits under (`level`),
 * and the list named by it for screen readers.
 */
function FactList({
  title,
  items,
  mark,
  level = 4,
}: {
  title: string;
  items: readonly string[];
  mark: 'yes' | 'no' | 'dot';
  level?: 3 | 4;
}) {
  const Heading = level === 3 ? 'h3' : 'h4';
  return (
    <div className={`${css.facts} ${css.glass}`}>
      <Heading className={css.factsTitle}>{title}</Heading>
      <ul className={css.factList} data-mark={mark} aria-label={title}>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The digital footprint's chapter, at dusk (`#footprint`, with the older `#tools`, `#what` and `#places`): the tools on X
 * and LinkedIn with where each stands, the install button, the risk, and, folded, how the extension works on X and its
 * safety rules (`#safety`, an address older pages and messages link to).
 */
function FootprintChapter() {
  return (
    <Band band="footprint" id="footprint" labelledBy="footprint-title" dark className={css.chapter}>
      <span id="tools" className={css.anchor} />
      <span id="what" className={css.anchor} />
      <span id="places" className={css.anchor} />
      <div className={css.split}>
        <div className={css.words}>
          <StepEyebrow id="footprint" />
          <h2 id="footprint-title" className={css.title}>
            Your past, <em>in line with who you are now.</em>
          </h2>
          <p className={css.lede}>
            Years of posts, replies, reposts and likes still speak for you. The Xomoni extension finds them, even past
            the 3,200 posts your profile shows, keeps what still fits your brand and removes the rest, in your own X
            tab, after a preview and a backup.
          </p>
          <p className={css.status}>
            <Chip status="x-today" />
          </p>
        </div>
        <div className={css.art}>
          <FootprintsArt />
          <figure className={`${css.tally} ${css.glass}`}>
            <figcaption className={css.mockKey}>An example preview</figcaption>
            <div className={css.tallyRow}>
              <span>Posts before 2022</span>
              <b>2,314</b>
            </div>
            <div className={css.tallyRow} data-kept="">
              <span>Kept by your rules</span>
              <b>186</b>
            </div>
            <hr />
            <div className={css.tallyRow}>
              <span>To remove</span>
              <b>2,128</b>
            </div>
            <div className={css.tallyRow}>
              <span>Backup</span>
              <span>Ready</span>
            </div>
          </figure>
        </div>
      </div>
      <div className={css.inner}>
        <ul className={css.tools} aria-label="Tools" tabIndex={0}>
          {TOOLS.map((tool) => (
            <li key={tool.id} className={`${css.tool} ${css.glass}`} data-status={tool.status}>
              <span className={css.chip} data-status={tool.status === 'x-today' ? 'x-today' : 'next'}>
                {TOOL_STATUS_LABEL[tool.status]}
              </span>
              <h3 className={css.cardTitle}>{tool.title}</h3>
              <p className={css.toolText}>{tool.body}</p>
            </li>
          ))}
        </ul>
        <StoryInstall />
        <p className={css.risk} role="note" aria-label="The risk">
          {RISK_LINE} Only X decides what happens to an account. <a href="/risks">Read the risks</a>
        </p>
        <details className={`${css.fold} ${css.glass}`}>
          <summary className={css.foldTitle}>
            <h3>How it works on X</h3>
          </summary>
          <p className={css.foldIntro}>
            A careful assistant in your browser, not a bot on a server: Xomoni never sends its own requests to X. The
            extension does the work, in the X tab on your computer and only after you type DELETE; xomoni.com shows and
            plans, but can’t start or approve a deletion.
          </p>
          <ol className={css.xSteps} aria-label="How Xomoni works on X">
            {X_STEPS.map((step) => (
              <li key={step.title}>
                <b>{step.title}</b> {step.body}
              </li>
            ))}
          </ol>
          <figure className={css.shot}>
            <DashboardShot className={css.shotImage} />
          </figure>
        </details>
        <details id="safety" className={`${css.fold} ${css.glass}`}>
          <summary className={css.foldTitle}>
            <h3>Safety on X</h3>
          </summary>
          <p className={css.foldIntro}>
            Under your oversight, within each platform’s limits. No feature and no speed is worth breaking them.
          </p>
          <div className={css.factGrid}>
            <FactList title="On X, Xomoni always" items={ALWAYS} mark="yes" />
            <FactList title="On X, Xomoni never" items={NEVER} mark="no" />
          </div>
          <ul className={css.pace} aria-label="Default pace on X">
            {LIMITS.map(({ value, label }) => (
              <li key={value}>
                <b>{value}</b> <span>{label}</span>
              </li>
            ))}
          </ul>
        </details>
        <p className={css.aside}>
          Xomoni is an independent project, not affiliated with, endorsed by or sponsored by X Corp. or LinkedIn
          Corporation.
        </p>
      </div>
    </Band>
  );
}

/** Why Xomoni exists, at night (`#values`): the person's values as stars that draw Xomoni's figure, and the mission. */
function ValuesSection() {
  return (
    <Band band="values" id="values" labelledBy="values-title" dark className={css.centred}>
      <div className={css.inner}>
        <p className={css.eyebrow}>Why Xomoni exists</p>
        <h2 id="values-title" className={css.title}>
          Show the world <em>what you give.</em>
        </h2>
        <p className={css.lede}>
          A personal brand is your values made visible: in what you share, when you share it, and what you leave behind.
        </p>
        <div className={css.figure}>
          <Constellation />
        </div>
        <p className={css.mission}>Xomoni exists so the value you bring reaches the people it can help.</p>
      </div>
    </Band>
  );
}

/** Privacy for both kinds of data (`#privacy`): X's stays on the computer; the brand book's is kept on Xomoni's server. */
function TrustSection({ brandBook }: { brandBook: boolean }) {
  return (
    <Band band="trust" id="privacy" labelledBy="privacy-title" dark>
      <div className={css.inner}>
        <p className={css.eyebrow}>Privacy</p>
        <h2 id="privacy-title" className={css.title}>
          Yours, <em>and kept that way.</em>
        </h2>
        <p className={css.lede}>
          Two kinds of data, kept two different ways. An account is optional for the tools for X: the extension works
          without one.
        </p>
        <div className={css.trustGrid}>
          <FactList title="Stays on your computer" items={STAYS} mark="dot" level={3} />
          <FactList title="Synced when you sign in" items={SYNCS} mark="dot" level={3} />
          <div className={`${css.facts} ${css.glass}`}>
            <h3 className={css.factsTitle}>Your brand book {!brandBook && <Chip status="soon" />}</h3>
            <ul className={css.factList} data-mark="dot" aria-label="Your brand book">
              {BRAND_DATA.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <p className={css.factsMore}>
              <a href={BRAND_BOOK_LINKS.privacy}>{BRAND_PRIVACY_LINK}</a>
            </p>
          </div>
        </div>
        <p className={css.aside}>
          Delete your account at any time from the dashboard; everything above goes with it. Read the{' '}
          <a href="/privacy">privacy policy</a>.
        </p>
      </div>
    </Band>
  );
}

/** The questions people ask first (`#faq`), for the switch: the brand book's only while it is open. */
function QuestionsSection({ brandBook, fiveTests }: { brandBook: boolean; fiveTests: boolean }) {
  return (
    <Band band="questions" id="faq" labelledBy="faq-title" dark>
      <div className={css.inner}>
        <p className={css.eyebrow}>Questions</p>
        <h2 id="faq-title" className={css.title}>
          Questions people <em>ask first.</em>
        </h2>
        <div className={css.faq}>
          {faqFor(brandBook, fiveTests).map(({ q, a, more }) => (
            <details key={q} className={`${css.question} ${css.glass}`}>
              <summary className={css.foldTitle}>
                <h3>{q}</h3>
              </summary>
              <p className={css.answer}>{a}</p>
              {more && (
                <p className={css.answer}>
                  <a href={more.href}>{more.label}</a>
                </p>
              )}
            </details>
          ))}
        </div>
      </div>
    </Band>
  );
}

/** The last call to action, at dawn (`#start`): the brand book's way in, or an account while it opens soon. */
function StartSection({ brandBook, fiveTests }: { brandBook: boolean; fiveTests: boolean }) {
  const { title, text } = closingFor(brandBook, fiveTests);
  const { primary, secondary } = homeActions(brandBook);
  return (
    <Band band="start" id="start" labelledBy="start-title" dark className={css.centred}>
      <div className={css.inner}>
        <p className={css.eyebrow}>Your first step</p>
        <h2 id="start-title" className={css.title}>
          {title}
        </h2>
        <p className={css.lede}>{text}</p>
        <div className={css.actions} data-dock-hide="">
          <Pill action={primary} primary />
          <Pill action={secondary} />
        </div>
        <div className={css.door}>
          <DoorArt />
        </div>
      </div>
    </Band>
  );
}

/**
 * Everything on the home page below How it works, for the brand book's switch as the server read it (`BRAND_BOOK`,
 * `modules/landing/server/home.ts`): the four chapters, then the values, privacy, the questions and the first step.
 * The questions and the first step count the brand book's tests as the five tests' switch says (`fiveTests`, #680).
 */
export function HomeStory({ brandBook, fiveTests = false }: { brandBook: boolean; fiveTests?: boolean }) {
  return (
    <div className={`${css.story} ${HERO_FONT_CLASSES}`}>
      <StoryDefinitions />
      <BookChapter brandBook={brandBook} />
      <StrategyChapter brandBook={brandBook} />
      <RhythmChapter brandBook={brandBook} />
      <FootprintChapter />
      <ValuesSection />
      <TrustSection brandBook={brandBook} />
      <QuestionsSection brandBook={brandBook} fiveTests={fiveTests} />
      <StartSection brandBook={brandBook} fiveTests={fiveTests} />
      <HomeDock action={homeActions(brandBook).primary} />
    </div>
  );
}
