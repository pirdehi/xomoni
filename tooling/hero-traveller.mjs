// The home page hero's traveller (#571, redrawn in #595), as the founder approved it on 2026-12-05: a man in a camel
// trench coat, a brick-red scarf blowing left, his hands crossed behind his back (sketches round 3, design 1 with hands
// design 3), painted as storybook gouache: a warm rim where the door's light falls, a warm shade across the far side,
// and paper grain over it all. Back to us, he walks calmly up the stairs, his head turned to the door at the upper
// right.
//
// This script is the figure's only source. It draws the figure as SVG markup, parses it into a tree of
// `{ tag, attrs, children }` and writes it, formatted, to apps/web/src/modules/landing/domain/hero-traveller-art.ts,
// which `ui/svg-tree.tsx` renders as React elements (no raw HTML: the site's CSP and Trusted Types forbid it). Never edit
// that file by hand: change this script, then run
//
//   node tooling/hero-traveller.mjs          # writes the file
//   node tooling/hero-traveller.mjs --check  # fails if the file isn't what this script writes
//
// tooling/hero-traveller.test.mjs runs the check, so a hand edit fails `npm run verify` and CI.
//
// Units: the back toe at (0, 0), up is negative y, the figure about 400 tall. Every detail is drawn in those units and
// goes through the same proportions (`B` for the body, `H` for the head), so nothing drifts off its part.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Where the figure's data goes, relative to the repository's root. */
export const TARGET = 'apps/web/src/modules/landing/domain/hero-traveller-art.ts';

/** The prefix of every id in the figure, so none can clash with the rest of the page. */
export const PREFIX = 'hero-trav';

/**
 * The paper grain's frequency, in the figure's units. The site draws the figure at about half its size, so this is
 * tuned for that: fine grain at desktop 1x and on a phone, neither coarse nor lost.
 */
export const GRAIN_FREQUENCY = 1;

/** The figure leans into the climb: a rotation, in degrees, about a point between the shoulders. */
export const LEAN = { angle: 2.5, x: 8, y: -200 };

const f = (v) => Math.round(v * 100) / 100;
const pt = (p) => `${f(p[0])} ${f(p[1])}`;

/** A closed smooth path through points; a point with a third item 'c' is a corner. */
function smooth(pts, t = 1) {
  const n = pts.length;
  const g = (i) => pts[(i + n) % n];
  let d = `M${pt(g(0))}`;
  for (let i = 0; i < n; i++) {
    const p0 = g(i - 1),
      p1 = g(i),
      p2 = g(i + 1),
      p3 = g(i + 2);
    const c1 = p1[2] === 'c' ? p1 : [p1[0] + ((p2[0] - p0[0]) / 6) * t, p1[1] + ((p2[1] - p0[1]) / 6) * t];
    const c2 = p2[2] === 'c' ? p2 : [p2[0] - ((p3[0] - p1[0]) / 6) * t, p2[1] - ((p3[1] - p1[1]) / 6) * t];
    d += ` C${pt(c1)} ${pt(c2)} ${pt(p2)}`;
  }
  return d + ' Z';
}
/** An open smooth line through points. */
function line(pts) {
  const n = pts.length;
  const g = (i) => pts[Math.max(0, Math.min(n - 1, i))];
  let d = `M${pt(g(0))}`;
  for (let i = 0; i < n - 1; i++) {
    const p0 = g(i - 1),
      p1 = g(i),
      p2 = g(i + 1),
      p3 = g(i + 2);
    d += ` C${pt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6])} ${pt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6])} ${pt(p2)}`;
  }
  return d;
}

// ---- proportions: body a touch taller, head a touch smaller ----------------------------------------------
const S = 1.02,
  HS = 0.95,
  HC = [10, -368];
const B = (pts) => pts.map(([x, y, c]) => [x, y * S, c]);
const H = (pts) =>
  pts.map(([x, y, c]) => [HC[0] + (x - HC[0]) * HS, HC[1] + (y - HC[1]) * HS + 26 * (1 - HS) - 350 * (S - 1), c]);
const bs = (pts) => smooth(B(pts));
const hs = (pts) => smooth(H(pts));
const bl = (pts) => line(B(pts));
const hl = (pts) => line(H(pts));

/** A band across a limb: centre c, along direction d (unit), half-length a along d, half-width w across. */
function band(c, d, a, w) {
  const n = [-d[1], d[0]];
  const p = (sa, sw) => [c[0] + d[0] * a * sa + n[0] * w * sw, c[1] + d[1] * a * sa + n[1] * w * sw, 'c'];
  return [p(1, 1), p(1, -1), p(-1, -1), p(-1, 1)];
}
const unit = (a, b) => {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    l = Math.hypot(dx, dy);
  return [dx / l, dy / l];
};

// ---- the body --------------------------------------------------------------------------------------------------------
const BODY = {
  hair: [
    [-12, -366],
    [-11, -382],
    [-2, -394],
    [12, -398],
    [25, -392],
    [31, -380],
    [31, -366],
    [27, -353],
    [18, -345],
    [6, -343],
    [-5, -348],
    [-11, -356],
  ],
  face: [
    [25, -380],
    [31, -375],
    [34, -368],
    [38.5, -362],
    [35, -358],
    [35, -351],
    [30, -344],
    [21, -342],
    [25, -358],
  ],
  ear: [
    [20, -367],
    [26, -370],
    [28.5, -361],
    [25, -353],
    [20, -356],
  ],
  upperArmL: [
    [-30, -327],
    [-46, -323],
    [-58, -302],
    [-64, -274],
    [-65, -252],
    [-52, -245],
    [-46, -262],
    [-40, -290],
    [-31, -309],
  ],
  forearmL: [
    [-65, -258],
    [-61, -238],
    [-41, -222],
    [-14, -207],
    [-6, -218],
    [-28, -234],
    [-48, -250],
    [-54, -263],
  ],
  upperArmR: [
    [44, -329],
    [59, -319],
    [69, -296],
    [72, -270],
    [71, -251],
    [58, -247],
    [56, -266],
    [52, -292],
    [44, -311],
  ],
  forearmR: [
    [73, -259],
    [70, -240],
    [52, -224],
    [26, -211],
    [20, -222],
    [42, -236],
    [58, -252],
    [60, -263],
  ],
  handR: [
    [17, -214],
    [27, -215],
    [29.5, -206],
    [29, -197],
    [28.6, -190],
    [27, -186.6],
    [25.4, -188.6],
    [24.6, -185.4],
    [22.8, -184.6],
    [21.2, -187],
    [19.8, -185.4],
    [18, -186.6],
    [17, -190],
    [15.2, -197],
    [15, -206],
  ],
  handL: [
    [-13, -219],
    [-2, -224],
    [10, -225],
    [19, -223],
    [24, -221.4],
    [25.6, -218.6],
    [24.2, -216.8],
    [25.9, -214.4],
    [24.6, -212.6],
    [25.9, -210.2],
    [24.2, -208],
    [21, -205.6],
    [12, -204.4],
    [0, -204.2],
    [-10, -206],
    [-14, -212],
  ],
  thumb: [
    [0, -224],
    [9, -228.5],
    [18, -228],
    [21, -225],
    [11, -223.5],
  ],
  legL: [
    [-42, -200],
    [-42, -160],
    [-39, -124],
    [-40, -98],
    [-41, -70],
    [-37, -42],
    [-37, -18, 'c'],
    [-15, -16, 'c'],
    [-15, -42],
    [-13, -74],
    [-14, -104],
    [-12, -128],
    [-6, -162],
    [8, -196],
  ],
  legR: [
    [6, -196],
    [30, -199],
    [51, -196],
    [56, -162],
    [55, -134],
    [57, -110],
    [55, -82],
    [51, -54, 'c'],
    [27, -52, 'c'],
    [29, -80],
    [30, -106],
    [28, -132],
    [20, -162],
  ],
  shoeL: [
    [-38, -19],
    [-16, -19],
    [-12, -11],
    [-11.5, -3],
    [-15, 1],
    [-36, 1],
    [-41, -3],
    [-41.5, -11],
  ],
  shoeR: [
    [26, -56],
    [48, -56.5],
    [56, -51],
    [58.5, -44],
    [55, -38.5],
    [31, -37.5],
    [24.5, -41],
    [23.5, -49],
  ],
  collar: [
    [-16, -332],
    [-10, -343],
    [6, -347],
    [22, -344],
    [31, -333],
    [8, -337],
  ],
};
const COAT_TOP = [
  [-6, -338],
  [-26, -333],
  [-42, -323],
  [-47, -302],
  [-45, -272],
  [-43, -244],
];
const COAT_TOP_R = [
  [52, -244],
  [53, -274],
  [55, -304],
  [50, -322],
  [35, -334],
  [18, -338],
];
const COAT = [
  ...COAT_TOP,
  [-46, -200],
  [-52, -150],
  [-61, -106, 'c'],
  [-34, -100],
  [-6, -97],
  [24, -97],
  [50, -100],
  [61, -104, 'c'],
  [58, -150],
  [55, -200],
  ...COAT_TOP_R,
];

// ---- painting helpers ------------------------------------------------------------------------------------------------
let uid = 0;
/**
 * One painted part, gouache-style: the base colour, a warm rim left on its upper-right edge where the door's light
 * falls (`rim`), the cool-warm shade across its left side (`shade`), then details clipped inside it.
 */
function part(d, base, { rim, rimW = 1.8, shade, extra = '' } = {}) {
  const id = `${PREFIX}-q${uid++}`;
  return `<clipPath id="${id}"><path d="${d}"/></clipPath>${rim ? `<path d="${d}" fill="${rim}"/>` : ''}<g clip-path="url(#${id})"><path d="${d}" fill="${base}"${rim ? ` transform="translate(${-rimW} ${f(rimW * 0.35)})"` : ''}/>${shade ? `<path d="${d}" fill="url(#${shade})"/>` : ''}${extra}</g>`;
}
const fill = (d, c, op = 1) => `<path d="${d}" fill="${c}"${op < 1 ? ` opacity="${op}"` : ''}/>`;
const stroke = (d, c, w, op = 1) =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${op < 1 ? ` opacity="${op}"` : ''}/>`;

// ---- one figure ------------------------------------------------------------------------------------------------------
function figure(id) {
  const c = ONE;
  const sh = `${id}-sh`,
    shDeep = `${id}-shd`;
  const rim = '#ffe0a6';
  const lit = (extra) => ({ rim, shade: sh, extra });
  const dark = (extra) => ({ shade: shDeep, extra });
  const out = [
    `<defs>
    <linearGradient id="${sh}" x1="0" y1="0" x2="1" y2=".2"><stop offset="0" stop-color="${c.shade}" stop-opacity=".5"/><stop offset=".42" stop-color="${c.shade}" stop-opacity=".16"/><stop offset=".62" stop-color="${c.shade}" stop-opacity="0"/></linearGradient>
    <linearGradient id="${shDeep}" x1="0" y1="0" x2="1" y2=".2"><stop offset="0" stop-color="${c.shade}" stop-opacity=".62"/><stop offset=".7" stop-color="${c.shade}" stop-opacity=".28"/><stop offset="1" stop-color="${c.shade}" stop-opacity=".18"/></linearGradient>
  </defs>`,
  ];

  // legs and shoes: the far (front) leg first
  const shoe = (k) =>
    k === 'shoeL'
      ? fill(
          bs([
            [-41, -4, 'c'],
            [-11.6, -4, 'c'],
            [-12.4, 0],
            [-15, 1, 'c'],
            [-36, 1, 'c'],
            [-40, -1],
          ]),
          '#1a1310',
          0.9,
        ) +
        stroke(
          bl([
            [-39, -5.2],
            [-26, -5.6],
            [-13, -5.2],
          ]),
          '#fff',
          0.9,
          0.22,
        ) +
        fill(
          bs([
            [-36, -17],
            [-18, -17],
            [-20, -14],
            [-34, -14],
          ]),
          '#000',
          0.3,
        )
      : fill(
          bs([
            [24.6, -41.5, 'c'],
            [56, -40.5, 'c'],
            [55, -38.5],
            [31, -37.5, 'c'],
          ]),
          '#1a1310',
          0.85,
        ) +
        stroke(
          bl([
            [25, -43],
            [40, -42.6],
            [56.5, -42.4],
          ]),
          '#fff',
          0.9,
          0.2,
        );
  out.push(
    part(
      bs(BODY.legR),
      c.trousers,
      lit(
        fill(
          bs([
            [34, -133],
            [44, -131.5],
            [52, -132],
            [44, -128.5],
          ]),
          '#000',
          0.07,
        ) +
          stroke(
            bl([
              [46, -96],
              [44, -76],
              [46, -60],
            ]),
            '#000',
            1.4,
            0.12,
          ),
      ),
    ),
  );
  out.push(part(bs(BODY.shoeR), c.shoes, lit(shoe('shoeR'))));
  out.push(
    part(bs(BODY.legL), c.trousersShade, {
      shade: sh,
      extra:
        fill(
          bs([
            [-35, -123],
            [-26, -121.5],
            [-18, -121],
            [-26, -118],
          ]),
          '#000',
          0.06,
        ) +
        stroke(
          bl([
            [-30, -64],
            [-28, -48],
            [-27, -28],
          ]),
          '#000',
          1.4,
          0.08,
        ),
    }),
  );
  out.push(part(bs(BODY.shoeL), c.shoes, { shade: sh, extra: shoe('shoeL') }));

  // the coat with its trench details, all clipped inside it
  const coatD = bs(COAT);
  const hemY = -97;
  let det = '';
  // folds that fall from the belt to the hem, leaning left with the wind
  det += fill(
    bs([
      [-29, -228],
      [-23, -228],
      [-42, -103],
      [-52, -105],
    ]),
    c.coatDark,
    0.32,
  );
  det += fill(
    bs([
      [19, -228],
      [25, -228],
      [38, -99],
      [28, -98],
    ]),
    c.coatDark,
    0.22,
  );
  det += fill(
    bs([
      [33, -226],
      [37, -226],
      [56, -103],
      [49, -101],
    ]),
    c.coatLight,
    0.4,
  );
  // centre-back seam and the vent: one edge overlaps the other, lit on its right
  det += stroke(
    bl([
      [5, -277],
      [5.2, -262],
      [5.3, -248],
    ]),
    c.coatDark,
    1.3,
    0.5,
  );
  det += stroke(
    bl([
      [5.6, -229],
      [5.8, -190],
      [6, hemY - 53],
    ]),
    c.coatDark,
    1.3,
    0.45,
  );
  det += fill(
    bs([
      [6, hemY - 52, 'c'],
      [11.5, hemY - 50],
      [12, hemY + 1, 'c'],
      [6, hemY + 1, 'c'],
    ]),
    c.coatLight,
    0.45,
  );
  det += stroke(
    bl([
      [6, hemY - 53],
      [6, hemY + 1],
    ]),
    c.coatDark,
    1.6,
    0.8,
  );
  // the back yoke (storm flap) across the shoulders, with its soft shadow under the hem
  const yoke = [
    [-46, -326],
    [-26, -336],
    [-6, -341],
    [18, -341],
    [35, -337],
    [56, -324],
    [58, -304],
    [56, -287],
    [30, -280],
    [6, -278],
    [-20, -280],
    [-46, -289],
    [-49, -302],
  ];
  det += fill(bs(yoke.map(([x, y, k]) => [x, y + 3, k])), c.shade, 0.3);
  det += `<g>${part(bs(yoke), c.coat, { rim: c.coatLight, rimW: 1.2 })}</g>`;
  det += stroke(
    bl([
      [-46, -288],
      [-20, -279.5],
      [6, -277.5],
      [30, -279.5],
      [56, -286.5],
    ]),
    c.coatDark,
    1,
    0.4,
  );
  // the belt with two loops, a shadow under it
  det += fill(
    bs([
      [-50, -229],
      [58, -231],
      [58, -226],
      [-50, -224],
    ]),
    c.shade,
    0.28,
  );
  det += fill(
    bs([
      [-50, -245, 'c'],
      [58, -247, 'c'],
      [58, -233, 'c'],
      [-50, -231, 'c'],
    ]),
    c.belt,
  );
  det += stroke(
    bl([
      [-48, -244],
      [56, -246],
    ]),
    c.coatLight,
    1.1,
    0.55,
  );
  out.push(part(coatD, c.coat, lit(det)));

  // arms and hands: the upper arms, then the crossed hands with their sleeves
  out.push(
    part(
      bs(BODY.upperArmL),
      c.coatShade,
      dark(
        fill(
          bs([
            [-62, -262],
            [-50, -258],
            [-52, -252],
            [-62, -254],
          ]),
          c.coatDark,
          0.45,
        ),
      ),
    ),
  );
  out.push(
    part(
      bs(BODY.upperArmR),
      c.coat,
      lit(
        fill(
          bs([
            [60, -262],
            [70, -260],
            [69, -253],
            [60, -255],
          ]),
          c.coatDark,
          0.4,
        ) +
          fill(
            bs([
              [44, -326],
              [52, -324],
              [54, -312],
              [46, -314],
            ]),
            c.coatDark,
            0.22,
          ),
      ),
    ),
  );
  out.push(crossedHands(c, { lit, dark, sh, shDeep }));

  // collar, scarf, head
  out.push(part(bs(BODY.collar), c.coatDark, { shade: sh }));
  out.push(scarfFlying()(c, { lit, dark }));
  const hairD = hs(BODY.hair);
  const face = part(
    hs(BODY.face),
    c.skin,
    lit(
      fill(
        hs([
          [30, -360],
          [34, -357],
          [33, -352],
          [29, -353],
        ]),
        '#d9715a',
        0.28,
      ) +
        fill(
          hs([
            [36, -364],
            [38.3, -362],
            [36, -359.6],
          ]),
          '#fff',
          0.35,
        ),
    ),
  );
  out.push(face);
  out.push(
    part(
      hairD,
      c.hair,
      lit(
        fill(
          hs([
            [-12, -362],
            [-6, -358],
            [4, -350],
            [-4, -347],
            [-11, -356],
          ]),
          '#000',
          0.25,
        ) +
          stroke(
            hl([
              [2, -394],
              [14, -390],
              [24, -382],
            ]),
            c.hairLight,
            2.2,
            0.55,
          ) +
          stroke(
            hl([
              [-6, -386],
              [4, -384],
              [14, -378],
            ]),
            c.hairLight,
            1.6,
            0.35,
          ) +
          stroke(
            hl([
              [6, -372],
              [16, -366],
              [22, -357],
            ]),
            '#000',
            1.4,
            0.18,
          ) +
          fill(
            hs([
              [-2, -348],
              [8, -345.5],
              [18, -346.5],
              [16, -343.5],
              [6, -342.6],
              [-3, -345.5],
            ]),
            c.skinShade,
            0.35,
          ),
      ),
    ),
  );
  out.push(
    part(
      hs(BODY.ear),
      c.skinShade,
      lit(
        stroke(
          hl([
            [23, -364],
            [25.5, -361],
            [24, -357],
          ]),
          c.skinDark,
          1.1,
          0.6,
        ),
      ),
    ),
  );
  return out.join('\n');
}

// ---- scarves -------------------------------------------------------------------------------------------------------
const WRAP = [
  [-14, -342],
  [-2, -350],
  [14, -352],
  [28, -347],
  [35, -337],
  [31, -327],
  [14, -331],
  [-2, -331],
  [-15, -329],
  [-19, -336],
];
const TAIL = [
  [-12, -343],
  [-28, -341],
  [-44, -335],
  [-58, -339],
  [-74, -333],
  [-89, -324, 'c'],
  [-84, -318, 'c'],
  [-70, -322],
  [-56, -326],
  [-42, -322],
  [-26, -326],
  [-12, -330],
];
function scarfFlying({ tail = TAIL, fringe = true } = {}) {
  return (c, { lit }) => {
    let s = '';
    s += part(
      bs(tail),
      c.scarf,
      lit(
        stroke(
          bl([
            [-14, -336],
            [-30, -333],
            [-44, -329],
            [-58, -332],
            [-72, -327],
            [-84, -321],
          ]),
          c.scarfShade,
          2.4,
          0.55,
        ) +
          stroke(
            bl([
              [-20, -340],
              [-34, -338],
              [-46, -333],
            ]),
            c.scarfLight,
            1.4,
            0.55,
          ),
      ),
    );
    if (fringe) {
      const tip = tail.find((p) => p[2] === 'c');
      for (let i = 0; i < 4; i++)
        s += stroke(
          bl([
            [tip[0] + 2 - i * 1.6, tip[1] + 1 + i * 1.6],
            [tip[0] - 4 - i * 1.6, tip[1] + 4 + i * 1.6],
          ]),
          c.scarfShade,
          1.2,
          0.9,
        );
    }
    s += part(
      bs(WRAP),
      c.scarf,
      lit(
        fill(
          bs([
            [-19, -334],
            [31, -331],
            [31, -327],
            [14, -331],
            [-2, -331],
            [-15, -329],
          ]),
          c.scarfShade,
          0.7,
        ) +
          stroke(
            bl([
              [-12, -340],
              [6, -343],
              [26, -339],
            ]),
            c.scarfShade,
            1.5,
            0.45,
          ) +
          stroke(
            bl([
              [0, -348],
              [16, -349],
              [28, -345],
            ]),
            c.scarfLight,
            1.3,
            0.5,
          ),
      ),
    );
    return s;
  };
}

// ---- palettes -------------------------------------------------------------------------------------------------------
const SKIN = { skin: '#dfa982', skinShade: '#c99573', skinLight: '#e9b690', skinDark: '#a8714f' };
const CAMEL = {
  coat: '#b98a56',
  coatShade: '#ab7c4a',
  coatDark: '#8a6136',
  coatLight: '#d6a874',
  belt: '#a47544',
  shade: '#4a2a10',
};
const hairBrown = { hair: '#3a2a22', hairLight: '#6b4b38' };

// ---- the hands: crossed behind the back (hands design 3) --------------------------------------------------------------
const FL = { arm: BODY.forearmL, e1: [-14, -207], e2: [-6, -218], elbow: [-54, -252] };
const FR = { arm: BODY.forearmR, e1: [26, -211], e2: [20, -222], elbow: [66, -252] };

/** A sleeve: the forearm in the coat, a strap halfway along it, and a slightly darker cuff at its end. */
function sleeve(F, color, opts, c, { cuff = true, strap = true } = {}) {
  const end = [(F.e1[0] + F.e2[0]) / 2, (F.e1[1] + F.e2[1]) / 2];
  const back = unit(end, F.elbow);
  const along = unit(F.elbow, end);
  const at = (t) => [F.elbow[0] + (end[0] - F.elbow[0]) * t, F.elbow[1] + (end[1] - F.elbow[1]) * t];
  let extra = '';
  if (strap) extra += fill(bs(band(at(0.5), along, 3, 12)), c.coatDark, 0.75);
  if (cuff) {
    const k = 5.5;
    const cuffPts = [
      [...F.e1, 'c'],
      [...F.e2, 'c'],
      [F.e2[0] + back[0] * k, F.e2[1] + back[1] * k, 'c'],
      [F.e1[0] + back[0] * k, F.e1[1] + back[1] * k, 'c'],
    ];
    extra += fill(bs(cuffPts), c.coatDark, 0.32);
    extra += stroke(
      bl([
        [F.e2[0] + back[0] * k, F.e2[1] + back[1] * k],
        [F.e1[0] + back[0] * k, F.e1[1] + back[1] * k],
      ]),
      c.coatDark,
      1,
      0.35,
    );
  }
  return part(bs(F.arm), color, { ...opts(''), extra: (opts('').extra ?? '') + extra });
}
const skinPart = (pts, color, ctx, extra = '', litSide = true) =>
  part(bs(pts), color, litSide ? { rim: '#f6cf9a', rimW: 0.8, shade: null, extra } : { shade: null, extra });
const notch = (pts, c, op = 0.55) =>
  pts
    .map(([x, y]) =>
      stroke(
        bl([
          [x, y],
          [x - 3, y + 0.15],
        ]),
        c.skinDark,
        0.9,
        op,
      ),
    )
    .join('');
const knuckles = (pts, c) =>
  pts
    .map(([x, y]) => `<ellipse cx="${x}" cy="${f(y * S)}" rx="1.5" ry="1.25" fill="${c.skinLight}" opacity=".7"/>`)
    .join('');

// The hands crossed at the fingers (hands design 3): the far hand angles down-left, the near hand down-right over it.
function crossedHands(c, ctx) {
  const far = [
    [17, -221],
    [24, -217],
    [26, -211],
    [21, -205],
    [14, -200],
    [8.4, -197.4],
    [6.4, -198.6],
    [4.6, -198],
    [3, -199.8],
    [4.4, -201.6],
    [5, -204],
    [11, -210.4],
  ];
  const near = [
    [-12, -219.5],
    [-5, -221.4],
    [3, -218.8],
    [10, -213],
    [16, -206.6],
    [19.4, -202.2],
    [21, -199.8],
    [19.8, -198],
    [18.4, -196.4],
    [16.4, -197],
    [14.6, -196],
    [12, -197.2],
    [4, -200],
    [-4, -204.6],
    [-11, -209],
    [-13.6, -213],
  ];
  return (
    skinPart(
      far,
      c.skinShade,
      ctx,
      fill(
        bs([
          [3, -199.8],
          [8.4, -197.4],
          [14, -200],
          [21, -205],
          [18, -205],
          [12, -202.6],
          [6, -201],
        ]),
        c.skinDark,
        0.3,
      ) + notch([[6.6, -198.4]], c, 0.4),
    ) +
    sleeve(FR, c.coat, ctx.lit, c) +
    skinPart(
      near,
      c.skin,
      ctx,
      fill(
        bs([
          [-13.6, -213],
          [-11, -209],
          [-4, -204.6],
          [4, -200],
          [12, -197.2],
          [16.4, -197],
          [14.4, -199.6],
          [10, -200.6],
          [2, -203.6],
          [-6, -208],
          [-12, -211],
        ]),
        c.skinDark,
        0.28,
      ) +
        knuckles(
          [
            [5.6, -214.4],
            [8.4, -211.6],
            [11, -208.4],
          ],
          c,
        ) +
        fill(
          bs([
            [10, -213],
            [16, -206.6],
            [19.4, -202.2],
            [21, -199.8],
            [19.8, -198],
            [18.4, -196.4],
            [16.4, -197],
            [14.6, -201.8],
            [9, -208.6],
          ]),
          c.skinShade,
          0.4,
        ) +
        notch(
          [
            [20.6, -199.2],
            [18.6, -197.4],
          ],
          c,
          0.45,
        ),
      false,
    ) +
    sleeve(FL, c.coatShade, ctx.dark, c)
  );
}

const ONE = {
  ...SKIN,
  ...CAMEL,
  ...hairBrown,
  scarf: '#b4473a',
  scarfShade: '#86302a',
  scarfLight: '#d8735f',
  trousers: '#2d3550',
  trousersShade: '#262d45',
  shoes: '#3a2a22',
};

// ---- the figure as data -----------------------------------------------------------------------------------------------

/** The grain filter: speckles of warm pigment and soft brush streaks, kept inside the figure's own shape. */
function grain() {
  return `<filter id="${PREFIX}-grain" x="-5%" y="-5%" width="110%" height="110%" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${GRAIN_FREQUENCY}" numOctaves="2" seed="5" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .16  0 0 0 0 .11  0 0 0 0 .08  1.05 0 0 0 -.52" result="sp"/><feComposite in="sp" in2="SourceAlpha" operator="in" result="spi"/><feTurbulence type="fractalNoise" baseFrequency=".05 .9" numOctaves="2" seed="9" result="b"/><feColorMatrix in="b" type="matrix" values="0 0 0 0 1  0 0 0 0 .96  0 0 0 0 .88  .3 0 0 0 -.24" result="bs"/><feComposite in="bs" in2="SourceAlpha" operator="in" result="bsi"/><feGaussianBlur in="SourceGraphic" stdDeviation=".35" result="soft"/><feMerge><feMergeNode in="soft"/><feMergeNode in="bsi"/><feMergeNode in="spi"/></feMerge></filter>`;
}

/** The whole figure as SVG markup: the grain's filter, then the leaning figure under it. */
export function travellerMarkup() {
  uid = 0;
  const body = figure(PREFIX);
  return `<defs>${grain()}</defs><g filter="url(#${PREFIX}-grain)"><g transform="rotate(${LEAN.angle} ${LEAN.x} ${LEAN.y})">${body}</g></g>`;
}

/** This script's own regular markup as a tree of `{ tag, attrs, children? }`; text between tags is dropped. */
export function parse(src) {
  const root = { tag: 'root', attrs: {}, children: [] };
  const stack = [root];
  const re = /<(\/?)([a-zA-Z]+)((?:\s+[a-zA-Z0-9:-]+="[^"]*")*)\s*(\/?)>/g;
  let m;
  while ((m = re.exec(src))) {
    const [, close, tag, attrSrc, self] = m;
    if (close) {
      stack.pop();
      continue;
    }
    const attrs = {};
    for (const a of attrSrc.matchAll(/([a-zA-Z0-9:-]+)="([^"]*)"/g)) attrs[a[1]] = a[2];
    const node = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!self) stack.push(node);
  }
  const prune = (n) => {
    if (!n.children.length) delete n.children;
    else n.children.forEach(prune);
    return n;
  };
  return root.children.map(prune);
}

/** The figure's tree. */
export function travellerTree() {
  return parse(travellerMarkup());
}

/** The TypeScript module this script writes, formatted as the repository's Prettier config formats it. */
export async function travellerSource() {
  const shoes = { back: bs(BODY.shoeL), front: bs(BODY.shoeR) };
  const source = `// Generated by tooling/hero-traveller.mjs: never edit by hand. Change the generator and run
// \`node tooling/hero-traveller.mjs\`; its test fails while this file differs from what it writes.
import type { SvgNode } from './svg-tree';

/**
 * The traveller on the home hero's stairs (#571), as the founder approved him on 2026-12-05: a camel trench coat, a
 * brick-red scarf blowing left, the hands crossed behind the back, painted in warm gouache with paper grain. A tree of
 * SVG elements in the figure's own units: the back toe at (0, 0), up is negative, about 400 tall. Every id starts with
 * \`${PREFIX}-\`; the grain's filter (\`${PREFIX}-grain\`) and the lean are part of it.
 */
export const TRAVELLER_ART: readonly SvgNode[] = ${JSON.stringify(travellerTree())};

/** The lean the tree's inner group carries: a rotation by \`angle\` degrees about (\`x\`, \`y\`), in the figure's units. */
export const TRAVELLER_ART_LEAN = ${JSON.stringify(LEAN)} as const;

/**
 * The outlines of the shoes before the lean, as drawn in the tree: \`back\` on the lower step, \`front\` on the step
 * above. Where they land on the stairs is tested from these.
 */
export const TRAVELLER_SHOES = ${JSON.stringify(shoes)} as const;
`;
  const target = resolve(ROOT, TARGET);
  const options = (await prettier.resolveConfig(target)) ?? {};
  return prettier.format(source, { ...options, filepath: target });
}

/** Writes the figure's module, or with `--check` fails if the committed one differs from it. */
async function main() {
  const target = resolve(ROOT, TARGET);
  const source = await travellerSource();
  if (process.argv.includes('--check')) {
    let current = '';
    try {
      current = readFileSync(target, 'utf8');
    } catch {
      // A missing file differs.
    }
    if (current !== source) {
      console.error(`${TARGET} is not what tooling/hero-traveller.mjs writes. Run: node tooling/hero-traveller.mjs`);
      process.exit(1);
    }
    console.log(`${TARGET} is up to date.`);
    return;
  }
  writeFileSync(target, source);
  console.log(`Wrote ${TARGET}.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
