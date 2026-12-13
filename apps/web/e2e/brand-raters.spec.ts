import type { Browser, Page } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { brandBookOff } from './support/brand';
import {
  SHOWN_NAME,
  ageLink,
  answerAsVisitor,
  answersOf,
  fillAndSend,
  fixtureAnswers,
  linkList,
  linksOf,
  makeForm,
  makeLinks,
  makeLinksOnPage,
  openLink,
  openRaters,
  raterForm,
  raterPerson,
  seedRaterForm,
} from './support/brand-raters';
import { hydrated } from './support/hydration';
import { expect, test } from './support/test';

// Other people's view, invited by link, with no account (#619, ADR-0061), against the local stack with the synthetic
// rater form. The person makes links on /brand/raters; each rater opens theirs in a browser of their own, with no
// session, and answers on /rate/<token>. The person sees each link's state and how many answered, never what anyone
// said.

/** The site's own not-found page. */
const notFoundText = (page: Page) => page.getByText('This page could not be found.');

/** A browser with no session, on the rater's link. */
async function raterOn(browser: Browser, token: string): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await openLink(page, token);
  return page;
}

/** Posts to the rater route from the site's own origin, as the rater page does. */
async function postRate(page: Page, body: unknown, origin = 'http://localhost:3000') {
  return page.request.post('/api/rate', {
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    data: JSON.stringify(body),
  });
}

/** The badge of a link in the person's list, by its label. */
const linkRow = (page: Page, label: string) => linkList(page).getByRole('listitem').filter({ hasText: label });

test.describe('other people’s view (#619)', { tag: ['@task-619'] }, () => {
  test('S619-01 a person makes three links, copies them once, and finds them waiting after a reload', async ({
    page,
  }) => {
    const { id } = await raterPerson(page, 'raters-make');
    await openRaters(page);
    await makeLinksOnPage(page, 3, ['Ana', 'Ben', 'Cy']);
    const made = page.getByRole('region', { name: 'Your new links' });
    await expect(made).toBeVisible();
    await expect(made.getByText(/Copy each link now/)).toBeVisible();
    await expect(made.getByRole('button', { name: 'Copy link for Ana' })).toBeVisible();
    const address = await made.getByRole('textbox', { name: 'Ana: its address' }).inputValue();
    expect(address).toMatch(/^http:\/\/localhost:3000\/rate\/[A-Za-z0-9_-]{43}$/);
    await page.reload();
    await expect(page.getByRole('region', { name: 'Your new links' })).toHaveCount(0);
    await expect(linkList(page).getByRole('listitem')).toHaveCount(3);
    await expect(linkRow(page, 'Ana').getByText('Waiting', { exact: true })).toBeVisible();
    const stored = await linksOf(id);
    expect(stored.map((l) => [l.label, l.status])).toEqual([
      ['Ana', 'open'],
      ['Ben', 'open'],
      ['Cy', 'open'],
    ]);
  });

  test('S619-02 a rater with no account answers on their phone, and the person sees one answer, not what it said', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-answer');
    const [link] = await makeLinks(client, 3, ['Ana']);
    const rater = await raterOn(browser, link?.token ?? '');
    await expect(rater.getByRole('heading', { level: 1, name: `Fixture: how you see ${SHOWN_NAME}` })).toBeVisible();
    await expect(rater.getByRole('heading', { level: 2, name: 'Fixture privacy notice' })).toBeVisible();
    // On a wide screen each point carries its own words, and the phone's row of end words stays hidden.
    await expect(rater.getByText('Fixture high', { exact: true }).first()).toBeHidden();
    await fillAndSend(rater, { moment: 'Redrew the river overnight' });
    await expect(rater.getByRole('heading', { level: 1, name: 'Thank you' })).toBeVisible();
    await expect(rater.getByRole('button', { name: 'Withdraw my answers' })).toBeVisible();
    // Xomoni keeps no rater's address: nothing on the page promises an email or a reminder.
    await expect(rater.getByText(/e-?mail|remind/i)).toHaveCount(0);
    const stored = await answersOf(id);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.answers).toMatchObject({ circle: 'desk', moment: 'Redrew the river overnight' });
    await openRaters(page);
    await expect(page.getByRole('heading', { level: 2, name: '1 of 3 answers so far' })).toBeVisible();
    await expect(linkRow(page, 'Ana').getByText('Answered', { exact: true })).toBeVisible();
    await expect(page.getByText('Redrew the river overnight')).toHaveCount(0);
    await rater.context().close();
  });

  test('S619-03 with three answers the person is told to close the round, still without any answer', async ({
    page,
  }) => {
    const { client } = await raterPerson(page, 'raters-three');
    const links = await makeLinks(client, 3);
    for (const [i, link] of links.entries())
      expect(await answerAsVisitor(link.token, fixtureAnswers(`Secret story ${String(i)}`))).toBeNull();
    await openRaters(page);
    await expect(page.getByRole('heading', { level: 2, name: '3 people answered' })).toBeVisible();
    await expect(page.getByText(/Enough people answered\. Close the round/)).toBeVisible();
    await expect(page.getByText('Answered: 3')).toBeVisible();
    await expect(page.getByText(/Secret story/)).toHaveCount(0);
  });

  test('S619-04 a person who made no link yet is told to start with three', async ({ page }) => {
    await raterPerson(page, 'raters-empty');
    await openRaters(page);
    await expect(page.getByRole('heading', { level: 2, name: 'No links yet' })).toBeVisible();
    await expect(page.getByText(/You haven’t made a link yet\. Start with three/)).toBeVisible();
    // An empty state, not four counts of nothing, a bar at zero or an empty list.
    await expect(page.getByRole('list', { name: 'Your links by state' })).toHaveCount(0);
    await expect(page.getByText('Waiting: 0')).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: /answers so far/ })).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Your links' })).toHaveCount(0);
    await expect(makeForm(page).getByLabel('How many links?')).toHaveValue('3');
  });

  test('S619-05 the tests page leads a new person to other people’s view', async ({ page }) => {
    await raterPerson(page, 'raters-entry');
    await page.goto('/brand/tests');
    const card = page.getByRole('region', { name: 'Other people’s view' });
    await (await hydrated(card.getByRole('link', { name: 'Invite people to share their view' }))).click();
    await expect(page).toHaveURL(/\/brand\/raters$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Other people’s view' })).toBeVisible();
  });

  test('S619-06 links without the name raters see are refused, and nothing is saved', async ({ page }) => {
    const { id } = await raterPerson(page, 'raters-no-name');
    await openRaters(page);
    await makeLinksOnPage(page, 2, [], '   ');
    await expect(page.getByText('Say the name your raters know you by.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Your new links' })).toHaveCount(0);
    expect(await linksOf(id)).toEqual([]);
  });

  test('S619-07 a rater who sends too little is shown what is missing, and nothing is saved', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-missing');
    const [link] = await makeLinks(client, 1);
    const rater = await raterOn(browser, link?.token ?? '');
    const form = raterForm(rater);
    await (await hydrated(form.getByRole('button', { name: 'Send my view' }))).click();
    await expect(form.getByText('Some answers need another look.')).toBeVisible();
    await expect(form.getByText('Answer this question to send your view.').first()).toBeVisible();
    await expect(form.getByText('Confirm this to send your view.')).toBeVisible();
    // Every problem in one style: the words' and the ratings' groups as red as each question's and the 18+ box's.
    const missing = form.getByText('Answer this question to send your view.');
    await expect(missing).toHaveCount(6);
    const colors = await missing.evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
    colors.push(await form.getByText('Confirm this to send your view.').evaluate((el) => getComputedStyle(el).color));
    expect(new Set(colors).size).toBe(1);
    const muted = await form.getByText(/^Pick 2 to 3: 0 picked\.$/).evaluate((el) => getComputedStyle(el).color);
    expect(colors[0]).not.toBe(muted);
    await fillAndSend(rater, { adult: false });
    await expect(form.getByText('Confirm this to send your view.')).toBeVisible();
    expect(await answersOf(id)).toEqual([]);
    await rater.context().close();
  });

  test('S619-08 a link takes one answer: opened again it says so, shows nothing, and a second send is refused', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-twice');
    const [link] = await makeLinks(client, 1);
    expect(await answerAsVisitor(link?.token ?? '', fixtureAnswers('First and only'))).toBeNull();
    const rater = await raterOn(browser, link?.token ?? '');
    await expect(rater.getByRole('heading', { level: 1, name: 'This link was answered' })).toBeVisible();
    await expect(raterForm(rater)).toHaveCount(0);
    await expect(rater.getByText('First and only')).toHaveCount(0);
    const second = await postRate(rater, {
      action: 'submit',
      token: link?.token,
      answers: fixtureAnswers('Again'),
      adult: true,
    });
    expect(second.status()).toBe(409);
    expect(await answersOf(id)).toHaveLength(1);
    await rater.context().close();
  });

  test('S619-09 an expired link says it is closed and takes no answer', async ({ page, browser }) => {
    const { id, client } = await raterPerson(page, 'raters-expired');
    const [link] = await makeLinks(client, 1, ['Old friend']);
    await ageLink(link?.id ?? '', 20);
    const rater = await raterOn(browser, link?.token ?? '');
    await expect(rater.getByRole('heading', { level: 1, name: 'This link is closed' })).toBeVisible();
    const sent = await postRate(rater, {
      action: 'submit',
      token: link?.token,
      answers: fixtureAnswers('Late'),
      adult: true,
    });
    expect(sent.status()).toBe(410);
    expect(await answersOf(id)).toEqual([]);
    await openRaters(page);
    await expect(linkRow(page, 'Old friend').getByText('Expired', { exact: true })).toBeVisible();
    await rater.context().close();
  });

  test('S619-10 another account sees none of the person’s links, and can’t revoke one', async ({ page, browser }) => {
    const { id, client } = await raterPerson(page, 'raters-owner');
    const [link] = await makeLinks(client, 1, ['Private label']);
    const other = await browser.newContext();
    const stranger = await other.newPage();
    const { client: strangerClient } = await raterPerson(stranger, 'raters-stranger');
    await openRaters(stranger);
    await expect(stranger.getByText('Private label')).toHaveCount(0);
    await expect(stranger.getByText(/You haven’t made a link yet/)).toBeVisible();
    const revoke = await strangerClient.rpc('brand_rater_revoke', { invite_id: link?.id ?? '' });
    expect(revoke.error?.code).toBe('P0002');
    expect((await linksOf(id))[0]?.status).toBe('open');
    await other.close();
  });

  test('S619-11 a rater sees only the name the person chose, and the link never leaves in a Referer or an index', async ({
    page,
    browser,
  }) => {
    const { email, client } = await raterPerson(page, 'raters-nothing-of-me');
    const [link] = await makeLinks(client, 1);
    const context = await browser.newContext();
    const rater = await context.newPage();
    const response = await rater.goto(`/rate/${link?.token ?? ''}`);
    expect(response?.headers()['referrer-policy']).toBe('no-referrer');
    expect(response?.headers()['x-robots-tag']).toContain('noindex');
    await expect(rater.getByRole('heading', { level: 1, name: `Fixture: how you see ${SHOWN_NAME}` })).toBeVisible();
    expect(await rater.content()).not.toContain(email);
    await context.close();
  });

  test('S619-12 a token that names no link is the site’s 404, and another site can’t post to the route', async ({
    page,
  }) => {
    await seedRaterForm();
    await openLink(page, 'A'.repeat(43));
    await expect(notFoundText(page)).toBeVisible();
    const cross = await postRate(page, { action: 'withdraw', token: 'A'.repeat(43) }, 'https://evil.example');
    expect(cross.status()).toBe(403);
  });

  test('S619-13 the person can’t answer their own link, signed in', async ({ page }) => {
    const { id, client } = await raterPerson(page, 'raters-own');
    const [link] = await makeLinks(client, 1);
    await openLink(page, link?.token ?? '');
    await fillAndSend(page);
    await expect(raterForm(page).getByText(/so you can’t answer it yourself/)).toBeVisible();
    expect(await answersOf(id)).toEqual([]);
  });

  test('S619-14 while the brand book is off, the person’s page and a rater link are the site’s 404', async ({
    page,
    browser,
  }) => {
    const { client } = await raterPerson(page, 'raters-off');
    const [link] = await makeLinks(client, 1);
    const context = await browser.newContext();
    await brandBookOff(context);
    const off = await context.newPage();
    await off.goto(`/rate/${link?.token ?? ''}`);
    await expect(notFoundText(off)).toBeVisible();
    await expect(off.getByRole('form')).toHaveCount(0);
    await brandBookOff(page.context());
    await page.goto('/brand/raters');
    await expect(notFoundText(page)).toBeVisible();
    await context.close();
  });

  test('S619-15 when making links can’t reach the server, nothing is made and the page says so', async ({ page }) => {
    const { id } = await raterPerson(page, 'raters-offline');
    await openRaters(page);
    await page.route('**/brand/raters', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue(),
    );
    await makeLinksOnPage(page, 3);
    await expect(page.getByText(/Your links weren’t made: the connection failed/)).toBeVisible();
    await page.unroute('**/brand/raters');
    expect(await linksOf(id)).toEqual([]);
  });

  test('S619-16 when sending can’t reach the server, the answers stay on the form and a retry sends them', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-send-fails');
    const [link] = await makeLinks(client, 1);
    const rater = await raterOn(browser, link?.token ?? '');
    await rater.route('**/api/rate', (route) => route.abort('internetdisconnected'));
    await fillAndSend(rater, { moment: 'Kept through the failure' });
    await expect(raterForm(rater).getByText(/Something went wrong on our side/)).toBeVisible();
    await expect(raterForm(rater).getByRole('textbox', { name: /a moment with/ })).toHaveValue(
      'Kept through the failure',
    );
    expect(await answersOf(id)).toEqual([]);
    await rater.unroute('**/api/rate');
    await raterForm(rater).getByRole('button', { name: 'Send my view' }).click();
    await expect(rater.getByRole('heading', { level: 1, name: 'Thank you' })).toBeVisible();
    expect(await answersOf(id)).toHaveLength(1);
    await rater.context().close();
  });

  test('S619-17 when a withdrawal can’t reach the server, the answer stays and the dialog says so', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-withdraw-fails');
    const [link] = await makeLinks(client, 1);
    expect(await answerAsVisitor(link?.token ?? '', fixtureAnswers('Stays'))).toBeNull();
    const rater = await raterOn(browser, link?.token ?? '');
    await rater.route('**/api/rate', (route) => route.abort('internetdisconnected'));
    await (await hydrated(rater.getByRole('button', { name: 'Withdraw my answers' }))).click();
    const dialog = rater.getByRole('dialog', { name: 'Withdraw my answers?' });
    await dialog.getByRole('button', { name: 'Yes, withdraw' }).click();
    await expect(dialog.getByText(/Something went wrong on our side/)).toBeVisible();
    expect(await answersOf(id)).toHaveLength(1);
    await rater.context().close();
  });

  test('S619-18 when revoking can’t reach the server, the link stays waiting', async ({ page }) => {
    const { id, client } = await raterPerson(page, 'raters-revoke-fails');
    await makeLinks(client, 1, ['Dee']);
    await openRaters(page);
    await page.route('**/brand/raters', (route) =>
      route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue(),
    );
    await (await hydrated(linkRow(page, 'Dee').getByRole('button', { name: 'Revoke Dee' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Revoke this link?' });
    await dialog.getByRole('button', { name: 'Revoke the link' }).click();
    await expect(dialog.getByText(/The link wasn’t revoked/)).toBeVisible();
    await page.unroute('**/brand/raters');
    expect((await linksOf(id))[0]?.status).toBe('open');
  });

  test('S619-19 Keep it leaves a link waiting; Revoke closes it, for the person and the rater', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-revoke');
    const [link] = await makeLinks(client, 1, ['Eve']);
    await openRaters(page);
    await (await hydrated(linkRow(page, 'Eve').getByRole('button', { name: 'Revoke Eve' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Revoke this link?' });
    await dialog.getByRole('button', { name: 'Keep it' }).click();
    await expect(dialog).toHaveCount(0);
    expect((await linksOf(id))[0]?.status).toBe('open');
    await linkRow(page, 'Eve').getByRole('button', { name: 'Revoke Eve' }).click();
    await page
      .getByRole('dialog', { name: 'Revoke this link?' })
      .getByRole('button', { name: 'Revoke the link' })
      .click();
    await expect(linkRow(page, 'Eve').getByText('Closed', { exact: true })).toBeVisible();
    await page.reload();
    await expect(linkRow(page, 'Eve').getByText('Closed', { exact: true })).toBeVisible();
    expect((await linksOf(id))[0]?.status).toBe('revoked');
    const rater = await raterOn(browser, link?.token ?? '');
    await expect(rater.getByRole('heading', { level: 1, name: 'This link is closed' })).toBeVisible();
    await rater.context().close();
  });

  test('S619-20 Keep them leaves the answer; withdrawing deletes it, and the person sees the link closed', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-withdraw');
    const [link] = await makeLinks(client, 1, ['Fay']);
    expect(await answerAsVisitor(link?.token ?? '', fixtureAnswers('Changed my mind'))).toBeNull();
    const rater = await raterOn(browser, link?.token ?? '');
    await (await hydrated(rater.getByRole('button', { name: 'Withdraw my answers' }))).click();
    const dialog = rater.getByRole('dialog', { name: 'Withdraw my answers?' });
    await dialog.getByRole('button', { name: 'Keep them' }).click();
    expect(await answersOf(id)).toHaveLength(1);
    await rater.getByRole('button', { name: 'Withdraw my answers' }).click();
    await rater
      .getByRole('dialog', { name: 'Withdraw my answers?' })
      .getByRole('button', { name: 'Yes, withdraw' })
      .click();
    await expect(rater.getByRole('heading', { level: 1, name: 'Your link is closed' })).toBeVisible();
    expect(await answersOf(id)).toEqual([]);
    await openRaters(page);
    await expect(linkRow(page, 'Fay').getByText('Closed', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: '0 of 3 answers so far' })).toBeVisible();
    await rater.context().close();
  });

  test('S619-21 a withdrawal for a token that names no link is refused, and nothing changes', async ({ page }) => {
    const { id, client } = await raterPerson(page, 'raters-bad-withdraw');
    const [link] = await makeLinks(client, 1);
    expect(await answerAsVisitor(link?.token ?? '', fixtureAnswers('Stays put'))).toBeNull();
    await page.goto('/brand/raters');
    const refused = await postRate(page, { action: 'withdraw', token: 'B'.repeat(43) });
    expect(refused.status()).toBe(404);
    const malformed = await postRate(page, { action: 'withdraw', token: 'short' });
    expect(malformed.status()).toBe(404);
    expect(await answersOf(id)).toHaveLength(1);
  });

  test('S619-22 an answered link offers no Revoke, and the database refuses to revoke it', async ({ page }) => {
    const { id, client } = await raterPerson(page, 'raters-answered-revoke');
    const [link] = await makeLinks(client, 1, ['Gus']);
    expect(await answerAsVisitor(link?.token ?? '', fixtureAnswers('Keep me'))).toBeNull();
    await openRaters(page);
    await expect(linkRow(page, 'Gus').getByText('Answered', { exact: true })).toBeVisible();
    await expect(linkRow(page, 'Gus').getByRole('button', { name: /Revoke/ })).toHaveCount(0);
    const revoke = await client.rpc('brand_rater_revoke', { invite_id: link?.id ?? '' });
    expect(revoke.error?.hint).toBe('answered');
    expect(await answersOf(id)).toHaveLength(1);
  });

  test('S619-23 a link waiting a week offers a reminder to copy', async ({ page }) => {
    const { client } = await raterPerson(page, 'raters-remind');
    const [link] = await makeLinks(client, 1, ['Hal']);
    await ageLink(link?.id ?? '', 8);
    await openRaters(page);
    await expect(linkRow(page, 'Hal').getByRole('button', { name: 'Copy a reminder for Hal' })).toBeVisible();
  });

  test('S619-24 the person’s page and the rater’s form have no serious accessibility violation', async ({
    page,
    browser,
  }) => {
    const { client } = await raterPerson(page, 'raters-a11y');
    const [link] = await makeLinks(client, 1, ['Ida']);
    await openRaters(page);
    await expectNoSeriousA11yViolations(page);
    const rater = await raterOn(browser, link?.token ?? '');
    await expect(raterForm(rater)).toBeVisible();
    await expectNoSeriousA11yViolations(rater);
    await rater.context().close();
  });

  test('S619-25 a rater answers with the keyboard alone', async ({ page, browser }) => {
    const { id, client } = await raterPerson(page, 'raters-keyboard');
    const [link] = await makeLinks(client, 1);
    const rater = await raterOn(browser, link?.token ?? '');
    const form = raterForm(rater);
    await hydrated(form.getByRole('button', { name: 'Send my view' }));
    // Each control reached and set by keys: focus a radio and press Space, a checkbox and Space, type in the box.
    for (const radio of [
      form.getByRole('radio', { name: /^Fixture desk/ }),
      form.getByRole('radio', { name: 'Fixture short' }),
      form.getByRole('radio', { name: '3 · Fixture 3' }),
      form.getByRole('radiogroup', { name: /^Glow:/ }).getByRole('radio', { name: '5', exact: true }),
      form.getByRole('radiogroup', { name: /^Hum:/ }).getByRole('radio', { name: "Fixture can't say" }),
      form.getByRole('checkbox', { name: 'Amber' }),
      form.getByRole('checkbox', { name: 'Birch' }),
      form.getByRole('checkbox', { name: /Fixture consent/ }),
    ]) {
      await radio.focus();
      await rater.keyboard.press('Space');
      await expect(radio).toBeChecked();
    }
    await form.getByRole('textbox', { name: /a moment with/ }).focus();
    await rater.keyboard.type('Typed by keyboard');
    await form.getByRole('button', { name: 'Send my view' }).focus();
    await rater.keyboard.press('Enter');
    await expect(rater.getByRole('heading', { level: 1, name: 'Thank you' })).toBeVisible();
    expect((await answersOf(id))[0]?.answers).toMatchObject({ moment: 'Typed by keyboard' });
    await rater.context().close();
  });

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

    test('S619-26 at a phone’s width the rater form fits with no sideways scroll, and sends', async ({
      page,
      browser,
    }) => {
      const { id, client } = await raterPerson(page, 'raters-phone');
      const [link] = await makeLinks(client, 1);
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
      const rater = await context.newPage();
      await openLink(rater, link?.token ?? '');
      await expect(raterForm(rater)).toBeVisible();
      const glow = raterForm(rater).getByRole('radiogroup', { name: /^Glow:/ });
      // The form is measured as a person sees it drawn. It comes in a Suspense boundary streamed after the page's first
      // flush, and Griffel puts Fluent's styles into the server's HTML once, at that first flush (fluent-provider.tsx),
      // so until React hydrates the form its radios are the browser's bare 13 px inputs (#723: Edge, slower to hydrate,
      // was measured then). Fluent's styles make each radio's input the transparent layer over its whole point, the
      // touch target; its opacity of 0 says they have arrived, all in the same commit.
      await expect(glow.getByRole('radio', { name: '1 · Fixture low', exact: true })).toHaveCSS('opacity', '0');
      expect(await rater.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      // A rated item's seven points on one row, under the scale's end words, *Can't say* on a line of its own; still
      // one radio group, each radio with its whole name.
      const names = ['1 · Fixture low', '2', '3', '4', '5', '6', '7 · Fixture high'];
      const points = await Promise.all(
        names.map(async (name) => (await glow.getByRole('radio', { name, exact: true }).boundingBox())!),
      );
      for (const box of points) {
        expect(Math.abs(box.y - points[0]!.y)).toBeLessThan(1);
        expect(box.width).toBeGreaterThanOrEqual(32);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      const unknown = (await glow.getByRole('radio', { name: "Fixture can't say" }).boundingBox())!;
      expect(unknown.y).toBeGreaterThanOrEqual(points[0]!.y + points[0]!.height - 1);
      await expect(rater.getByText('Fixture low', { exact: true }).first()).toBeVisible();
      await expect(rater.getByText('Fixture high', { exact: true }).first()).toBeVisible();
      const send = raterForm(rater).getByRole('button', { name: 'Send my view' });
      expect((await send.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
      await fillAndSend(rater);
      await expect(rater.getByRole('heading', { level: 1, name: 'Thank you' })).toBeVisible();
      expect(await answersOf(id)).toHaveLength(1);
      await openRaters(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
      await context.close();
    });
  });

  test('S619-27 an answer lasts: a reload and a second tab show the link answered, and the person’s count holds', async ({
    page,
    browser,
  }) => {
    const { client } = await raterPerson(page, 'raters-lasts');
    const [link] = await makeLinks(client, 1, ['Jo']);
    const rater = await raterOn(browser, link?.token ?? '');
    await fillAndSend(rater);
    await expect(rater.getByRole('heading', { level: 1, name: 'Thank you' })).toBeVisible();
    await rater.reload();
    await expect(rater.getByRole('heading', { level: 1, name: 'This link was answered' })).toBeVisible();
    const second = await rater.context().newPage();
    await openLink(second, link?.token ?? '');
    await expect(second.getByRole('heading', { level: 1, name: 'This link was answered' })).toBeVisible();
    await openRaters(page);
    await expect(linkRow(page, 'Jo').getByText('Answered', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Answered: 1')).toBeVisible();
    await rater.context().close();
  });

  test('S619-28 a rater who would rather not take part closes the link without answering', async ({
    page,
    browser,
  }) => {
    const { id, client } = await raterPerson(page, 'raters-decline');
    const [link] = await makeLinks(client, 1, ['Kai']);
    const rater = await raterOn(browser, link?.token ?? '');
    await (await hydrated(rater.getByRole('button', { name: 'I’d rather not take part' }))).click();
    await rater
      .getByRole('dialog', { name: 'Decline and close this link?' })
      .getByRole('button', { name: 'Yes, withdraw' })
      .click();
    await expect(rater.getByRole('heading', { level: 1, name: 'Your link is closed' })).toBeVisible();
    expect((await linksOf(id))[0]?.status).toBe('withdrawn');
    expect(await answersOf(id)).toEqual([]);
  });

  test('S619-29 once links are made the labels are empty again, and every link is listed in the order made', async ({
    page,
  }) => {
    const { id } = await raterPerson(page, 'raters-order');
    await openRaters(page);
    await makeLinksOnPage(page, 3, ['Ana', 'Ben', 'Cy']);
    await expect(page.getByRole('textbox', { name: 'Ana: its address' })).toBeVisible();
    const form = makeForm(page);
    for (const n of [1, 2, 3])
      await expect(form.getByRole('textbox', { name: new RegExp(`Who is link ${String(n)} for`) })).toHaveValue('');
    await expect(form.getByRole('textbox', { name: /Your name, as they know you/ })).toHaveValue(SHOWN_NAME);
    await expect(linkList(page).getByRole('listitem')).toHaveText([/^Ana/, /^Ben/, /^Cy/]);
    await makeLinksOnPage(page, 2, ['Dee', 'Eli']);
    await expect(page.getByRole('textbox', { name: 'Dee: its address' })).toBeVisible();
    await page.reload();
    const order = [/^Ana/, /^Ben/, /^Cy/, /^Dee/, /^Eli/];
    await expect(linkList(page).getByRole('listitem')).toHaveText(order);
    await expect(page.getByText('In the order you made them, oldest first.')).toBeVisible();
    expect((await linksOf(id)).map((l) => l.label)).toEqual(['Ana', 'Ben', 'Cy', 'Dee', 'Eli']);
  });

  test('S619-30 a rater’s page carries the logo alone: no sign-in, no install, no site links', async ({
    page,
    browser,
  }) => {
    const { client } = await raterPerson(page, 'raters-header');
    const [link] = await makeLinks(client, 1);
    const rater = await raterOn(browser, link?.token ?? '');
    await expect(raterForm(rater)).toBeVisible();
    const banner = rater.getByRole('banner');
    await expect(banner.getByRole('link', { name: 'Xomoni' })).toBeVisible();
    await expect(banner.getByRole('link')).toHaveCount(1);
    await expect(banner.getByRole('navigation')).toHaveCount(0);
    await expect(banner.getByRole('button')).toHaveCount(0);
    await expect(rater.getByRole('link', { name: 'Sign in' })).toHaveCount(0);
    await fillAndSend(rater);
    await expect(rater.getByRole('heading', { level: 1, name: 'Thank you' })).toBeVisible();
    await expect(rater.getByRole('banner').getByRole('link')).toHaveCount(1);
    await rater.context().close();
  });
});
