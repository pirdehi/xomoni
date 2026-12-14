// Sending one file to Saved Messages (#701): refused before a byte is sent when Telegram wouldn't keep it, sent under
// the name `uploadName` gives it with its progress, and every other end named: Telegram's failures, the browser unable
// to read the file, any other error as a network failure, and a cancel.
import { describe, expect, it, vi } from 'vitest';
import { fakeCloud, upload } from '@test/fakes/my-cloud';
import { FOLDER_INDEX_NAME } from '../domain/files';
import { UploadError, type UploadFailure, uploadMaxBytes } from '../domain/upload';
import { uploadCloudFile } from './upload';

/** A file of `size` bytes, its bytes never made: only its size matters to the checks. */
function sized(size: number): Blob {
  const blob = new Blob(['x']);
  Object.defineProperty(blob, 'size', { value: size });
  return blob;
}

const options = (more: { premium?: boolean; signal?: AbortSignal; onProgress?: (sent: number) => void } = {}) => ({
  premium: false,
  signal: new AbortController().signal,
  ...more,
});

describe('sending a file to Saved Messages (#701)', () => {
  it('sends it under its name, with its progress, and gives back the new file', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockImplementation(upload({ parts: 3 }));
    const onProgress = vi.fn<(sent: number) => void>();
    const file = new Blob(['%PDF-1.7 the brand book']);
    const outcome = await uploadCloudFile(cloud, file, 'Brand book.pdf', options({ onProgress }));
    expect(outcome).toMatchObject({ kind: 'sent', file: { name: 'Brand book.pdf', size: file.size, kind: 'pdf' } });
    expect(cloud.uploadFile).toHaveBeenCalledWith(file, 'Brand book.pdf', expect.objectContaining({ onProgress }));
    expect(onProgress.mock.calls.map(([sent]) => sent)).toEqual([8, 15, 23]);
  });

  it('sends a name that pretends to be another kind, or takes the index’s place, as uploadName gives it', async () => {
    const cloud = fakeCloud();
    await uploadCloudFile(cloud, new Blob(['MZ']), 'photo\u202E\u200Bgpj.exe', options());
    await uploadCloudFile(cloud, new Blob(['{}']), FOLDER_INDEX_NAME, options());
    expect(cloud.uploadFile.mock.calls.map((call) => call[1])).toEqual(['photogpj.exe', 'xomoni-my-cloud (2).json']);
  });

  it('refuses an empty file before anything is sent', async () => {
    const cloud = fakeCloud();
    expect(await uploadCloudFile(cloud, new Blob([]), 'empty.txt', options())).toEqual({
      kind: 'refused',
      refusal: 'empty',
    });
    expect(cloud.uploadFile).not.toHaveBeenCalled();
  });

  it('refuses a file over the account’s limit before anything is sent: 2 GB, or 4 GB with Premium', async () => {
    const cloud = fakeCloud();
    const free = uploadMaxBytes(false);
    const premium = uploadMaxBytes(true);
    expect(await uploadCloudFile(cloud, sized(free + 1), 'film.mp4', options())).toEqual({
      kind: 'refused',
      refusal: 'too-large',
    });
    expect(await uploadCloudFile(cloud, sized(premium + 1), 'film.mp4', options({ premium: true }))).toEqual({
      kind: 'refused',
      refusal: 'too-large',
    });
    expect(cloud.uploadFile).not.toHaveBeenCalled();
    // Exactly the limit is sent; with Premium, a file over the free limit too.
    expect((await uploadCloudFile(cloud, sized(free), 'film.mp4', options())).kind).toBe('sent');
    expect((await uploadCloudFile(cloud, sized(free + 1), 'film.mp4', options({ premium: true }))).kind).toBe('sent');
  });

  it.each<UploadFailure>([
    { kind: 'network' },
    { kind: 'flood', waitSeconds: 120 },
    { kind: 'session-ended' },
    { kind: 'refused' },
    { kind: 'unreadable' },
  ])('names the failure Telegram or the browser gave: $kind', async (failure) => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockRejectedValueOnce(new UploadError(failure));
    expect(await uploadCloudFile(cloud, new Blob(['text']), 'notes.txt', options())).toEqual({
      kind: 'failed',
      failure,
    });
  });

  it('takes any other error for a network failure: nothing else says what happened', async () => {
    const cloud = fakeCloud();
    cloud.uploadFile.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await uploadCloudFile(cloud, new Blob(['text']), 'notes.txt', options())).toEqual({
      kind: 'failed',
      failure: { kind: 'network' },
    });
  });

  it('says cancelled when the person cancels while it is sent', async () => {
    const cloud = fakeCloud();
    const controller = new AbortController();
    let next: () => void = () => undefined;
    cloud.uploadFile.mockImplementation(upload({ wait: () => new Promise<void>((resolve) => (next = resolve)) }));
    const sending = uploadCloudFile(
      cloud,
      new Blob(['some text']),
      'notes.txt',
      options({ signal: controller.signal }),
    );
    await vi.waitFor(() => expect(cloud.uploadFile).toHaveBeenCalled());
    controller.abort();
    next();
    expect(await sending).toEqual({ kind: 'cancelled' });
  });

  it('says cancelled for a send already cancelled, and for an error once the signal aborted', async () => {
    const cloud = fakeCloud();
    const controller = new AbortController();
    controller.abort();
    expect(await uploadCloudFile(cloud, new Blob(['a']), 'a.txt', options({ signal: controller.signal }))).toEqual({
      kind: 'cancelled',
    });
    expect(cloud.uploadFile).not.toHaveBeenCalled();
    const later = new AbortController();
    cloud.uploadFile.mockImplementationOnce(() => {
      later.abort();
      return Promise.reject(new UploadError({ kind: 'network' }));
    });
    expect(await uploadCloudFile(cloud, new Blob(['a']), 'a.txt', options({ signal: later.signal }))).toEqual({
      kind: 'cancelled',
    });
  });
});
