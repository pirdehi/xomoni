// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRAND_EXPORT_URL, fetchBrandExport, saveFile } from './download';

const BODY = JSON.stringify({ format: 'xomoni-brand-export', version: 1 });
const answering = (status: number, headers: Record<string, string> = {}, body = BODY) =>
  vi.fn(async () => new Response(status === 200 ? body : JSON.stringify({ error: 'no' }), { status, headers }));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('fetchBrandExport (#547)', () => {
  it('asks the site’s own route with the session cookie, never a cached copy', async () => {
    const fetcher = answering(200, {
      'content-disposition': 'attachment; filename="xomoni-brand-data-2026-12-01.json"',
    });
    const outcome = await fetchBrandExport(fetcher);
    expect(fetcher).toHaveBeenCalledWith('/api/brand/export', { credentials: 'same-origin', cache: 'no-store' });
    expect(BRAND_EXPORT_URL).toBe('/api/brand/export');
    expect(outcome.ok && outcome.fileName).toBe('xomoni-brand-data-2026-12-01.json');
    expect(outcome.ok && (await outcome.file.text())).toBe(BODY);
  });

  it('names the file by today’s date when the route gave no name it makes', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-02T10:00:00Z'), toFake: ['Date'] });
    const outcome = await fetchBrandExport(answering(200, { 'content-disposition': 'attachment; filename="x.html"' }));
    expect(outcome.ok && outcome.fileName).toBe('xomoni-brand-data-2026-12-02.json');
  });

  it.each([
    [401, 'signed_out'],
    [429, 'too_many'],
    [403, 'unavailable'],
    [500, 'unavailable'],
    [503, 'unavailable'],
  ])('tells a %i as %s, with no file', async (status, problem) => {
    await expect(fetchBrandExport(answering(status))).resolves.toEqual({ ok: false, problem });
  });

  it('tells a network failure as such', async () => {
    const fetcher = vi.fn(async () => Promise.reject(new TypeError('Failed to fetch')));
    await expect(fetchBrandExport(fetcher)).resolves.toEqual({ ok: false, problem: 'network' });
  });

  it('tells a body cut off on the way as a network failure', async () => {
    const response = new Response(BODY, { status: 200 });
    vi.spyOn(response, 'blob').mockRejectedValue(new TypeError('network error'));
    await expect(fetchBrandExport(vi.fn(async () => response))).resolves.toEqual({ ok: false, problem: 'network' });
  });
});

describe('saveFile (#547)', () => {
  it('downloads through a hidden link to an object URL, then lets both go', async () => {
    const createObjectURL = vi.fn(() => 'blob:http://localhost/1');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const clicked: HTMLAnchorElement[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this);
    });
    const file = new Blob([BODY], { type: 'application/json' });

    saveFile(file, 'xomoni-brand-data-2026-12-01.json');

    expect(createObjectURL).toHaveBeenCalledWith(file);
    expect(clicked).toHaveLength(1);
    expect(clicked[0]?.download).toBe('xomoni-brand-data-2026-12-01.json');
    expect(clicked[0]?.href).toBe('blob:http://localhost/1');
    expect(document.querySelector('a[download]')).toBeNull();
    await vi.waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith('blob:http://localhost/1'));
    vi.unstubAllGlobals();
  });
});
