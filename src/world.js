import * as THREE from 'three';
import { Builder, C } from './build.js';
import {
  facadeTextures, shopAtlas, shopEmissive, asphaltTexture, asphaltRoughnessTexture, dayRoadTexture, pavementTexture, waterTexture,
  waterStreakTexture, farBankLightsTexture,
  streetSignTexture, billboardTexture, clockTexture, mulberry32, skyTexture, daySkyTexture
} from './tex.js';

export const ROADS = [-220, -110, 0, 110, 220];
export const ROAD_W = 18;
export const HALF = ROAD_W / 2;
export const CITY = 250;
export const CORNICHE_Z = -220;      // centre line of the Nile corniche road
export const WATER_Z = -268;         // where the promenade ends and the Nile starts
const BLOCK_GAP = 4;                 // sidewalk width

/* ------------------------------------------------------------------ */
export function buildWorld(scene, onProgress = () => {}){
  /* everything except the sky goes into one group, so the whole city can be
     repeated or moved as a unit (the endless road repeats it one tile back
     and one tile forward) */
  const root = new THREE.Group();
  scene.add(root);
  const colliders = [];
  const stops = [];
  const blockRects = [];

  const solid = new Builder();       // vertex-coloured, untextured
  const glow  = new Builder();       // lamp heads (unlit bright)
  const pave  = new Builder();       // pavement texture
  const road  = new Builder();       // asphalt texture
  const shop  = new Builder();       // shopfront atlas
  const facades = [0, 1, 2, 3, 4, 5].map(i => new Builder());
  const rnd = mulberry32(20261229);

  const addCol = (x0, x1, z0, z1) => colliders.push({ x0, x1, z0, z1 });

  /* ---------------- ground ---------------- */
  const gDepth = (CITY + 60) - WATER_Z;
  const groundGeo = new THREE.PlaneGeometry(1600, gDepth);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x77705f, roughness: 1.0, metalness: 0.0 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, WATER_Z + gDepth / 2);
  ground.receiveShadow = true;
  root.add(ground);

  /* ---------------- roads ---------------- */
  const roadLen = 2 * (CITY + 40);
  /* the two directions are laid 4 cm apart in height: at the junctions the
     two boxes used to share one plane and fight for it, which showed up as a
     paler rectangle of road exactly where a side street crossed */
  for (const x of ROADS){
    road.box(x, -0.02, -10, ROAD_W, 0.08, roadLen, [1, 1, 1], { su: 4, sv: 4 });
  }
  for (const z of ROADS){
    road.box(0, 0.0, z, roadLen, 0.08, ROAD_W, [1, 1, 1], { su: 4, sv: 4 });
  }

  /* lane dashes + crosswalks */
  const white = C('#a9a498');
  const yellow = C('#9a7c2e');
  for (const x of ROADS){
    for (let z = -CITY; z < CITY; z += 11){
      if (ROADS.some(r => Math.abs(z - r) < HALF + 5)) continue;
      solid.box(x, 0.06, z, 0.28, 0.02, 4.4, white);
    }
  }
  for (const z of ROADS){
    for (let x = -CITY; x < CITY; x += 11){
      if (ROADS.some(r => Math.abs(x - r) < HALF + 5)) continue;
      solid.box(x, 0.06, z, 4.4, 0.02, 0.28, white);
    }
  }
  for (const x of ROADS){
    for (const z of ROADS){
      for (let k = -4; k <= 4; k++){
        if (k === 0) continue;
        // crosswalks on all four sides
        solid.box(x + k * 1.7, 0.06, z - HALF - 2.6, 1.0, 0.02, 3.4, white);
        solid.box(x + k * 1.7, 0.06, z + HALF + 2.6, 1.0, 0.02, 3.4, white);
        solid.box(x - HALF - 2.6, 0.06, z + k * 1.7, 3.4, 0.02, 1.0, white);
        solid.box(x + HALF + 2.6, 0.06, z + k * 1.7, 3.4, 0.02, 1.0, white);
      }
      // no yellow centre hatch: from the low chase camera it fills the corner
      // of the screen as a flat yellow wedge that reads as a stray object
    }
  }

  /* ---------------- buildings ---------------- */
  const TINTS = ['#ffffff', '#f7f2e8', '#f2ece0', '#efe6d8', '#fbf7ef'];

  const AWNING = ['#c0392b', '#1f6b4a', '#2b4b8f', '#d4a017', '#7a2f6b', '#2f6f7a'];
  /* Street-level props in front of the shops: the things he would recognise
     from his own street. All plain boxes merged into the existing meshes, so
     no extra draw calls. */
  /* One prop per sign in the shop atlas, so the thing outside matches the
     name above it (a green cross only ever hangs over a صيدلية). Order is the
     order of SHOP_NAMES in tex.js. */
  const PROP_FOR_CELL = ['koshary', 'pharmacy', 'baqala', 'mobile', 'koshary', 'foul', null, 'barber'];
  const propSpots = [];
  function streetProp(kind, x, z, nx, nz){
    propSpots.push({ kind, x: x + nx * 1.2, z: z + nz * 1.2, nx, nz });
    const ax = nz !== 0 ? 1 : 0, az = nz !== 0 ? 0 : 1;
    const put = (aOff, y, dOff, alen, depth, h, col) => {
      solid.box(x + ax * aOff + nx * dOff, y + h / 2, z + az * aOff + nz * dOff,
        ax ? alen : depth, h, az ? alen : depth, C(col));
    };
    const lit = (aOff, y, dOff, alen, depth, h, col) => {
      glow.box(x + ax * aOff + nx * dOff, y + h / 2, z + az * aOff + nz * dOff,
        ax ? alen : depth, h, az ? alen : depth, C(col));
    };
    if (kind === 'koshary'){
      put(0, 0, 0.75, 1.9, 0.75, 0.95, '#8a5a2b');
      put(-0.55, 0.95, 0.75, 0.5, 0.5, 0.42, '#b9bec4');
      put(0.05, 0.95, 0.75, 0.5, 0.5, 0.42, '#a8aeb5');
      put(0.62, 0.95, 0.75, 0.34, 0.34, 0.2, '#d9d2c4');
      lit(0, 1.95, 0.78, 1.7, 0.06, 0.34, '#ffdca8');
    } else if (kind === 'foul'){
      put(0, 0, 0.8, 1.5, 0.7, 0.88, '#2f6f7a');
      put(0, 0.88, 0.8, 1.1, 0.55, 0.5, '#cfe8ea');
      lit(0, 0.95, 1.06, 1.0, 0.05, 0.36, '#ffe6b0');
      put(-1.15, 0, 0.7, 0.34, 0.34, 0.45, '#7a5230');
      put(1.15, 0, 0.7, 0.34, 0.34, 0.45, '#7a5230');
    } else if (kind === 'mobile'){
      put(0, 0, 0.7, 1.7, 0.45, 0.95, '#3a3f46');
      lit(0, 0.95, 0.62, 1.6, 0.3, 0.7, '#bfe0ff');
      put(-0.5, 1.65, 0.62, 0.16, 0.16, 0.3, '#20242a');
      put(0.0, 1.65, 0.62, 0.16, 0.16, 0.3, '#20242a');
      put(0.5, 1.65, 0.62, 0.16, 0.16, 0.3, '#20242a');
    } else if (kind === 'pharmacy'){
      /* the green cross, lit, above the door */
      lit(0, 3.10, 0.40, 0.30, 0.12, 1.30, '#22c55e');
      lit(0, 3.60, 0.40, 1.30, 0.12, 0.30, '#22c55e');
      put(0, 0, 0.65, 1.2, 0.4, 0.85, '#e8e6de');
    } else if (kind === 'baqala'){
      put(-0.7, 0, 0.75, 0.5, 0.42, 0.38, '#c98b3a');
      put(-0.15, 0, 0.75, 0.5, 0.42, 0.38, '#c98b3a');
      put(-0.7, 0.38, 0.75, 0.5, 0.42, 0.38, '#3a7d4f');
      put(0.55, 0, 0.75, 0.42, 0.42, 0.55, '#d8cfa8');
      lit(0, 1.9, 0.32, 1.4, 0.06, 0.3, '#ffe0a0');
    } else if (kind === 'barber'){
      put(0, 0, 0.5, 0.16, 0.16, 1.05, '#e8e6de');
      put(0, 1.05, 0.5, 0.16, 0.16, 0.35, '#c0392b');
      put(0, 1.40, 0.5, 0.16, 0.16, 0.35, '#f4f1ea');
      put(0, 1.75, 0.5, 0.16, 0.16, 0.35, '#2b4b8f');
      put(-0.9, 0, 0.7, 0.36, 0.36, 0.45, '#5c4632');
      put(0.9, 0, 0.7, 0.36, 0.36, 0.45, '#5c4632');
    }
  }
  function shopCell(i){
    return [ (i % 4) * 0.25, i < 4 ? 0.5 : 0.0, (i % 4) * 0.25 + 0.25, i < 4 ? 1.0 : 0.5 ];
  }
  function shopUnits(cx, cz, w, d, hasShops){
    const faces = [
      { axis: 'x', len: w, x: cx, z: cz + d / 2, nz: 1 },
      { axis: 'x', len: w, x: cx, z: cz - d / 2, nz: -1 },
      { axis: 'z', len: d, x: cx + w / 2, z: cz, nz: 0 },
      { axis: 'z', len: d, x: cx - w / 2, z: cz, nz: 0 }
    ];
    for (const f of faces){
      const n = Math.max(1, Math.round(f.len / 7));
      const unit = f.len / n;
      for (let i = 0; i < n; i++){
        const off = -f.len / 2 + unit * (i + 0.5);
        const px = f.axis === 'x' ? f.x + off : f.x + (f.x > cx ? 0.1 : -0.1);
        const pz = f.axis === 'x' ? f.z + f.nz * 0.1 : f.z + off;
        const bw = f.axis === 'x' ? unit : 0.2;
        const bd = f.axis === 'x' ? 0.2 : unit;
        if (hasShops){
          const cell = Math.floor(rnd() * 8);
          shop.box(px, 1.9, pz, bw, 3.8, bd, [1, 1, 1], { cell: shopCell(cell) });
          if (rnd() > 0.45){
            const ac = AWNING[Math.floor(rnd() * AWNING.length)];
            const ox = f.axis === 'x' ? px : f.x + (f.x > cx ? 0.9 : -0.9);
            const oz = f.axis === 'x' ? f.z + f.nz * 0.9 : pz;
            solid.box(ox, 3.62, oz, f.axis === 'x' ? unit * 0.92 : 1.7, 0.12, f.axis === 'x' ? 1.7 : unit * 0.92, C(ac));
          }
          if (rnd() > 0.72){
            const nx = f.axis === 'x' ? 0 : (f.x > cx ? 1 : -1);
            const nz = f.axis === 'x' ? f.nz : 0;
            const pk = PROP_FOR_CELL[cell];
            if (pk) streetProp(pk, px, pz, nx, nz);
          }
        } else {
          solid.box(px, 1.9, pz, f.axis === 'x' ? bw : 0.24, 3.8, f.axis === 'x' ? 0.24 : bd, C('#d9d2c2'));
        }
      }
    }
  }

  function building(cx, cz, w, d, floors, variant, shopRow){
    const h = floors * 3.0;
    const tint = C(TINTS[Math.floor(rnd() * TINTS.length) % TINTS.length]);
    const gb = facades[variant];
    // upper floors
    gb.box(cx, 3.9 + (h - 3.9) / 2, cz, w, h - 3.9, d, tint, { su: 3.4, sv: 3.0, topCol: C('#b9b2a2') });
    // ground floor: plain wall, then shop units in front of it
    solid.box(cx, 1.95, cz, w, 3.9, d, C('#cfc6b2'));
    shopUnits(cx, cz, w, d, !!shopRow);
    // roof parapet
    solid.box(cx, h + 0.35, cz, w + 0.3, 0.7, d + 0.3, C('#c6bfae'), { noTop: true });
    // roof clutter: water tanks + satellite dishes
    const tanks = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < tanks; i++){
      const tx = cx + (rnd() - 0.5) * (w - 2.4), tz = cz + (rnd() - 0.5) * (d - 2.4);
      solid.prism(tx, h + 0.7, tz, 0.55, 0.5, 1.1, 8, C('#d9d4c4'), 0, C('#c9c4b4'));
    }
    if (rnd() > 0.5){
      solid.box(cx + (rnd() - 0.5) * (w - 2), h + 1.2, cz + (rnd() - 0.5) * (d - 2), 0.9, 0.9, 0.12, C('#e6e2d6'));
    }
    // balconies on the street side
    if (rnd() > 0.35){
      const side = rnd() > 0.5 ? 1 : -1;
      const bx = cx + side * (w / 2 + 0.45);
      for (let f = 1; f < floors; f++){
        solid.box(bx, f * 3.0 + 1.0, cz, 0.9, 0.16, d * 0.72, C('#e2dccb'), { noTop: false });
        solid.box(bx + side * 0.4, f * 3.0 + 1.5, cz, 0.1, 0.9, d * 0.72, C('#8f8878'), { noTop: true });
      }
    }
    addCol(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
  }

  function fillBlock(x0, x1, z0, z1, opts = {}){
    const ix0 = x0 + BLOCK_GAP, ix1 = x1 - BLOCK_GAP, iz0 = z0 + BLOCK_GAP, iz1 = z1 - BLOCK_GAP;
    const W = ix1 - ix0, D = iz1 - iz0;
    // sidewalk slab
    pave.box((x0 + x1) / 2, 0.09, (z0 + z1) / 2, x1 - x0, 0.18, z1 - z0, [1, 1, 1], { su: 4, sv: 4 });
    // kerb
    solid.box((x0 + x1) / 2, 0.12, z0 + 0.15, x1 - x0, 0.24, 0.3, C('#cfc9bb'));
    solid.box((x0 + x1) / 2, 0.12, z1 - 0.15, x1 - x0, 0.24, 0.3, C('#cfc9bb'));
    solid.box(x0 + 0.15, 0.12, (z0 + z1) / 2, 0.3, 0.24, z1 - z0, C('#cfc9bb'));
    solid.box(x1 - 0.15, 0.12, (z0 + z1) / 2, 0.3, 0.24, z1 - z0, C('#cfc9bb'));
    blockRects.push({ x0, x1, z0, z1 });

    if (opts.kind === 'park'){
      solid.box((x0 + x1) / 2, 0.2, (z0 + z1) / 2, W, 0.06, D, C('#6f8f52'));
      for (let i = 0; i < 9; i++){
        palm(ix0 + 4 + rnd() * (W - 8), iz0 + 4 + rnd() * (D - 8));
      }
      // fountain
      solid.prism((x0 + x1) / 2, 0.2, (z0 + z1) / 2, 5, 5, 0.9, 12, C('#cfc9bb'), 0, C('#8fb6c4'));
      return;
    }
    if (opts.kind === 'mosque'){
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const cream = C('#efe7d2'), green = C('#1f6b4a');
      solid.box(cx, 5, cz, 26, 10, 20, cream);
      solid.box(cx, 10.4, cz, 26.6, 0.8, 20.6, C('#e0d6bd'), { noTop: true });
      // dome
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(7, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x2e7d5b, roughness: 0.45, metalness: 0.18, envMapIntensity: 0.7 })
      );
      dome.position.set(cx, 10.8, cz);
      dome.castShadow = true;
      root.add(dome);
      // minaret
      solid.box(cx + 15, 11, cz - 8, 3.4, 22, 3.4, cream);
      solid.box(cx + 15, 22.4, cz - 8, 5, 0.7, 5, C('#e0d6bd'));
      solid.box(cx + 15, 25.5, cz - 8, 2.6, 6, 2.6, cream);
      solid.prism(cx + 15, 28.6, cz - 8, 2.2, 0.2, 3.4, 8, green, 0, green);
      addCol(cx - 13, cx + 13, cz - 10, cz + 10);
      addCol(cx + 13.3, cx + 16.7, cz - 9.7, cz - 6.3);
      stops.push({ name: 'الجامع الكبير', x: cx, z: cz });
      return;
    }
    if (opts.kind === 'souq'){
      // low market buildings around a narrow lane
      building(ix0 + 14, iz0 + 14, 22, 22, 3, 2, { i: 1 });
      building(ix1 - 14, iz0 + 14, 22, 22, 3, 4, { i: 3 });
      building(ix0 + 14, iz1 - 14, 22, 22, 3, 1, { i: 5 });
      building(ix1 - 14, iz1 - 14, 22, 22, 3, 3, { i: 7 });
      // stalls down the middle
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const stallCols = ['#c0392b', '#1f6b4a', '#2b4b8f', '#d4a017', '#7a2f6b'];
      for (let i = -3; i <= 3; i++){
        for (const side of [-1, 1]){
          const sx = cx + side * 7 + (rnd() - 0.5) * 1.2;
          const sz = cz + i * 6.5;
          solid.box(sx, 0.9, sz, 2.6, 1.4, 3.0, C('#8b6b4a'));
          solid.box(sx, 1.85, sz, 3.4, 0.14, 3.8, C(stallCols[(i + 4) % stallCols.length]));
          addCol(sx - 1.7, sx + 1.7, sz - 1.9, sz + 1.9);
        }
      }
      stops.push({ name: 'السوق القديم', x: cx, z: cz - 12 });
      return;
    }

    // ordinary residential block: 2x2 buildings with gaps
    const cells = [
      [ix0, ix0 + W / 2 - 3, iz0, iz0 + D / 2 - 3],
      [ix0 + W / 2 + 3, ix1, iz0, iz0 + D / 2 - 3],
      [ix0, ix0 + W / 2 - 3, iz0 + D / 2 + 3, iz1],
      [ix0 + W / 2 + 3, ix1, iz0 + D / 2 + 3, iz1]
    ];
    for (const c of cells){
      const cw = c[1] - c[0], cd = c[3] - c[2];
      const w = cw * (0.72 + rnd() * 0.2), d = cd * (0.72 + rnd() * 0.2);
      const cx = c[0] + cw / 2 + (rnd() - 0.5) * 1.5;
      const cz = c[2] + cd / 2 + (rnd() - 0.5) * 1.5;
      const floors = 3 + Math.floor(rnd() * 5);
      building(cx, cz, w, d, floors, Math.floor(rnd() * 6), { i: Math.floor(rnd() * 8) });
    }
  }

  /* ---------------- palms, lights, furniture ---------------- */
  function leaf(bx, by, bz, ang, len, drop, width, col){
    const ex = bx + Math.cos(ang) * len, ez = bz + Math.sin(ang) * len, ey = by - drop;
    const px = Math.cos(ang + Math.PI / 2) * width, pz = Math.sin(ang + Math.PI / 2) * width;
    const a = [bx - px, by, bz - pz], b = [bx + px, by, bz + pz];
    const c = [ex + px * 0.25, ey, ez + pz * 0.25], d = [ex - px * 0.25, ey, ez - pz * 0.25];
    solid.quad(a, b, c, d, [0, 0, 0, 0, 0, 0, 0, 0], col);
    solid.quad(d, c, b, a, [0, 0, 0, 0, 0, 0, 0, 0], col);
  }
  function palm(x, z){
    const h = 6 + rnd() * 3;
    solid.prism(x, 0.15, z, 0.3, 0.18, h, 6, C('#8a7355'));
    const green = C('#3f7a3a'), green2 = C('#4f8f43');
    for (let i = 0; i < 8; i++){
      const ang = i / 8 * Math.PI * 2 + rnd() * 0.3;
      leaf(x, h + 0.15, z, ang, 3.0 + rnd() * 1.2, 1.0 + rnd() * 0.9, 0.42, i % 2 ? green : green2);
    }
    solid.prism(x, h + 0.1, z, 0.3, 0.12, 0.35, 6, C('#6b5a42'), 0, C('#6b5a42'));
    addCol(x - 0.35, x + 0.35, z - 0.35, z + 0.35);
  }
  function lamp(x, z, dir = 1){
    solid.box(x, 3.2, z, 0.16, 6.4, 0.16, C('#8d9299'));
    solid.box(x, 6.35, z + dir * 0.9, 0.14, 0.14, 1.8, C('#8d9299'));
    glow.box(x, 6.2, z + dir * 1.8, 0.7, 0.28, 0.4, C('#ffd9a0'));
    addCol(x - 0.2, x + 0.2, z - 0.2, z + 0.2);
  }
  function panel(tex, w, h, x, y, z, rotY, glow = 0.15){
    const mat = new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.55, metalness: 0.0,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: glow
    });
    const g = new THREE.PlaneGeometry(w, h);
    for (const flip of [0, Math.PI]){
      const m = new THREE.Mesh(g, mat);
      m.position.set(x + Math.sin(rotY + flip) * 0.03, y, z + Math.cos(rotY + flip) * 0.03);
      m.rotation.y = rotY + flip;
      root.add(m);
    }
  }
  function sign(x, z, name, rotY = 0){
    panel(streetSignTexture(name), 3.4, 0.85, x, 3.2, z, rotY);
    solid.box(x, 1.6, z, 0.14, 3.2, 0.14, C('#8d9299'));
  }
  function billboard(x, z, title, sub, rotY){
    panel(billboardTexture(title, sub), 12, 6, x, 9, z, rotY, 0.5);
    solid.box(x, 4.5, z, 0.6, 9, 0.6, C('#6f7378'));
  }

  /* ---------------- blocks ---------------- */
  const specials = { '1,1': 'mosque', '2,2': 'souq', '3,2': 'park' };
  for (let i = 0; i < 4; i++){
    for (let j = 0; j < 4; j++){
      const x0 = ROADS[i] + HALF, x1 = ROADS[i + 1] - HALF;
      const z0 = ROADS[j] + HALF, z1 = ROADS[j + 1] - HALF;
      fillBlock(x0, x1, z0, z1, { kind: specials[`${i},${j}`] });
    }
  }
  // south edge row (beyond the last road)
  for (let i = 0; i < 4; i++){
    const x0 = ROADS[i] + HALF, x1 = ROADS[i + 1] - HALF;
    fillBlock(x0, x1, ROADS[3] + HALF, CITY, {});
  }
  // outer walls of buildings so the city feels closed
  for (const sgn of [-1, 1]){
    for (let k = -5; k <= 5; k++){
      const z = k * 48;
      const hh = 12 + rnd() * 12;
      const tint = C(TINTS[Math.floor(rnd() * TINTS.length) % TINTS.length]);
      facades[Math.floor(rnd() * 6)].box(sgn * (CITY + 16), hh / 2, z, 22, hh, 34, tint, { su: 3.4, sv: 3, topCol: C('#b9b2a2') });
      solid.box(sgn * (CITY + 16), hh + 0.3, z, 22.4, 0.6, 34.4, C('#c6bfae'), { noTop: true });
    }
  }

  /* ---------------- Nile corniche ---------------- */
  // promenade
  pave.box(0, 0.1, (CORNICHE_Z - HALF + WATER_Z) / 2, 2 * (CITY + 40), 0.2, Math.abs(WATER_Z - (CORNICHE_Z - HALF)), [1, 1, 1], { su: 4, sv: 4 });
  // kerb along the road
  solid.box(0, 0.12, CORNICHE_Z - HALF - 0.15, 2 * (CITY + 40), 0.24, 0.3, C('#cfc9bb'));
  // railing at the water
  const railZ = WATER_Z + 1.4;
  solid.box(0, 0.35, railZ + 0.3, 2 * (CITY + 40), 0.7, 0.6, C('#d3cdbe'));
  for (let x = -CITY - 30; x <= CITY + 30; x += 5){
    solid.box(x, 1.0, railZ, 0.14, 1.3, 0.14, C('#4f5a54'));
  }
  solid.box(0, 1.6, railZ, 2 * (CITY + 40), 0.14, 0.14, C('#4f5a54'));
  solid.box(0, 1.15, railZ, 2 * (CITY + 40), 0.09, 0.09, C('#4f5a54'));
  // stone edge
  solid.box(0, 0.3, WATER_Z + 0.6, 2 * (CITY + 40), 0.9, 1.4, C('#a8a396'));

  // palms + lamps + benches along the corniche
  for (let x = -CITY - 20; x <= CITY + 20; x += 22){
    palm(x + 3, CORNICHE_Z - HALF - 7);
    lamp(x - 6, CORNICHE_Z - HALF - 3.2, 1);
    if ((x / 22) % 3 === 0){
      solid.box(x + 10, 0.6, CORNICHE_Z - HALF - 10, 2.2, 0.14, 0.6, C('#7a5f42'));
      solid.box(x + 10, 0.35, CORNICHE_Z - HALF - 10, 2.0, 0.5, 0.14, C('#5e4832'));
    }
  }
  // kiosks
  for (const x of [-150, 40, 180]){
    solid.box(x, 1.3, CORNICHE_Z - HALF - 12, 3.2, 2.6, 3.2, C('#e8e2d0'));
    solid.box(x, 2.75, CORNICHE_Z - HALF - 12, 4.0, 0.2, 4.0, C('#c0392b'));
    addCol(x - 2, x + 2, CORNICHE_Z - HALF - 14, CORNICHE_Z - HALF - 10);
  }

  /* ---------------- clock tower (برج الساعة) ---------------- */
  const TWX = -60, TWZ = CORNICHE_Z - HALF - 26;
  let clockTexOut = null;
  (function clockTower(){
    const stone = C('#e8dfc8'), stone2 = C('#d8cdb0'), trim = C('#c9bda0'), dark = C('#3a3f46');
    // plinth
    solid.box(TWX, 0.5, TWZ, 16, 1.0, 16, C('#c8c2b2'));
    solid.box(TWX, 1.4, TWZ, 13, 0.8, 13, stone2);
    // base storey with arch
    solid.box(TWX, 4.2, TWZ, 10, 4.8, 10, stone);
    solid.box(TWX, 2.6, TWZ + 5.02, 3.4, 3.4, 0.12, dark);
    solid.box(TWX, 2.6, TWZ - 5.02, 3.4, 3.4, 0.12, dark);
    solid.box(TWX + 5.02, 2.6, TWZ, 0.12, 3.4, 3.4, dark);
    solid.box(TWX - 5.02, 2.6, TWZ, 0.12, 3.4, 3.4, dark);
    solid.box(TWX, 6.9, TWZ, 11, 0.6, 11, trim);
    // shaft with window slots
    solid.box(TWX, 11.0, TWZ, 7.2, 7.6, 7.2, stone);
    for (const sgn of [1, -1]){
      solid.box(TWX, 11.2, TWZ + sgn * 3.62, 1.6, 3.2, 0.1, dark);
      solid.box(TWX + sgn * 3.62, 11.2, TWZ, 0.1, 3.2, 1.6, dark);
    }
    solid.box(TWX, 15.1, TWZ, 8.4, 0.7, 8.4, trim);
    // clock storey
    solid.box(TWX, 19.2, TWZ, 6.4, 7.4, 6.4, stone);
    solid.box(TWX, 16.2, TWZ, 7.6, 0.5, 7.6, stone2);
    solid.box(TWX, 23.1, TWZ, 7.2, 0.6, 7.2, trim);
    solid.box(TWX, 23.9, TWZ, 5.4, 1.0, 5.4, stone2);
    // green dome + spire
    solid.prism(TWX, 24.4, TWZ, 3.6, 0.6, 3.6, 12, C('#1f6b4a'), 0, C('#1f6b4a'));
    solid.prism(TWX, 27.9, TWZ, 0.35, 0.05, 2.6, 6, C('#d4af37'), 0, C('#d4af37'));
    // clock faces
    const ct = clockTexture();
    clockTexOut = ct;
    const cm = new THREE.MeshStandardMaterial({
      map: ct, roughness: 0.4, metalness: 0.0,
      emissive: 0xffffff, emissiveMap: ct, emissiveIntensity: 0.8
    });
    for (let k = 0; k < 4; k++){
      const f = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), cm);
      const a = k * Math.PI / 2;
      f.position.set(TWX + Math.sin(a) * 3.24, 19.6, TWZ + Math.cos(a) * 3.24);
      f.rotation.y = a;
      root.add(f);
    }
    addCol(TWX - 8, TWX + 8, TWZ - 8, TWZ + 8);
    stops.push({ name: 'برج الساعة', x: TWX, z: TWZ });
    billboard(TWX + 34, TWZ + 6, 'المنصورة', 'عاصمة الدقهلية', -Math.PI / 2);
  })();

  /* ---------------- university gate ---------------- */
  (function uni(){
    const x = 170, z = 170;
    solid.box(x, 5, z, 40, 10, 12, C('#e3d9c2'), { su: 3.4, sv: 3 });
    solid.box(x, 11.5, z, 44, 1.6, 14, C('#c9bda2'));
    const tex = billboardTexture('جامعة المنصورة', 'Mansoura University');
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 8), new THREE.MeshStandardMaterial({
      map: tex, roughness: 0.55, metalness: 0.0,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.5
    }));
    m.position.set(x, 7, z + 6.2);
    root.add(m);
    addCol(x - 20, x + 20, z - 6, z + 6);
    stops.push({ name: 'جامعة المنصورة', x, z: z + 10 });
  })();

  /* ---------------- Nile ---------------- */
  /* dark water with a thin additive sheet of city-light streaks over it; the
     streaks are what makes it read as a river at night instead of a slab */
  const waterGeo = new THREE.PlaneGeometry(1600, 330, 1, 1);
  const waterTex = waterTexture();
  const waterMat = new THREE.MeshStandardMaterial({
    map: waterTex, color: 0x11242e, roughness: 0.34, metalness: 0.0, envMapIntensity: 0.45
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, -0.12, WATER_Z - 165);
  root.add(water);

  const waterStreakTex = waterStreakTexture();
  const streaks = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 330),
    new THREE.MeshBasicMaterial({
      map: waterStreakTex, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, opacity: 1.0
    })
  );
  streaks.rotation.x = -Math.PI / 2;
  streaks.position.set(0, 0.02, WATER_Z - 165);
  streaks.renderOrder = 1;
  root.add(streaks);

  // far bank, with the city's lights strung along it
  solid.box(0, 1.5, WATER_Z - 330, 1600, 3, 90, C('#8d8a78'));
  const bankLights = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 30),
    new THREE.MeshBasicMaterial({
      map: farBankLightsTexture(), transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false
    })
  );
  bankLights.position.set(0, 12, WATER_Z - 336);
  bankLights.renderOrder = 1;
  root.add(bankLights);
  for (let i = 0; i < 30; i++){
    const bx = -750 + i * 52 + rnd() * 20;
    solid.box(bx, 10 + rnd() * 18, WATER_Z - 350 - rnd() * 50, 26 + rnd() * 26, 18 + rnd() * 30, 26, C('#9b968a'));
  }

  // feluccas
  const feluccas = [];
  for (let i = 0; i < 5; i++){
    const g = new THREE.Group();
    const fb = new Builder();
    fb.box(0, 0.6, 0, 8, 1.2, 2.6, C('#e8e2d2'));
    fb.box(0, 1.2, 0, 6.4, 0.4, 2.2, C('#c9c2ae'));
    fb.box(0, 6, 0, 0.25, 11, 0.25, C('#8a7355'));
    // sail
    fb.tri([0, 6.2, 0.1], [0, 11.4, 0.1], [3.4, 6.2, 0.1], [0, 0, 0, 0, 0, 0], C('#f4efe2'));
    fb.tri([0, 6.2, -0.1], [3.4, 6.2, -0.1], [0, 11.4, -0.1], [0, 0, 0, 0, 0, 0], C('#f4efe2'));
    const m = new THREE.Mesh(fb.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.0, side: THREE.DoubleSide }));
    g.add(m);
    g.position.set(-400 + i * 180 + rnd() * 40, 0, WATER_Z - 40 - rnd() * 90);
    g.rotation.y = rnd() * 6.28;
    root.add(g);
    feluccas.push({ g, phase: rnd() * 6.28, x0: g.position.x, z0: g.position.z });
  }

  /* ---------------- street signs ---------------- */
  const names = ['شارع الجمهورية', 'شارع الثورة', 'شارع الجيش', 'كورنيش النيل', 'شارع بورسعيد', 'شارع الجلاء'];
  let ni = 0;
  for (const x of [-110, 0, 110]){
    for (const z of [-110, 0, 110]){
      sign(x + 11, z + 11, names[ni++ % names.length], 0);
    }
  }
  sign(-20, CORNICHE_Z - HALF - 2, 'كورنيش النيل', 0);

  /* ---------------- sky ---------------- */
  const skyGeo = new THREE.SphereGeometry(900, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({ map: daySkyTexture(), side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  /* ---------------- finalise meshes ---------------- */
  /* matte plaster/concrete for everything vertex-coloured and untextured */
  const solidMat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.25
  });
  /* pavement: slightly damp, so a soft sheen rather than a mirror */
  const paveMat  = new THREE.MeshStandardMaterial({
    map: pavementTexture(), color: 0xc9c9c2, vertexColors: true, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.2
  });
  /* day asphalt: flat even grey, fine grain only, matte, almost no sky
     reflection - a clean road reads better in sunlight than a varied one. */
  const roadMat  = new THREE.MeshStandardMaterial({
    map: dayRoadTexture(), color: 0xffffff,
    vertexColors: true, roughness: 0.95, metalness: 0.0, envMapIntensity: 0.15
  });
  /* shopfronts: lit signs and open interiors glow via the emissive twin */
  const shopMat  = new THREE.MeshStandardMaterial({
    map: shopAtlas(), emissiveMap: shopEmissive(), emissive: 0xffffff, emissiveIntensity: 0.9,
    vertexColors: true, roughness: 0.5, metalness: 0.05, envMapIntensity: 0.45
  });
  const facadeMats = facades.map((_, i) => {
    const ft = facadeTextures(i, 100 + i * 13);
    return new THREE.MeshStandardMaterial({
      map: ft.map, emissiveMap: ft.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.75,
      vertexColors: true, roughness: 0.92, metalness: 0.0, envMapIntensity: 0.3
    });
  });

  const add = (b, mat, cast = false, receive = false) => {
    if (!b.empty){
      const m = new THREE.Mesh(b.build(), mat);
      m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = receive;
      root.add(m); return m;
    }
    return null;
  };
  add(glow, new THREE.MeshBasicMaterial({ vertexColors: true }));
  add(solid, solidMat, true, true);
  add(pave, paveMat, false, true);
  add(road, roadMat, false, true);
  add(shop, shopMat, true, true);
  facades.forEach((b, i) => add(b, facadeMats[i], true, true));

  /* bounds */
  const bounds = { x0: -CITY - 6, x1: CITY + 6, z0: WATER_Z + 2.2, z1: CITY + 6 };

  onProgress(1);
  return { group: root, colliders, stops, blockRects, water, waterTex, waterStreakTex, clockTex: clockTexOut, feluccas, propSpots, bounds };
}
