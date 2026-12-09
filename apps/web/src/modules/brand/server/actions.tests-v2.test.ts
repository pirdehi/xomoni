import { beforeEach, describe, expect, it, vi } from 'vitest';
import { V2_KEY, V2_TAKE_ID } from '@test/fakes/brand-v2';
import { continueTestV2Advanced, finishTestV2, startTestV2 } from './actions';
import { continueAdvancedWork, finishTestV2Work, startTestV2Work } from './tests-v2';

vi.mock('./tests-v2', () => ({
  startTestV2Work: vi.fn(),
  finishTestV2Work: vi.fn(),
  continueAdvancedWork: vi.fn(),
}));
vi.mock('./access', () => ({ requireBrandSession: vi.fn() }));

describe('the five tests’ Server Actions (#617)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('hand each call to its work, with only the key and the take’s id', async () => {
    vi.mocked(startTestV2Work).mockResolvedValue({ error: 'x' });
    vi.mocked(finishTestV2Work).mockResolvedValue({});
    vi.mocked(continueAdvancedWork).mockResolvedValue({ problem: 'advanced_locked' });
    expect(await startTestV2(V2_KEY)).toEqual({ error: 'x' });
    expect(await finishTestV2(V2_KEY, V2_TAKE_ID)).toEqual({});
    expect(await continueTestV2Advanced(V2_KEY, V2_TAKE_ID)).toEqual({ problem: 'advanced_locked' });
    expect(startTestV2Work).toHaveBeenCalledWith(V2_KEY);
    expect(finishTestV2Work).toHaveBeenCalledWith(V2_KEY, V2_TAKE_ID);
    expect(continueAdvancedWork).toHaveBeenCalledWith(V2_KEY, V2_TAKE_ID);
  });
});
