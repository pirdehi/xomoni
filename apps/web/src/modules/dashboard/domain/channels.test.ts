import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_GROUP,
  BRAND_FIRST_SECTIONS,
  CHANNELS_REPORT,
  MY_CHANNELS_LABEL,
  X_CHANNEL_LABEL,
  X_PLACES,
  brandFirstWords,
  isXPlace,
} from './channels';
import { SECTIONS, type SectionId, sectionFromSlug } from './sections';

const place = (id: SectionId) => SECTIONS.find((section) => section.id === id)!;

describe('My Channels, the menu while the brand book is on (#676)', () => {
  it('is named My Channels, with the report first, then X', () => {
    expect(MY_CHANNELS_LABEL).toBe('My Channels');
    expect(CHANNELS_REPORT.label).toBe('Report');
    expect(CHANNELS_REPORT.hint).toBe('All channels');
    expect(X_CHANNEL_LABEL).toBe('X');
    expect(BRAND_FIRST_SECTIONS[0]).toBe('reports');
  });

  it('gives X its eleven places, in the dashboard’s order, the report no longer among them', () => {
    expect(X_PLACES).toEqual([
      'overview',
      'audience',
      'content',
      'engagement',
      'reach',
      'library',
      'comments',
      'cleanup',
      'watch',
      'activity',
      'health',
    ]);
    expect(X_PLACES).toHaveLength(11);
    expect(X_PLACES).not.toContain('reports');
    expect(X_PLACES.map((id) => place(id).label)).toEqual([
      'Overview',
      'Audience',
      'Content',
      'Engagement',
      'Reach',
      'Library',
      'Comments',
      'Cleanup',
      'Watch',
      'Activity',
      'Account health',
    ]);
  });

  it('moves Reports to the top as the report across all channels, at its own address', () => {
    expect(CHANNELS_REPORT.section).toBe('reports');
    expect(sectionFromSlug('reports')?.id).toBe('reports');
    expect(isXPlace('reports')).toBe(false);
  });

  it('leaves Account as it was: Browsers and Settings', () => {
    expect(ACCOUNT_GROUP.label).toBe('Account');
    expect(ACCOUNT_GROUP.sections).toEqual(['browsers', 'settings']);
    expect(isXPlace('browsers')).toBe(false);
    expect(isXPlace('settings')).toBe(false);
  });

  it('keeps every place of the dashboard, each once: none removed, none added', () => {
    expect([...BRAND_FIRST_SECTIONS].sort()).toEqual(SECTIONS.map((section) => section.id).sort());
    expect(new Set(BRAND_FIRST_SECTIONS).size).toBe(BRAND_FIRST_SECTIONS.length);
    expect(BRAND_FIRST_SECTIONS).toEqual(['reports', ...X_PLACES, 'browsers', 'settings']);
  });

  it('keeps each place at its own address', () => {
    for (const id of BRAND_FIRST_SECTIONS) expect(sectionFromSlug(id === 'overview' ? undefined : id)?.id).toBe(id);
  });

  it('knows X’s places, which open its disclosure, and only them', () => {
    for (const id of X_PLACES) expect(isXPlace(id), id).toBe(true);
    expect(SECTIONS.filter((section) => isXPlace(section.id)).map((section) => section.id)).toEqual(X_PLACES);
  });

  it('heads the report with words for every channel, saying only X has data today', () => {
    const words = brandFirstWords(place('reports'));
    expect(words.label).toBe('Report');
    expect(words.summary).toMatch(/all your channels/);
    expect(words.summary).toMatch(/only X has data/);
  });

  it('leaves every other place’s heading and sentence its own', () => {
    for (const section of SECTIONS.filter((s) => s.id !== 'reports'))
      expect(brandFirstWords(section)).toEqual({ label: section.label, summary: section.summary });
    // The dashboard's own words for Reports are untouched, for the menu while the brand book is off.
    expect(place('reports').label).toBe('Reports');
  });
});
