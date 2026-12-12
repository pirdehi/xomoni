// @vitest-environment happy-dom
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { router } from '@test/fakes/navigation';
import { BOOK_ID, MADE_BOOK, VERSIONS, sampleBook, version } from '@test/fakes/brand-book';
import { BRAND_PROBLEM_MESSAGES } from '../domain/problems';
import { saveBrandBook } from '../server/actions';
import { COVER_PRIVATE, LEAVE_UNSAVED } from './book-content';
import { BookEditor } from './book-editor';

vi.mock('../server/actions', () => ({ saveBrandBook: vi.fn() }));
const save = vi.mocked(saveBrandBook);

const BOOK = sampleBook();
const editor = () => render(<BookEditor book={MADE_BOOK} version={version()} sections={BOOK} />);
const saveButton = () => screen.getByRole('button', { name: 'Save changes' });

/** Replaces a field's text, as a person would by selecting it all and typing or pasting. */
async function replace(field: HTMLElement, text: string) {
  await userEvent.clear(field);
  if (text) {
    await userEvent.click(field);
    await userEvent.paste(text);
  }
}

/** Picks the section `label` (its number and title) to edit. */
const pick = (value: string) =>
  userEvent.selectOptions(screen.getByRole('combobox', { name: 'Section to edit' }), value);

/** A dialog's opening has its motion, slower on a busy machine. */
const OPENS = { timeout: 5_000 };
beforeEach(() => {
  save.mockReset();
  router.push.mockReset();
  router.refresh.mockReset();
  save.mockResolvedValue({ versionId: VERSIONS.edited });
});

afterEach(() => {
  document.body.innerHTML = '';
});

describe('the brand book’s editor (#543)', () => {
  it('opens on the cover, with the title and the name on the cover, which stay the person’s own', () => {
    editor();
    expect(screen.getByRole('heading', { level: 1, name: 'Edit your brand book' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Book title' })).toHaveValue('My brand book');
    expect(screen.getByRole('textbox', { name: /Name on the cover/ })).toHaveValue('Your brand book');
    expect(screen.getByText(COVER_PRIVATE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: '1. Cover' })).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('No changes yet.');
  });

  it('moves between the twenty sections', async () => {
    editor();
    await pick('voice');
    expect(screen.getByRole('heading', { level: 2, name: '14. Voice and tone' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next section' }));
    expect(screen.getByRole('heading', { level: 2, name: '15. Key messages and elevator pitch' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous section' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous section' }));
    expect(screen.getByRole('heading', { level: 2, name: '13. Content pillars' })).toBeInTheDocument();
    await pick('cover');
    expect(screen.getByRole('button', { name: 'Previous section' })).toBeDisabled();
    await pick('guardrails');
    expect(screen.getByRole('button', { name: 'Next section' })).toBeDisabled();
  });

  it('saves only what changed, from the version it started on, then opens the book', async () => {
    editor();
    await replace(screen.getByRole('textbox', { name: 'Book title' }), 'Ada’s brand');
    await replace(screen.getByRole('textbox', { name: /Name on the cover/ }), 'Ada Lovelace');
    await pick('voice');
    await replace(screen.getByRole('textbox', { name: 'Paragraph' }), 'Warm, direct, plain.');
    expect(screen.getByRole('status')).toHaveTextContent('2 sections changed, and the title. Not saved yet.');
    expect(screen.getByRole('option', { name: '14. Voice and tone (changed)' })).toBeInTheDocument();
    await userEvent.click(saveButton());
    expect(save).toHaveBeenCalledTimes(1);
    const sent = save.mock.calls[0]?.[0] as {
      book: string;
      base: string;
      title: string;
      sections: Record<string, unknown>;
    };
    expect(sent.book).toBe(BOOK_ID);
    expect(sent.base).toBe(VERSIONS.generated);
    expect(sent.title).toBe('Ada’s brand');
    expect(Object.keys(sent.sections)).toEqual(['cover', 'voice']);
    expect(JSON.stringify(sent.sections.cover)).toContain('Ada Lovelace');
    expect(router.push).toHaveBeenCalledWith('/brand/book');
    expect(router.refresh).toHaveBeenCalled();
  });

  it('sends no title when only a section changed', async () => {
    editor();
    await pick('story');
    await replace(screen.getByRole('textbox', { name: 'Heading' }), 'Where it started');
    await userEvent.click(saveButton());
    expect(save.mock.calls[0]?.[0]).not.toHaveProperty('title');
  });

  it('saves nothing while a field breaks the rules, and says which', async () => {
    editor();
    await replace(screen.getByRole('textbox', { name: /Name on the cover/ }), '');
    expect(screen.getByRole('status')).toHaveTextContent('Fix the fields marked in red before you save.');
    expect(screen.getAllByText('Write something here.').length).toBeGreaterThan(0);
    expect(screen.getByRole('option', { name: '1. Cover (to fix)' })).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    await replace(screen.getByRole('textbox', { name: 'Book title' }), '<b>Me</b>');
    expect(screen.getByText('Plain text only, with no HTML tags.')).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a save too large to send, without sending it', async () => {
    // Sections full to their limits: 30 paragraphs of 2,000 characters, each 4 bytes, about 240 KB a section.
    const full = sampleBook().map((section) => ({
      ...section,
      blocks: Array.from({ length: 30 }, () => ({ type: 'paragraph' as const, text: '😀'.repeat(2000) })),
    }));
    render(<BookEditor book={MADE_BOOK} version={version()} sections={full} />);
    for (const key of ['story', 'voice', 'values', 'bios']) {
      await pick(key);
      await replace(screen.getByRole('textbox', { name: 'Section title' }), `New ${key}`);
    }
    await userEvent.click(saveButton());
    expect(await screen.findByText(BRAND_PROBLEM_MESSAGES.book_too_large)).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
  }, 60_000);

  it('says why a save didn’t happen, with Reload when another tab saved first', async () => {
    const reload = vi.spyOn(window.location, 'reload').mockImplementation(() => undefined);
    save.mockResolvedValueOnce({ error: BRAND_PROBLEM_MESSAGES.book_stale, problem: 'book_stale' });
    editor();
    await replace(screen.getByRole('textbox', { name: 'Book title' }), 'Ada’s brand');
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.book_stale);
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    reload.mockRestore();
  });

  it('says calmly when the request didn’t get through, and Try again saves again', async () => {
    save.mockRejectedValueOnce(new Error('offline'));
    editor();
    await replace(screen.getByRole('textbox', { name: 'Book title' }), 'Ada’s brand');
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(BRAND_PROBLEM_MESSAGES.failed);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/brand/book'));
  });
});

describe('changes not saved (#543)', () => {
  it('lets the browser ask before the tab closes, only while there are changes', async () => {
    editor();
    const before = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);
    await replace(screen.getByRole('textbox', { name: 'Book title' }), 'Ada’s brand');
    const after = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(true);
  });

  it('asks before Cancel leaves changes behind: Stay keeps them, Leave goes without saving', async () => {
    editor();
    await replace(screen.getByRole('textbox', { name: 'Book title' }), 'Ada’s brand');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' }, OPENS);
    expect(dialog).toHaveTextContent(LEAVE_UNSAVED);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stay and keep editing' }));
    // The page takes clicks again once the dialog is gone, and assistive technology reaches it again just after.
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), OPENS);
    expect(router.push).not.toHaveBeenCalled();
    expect(await screen.findByRole('textbox', { name: 'Book title' }, OPENS)).toHaveValue('Ada’s brand');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Leave without saving' }, OPENS));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/brand/book'), OPENS);
    expect(save).not.toHaveBeenCalled();
  });

  it('leaves at once with no changes', async () => {
    editor();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(router.push).toHaveBeenCalledWith('/brand/book');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('holds a click on one of the site’s links while there are changes, and lets others through', async () => {
    const { container } = editor();
    // Whether the page held each click, read at the link itself; then no click goes anywhere in the test's window.
    const held: boolean[] = [];
    const anchor = (href: string) => {
      const link = document.createElement('a');
      link.href = href;
      link.addEventListener('click', (event) => {
        held.push(event.defaultPrevented);
        event.preventDefault();
      });
      container.append(link);
      return link;
    };
    const click = (link: HTMLElement, more: MouseEventInit = {}) =>
      link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...more }));
    const site = anchor('/brand/tests');
    const outside = anchor('https://github.com/pirdehi/xomoni');
    const here = anchor('#section');
    click(site);
    await replace(screen.getByRole('textbox', { name: 'Book title' }), 'Ada’s brand');
    click(site, { metaKey: true });
    click(outside);
    click(here);
    expect(held).toEqual([false, false, false, false]);
    click(site);
    expect(held).toEqual([false, false, false, false, true]);
    await userEvent.click(await screen.findByRole('button', { name: 'Leave without saving' }, OPENS));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/brand/tests'), OPENS);
  });
});

describe('opening on a section (#566)', () => {
  it('opens on the section the address names, such as the visual direction', () => {
    render(<BookEditor book={MADE_BOOK} version={version()} sections={BOOK} start="visual" />);
    expect(screen.getByRole('combobox', { name: 'Section to edit' })).toHaveValue('visual');
    expect(screen.getByRole('heading', { level: 2, name: '17. Visual direction' })).toBeInTheDocument();
  });

  it('opens on the first section for anything else', () => {
    for (const start of ['appendix', '<script>', '', undefined]) {
      const { unmount } = render(<BookEditor book={MADE_BOOK} version={version()} sections={BOOK} start={start} />);
      expect(screen.getByRole('combobox', { name: 'Section to edit' }), String(start)).toHaveValue('cover');
      unmount();
    }
  });
});
