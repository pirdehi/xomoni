import { beforeEach, describe, expect, it, vi } from 'vitest';
import { V2_KEY, V2_TAKE_ID } from '@test/fakes/brand-v2';
import {
  agreeToTestsV2,
  continueTestV2Advanced,
  finishTestV2,
  openSectionV2,
  startTestV2,
  withdrawConsent,
  writeReportNarrative,
} from './actions';
import { withdrawConsentWork } from './consents-v2';
import { writeReportNarrativeWork } from './report-narrative';
import {
  agreeToTestsV2Work,
  continueAdvancedWork,
  finishTestV2Work,
  openSectionV2Work,
  startTestV2Work,
} from './tests-v2';

vi.mock('./tests-v2', () => ({
  startTestV2Work: vi.fn(),
  finishTestV2Work: vi.fn(),
  continueAdvancedWork: vi.fn(),
  agreeToTestsV2Work: vi.fn(),
  openSectionV2Work: vi.fn(),
}));
vi.mock('./consents-v2', () => ({ withdrawConsentWork: vi.fn() }));
vi.mock('./report-narrative', () => ({ writeReportNarrativeWork: vi.fn() }));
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

  it('hand the consents to their work: only the form’s two boxes, the keys and the scope (#622)', async () => {
    vi.mocked(agreeToTestsV2Work).mockResolvedValue({ fields: { adult: 'x' } });
    vi.mocked(openSectionV2Work).mockResolvedValue({});
    vi.mocked(withdrawConsentWork).mockResolvedValue({ withdrawn: true });
    const form = new FormData();
    form.set('adult', 'on');
    form.set('agree', 'on');
    form.set('user_id', 'someone-else');
    expect(await agreeToTestsV2({}, form)).toEqual({ fields: { adult: 'x' } });
    expect(agreeToTestsV2Work).toHaveBeenCalledWith({ adult: 'on', agree: 'on' });
    expect(await openSectionV2(V2_KEY, 'unlived', true)).toEqual({});
    expect(openSectionV2Work).toHaveBeenCalledWith(V2_KEY, 'unlived', true);
    expect(await withdrawConsent('mood')).toEqual({ withdrawn: true });
    expect(withdrawConsentWork).toHaveBeenCalledWith('mood');
  });

  it('hand a report’s words to their work with only the test’s key (#636)', async () => {
    vi.mocked(writeReportNarrativeWork).mockResolvedValue({ narrative: null });
    expect(await writeReportNarrative('personality')).toEqual({ narrative: null });
    expect(writeReportNarrativeWork).toHaveBeenCalledWith('personality');
  });
});
