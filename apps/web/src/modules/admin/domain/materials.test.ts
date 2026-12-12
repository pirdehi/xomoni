import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOGO_COLOURS, TEXT_CONTRAST, contrastRatio } from './brand-book';
import {
  APPROVED_COMPONENTS,
  BANNED_DEFAULTS,
  BANNED_FONTS,
  CANVAS_PAGES,
  COMPONENT_STATE_LABELS,
  DECIDED_2026_12_11,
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
  adrRef,
  canvasPageUrl,
  isBannedFont,
  issueRef,
  pullRef,
} from './materials';
import { CONSOLE_PATHS } from './routes';

/** The website's `src`, where the home page's styles are. */
const SRC = path.join(import.meta.dirname, '..', '..', '..');
const read = (file: string) => readFileSync(path.join(SRC, file), 'utf8').toLowerCase();

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

describe('the design canvas (#643)', () => {
  it('is one Claude artifact, linked by its pages’ anchors', () => {
    expect(DESIGN_CANVAS_URL).toBe('https://claude.ai/artifact/QXmwBmygSrkoSouS5ZrzPh');
    expect(CANVAS_PAGES.map((page) => [page.anchor, page.title])).toEqual([
      ['page-how', 'How it works sketches'],
      ['page-services', 'Services dropdown'],
      ['page-foundations', 'Design system directions'],
      ['page-library', 'Sky material library'],
    ]);
    expect(canvasPageUrl('page-how')).toBe('https://claude.ai/artifact/QXmwBmygSrkoSouS5ZrzPh#page-how');
  });

  it('never lets an anchor change where the link goes', () => {
    for (const odd of ['../x', '#a', 'a b', '"><script>', '?q=1']) {
      const url = new URL(canvasPageUrl(odd));
      expect(url.origin).toBe('https://claude.ai');
      expect(url.pathname).toBe('/artifact/QXmwBmygSrkoSouS5ZrzPh');
      expect(url.search).toBe('');
    }
  });

  it('says where the design system stands', () => {
    expect(DESIGN_STATUS).toBe(
      'The design system is being designed. Each element is drawn on the design canvas, approved, then built.',
    );
  });

  it('points every component and question with a canvas page at one of the canvas’s pages', () => {
    const anchors = new Set(CANVAS_PAGES.map((page) => page.anchor));
    for (const item of [...APPROVED_COMPONENTS, ...TO_DECIDE]) {
      if (item.canvas) expect(anchors.has(item.canvas)).toBe(true);
    }
  });
});

describe('the rules decided (#643)', () => {
  it('lists the seven rules, each dated the day it was decided', () => {
    expect(DESIGN_RULES.map((rule) => rule.title)).toEqual([
      'Direction chosen: Time of day',
      'The painting stays, the material changes',
      'Not the AI default look',
      'Free, public fonts',
      'Light by default',
      'Each element designed for Xomoni',
      'Colours from the logo',
    ]);
    for (const rule of DESIGN_RULES) {
      expect(rule.decided).toBe(DECIDED_2026_12_11);
      expect(rule.decided).toMatch(ISO_DAY);
      expect(rule.id).toMatch(/^rule-[a-z-]+$/);
    }
    expect(new Set(DESIGN_RULES.map((rule) => rule.id)).size).toBe(DESIGN_RULES.length);
  });

  it('bans the AI default look, part by part', () => {
    const rule = DESIGN_RULES.find((each) => each.id === 'rule-not-ai-default')!;
    expect(rule.list?.title).toBe('Banned defaults');
    expect(rule.list?.items).toBe(BANNED_DEFAULTS);
    expect(BANNED_DEFAULTS).toHaveLength(14);
    expect(BANNED_DEFAULTS).toContain('Purple or indigo gradients');
    expect(BANNED_DEFAULTS).toContain('Lucide icons');
    expect(BANNED_DEFAULTS).toContain('Pill buttons on everything');
    // Every banned font is named in the banned defaults.
    const named = BANNED_DEFAULTS.join(' ');
    for (const font of BANNED_FONTS) expect(named).toContain(font);
  });

  it('records the theme rule with its issue, pull request and ADR', () => {
    const rule = DESIGN_RULES.find((each) => each.id === 'rule-light-by-default')!;
    expect(rule.text).toContain('Account → Appearance');
    expect(rule.refs?.map((ref) => ref.label)).toEqual(['Issue #640', 'PR #641', 'ADR-0065']);
    expect(rule.refs?.[2]?.href).toBe(
      'https://github.com/pirdehi/xomoni/blob/main/docs/adr/0065-the-website-opens-light-the-person-chooses.md',
    );
  });

  it('takes the colours from the logo itself, and points to the brand book for it', () => {
    const rule = DESIGN_RULES.find((each) => each.id === 'rule-logo-colours')!;
    expect(rule.colours).toBe(LOGO_COLOURS);
    expect(rule.colours?.map((colour) => `${colour.name} ${colour.hex}`)).toEqual([
      'Red #F04438',
      'Yellow #FDB022',
      'Green #12B76A',
      'Blue #2E90FA',
      'Ink #121514',
    ]);
    expect(rule.page?.href).toBe(CONSOLE_PATHS.brandBook);
  });

  it('links issues, pull requests and ADRs on GitHub', () => {
    expect(issueRef(640)).toEqual({ label: 'Issue #640', href: 'https://github.com/pirdehi/xomoni/issues/640' });
    expect(pullRef(639)).toEqual({ label: 'PR #639', href: 'https://github.com/pirdehi/xomoni/pull/639' });
    expect(adrRef('0054', 'x').href).toBe('https://github.com/pirdehi/xomoni/blob/main/docs/adr/0054-x.md');
  });
});

describe('the banned fonts (#643)', () => {
  it('knows a banned font whatever its case or spacing', () => {
    for (const name of ['Inter', 'inter', ' GEIST ', 'Space  Grotesk', 'instrument serif', 'Fraunces', 'Roboto']) {
      expect(isBannedFont(name)).toBe(true);
    }
  });

  it('lets any other font pass, and a font that only contains a banned name', () => {
    for (const name of ['Outfit', 'Vazirmatn', 'Inter Tight', 'Geist Mono', 'Roboto Slab', '', '  ']) {
      expect(isBannedFont(name)).toBe(false);
    }
  });
});

describe('the material today (#643)', () => {
  it('names each colour with its values, its paint and its role', () => {
    expect(MATERIAL_COLOURS.map((colour) => colour.name)).toEqual([
      'Ink',
      'Ink, soft',
      'Cream',
      'Call to action',
      'Sky',
    ]);
    for (const colour of MATERIAL_COLOURS) {
      expect(colour.values.length).toBeGreaterThan(0);
      expect(colour.paint).not.toBe('');
      expect(colour.role).toMatch(/\.$/);
    }
    expect(MATERIAL_COLOURS.find((colour) => colour.name === 'Call to action')?.values).toEqual([
      '#c24a1c',
      'hover #a83e15',
    ]);
  });

  it('matches what the home page is painted with', () => {
    const chrome = read('shared/ui/site-chrome.tsx');
    const painted = read('shared/ui/painted-theme.tsx');
    const hero = read('modules/landing/ui/home-hero.module.css');
    const steps = read('modules/landing/ui/home-steps.module.css');
    const services = read('modules/landing/ui/services.module.css');
    for (const hex of ['#10302a', '#1f3f39', '#c24a1c', '#a83e15']) expect(hero).toContain(hex);
    expect(painted).toContain('#fff8ee');
    // The header is Sky material since #687: none of the glass it was painted with is left in it.
    for (const old of ['#fff8ee', 'rgba(20, 26, 58', '#f2cf8c', '#edd29a', 'backdrop-filter']) {
      expect(chrome).not.toContain(old);
    }
    expect(steps).toContain('#bcd4f6');
    expect(steps).toContain('#77a2ea');
    expect(services).toContain('#fff7e2');
  });

  it('uses Sky material’s fonts today, none banned, in place of the banned fonts it replaced (#645)', () => {
    expect(MATERIAL_FONTS.map((font) => font.name)).toEqual(SKY_TYPE.map((face) => face.name));
    for (const font of MATERIAL_FONTS) expect(isBannedFont(font.name)).toBe(false);
    expect(REPLACED_FONTS).toEqual(['Fraunces', 'Inter', 'Geist']);
    for (const font of REPLACED_FONTS) expect(isBannedFont(font)).toBe(true);
    expect(MATERIAL_FONTS[0]?.use).toContain('32 px and up');
  });
});

describe('the approved components and what is open (#643)', () => {
  it('records the Services menu as built and How it works as a chosen sketch', () => {
    expect(APPROVED_COMPONENTS.map((each) => [each.name, each.state])).toEqual([
      ['Services menu', 'built'],
      ['How it works', 'chosen'],
    ]);
    const services = APPROVED_COMPONENTS[0]!;
    expect(services.points.join(' ')).toContain('260 px');
    expect(services.points.join(' ')).toContain('No descriptions, no status chips, no “All services”.');
    expect(services.refs?.map((ref) => ref.label)).toEqual(['PR #639']);
    expect(APPROVED_COMPONENTS[1]!.points.join(' ')).toContain('The phone version awaits approval.');
    for (const each of APPROVED_COMPONENTS) expect(each.decided).toMatch(ISO_DAY);
    expect(COMPONENT_STATE_LABELS).toEqual({ built: 'Approved and built', chosen: 'Sketch chosen' });
  });

  it('names the two questions still open, now that the direction, the corners and the icons are decided', () => {
    expect(TO_DECIDE.map((question) => question.title)).toEqual(['The framework path', 'The design system’s name']);
    expect(TO_DECIDE[0]?.note).toContain('React Aria Components');
  });

  it('lists the page’s six sections with unique anchors', () => {
    expect(MATERIALS_SECTIONS.map((section) => section.title)).toEqual([
      'Status',
      'Rules decided',
      'Sky material (the design system)',
      'The material today',
      'Approved components',
      'To decide',
    ]);
    const ids = [
      ...MATERIALS_SECTIONS.map((section) => section.id),
      ...DESIGN_RULES.map((rule) => rule.id),
      ...APPROVED_COMPONENTS.map((each) => each.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('the sky material (#643)', () => {
  it('is being drawn, with its library on the canvas', () => {
    expect(SKY_STATE).toBe('Foundations in code');
    expect(CANVAS_PAGES.some((page) => page.anchor === SKY_CANVAS_PAGE)).toBe(true);
  });

  it('holds the grounds, the text, the four hours, night, sun and danger, each a #RRGGBB in capitals', () => {
    expect(SKY_COLOURS.map((group) => [group.title, group.tokens.map((token) => token.name)])).toEqual([
      ['Grounds', ['Mist', 'Paper']],
      ['Text', ['Ink', 'Ink, soft']],
      ['Hours', ['Morning', 'Noon', 'Dusk', 'Meadow']],
      ['Night, sun and danger', ['Night', 'Sun', 'Danger']],
    ]);
    const tokens = SKY_COLOURS.flatMap((group) => group.tokens);
    for (const token of tokens) {
      expect(token.hex).toMatch(/^#[0-9A-F]{6}$/);
      if (token.deep) expect(token.deep).toMatch(/^#[0-9A-F]{6}$/);
      expect(token.role).toMatch(/\.$/);
    }
    const byName = Object.fromEntries(tokens.map((token) => [token.name, token]));
    expect(byName.Mist?.hex).toBe('#F3F5F8');
    expect(byName.Morning).toMatchObject({ hex: '#CFE2FB', deep: '#1D3F78' });
    expect(byName.Night?.hex).toBe('#161B3D');
    expect(byName.Danger?.hex).toBe('#B42318');
  });

  it('keeps the logo’s yellow as the sun and its ink as the text', () => {
    const tokens = SKY_COLOURS.flatMap((group) => group.tokens);
    const logo = new Map(LOGO_COLOURS.map((colour) => [colour.name, colour.hex]));
    expect(tokens.find((token) => token.name === 'Sun')?.hex).toBe(logo.get('Yellow'));
    expect(tokens.find((token) => token.name === 'Ink')?.hex).toBe(logo.get('Ink'));
  });

  it('pairs every hour’s deep tone with its wash, and the text with both grounds, at WCAG AA for text', () => {
    const tokens = SKY_COLOURS.flatMap((group) => group.tokens);
    for (const hour of tokens.filter((token) => token.deep)) {
      expect(contrastRatio(hour.hex, hour.deep!), hour.name).toBeGreaterThanOrEqual(TEXT_CONTRAST);
    }
    for (const text of ['#121514', '#4A5260', '#B42318']) {
      for (const ground of ['#F3F5F8', '#FFFFFF']) {
        expect(contrastRatio(text, ground), `${text} on ${ground}`).toBeGreaterThanOrEqual(TEXT_CONTRAST);
      }
    }
  });

  it('sets type in free, public fonts, none of them banned, Gloock and Onest replacing today’s', () => {
    expect(SKY_TYPE.map((face) => face.name)).toEqual(['Gloock', 'Onest', 'Vazirmatn']);
    for (const face of SKY_TYPE) {
      expect(face.license).toBe('SIL Open Font License 1.1');
      expect(isBannedFont(face.name)).toBe(false);
    }
    expect(SKY_TYPE[0]?.use).toContain('32 px and up only');
    for (const name of FONTS_REPLACED_BY) expect(SKY_TYPE.map((face) => face.name)).toContain(name);
  });

  it('names its corners, depth, focus and icons, with no pill and no blur', () => {
    expect(SKY_PROPERTIES.map((property) => property.title)).toEqual(['Corners', 'Depth', 'Focus', 'Icons']);
    const [corners, depth, , icons] = SKY_PROPERTIES;
    expect(corners?.text).toContain('4 px for controls');
    expect(corners?.text).toContain('No pills, and never 8, 12, 16 or 24.');
    expect(depth?.text).toContain('no blur');
    expect(icons?.text).toContain('45 filled shapes');
    expect(icons?.text).toContain('the coach is a compass');
  });
});
