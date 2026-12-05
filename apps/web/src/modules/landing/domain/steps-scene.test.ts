import { describe, expect, it } from 'vitest';
import { percentBox } from './hero-scene';
import { STEPS_CANVAS, stepsScene } from './steps-scene';

describe('the sky of How it works (#577)', () => {
  it('is the same every time: seeded, so the server draws it once', () => {
    expect(stepsScene()).toEqual(stepsScene());
  });

  it('has hazy clouds far behind, fuller ones behind the cards and a bank at the bottom', () => {
    const { far, mid, near } = stepsScene();
    expect([far.length, mid.length, near.length]).toEqual([3, 2, 3]);
    expect(far.some((c) => c.spec.soft)).toBe(true);
    expect([...mid, ...near].every((c) => !c.spec.soft)).toBe(true);
    // The bank sits at the bottom of the canvas, the section fades out over it.
    for (const c of near) expect(c.spec.y).toBeGreaterThan(STEPS_CANVAS.height);
  });

  it('moves nothing: no cloud drifts, as the section has no pause control of its own', () => {
    const { far, mid, near } = stepsScene();
    for (const c of [...far, ...mid, ...near]) {
      expect(c.spec.duration).toBe(0);
      expect(c.spec.amplitude).toBe(0);
      expect(c.shifted).toBe(false);
    }
  });

  it('names each cloud once, under the section’s own prefix, apart from the hero’s', () => {
    const { far, mid, near } = stepsScene();
    const ids = [...far, ...mid, ...near].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^steps-cloud-(far|mid|near)-\d$/);
  });

  it('places a box in percent of its own 1440 × 1100 canvas', () => {
    expect(STEPS_CANVAS).toEqual({ width: 1440, height: 1100 });
    expect(percentBox({ x: 144, y: 110, width: 720, height: 550 }, STEPS_CANVAS)).toEqual({
      left: '10%',
      top: '10%',
      width: '50%',
      height: '50%',
    });
  });
});
