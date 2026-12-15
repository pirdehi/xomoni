import type { Locator, Page, Request } from '@playwright/test';
import type { FakeFileMessage, FakeMessage } from '../src/modules/my-cloud/infrastructure/fake-control';
import { expectNoSeriousA11yViolations } from './support/a11y';
import { PASSWORD, signInToDashboard } from './support/flows';
import {
  FAKE_STORAGE,
  type FakeControl,
  type FakeWindow,
  PASSPHRASE,
  connect,
  connected,
  fakeTelegram,
  intro,
  openCloud,
  overflow,
  person,
  png,
  rowOf,
  steer,
  tabTo,
  unlock,
} from './support/my-cloud';
import { expect, test } from './support/test';

// My Cloud: folders, kept in Telegram (#702, docs/scenarios/702-my-cloud-folders.md, ADR-0069 §6), against the local
// stack with the in-memory Telegram (XOMONI_E2E_FAKE_TELEGRAM=1). The folders are one small file in the fake's Saved
// Messages, `xomoni-my-cloud.json`, as in the person's own: a test puts one there (`savedMessages`) and reads back
// what Saved Messages hold after each change (`savedNow`), the index's text included. Telegram's servers keep Saved
// Messages for every tab and browser: to carry them over a reload, into another tab or into another browser, a test
// gives one page's `savedNow` as the next one's `savedMessages`. No test reaches Telegram.

// ——— Saved Messages ———

/** The folder index's name in Saved Messages. */
const INDEX = 'xomoni-my-cloud.json';

/** A folder as the index keeps it. */
interface StoredFolder {
  id: string;
  name: string;
  files: number[];
}

/** A message's time: a minute later for each id, so newer messages are newer. */
const sentAt = (id: number) => new Date(Date.UTC(2026, 11, 14, 9) + (id % 10_000) * 60_000).toISOString();

/** A document in Saved Messages, message `id`, holding `content`. */
function doc(id: number, name: string, mime: string, content: Buffer): FakeFileMessage {
  return {
    kind: 'file',
    media: 'document',
    name,
    mime,
    size: content.length,
    date: sentAt(id),
    contentBase64: content.toString('base64'),
    id,
  };
}

/** A document named as the index, message `id`, holding `text`: My Cloud's index, or someone else's file. */
function indexFile(id: number, text: string): FakeFileMessage {
  return {
    kind: 'file',
    media: 'document',
    name: INDEX,
    mime: 'application/json',
    date: sentAt(id),
    content: text,
    id,
  };
}

/** My Cloud's index of `folders`, message `id`, as My Cloud writes it; `version` 2 is a newer Xomoni's. */
const indexOf = (id: number, folders: StoredFolder[], version = 1) =>
  indexFile(id, JSON.stringify({ app: 'xomoni-my-cloud', version, folders }));

/** A small PDF that says `words`. */
const pdf = (words: string) => Buffer.from(`%PDF-1.4\n% ${words}\n%%EOF\n`);

const PLAN = doc(40, 'Plan.pdf', 'application/pdf', pdf('the plan'));
const JUNE = doc(39, 'Invoice June.pdf', 'application/pdf', pdf('the invoice of June'));
const MAY = doc(38, 'Invoice May.pdf', 'application/pdf', pdf('the invoice of May'));
const LOGO = doc(37, 'Logo.png', 'image/png', png(24, 24));
const NOTES = doc(36, 'Notes.txt', 'text/plain', Buffer.from('notes for Monday'));

/** The person's files, newest first. */
const FILES = [PLAN, JUNE, MAY, LOGO, NOTES];
/** Their names, as the top level lists them with no folder. */
const ALL = ['Plan.pdf', 'Invoice June.pdf', 'Invoice May.pdf', 'Logo.png', 'Notes.txt'];
/** The top level with both invoices in a folder. */
const NO_INVOICES = ['Plan.pdf', 'Logo.png', 'Notes.txt'];

/** An empty folder `Invoices`. */
const INVOICES: StoredFolder = { id: 'invoices0001', name: 'Invoices', files: [] };
/** `Invoices`, holding both invoices. */
const INVOICES_HELD: StoredFolder = { ...INVOICES, files: [38, 39] };

/** The folder the fake picker hands over: `Documents` in the browser's private file system. */
const DOCUMENTS = { folder: 'Documents' } as const;

// ——— The fake Telegram ———

/** True for a message named as the index. */
const isIndex = (message: FakeMessage): message is FakeFileMessage => message.kind === 'file' && message.name === INDEX;

/** Saved Messages as they are now in this page's fake Telegram, newest first, each with its id. */
const savedNow = (page: Page) =>
  page.evaluate((): FakeMessage[] => (window as FakeWindow).__xomoniFakeTelegram?.savedNow ?? []);

/** The indexes the page sent to Saved Messages, newest first. */
const indexesSent = (page: Page) =>
  page.evaluate((): FakeFileMessage[] => (window as FakeWindow).__xomoniFakeTelegram?.foldersSent ?? []);

/** The ids of the messages deleted from Saved Messages: only the indexes the page replaced. */
const deletedIds = (page: Page) =>
  page.evaluate((): number[] => (window as FakeWindow).__xomoniFakeTelegram?.deletedIds ?? []);

/** The folders of the newest index in Saved Messages now, as it keeps them; none without one. */
async function stored(page: Page): Promise<StoredFolder[]> {
  const index = (await savedNow(page)).find(isIndex);
  return index?.content === undefined ? [] : (JSON.parse(index.content) as { folders: StoredFolder[] }).folders;
}

/** The ids of the files in Saved Messages now, the index left out. */
const fileIdsNow = async (page: Page) =>
  (await savedNow(page)).filter((message) => message.kind === 'file' && !isIndex(message)).map(({ id }) => id);

// ——— The page ———

/** *New folder*. */
const newFolder = (page: Page) => page.getByRole('button', { name: 'New folder', exact: true });
/** The row of folder `name`, which opens it: its accessible name says how many files it holds. */
const folderRow = (page: Page, name: string, count: number) =>
  page.getByRole('button', { name: `${name}, ${String(count)} file${count === 1 ? '' : 's'}`, exact: true });
/** The menu of folder `name`: *Rename* and *Delete*. */
const folderMenu = (page: Page, name: string) =>
  page.getByRole('button', { name: `Rename or delete ${name}`, exact: true });
/** The open folder's name, where the focus goes as it opens. */
const folderHeading = (page: Page, name: string) => page.getByRole('heading', { level: 4, name, exact: true });
/** The way back from a folder. */
const allFiles = (page: Page) => page.getByRole('button', { name: 'All files', exact: true });
/** *Move to* on the file named `file`. */
const moveTo = (page: Page, file: string) => page.getByRole('button', { name: `Move to, ${file}`, exact: true });
/** An item of the menu open. */
const menuItem = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
/** The dialog named `name`. */
const dialogNamed = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
/** A folder dialog's name field. */
const nameField = (dialog: Locator) => dialog.getByRole('textbox', { name: 'Name', exact: true });
/** The polite live region that says each change to the folders. */
const folderStatus = (page: Page) => page.getByTestId('my-cloud-folder-status');
/** The page's live region. */
const announced = (page: Page) => page.getByTestId('my-cloud-status');
/** The files at the top level. */
const filesList = (page: Page) => page.getByRole('list', { name: 'Your files', exact: true });
/** The files of the open folder `name`. */
const folderList = (page: Page, name: string) => page.getByRole('list', { name, exact: true });
/** The row of the file named `name` in `list`. */
const fileRow = (list: Locator, name: string) =>
  list.getByRole('listitem').filter({ has: list.page().getByRole('button', { name: `Open ${name}`, exact: true }) });

/** What the folders say when there is none yet. */
const NONE_YET = 'No folders yet. Make one with New folder, then put files in it with Move to.';

/** The names in `list`, top first: a file's, or a folder's. */
const namesIn = (list: Locator) =>
  list
    .getByRole('listitem')
    .evaluateAll((rows) => rows.map((row) => row.querySelector('[dir="auto"]')?.textContent ?? ''));
/** The files the top level lists. */
const topLevel = (page: Page) => namesIn(filesList(page));
/** The folders listed, top first. */
const folderNames = (page: Page) => namesIn(page.getByRole('list', { name: 'Folders', exact: true }));

/** Waits until the files and the folders are read: neither says it is still reading. */
async function settled(page: Page): Promise<void> {
  await expect(page.getByText('Reading your files from Telegram…')).toHaveCount(0);
  await expect(page.getByText('Reading your folders…')).toHaveCount(0);
}

/** A signed-in person on My Cloud with `control`, connected, the files and folders read; their id and email. */
async function connectedWith(page: Page, label: string, control: FakeControl) {
  const account = await person(page, label, control);
  await connect(page);
  await settled(page);
  return account;
}

/** Unlocks the page again after a reload, its fake Telegram given `savedMessages`, as Telegram's servers keep them. */
async function reloadWith(page: Page, savedMessages: FakeMessage[]): Promise<void> {
  await fakeTelegram(page, { savedMessages });
  await page.reload();
  await unlock(page, PASSPHRASE);
  await expect(connected(page)).toBeVisible();
  await settled(page);
}

/** Makes folder `name` with *New folder*, and waits until it is kept. */
async function makeFolder(page: Page, name: string): Promise<void> {
  await newFolder(page).click();
  const dialog = dialogNamed(page, 'New folder');
  await nameField(dialog).fill(name);
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(folderStatus(page)).toHaveText(`Folder ${name} made.`);
  await expect(dialog).toHaveCount(0);
}

/** Moves the file named `file` into folder `to` with *Move to*, and waits until it is kept. */
async function move(page: Page, file: string, to: string): Promise<void> {
  await moveTo(page, file).click();
  await menuItem(page, to).click();
  await expect(folderStatus(page)).toHaveText(`${file} moved to ${to}.`);
}

/** Renames folder `name` to `to` from its menu, and waits until it is kept. */
async function rename(page: Page, name: string, to: string): Promise<void> {
  await folderMenu(page, name).click();
  await menuItem(page, 'Rename').click();
  const dialog = dialogNamed(page, `Rename ${name}`);
  await nameField(dialog).fill(to);
  await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(folderStatus(page)).toHaveText(`Folder ${name} renamed ${to}.`);
  await expect(dialog).toHaveCount(0);
}

/** Opens the dialog that asks to delete folder `name`, from its menu. */
async function askToDelete(page: Page, name: string): Promise<Locator> {
  await folderMenu(page, name).click();
  await menuItem(page, 'Delete').click();
  const dialog = dialogNamed(page, `Delete ${name}?`);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Deletes folder `name` from its menu, and waits until it is kept. */
async function deleteFolder(page: Page, name: string): Promise<void> {
  const dialog = await askToDelete(page, name);
  await dialog.getByRole('button', { name: 'Delete folder', exact: true }).click();
  await expect(folderStatus(page)).toHaveText(`Folder ${name} deleted. Its files are back at the top level.`);
}

/** Presses Shift+Tab until `target` has the focus, at most `max` times. */
async function tabBackTo(page: Page, target: Locator, max = 40): Promise<void> {
  for (let presses = 1; presses <= max; presses++) {
    await page.keyboard.press('Shift+Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error('Shift+Tab never reached the target');
}

/** Fails unless `part` lies across the 360 px screen, inside it, and shows its text whole. */
async function fitsThePhone(part: Locator, what: string): Promise<void> {
  const box = await part.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 360, `${what}: inside the screen`).toBe(true);
  const cut = await part.evaluate((element) => element.scrollWidth > element.clientWidth + 1);
  expect(cut, `${what}: nothing cut off`).toBe(false);
}

test.describe('My Cloud: folders, kept in Telegram (#702)', { tag: ['@task-702'] }, () => {
  test('S702-01 New folder Invoices: shown above the files, and kept in the index in Saved Messages', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-create', { savedMessages: FILES });
    await expect(page.getByText(NONE_YET, { exact: true })).toBeVisible();
    await makeFolder(page, 'Invoices');
    const row = folderRow(page, 'Invoices', 0);
    await expect(row).toBeVisible();
    const [folderBox, fileBox] = [
      await row.boundingBox(),
      await filesList(page).getByRole('listitem').first().boundingBox(),
    ];
    expect(folderBox && fileBox && folderBox.y + folderBox.height <= fileBox.y, 'above the files').toBe(true);
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    // Saved Messages hold the index: My Cloud's, version 1, with the folder under an id of its own.
    const [sent] = await indexesSent(page);
    expect(sent).toMatchObject({ kind: 'file', media: 'document', name: INDEX, mime: 'application/json' });
    const index = JSON.parse(sent?.content ?? '') as { app: string; version: number; folders: StoredFolder[] };
    expect(index).toMatchObject({ app: 'xomoni-my-cloud', version: 1 });
    expect(index.folders).toEqual([{ id: expect.stringMatching(/^[a-z0-9]{12}$/), name: 'Invoices', files: [] }]);
    expect(await stored(page)).toEqual(index.folders);
    expect(await deletedIds(page)).toEqual([]);
  });

  test('S702-02 Move to puts two PDFs in Invoices: they leave the top level, and Invoices and the index hold two', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-move', { savedMessages: [indexOf(41, [INVOICES]), ...FILES] });
    await move(page, 'Invoice June.pdf', 'Invoices');
    await move(page, 'Invoice May.pdf', 'Invoices');
    await expect.poll(() => topLevel(page)).toEqual(NO_INVOICES);
    await expect(folderRow(page, 'Invoices', 2)).toBeVisible();
    expect(await stored(page)).toEqual([INVOICES_HELD]);
    // Each change replaced the index it was made from, and deleted nothing else.
    const sent = (await indexesSent(page)).map(({ id }) => id);
    expect(await deletedIds(page)).toEqual([41, sent[1]]);
    expect(await fileIdsNow(page)).toEqual([40, 39, 38, 37, 36]);
  });

  test('S702-03 a folder of three files opens: newest first, each with its icon, the way back, and Open works', async ({
    page,
  }) => {
    const folder = { ...INVOICES, files: [37, 38, 39] };
    await connectedWith(page, 'folders-open', {
      savedMessages: [indexOf(41, [folder]), ...FILES],
      memoriPick: DOCUMENTS,
    });
    await expect.poll(() => topLevel(page)).toEqual(['Plan.pdf', 'Notes.txt']);
    await folderRow(page, 'Invoices', 3).click();
    await expect(folderHeading(page, 'Invoices')).toBeFocused();
    const list = folderList(page, 'Invoices');
    await expect.poll(() => namesIn(list)).toEqual(['Invoice June.pdf', 'Invoice May.pdf', 'Logo.png']);
    for (const [name, kind] of [
      ['Invoice June.pdf', 'PDF'],
      ['Invoice May.pdf', 'PDF'],
      ['Logo.png', 'Picture'],
    ] as const)
      await expect(fileRow(list, name).getByRole('img', { name: kind, exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Where you are in My Cloud', exact: true })).toBeVisible();
    await expect(allFiles(page)).toBeVisible();
    await expect(announced(page)).toHaveText('3 files in Invoices. That’s all.');
    await expect(page.getByText('That’s all the files in this folder.', { exact: true })).toBeVisible();
    // Open works as at the top level.
    await page.getByRole('button', { name: 'Open Logo.png', exact: true }).click();
    const viewer = dialogNamed(page, 'Logo.png');
    await expect(viewer.getByRole('img', { name: 'Logo.png', exact: true })).toBeVisible();
  });

  test('S702-04 Invoices renamed Bills: shown as Bills, holding the same files, in the index too', async ({ page }) => {
    await connectedWith(page, 'folders-rename', { savedMessages: [indexOf(41, [INVOICES_HELD]), ...FILES] });
    await rename(page, 'Invoices', 'Bills');
    await expect(folderRow(page, 'Bills', 2)).toBeVisible();
    await expect(folderRow(page, 'Invoices', 2)).toHaveCount(0);
    await expect(folderMenu(page, 'Bills')).toBeFocused();
    expect(await stored(page)).toEqual([{ ...INVOICES_HELD, name: 'Bills' }]);
    await folderRow(page, 'Bills', 2).click();
    await expect.poll(() => namesIn(folderList(page, 'Bills'))).toEqual(['Invoice June.pdf', 'Invoice May.pdf']);
  });

  test('S702-05 a folder of two files deleted: the dialog says they stay, and they are back at the top level', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-delete', { savedMessages: [indexOf(41, [INVOICES_HELD]), ...FILES] });
    await expect.poll(() => topLevel(page)).toEqual(NO_INVOICES);
    const dialog = await askToDelete(page, 'Invoices');
    await expect(dialog).toContainText(
      'Its 2 files stay in your Saved Messages and go back to the top level of My Cloud. Deleting a folder never deletes a file.',
    );
    await dialog.getByRole('button', { name: 'Delete folder', exact: true }).click();
    await expect(folderStatus(page)).toHaveText('Folder Invoices deleted. Its files are back at the top level.');
    await expect(folderRow(page, 'Invoices', 2)).toHaveCount(0);
    await expect(page.getByText(NONE_YET, { exact: true })).toBeVisible();
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    await expect(newFolder(page)).toBeFocused();
    expect(await stored(page)).toEqual([]);
    // Every file is still in Saved Messages: only the index the change was made from is gone.
    expect(await fileIdsNow(page)).toEqual([40, 39, 38, 37, 36]);
    expect(await deletedIds(page)).toEqual([41]);
  });

  test('S702-06 a file uploaded while Invoices is open goes into Invoices, not the top level', async ({ page }) => {
    await connectedWith(page, 'folders-upload', { savedMessages: [indexOf(41, [INVOICES]), ...FILES] });
    await folderRow(page, 'Invoices', 0).click();
    await expect(page.getByText('Files you upload or drop here go into Invoices.', { exact: true })).toBeVisible();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: 'Upload files', exact: true }).click(),
    ]);
    await chooser.setFiles([{ name: 'Scan.pdf', mimeType: 'application/pdf', buffer: pdf('the scan') }]);
    await expect(page.getByRole('log')).toContainText('Scan.pdf: Sent to your Saved Messages, in Invoices.');
    await expect.poll(() => namesIn(folderList(page, 'Invoices'))).toEqual(['Scan.pdf']);
    const [uploaded] = await page.evaluate(() => (window as FakeWindow).__xomoniFakeTelegram?.uploaded ?? []);
    expect(uploaded?.name).toBe('Scan.pdf');
    expect(await stored(page)).toEqual([{ ...INVOICES, files: [uploaded?.id] }]);
    await allFiles(page).click();
    await expect(folderRow(page, 'Invoices', 1)).toBeFocused();
    await expect.poll(() => topLevel(page)).toEqual(ALL);
  });

  test('S702-07 in two tabs: a folder made in one and a file moved in the other are both kept, and shown after a reload', async ({
    page,
    context,
  }) => {
    const control: FakeControl = { savedMessages: [indexOf(41, [INVOICES]), ...FILES] };
    await connectedWith(page, 'folders-two-tabs', control);
    const other = await context.newPage();
    await fakeTelegram(other, control);
    await openCloud(other);
    await unlock(other, PASSPHRASE);
    await expect(connected(other)).toBeVisible();
    await settled(other);
    await expect(folderRow(other, 'Invoices', 0)).toBeVisible();
    await makeFolder(page, 'Photos');
    // Telegram's servers, which both tabs reach, now hold the first tab's change.
    await steer(other, { savedMessages: await savedNow(page), foldersSent: [], uploaded: [], deletedIds: [] });
    await expect(folderRow(other, 'Photos', 0)).toHaveCount(0);
    await move(other, 'Plan.pdf', 'Invoices');
    // The move was made on the newest index: it keeps Photos, which the second tab shows now.
    await expect(folderRow(other, 'Photos', 0)).toBeVisible();
    await expect(folderRow(other, 'Invoices', 1)).toBeVisible();
    expect((await stored(other)).map(({ name, files }) => ({ name, files }))).toEqual([
      { name: 'Invoices', files: [40] },
      { name: 'Photos', files: [] },
    ]);
    const now = await savedNow(other);
    for (const tab of [page, other]) {
      await reloadWith(tab, now);
      await expect(folderRow(tab, 'Invoices', 1)).toBeVisible();
      await expect(folderRow(tab, 'Photos', 0)).toBeVisible();
      await expect.poll(() => topLevel(tab)).toEqual(ALL.filter((name) => name !== 'Plan.pdf'));
    }
  });

  test('S702-08 New folder with no name, or only spaces and invisible characters: it needs a name, nothing written', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-no-name', { savedMessages: FILES });
    await newFolder(page).click();
    const dialog = dialogNamed(page, 'New folder');
    const create = dialog.getByRole('button', { name: 'Create', exact: true });
    await create.click();
    await expect(dialog.getByRole('alert')).toHaveText('The folder needs a name.');
    // Spaces, a zero-width space and a word joiner: nothing a name can be read from.
    await nameField(dialog).fill(`   ${String.fromCodePoint(0x200b, 0x2060)} `);
    await create.click();
    await expect(dialog.getByRole('alert')).toHaveText('The folder needs a name.');
    await expect(nameField(dialog)).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog).toBeVisible();
    expect(await indexesSent(page)).toEqual([]);
  });

  test('S702-09 another folder named invoices: a folder of that name already exists, and nothing is written', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-taken', { savedMessages: [indexOf(41, [INVOICES]), ...FILES] });
    await newFolder(page).click();
    const dialog = dialogNamed(page, 'New folder');
    for (const name of ['invoices', '  INVOICES ']) {
      await nameField(dialog).fill(name);
      await expect(dialog.getByRole('alert')).toHaveText('A folder of that name already exists.');
      await dialog.getByRole('button', { name: 'Create', exact: true }).click();
      await expect(dialog).toBeVisible();
    }
    expect(await indexesSent(page)).toEqual([]);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    // The page behind a dialog is hidden from the accessibility tree until the dialog is gone.
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => folderNames(page)).toEqual(['Invoices']);
  });

  test('S702-10 a rename of 101 characters: up to 100, and the folder keeps its name', async ({ page }) => {
    await connectedWith(page, 'folders-too-long', { savedMessages: [indexOf(41, [INVOICES]), ...FILES] });
    await folderMenu(page, 'Invoices').click();
    await menuItem(page, 'Rename').click();
    const dialog = dialogNamed(page, 'Rename Invoices');
    const long = 'Invoices'.repeat(13).slice(0, 101);
    await nameField(dialog).fill(long);
    await expect(dialog.getByRole('alert')).toHaveText('A folder’s name can have up to 100 characters.');
    await dialog.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect(dialog).toBeVisible();
    // A hundred is the most, and fine.
    await nameField(dialog).fill(long.slice(0, 100));
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(folderRow(page, 'Invoices', 0)).toBeVisible();
    expect(await indexesSent(page)).toEqual([]);
    expect(await stored(page)).toEqual([INVOICES]);
  });

  test('S702-11 an index of a newer Xomoni: the page says so, no folder control changes anything, the index stays', async ({
    page,
  }) => {
    const newer = indexOf(41, [INVOICES_HELD], 2);
    await connectedWith(page, 'folders-newer', { savedMessages: [newer, ...FILES] });
    await expect(
      page.getByText(
        'Your folders were changed by a newer version of Xomoni, so this page can’t show or change them. Reload the page to see them.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(folderRow(page, 'Invoices', 2)).toHaveCount(0);
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    for (const control of [newFolder(page), moveTo(page, 'Plan.pdf')]) {
      await expect(control).toHaveAttribute('aria-disabled', 'true');
      await control.focus();
      await page.keyboard.press('Enter');
    }
    await expect(dialogNamed(page, 'New folder')).toHaveCount(0);
    await expect(page.getByRole('menu')).toHaveCount(0);
    expect(await indexesSent(page)).toEqual([]);
    expect(await deletedIds(page)).toEqual([]);
    expect((await savedNow(page)).find(isIndex)).toEqual(newer);
  });

  test('S702-12 Telegram unreachable as a file is moved: it stays, Try again is offered, and trying again moves it', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-move-offline', { savedMessages: [indexOf(41, [INVOICES]), ...FILES] });
    await steer(page, { folderSaveFails: 'network' });
    await moveTo(page, 'Plan.pdf').click();
    await menuItem(page, 'Invoices').click();
    const row = fileRow(filesList(page), 'Plan.pdf');
    await expect(row.getByRole('alert')).toHaveText(
      'Plan.pdf wasn’t moved. Telegram couldn’t be reached. Check your internet connection and try again.',
    );
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    await expect(folderRow(page, 'Invoices', 0)).toBeVisible();
    expect(await indexesSent(page)).toEqual([]);
    await row.getByRole('button', { name: 'Try again Plan.pdf', exact: true }).click();
    await expect(folderStatus(page)).toHaveText('Plan.pdf moved to Invoices.');
    await expect.poll(() => topLevel(page)).toEqual(ALL.filter((name) => name !== 'Plan.pdf'));
    await expect(folderRow(page, 'Invoices', 1)).toBeVisible();
    expect(await stored(page)).toEqual([{ ...INVOICES, files: [40] }]);
  });

  test('S702-13 Telegram asks to wait as the folders load: the files are listed, the wait is said, Try again shows them', async ({
    page,
  }) => {
    // Playwright's clock, so the test needn't wait the minutes Telegram asked for.
    await page.clock.install();
    await connectedWith(page, 'folders-flood', {
      savedMessages: [indexOf(41, [INVOICES_HELD]), ...FILES],
      folderLoadFails: { flood: 90 },
    });
    const folders = page.getByRole('region', { name: 'Folders', exact: true });
    await expect(folders.getByRole('alert')).toHaveText(
      'Telegram asks to wait 2 minutes before My Cloud reads your folders. Until then, every file is listed below.',
    );
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    const retry = folders.getByRole('button', { name: 'Try again', exact: true });
    await expect(retry).toHaveAttribute('aria-disabled', 'true');
    await page.clock.fastForward('01:31');
    await expect(retry).not.toHaveAttribute('aria-disabled');
    await retry.click();
    await expect(folderRow(page, 'Invoices', 2)).toBeVisible();
    await expect.poll(() => topLevel(page)).toEqual(NO_INVOICES);
  });

  test('S702-14 the session ended from Telegram during a delete: connect again is offered, the index as it was', async ({
    page,
  }) => {
    const index = indexOf(41, [INVOICES_HELD]);
    const { id } = await connectedWith(page, 'folders-ended', { savedMessages: [index, ...FILES] });
    const dialog = await askToDelete(page, 'Invoices');
    await steer(page, { sessionsEnded: true });
    await dialog.getByRole('button', { name: 'Delete folder', exact: true }).click();
    await expect(intro(page)).toBeVisible();
    await expect(page.getByRole('main')).toContainText(
      'Your Telegram connection ended, so Xomoni deleted its locked copy.',
    );
    await expect(page.getByRole('button', { name: 'Connect Telegram', exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await indexesSent(page)).toEqual([]);
    expect(await deletedIds(page)).toEqual([]);
    expect((await savedNow(page)).find(isIndex)).toEqual(index);
    await expect.poll(() => rowOf(id)).toBeNull();
  });

  test('S702-15 a xomoni-my-cloud.json that isn’t My Cloud’s, JSON or not, is never read, written over or deleted', async ({
    page,
  }) => {
    // Another app's JSON, which even lists a folder, and a note that isn't JSON at all, both newer than the files.
    const otherJson = indexFile(
      43,
      JSON.stringify({ app: 'another-app', version: 1, folders: [{ id: 'taxes0000001', name: 'Taxes', files: [40] }] }),
    );
    const notJson = indexFile(42, 'Shopping list: paper, ink, stamps.');
    const foreign = [otherJson, notJson];
    await connectedWith(page, 'folders-foreign', { savedMessages: [...foreign, ...FILES] });
    await expect(page.getByText(NONE_YET, { exact: true })).toBeVisible();
    await expect(page.getByText('Taxes')).toHaveCount(0);
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    await makeFolder(page, 'Invoices');
    await move(page, 'Plan.pdf', 'Invoices');
    // The folder is kept in a new index; the person's other files are as they were, byte for byte.
    expect((await stored(page)).map(({ name, files }) => ({ name, files }))).toEqual([
      { name: 'Invoices', files: [40] },
    ]);
    const now = await savedNow(page);
    for (const file of foreign) expect(now.find((message) => message.id === file.id)).toEqual(file);
    const [second, first] = await indexesSent(page);
    expect(second?.id).toBeGreaterThan(43);
    expect(await deletedIds(page)).toEqual([first?.id]);
    // After a reload, the new index is read, and the other files still aren't.
    await reloadWith(page, now);
    await expect(folderRow(page, 'Invoices', 1)).toBeVisible();
    await expect(page.getByText('Taxes')).toHaveCount(0);
  });

  test('S702-16 a folder named with markup and a script is shown as plain text, and no script runs', async ({
    page,
  }) => {
    const markup = '<img src=x onerror="document.body.dataset.pwned=1"><script>document.body.dataset.pwned=1</script>';
    await connectedWith(page, 'folders-markup', {
      savedMessages: [indexOf(41, [{ id: 'markup000001', name: markup, files: [40] }]), ...FILES],
    });
    await expect(folderRow(page, markup, 1)).toBeVisible();
    expect(await folderNames(page)).toEqual([markup]);
    await moveTo(page, 'Logo.png').click();
    await expect(menuItem(page, markup)).toBeVisible();
    await page.keyboard.press('Escape');
    await folderRow(page, markup, 1).click();
    await expect(folderHeading(page, markup)).toBeFocused();
    await expect.poll(() => namesIn(folderList(page, markup))).toEqual(['Plan.pdf']);
    expect(await page.evaluate(() => document.body.dataset.pwned)).toBeUndefined();
    await expect(page.locator('img[src="x"]')).toHaveCount(0);
    expect(await page.evaluate(() => [...document.scripts].some((script) => script.text.includes('pwned')))).toBe(
      false,
    );
  });

  test('S702-17 no request to xomoni.com carries a folder’s name, a file’s name or a message id', async ({
    page,
    baseURL,
  }) => {
    const sent: string[] = [];
    const site = new URL(baseURL ?? 'http://localhost:3000').origin;
    const record = (request: Request) => {
      if (new URL(request.url()).origin !== site) return;
      const body = request.postDataBuffer();
      sent.push(
        [request.method(), request.url(), JSON.stringify(request.headers()), body ? body.toString('latin1') : ''].join(
          '\n',
        ),
      );
    };
    page.on('request', record);
    const launch = doc(7_340_123, 'Violet heron launch.pdf', 'application/pdf', pdf('violet heron'));
    const budget = doc(7_340_456, 'Amber falcon budget.pdf', 'application/pdf', pdf('amber falcon'));
    await connectedWith(page, 'folders-private', { savedMessages: [budget, launch] });
    await makeFolder(page, 'Copper lantern plans');
    await move(page, 'Violet heron launch.pdf', 'Copper lantern plans');
    await rename(page, 'Copper lantern plans', 'Silver otter archive');
    await folderRow(page, 'Silver otter archive', 1).click();
    await expect.poll(() => namesIn(folderList(page, 'Silver otter archive'))).toEqual(['Violet heron launch.pdf']);
    await moveTo(page, 'Violet heron launch.pdf').click();
    await menuItem(page, 'No folder (top level)').click();
    await expect(folderStatus(page)).toHaveText('Violet heron launch.pdf moved to the top level.');
    await allFiles(page).click();
    await deleteFolder(page, 'Silver otter archive');
    page.off('request', record);
    expect(sent.length).toBeGreaterThan(0);
    const [first] = (await indexesSent(page)).slice(-1);
    const folderId = (JSON.parse(first?.content ?? '{}') as { folders?: StoredFolder[] }).folders?.[0]?.id ?? '';
    expect(folderId).toMatch(/^[a-z0-9]{12}$/);
    const ids = [...(await savedNow(page)).map(({ id }) => String(id)), ...(await deletedIds(page)).map(String)];
    expect(ids.length).toBeGreaterThan(2);
    const everything = sent.join('\n');
    for (const words of [
      'Violet heron',
      'Amber falcon',
      'Copper lantern',
      'Silver otter',
      'xomoni-my-cloud',
      folderId,
      ...ids,
    ])
      for (const marker of new Set([words, encodeURIComponent(words), words.replaceAll(' ', '+')]))
        expect(everything, marker).not.toContain(marker);
  });

  test('S702-18 no folder yet: New folder is offered, and the files are listed as before', async ({ page }) => {
    await connectedWith(page, 'folders-none', { savedMessages: FILES });
    await expect(page.getByText(NONE_YET, { exact: true })).toBeVisible();
    await expect(newFolder(page)).toBeVisible();
    await expect(newFolder(page)).not.toHaveAttribute('aria-disabled');
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    await expect(announced(page)).toHaveText('5 files listed. That’s all.');
    for (const name of ALL) await expect(moveTo(page, name)).toHaveCount(0);
    expect(await indexesSent(page)).toEqual([]);
  });

  test('S702-19 an empty folder says it is empty, and how to put files in it', async ({ page }) => {
    await connectedWith(page, 'folders-empty', {
      savedMessages: [indexOf(41, [{ id: 'receipts0001', name: 'Receipts', files: [] }]), ...FILES],
    });
    await folderRow(page, 'Receipts', 0).click();
    await expect(folderHeading(page, 'Receipts')).toBeFocused();
    await expect(
      page.getByText('This folder is empty. Put files in it with Move to, or upload files while it is open.', {
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText('Files you upload or drop here go into Receipts.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload files', exact: true })).toBeVisible();
    await expect(announced(page)).toHaveText('0 files in Receipts. That’s all.');
    await expect(folderList(page, 'Receipts')).toHaveCount(0);
  });

  test('S702-20 New folder closed with Cancel or Escape: no folder, nothing written, the focus back on New folder', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-cancel-new', { savedMessages: FILES });
    for (const close of ['Cancel', 'Escape'] as const) {
      await newFolder(page).click();
      const dialog = dialogNamed(page, 'New folder');
      await nameField(dialog).fill('Invoices');
      if (close === 'Cancel') await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      else await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(newFolder(page)).toBeFocused();
    }
    await expect(page.getByText(NONE_YET, { exact: true })).toBeVisible();
    expect(await indexesSent(page)).toEqual([]);
  });

  test('S702-21 Cancel in the delete dialog: the folder and its files stay as they were', async ({ page }) => {
    await connectedWith(page, 'folders-cancel-delete', { savedMessages: [indexOf(41, [INVOICES_HELD]), ...FILES] });
    const dialog = await askToDelete(page, 'Invoices');
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(folderMenu(page, 'Invoices')).toBeFocused();
    await expect(folderRow(page, 'Invoices', 2)).toBeVisible();
    await expect.poll(() => topLevel(page)).toEqual(NO_INVOICES);
    expect(await indexesSent(page)).toEqual([]);
    expect(await stored(page)).toEqual([INVOICES_HELD]);
  });

  test('S702-22 by keyboard: make, move, open, rename and delete, the focus taken and given back, each change announced, axe passes', async ({
    page,
  }) => {
    await connectedWith(page, 'folders-keyboard', { savedMessages: FILES });
    // New folder: the dialog takes the focus, and gives it back.
    await tabTo(page, newFolder(page));
    await page.keyboard.press('Enter');
    const making = dialogNamed(page, 'New folder');
    await expect(nameField(making)).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.type('Invoices');
    await page.keyboard.press('Enter');
    await expect(folderStatus(page)).toHaveText('Folder Invoices made.');
    await expect(making).toHaveCount(0);
    await expect(newFolder(page)).toBeFocused();
    // Move to: the menu takes the focus; the arrow keys move in it.
    await tabTo(page, moveTo(page, 'Invoice June.pdf'));
    await page.keyboard.press('Enter');
    await expect(menuItem(page, 'Invoices')).toBeFocused();
    await expectNoSeriousA11yViolations(page);
    await page.keyboard.press('Enter');
    await expect(folderStatus(page)).toHaveText('Invoice June.pdf moved to Invoices.');
    // The row gone, the focus goes on to the one that took its place.
    await expect(page.getByRole('button', { name: 'Open Invoice May.pdf', exact: true })).toBeFocused();
    // Open the folder, and back to all files.
    await tabBackTo(page, folderRow(page, 'Invoices', 1));
    await page.keyboard.press('Enter');
    await expect(folderHeading(page, 'Invoices')).toBeFocused();
    await expect(announced(page)).toHaveText('1 file in Invoices. That’s all.');
    await expectNoSeriousA11yViolations(page);
    await tabBackTo(page, allFiles(page));
    await page.keyboard.press('Enter');
    await expect(folderRow(page, 'Invoices', 1)).toBeFocused();
    // Rename, from the folder's menu.
    await page.keyboard.press('Tab');
    await expect(folderMenu(page, 'Invoices')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menuItem(page, 'Rename')).toBeFocused();
    await page.keyboard.press('Enter');
    const renaming = dialogNamed(page, 'Rename Invoices');
    await expect(nameField(renaming)).toBeFocused();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('Bills');
    await page.keyboard.press('Enter');
    await expect(folderStatus(page)).toHaveText('Folder Invoices renamed Bills.');
    await expect(renaming).toHaveCount(0);
    await expect(folderMenu(page, 'Bills')).toBeFocused();
    // Delete: the arrow keys reach it in the menu.
    await page.keyboard.press('Enter');
    await expect(menuItem(page, 'Rename')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menuItem(page, 'Delete')).toBeFocused();
    await page.keyboard.press('Enter');
    const deleting = dialogNamed(page, 'Delete Bills?');
    await expect.poll(() => deleting.evaluate((dialog) => dialog.contains(document.activeElement))).toBe(true);
    await expectNoSeriousA11yViolations(page);
    await tabTo(page, deleting.getByRole('button', { name: 'Delete folder', exact: true }));
    await page.keyboard.press('Enter');
    await expect(folderStatus(page)).toHaveText('Folder Bills deleted. Its files are back at the top level.');
    await expect(newFolder(page)).toBeFocused();
    await expect.poll(() => topLevel(page)).toEqual(ALL);
    await expectNoSeriousA11yViolations(page);
    expect(await stored(page)).toEqual([]);
  });

  test('S702-23 on a 360 px phone, the folders, the files and Move to’s menu fit the screen', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 760 });
    const long = 'Invoices and receipts from the spring launch of the brand book, kept for the accountant';
    const other = 'Pictures for the new site and the launch';
    await connectedWith(page, 'folders-phone', {
      savedMessages: [
        indexOf(41, [
          { id: 'invoices0001', name: long, files: [38, 39] },
          { id: 'pictures0001', name: other, files: [] },
        ]),
        ...FILES,
      ],
    });
    for (const [part, what] of [
      [newFolder(page), 'New folder'],
      [folderMenu(page, long), 'the long folder’s menu'],
      [folderMenu(page, other), 'the other folder’s menu'],
      [moveTo(page, 'Plan.pdf'), 'Move to'],
      [page.getByRole('button', { name: 'Open Plan.pdf', exact: true }), 'Open'],
    ] as const)
      await fitsThePhone(part, what);
    for (const row of [folderRow(page, long, 2), folderRow(page, other, 0)]) {
      const box = await row.boundingBox();
      expect(box && box.x >= 0 && box.x + box.width <= 360, 'a folder’s row: inside the screen').toBe(true);
      // A name too long for the row ends in an ellipsis, as a file's does; the whole name is its title.
      await expect(row.locator('[dir="auto"]')).toHaveAttribute('title', /.+/);
    }
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectNoSeriousA11yViolations(page);
    await folderRow(page, long, 2).click();
    await expect(folderHeading(page, long)).toBeFocused();
    await expect.poll(() => namesIn(folderList(page, long))).toEqual(['Invoice June.pdf', 'Invoice May.pdf']);
    await moveTo(page, 'Invoice June.pdf').click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    for (const [part, what] of [
      [allFiles(page), 'All files'],
      [folderHeading(page, long), 'the folder’s name'],
      [moveTo(page, 'Invoice May.pdf'), 'Move to'],
      [menu, 'the menu'],
      [menuItem(page, other), 'the other folder'],
      [menuItem(page, 'No folder (top level)'), 'the top level'],
    ] as const)
      await fitsThePhone(part, what);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await expectNoSeriousA11yViolations(page);
  });

  test('S702-24 folders made in one browser hold the same files in another', async ({ page, browser }) => {
    const { email } = await connectedWith(page, 'folders-two-browsers', { savedMessages: FILES });
    await makeFolder(page, 'Invoices');
    await move(page, 'Invoice June.pdf', 'Invoices');
    await move(page, 'Invoice May.pdf', 'Invoices');
    // Telegram's servers know the session and keep Saved Messages for any browser: the second is given both.
    const memory = await page.evaluate((key) => localStorage.getItem(key), FAKE_STORAGE);
    const now = await savedNow(page);
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await otherPage.addInitScript(
      ([key, value]) => {
        if (value) localStorage.setItem(key, value);
      },
      [FAKE_STORAGE, memory] as const,
    );
    await fakeTelegram(otherPage, { savedMessages: now });
    await signInToDashboard(otherPage, email, PASSWORD);
    await openCloud(otherPage);
    await unlock(otherPage, PASSPHRASE);
    await expect(connected(otherPage)).toBeVisible();
    await settled(otherPage);
    await expect(folderRow(otherPage, 'Invoices', 2)).toBeVisible();
    await expect.poll(() => topLevel(otherPage)).toEqual(NO_INVOICES);
    await folderRow(otherPage, 'Invoices', 2).click();
    await expect
      .poll(() => namesIn(folderList(otherPage, 'Invoices')))
      .toEqual(['Invoice June.pdf', 'Invoice May.pdf']);
    await other.close();
  });

  test('S702-25 after a reload and unlocking again, the folders hold what they held', async ({ page }) => {
    await connectedWith(page, 'folders-reload', { savedMessages: FILES });
    await makeFolder(page, 'Invoices');
    await makeFolder(page, 'Pictures');
    await move(page, 'Invoice June.pdf', 'Invoices');
    await move(page, 'Logo.png', 'Pictures');
    await reloadWith(page, await savedNow(page));
    expect(await folderNames(page)).toEqual(['Invoices', 'Pictures']);
    await expect(folderRow(page, 'Invoices', 1)).toBeVisible();
    await expect(folderRow(page, 'Pictures', 1)).toBeVisible();
    await expect.poll(() => topLevel(page)).toEqual(['Plan.pdf', 'Invoice May.pdf', 'Notes.txt']);
    await folderRow(page, 'Pictures', 1).click();
    await expect.poll(() => namesIn(folderList(page, 'Pictures'))).toEqual(['Logo.png']);
  });
});
