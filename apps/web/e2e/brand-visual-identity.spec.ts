import type { Locator, Page, Request } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { freeAiCalls, testedPerson, useAiCalls } from './support/brand-ai';
import {
  FAILING_PALETTE,
  IDENTITY_WORDS,
  PALETTE,
  SECTIONS,
  analysedPerson,
  bookOf,
  editedVersion,
  identityPerson,
  identitySection,
  jobsOf,
  versionsOf,
} from './support/brand-book';
import { PASSWORD, signIn } from './support/flows';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// The brand book's visual identity (#566), against the local stack with the synthetic seed and the fake AI that
// playwright.config.ts runs the site with: the visual direction's palette, checked for contrast, and its two fonts from
// the curated list, each drawn in itself from the site's own files; and the brand at a glance first on the brand
// roadmap (#565). A person reaches their analyses or their made book through the database's own functions, as themselves.

/** The book's visual direction, the seventeenth section, as the reader and the print view draw it, whatever its title. */
const visualSection = (page: Page) => page.getByRole('region', { name: /^17\. / });

/** The glance card. */
const glanceCard = (page: Page) => page.getByRole('region', { name: 'Your brand at a glance' });

/** One block of the section being edited, by its place and kind. */
const block = (page: Page, n: number, kind: string) => page.getByRole('group', { name: `Block ${String(n)}: ${kind}` });

/** Where the site serves its own font files: `/_next/static/media/` once built, `/__nextjs_font/` in `next dev`. */
const FONT_FILES = /^\/(?:_next\/static\/media|__nextjs_font)\/[^/]+\.woff2$/;

/** A font's name as `next/font` may write it in a family: its words joined by nothing, a space, `_` or `-`. */
const familyOf = (font: string) => new RegExp(font.split(' ').join('[\\s_-]*'), 'i');

/** The CSS family `locator`'s text is drawn in. */
const fontFamily = (locator: Locator) => locator.evaluate((node) => getComputedStyle(node).fontFamily);

/**
 * Whether `locator`'s text is drawn in a font face the browser loaded: the family the style names first, loaded once
 * the page's fonts are ready.
 */
async function drawnInLoadedFont(locator: Locator): Promise<boolean> {
  return locator.evaluate(async (node) => {
    const family = getComputedStyle(node).fontFamily.split(',')[0]?.trim() ?? '';
    const faces = await document.fonts.load(`20px ${family}`, node.textContent);
    await document.fonts.ready;
    return faces.length > 0 && faces.every((face) => face.status === 'loaded');
  });
}

/** The requests a page makes for fonts, and any to a font service, from now on. */
function watchFonts(page: Page): { files: string[]; services: string[] } {
  const seen = { files: [] as string[], services: [] as string[] };
  page.on('request', (request: Request) => {
    const url = request.url();
    if (/fonts\.(googleapis|gstatic)\.com|use\.typekit|fonts\.bunny|fontawesome|cdnfonts/i.test(url))
      seen.services.push(url);
    if (request.resourceType() === 'font') seen.files.push(url);
  });
  return seen;
}

/** Opens the editor on the visual direction, ready to type in. */
async function editVisual(page: Page): Promise<void> {
  await page.goto('/brand/book/edit?section=visual');
  await hydrated(page.getByRole('textbox', { name: 'Book title' }));
  await expect(page.getByRole('combobox', { name: 'Section to edit' })).toHaveValue('visual');
}

/** The visual direction of the person's latest version, read with the service-role key. */
async function storedVisual(bookId: string) {
  const versions = await versionsOf(bookId);
  return versions[versions.length - 1]?.sections.find((section) => section.key === 'visual');
}

test.describe('the brand book’s visual identity (#566)', { tag: ['@task-566'] }, () => {
  test('S566-01 the brand AI writes a palette that reads and two named fonts, each drawn in itself', async ({
    page,
  }) => {
    const fonts = watchFonts(page);
    const { id } = await analysedPerson(page, 'identity-made');
    await page.goto('/brand/book');
    await (await hydrated(page.getByRole('button', { name: 'Create my brand book' }))).click();
    await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible({ timeout: 90_000 });
    const visual = visualSection(page);
    await visual.scrollIntoViewIfNeeded();
    const colours = visual.getByRole('list', { name: 'Colours' }).getByRole('listitem');
    await expect(colours).toHaveCount(5);
    await expect(visual.getByRole('note')).toHaveText(
      'Text and background read well. Ink (#1F2937) on Paper (#FAFAF7): 14.0:1, above the 4.5:1 that WCAG AA asks for body text.',
    );
    const heading = visual.getByRole('figure', { name: 'Heading font: Fraunces' });
    const body = visual.getByRole('figure', { name: 'Body font: Inter' });
    await expect(heading).toContainText('A made-up reason the heading font fits');
    await expect(body).toContainText('Body text');
    const headingName = heading.getByText('Fraunces', { exact: true });
    expect(await fontFamily(headingName)).toMatch(familyOf('Fraunces'));
    expect(await fontFamily(body.getByText('Inter', { exact: true }))).toMatch(familyOf('Inter'));
    expect(await drawnInLoadedFont(headingName)).toBe(true);
    expect(fonts.services).toEqual([]);
    const book = await bookOf(id);
    const stored = (await jobsOf(book?.id ?? '')).find((job) => job.section_key === 'visual');
    expect(stored?.status).toBe('done');
  });

  test('S566-02 a person picks other fonts and changes a colour, and the book shows them', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-edit');
    await editVisual(page);
    const fonts = block(page, 3, 'Fonts');
    await fonts.getByRole('combobox', { name: 'Heading font' }).selectOption('Playfair Display');
    await fonts.getByRole('combobox', { name: 'Body font' }).selectOption('Source Sans 3');
    await fonts.getByRole('textbox', { name: /Why the body font fits/ }).fill('Open and friendly, like your voice.');
    await expect(fonts.getByRole('figure', { name: 'Heading font: Playfair Display' })).toBeVisible();
    const swatches = block(page, 2, 'Colour swatches');
    await swatches.getByRole('textbox', { name: 'Colour 3 (#RRGGBB)' }).fill('#0F766E');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    const visual = visualSection(page);
    const heading = visual.getByRole('figure', { name: 'Heading font: Playfair Display' });
    await expect(heading).toBeVisible();
    expect(await fontFamily(heading.getByText('Playfair Display', { exact: true }))).toMatch(
      familyOf('Playfair Display'),
    );
    await expect(visual.getByRole('figure', { name: 'Body font: Source Sans 3' })).toContainText(
      'Open and friendly, like your voice.',
    );
    await expect(visual.getByRole('list', { name: 'Colours' })).toContainText('#0F766E');
    expect((await storedVisual(bookId))?.blocks[2]).toEqual({
      type: 'typography',
      heading: { font: 'Playfair Display', why: 'Soft and crafted, like your Creator side.' },
      body: { font: 'Source Sans 3', why: 'Open and friendly, like your voice.' },
    });
  });

  test('S566-03 the brand at a glance shows the archetype, personality, palette, fonts, goal and first step', async ({
    page,
  }) => {
    await identityPerson(page, 'identity-glance');
    await page.goto('/brand');
    const card = glanceCard(page);
    await expect(card).toBeVisible();
    await expect(card.getByRole('term')).toHaveText([
      'Primary archetype',
      'Personality',
      'Your goal',
      'First step of your 90-day plan',
    ]);
    await expect(card.getByRole('definition').nth(0)).toHaveText(/^The Fixture /);
    await expect(card.getByRole('definition').nth(1)).toHaveText(IDENTITY_WORDS.personality);
    await expect(card.getByRole('definition').nth(2)).toHaveText('Be known for clear product writing');
    await expect(card.getByRole('definition').nth(3)).toHaveText(IDENTITY_WORDS.firstStep);
    await expect(card.getByRole('list', { name: 'Your palette' }).getByRole('listitem')).toHaveCount(5);
    await expect(card.getByRole('note')).toHaveText('Text on background: 14.0:1, easy to read.');
    const heading = card.getByRole('figure', { name: 'Heading font: Fraunces' });
    expect(await fontFamily(heading.getByText('Fraunces', { exact: true }))).toMatch(familyOf('Fraunces'));
    await expect(card.getByRole('figure', { name: 'Body font: Inter' })).toBeVisible();
    await card.getByRole('link', { name: 'Edit your colours and fonts' }).click();
    await expect(page).toHaveURL(/\/brand\/book\/edit\?section=visual$/);
    await expect(page.getByRole('heading', { level: 2, name: '17. Visual direction' })).toBeVisible();
  });

  test('S566-04 the print view keeps the fonts as specimens and the palette with its check, on paper too', async ({
    page,
  }) => {
    await identityPerson(page, 'identity-print');
    await page.goto('/brand/book/print');
    await expect(page.getByRole('button', { name: 'Download PDF' })).toBeVisible();
    const visual = visualSection(page);
    await expect(visual.getByRole('figure', { name: 'Heading font: Fraunces' })).toBeVisible();
    await expect(visual.getByRole('note')).toContainText('Ink (#1F2937) on Paper (#FAFAF7): 14.0:1');
    await page.emulateMedia({ media: 'print' });
    const name = visual.getByRole('figure', { name: 'Heading font: Fraunces' }).getByText('Fraunces', { exact: true });
    await expect(name).toBeVisible();
    expect(await fontFamily(name)).toMatch(familyOf('Fraunces'));
    expect(await drawnInLoadedFont(name)).toBe(true);
    const chip = visual.getByRole('list', { name: 'Colours' }).locator('span[aria-hidden="true"]').first();
    expect(await chip.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe('rgb(31, 41, 55)');
  });

  test('S566-05 a palette whose text doesn’t read says so calmly, and Use takes the suggestion', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-contrast', identitySection(FAILING_PALETTE));
    await page.goto('/brand/book');
    const note = visualSection(page).getByRole('note', { name: 'Contrast to check' });
    await expect(note).toContainText('Stone (#9A8F80) on Paper (#FAFAF7) is 3.0:1.');
    await expect(note).toContainText(/A darker Stone, #[0-9A-F]{6}, gives 4\.\d:1\./);
    await expect(note.getByRole('button')).toHaveCount(0);
    await page.goto('/brand');
    await expect(glanceCard(page).getByRole('note')).toContainText(
      'Contrast to check: Stone on Paper is 3.0:1, under the 4.5:1 body text needs.',
    );
    await editVisual(page);
    const use = block(page, 2, 'Colour swatches').getByRole('button', { name: /^Use #[0-9A-F]{6}$/ });
    const hex = ((await use.textContent()) ?? '').replace('Use ', '');
    await use.click();
    await expect(block(page, 2, 'Colour swatches').getByRole('note')).toContainText('Text and background read well');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    await expect(visualSection(page).getByRole('note')).toContainText(`Stone (${hex}) on Paper (#FAFAF7)`);
    const swatches = (await storedVisual(bookId))?.blocks[1] as { items: { name: string; hex: string }[] };
    expect(swatches.items[0]).toEqual({ name: 'Stone', hex });
  });

  test('S566-06 only the fifteen fonts can be picked, and the database refuses any other', async ({ page }) => {
    const { client, bookId } = await identityPerson(page, 'identity-list');
    await editVisual(page);
    const heading = block(page, 3, 'Fonts').getByRole('combobox', { name: 'Heading font' });
    await expect(heading.getByRole('option')).toHaveCount(15);
    expect(
      await heading.locator('optgroup').evaluateAll((groups) => groups.map((g) => g.getAttribute('label'))),
    ).toEqual(['Serif', 'Sans serif', 'Distinctive']);
    const forged = SECTIONS.map(([key, title]) => {
      const section = identitySection()(key, title) as { key: string; title: string; blocks: unknown[] };
      return key === 'visual'
        ? { ...section, blocks: [{ type: 'typography', heading: { font: 'Comic Sans MS' }, body: { font: 'Inter' } }] }
        : section;
    });
    const { error } = await client.rpc('brand_save_book_version', { book_id: bookId, sections: forged });
    expect(error?.message).toBeTruthy();
    expect(await versionsOf(bookId)).toHaveLength(1);
  });

  test('S566-07 why a font fits refuses HTML and more than 2,000 characters, and can’t be saved', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-why');
    await editVisual(page);
    const fonts = block(page, 3, 'Fonts');
    const why = fonts.getByRole('textbox', { name: /Why the heading font fits/ });
    await why.fill('<style>body { display: none }</style>');
    await expect(fonts.getByText('Plain text only, with no HTML tags.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await why.fill('x'.repeat(2001));
    await expect(fonts.getByText('At most 2000 characters.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await expect(page.getByRole('option', { name: '17. Visual direction (to fix)' })).toBeAttached();
    expect(await versionsOf(bookId)).toHaveLength(1);
  });

  test('S566-08 a colour typed as a CSS value is refused and never checked or drawn', async ({ page }) => {
    await identityPerson(page, 'identity-css');
    await editVisual(page);
    const swatches = block(page, 2, 'Colour swatches');
    await swatches.getByRole('textbox', { name: 'Colour 1 (#RRGGBB)' }).fill('#000; background: url(x)');
    await expect(swatches.getByText('A colour is #RRGGBB.')).toBeVisible();
    // The check reads only the colours that are #RRGGBB: the accent is now the darkest, on Paper.
    await expect(swatches.getByRole('note')).toContainText('Accent (#2563EB) on Paper (#FAFAF7)');
    await expect(swatches.getByRole('note')).not.toContainText('url(x)');
    await expect(swatches.locator('[style*="url("]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
  });

  test('S566-09 when the day’s requests run out at the visual direction, it is made the next day with its palette and fonts', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const { id } = await analysedPerson(page, 'identity-budget');
    await useAiCalls(id, 16);
    await page.goto('/brand/book');
    await (await hydrated(page.getByRole('button', { name: 'Create my brand book' }))).click();
    // Sixteen sections are made first, one request each.
    await expect(page.getByRole('main').getByRole('alert').filter({ visible: true })).toContainText(
      'Come back tomorrow',
      { timeout: 90_000 },
    );
    const book = await bookOf(id);
    expect((await jobsOf(book?.id ?? '')).find((job) => job.section_key === 'visual')).toMatchObject({
      status: 'failed',
      error: 'budget_exhausted',
    });
    await freeAiCalls(id);
    await page.reload();
    await expect(page.getByRole('navigation', { name: 'Contents' })).toBeVisible({ timeout: 90_000 });
    await expect(visualSection(page).getByRole('figure', { name: 'Heading font: Fraunces' })).toBeVisible();
    await expect(visualSection(page).getByRole('list', { name: 'Colours' }).getByRole('listitem')).toHaveCount(5);
  });

  test('S566-10 when saving new fonts fails on the network, the editor says so and keeps them', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-offline');
    await editVisual(page);
    await block(page, 3, 'Fonts').getByRole('combobox', { name: 'Heading font' }).selectOption('Oswald');
    await page.route('**/brand/book/edit**', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue(),
    );
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('main').getByRole('alert').filter({ visible: true })).toContainText(
      'We couldn’t save that. Check your connection and try again',
    );
    await expect(block(page, 3, 'Fonts').getByRole('combobox', { name: 'Heading font' })).toHaveValue('Oswald');
    expect(await versionsOf(bookId)).toHaveLength(1);
    await page.unroute('**/brand/book/edit**');
    await page.getByRole('main').getByRole('alert').getByRole('button', { name: 'Try again' }).click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    await expect(visualSection(page).getByRole('figure', { name: 'Heading font: Oswald' })).toBeVisible();
  });

  test('S566-11 when the font files don’t load, each specimen still reads, in a fallback font', async ({ page }) => {
    await identityPerson(page, 'identity-no-fonts');
    await page.route(
      (url) => FONT_FILES.test(url.pathname),
      (route) => route.abort('failed'),
    );
    await page.goto('/brand/book');
    const heading = visualSection(page).getByRole('figure', { name: 'Heading font: Fraunces' });
    await expect(heading.getByText('Fraunces', { exact: true })).toBeVisible();
    await expect(heading).toContainText('Clear ideas, well told');
    expect(await fontFamily(heading.getByText('Fraunces', { exact: true }))).toMatch(/serif/);
  });

  test('S566-12 the fonts come from xomoni.com itself: no request reaches a font service', async ({ page }) => {
    const fonts = watchFonts(page);
    await identityPerson(page, 'identity-self-hosted');
    await page.goto('/brand/book');
    const name = visualSection(page).getByRole('figure', { name: 'Heading font: Fraunces' }).getByText('Fraunces', {
      exact: true,
    });
    expect(await drawnInLoadedFont(name)).toBe(true);
    const origin = new URL(page.url()).origin;
    expect(fonts.files.length).toBeGreaterThan(0);
    for (const file of fonts.files) {
      expect(new URL(file).origin, file).toBe(origin);
      expect(new URL(file).pathname, file).toMatch(FONT_FILES);
    }
    expect(fonts.services).toEqual([]);
    // A page that draws no brand book declares none of its fonts.
    await page.goto('/brand/tests');
    const families = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].map((face) => face.family);
    });
    expect(families.filter((family) => familyOf('Fraunces').test(family))).toEqual([]);
  });

  test('S566-13 a stranger sees only their own brand at a glance, never another person’s', async ({
    page,
    browser,
  }) => {
    const owner = [
      { name: 'Owner violet', hex: '#3B0764' },
      { name: 'Owner cream', hex: '#FFF7E6' },
      { name: 'Owner gold', hex: '#B45309' },
      { name: 'Owner mint', hex: '#A7F3D0' },
    ];
    await identityPerson(page, 'identity-owner', identitySection(owner, { heading: 'Oswald', body: 'Lora' }));
    const other = await browser.newContext();
    const stranger = await other.newPage();
    await identityPerson(stranger, 'identity-stranger');
    await stranger.goto('/brand');
    const card = glanceCard(stranger);
    await expect(card.getByRole('figure', { name: 'Heading font: Fraunces' })).toBeVisible();
    await expect(card).not.toContainText('Owner violet');
    await expect(card.getByRole('figure', { name: /Oswald/ })).toHaveCount(0);
    await other.close();
    await page.goto('/brand');
    await expect(glanceCard(page)).toContainText('Owner violet');
  });

  test('S566-14 a font or a style slipped in through the database is refused, and the page draws only the list', async ({
    page,
  }) => {
    const { client, bookId } = await identityPerson(page, 'identity-injected');
    const injected = (blocks: unknown[]) =>
      SECTIONS.map(([key, title]) => {
        const section = identitySection()(key, title) as { key: string; title: string; blocks: unknown[] };
        return key === 'visual' ? { ...section, blocks } : section;
      });
    for (const blocks of [
      [{ type: 'typography', heading: { font: 'Inter; background: url(x)' }, body: { font: 'Inter' } }],
      [{ type: 'typography', heading: { font: 'Inter' }, body: { font: 'Inter' }, style: 'color: red' }],
      [
        {
          type: 'typography',
          heading: { font: 'Inter', url: 'https://fonts.googleapis.com/css2' },
          body: { font: 'Inter' },
        },
      ],
    ]) {
      const { error } = await client.rpc('brand_save_book_version', { book_id: bookId, sections: injected(blocks) });
      expect(error?.message, JSON.stringify(blocks)).toBeTruthy();
    }
    expect(await versionsOf(bookId)).toHaveLength(1);
    await editedVersion(
      client,
      bookId,
      injected([{ type: 'typography', heading: { font: 'Lora' }, body: { font: 'Lora' } }]),
    );
    await page.goto('/brand/book');
    await expect(visualSection(page).getByRole('figure')).toHaveCount(2);
    const html = await visualSection(page).innerHTML();
    expect(html).not.toContain('url(x)');
  });

  test('S566-15 a book made before keeps its visual direction, and Fonts adds a pair to it', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-before', identitySection(PALETTE, null));
    await page.goto('/brand/book');
    await expect(visualSection(page).getByRole('list', { name: 'Colours' })).toBeVisible();
    await expect(visualSection(page).getByRole('figure')).toHaveCount(0);
    await page.goto('/brand');
    await expect(glanceCard(page).getByRole('list', { name: 'Fonts' })).toHaveCount(0);
    await expect(glanceCard(page).getByRole('list', { name: 'Your palette' })).toBeVisible();
    await editVisual(page);
    await page.getByRole('button', { name: 'Add a block' }).click();
    await page.getByRole('menuitem', { name: 'Fonts' }).click();
    const fonts = block(page, 3, 'Fonts');
    await expect(fonts.getByRole('combobox', { name: 'Heading font' })).toHaveValue('Source Serif 4');
    await expect(fonts.getByRole('combobox', { name: 'Body font' })).toHaveValue('Inter');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    await expect(visualSection(page).getByRole('figure', { name: 'Heading font: Source Serif 4' })).toBeVisible();
    expect((await storedVisual(bookId))?.blocks[2]).toEqual({
      type: 'typography',
      heading: { font: 'Source Serif 4' },
      body: { font: 'Inter' },
    });
  });

  test('S566-16 before the book is ready there is no glance card, only the next step', async ({ page }) => {
    await testedPerson(page, 'identity-not-yet');
    await page.goto('/brand');
    await expect(page.getByRole('heading', { level: 1, name: 'Your brand roadmap' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your next step' })).toBeVisible();
    await expect(glanceCard(page)).toHaveCount(0);
  });

  test('S566-17 new fonts left with Cancel are not saved; the book keeps its own', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-leave');
    await editVisual(page);
    await block(page, 3, 'Fonts').getByRole('combobox', { name: 'Heading font' }).selectOption('Montserrat');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave without saving' })
      .click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    await expect(visualSection(page).getByRole('figure', { name: 'Heading font: Fraunces' })).toBeVisible();
    await expect(visualSection(page).getByRole('figure', { name: /Montserrat/ })).toHaveCount(0);
    expect(await versionsOf(bookId)).toHaveLength(1);
  });

  test('S566-18 a suggestion taken then picked back is no change, and nothing is saved', async ({ page }) => {
    const { bookId } = await identityPerson(page, 'identity-undo', identitySection(FAILING_PALETTE));
    await editVisual(page);
    const swatches = block(page, 2, 'Colour swatches');
    await swatches.getByRole('button', { name: /^Use #[0-9A-F]{6}$/ }).click();
    await expect(page.getByRole('main').getByRole('status').filter({ hasText: 'changed' })).toHaveText(
      '1 section changed. Not saved yet.',
    );
    await swatches.getByRole('textbox', { name: 'Colour 1 (#RRGGBB)' }).fill('#9A8F80');
    await expect(page.getByRole('main').getByRole('status').filter({ hasText: 'No changes' })).toHaveText(
      'No changes yet.',
    );
    await expect(swatches.getByRole('note', { name: 'Contrast to check' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(await versionsOf(bookId)).toHaveLength(1);
  });

  test('S566-19 the visual direction and the glance card have every part named, with no serious violation', async ({
    page,
  }) => {
    await identityPerson(page, 'identity-a11y-read');
    await page.goto('/brand/book');
    await visualSection(page).scrollIntoViewIfNeeded();
    await expect(visualSection(page).getByRole('list', { name: 'Fonts' }).getByRole('figure')).toHaveCount(2);
    await expectNoSeriousA11yViolations(page);
    await page.goto('/brand');
    await expect(glanceCard(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await glanceCard(page).getByRole('link', { name: 'Open your brand book' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/brand\/book$/);
  });

  test('S566-20 the fonts are picked from the keyboard, with a named field each and no serious violation', async ({
    page,
  }) => {
    const { bookId } = await identityPerson(page, 'identity-a11y-edit');
    await editVisual(page);
    await expectNoSeriousA11yViolations(page);
    const body = block(page, 3, 'Fonts').getByRole('combobox', { name: 'Body font' });
    await body.focus();
    // A closed select picks by its first letters, on every system.
    await page.keyboard.type('Work');
    await expect(body).toHaveValue('Work Sans');
    const picked = 'Work Sans';
    await expect(block(page, 3, 'Fonts').getByRole('figure', { name: `Body font: ${picked}` })).toBeVisible();
    await page.getByRole('button', { name: 'Save changes' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/brand\/book$/);
    expect((await storedVisual(bookId))?.blocks[2]).toMatchObject({ body: { font: picked } });
  });

  test.describe('on a 390 px phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S566-21 on a phone, the specimens stack and the glance card fits the screen', async ({ page }) => {
      await identityPerson(page, 'identity-phone');
      const fits = async () => {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, page.url()).toBeLessThanOrEqual(0);
      };
      await page.goto('/brand/book');
      const specimens = visualSection(page).getByRole('list', { name: 'Fonts' }).getByRole('listitem');
      await specimens.first().scrollIntoViewIfNeeded();
      const [first, second] = await Promise.all([specimens.nth(0).boundingBox(), specimens.nth(1).boundingBox()]);
      expect((second?.y ?? 0) > (first?.y ?? 0) + (first?.height ?? 0) - 1).toBe(true);
      await fits();
      await page.goto('/brand');
      await expect(glanceCard(page)).toBeVisible();
      await fits();
      await editVisual(page);
      await fits();
    });
  });

  test('S566-22 the fonts and colours chosen last across a reload and a new sign-in, and an earlier version keeps its own', async ({
    page,
    browser,
  }) => {
    const { email, bookId } = await identityPerson(page, 'identity-lasts');
    await editVisual(page);
    await block(page, 3, 'Fonts').getByRole('combobox', { name: 'Heading font' }).selectOption('EB Garamond');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/brand\/book$/);
    await page.reload();
    await expect(visualSection(page).getByRole('figure', { name: 'Heading font: EB Garamond' })).toBeVisible();
    const again = await browser.newContext();
    const later = await again.newPage();
    await signIn(later, email, PASSWORD);
    // A sign-in that asks for no page lands home, on the brand roadmap (#565).
    await expect(later).toHaveURL(/\/brand$/);
    await later.goto('/brand');
    await expect(glanceCard(later).getByRole('figure', { name: 'Heading font: EB Garamond' })).toBeVisible();
    const versions = await versionsOf(bookId);
    await later.goto(`/brand/book/versions/${versions[0]?.id ?? ''}`);
    await expect(later.getByRole('figure', { name: 'Heading font: Fraunces' })).toBeVisible();
    await again.close();
  });
});
