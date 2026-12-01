import { NavigationThrow } from '@test/fakes/navigation';
import { redirectOf } from '@test/server-helpers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DELETE_MESSAGES } from '../domain/my-data';

const requireViewer = vi.fn<(returnTo: string) => Promise<{ id: string }>>();
const rpc = vi.fn();
vi.mock('@/modules/auth/server/session', () => ({
  requireViewer: (to: string) => requireViewer(to),
  currentViewer: vi.fn(),
}));
vi.mock('@/shared/supabase/server', () => ({
  createServerSupabase: async () => ({ rpc: (name: string) => rpc(name) as unknown, from: vi.fn() }),
}));

const { deleteMyBrandData } = await import('./actions');

const ADA = '00000000-0000-4000-a000-0000000000a1';
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
};

describe('deleteMyBrandData, the Server Action (#547)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireViewer.mockResolvedValue({ id: ADA });
    rpc.mockResolvedValue({ data: null, error: null });
  });

  it('deletes the signed-in person’s brand data once delete is typed', async () => {
    await expect(deleteMyBrandData(form({ confirm: 'delete' }))).resolves.toEqual({ deleted: true });
    expect(requireViewer).toHaveBeenCalledWith('/account');
    expect(rpc).toHaveBeenCalledWith('brand_delete_my_data');
    expect(rpc).toHaveBeenCalledOnce();
  });

  it('sends a signed-out visitor to sign in and back to the account page, deleting nothing', async () => {
    requireViewer.mockRejectedValue(new NavigationThrow('/login?next=%2Faccount'));
    expect(await redirectOf(deleteMyBrandData(form({ confirm: 'delete' })))).toBe('/login?next=%2Faccount');
    expect(rpc).not.toHaveBeenCalled();
  });

  it('sends a session that owes a code from an authenticator app to the code page, deleting nothing', async () => {
    requireViewer.mockRejectedValue(new NavigationThrow('/login/two-factor?next=%2Faccount'));
    expect(await redirectOf(deleteMyBrandData(form({ confirm: 'delete' })))).toBe('/login/two-factor?next=%2Faccount');
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['without the typed word', {}],
    ['with the word in capitals', { confirm: 'DELETE' }],
    ['with spaces around it', { confirm: ' delete ' }],
    ['with another word', { confirm: 'yes' }],
    ['with an empty field', { confirm: '' }],
    ['with a very long field', { confirm: 'delete'.repeat(10_000) }],
  ])('refuses %s, asking no database', async (_case, fields: Record<string, string>) => {
    await expect(deleteMyBrandData(form(fields))).resolves.toEqual({ error: DELETE_MESSAGES.not_confirmed });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('refuses a file in place of the word', async () => {
    const data = new FormData();
    data.set('confirm', new Blob(['delete']), 'delete');
    await expect(deleteMyBrandData(data)).resolves.toEqual({ error: DELETE_MESSAGES.not_confirmed });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('says nothing was deleted when the database refused or failed', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Enter a code from your authenticator app first.' } });
    await expect(deleteMyBrandData(form({ confirm: 'delete' }))).resolves.toEqual({
      error: DELETE_MESSAGES.unavailable,
    });
  });

  it('takes no one’s id from the form: the database deletes the caller’s rows only', async () => {
    await deleteMyBrandData(form({ confirm: 'delete', user_id: '00000000-0000-4000-a000-0000000000b0' }));
    expect(rpc).toHaveBeenCalledWith('brand_delete_my_data');
  });
});
