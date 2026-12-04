import { describe, expect, it } from 'vitest';
import {
  MOTE_RISE,
  SCENE,
  STEPS,
  THRESHOLD_SHIFT,
  TRAVELLER,
  TRAVELLER_AT,
  TRAVELLER_LEAN,
  TRAVELLER_RIG,
  limb,
  cloud,
  cloudBox,
  heroScene,
  pad,
  percentBox,
  round,
  seededRandom,
  shifted,
  stairs,
  viewBox,
} from './hero-scene';

describe('the scene’s random numbers', () => {
  it('are Park–Miller’s minimal standard from the seed, as the prototype drew them', () => {
    const rand = seededRandom(7);
    // 7 × 16807 = 117649; (117649 − 1) / 2147483646.
    expect(rand()).toBeCloseTo(117648 / 2147483646, 15);
    expect(rand()).toBeCloseTo((((117649 * 16807) % 2147483647) - 1) / 2147483646, 15);
  });

  it('are the same every time and always in [0, 1)', () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    for (let i = 0; i < 500; i++) {
      const value = a();
      expect(b()).toBe(value);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('heroScene', () => {
  it('is the same scene every time: the server draws it once and the tests see what visitors see', () => {
    expect(heroScene()).toEqual(heroScene());
  });

  it('has clouds in three depths: five far, one by the door and three near', () => {
    const scene = heroScene();
    expect(scene.far).toHaveLength(5);
    expect(scene.mid).toHaveLength(1);
    expect(scene.near).toHaveLength(3);
    const all = [...scene.far, ...scene.mid, ...scene.near];
    expect(new Set(all.map((c) => c.id)).size).toBe(9);
    // Only the cloud beside the door stands in the door's group.
    expect(all.filter((c) => c.shifted).map((c) => c.id)).toEqual(['hero-cloud-mid-0']);
    // Far clouds drift slowest: depth reads as speed.
    const slowest = (cs: typeof all) => Math.min(...cs.map((c) => c.spec.duration));
    const fastest = (cs: typeof all) => Math.max(...cs.map((c) => c.spec.duration));
    expect(slowest(scene.far)).toBeGreaterThan(fastest(scene.mid));
    expect(slowest(scene.mid)).toBeGreaterThan(fastest(scene.near));
  });

  it('draws the prototype’s clouds: its first far cloud’s first puffs, to the last decimal', () => {
    // The approved prototype's DOM, read in Chromium: the shaded twin of each puff is at (cx + 0.12r, cy + 0.22r).
    const [first, second] = heroScene().far[0]!.puffs;
    expect(first!.cx + first!.r * 0.12).toBeCloseTo(407.7435880650266, 9);
    expect(first!.cy + first!.r * 0.22).toBeCloseTo(124.01703264922287, 9);
    expect(first!.r * 0.98).toBeCloseTo(20.940385727719967, 9);
    expect(second!.r * 0.98).toBeCloseTo(33.72641639457094, 9);
  });

  it('gives each cloud seven to ten lower puffs and a crown of two to four', () => {
    const scene = heroScene();
    for (const c of [...scene.far, ...scene.mid, ...scene.near]) {
      expect(c.crown).toBeGreaterThanOrEqual(2);
      expect(c.crown).toBeLessThanOrEqual(4);
      expect(c.puffs.length - c.crown).toBeGreaterThanOrEqual(7);
      expect(c.puffs.length - c.crown).toBeLessThanOrEqual(10);
    }
  });

  it('boxes each cloud with room for its painted edge: every puff inside, 48 units clear', () => {
    for (const c of [...heroScene().far, ...heroScene().near]) {
      for (const p of c.puffs) {
        expect(p.cx - p.r).toBeGreaterThanOrEqual(c.box.x + 48 - 1e-9);
        expect(p.cx + p.r).toBeLessThanOrEqual(c.box.x + c.box.width - 48 + 1e-9);
        expect(p.cy - p.r).toBeGreaterThanOrEqual(c.box.y + 48 - 1e-9);
      }
      expect(c.box.width).toBeGreaterThan(c.spec.w);
    }
  });

  it('raises sixteen motes in the door’s light, where the prototype did, the first one to the decimal', () => {
    const { motes } = heroScene();
    expect(motes).toHaveLength(16);
    expect(motes[0]).toMatchObject({
      cx: expect.closeTo(1049.9071118746951, 9),
      cy: expect.closeTo(665.2698646348621, 9),
    });
    expect(motes[0]!.r).toBeCloseTo(2.5965732013774785, 9);
    expect(motes[0]!.duration).toBeCloseTo(15.587761905591712, 9);
    for (const m of motes) {
      expect(m.cx).toBeGreaterThanOrEqual(1010);
      expect(m.cx).toBeLessThan(1180);
      expect(m.cy).toBeGreaterThanOrEqual(560);
      expect(m.cy).toBeLessThan(820);
      expect(m.delay).toBeLessThanOrEqual(0);
      expect(m.opacity).toBeGreaterThanOrEqual(0.5);
    }
    expect(MOTE_RISE).toBe(120);
  });
});

describe('cloud', () => {
  it('draws one random number for an id before anything else, as the prototype did', () => {
    const spec = { x: 0, y: 0, w: 100, flat: 0.2, opacity: 1, soft: false, duration: 10, amplitude: 5 };
    const a = seededRandom(3);
    const b = seededRandom(3);
    b();
    const withId = cloud('a', 'far', spec, a);
    // The same cloud from a generator one number ahead is a different cloud.
    expect(cloud('b', 'far', spec, b).puffs).not.toEqual(withId.puffs);
  });

  it('moves with the door’s group only when it stands in it', () => {
    const [far] = heroScene().far;
    const [mid] = heroScene().mid;
    expect(cloudBox(far!)).toEqual(far!.box);
    expect(cloudBox(mid!).x).toBe(mid!.box.x + THRESHOLD_SHIFT);
  });
});

describe('the stairs', () => {
  it('are twelve steps down and to the left from the landing', () => {
    expect(STEPS).toHaveLength(12);
    expect(STEPS[0]).toEqual({ xc: 1056, y: 753 });
    expect(STEPS[11]).toEqual({ xc: 660, y: 962 });
  });

  it('draw the prototype’s underside and each step’s tread and riser, lowest first, warming towards the door', () => {
    const { underside, steps } = stairs();
    expect(underside.startsWith('M942 752 L952 772 L916 791 L880 810')).toBe(true);
    expect(underside.endsWith('L520 1000 L900 1000 L1120 790 Z')).toBe(true);
    expect(steps).toHaveLength(24);
    // The prototype's colours, read in Chromium: the lowest step's tread and riser are the coolest, the highest's the
    // warmest.
    expect(steps[0]).toEqual({ d: 'M562 962 L770 962 L764 970 L556 970 Z', fill: '#f1ce9c' });
    expect(steps[1]).toEqual({ d: 'M556 970 L764 970 L764 981 L556 981 Z', fill: '#a494a0' });
    expect(steps[22]!.fill).toBe('#ffecc4');
    expect(steps[23]!.fill).toBe('#d6b28c');
  });

  it('carry the traveller mid-step on the sixth', () => {
    expect(TRAVELLER_AT).toEqual({ x: 866, y: 852 });
  });
});

describe('the traveller', () => {
  it('is built from a rig: each arm a capsule from two joints, every part a closed path', () => {
    expect(Object.keys(TRAVELLER)).toEqual([
      'backLeg',
      'frontLeg',
      'backFoot',
      'frontFoot',
      'upperArmR',
      'jacket',
      'upperArmL',
      'forearmR',
      'forearmL',
      'handR',
      'handL',
      'thumb',
      'neck',
      'collar',
      'face',
      'hair',
      'ear',
    ]);
    for (const d of Object.values(TRAVELLER)) expect(d).toMatch(/^M[-\d. ]+(?:[MCLQZ][-\d. ]*)+$/);
    const rig = TRAVELLER_RIG;
    expect(TRAVELLER.upperArmL).toBe(limb(rig.shoulderL, 7, rig.elbowL, 6.4, 0.5));
    expect(TRAVELLER.forearmR).toBe(limb(rig.elbowR, 5.4, rig.wristR, 4.4, 0.3));
    expect(TRAVELLER.jacket.startsWith('M-3 -139 C2 -144 8 -147.6')).toBe(true);
    expect(TRAVELLER_LEAN).toBe('translate(4 0) rotate(4 16 -90)');
  });

  it('draws a capsule as one closed path: two ten-segment caps and two bowed sides', () => {
    const d = limb({ x: 0, y: 0 }, 2, { x: 10, y: 0 }, 1, 0.5);
    expect(d.startsWith('M0 2 L')).toBe(true);
    expect(d.endsWith(' Z')).toBe(true);
    expect(d.match(/Q/g)).toHaveLength(2);
    expect(d.match(/L/g)).toHaveLength(20);
    // The far cap sits at b's end, with b's radius; the sides bow out by the bulge.
    expect(d).toContain('L11 0');
    expect(d).toContain('Q5 -2 ');
    expect(d).toContain('Q5 2 ');
  });

  it('is posed as the founder chose: hands clasped behind the back, both elbows out, the wrists meeting above the hem', () => {
    const rig = TRAVELLER_RIG;
    // Both elbows point out past their shoulders.
    expect(rig.elbowL.x).toBeLessThan(rig.shoulderL.x);
    expect(rig.elbowR.x).toBeGreaterThan(rig.shoulderR.x);
    // The forearms come in to meet at the small of the back: the wrists level, close together, above the jacket's hem.
    expect(Math.abs(rig.wristL.y - rig.wristR.y)).toBeLessThan(3);
    expect(rig.wristR.x - rig.wristL.x).toBeGreaterThan(0);
    expect(rig.wristR.x - rig.wristL.x).toBeLessThan(20);
    expect(Math.max(rig.wristL.y, rig.wristR.y)).toBeLessThan(-95);
  });

  it('has a person’s proportions: legs about half the height, a small head, the front foot on the step above', () => {
    const ys = (d: string) => [...d.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number).filter((_, i) => i % 2 === 1);
    const top = Math.min(...ys(TRAVELLER.hair));
    const hips = Math.max(...ys(TRAVELLER.jacket));
    const chin = Math.max(...ys(TRAVELLER.hair));
    expect(top).toBeCloseTo(-177.4, 1);
    // From the hips at the jacket's hem down to the back toe is about half of the figure.
    expect(-hips / -top).toBeGreaterThan(0.45);
    expect(-hips / -top).toBeLessThan(0.55);
    // The head is about an eighth of the figure, as an adult's is.
    expect((chin - top) / -top).toBeGreaterThan(0.1);
    expect((chin - top) / -top).toBeLessThan(0.15);
    // The front foot stands on the step above (one step up is 19 units), the back toe on its own step.
    expect(Math.max(...ys(TRAVELLER.frontFoot))).toBeCloseTo(-19.2, 1);
    expect(Math.max(...ys(TRAVELLER.backFoot))).toBe(0);
  });
});

describe('placing layers on the canvas', () => {
  it('gives a box in percent of the 1440 × 900 canvas', () => {
    expect(SCENE).toEqual({ width: 1440, height: 900 });
    expect(percentBox({ x: 144, y: 90, width: 720, height: 450 })).toEqual({
      left: '10%',
      top: '10%',
      width: '50%',
      height: '50%',
    });
    expect(percentBox({ x: 1, y: 1, width: 3, height: 3 }).left).toBe('0.0694%');
  });

  it('places a box on another canvas when given one, as How it works does (#577)', () => {
    expect(percentBox({ x: 0, y: 500, width: 200, height: 250 }, { width: 400, height: 1000 })).toEqual({
      left: '0%',
      top: '50%',
      width: '50%',
      height: '25%',
    });
  });

  it('writes a viewBox, pads a box, and moves one with the door’s group', () => {
    expect(viewBox({ x: 1.234, y: 2, width: 3.456, height: 4 })).toBe('1.23 2 3.46 4');
    expect(pad({ x: 10, y: 10, width: 20, height: 20 }, 5)).toEqual({ x: 5, y: 5, width: 30, height: 30 });
    expect(shifted({ x: 10, y: 10, width: 20, height: 20 })).toEqual({ x: 56, y: 10, width: 20, height: 20 });
  });

  it('rounds away float noise', () => {
    expect(round(0.1 + 0.2)).toBe(0.3);
    expect(round(2.675, 2)).toBe(2.68);
  });
});
