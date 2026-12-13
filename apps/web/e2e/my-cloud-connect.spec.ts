import type { BrowserContext, Locator, Page, Route } from '@playwright/test';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { existingAccount, rest } from './support/brand';
import { PASSWORD, passwordInput, signInToDashboard } from './support/flows';
import { hydrated } from './support/hydration';
import { apiSignIn } from './support/two-factor';
import { expect, test } from './support/test';

// My Cloud: connect Telegram behind two locks (#698, docs/scenarios/698-my-cloud-connect.md, ADR-0067), against the
// local stack, with the in-memory Telegram that XOMONI_E2E_FAKE_TELEGRAM=1 selects (e2e/support/site-env.ts): no test
// reaches Telegram. A test steers the fake through `window.__xomoniFakeTelegram`
// (`modules/my-cloud/infrastructure/fake-telegram.ts`): `scan: 'manual'` keeps the QR code up until `scanNow()`, and
// `cloudPassword`, `unreachable` and `sessionsEnded` play the account and Telegram. The fake remembers the sessions it
// issued in the page's own storage, as Telegram's servers would. Rows are read with the tests' service role only to
// prove what was saved, changed or deleted. Each lock and unlock derives the key with 600,000 PBKDF2 rounds.

/** The person's My Cloud passphrase in these tests. */
const PASSPHRASE = 'blue kettle at dawn';

/** The fake account's cloud password and hint (`FAKE_CLOUD_PASSWORD`, `FAKE_PASSWORD_HINT`). */
const CLOUD_PASSWORD = 'cloud-pass';
const CLOUD_HINT = 'the fake hint';

/** The fake Telegram's own storage, where it keeps how many sessions it issued and which ended. */
const FAKE_STORAGE = 'xomoni-e2e-fake-telegram';

/** What a test can tell the fake Telegram, as `FakeTelegramControl` reads it. */
interface FakeControl {
  scan?: 'auto' | 'manual';
  cloudPassword?: boolean;
  unreachable?: boolean;
  sessionsEnded?: boolean;
}

/** The page's window, with the fake's controls. */
type FakeWindow = Window & { __xomoniFakeTelegram?: FakeControl & { scanNow?: () => void } };

/** Sets the fake Telegram's controls for every page `page` loads from now on. */
async function fakeTelegram(page: Page, control: FakeControl): Promise<void> {
  await page.addInitScript((value) => {
    (window as FakeWindow).__xomoniFakeTelegram = { ...value };
  }, control);
}

/** Changes the fake Telegram's controls in the page as it is. */
async function steer(page: Page, control: FakeControl): Promise<void> {
  await page.evaluate((value) => {
    const fake = window as FakeWindow;
    fake.__xomoniFakeTelegram = Object.assign(fake.__xomoniFakeTelegram ?? {}, value);
  }, control);
}

/** "Scans" the QR code the fake shows while `scan` is `manual`. */
async function scanNow(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => typeof (window as FakeWindow).__xomoniFakeTelegram?.scanNow === 'function'))
    .toBe(true);
  await page.evaluate(() => (window as FakeWindow).__xomoniFakeTelegram?.scanNow?.());
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 2, name, exact: true });
const intro = (page: Page) => heading(page, 'Your Telegram Saved Messages, here');
const qrStep = (page: Page) => heading(page, 'Scan the code with Telegram');
const passwordStep = (page: Page) => heading(page, 'Your Telegram cloud password');
const passphraseStep = (page: Page) => heading(page, 'Choose a My Cloud passphrase');
const unlockStep = (page: Page) => heading(page, 'Unlock My Cloud');
const connected = (page: Page) => heading(page, 'Connected');
const qrCode = (page: Page) => page.getByRole('img', { name: 'QR code to sign in to Telegram' });
const alert = (page: Page) => page.getByRole('main').getByRole('alert');

/** Opens My Cloud, its title shown. */
async function openCloud(page: Page): Promise<void> {
  await page.goto('/brand/cloud');
  await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toBeVisible();
}

/** Chooses *Connect Telegram* once React drives it. */
async function startConnect(page: Page): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: 'Connect Telegram', exact: true }))).click();
}

/** Types a passphrase and its confirmation, and submits them. */
async function choosePassphrase(page: Page, passphrase: string, confirm = passphrase): Promise<void> {
  await expect(passphraseStep(page)).toBeVisible();
  await passwordInput(page, 'Passphrase').fill(passphrase);
  await passwordInput(page, 'Confirm passphrase').fill(confirm);
  await page.getByRole('button', { name: 'Lock and save', exact: true }).click();
}

/** Connects from the introduction: the QR code (scanned by the fake), the passphrase, connected. */
async function connect(page: Page, passphrase = PASSPHRASE): Promise<void> {
  await startConnect(page);
  await choosePassphrase(page, passphrase);
  await expect(connected(page)).toBeVisible();
}

/** Types a passphrase into the unlock form and submits it. */
async function unlock(page: Page, passphrase: string): Promise<void> {
  await expect(unlockStep(page)).toBeVisible();
  const field = await hydrated(passwordInput(page, 'Passphrase'));
  await field.fill(passphrase);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
}

/** A signed-in person on My Cloud, with the fake Telegram set to `control`; their id and email. */
async function person(page: Page, label: string, control: FakeControl = {}) {
  await fakeTelegram(page, control);
  const account = await existingAccount(page, `cloud-${label}`);
  await openCloud(page);
  return account;
}

/** The person's sealed row, read with the tests' service role, or null. */
async function rowOf(userId: string): Promise<{ sealed: string; key_version: number; updated_at: string } | null> {
  const rows = await rest<{ sealed: string; key_version: number; updated_at: string }[]>(
    `my_cloud_sessions?user_id=eq.${userId}&select=sealed,key_version,updated_at`,
    { method: 'GET' },
  );
  return rows[0] ?? null;
}

/** The fake Telegram's memory in this page: the sessions it issued and those ended. */
async function fakeMemory(page: Page): Promise<{ issued: number; ended: string[] }> {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{"issued":0,"ended":[]}') as { issued: number; ended: string[] },
    FAKE_STORAGE,
  );
}

/** Fails every Server Action the page posts while `on()` is true, as a network gone would. */
async function failServerActions(page: Page, on: () => boolean): Promise<void> {
  await page.route('**/brand/cloud', (route: Route) => {
    const request = route.request();
    if (on() && request.method() === 'POST' && request.headers()['next-action'])
      return route.abort('internetdisconnected');
    return route.continue();
  });
}

/** Presses Tab until `target` has the focus, at most `max` times. */
async function tabTo(page: Page, target: Locator, max = 80): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('Tab never reached the target');
}

/** The page's width beyond the screen's: more than 0 scrolls sideways. */
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Everything the page's origin keeps in the browser: localStorage, sessionStorage, IndexedDB and cookies, as text. */
async function keptInBrowser(page: Page, context: BrowserContext): Promise<string> {
  const stored = await page.evaluate(async () => {
    const dump = (storage: Storage) =>
      Object.fromEntries(Object.keys(storage).map((key) => [key, storage.getItem(key)]));
    const databases: Record<string, unknown> = {};
    for (const info of await indexedDB.databases()) {
      if (!info.name) continue;
      const name = info.name;
      databases[name] = await new Promise((resolve) => {
        const opening = indexedDB.open(name);
        opening.onerror = () => resolve('unreadable');
        opening.onsuccess = () => {
          const db = opening.result;
          const stores = [...db.objectStoreNames];
          if (stores.length === 0) {
            db.close();
            resolve({});
            return;
          }
          const tx = db.transaction(stores, 'readonly');
          const out: Record<string, unknown> = {};
          for (const store of stores) {
            const all = tx.objectStore(store).getAll();
            all.onsuccess = () => {
              out[store] = all.result;
            };
          }
          tx.oncomplete = () => {
            db.close();
            resolve(out);
          };
        };
      });
    }
    return { local: dump(localStorage), session: dump(sessionStorage), databases };
  });
  const cookies = (await context.cookies()).map((cookie) => `${cookie.name}=${cookie.value}`);
  return JSON.stringify({ ...stored, cookies });
}

test.describe('My Cloud: connect Telegram behind two locks (#698)', { tag: ['@task-698'] }, () => {
  test('S698-01 connecting by QR code and a passphrase saves one sealed row, holding neither', async ({ page }) => {
    const { id } = await person(page, 'create');
    expect(await rowOf(id)).toBeNull();
    await connect(page);
    await expect(page.getByRole('main')).toContainText('My Cloud is connected to your Telegram Saved Messages');
    const row = await rowOf(id);
    expect(row).not.toBeNull();
    expect(row?.key_version).toBe(1);
    expect(row?.sealed).not.toContain('fake-session');
    expect(row?.sealed).not.toContain(PASSPHRASE);
    expect(Buffer.from(row?.sealed ?? '', 'base64').toString('latin1')).not.toContain('fake-session');
    const all = await rest<unknown[]>(`my_cloud_sessions?user_id=eq.${id}&select=user_id`, { method: 'GET' });
    expect(all).toHaveLength(1);
  });

  test('S698-02 after a reload, the passphrase opens My Cloud again with no new QR code', async ({ page }) => {
    await person(page, 'read');
    await connect(page);
    const issued = (await fakeMemory(page)).issued;
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
    await expect(qrStep(page)).toHaveCount(0);
    expect((await fakeMemory(page)).issued, 'no new sign-in').toBe(issued);
  });

  test('S698-03 a cloud password is asked for with Telegram’s hint, goes only to Telegram, and connects', async ({
    page,
  }) => {
    const { id } = await person(page, 'cloud-password', { cloudPassword: true });
    await startConnect(page);
    await expect(passwordStep(page)).toBeVisible();
    await expect(page.getByText(`Telegram’s hint: ${CLOUD_HINT}`)).toBeVisible();
    await expect(page.getByText('It goes only to Telegram. Xomoni never sees, keeps or sends it.')).toBeVisible();
    await passwordInput(page, 'Cloud password').fill(CLOUD_PASSWORD);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await choosePassphrase(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
    expect(await rowOf(id)).not.toBeNull();
  });

  test('S698-04 a forgotten passphrase: connecting again by QR with a new one replaces the row', async ({ page }) => {
    const { id } = await person(page, 'update');
    await connect(page, 'the old passphrase');
    const before = await rowOf(id);
    await page.reload();
    await expect(unlockStep(page)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Forgot your passphrase?' }))).click();
    await expect(qrStep(page)).toBeVisible();
    await choosePassphrase(page, 'the new passphrase');
    await expect(connected(page)).toBeVisible();
    const after = await rowOf(id);
    expect(after?.sealed).not.toBe(before?.sealed);
    expect(Date.parse(after?.updated_at ?? '')).toBeGreaterThan(Date.parse(before?.updated_at ?? ''));
    await page.reload();
    await unlock(page, 'the old passphrase');
    await expect(alert(page)).toHaveText('That passphrase doesn’t open it. Check it and try again.');
    await unlock(page, 'the new passphrase');
    await expect(connected(page)).toBeVisible();
  });

  test('S698-05 Disconnect ends the session at Telegram and deletes the row', async ({ page }) => {
    const { id } = await person(page, 'delete');
    await connect(page);
    expect(await rowOf(id)).not.toBeNull();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Disconnect My Cloud?' });
    await dialog.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(intro(page)).toBeVisible();
    await expect(page.getByRole('main')).toContainText('Disconnected. Telegram ended Xomoni’s session');
    expect(await rowOf(id)).toBeNull();
    expect((await fakeMemory(page)).ended).toEqual(['fake-session-1']);
  });

  test('S698-06 a passphrase shorter than 8 characters is refused, and nothing is saved', async ({ page }) => {
    const { id } = await person(page, 'short');
    await startConnect(page);
    await choosePassphrase(page, 'short');
    await expect(page.getByText('Use at least 8 characters.')).toBeVisible();
    await expect(passwordInput(page, 'Passphrase')).toHaveAttribute('aria-invalid', 'true');
    await expect(passphraseStep(page)).toBeVisible();
    expect(await rowOf(id)).toBeNull();
  });

  test('S698-07 replacing a connection: a confirmation that doesn’t match changes nothing until it does', async ({
    page,
  }) => {
    const { id } = await person(page, 'mismatch');
    await connect(page, 'the old passphrase');
    const before = await rowOf(id);
    await page.reload();
    await expect(unlockStep(page)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Forgot your passphrase?' }))).click();
    await expect(qrStep(page)).toBeVisible();
    await choosePassphrase(page, 'the new passphrase', 'the new passphrase!');
    await expect(page.getByText('The two passphrases don’t match.')).toBeVisible();
    expect(await rowOf(id)).toEqual(before);
    await choosePassphrase(page, 'the new passphrase');
    await expect(connected(page)).toBeVisible();
    expect((await rowOf(id))?.sealed).not.toBe(before?.sealed);
  });

  test('S698-08 a wrong passphrase doesn’t open it, and the right one still does', async ({ page }) => {
    await person(page, 'wrong-passphrase');
    await connect(page);
    await page.reload();
    await unlock(page, 'not the passphrase');
    await expect(alert(page)).toHaveText('That passphrase doesn’t open it. Check it and try again.');
    await expect(unlockStep(page)).toBeVisible();
    await expect(connected(page)).toHaveCount(0);
    await unlock(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
  });

  test('S698-09 a wrong cloud password is asked again, and the right one connects', async ({ page }) => {
    await person(page, 'wrong-cloud-password', { cloudPassword: true });
    await startConnect(page);
    await expect(passwordStep(page)).toBeVisible();
    await passwordInput(page, 'Cloud password').fill('not it');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(alert(page)).toHaveText('That password wasn’t right. Try again.');
    await passwordInput(page, 'Cloud password').fill(CLOUD_PASSWORD);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await choosePassphrase(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
  });

  test('S698-10 saving with the network down says so and keeps nothing; trying again connects', async ({ page }) => {
    const { id } = await person(page, 'save-offline');
    let offline = true;
    await failServerActions(page, () => offline);
    await startConnect(page);
    await choosePassphrase(page, PASSPHRASE);
    await expect(alert(page)).toHaveText(
      'My Cloud couldn’t save your connection. Check your internet connection and try again.',
    );
    await expect(passphraseStep(page)).toBeVisible();
    expect(await rowOf(id)).toBeNull();
    offline = false;
    await page.getByRole('button', { name: 'Lock and save', exact: true }).click();
    await expect(connected(page)).toBeVisible();
    expect(await rowOf(id)).not.toBeNull();
  });

  test('S698-11 Telegram out of reach while unlocking: it says so, keeps the row, and trying again connects', async ({
    page,
  }) => {
    const { id } = await person(page, 'unlock-offline');
    await connect(page);
    await fakeTelegram(page, { unreachable: true });
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect(alert(page)).toHaveText(
      'Telegram can’t be reached right now. Check your internet connection and try again.',
    );
    expect(await rowOf(id)).not.toBeNull();
    await steer(page, { unreachable: false });
    await unlock(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
  });

  test('S698-12 a session ended in Telegram’s Devices: the row is deleted and connecting again is offered', async ({
    page,
  }) => {
    const { id } = await person(page, 'ended');
    await connect(page);
    await fakeTelegram(page, { sessionsEnded: true });
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect(intro(page)).toBeVisible();
    await expect(page.getByRole('main')).toContainText(
      'Your Telegram connection ended, so Xomoni deleted its locked copy.',
    );
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
    await expect.poll(() => rowOf(id)).toBeNull();
  });

  test('S698-13 another person sees the introduction, and Row Level Security gives them nothing', async ({
    page,
    browser,
  }) => {
    const first = await person(page, 'owner');
    await connect(page);
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    const second = await existingAccount(otherPage, 'cloud-other');
    await openCloud(otherPage);
    await expect(intro(otherPage)).toBeVisible();
    await expect(unlockStep(otherPage)).toHaveCount(0);
    const client = await apiSignIn(second.email, PASSWORD);
    const mine = await client.from('my_cloud_sessions').select('user_id, sealed');
    expect(mine.error).toBeNull();
    expect(mine.data).toEqual([]);
    const theirs = await client.from('my_cloud_sessions').select('sealed').eq('user_id', first.id);
    expect(theirs.data ?? []).toEqual([]);
    expect(await rowOf(first.id)).not.toBeNull();
    await other.close();
  });

  test('S698-14 a visitor is sent to sign in, and sees nothing of My Cloud', async ({ page }) => {
    await page.goto('/brand/cloud');
    await expect(page).toHaveURL(/\/login\?next=%2Fbrand%2Fcloud$/);
    await expect(page.getByRole('heading', { level: 1, name: 'My Cloud' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toHaveCount(0);
  });

  test('S698-15 after ten unlocks in an hour, the next is refused and the session isn’t returned', async ({ page }) => {
    const { id } = await person(page, 'rate-limit');
    await connect(page);
    await rest('my_cloud_unlocks', {
      method: 'POST',
      body: Array.from({ length: 10 }, () => ({ user_id: id })),
      prefer: 'return=minimal',
    });
    const answers: string[] = [];
    page.on('response', (response) => {
      if (response.request().method() === 'POST' && response.request().headers()['next-action'])
        void response.text().then(
          (text) => answers.push(text),
          () => undefined,
        );
    });
    await page.reload();
    await unlock(page, PASSPHRASE);
    await expect(alert(page)).toHaveText(
      'My Cloud was unlocked 10 times in the last hour, the most it allows. Try again later.',
    );
    await expect(connected(page)).toHaveCount(0);
    expect(answers.join('\n')).toContain('rate-limited');
    expect(answers.join('\n')).not.toContain('iterations');
    const counted = await rest<unknown[]>(`my_cloud_unlocks?user_id=eq.${id}&select=id`, { method: 'GET' });
    expect(counted).toHaveLength(10);
  });

  test('S698-16 no request carries the passphrase, the cloud password or the session, only the envelope', async ({
    page,
  }) => {
    const bodies: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      bodies.push(`${url}\n${JSON.stringify(request.headers())}\n${request.postData() ?? ''}`);
    });
    await person(page, 'requests', { cloudPassword: true });
    await startConnect(page);
    await passwordInput(page, 'Cloud password').fill(CLOUD_PASSWORD);
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await choosePassphrase(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await unlock(page, PASSPHRASE);
    await expect(connected(page)).toBeVisible();
    const all = bodies.join('\n');
    expect(all).not.toContain(PASSPHRASE);
    expect(all).not.toContain(encodeURIComponent(PASSPHRASE));
    expect(all).not.toContain(CLOUD_PASSWORD);
    expect(all).not.toContain('fake-session');
    // The envelope did go: the save carried the person's lock's output, its fields and no more.
    expect(bodies.some((body) => body.includes('iterations') && body.includes('salt'))).toBe(true);
  });

  test('S698-17 only My Cloud’s policy lets the page reach Telegram and run WebAssembly; both keep Trusted Types', async ({
    page,
  }) => {
    await existingAccount(page, 'cloud-csp');
    const cloud = (await page.goto('/brand/cloud'))?.headers()['content-security-policy'] ?? '';
    const brand = (await page.goto('/brand'))?.headers()['content-security-policy'] ?? '';
    expect(cloud).toContain('wss://*.web.telegram.org');
    expect(cloud).toContain("'wasm-unsafe-eval'");
    expect(brand).not.toContain('telegram');
    expect(brand).not.toContain("'wasm-unsafe-eval'");
    for (const policy of [cloud, brand]) {
      expect(policy).toContain("require-trusted-types-for 'script'");
      expect(policy).toContain('trusted-types default');
      expect(policy).not.toContain("'unsafe-eval'");
    }
  });

  test('S698-18 disconnecting while Xomoni can’t be reached says so; the row stays until a later try', async ({
    page,
  }) => {
    const { id } = await person(page, 'disconnect-offline');
    await connect(page);
    let offline = true;
    await failServerActions(page, () => offline);
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Disconnect My Cloud?' })
      .getByRole('button', { name: 'Disconnect', exact: true })
      .click();
    await expect(heading(page, 'Couldn’t finish disconnecting')).toBeVisible();
    await expect(alert(page)).toHaveText(
      'Telegram ended Xomoni’s session, but Xomoni couldn’t delete its locked copy. Try again.',
    );
    expect(await rowOf(id)).not.toBeNull();
    offline = false;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(intro(page)).toBeVisible();
    expect(await rowOf(id)).toBeNull();
  });

  test('S698-19 never connected: what My Cloud is, what Xomoni keeps, the Telegram API line, and Connect Telegram', async ({
    page,
  }) => {
    await person(page, 'empty');
    await expect(intro(page)).toBeVisible();
    const keeps = page.getByRole('list', { name: 'What Xomoni keeps' }).getByRole('listitem');
    await expect(keeps).toHaveCount(3);
    await expect(keeps.first()).toContainText('Only your Telegram session, locked twice');
    await expect(keeps.nth(1)).toContainText('Never your files, their names or your messages');
    await expect(
      page.getByText('My Cloud uses the Telegram API. Xomoni isn’t affiliated with Telegram.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
    await expect(unlockStep(page)).toHaveCount(0);
    await expect(page.getByRole('main').locator('input')).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Your files' })).toHaveCount(0);
  });

  test('S698-20 connected: the place for the files says they come next, with no sample file', async ({ page }) => {
    await person(page, 'files-next');
    await connect(page);
    const files = page.getByRole('region', { name: 'Your files' });
    await expect(files).toContainText('Your files arrive in the next step of My Cloud.');
    for (const role of ['listitem', 'table', 'img', 'link', 'row'] as const)
      await expect(files.getByRole(role), role).toHaveCount(0);
    expect(await files.innerText()).not.toMatch(/\d/);
  });

  test('S698-21 Cancel on the QR code shows the introduction again, and nothing is saved', async ({ page }) => {
    const { id } = await person(page, 'cancel-qr', { scan: 'manual' });
    await startConnect(page);
    await expect(qrCode(page)).toBeVisible();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(intro(page)).toBeVisible();
    await expect(qrCode(page)).toHaveCount(0);
    expect(await rowOf(id)).toBeNull();
    expect((await fakeMemory(page)).issued).toBe(0);
  });

  test('S698-22 cancelling Disconnect, or pressing Escape, stays connected and keeps the row', async ({ page }) => {
    const { id } = await person(page, 'cancel-delete');
    await connect(page);
    const dialog = page.getByRole('dialog', { name: 'Disconnect My Cloud?' });
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(connected(page)).toBeVisible();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(connected(page)).toBeVisible();
    expect(await rowOf(id)).not.toBeNull();
    expect((await fakeMemory(page)).ended).toEqual([]);
  });

  test('S698-23 by keyboard alone: connect, choose a passphrase, lock and unlock, focus on each heading, no violation', async ({
    page,
  }) => {
    await person(page, 'keyboard', { scan: 'manual' });
    await expectNoSeriousA11yViolations(page);
    const connectButton = await hydrated(page.getByRole('button', { name: 'Connect Telegram', exact: true }));
    await tabTo(page, connectButton);
    await page.keyboard.press('Enter');
    await expect(qrStep(page)).toBeFocused();
    await expect(qrCode(page)).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await scanNow(page);
    await expect(passphraseStep(page)).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await tabTo(page, passwordInput(page, 'Passphrase'));
    await page.keyboard.type(PASSPHRASE);
    await tabTo(page, passwordInput(page, 'Confirm passphrase'), 3);
    await page.keyboard.type(PASSPHRASE);
    await page.keyboard.press('Enter');
    await expect(connected(page)).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await tabTo(page, page.getByRole('button', { name: 'Lock', exact: true }), 10);
    await page.keyboard.press('Enter');
    await expect(unlockStep(page)).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await tabTo(page, passwordInput(page, 'Passphrase'), 5);
    await page.keyboard.type(PASSPHRASE);
    await page.keyboard.press('Enter');
    await expect(connected(page)).toBeFocused();
  });

  test.describe('on a phone 360 px wide', () => {
    test.use({ viewport: { width: 360, height: 780 }, hasTouch: true });

    test('S698-24 the QR code, the passphrase and Connected fit, with no violation', async ({ page }) => {
      await person(page, 'phone', { scan: 'manual' });
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await startConnect(page);
      await expect(qrCode(page)).toBeVisible();
      const box = await qrCode(page).boundingBox();
      expect(box?.width ?? 0).toBeGreaterThan(150);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
      await expect(page.getByRole('link', { name: 'On this phone? Open Telegram' })).toHaveAttribute(
        'href',
        /^tg:\/\/login\?token=/,
      );
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expectNoSeriousA11yViolations(page);
      await scanNow(page);
      await expect(passphraseStep(page)).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expectNoSeriousA11yViolations(page);
      await choosePassphrase(page, PASSPHRASE);
      await expect(connected(page)).toBeVisible();
      expect(await overflow(page)).toBeLessThanOrEqual(0);
      await expectNoSeriousA11yViolations(page);
    });
  });

  test('S698-25 connected in one browser, the passphrase opens it in another with no QR code', async ({
    page,
    browser,
  }) => {
    const { email } = await person(page, 'two-browsers');
    await connect(page);
    // Telegram's servers know the session in any browser; the fake keeps that memory in the page's storage, so the
    // second browser is given the same memory.
    const memory = await page.evaluate((key) => localStorage.getItem(key), FAKE_STORAGE);
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.addInitScript(
      ([key, value]) => {
        if (value) localStorage.setItem(key, value);
      },
      [FAKE_STORAGE, memory] as const,
    );
    await signInToDashboard(otherPage, email, PASSWORD);
    await openCloud(otherPage);
    await unlock(otherPage, PASSPHRASE);
    await expect(connected(otherPage)).toBeVisible();
    await expect(qrStep(otherPage)).toHaveCount(0);
    await other.close();
  });

  test('S698-26 after Lock and a reload, the passphrase is asked again, and nothing secret is kept in the browser', async ({
    page,
    context,
  }) => {
    await person(page, 'persistence');
    await connect(page);
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await expect(unlockStep(page)).toBeVisible();
    await page.reload();
    await expect(unlockStep(page)).toBeVisible();
    const kept = await keptInBrowser(page, context);
    expect(kept).not.toContain(PASSPHRASE);
    expect(kept).not.toContain('fake-session');
    expect(kept).not.toContain('iterations');
  });
});
