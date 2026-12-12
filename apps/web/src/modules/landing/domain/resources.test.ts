import { describe, expect, it } from 'vitest';
import {
  RESOURCES_PAGE,
  RESOURCES_PATH,
  RESOURCE_CHANNELS,
  RESOURCE_CHANNEL_IDS,
  channelItems,
  channelLive,
} from './resources';

describe('Resources (#688)', () => {
  it('has the blog, the podcast and videos, in that order, at /resources', () => {
    expect(RESOURCES_PATH).toBe('/resources');
    expect(RESOURCE_CHANNEL_IDS).toEqual(['blog', 'podcast', 'videos']);
    expect(RESOURCE_CHANNELS.map((channel) => [channel.id, channel.name])).toEqual([
      ['blog', 'Blog'],
      ['podcast', 'Podcast'],
      ['videos', 'Videos'],
    ]);
  });

  it('publishes nothing yet: every channel is empty and coming soon, with nothing invented to fill it', () => {
    for (const channel of RESOURCE_CHANNELS) {
      expect(channel.items, channel.id).toEqual([]);
      expect(channelLive(channel), channel.id).toBe(false);
      expect(channelItems(channel), channel.id).toEqual([]);
    }
    expect(RESOURCES_PAGE.soon).toBe('Coming soon');
  });

  it('says honestly, per channel, that its first pieces are on their way and where they will be', () => {
    expect(RESOURCE_CHANNELS.map((channel) => `${channel.empty.title} ${channel.empty.body}`)).toEqual([
      'The first articles are being written. They will appear here, newest first.',
      'The first episodes are being recorded. Listen here or in your podcast app.',
      'The first videos are being made. Watch them here, with captions.',
    ]);
    // No date, number, name or guest is promised.
    const words = JSON.stringify([RESOURCES_PAGE, RESOURCE_CHANNELS]);
    expect(words).not.toMatch(/\d{4}|\bweekly\b|\bevery (week|month)\b|\bwith [A-Z][a-z]+ [A-Z]/);
  });

  it('has a description short enough for search results', () => {
    expect(RESOURCES_PAGE.description.length).toBeGreaterThan(50);
    expect(RESOURCES_PAGE.description.length).toBeLessThan(160);
    expect(RESOURCES_PAGE.title).toBe('Learn to build your brand');
  });

  it('lists a channel’s pieces newest first once it has some, and is live then', () => {
    const channel = {
      items: [
        { title: 'Older', summary: 'An older piece.', href: '/resources/older', published: '2027-01-02' },
        { title: 'Newer', summary: 'A newer piece.', href: 'https://example.com/newer', published: '2027-02-01' },
      ],
    };
    expect(channelLive(channel)).toBe(true);
    expect(channelItems(channel).map((item) => item.title)).toEqual(['Newer', 'Older']);
    // The channel's own list is left as it was.
    expect(channel.items.map((item) => item.title)).toEqual(['Older', 'Newer']);
  });

  it('never lists a piece whose address is a script, another scheme or another site by `//`', () => {
    const bad = ['javascript:alert(1)', 'data:text/html,x', 'http://example.com', '//evil.example', 'https://', ''];
    const channel = {
      items: bad.map((href, i) => ({ title: `Bad ${String(i)}`, summary: '', href, published: '2027-01-01' })),
    };
    expect(channelItems(channel)).toEqual([]);
  });
});
