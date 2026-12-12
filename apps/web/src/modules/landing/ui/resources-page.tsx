// `/resources` (#688): the blog, the podcast and videos, in Sky material (ADR-0064): a card per channel that leads to
// its section, then a section per channel with what it has published, newest first, or, while it has nothing, an honest
// empty state. Nothing here is invented: every list is `domain/resources.ts`' own, empty today. A server component.
import type { ReactNode } from 'react';
import { SiteFooter, SiteHeader } from '@/shared/ui/site-chrome';
import { SkyIcon } from '@/shared/ui/sky-icon';
import {
  RESOURCES_PAGE,
  RESOURCE_CHANNELS,
  type ResourceChannel,
  type ResourceChannelId,
  channelItems,
  channelLive,
} from '../domain/resources';
import css from './resources.module.css';

/**
 * A microphone for the podcast, drawn in Sky material's icon style (filled shapes on the 24 grid, in `currentColor`)
 * until the set has one of its own. Decoration beside the channel's name.
 */
function MicIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" focusable="false" aria-hidden>
      <path d="M12 2a3.5 3.5 0 0 0-3.5 3.5v5.5a3.5 3.5 0 0 0 7 0V5.5A3.5 3.5 0 0 0 12 2z" />
      <path d="M5 10.5a1 1 0 0 1 2 0 5 5 0 0 0 10 0 1 1 0 1 1 2 0 7 7 0 0 1-6 6.93V20h3a1 1 0 1 1 0 2H8a1 1 0 1 1 0-2h3v-2.57a7 7 0 0 1-6-6.93z" />
    </svg>
  );
}

/** Each channel's emblem: the blog's pen, the podcast's microphone and the videos' play mark. */
function ChannelIcon({ id, size }: { id: ResourceChannelId; size: number }): ReactNode {
  if (id === 'podcast') return <MicIcon size={size} />;
  return <SkyIcon name={id === 'blog' ? 'edit' : 'play'} size={size} />;
}

/** A channel's card: its emblem, its name linking to its section, its line and where it stands. */
function ChannelCard({ channel }: { channel: ResourceChannel }) {
  return (
    <li className={`${css.card} sky-squircle`}>
      <span className={css.disc} aria-hidden>
        <ChannelIcon id={channel.id} size={24} />
      </span>
      <h2 className={css.cardTitle}>
        <a href={`#${channel.id}`} className={css.cardLink}>
          {channel.name}
        </a>
      </h2>
      <p className={css.cardText}>{channel.line}</p>
      {!channelLive(channel) && <span className={css.soon}>{RESOURCES_PAGE.soon}</span>}
    </li>
  );
}

/** A channel's section: what it has published, newest first, or its empty state. */
function ChannelSection({ channel }: { channel: ResourceChannel }) {
  const heading = `resources-${channel.id}-title`;
  const items = channelItems(channel);
  return (
    <section id={channel.id} className={css.section} aria-labelledby={heading}>
      <h2 id={heading} className={css.h2}>
        {channel.name}
      </h2>
      {items.length ? (
        <ul className={css.items}>
          {items.map((item) => (
            <li key={item.href} className={`${css.item} sky-squircle`}>
              <h3 className={css.itemTitle}>
                <a href={item.href} className={css.itemLink}>
                  {item.title}
                </a>
              </h3>
              <p className={css.cardText}>{item.summary}</p>
              <time className={css.date} dateTime={item.published}>
                {item.published}
              </time>
            </li>
          ))}
        </ul>
      ) : (
        <div className={`${css.empty} sky-squircle`}>
          <span className={css.emptyDisc} aria-hidden>
            <ChannelIcon id={channel.id} size={20} />
          </span>
          <p className={css.emptyText}>
            <strong>{channel.empty.title}</strong> {channel.empty.body}
          </p>
        </div>
      )}
    </section>
  );
}

/** `/resources`: the page's head, the three channels' cards, and a section per channel. */
export function ResourcesPage() {
  return (
    <>
      <SiteHeader />
      <main className={css.page}>
        <div className={css.wrap}>
          <header className={css.head}>
            <p className={css.kicker}>{RESOURCES_PAGE.kicker}</p>
            <h1 className={css.title}>{RESOURCES_PAGE.title}</h1>
            <p className={css.lead}>{RESOURCES_PAGE.lead}</p>
          </header>
          <ul className={css.channels} aria-label="Channels">
            {RESOURCE_CHANNELS.map((channel) => (
              <ChannelCard key={channel.id} channel={channel} />
            ))}
          </ul>
          {RESOURCE_CHANNELS.map((channel) => (
            <ChannelSection key={channel.id} channel={channel} />
          ))}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
