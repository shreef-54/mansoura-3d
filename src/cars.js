import * as THREE from 'three';
import { Builder, C } from './build.js';
import { plateTexture, mulberry32 } from './tex.js';

const GLASS = C('#161d26');
const DARK  = C('#15181c');
const CHROME = C('#9aa2a8');
const TYRE = C('#14161a');
const HUB = C('#8d949a');

/* ---------- shared materials ---------- */
/* One physical material for the whole car: vertex colours distinguish paint,
   glass, tyres, chrome and lights, and clearcoat gives the paint its wet
   sheen. Splitting those into separate meshes would add ~3 draw calls per
   car (~80 extra) and break the frame budget, so the tyres and glass share
   the paint's gloss — at night, in dark vertex colours, it reads fine. */
export const bodyMat = new THREE.MeshPhysicalMaterial({
  vertexColors: true, roughness: 0.36, metalness: 0.28,
  clearcoat: 0.75, clearcoatRoughness: 0.25, envMapIntensity: 1.45,
  emissive: 0x0b0e13, emissiveIntensity: 1
});
/* headlights/taillights: unlit vertex-coloured quads so they read as lit
   lamps at night (one extra mesh per car, frustum-culled like the body) */
const carLightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const plateMats = [];
for (let i = 0; i < 12; i++){
  const tex = plateTexture(900 + i * 37);
  plateMats.push(new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.42, metalness: 0.08,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.30
  }));
}
const plateGeo = new THREE.PlaneGeometry(0.56, 0.14);

/* merge two transformed plate planes into one geometry (one draw call) */
function mergeGeos(geos){
  let vcount = 0, icount = 0;
  for (const g of geos){ vcount += g.attributes.position.count; icount += g.index.count; }
  const p = new Float32Array(vcount * 3), n = new Float32Array(vcount * 3), u = new Float32Array(vcount * 2);
  const idx = new (vcount > 65535 ? Uint32Array : Uint16Array)(icount);
  let vo = 0, io = 0;
  for (const g of geos){
    p.set(g.attributes.position.array, vo * 3);
    n.set(g.attributes.normal.array, vo * 3);
    u.set(g.attributes.uv.array, vo * 2);
    const src = g.index.array;
    for (let i = 0; i < src.length; i++) idx[io + i] = src[i] + vo;
    vo += g.attributes.position.count; io += src.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

/* ---------- helpers ---------- */
function wheel(b, cx, cy, cz, r, w, sides, tyreCol, hubCol){
  const hw = w / 2;
  for (let i = 0; i < sides; i++){
    const a0 = i / sides * Math.PI * 2, a1 = (i + 1) / sides * Math.PI * 2;
    const y0 = cy + Math.cos(a0) * r, z0 = cz + Math.sin(a0) * r;
    const y1 = cy + Math.cos(a1) * r, z1 = cz + Math.sin(a1) * r;
    b.quad([cx - hw, y0, z0], [cx - hw, y1, z1], [cx + hw, y1, z1], [cx + hw, y0, z0],
      [0, 0, 0, 0, 0, 0, 0, 0], tyreCol);
    // caps
    b.tri([cx - hw, cy, cz], [cx - hw, y0, z0], [cx - hw, y1, z1], [0, 0, 0, 0, 0, 0], hubCol);
    b.tri([cx + hw, cy, cz], [cx + hw, y1, z1], [cx + hw, y0, z0], [0, 0, 0, 0, 0, 0], hubCol);
  }
}

function hull(b, sections, glassSegs, col, glassCol){
  const n = sections.length;
  for (let i = 0; i < n - 1; i++){
    const s0 = sections[i], s1 = sections[i + 1];
    const isGlass = glassSegs.includes(i);
    const topCol = isGlass ? glassCol : col;
    // right side (+X)
    b.quad([s0.hw, s0.yb, s0.z], [s0.hw, s0.yt, s0.z], [s1.hw, s1.yt, s1.z], [s1.hw, s1.yb, s1.z],
      [0, 0, 0, 0, 0, 0, 0, 0], col);
    // left side (-X)
    b.quad([-s0.hw, s0.yb, s0.z], [-s1.hw, s1.yb, s1.z], [-s1.hw, s1.yt, s1.z], [-s0.hw, s0.yt, s0.z],
      [0, 0, 0, 0, 0, 0, 0, 0], col);
    // top (glass segments are inset so the pillars stay body-coloured)
    if (isGlass){
      const w0 = s0.hw * 0.84, w1 = s1.hw * 0.84;
      b.quad([w0, s0.yt, s0.z], [-w0, s0.yt, s0.z], [-w1, s1.yt, s1.z], [w1, s1.yt, s1.z],
        [0, 0, 0, 0, 0, 0, 0, 0], glassCol);
      b.quad([s0.hw, s0.yt, s0.z], [w0, s0.yt, s0.z], [w1, s1.yt, s1.z], [s1.hw, s1.yt, s1.z],
        [0, 0, 0, 0, 0, 0, 0, 0], col);
      b.quad([-w0, s0.yt, s0.z], [-s0.hw, s0.yt, s0.z], [-s1.hw, s1.yt, s1.z], [-w1, s1.yt, s1.z],
        [0, 0, 0, 0, 0, 0, 0, 0], col);
    } else {
      b.quad([s0.hw, s0.yt, s0.z], [-s0.hw, s0.yt, s0.z], [-s1.hw, s1.yt, s1.z], [s1.hw, s1.yt, s1.z],
        [0, 0, 0, 0, 0, 0, 0, 0], topCol);
    }
    // bottom
    b.quad([s0.hw, s0.yb, s0.z], [s1.hw, s1.yb, s1.z], [-s1.hw, s1.yb, s1.z], [-s0.hw, s0.yb, s0.z],
      [0, 0, 0, 0, 0, 0, 0, 0], DARK);
  }
  const a = sections[0], z = sections[n - 1];
  // front cap
  b.quad([a.hw, a.yb, a.z], [-a.hw, a.yb, a.z], [-a.hw, a.yt, a.z], [a.hw, a.yt, a.z],
    [0, 0, 0, 0, 0, 0, 0, 0], col);
  // rear cap
  b.quad([-z.hw, z.yb, z.z], [z.hw, z.yb, z.z], [z.hw, z.yt, z.z], [-z.hw, z.yt, z.z],
    [0, 0, 0, 0, 0, 0, 0, 0], col);
}

function sideGlass(b, x, z0, z1, y0, y1, col, inward){
  const s = inward ? -1 : 1;
  const X = x * s;
  if (s > 0) b.quad([X, y0, z0], [X, y1, z0], [X, y1, z1], [X, y0, z1], [0,0,0,0,0,0,0,0], col);
  else       b.quad([X, y0, z0], [X, y0, z1], [X, y1, z1], [X, y1, z0], [0,0,0,0,0,0,0,0], col);
}

/* A flat ring of quads facing the driver, tilted back like a real wheel.
   Both windings are emitted so it reads from either side without a
   double-sided material. */
function steerWheel(b, cx, cy, cz, R, r, tilt, col){
  const N = 12, ct = Math.cos(tilt), st = Math.sin(tilt);
  const P = (a, rad) => {
    const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    return [cx + x, cy + y * ct, cz + y * st];
  };
  for (let i = 0; i < N; i++){
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const o0 = P(a0, R), o1 = P(a1, R), i1 = P(a1, r), i0 = P(a0, r);
    b.quad(o0, o1, i1, i0, [0,0,1,0,1,1,0,1], col);
    b.quad(i0, i1, o1, o0, [0,0,1,0,1,1,0,1], col);
  }
  // hub + two spokes, so it reads as a wheel and not a hoop
  b.box(cx, cy, cz, 0.07, 0.07, 0.05, col);
  b.box(cx, cy - 0.10, cz, 0.05, 0.12, 0.04, col);
  b.box(cx - 0.10, cy, cz, 0.12, 0.05, 0.04, col);
  b.box(cx + 0.10, cy, cz, 0.12, 0.05, 0.04, col);
}

function lights(b, sections, colFront, colRear, which = 'both'){
  const a = sections[0], z = sections[sections.length - 1];
  const hy = 0.10;
  if (which !== 'rear'){
    // headlights
    b.quad([a.hw * 0.92, 0.62, a.z - 0.005], [a.hw * 0.15, 0.62, a.z - 0.005], [a.hw * 0.15, 0.62 + hy * 2, a.z - 0.005], [a.hw * 0.92, 0.62 + hy * 2, a.z - 0.005],
      [0,0,0,0,0,0,0,0], colFront);
    b.quad([-a.hw * 0.15, 0.62, a.z - 0.005], [-a.hw * 0.92, 0.62, a.z - 0.005], [-a.hw * 0.92, 0.62 + hy * 2, a.z - 0.005], [-a.hw * 0.15, 0.62 + hy * 2, a.z - 0.005],
      [0,0,0,0,0,0,0,0], colFront);
  }
  if (which !== 'front'){
    // taillights
    b.quad([-z.hw * 0.92, 0.62, z.z + 0.005], [-z.hw * 0.15, 0.62, z.z + 0.005], [-z.hw * 0.15, 0.62 + hy * 2, z.z + 0.005], [-z.hw * 0.92, 0.62 + hy * 2, z.z + 0.005],
      [0,0,0,0,0,0,0,0], colRear);
    b.quad([z.hw * 0.15, 0.62, z.z + 0.005], [z.hw * 0.92, 0.62, z.z + 0.005], [z.hw * 0.92, 0.62 + hy * 2, z.z + 0.005], [z.hw * 0.15, 0.62 + hy * 2, z.z + 0.005],
      [0,0,0,0,0,0,0,0], colRear);
  }
}

/* ---------- car definitions ---------- */
export const CAR_TYPES = [
  {
    key: 'verna', name: 'فيرنا', len: 4.35, wid: 1.76, r: 0.32, wx: 0.91, wz: [-1.35, 1.35],
    colors: ['#dfe3e6', '#c8ced2', '#9aa7b2', '#2f4a6b'],
    sections: [
      { z: -2.15, hw: 0.70, yb: 0.46, yt: 0.76 },
      { z: -1.90, hw: 0.86, yb: 0.34, yt: 0.88 },
      { z: -0.85, hw: 0.88, yb: 0.32, yt: 0.95 },
      { z: -0.35, hw: 0.80, yb: 0.32, yt: 1.42 },
      { z: 0.85, hw: 0.80, yb: 0.32, yt: 1.44 },
      { z: 1.45, hw: 0.86, yb: 0.32, yt: 0.98 },
      { z: 2.05, hw: 0.84, yb: 0.34, yt: 0.92 },
      { z: 2.20, hw: 0.70, yb: 0.44, yt: 0.84 }
    ],
    glass: [2, 4], sideGlass: [-0.45, 1.30, 0.99, 1.36]
  },
  {
    key: 'emgrand', name: 'جيلي إمجراند ٧', len: 4.62, wid: 1.80, r: 0.33, wx: 0.93, wz: [-1.42, 1.42],
    colors: ['#2b2f35', '#e8e9ea', '#7d8890', '#3a4a5a'],
    sections: [
      { z: -2.30, hw: 0.72, yb: 0.44, yt: 0.78 },
      { z: -2.02, hw: 0.88, yb: 0.34, yt: 0.90 },
      { z: -0.90, hw: 0.90, yb: 0.32, yt: 0.97 },
      { z: -0.40, hw: 0.82, yb: 0.32, yt: 1.45 },
      { z: 0.92, hw: 0.82, yb: 0.32, yt: 1.47 },
      { z: 1.52, hw: 0.88, yb: 0.32, yt: 1.00 },
      { z: 2.18, hw: 0.86, yb: 0.34, yt: 0.94 },
      { z: 2.32, hw: 0.72, yb: 0.42, yt: 0.86 }
    ],
    glass: [2, 4], sideGlass: [-0.50, 1.38, 1.01, 1.39]
  },
  {
    key: 'lada', name: 'لادا', len: 4.15, wid: 1.62, r: 0.31, wx: 0.85, wz: [-1.30, 1.28],
    colors: ['#eae7de', '#d9d4c6', '#8fa3b0', '#b03a2e'],
    sections: [
      { z: -2.05, hw: 0.66, yb: 0.44, yt: 0.78 },
      { z: -1.85, hw: 0.80, yb: 0.34, yt: 0.86 },
      { z: -0.72, hw: 0.82, yb: 0.32, yt: 0.92 },
      { z: -0.30, hw: 0.76, yb: 0.32, yt: 1.38 },
      { z: 0.72, hw: 0.76, yb: 0.32, yt: 1.40 },
      { z: 1.20, hw: 0.80, yb: 0.32, yt: 0.94 },
      { z: 1.95, hw: 0.78, yb: 0.34, yt: 0.88 },
      { z: 2.10, hw: 0.64, yb: 0.42, yt: 0.80 }
    ],
    glass: [2, 4], sideGlass: [-0.40, 1.10, 0.96, 1.32], chromeGrille: true
  },
  {
    key: 'peugeot', name: 'بيجو ٥٠٤', len: 4.48, wid: 1.70, r: 0.32, wx: 0.89, wz: [-1.38, 1.36],
    colors: ['#d8cfae', '#e9e6da', '#a8b2ae', '#6d7b84'],
    sections: [
      { z: -2.24, hw: 0.70, yb: 0.44, yt: 0.80 },
      { z: -1.98, hw: 0.84, yb: 0.34, yt: 0.90 },
      { z: -0.80, hw: 0.86, yb: 0.32, yt: 0.96 },
      { z: -0.32, hw: 0.79, yb: 0.32, yt: 1.40 },
      { z: 0.80, hw: 0.79, yb: 0.32, yt: 1.42 },
      { z: 1.34, hw: 0.84, yb: 0.32, yt: 0.98 },
      { z: 2.06, hw: 0.82, yb: 0.34, yt: 0.92 },
      { z: 2.24, hw: 0.68, yb: 0.42, yt: 0.84 }
    ],
    glass: [2, 4], sideGlass: [-0.42, 1.18, 0.99, 1.34]
  },
  {
    key: 'microbus', name: 'ميكروباص', len: 4.95, wid: 1.92, r: 0.34, wx: 0.99, wz: [-1.62, 1.55],
    colors: ['#eef1f4', '#dfe6ec', '#c8d4dd'],
    sections: [
      { z: -2.45, hw: 0.80, yb: 0.40, yt: 0.98 },
      { z: -2.18, hw: 0.94, yb: 0.32, yt: 1.34 },
      { z: -1.78, hw: 0.96, yb: 0.30, yt: 2.00 },
      { z: 1.90, hw: 0.96, yb: 0.30, yt: 2.05 },
      { z: 2.28, hw: 0.92, yb: 0.34, yt: 1.98 },
      { z: 2.45, hw: 0.82, yb: 0.42, yt: 1.86 }
    ],
    glass: [1], sideGlass: [-1.60, 1.80, 1.26, 1.86], stripe: C('#1f4f8a')
  },
  {
    key: 'toktok', name: 'توك توك', len: 2.35, wid: 1.10, r: 0.26, wx: 0.57, wz: [0.85],
    colors: ['#c0392b', '#1f6b4a', '#2b4b8f', '#d4a017'],
    sections: [
      { z: -1.15, hw: 0.38, yb: 0.30, yt: 0.92 },
      { z: -0.92, hw: 0.50, yb: 0.28, yt: 1.52 },
      { z: 0.55, hw: 0.52, yb: 0.28, yt: 1.58 },
      { z: 0.95, hw: 0.48, yb: 0.30, yt: 1.44 },
      { z: 1.15, hw: 0.40, yb: 0.34, yt: 1.28 }
    ],
    glass: [0], sideGlass: [-0.80, 0.45, 0.95, 1.42], toktok: true
  },
  {
    key: 'police', name: 'شرطة', len: 4.55, wid: 1.78, r: 0.33, wx: 0.91, wz: [-1.40, 1.40],
    colors: ['#f0f2f4'],
    sections: [
      { z: -2.26, hw: 0.70, yb: 0.44, yt: 0.80 },
      { z: -2.00, hw: 0.86, yb: 0.34, yt: 0.92 },
      { z: -0.88, hw: 0.88, yb: 0.32, yt: 0.98 },
      { z: -0.38, hw: 0.81, yb: 0.32, yt: 1.44 },
      { z: 0.88, hw: 0.81, yb: 0.32, yt: 1.46 },
      { z: 1.46, hw: 0.86, yb: 0.32, yt: 0.99 },
      { z: 2.14, hw: 0.84, yb: 0.34, yt: 0.93 },
      { z: 2.28, hw: 0.70, yb: 0.42, yt: 0.84 }
    ],
    glass: [2, 4], sideGlass: [-0.46, 1.34, 1.00, 1.38], police: true
  }
];

export const CAR_BY_KEY = {};
for (const t of CAR_TYPES) CAR_BY_KEY[t.key] = t;

export function makeCar(key, colorOverride, seed = 1, opts = {}){
  const t = CAR_BY_KEY[key];
  const r = mulberry32(seed * 7919 + 13);
  const color = colorOverride || t.colors[Math.floor(r() * t.colors.length) % t.colors.length];
  const col = C(color);
  const b = new Builder();
  const glassCol = GLASS;

  hull(b, t.sections, t.glass, col, glassCol);
  const sg = t.sideGlass;
  if (sg) { sideGlass(b, t.sections[3].hw + 0.006, sg[0], sg[1], sg[2], sg[3], glassCol, false); sideGlass(b, t.sections[3].hw + 0.006, sg[0], sg[1], sg[2], sg[3], glassCol, true); }

  // wheels
  const wheels = [];
  for (const wz of t.wz){
    if (t.toktok && t.wz.length === 1){
      wheels.push({ x: 0, z: wz, front: true });
    } else {
      wheels.push({ x: t.wx, z: wz, front: wz < 0 }, { x: -t.wx, z: wz, front: wz < 0 });
    }
  }
  /* the player's car gets its own wheels so they can spin and steer; every
     other car keeps them merged into the body for draw calls */
  if (!opts.detailed) for (const w of wheels) wheel(b, w.x, t.r, w.z, t.r, 0.20, 8, TYRE, HUB);

  const lb = new Builder();
  lights(lb, t.sections, C('#ffe9ae'), C('#e53122'), opts.detailed ? 'front' : 'both');
  const rb = opts.detailed ? new Builder() : null;
  if (rb) lights(rb, t.sections, C('#ffe9ae'), C('#e53122'), 'rear');

  // bumpers
  const s0 = t.sections[0], sN = t.sections[t.sections.length - 1];
  b.box(0, 0.50, s0.z - 0.02, s0.hw * 1.9, 0.16, 0.10, DARK);
  b.box(0, 0.50, sN.z + 0.02, sN.hw * 1.9, 0.16, 0.10, DARK);

  if (t.stripe){
    b.box(0, 1.02, 0, t.sections[2].hw * 2 + 0.02, 0.14, 3.6, t.stripe, { noTop: true });
  }
  if (t.chromeGrille){
    b.box(0, 0.66, s0.z - 0.015, s0.hw * 1.5, 0.20, 0.04, CHROME);
  }
  if (t.police){
    b.box(0, 1.50, 0.0, 0.9, 0.14, 0.30, C('#1f4f8a'));
  }
  if (t.toktok){
    // canvas roof + rear bench
    b.box(0, 1.60, 0.05, 1.02, 0.10, 1.5, C('#2b2b2b'));
    b.box(0, 0.85, 0.72, 0.9, 0.35, 0.35, C('#333'));
  }

  /* ---------- cabin interior ----------
     The hull's faces point outwards, so from the driver's seat they are all
     culled and the cabin would look like open air. These boxes close it off
     and give the cockpit view a dash, a wheel and a windscreen frame.
     Everything merges into the body mesh, so it costs no extra draw call. */
  let eyeAt = null;
  {
    const sA = t.sections[2], sB = t.sections[3], sC = t.sections[4];
    const sD = t.sections[5] || sC;
    const cabF = sA.z + 0.04;
    const cabR = Math.min(sD.z + 0.28, sC.z + 0.60);
    const roofY = Math.min(sB.yt, sC.yt) - 0.07;
    const hwI = Math.min(sB.hw, sC.hw) - 0.06;
    const seatX = -hwI * 0.40;              // left-hand drive, like Egypt
    const TRIMI = C('#4a525c'), DASHI = C('#363d45'), DARKI = C('#2b3138');
    b.box(0, 0.86, cabF + 0.20, hwI * 2, 0.20, 0.40, DASHI);           // dash face
    b.box(0, 0.975, cabF + 0.24, hwI * 2 - 0.05, 0.05, 0.42, DARKI);   // dash top
    b.box(seatX, 0.955, cabF + 0.24, 0.38, 0.10, 0.14, DARKI);         // binnacle
    b.box(seatX, 0.84, cabF + 0.34, 0.06, 0.06, 0.22, DARKI);          // column
    b.box(0, 0.40, (cabF + cabR) / 2, hwI * 2, 0.05, cabR - cabF, DARKI);          // floor
    b.box(0, roofY, (sB.z + sC.z) / 2 + 0.15, hwI * 2, 0.05, sC.z - sB.z + 0.5, DARKI); // roof liner
    b.box(-hwI, 0.76, (cabF + cabR) / 2, 0.05, 0.68, cabR - cabF, TRIMI);          // door cards
    b.box(hwI, 0.76, (cabF + cabR) / 2, 0.05, 0.68, cabR - cabF, TRIMI);
    b.box(0, 0.98, cabR, hwI * 2, 0.10, 0.20, TRIMI);                  // rear shelf
    b.box(0, roofY - 0.01, sB.z + 0.06, hwI * 2, 0.07, 0.12, TRIMI);   // windscreen header
    b.box(0, roofY - 0.05, sB.z + 0.10, 0.20, 0.07, 0.04, DARKI);      // mirror glass
    b.box(0, roofY - 0.02, sB.z + 0.10, 0.05, 0.10, 0.03, DARKI);      // mirror stem
    // A-pillars: from the dash corners up to the roof, so the view is framed
    const pillar = (sgn) => {
      const xo = sgn * hwI, xi = sgn * (hwI - 0.07);
      const a0 = [xo, 1.02, cabF + 0.30], a1 = [xo, roofY, sB.z + 0.10];
      const b0 = [xi, 1.02, cabF + 0.30], b1 = [xi, roofY, sB.z + 0.10];
      b.quad(a0, a1, b1, b0, [0,0,1,0,1,1,0,1], TRIMI);
      b.quad(b0, b1, a1, a0, [0,0,1,0,1,1,0,1], TRIMI);
    };
    pillar(-1); pillar(1);
    steerWheel(b, seatX, 0.78, cabF + 0.40, 0.19, 0.145, -0.42, C('#39414a'));
    /* instrument cluster: unlit material, so the gauges glow at night like
       the ones in every Egyptian car that still has a working dashboard */
    lb.box(seatX - 0.10, 1.012, cabF + 0.075, 0.15, 0.085, 0.02, C('#3fd0a0'));
    lb.box(seatX + 0.10, 1.012, cabF + 0.075, 0.15, 0.085, 0.02, C('#e0b45a'));
    lb.box(seatX, 0.90, cabF + 0.26, 0.24, 0.02, 0.02, C('#5f7f9a'));
    eyeAt = [seatX, roofY - 0.25, cabF + 0.95];
  }

  const geo = b.build();
  const mesh = new THREE.Mesh(geo, bodyMat);
  mesh.castShadow = true;
  const group = new THREE.Group();
  /* bodyGroup carries roll/pitch so the wheels stay flat on the road */
  const bodyGroup = new THREE.Group();
  bodyGroup.add(mesh);
  bodyGroup.add(new THREE.Mesh(lb.build(), carLightMat));
  let rearMat = null;
  if (rb){
    rearMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    const rm = new THREE.Mesh(rb.build(), rearMat);
    bodyGroup.add(rm);
  }
  group.add(bodyGroup);
  /* where the driver's eyes are, carried with the body so the cockpit camera
     follows the roll and pitch for free */
  const eye = new THREE.Object3D();
  if (eyeAt) eye.position.set(eyeAt[0], eyeAt[1], eyeAt[2]);
  bodyGroup.add(eye);

  // plates (front + rear, merged into a single mesh)
  const pm = plateMats[Math.floor(r() * plateMats.length) % plateMats.length];
  const gRear = plateGeo.clone(); gRear.translate(0, 0.60, sN.z + 0.06);
  const gFront = plateGeo.clone(); gFront.rotateY(Math.PI); gFront.translate(0, 0.60, s0.z - 0.06);
  bodyGroup.add(new THREE.Mesh(mergeGeos([gFront, gRear]), pm));

  /* separate wheels for the car he drives */
  let wheelParts = null;
  if (opts.detailed){
    const wb = new Builder();
    wheel(wb, 0, 0, 0, t.r, 0.20, 8, TYRE, HUB);
    const wheelGeo = wb.build();
    wheelParts = [];
    for (const w of wheels){
      const pivot = new THREE.Group();
      pivot.position.set(w.x, t.r, w.z);
      const wm = new THREE.Mesh(wheelGeo, bodyMat);
      wm.castShadow = true;
      pivot.add(wm);
      group.add(pivot);
      wheelParts.push({ pivot, mesh: wm, front: w.front, r: t.r });
    }
  }

  /* indicators: small amber lamps at the four corners, one mesh per side */
  let indL = null, indR = null;
  if (opts.detailed){
    const s0i = t.sections[0], sNi = t.sections[t.sections.length - 1];
    const indMat = new THREE.MeshBasicMaterial({ color: 0xffa018, side: THREE.DoubleSide });
    const makeInd = (side) => {
      const ib = new Builder();
      const x1 = side * s0i.hw * 0.93, x2 = side * s0i.hw * 0.60;
      ib.quad([x1, 0.60, s0i.z - 0.012], [x2, 0.60, s0i.z - 0.012], [x2, 0.70, s0i.z - 0.012], [x1, 0.70, s0i.z - 0.012],
        [0,0,0,0,0,0,0,0], C('#ffffff'));
      const y1 = side * sNi.hw * 0.93, y2 = side * sNi.hw * 0.60;
      ib.quad([y1, 0.60, sNi.z + 0.012], [y2, 0.60, sNi.z + 0.012], [y2, 0.70, sNi.z + 0.012], [y1, 0.70, sNi.z + 0.012],
        [0,0,0,0,0,0,0,0], C('#ffffff'));
      const m = new THREE.Mesh(ib.build(), indMat);
      m.visible = false;
      return m;
    };
    indL = makeInd(1);
    indR = makeInd(-1);
    group.add(indL);
    group.add(indR);
  }

  group.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
  return { group, body: bodyGroup, eye, wheels: wheelParts, rearMat, indL, indR, type: t, len: t.len, wid: t.wid, name: t.name };
}
