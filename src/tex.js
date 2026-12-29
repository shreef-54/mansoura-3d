import * as THREE from 'three';

/* ---------- helpers ---------- */
export function mulberry32(a){
  return function(){
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
export function pick(r, arr){ return arr[Math.floor(r() * arr.length) % arr.length]; }

function cv(w, h){
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}
function mkTex(canvas, rx = 1, ry = 1){
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const AR_FONT = '"Noto Sans Arabic","Segoe UI",Tahoma,Arial,sans-serif';

/* ---------- sky ----------
   Night sky painted for the sphere (and reused as the PMREM environment):
   canvas middle = horizon. Dark blue-black zenith, warm city glow hugging
   the horizon, seeded stars fading toward the horizon, one moon. */
/* daylight sky: bright blue zenith, pale hazy horizon, a warm sun disc low on
   one side, soft cloud bands. Drawn once and used both as the dome and as the
   PMREM source, so reflections and sky agree. */
export function daySkyTexture(){
  const W = 2048, H = 1024;
  const c = cv(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, '#1d63c4');
  g.addColorStop(0.30, '#3f8ada');
  g.addColorStop(0.46, '#8fbde8');
  g.addColorStop(0.52, '#d6e6f2');
  g.addColorStop(0.58, '#c9d6dc');
  g.addColorStop(0.72, '#9aa6ad');
  g.addColorStop(1.00, '#6f7a82');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // sun low over the Nile side: a hot core and a wide halo
  const sx = W * 0.30, sy = H * 0.40;
  const halo = x.createRadialGradient(sx, sy, 10, sx, sy, 520);
  halo.addColorStop(0, 'rgba(255,250,235,.95)');
  halo.addColorStop(0.10, 'rgba(255,246,222,.55)');
  halo.addColorStop(0.45, 'rgba(255,238,205,.16)');
  halo.addColorStop(1, 'rgba(255,235,200,0)');
  x.fillStyle = halo; x.fillRect(0, 0, W, H);
  x.beginPath(); x.arc(sx, sy, 26, 0, Math.PI * 2);
  x.fillStyle = 'rgba(255,252,244,.98)'; x.fill();

  // soft cumulus bands near the horizon
  const r = mulberry32(7);
  for (let i = 0; i < 26; i++){
    const bx = r() * W, by = H * (0.40 + r() * 0.13), br = 60 + r() * 170;
    const rg = x.createRadialGradient(bx, by, 4, bx, by, br);
    rg.addColorStop(0, `rgba(255,255,255,${0.30 + r() * 0.25})`);
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    x.save(); x.translate(bx, by); x.scale(1, 0.34); x.translate(-bx, -by);
    x.fillStyle = rg; x.fillRect(bx - br, by - br, br * 2, br * 2);
    x.restore();
  }
  return mkTex(c, 1, 1);
}

export function skyTexture(){
  const W = 2048, H = 1024;
  const c = cv(W, H), x = c.getContext('2d');
  const r = mulberry32(99);

  // base gradient: zenith (top) -> horizon (middle) -> nadir (bottom)
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0.00, '#020409');
  g.addColorStop(0.30, '#060c19');
  g.addColorStop(0.42, '#0b1526');
  g.addColorStop(0.48, '#16243a');
  g.addColorStop(0.52, '#241c14');
  g.addColorStop(0.57, '#141210');
  g.addColorStop(0.66, '#0a0c10');
  g.addColorStop(1.00, '#040508');
  x.fillStyle = g; x.fillRect(0, 0, W, H);

  // warm city glow band around the horizon
  const glow = x.createLinearGradient(0, H * 0.42, 0, H * 0.60);
  glow.addColorStop(0.00, 'rgba(255,166,88,0)');
  glow.addColorStop(0.46, 'rgba(214,144,74,.24)');
  glow.addColorStop(0.55, 'rgba(190,124,60,.20)');
  glow.addColorStop(0.75, 'rgba(150,98,48,.08)');
  glow.addColorStop(1.00, 'rgba(120,80,40,0)');
  x.fillStyle = glow; x.fillRect(0, H * 0.42, W, H * 0.18);

  // stronger glow pockets over the denser city sectors (drawn wrapped)
  for (const [bx, bs] of [[280, 0.50], [800, 0.80], [1320, 0.42], [1810, 0.68]]){
    for (const off of [-W, 0, W]){
      const rg = x.createRadialGradient(bx + off, H * 0.52, 8, bx + off, H * 0.52, 380);
      rg.addColorStop(0, `rgba(232,158,78,${0.30 * bs})`);
      rg.addColorStop(1, 'rgba(232,158,78,0)');
      x.save();
      x.translate(bx + off, H * 0.52); x.scale(1, 0.22); x.translate(-(bx + off), -H * 0.52);
      x.fillStyle = rg; x.fillRect(bx + off - 380, H * 0.52 - 380, 760, 760);
      x.restore();
    }
  }

  // faint milky-way smudge, high up
  for (const [mx, my, mr] of [[600, 180, 300], [860, 260, 240], [360, 120, 220]]){
    const mg = x.createRadialGradient(mx, my, 2, mx, my, mr);
    mg.addColorStop(0, 'rgba(180,200,235,.055)');
    mg.addColorStop(1, 'rgba(180,200,235,0)');
    x.fillStyle = mg; x.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  }

  // stars: dense and bright near the zenith, fading out at the horizon
  for (let i = 0; i < 1400; i++){
    const sx = r() * W;
    const sy = Math.pow(r(), 1.4) * H * 0.52;
    const fade = Math.max(0, 1 - sy / (H * 0.52));
    const bright = (0.25 + r() * 0.75) * (0.30 + 0.70 * fade);
    if (bright < 0.05) continue;
    const warmStar = r() > 0.88;
    const blueStar = !warmStar && r() > 0.62;
    x.fillStyle = warmStar ? `rgba(255,233,196,${bright})` : (blueStar ? `rgba(207,224,255,${bright})` : `rgba(255,255,255,${bright})`);
    const s = r() > 0.94 ? 2.2 : 1.4;
    for (const off of [-W, 0, W]){
      if (off !== 0 && sx > 8 && sx < W - 8) continue;
      x.beginPath(); x.arc(sx + off, sy, s / 2, 0, 7); x.fill();
    }
  }

  // moon (drawn wrapped): halo, disc, faint maria
  const mx = 1480, my = 356;
  for (const off of [0]){
    const halo = x.createRadialGradient(mx + off, my, 12, mx + off, my, 190);
    halo.addColorStop(0, 'rgba(190,214,244,.22)');
    halo.addColorStop(1, 'rgba(190,214,244,0)');
    x.fillStyle = halo; x.fillRect(mx + off - 190, my - 190, 380, 380);
    x.fillStyle = '#e9eff6';
    x.beginPath(); x.arc(mx + off, my, 30, 0, 7); x.fill();
    x.fillStyle = 'rgba(150,168,190,.28)';
    for (const [cx2, cy2, cr] of [[-10, -6, 8], [8, 10, 6], [12, -12, 5], [-4, 14, 4]]){
      x.beginPath(); x.arc(mx + off + cx2, my + cy2, cr, 0, 7); x.fill();
    }
    const shade = x.createLinearGradient(mx + off - 30, my, mx + off + 30, my);
    shade.addColorStop(0, 'rgba(120,140,170,.20)');
    shade.addColorStop(0.5, 'rgba(120,140,170,0)');
    shade.addColorStop(1, 'rgba(120,140,170,.12)');
    x.fillStyle = shade;
    x.beginPath(); x.arc(mx + off, my, 30, 0, 7); x.fill();
  }
  return mkTex(c, 1, 1);
}

/* ---------- asphalt ---------- */
export function asphaltTexture(){
  const c = cv(256, 256), x = c.getContext('2d');
  x.fillStyle = '#484b50'; x.fillRect(0, 0, 256, 256);
  const r = mulberry32(7);
  for (let i = 0; i < 5200; i++){
    const g = 54 + Math.floor(r() * 46);
    x.fillStyle = `rgba(${g},${g + 2},${g + 5},${0.25 + r() * 0.5})`;
    x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  // patches / repairs
  for (let i = 0; i < 7; i++){
    x.fillStyle = `rgba(58,60,64,${0.10 + r() * 0.10})`;
    x.beginPath();
    x.ellipse(r() * 256, r() * 256, 8 + r() * 22, 6 + r() * 16, r() * 3, 0, 7);
    x.fill();
  }
  // damp patches: darker where the asphalt stays wet
  for (let i = 0; i < 10; i++){
    x.fillStyle = `rgba(17,19,23,${0.16 + r() * 0.18})`;
    x.beginPath();
    x.ellipse(r() * 256, r() * 256, 14 + r() * 30, 10 + r() * 20, r() * 3, 0, 7);
    x.fill();
  }
  return mkTex(c, 1, 1);
}

/* Daytime road surface: one flat even grey with only fine grain. The wet
   texture's damp patches and repairs read as oil stains in daylight, so the
   day version carries no large-scale variation at all - the lane markings
   and the kerb do the work instead. Grain is fine enough (tiled at 4 m) that
   it reads as tarmac, not dirt. */
export function dayRoadTexture(){
  const c = cv(512, 512), x = c.getContext('2d');
  x.fillStyle = '#6d7075'; x.fillRect(0, 0, 512, 512);
  const r = mulberry32(41);
  for (let i = 0; i < 26000; i++){
    const g = 96 + Math.floor(r() * 30);
    x.fillStyle = `rgba(${g},${g + 1},${g + 4},${0.10 + r() * 0.22})`;
    x.fillRect(r() * 512, r() * 512, 1 + r() * 1.6, 1 + r() * 1.6);
  }
  for (let i = 0; i < 5000; i++){
    const g = 88 + Math.floor(r() * 20);
    x.fillStyle = `rgba(${g},${g + 1},${g + 3},${0.10 + r() * 0.16})`;
    x.fillRect(r() * 512, r() * 512, 1, 1);
  }
  return mkTex(c, 1, 1);
}

/* Roughness variation for the wet road: mostly rough (light grey), with
   smooth dark patches where water sits, so the sky reflection breaks up
   and pools instead of looking like a uniform mirror. Stored linear
   (NoColorSpace) — roughness maps are not sRGB. */
export function asphaltRoughnessTexture(){
  const c = cv(256, 256), x = c.getContext('2d');
  const r = mulberry32(31);
  x.fillStyle = '#cfcfcf'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3000; i++){
    const g = 150 + Math.floor(r() * 85);
    x.fillStyle = `rgba(${g},${g},${g},${0.18 + r() * 0.3})`;
    x.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2);
  }
  for (let i = 0; i < 9; i++){
    const px = r() * 256, py = r() * 256, pr = 16 + r() * 30;
    x.save();
    x.translate(px, py); x.scale(1, 0.55 + r() * 0.3); x.rotate(r() * 3);
    const g = x.createRadialGradient(0, 0, 2, 0, 0, pr);
    g.addColorStop(0, 'rgba(46,46,46,.92)');
    g.addColorStop(0.65, 'rgba(70,70,70,.55)');
    g.addColorStop(1, 'rgba(90,90,90,0)');
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, pr, 0, 7); x.fill();
    x.restore();
  }
  const t = mkTex(c, 1, 1);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/* ---------- pavement ---------- */
export function pavementTexture(){
  const c = cv(128, 128), x = c.getContext('2d');
  x.fillStyle = '#b8b2a4'; x.fillRect(0, 0, 128, 128);
  const r = mulberry32(11);
  x.strokeStyle = 'rgba(90,86,78,.35)'; x.lineWidth = 2;
  for (let i = 0; i <= 4; i++){
    x.beginPath(); x.moveTo(i * 32, 0); x.lineTo(i * 32, 128); x.stroke();
    x.beginPath(); x.moveTo(0, i * 32); x.lineTo(128, i * 32); x.stroke();
  }
  for (let i = 0; i < 700; i++){
    x.fillStyle = `rgba(120,114,104,${r() * 0.25})`;
    x.fillRect(r() * 128, r() * 128, 2, 2);
  }
  return mkTex(c, 1, 1);
}

/* ---------- water ---------- */
export function waterTexture(){
  const c = cv(256, 256), x = c.getContext('2d');
  x.fillStyle = '#10384e'; x.fillRect(0, 0, 256, 256);
  const r = mulberry32(23);
  for (let i = 0; i < 900; i++){
    const w = 6 + r() * 40;
    x.fillStyle = `rgba(${40 + r() * 50},${90 + r() * 60},${120 + r() * 50},${0.05 + r() * 0.14})`;
    x.fillRect(r() * 256, r() * 256, w, 1 + r() * 2);
  }
  for (let i = 0; i < 260; i++){
    x.fillStyle = `rgba(200,225,245,${0.03 + r() * 0.09})`;
    x.fillRect(r() * 256, r() * 256, 2 + r() * 9, 1);
  }
  return mkTex(c, 26, 26);
}

/* Warm city-light streaks for the Nile: one non-repeating sheet laid over the
   water with additive blending, so only the lit streaks show and the black
   stays invisible. Scrolling it slowly is what makes the river look alive. */
export function waterStreakTexture(){
  const c = cv(512, 512), x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 512, 512);
  const r = mulberry32(77);
  x.globalCompositeOperation = 'lighter';
  /* broad warm glow of the city on the far side of the river */
  const bank = x.createLinearGradient(0, 0, 0, 190);
  bank.addColorStop(0, 'rgba(255,190,120,0.55)');
  bank.addColorStop(0.35, 'rgba(255,170,110,0.20)');
  bank.addColorStop(1, 'rgba(255,160,100,0)');
  x.fillStyle = bank;
  x.fillRect(0, 0, 512, 190);
  for (let i = 0; i < 220; i++){
    const cx = r() * 512;
    const w = 1.5 + r() * 5;
    const len = 40 + r() * 230;
    const warm = r() > 0.34;
    const col = warm
      ? `rgba(255,${Math.round(180 + r() * 50)},${Math.round(90 + r() * 60)},`
      : `rgba(${Math.round(170 + r() * 40)},${Math.round(210 + r() * 40)},255,`;
    const g = x.createLinearGradient(cx, 0, cx, len);
    g.addColorStop(0, col + (0.5 + r() * 0.45).toFixed(2) + ')');
    g.addColorStop(0.45, col + (0.16 + r() * 0.2).toFixed(2) + ')');
    g.addColorStop(1, col + '0)');
    x.fillStyle = g;
    x.fillRect(cx, 0, w, len);
    for (let k = 0; k < 7; k++){
      const yy = r() * len;
      x.fillStyle = col + (0.05 + r() * 0.13).toFixed(2) + ')';
      x.fillRect(cx - 1, yy, w + 2, 1 + r() * 1.6);
    }
  }
  return mkTex(c, 1, 1);
}

/* Distant lights on the far bank: what makes the river read as a river at
   night. One additive strip, black everywhere except the lights. */
export function farBankLightsTexture(){
  const c = cv(1024, 128), x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 128);
  const r = mulberry32(991);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 520; i++){
    const cx = r() * 1024;
    const cy = 128 - Math.pow(r(), 1.7) * 92;
    const s = 0.8 + r() * 2.2;
    const warm = r();
    const col = warm > 0.25 ? '255,' + Math.round(200 + r() * 45) + ',' + Math.round(140 + r() * 60)
                            : '190,225,255';
    x.fillStyle = `rgba(${col},${(0.35 + r() * 0.6).toFixed(2)})`;
    x.fillRect(cx, cy, s, s);
    if (r() > 0.86){
      x.fillStyle = `rgba(${col},0.18)`;
      x.fillRect(cx, cy - 14 - r() * 22, 1, 16 + r() * 22);
    }
  }
  return mkTex(c, 1, 1);
}

/* ---------- building facade (one tile = one floor, ~3.2m x 3.0m) ---------- */
const FACADE_PALETTES = [
  { wall: '#e7dcc2', trim: '#cfc3a6', glass: '#5d7183', shut: '#8f6f4e' },
  { wall: '#dcc9a6', trim: '#c2ae8a', glass: '#54697c', shut: '#7d5f45' },
  { wall: '#cfae90', trim: '#b8977a', glass: '#4f6274', shut: '#6f5340' },
  { wall: '#c9c6bd', trim: '#aeaba2', glass: '#5a6b7a', shut: '#6b6a64' },
  { wall: '#e9d9b0', trim: '#d2c094', glass: '#607689', shut: '#8a6a48' },
  { wall: '#c2b7a4', trim: '#a89d8a', glass: '#556878', shut: '#6d5744' }
];

/* Draws the facade colour map and its emissive map together: the emissive
   canvas is black except for the lit windows, which glow warm (or cool for
   the odd TV-lit room). Some windows are drawn lit on the colour map too. */
export function facadeTextures(variant, seed){
  const p = FACADE_PALETTES[variant % FACADE_PALETTES.length];
  const r = mulberry32(seed);
  const c = cv(256, 256), x = c.getContext('2d');
  const ce = cv(256, 256), xe = ce.getContext('2d');
  xe.fillStyle = '#000'; xe.fillRect(0, 0, 256, 256);

  x.fillStyle = p.wall; x.fillRect(0, 0, 256, 256);
  // grime
  for (let i = 0; i < 500; i++){
    x.fillStyle = `rgba(120,110,95,${r() * 0.07})`;
    x.fillRect(r() * 256, r() * 256, 2 + r() * 12, 2 + r() * 12);
  }
  // floor slab line at the bottom
  x.fillStyle = 'rgba(255,255,255,.22)'; x.fillRect(0, 246, 256, 10);
  x.fillStyle = 'rgba(60,52,40,.22)'; x.fillRect(0, 240, 256, 6);

  // balcony band
  const hasBalcony = r() > 0.32;
  if (hasBalcony){
    x.fillStyle = 'rgba(0,0,0,.10)'; x.fillRect(0, 196, 256, 10);
    x.fillStyle = p.trim; x.fillRect(0, 204, 256, 12);
    x.strokeStyle = 'rgba(30,30,30,.45)'; x.lineWidth = 3;
    for (let i = 6; i < 256; i += 13){
      x.beginPath(); x.moveTo(i, 206); x.lineTo(i, 240); x.stroke();
    }
    x.fillStyle = 'rgba(0,0,0,.16)'; x.fillRect(0, 236, 256, 12);
  }

  // two windows
  const winY = hasBalcony ? 46 : 62;
  const winH = hasBalcony ? 140 : 150;
  const WARM_MAP = ['#c98536', '#eda94f', '#ffc978'];
  const WARM_EMI = ['#7a4a15', '#c08a34', '#eabd76'];
  const COOL_MAP = ['#7d99ad', '#a9c6d8', '#d9edf7'];
  const COOL_EMI = ['#2a4256', '#557b94', '#93b8cc'];
  for (let k = 0; k < 2; k++){
    const wx = k === 0 ? 26 : 148;
    const ww = 82;
    x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(wx - 3, winY - 3, ww + 6, winH + 6);
    x.fillStyle = '#f2ede2'; x.fillRect(wx - 2, winY - 2, ww + 4, winH + 4);
    const litRoll = r();
    const lit = litRoll > 0.78;
    if (lit){
      const tier = r() < 0.55 ? 0 : (r() < 0.85 ? 1 : 2);
      const warm = r() > 0.22;
      const cols = warm ? WARM_MAP : COOL_MAP;
      const g = x.createLinearGradient(wx, winY, wx + ww, winY + winH);
      g.addColorStop(0, cols[tier]); g.addColorStop(0.5, cols[2]); g.addColorStop(1, cols[tier]);
      x.fillStyle = g; x.fillRect(wx, winY, ww, winH);
      const ec = warm ? WARM_EMI : COOL_EMI;
      const eg = xe.createLinearGradient(wx, winY, wx + ww, winY + winH);
      eg.addColorStop(0, ec[tier]); eg.addColorStop(0.5, ec[2]); eg.addColorStop(1, ec[tier]);
      xe.fillStyle = eg; xe.fillRect(wx, winY, ww, winH);
    } else {
      const g = x.createLinearGradient(wx, winY, wx + ww, winY + winH);
      g.addColorStop(0, p.glass); g.addColorStop(0.5, '#33414f'); g.addColorStop(1, p.glass);
      x.fillStyle = g; x.fillRect(wx, winY, ww, winH);
    }
    // mullion
    x.fillStyle = 'rgba(240,235,225,.75)';
    x.fillRect(wx + ww / 2 - 2, winY, 4, winH);
    x.fillRect(wx, winY + winH * 0.42, ww, 4);
    if (lit){
      xe.fillStyle = 'rgba(16,10,4,.9)';
      xe.fillRect(wx + ww / 2 - 2, winY, 4, winH);
      xe.fillRect(wx, winY + winH * 0.42, ww, 4);
      xe.fillRect(wx, winY, ww, 5); xe.fillRect(wx, winY + winH - 5, ww, 5);
      xe.fillRect(wx, winY, 5, winH); xe.fillRect(wx + ww - 5, winY, 5, winH);
    }
    // shutters on some
    if (r() > 0.5){
      x.fillStyle = p.shut;
      x.fillRect(wx - 16, winY, 14, winH);
      x.fillRect(wx + ww + 2, winY, 14, winH);
      x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 1;
      for (let s = winY + 4; s < winY + winH; s += 7){
        x.beginPath(); x.moveTo(wx - 15, s); x.lineTo(wx - 3, s); x.stroke();
        x.beginPath(); x.moveTo(wx + ww + 3, s); x.lineTo(wx + ww + 15, s); x.stroke();
      }
    }
    // AC unit
    if (r() > 0.62){
      x.fillStyle = '#d8d8d2'; x.fillRect(wx + 8, winY + winH + 8, 40, 24);
      x.fillStyle = '#b6b6b0'; x.fillRect(wx + 10, winY + winH + 10, 36, 8);
    }
  }

  // laundry line on some floors
  if (r() > 0.72){
    const ly = 30;
    x.strokeStyle = 'rgba(50,50,50,.5)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(10, ly); x.lineTo(246, ly); x.stroke();
    const cols = ['#d9584a', '#4a7fd9', '#e8d24a', '#59b56a', '#d9a04a', '#f0f0f0'];
    for (let i = 0; i < 5; i++){
      x.fillStyle = cols[Math.floor(r() * cols.length)];
      const cx2 = 24 + i * 46 + r() * 8;
      x.fillRect(cx2, ly, 20, 26 + r() * 12);
    }
  }
  return { map: mkTex(c, 1, 1), emissiveMap: mkTex(ce, 1, 1) };
}

export function facadeTexture(variant, seed){
  return facadeTextures(variant, seed).map;
}

/* ---------- shopfront atlas: 4 x 2 cells of 512x256 ---------- */
export const SHOP_NAMES = [
  'مطعم الشرق', 'صيدلية النور', 'بقالة الحاج سيد', 'موبايلات المنصورة',
  'كشري التحرير', 'فول وطعمية الزعيم', 'فرن العيش البلدي', 'حلاق الأسطى رمضان'
];
export function shopAtlas(){
  const c = cv(2048, 512), x = c.getContext('2d');
  const r = mulberry32(41);
  const signCols = ['#b8352f', '#1f6b4a', '#1d4e89', '#c07a1e', '#7a2f6b', '#2b2b2b', '#166b6b', '#a63d2a'];
  for (let i = 0; i < 8; i++){
    const cx0 = (i % 4) * 512, cy0 = Math.floor(i / 4) * 256;
    // shopfront
    x.fillStyle = '#2b2f36'; x.fillRect(cx0, cy0, 512, 256);
    // sign band
    x.fillStyle = signCols[i % signCols.length];
    x.fillRect(cx0, cy0, 512, 78);
    x.fillStyle = 'rgba(255,255,255,.14)'; x.fillRect(cx0, cy0 + 70, 512, 8);
    x.fillStyle = '#fff';
    x.font = `700 46px ${AR_FONT}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.direction = 'rtl';
    x.fillText(SHOP_NAMES[i], cx0 + 256, cy0 + 40);
    // glass / shutter
    const shutter = r() > 0.45;
    if (shutter){
      x.fillStyle = '#8d8f92'; x.fillRect(cx0 + 14, cy0 + 92, 484, 150);
      x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = 2;
      for (let s = cy0 + 96; s < cy0 + 240; s += 9){
        x.beginPath(); x.moveTo(cx0 + 14, s); x.lineTo(cx0 + 498, s); x.stroke();
      }
    } else {
      const g = x.createLinearGradient(cx0, cy0 + 92, cx0, cy0 + 242);
      g.addColorStop(0, '#3c4b5c'); g.addColorStop(1, '#1d242c');
      x.fillStyle = g; x.fillRect(cx0 + 14, cy0 + 92, 484, 150);
      x.fillStyle = 'rgba(255,236,180,.35)';
      x.fillRect(cx0 + 30, cy0 + 104, 130, 90);
      x.fillRect(cx0 + 350, cy0 + 104, 130, 90);
      x.fillStyle = '#5a4636';
      x.fillRect(cx0 + 200, cy0 + 96, 8, 146);
      x.fillRect(cx0 + 304, cy0 + 96, 8, 146);
    }
    // door frame
    x.strokeStyle = '#1a1d22'; x.lineWidth = 6;
    x.strokeRect(cx0 + 12, cy0 + 90, 488, 154);
  }
  return mkTex(c, 1, 1);
}

/* Emissive twin of shopAtlas(): black except the sign band (bright, so the
   Arabic name glows) and the glass of open shops (warm interior light).
   The shutter/open decision must match shopAtlas(), which draws one rnd()
   call per cell from seed 41 — keep the sequences in lockstep. */
export function shopEmissive(){
  const c = cv(2048, 512), x = c.getContext('2d');
  const r = mulberry32(41);
  const signCols = ['#b8352f', '#1f6b4a', '#1d4e89', '#c07a1e', '#7a2f6b', '#2b2b2b', '#166b6b', '#a63d2a'];
  x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 512);
  for (let i = 0; i < 8; i++){
    const cx0 = (i % 4) * 512, cy0 = Math.floor(i / 4) * 256;
    const shutter = r() > 0.45; // keep in sync with shopAtlas()
    // glowing sign band
    x.fillStyle = signCols[i % signCols.length];
    x.fillRect(cx0, cy0, 512, 78);
    x.fillStyle = 'rgba(255,255,255,.95)';
    x.font = `700 46px ${AR_FONT}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.direction = 'rtl';
    x.fillText(SHOP_NAMES[i], cx0 + 256, cy0 + 40);
    if (shutter) continue;
    // open shop: warm interior glow
    const g = x.createLinearGradient(cx0, cy0 + 92, cx0, cy0 + 242);
    g.addColorStop(0, '#ffdf9e'); g.addColorStop(0.55, '#e8a94e'); g.addColorStop(1, '#9a6526');
    x.fillStyle = g; x.fillRect(cx0 + 14, cy0 + 92, 484, 150);
    x.fillStyle = 'rgba(255,246,214,.65)';
    x.fillRect(cx0 + 30, cy0 + 104, 130, 90);
    x.fillRect(cx0 + 350, cy0 + 104, 130, 90);
    // shelf silhouettes against the light
    x.fillStyle = 'rgba(40,24,10,.55)';
    x.fillRect(cx0 + 200, cy0 + 96, 8, 146);
    x.fillRect(cx0 + 304, cy0 + 96, 8, 146);
    x.fillRect(cx0 + 60, cy0 + 170, 390, 10);
    x.fillRect(cx0 + 60, cy0 + 205, 390, 10);
  }
  return mkTex(c, 1, 1);
}

/* ---------- egyptian plate ---------- */
const AR_LETTERS = ['أ', 'ب', 'ج', 'د', 'ر', 'س', 'ص', 'ط', 'ع', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'هـ'];
export function plateTexture(seed){
  const r = mulberry32(seed);
  const c = cv(256, 96), x = c.getContext('2d');
  x.fillStyle = '#f4f2ec'; x.fillRect(0, 0, 256, 96);
  x.strokeStyle = '#1b1b1b'; x.lineWidth = 7; x.strokeRect(3.5, 3.5, 249, 89);
  x.fillStyle = '#111';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.direction = 'rtl';
  // letters (right block)
  const letters = [];
  for (let i = 0; i < 3; i++) letters.push(AR_LETTERS[Math.floor(r() * AR_LETTERS.length)]);
  x.font = `700 34px ${AR_FONT}`;
  x.fillText(letters.join(' '), 96, 30);
  // numerals (arabic-indic)
  const dig = [];
  for (let i = 0; i < 4; i++) dig.push(String(Math.floor(r() * 10)).replace(/[0-9]/, d => '٠١٢٣٤٥٦٧٨٩'[+d]));
  x.font = `700 38px ${AR_FONT}`;
  x.fillText(dig.join(' '), 96, 68);
  // egypt marking
  x.strokeStyle = '#111'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(196, 8); x.lineTo(196, 88); x.stroke();
  x.font = `700 26px ${AR_FONT}`;
  x.fillStyle = '#111';
  x.fillText('مصر', 226, 50);
  return mkTex(c, 1, 1);
}

/* ---------- street name sign ---------- */
export function streetSignTexture(name){
  const c = cv(512, 128), x = c.getContext('2d');
  x.fillStyle = '#146b3a'; x.fillRect(0, 0, 512, 128);
  x.strokeStyle = '#f2f2ee'; x.lineWidth = 8; x.strokeRect(6, 6, 500, 116);
  x.fillStyle = '#fff';
  x.font = `700 56px ${AR_FONT}`;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.direction = 'rtl';
  x.fillText(name, 256, 68);
  return mkTex(c, 1, 1);
}

/* ---------- billboard ---------- */
export function billboardTexture(title, sub){
  const c = cv(512, 256), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#0f3d63'); g.addColorStop(1, '#1d7fa8');
  x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  x.fillStyle = 'rgba(255,255,255,.08)';
  for (let i = 0; i < 8; i++) x.fillRect(0, i * 34, 512, 12);
  x.fillStyle = '#fff';
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl';
  x.font = `800 84px ${AR_FONT}`;
  x.fillText(title, 256, 100);
  x.font = `600 40px ${AR_FONT}`;
  x.fillStyle = '#ffd75e';
  x.fillText(sub, 256, 180);
  return mkTex(c, 1, 1);
}

/* ---------- clock face ---------- */
export function drawClock(c, date){
  const x = c.getContext('2d');
  const S = c.width, k = S / 256;
  x.save();
  x.clearRect(0, 0, S, S);
  x.scale(k, k);
  x.fillStyle = '#f6f2e6'; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill();
  x.strokeStyle = '#20242a'; x.lineWidth = 8; x.beginPath(); x.arc(128, 128, 120, 0, 7); x.stroke();
  x.fillStyle = '#20242a';
  for (let i = 0; i < 12; i++){
    const a = i * Math.PI / 6;
    x.save(); x.translate(128, 128); x.rotate(a);
    x.fillRect(-4, -110, 8, 22);
    x.restore();
  }
  /* the hands follow the clock on his phone, so the tower shows the real time */
  const hh = (date.getHours() % 12) + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const mm = date.getMinutes() + date.getSeconds() / 60;
  const hand = (angle, len, width) => {
    x.strokeStyle = '#1a1d22'; x.lineCap = 'round'; x.lineWidth = width;
    x.beginPath(); x.moveTo(128, 128);
    x.lineTo(128 + Math.sin(angle) * len, 128 - Math.cos(angle) * len);
    x.stroke();
  };
  hand(hh / 12 * Math.PI * 2, 62, 10);
  hand(mm / 60 * Math.PI * 2, 88, 7);
  x.fillStyle = '#1a1d22'; x.beginPath(); x.arc(128, 128, 9, 0, 7); x.fill();
  x.restore();
}

export function clockTexture(){
  const c = cv(256, 256);
  drawClock(c, new Date());
  return mkTex(c, 1, 1);
}

/* ---------- palm frond / leaf alpha not needed; solid geometry instead ---------- */
