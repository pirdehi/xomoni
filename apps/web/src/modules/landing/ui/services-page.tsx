// The services' pages (#638): the hub at `/services`, the four services as one journey (Discovery first since #688),
// and one landing page per service on one template: the hero, the problem, what you get, how it works, its levels, privacy, questions, the
// other services and the closing call to action. Painted as the home page's How it works is, with its fonts and its
// glass (`services.module.css`), each service marked by its emblem in its hour of Sky material's day. A server component
// with no client code but the site's header: every status is worked out on the server from the brand book's switch
// (`BRAND_BOOK`) and the five tests' (`BRAND_TESTS_V2`), so a page never shows as open what isn't.
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';
import { SkyIcon } from '@/shared/ui/sky-icon';
import { SERVICE_STATUS_LABEL, type ServiceStatus } from '../domain/home';
import {
  type Headline,
  type Service,
  type ServiceId,
  SERVICES,
  SERVICES_HUB,
  SERVICES_PATH,
  faqOf,
  otherServices,
  servicePath,
  serviceStatus,
} from '../domain/services';
import { type Action, serviceActions } from './actions';
import { HERO_FONT_CLASSES } from './hero-fonts';
import css from './services.module.css';

/** A heading's words with its italic ending, which is only a look: screen readers read one sentence. */
function Words({ headline }: { headline: Headline }) {
  return (
    <>
      {headline.lead} <em>{headline.em}</em>
    </>
  );
}

/** Where something stands, as a chip; `home.ts`' words for the status. */
function Chip({ status }: { status: ServiceStatus }) {
  return (
    <span className={css.chip} data-status={status}>
      {SERVICE_STATUS_LABEL[status]}
    </span>
  );
}

/**
 * Each service's emblem, one of Sky material's icons. Discovery's is the search glass until Sky material's door icon
 * arrives with the new header (#687).
 */
const SERVICE_EMBLEM = {
  discovery: 'search',
  'brand-book': 'book',
  footprint: 'footprint',
  planning: 'plan',
} as const satisfies Record<ServiceId, string>;

/** A service's emblem: its icon in its hour's deep tone on its hour's wash, a decoration beside its name. */
function Emblem({ service }: { service: Service }) {
  return (
    <span className={css.emblem} data-hour={service.hour} aria-hidden>
      <SkyIcon name={SERVICE_EMBLEM[service.id]} size={20} />
    </span>
  );
}

/** The arrow in the way in's pill. */
function Arrow() {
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
        <path d="M3 8h10M9 4l4 4-4 4" />
      </svg>
    </span>
  );
}

/** The way in and the link beside it. */
function Actions({ primary, secondary }: { primary: Action; secondary: Action }) {
  return (
    <div className={css.actions}>
      <Link href={primary.href} className={css.primary}>
        {primary.label}
        <Arrow />
      </Link>
      <Link href={secondary.href} className={css.secondary}>
        {secondary.label}
      </Link>
    </div>
  );
}

/** A section under the hero, named by its heading. */
function Section({ id, title, lead, children }: { id: string; title: ReactNode; lead?: string; children: ReactNode }) {
  const heading = `${id}-title`;
  return (
    <section id={id} className={css.section} aria-labelledby={heading}>
      <div className={css.sectionHead}>
        <h2 id={heading} className={css.h2}>
          {title}
        </h2>
        {lead && <p className={css.lead}>{lead}</p>}
      </div>
      {children}
    </section>
  );
}

/** A service's card, linking to its page: on the hub, with its place in the journey, and at the end of each page. */
function ServiceCard({
  service,
  brandBook,
  fiveTests,
  step,
}: {
  service: Service;
  brandBook: boolean;
  fiveTests: boolean;
  step?: number;
}) {
  return (
    <li className={`${css.card} ${css.serviceCard}`} data-hour={service.hour}>
      <div className={css.cardTop}>
        <Emblem service={service} />
        <Chip status={serviceStatus(service, brandBook, fiveTests)} />
      </div>
      <p className={css.journey}>{step ? `${step} · ${service.journey}` : service.journey}</p>
      <h3 className={css.cardTitle}>
        <Link href={servicePath(service.id)} className={css.serviceLink}>
          {service.name}
        </Link>
      </h3>
      <p className={css.cardText}>{service.tagline}.</p>
      <p className={css.more} aria-hidden>
        Explore →
      </p>
    </li>
  );
}

/** The page's end: the painting's night, its heading and its calls to action. */
function Closing({ headline, primary, secondary }: { headline: Headline; primary: Action; secondary: Action }) {
  return (
    <section className={css.closing} aria-labelledby="closing-title">
      <div className={css.closingInner}>
        <h2 id="closing-title" className={css.h2}>
          <Words headline={headline} />
        </h2>
        <Actions primary={primary} secondary={secondary} />
      </div>
    </section>
  );
}

/**
 * `/services`: the four services as one journey (what drives you, who you are, what you've left behind, how you show
 * up next), each with where it stands and a link to its page. `brandBook` is the brand book's switch and `fiveTests` the
 * five tests' (#688), as the server read them.
 */
export function ServicesHubPage({ brandBook, fiveTests = false }: { brandBook: boolean; fiveTests?: boolean }) {
  const { primary, secondary } = serviceActions(null, brandBook);
  return (
    <>
      <SiteHeader hero={{ action: primary }} />
      <main className={`${css.page} ${HERO_FONT_CLASSES}`}>
        <section className={css.hero} aria-labelledby="services-title">
          <div className={css.heroInner}>
            <p className={css.eyebrow}>{SERVICES_HUB.eyebrow}</p>
            <h1 id="services-title" className={css.title}>
              <Words headline={SERVICES_HUB.headline} />
            </h1>
            <p className={css.subline}>{SERVICES_HUB.subline}</p>
            <Actions primary={primary} secondary={secondary} />
          </div>
        </section>
        <Section id="journey" title="One journey, four steps">
          <ol className={css.grid} aria-label="Xomoni’s services">
            {SERVICES.map((service, i) => (
              <ServiceCard
                key={service.id}
                service={service}
                brandBook={brandBook}
                fiveTests={fiveTests}
                step={i + 1}
              />
            ))}
          </ol>
        </Section>
        <Closing
          headline={SERVICES_HUB.closing}
          primary={primary}
          secondary={{ label: 'Read about the brand book', href: servicePath('brand-book') }}
        />
      </main>
      <SiteFooter />
    </>
  );
}

/**
 * `/services/<id>`: one service's landing page. Every deliverable and level carries its own chip, so what isn't live
 * says *Coming next*, and what opens with the brand book says *Opening soon* while its switch (`brandBook`) is off.
 * What opens with the five tests (Discovery, #688) is open only while their switch (`fiveTests`) is on too.
 * Its questions count the brand book's tests as the five tests' switch says (`fiveTests`, #680).
 */
export function ServicePage({
  service,
  brandBook,
  fiveTests = false,
}: {
  service: Service;
  brandBook: boolean;
  fiveTests?: boolean;
}) {
  const { primary, secondary } = serviceActions(service.id, brandBook);
  return (
    <>
      <SiteHeader hero={{ action: primary }} />
      <main className={`${css.page} ${HERO_FONT_CLASSES}`} data-service={service.id}>
        <section className={css.hero} aria-labelledby="service-title">
          <div className={css.heroInner}>
            <p className={css.eyebrow}>
              <Link href={SERVICES_PATH} className={css.crumb}>
                Services
              </Link>{' '}
              · {service.name}
            </p>
            <div className={css.heroMark}>
              <Emblem service={service} />
              <Chip status={serviceStatus(service, brandBook, fiveTests)} />
            </div>
            <h1 id="service-title" className={css.title}>
              <Words headline={service.headline} />
            </h1>
            <p className={css.subline}>{service.subline}</p>
            <Actions primary={primary} secondary={{ label: 'How it works', href: '#how' }} />
          </div>
        </section>

        <Section id="problem" title="Sound familiar?">
          <ul className={css.grid}>
            {service.pains.map((pain, i) => (
              <li key={pain.title} className={css.card}>
                <span className={css.pain} aria-hidden>
                  {i + 1}
                </span>
                <h3 className={css.cardTitle}>{pain.title}</h3>
                <p className={css.cardText}>{pain.body}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="what-you-get" title="What you get" lead={service.gets.intro}>
          <ul className={css.grid}>
            {service.gets.items.map((item) => {
              const status = serviceStatus(item, brandBook, fiveTests);
              return (
                <li key={item.title} className={css.card} data-status={status}>
                  <div className={css.cardTop}>
                    <Chip status={status} />
                  </div>
                  <h3 className={css.cardTitle}>{item.title}</h3>
                  <p className={css.cardText}>{item.body}</p>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section id="how" title="How it works">
          <ol className={`${css.grid} ${css.steps}`}>
            {service.steps.map((step) => (
              <li key={step.title} className={`${css.card} ${css.step}`}>
                <h3 className={css.cardTitle}>{step.title}</h3>
                <p className={css.cardText}>{step.body}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="levels" title={service.levels.heading} lead={service.levels.intro}>
          <ul className={css.grid}>
            {service.levels.items.map((level) => {
              const status = serviceStatus(level, brandBook, fiveTests);
              return (
                <li key={level.title} className={css.card} data-status={status}>
                  <div className={css.cardTop}>
                    <h3 className={css.cardTitle}>{level.title}</h3>
                    <Chip status={status} />
                  </div>
                  <ul className={css.list}>
                    {level.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ul>
        </Section>

        <Section id="privacy" title="Your data">
          <div className={css.card}>
            <ul className={css.list}>
              {service.privacy.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <Link href="/privacy" className={css.textLink}>
              Read the privacy policy
            </Link>
          </div>
        </Section>

        <Section id="questions" title="Questions">
          <div className={css.faq}>
            {faqOf(service, fiveTests).map((question) => (
              <details key={question.title} className={css.fold}>
                <summary>{question.title}</summary>
                <p>
                  {question.body}
                  {question.link && (
                    <>
                      {' '}
                      <Link href={question.link.href} className={css.textLink}>
                        {question.link.label}
                      </Link>
                    </>
                  )}
                </p>
              </details>
            ))}
          </div>
        </Section>

        <Section id="more" title="The other services">
          <ul className={css.grid}>
            {otherServices(service.id).map((other) => (
              <ServiceCard key={other.id} service={other} brandBook={brandBook} fiveTests={fiveTests} />
            ))}
          </ul>
        </Section>

        <Closing headline={service.closing} primary={primary} secondary={secondary} />
      </main>
      <SiteFooter />
    </>
  );
}
