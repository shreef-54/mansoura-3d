import * as THREE from 'three';
import { buildWorld, ROADS, HALF, CORNICHE_Z, CITY } from './world.js';
import { makeCar, CAR_TYPES } from './cars.js';
import { skyTexture, daySkyTexture, drawClock } from './tex.js';
import { createFx } from './fx.js';
import { GLTFLoader } from './GLTFLoader.js';
import { createAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const errBox = $('err');
function fail(msg){
  errBox.style.display = 'block';
  errBox.textContent = String(msg);
}
window.addEventListener('error', (e) => fail('خطأ: ' + (e.message || e.error)));
window.addEventListener('unhandledrejection', (e) => fail('خطأ: ' + (e.reason && e.reason.message || e.reason)));

/* ---------------- renderer ---------------- */
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
/* ACES filmic tone mapping: rolls off highlights so lit signs and the wet-road
   sheen can bloom toward white without clipping to milk. Exposure is tuned
   for the night scene (step 8). */
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.setClearColor(0x9dc4e6, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbcd6ea, 220, 1100);
/* fog colour is tinted per-frame by view direction (step 6): warmer and a
   touch brighter looking into the lit city, darker blue-black over the Nile */
const FOG_RIVER = new THREE.Color(0xa9cae4);
const FOG_CITY = new THREE.Color(0xd2dde4);
const _fogTarget = new THREE.Color();
const _camFwd = new THREE.Vector3();
const camera = new THREE.PerspectiveCamera(62, 1, 0.4, 1000);

/* night lighting rig (final tuning, step 8):
   dim blue hemisphere, cool moonlight as the one shadow caster, and a low
   warm bounce from the lit city side. Emissive windows/shops/signs and the
   PMREM sky do the rest — no per-lamp point lights (budget). */
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6b6153, 1.15);
scene.add(hemi);
const moon = new THREE.DirectionalLight(0xfff8ee, 2.5);
moon.position.set(-120, 160, 90);
scene.add(moon);
/* 2048 shadow map over a tight ortho box that follows the player, so
   texels stay ~6cm where it matters */
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
moon.shadow.camera.left = -58; moon.shadow.camera.right = 58;
moon.shadow.camera.top = 58; moon.shadow.camera.bottom = -58;
moon.shadow.camera.near = 20; moon.shadow.camera.far = 340;
moon.shadow.camera.updateProjectionMatrix();
moon.shadow.bias = -0.0004;
moon.shadow.normalBias = 0.35;
moon.shadow.radius = 2;
scene.add(moon.target);
const MOON_OFF = new THREE.Vector3(-95, 150, -70); /* the sun, high over the Nile side */
function updateMoon(){
  const px = player.onFoot ? player.fx : player.car.x;
  const pz = player.onFoot ? player.fz : player.car.z;
  const sx = Math.round(px), sz = Math.round(pz); /* 1m snap calms shadow shimmer */
  moon.position.set(sx + MOON_OFF.x, MOON_OFF.y, sz + MOON_OFF.z);
  moon.target.position.set(sx, 0, sz);
}
const cityGlow = new THREE.DirectionalLight(0xffe6c2, 0.25);
cityGlow.position.set(90, 45, 150);
scene.add(cityGlow);

/* ---------------- environment lighting ---------------- */
/* One PMREM capture from the sky at startup feeds image-based lighting and
   reflections on every standard material (car clearcoat, shopfront glass,
   the wet road). The road's reflection comes from this same environment —
   no second CubeCamera capture is rendered. */
{
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envSrc = daySkyTexture();
  envSrc.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = pmrem.fromEquirectangular(envSrc).texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();
  envSrc.dispose();
}

/* ---------------- dust / haze ---------------- */
/* 420 drifting dust motes in one Points draw call, wrapped around the
   player so the layer is always nearby. Barely visible by design. */
const DUST_N = 420, DUST_R = 120;
const dustPos = new Float32Array(DUST_N * 3);
const dustVel = new Float32Array(DUST_N * 3);
for (let i = 0; i < DUST_N; i++){
  dustPos[i * 3] = (Math.random() - 0.5) * 2 * DUST_R;
  dustPos[i * 3 + 1] = 0.3 + Math.random() * 20;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 2 * DUST_R;
  dustVel[i * 3] = 0.25 + Math.random() * 0.5;
  dustVel[i * 3 + 1] = (Math.random() - 0.5) * 0.08;
  dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
  color: 0xd8c39a, size: 0.32, sizeAttenuation: true,
  transparent: true, opacity: 0.14, depthWrite: false
}));
dust.frustumCulled = false;
scene.add(dust);
function updateDust(dt){
  const px = player.onFoot ? player.fx : player.car.x;
  const pz = player.onFoot ? player.fz : player.car.z;
  const D = DUST_R * 2;
  for (let i = 0; i < DUST_N; i++){
    const j = i * 3;
    dustPos[j] += dustVel[j] * dt;
    dustPos[j + 1] += dustVel[j + 1] * dt;
    dustPos[j + 2] += dustVel[j + 2] * dt;
    if (dustPos[j + 1] < 0.25) dustPos[j + 1] = 20;
    else if (dustPos[j + 1] > 21) dustPos[j + 1] = 0.3;
    let dx = dustPos[j] - px;
    if (dx > DUST_R || dx < -DUST_R) dustPos[j] = px + (((dx + DUST_R) % D) + D) % D - DUST_R;
    let dz = dustPos[j + 2] - pz;
    if (dz > DUST_R || dz < -DUST_R) dustPos[j + 2] = pz + (((dz + DUST_R) % D) + D) % D - DUST_R;
  }
  dustGeo.attributes.position.needsUpdate = true;
}

/* ---------------- world ---------------- */
const world = buildWorld(scene);
/* ---------------- the road has no end ----------------
   The city is one tile. Two more copies of the same geometry sit exactly one
   tile behind and one tile ahead, so when the car runs out of the middle copy
   it is moved a whole tile, and the world it lands in is the same world.
   Nothing is generated at run time, so there is no hitch at the seam. */
const LOOP_LEN = 2 * CITY;
for (const dz of [-LOOP_LEN, LOOP_LEN]){
  const copy = world.group.clone(true);
  copy.position.z = dz;
  copy.traverse(o => { if (o.isMesh){ o.frustumCulled = true; o.castShadow = false; } });
  scene.add(copy);
}
function wrapRoad(){
  const c = player.car;
  if (!c || player.onFoot) return;
  const lim = CITY - 25;
  if (c.z > -lim && c.z < lim) return;
  const d = c.z < 0 ? LOOP_LEN : -LOOP_LEN;
  c.z += d;
  for (const t of cars){
    if (t.isPlayer) continue;
    t.z += d;
    if (t.group) t.group.position.z += d;
    if (t.ai && t.ai.axis === 'z') t.ai.pos += d;
  }
  camera.position.z += d;
  carLamp.position.z += d;
}
const { colliders, stops, blockRects, bounds } = world;
const fx = createFx(scene, { headlightPool: false });
/* a warm lamp riding behind the player's car: at night the paint read as a
   black shape from the chase camera, which is the only angle he drives from */
const carLamp = new THREE.PointLight(0xffd8a8, 0, 20, 2);
scene.add(carLamp);

/* spatial hash for collisions */
const CELL = 24;
const grid = new Map();
const key = (i, j) => i + ',' + j;
for (const c of colliders){
  const i0 = Math.floor(c.x0 / CELL), i1 = Math.floor(c.x1 / CELL);
  const j0 = Math.floor(c.z0 / CELL), j1 = Math.floor(c.z1 / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++){
    const k = key(i, j);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(c);
  }
}
function hit(x, z, r){
  const i0 = Math.floor((x - r) / CELL), i1 = Math.floor((x + r) / CELL);
  const j0 = Math.floor((z - r) / CELL), j1 = Math.floor((z + r) / CELL);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++){
    const list = grid.get(key(i, j));
    if (!list) continue;
    for (const c of list){
      if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1) return c;
    }
  }
  return null;
}

/* ---------------- cars ---------------- */
const cars = [];
function spawnCar(typeKey, x, z, yaw, opts = {}){
  const car = makeCar(typeKey, opts.color, cars.length + 3, { detailed: !!opts.detailed });
  car.group.position.set(x, 0, z);
  car.group.rotation.y = yaw;
  scene.add(car.group);
  const obj = {
    typeKey, group: car.group, body: car.body, bodyMesh: car.bodyMesh, glbSlot: car.glbSlot, wheels: car.wheels, rearMat: car.rearMat,
    indL: car.indL, indR: car.indR,
    name: car.name, len: car.len, wid: car.wid,
    x, z, yaw, speed: 0, steer: 0, vLat: 0, yawRate: 0, steerAngle: 0, spin: 0, roll: 0, pitch: 0,
    parked: !!opts.parked, ai: opts.ai || null, isPlayer: false,
    bob: Math.random() * 6.28
  };
  cars.push(obj);
  return obj;
}

/* he starts in the family car, the Emgrand, so the car the camera chases is
   the real model and not a box */
const start = { x: -110, z: CORNICHE_Z + 4.5, yaw: -Math.PI / 2 };
const playerCar = spawnCar('emgrand', start.x, start.z, start.yaw, { color: '#2b2f35', detailed: true });
playerCar.isPlayer = true;

/* parked cars he can hop into */
const parkedSpots = [
  ['emgrand', -84, CORNICHE_Z - 6.5, -Math.PI / 2],
  ['lada', -70, CORNICHE_Z - 6.5, -Math.PI / 2],
  ['peugeot', -52, CORNICHE_Z + 6.5, Math.PI / 2],
  ['microbus', -30, CORNICHE_Z - 6.5, -Math.PI / 2],
  ['toktok', -18, CORNICHE_Z - 6.5, -Math.PI / 2],
  ['verna', 8, CORNICHE_Z + 6.5, Math.PI / 2],
  ['police', 40, CORNICHE_Z - 6.5, -Math.PI / 2],
  ['emgrand', 60, CORNICHE_Z + 6.5, Math.PI / 2],
  ['microbus', 20, 30, 0],
  ['toktok', 30, 40, 0],
  ['lada', -60, 60, Math.PI / 2],
  ['peugeot', 130, 30, Math.PI],
  ['verna', -130, -40, 0]
];
for (const p of parkedSpots) spawnCar(p[0], p[1], p[2], p[3], { parked: true });

/* traffic */
const TRAFFIC_TYPES = ['verna', 'lada', 'peugeot', 'microbus', 'emgrand', 'toktok', 'verna', 'microbus'];
function randRoad(){
  return ROADS[Math.floor(Math.random() * ROADS.length)];
}
function spawnTraffic(n){
  for (let i = 0; i < n; i++){
    const axis = Math.random() > 0.5 ? 'x' : 'z';
    const dir = Math.random() > 0.5 ? 1 : -1;
    const line = randRoad();
    const pos = -180 + Math.random() * 360;
    const t = TRAFFIC_TYPES[i % TRAFFIC_TYPES.length];
    const wx = axis === 'x' ? pos : line + dir * 4.5;
    const wz = axis === 'x' ? line + dir * 4.5 : pos;
    const yaw = axis === 'x' ? (dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (dir > 0 ? Math.PI : 0);
    const car = spawnCar(t, wx, wz, yaw, { ai: { axis, dir, line, pos, speed: 6 + Math.random() * 6 } });
    car.group.position.set(wx, 0, wz);
  }
}
spawnTraffic(14);

/* ---------------- pedestrians ---------------- */
function pedGeometry(){
  const b = new (Object.getPrototypeOf(world.water).constructor === THREE.Mesh ? function(){} : function(){})();
  return null;
}
const pedGroup = new THREE.Group();
scene.add(pedGroup);
const pedGeo = (() => {
  const g1 = new THREE.BoxGeometry(0.46, 0.85, 0.28);
  const g2 = new THREE.BoxGeometry(0.24, 0.7, 0.24);
  const g3 = new THREE.SphereGeometry(0.15, 8, 6);
  const mats = [
    new THREE.MeshStandardMaterial({ color: 0x2f3a45, roughness: 0.9, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0x1b232c, roughness: 0.9, metalness: 0.0 }),
    new THREE.MeshStandardMaterial({ color: 0xc99b6e, roughness: 0.75, metalness: 0.0 })
  ];
  const parts = [[g1, mats[0], 0.95], [g2, mats[1], 0.42], [g3, mats[2], 1.55]];
  const geos = [];
  for (const [g, m, y] of parts){
    const gg = g.clone();
    gg.translate(0, y, 0);
    geos.push({ gg, m });
  }
  return geos;
})();
const peds = [];
function addPed(x, z){
  peds.push({ index: peds.length, x, z, yaw: Math.random() * 6.28, speed: 0.6 + Math.random() * 0.7, t: Math.random() * 6.28 });
}
function spawnPeds(n){
  for (let i = 0; i < n; i++){
    const blk = blockRects[Math.floor(Math.random() * blockRects.length)];
    if (!blk) continue;
    const side = Math.floor(Math.random() * 4);
    let x, z;
    if (side === 0){ x = blk.x0 + Math.random() * (blk.x1 - blk.x0); z = blk.z0 - 1.5; }
    else if (side === 1){ x = blk.x1 + 1.5; z = blk.z0 + Math.random() * (blk.z1 - blk.z0); }
    else if (side === 2){ x = blk.x0 + Math.random() * (blk.x1 - blk.x0); z = blk.z1 + 1.5; }
    else { x = blk.x0 - 1.5; z = blk.z0 + Math.random() * (blk.z1 - blk.z0); }
    addPed(x, z);
  }
  if (n <= 0) return;
  for (let i = 0; i < 16; i++){
    addPed(-210 + i * 27 + Math.random() * 12, CORNICHE_Z - HALF - 5 - Math.random() * 16);
  }
}
/* no pedestrians: this is a car game, and one of them was standing in the
   road where the player drives. Kept as a call so the crowd can come back. */
spawnPeds(0);

/* all pedestrians share three InstancedMeshes (torso/legs/head) instead of
   ~150 small meshes — same look, three draw calls */
const pedMeshes = peds.length ? pedGeo.map(({ gg, m }) => {
  const im = new THREE.InstancedMesh(gg, m, peds.length);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.frustumCulled = false;
  scene.add(im);
  return im;
}) : [];
const _pedMtx = new THREE.Matrix4();
const _pedQ = new THREE.Quaternion();
const _pedE = new THREE.Euler();
const _pedV = new THREE.Vector3();
const _pedS = new THREE.Vector3(1, 1, 1);
function setPedMatrix(p, dead = false){
  _pedE.set(0, p.yaw, 0); _pedQ.setFromEuler(_pedE);
  _pedV.set(p.x, 0.18 + Math.abs(Math.sin(p.t * 5)) * 0.05, p.z);
  _pedS.setScalar(dead ? 0 : 1);
  _pedMtx.compose(_pedV, _pedQ, _pedS);
  for (const im of pedMeshes) im.setMatrixAt(p.index, _pedMtx);
}
for (const p of peds) setPedMatrix(p);
for (const im of pedMeshes) im.instanceMatrix.needsUpdate = true;

/* ---------------- police ---------------- */
let wanted = 0, lastCrime = 0, lastSpawn = 0;
const policeCars = [];
function crime(n){
  wanted = Math.min(3, wanted + n);
  lastCrime = performance.now();
}
function spawnPolice(){
  const pc = player.car;
  if (!pc) return;
  const roads = [];
  for (const x of ROADS) for (const z of ROADS){
    const d = Math.hypot(x - pc.x, z - pc.z);
    if (d > 55 && d < 150) roads.push({ x, z, d });
  }
  if (!roads.length) return;
  const spot = roads[Math.floor(Math.random() * roads.length)];
  const yaw = Math.atan2(-(pc.x - spot.x), -(pc.z - spot.z));
  const c = spawnCar('police', spot.x, spot.z, yaw, {});
  c.ai = null; c.police = true;
  // roof lights
  const mk = (col, x) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.3), new THREE.MeshBasicMaterial({ color: col }));
    m.position.set(x, 1.62, 0);
    c.group.add(m);
    return m;
  };
  c.red = mk(0xff2b1e, -0.3);
  c.blue = mk(0x2b6bff, 0.3);
  policeCars.push(c);
  lastSpawn = performance.now();
}
function updatePolice(dt){
  // decay
  if (wanted > 0 && performance.now() - lastCrime > 14000){
    wanted = 0;
  }
  while (policeCars.length < wanted && performance.now() - lastSpawn > 2500){
    spawnPolice();
  }
  const t = performance.now() / 220;
  const flash = Math.floor(t) % 2 === 0;
  for (const c of policeCars){
    if (c.red){ c.red.visible = flash; c.blue.visible = !flash; }
    const p = player.car;
    if (!p){ c.speed = 0; continue; }
    const dx = p.x - c.x, dz = p.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    const targetYaw = Math.atan2(-dx, -dz);
    let dy = targetYaw - c.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    c.yaw += Math.max(-1.9 * dt, Math.min(1.9 * dt, dy));
    c.speed = Math.min(24, c.speed + 9 * dt);
    if (d < 7) c.speed *= 0.5;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
    const nx = c.x + fx * c.speed * dt, nz = c.z + fz * c.speed * dt;
    if (!hit(nx, nz, 1.4)){ c.x = nx; c.z = nz; }
    else if (!hit(nx, c.z, 1.4)){ c.x = nx; c.speed *= 0.92; }
    else if (!hit(c.x, nz, 1.4)){ c.z = nz; c.speed *= 0.92; }
    else { c.speed *= 0.6; c.yaw += 1.6 * dt; }
    c.group.position.set(c.x, 0, c.z);
    c.group.rotation.y = c.yaw;
  }
  const el = $('wanted');
  if (wanted > 0) el.classList.add('on'); else el.classList.remove('on');
}

/* ---------------- player state ---------------- */
const player = {
  car: playerCar,
  onFoot: false,
  fx: 0, fz: 0, fyaw: 0,
  footMesh: null,
  speed: 0
};
playerCar.isPlayer = true;

/* foot avatar */
const footAvatar = new THREE.Group();
for (const { gg, m } of pedGeo) footAvatar.add(new THREE.Mesh(gg, m));
footAvatar.visible = false;
scene.add(footAvatar);

/* ---------------- input ---------------- */
const input = { gas: false, brake: false, left: false, right: false, hand: false };
const keyMap = {
  KeyW: 'gas', ArrowUp: 'gas',
  KeyS: 'brake', ArrowDown: 'brake',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'hand'
};
let camMode = 0;
let hornUntil = 0;

window.addEventListener('keydown', (e) => {
  if (keyMap[e.code]){ input[keyMap[e.code]] = true; e.preventDefault(); }
  if (e.code === 'KeyE'){ toggleVehicle(); e.preventDefault(); }
  if (e.code === 'KeyH'){ horn(); }
  if (e.code === 'KeyC'){ camMode = (camMode + 1) % 3; }
  if (e.code === 'KeyR'){ resetToRoad(); }
});
window.addEventListener('keyup', (e) => {
  if (keyMap[e.code]){ input[keyMap[e.code]] = false; e.preventDefault(); }
});

function bindTouch(id, prop){
  const el = $(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); input[prop] = true; el.classList.add('active'); };
  const off = (e) => { e.preventDefault(); input[prop] = false; el.classList.remove('active'); };
  el.addEventListener('touchstart', on, { passive: false });
  el.addEventListener('touchend', off, { passive: false });
  el.addEventListener('touchcancel', off, { passive: false });
  el.addEventListener('mousedown', on);
  el.addEventListener('mouseup', off);
  el.addEventListener('mouseleave', off);
}
bindTouch('tGas', 'gas');
bindTouch('tBrake', 'brake');
bindTouch('tLeft', 'left');
bindTouch('tRight', 'right');
bindTouch('tHand', 'hand');
bindTouch('btnHand2', 'hand');
$('btnPause').addEventListener('click', (e) => { e.preventDefault(); camMode = 0; toast('وقفة'); });
$('btnCam').addEventListener('click', (e) => { e.preventDefault(); camMode = (camMode + 1) % 3; });
$('btnMute').addEventListener('click', (e) => { e.preventDefault(); muted = !muted; $('btnMute').classList.toggle('on', muted); });
$('btnHorn2').addEventListener('click', (e) => { e.preventDefault(); horn(); });
$('btnCam2').addEventListener('click', (e) => { e.preventDefault(); camMode = (camMode + 1) % 3; });
$('btnReset').addEventListener('click', (e) => { e.preventDefault(); resetToRoad(); });
$('btnHide2').addEventListener('click', (e) => { e.preventDefault(); document.body.classList.toggle('noui'); $('btnHide2').classList.toggle('on', document.body.classList.contains('noui')); });
if ($('haz')) $('haz').addEventListener('click', (e) => { e.preventDefault(); input.hazard = !input.hazard; $('haz').classList.toggle('on', input.hazard); });
$('tEnter').addEventListener('click', (e) => { e.preventDefault(); toggleVehicle(); });
$('tHorn').addEventListener('click', (e) => { e.preventDefault(); horn(); });

const isTouch = matchMedia('(pointer: coarse)').matches;
if (isTouch){
  $('touch').classList.add('on');
  $('keyHelp').style.display = 'none';
}

/* ---------------- audio ---------------- */
const audio = createAudio();
let muted = false;
function initAudio(){ audio.init(); }
function horn(){ if (!muted) audio.horn(); }

/* six speeds, shifted on rpm so the note climbs and drops the way a car does */
const GEARS = [3.62, 2.10, 1.45, 1.12, 0.92, 0.78];
const FINAL_DRIVE = 3.9, WHEEL_R = 0.32;
let gearNo = 0, shiftCut = 0, rpmShown = 900;
function rpmFor(speed){
  const wheel = Math.abs(speed) / WHEEL_R;
  const rpm = wheel * GEARS[gearNo] * FINAL_DRIVE * 60 / (2 * Math.PI);
  return Math.max(850, Math.min(6300, rpm));
}

/* ---------------- vehicle enter / exit ---------------- */
const enterBtn = $('tEnter');
function nearestCar(x, z, maxD = 5){
  let best = null, bd = maxD * maxD;
  for (const c of cars){
    if (c === player.car) continue;
    const d = (c.x - x) * (c.x - x) + (c.z - z) * (c.z - z);
    if (d < bd){ bd = d; best = c; }
  }
  return best;
}
function toggleVehicle(){
  if (!player.onFoot){
    const c = player.car;
    player.onFoot = true;
    player.fx = c.x + Math.cos(c.yaw) * 2.2;
    player.fz = c.z - Math.sin(c.yaw) * 2.2;
    player.fyaw = c.yaw;
    c.speed = 0;
    c.vx = 0; c.vz = 0; c.vLat = 0; c.yawRate = 0;
    c.group.visible = true;
    c.isPlayer = false;
    player.car = null;
    footAvatar.visible = true;
    enterBtn.textContent = 'اركب';
  } else {
    const c = nearestCar(player.fx, player.fz, 6);
    if (!c) { toast('قرب من عربية الأول'); return; }
    player.onFoot = false;
    player.car = c;
    c.isPlayer = true;
    c.speed = 0;
    c.vx = 0; c.vz = 0; c.vLat = 0; c.yawRate = 0;
    if (c.ai){ c.ai = null; }
    footAvatar.visible = false;
    enterBtn.textContent = 'انزل';
  }
}

function resetToRoad(){
  const c = player.car;
  const tx = player.onFoot ? player.fx : c.x;
  const tz = player.onFoot ? player.fz : c.z;
  let best = { x: 0, z: 0 }, bd = 1e9;
  for (const x of ROADS) for (const z of ROADS){
    const d = (x - tx) ** 2 + (z - tz) ** 2;
    if (d < bd){ bd = d; best = { x, z }; }
  }
  const zc = Math.abs(tz - CORNICHE_Z) < 40 ? CORNICHE_Z : best.z;
  const xc = Math.abs(tz - CORNICHE_Z) < 40 ? tx : best.x;
  if (player.onFoot){ player.fx = xc; player.fz = zc; }
  else { c.x = xc; c.z = zc; c.speed = 0; c.yaw = 0; }
}

/* ---------------- mission ---------------- */
const mission = [
  { name: 'برج الساعة', x: -60, z: CORNICHE_Z - HALF - 20 },
  { name: 'كورنيش النيل', x: -190, z: CORNICHE_Z },
  { name: 'السوق القديم', x: 55, z: 55 },
  { name: 'جامعة المنصورة', x: 170, z: 178 }
];
let missionIndex = 0;
let toastUntil = 0;
function toast(msg){ toastUntil = performance.now() + 2600; $('objTitle').textContent = msg; }

/* ---------------- camera ---------------- */
const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
let camInit = false;
const CAM_MODES = [
  { back: 9.5, up: 4.0, look: 5 },
  { back: 15, up: 7.5, look: 6 },
  { back: 0.5, up: 2.0, look: 12 }
];
const FOOT_CAM = { back: 5.8, up: 3.4, look: 9 };

/* ---------------- loop ---------------- */
const clock = new THREE.Clock();
let frames = 0, fpsT = 0, fps = 60, clockTick = 0;
let started = false;

const MAX_H = 720; /* internal render height cap; the browser upscales to the CSS size */
function resize(){
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  renderer.setPixelRatio(Math.min(dpr, MAX_H / Math.max(1, h)));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

/* ---------------- car physics ---------------- */
/* A bicycle-style model instead of the old arcade slide: longitudinal force
   from throttle/brake/engine braking, lateral grip that saturates and then
   falls away (so the rear lets go progressively), yaw rate taken from the
   steering geometry, and a body that leans into corners and dives under
   braking. Same one-hand touch controls. */
const CARP = {
  maxFwd: 51.5, maxRev: -9,          // 185 km/h top, not the old 119
  engine: 5.4, brakeDecel: 12.0, reverse: 6.5,   // 1.6 sedan: ~11 s to 100, ~40 m to stop
  rollResist: 0.15, engineBrake: 1.7, airDrag: 0.0002,
  gripMax: 18.0, gripStiff: 12.0, handGrip: 2.3,  // arcade grip: quick but still planted
  wheelbase: 2.6, maxSteer: 0.61                 // 35 degrees at a crawl
};

function updatePlayerCar(dt){
  const c = player.car;
  if (c.spin === undefined){
    c.vLat = 0; c.yawRate = 0; c.steerAngle = 0; c.spin = 0; c.roll = 0; c.pitch = 0;
  }
  const f = { x: -Math.sin(c.yaw), z: -Math.cos(c.yaw) };
  const r = { x: -f.z, z: f.x };
  /* velocity lives in world space; the heading only rotates the body, so a
     turn leaves real slip behind instead of the car tracking the road */
  if (c.vx === undefined){ c.vx = 0; c.vz = 0; }
  let vLong = c.vx * f.x + c.vz * f.z;
  let vLat = c.vx * r.x + c.vz * r.z;
  const spd = Math.abs(vLong);

  /* steering lock shrinks with speed; it unwinds faster than it winds on */
  const steerIn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const lock = CARP.maxSteer * (1 - 0.86 * Math.min(1, spd / CARP.maxFwd));
  c.steerAngle += (steerIn * lock - c.steerAngle) * (1 - Math.exp(-dt * (steerIn ? 16 : 18)));

  /* longitudinal */
  let aLong = 0;
  if (input.gas){
    /* a torque curve that fades towards the top speed instead of the old
       flat arcade shove: full pull low down, nothing left at 185 */
    if (vLong > -0.4){
      const r = Math.min(1.15, Math.max(0, vLong / CARP.maxFwd));
      aLong += CARP.engine * (1 - r * r * 0.72);   // fades towards 185, not to zero
      if (shiftCut > 0) aLong *= 0.15;             // the pull drops while it changes gear
    } else aLong += 9;
  }
  if (input.brake){
    if (vLong > 0.6) aLong -= CARP.brakeDecel;
    else aLong -= CARP.reverse * (1 - 0.8 * Math.min(1, vLong / CARP.maxRev));
  }
  if (!input.gas && !input.brake) aLong -= Math.sign(vLong) * (CARP.rollResist + CARP.engineBrake * Math.min(1, spd / 7));
  aLong -= Math.sign(vLong) * CARP.airDrag * vLong * vLong;
  if (input.hand) aLong -= Math.sign(vLong) * 7;
  vLong += aLong * dt;
  if (vLong > CARP.maxFwd) vLong = CARP.maxFwd;
  if (vLong < CARP.maxRev) vLong = CARP.maxRev;
  if (Math.abs(vLong) < 0.06 && !input.gas && !input.brake) vLong = 0;

  /* lateral grip: saturates, then fades as the slip angle grows */
  let slip = Math.abs(vLat);
  const gripBase = input.hand ? CARP.handGrip : CARP.gripMax;
  const grip = gripBase * (1 - 0.42 * Math.min(1, slip / 7));
  let latAcc = -vLat * CARP.gripStiff;
  if (latAcc > grip) latAcc = grip;
  if (latAcc < -grip) latAcc = -grip;
  vLat += latAcc * dt;

  /* yaw from the steering geometry, rate-limited so the car has weight */
  const wantYaw = (vLong / CARP.wheelbase) * Math.tan(c.steerAngle);
  /* the tyres cannot hold more than gripMax of lateral acceleration, so the
     car cannot rotate faster than that allows: this is what stops the old
     arcade pivot on the spot */
  const yawGrip = (input.hand ? CARP.handGrip * 1.6 : CARP.gripMax) / Math.max(4, Math.abs(vLong));
  const wantCapped = Math.max(-yawGrip, Math.min(yawGrip, wantYaw));
  let dYaw = wantCapped - c.yawRate;
  const yawMax = (input.hand ? 8.5 : 6.2) * dt;
  if (dYaw > yawMax) dYaw = yawMax;
  if (dYaw < -yawMax) dYaw = -yawMax;
  c.yawRate += dYaw;
  if (input.hand) c.yawRate += c.steerAngle * 1.7 * dt * Math.sign(vLong || 1);
  c.yawRate *= Math.exp(-dt * 0.9);

  /* recompose in the CURRENT heading, then rotate: the rotation is what
     leaves the slip behind for the next frame to fight */
  c.vx = f.x * vLong + r.x * vLat;
  c.vz = f.z * vLong + r.z * vLat;
  c.yaw += c.yawRate * dt;

  const nx = c.x + c.vx * dt;
  const nz = c.z + c.vz * dt;

  const rr = 1.35;
  if (!hit(nx, nz, rr)){
    c.x = nx; c.z = nz;
  } else if (!hit(nx, c.z, rr)){
    c.x = nx; c.vx *= 0.92; c.vz *= 0.55;
  } else if (!hit(c.x, nz, rr)){
    c.z = nz; c.vx *= 0.55; c.vz *= 0.92;
  } else {
    c.vx *= -0.22; c.vz *= -0.22;
    camKnock = CHASE.knock;
  }
  if (c.x < bounds.x0){ c.x = bounds.x0; c.vx *= -0.3; }
  if (c.x > bounds.x1){ c.x = bounds.x1; c.vx *= -0.3; }
  if (c.z < bounds.z0){ c.z = bounds.z0; c.vz *= -0.3; }
  if (c.z > bounds.z1){ c.z = bounds.z1; c.vz *= -0.3; }

  /* read the speed and the slip back off the new heading */
  const nf = { x: -Math.sin(c.yaw), z: -Math.cos(c.yaw) };
  const nr = { x: -nf.z, z: nf.x };
  c.speed = c.vx * nf.x + c.vz * nf.z;
  vLat = c.vx * nr.x + c.vz * nr.z;
  vLong = c.speed;
  c.vLat = vLat;
  slip = Math.abs(vLat);

  /* gearbox: six speeds, shifted on rpm, and the pull drops for a moment on
     each change so he can feel it as well as hear it */
  if (shiftCut > 0) shiftCut = Math.max(0, shiftCut - dt);
  if (c.speed > -0.2){
    const rpmNow = rpmFor(c.speed);
    if (rpmNow > 6150 && gearNo < 5 && shiftCut === 0){ gearNo++; shiftCut = 0.26; audio.shift(); }
    else if (rpmNow < 1750 && gearNo > 0 && shiftCut === 0){ gearNo--; shiftCut = 0.2; audio.shift(); }
  }
  c.rpmShown = rpmFor(c.speed) + (shiftCut > 0 ? -900 * (shiftCut / 0.26) : 0);
  c.gearNo = gearNo + 1;

  /* body attitude: lean out of the corner, dive under braking */
  const latAccel = c.yawRate * vLong;
  const rollT = Math.max(-0.11, Math.min(0.11, -latAccel * 0.011));
  const pitchT = Math.max(-0.075, Math.min(0.05, aLong * 0.0055));
  c.roll += (rollT - c.roll) * (1 - Math.exp(-dt * 7));
  c.pitch += (pitchT - c.pitch) * (1 - Math.exp(-dt * 6));
  if (c.body){
    c.body.rotation.z = c.roll;
    c.body.rotation.x = c.pitch;
  }

  /* wheels: spin at road speed, front pair steers */
  if (c.wheels){
    c.spin += (vLong / (c.wheels[0].r || 0.32)) * dt;
    for (const w of c.wheels){
      w.mesh.rotation.x = -c.spin;
      if (w.front) w.pivot.rotation.y = c.steerAngle;
    }
  }

  /* brake lights */
  if (c.rearMat){    const on = (input.brake && vLong > -0.2) || input.hand;
    const k = on ? 2.2 : 1.0;
    if (c.rearMat.__k !== k){ c.rearMat.__k = k; c.rearMat.color.setScalar(k); }
  }

  /* indicators blink with the steering, no extra buttons on the phone */
  if (c.indL && c.indR && !c.glbModel){
    const blink = (performance.now() % 760) < 400;
    c.indL.visible = blink && c.steerAngle > 0.12;
    c.indR.visible = blink && c.steerAngle < -0.12;
  }

  /* for the effects layer */
  c.slip = slip;
  c.braking = !!input.brake;
  const onRoad = Math.abs(c.z - CORNICHE_Z) < 9 ||
    ROADS.some((v) => Math.abs(c.x - v) < 7 || Math.abs(c.z - v) < 7);
  c.offRoad = !onRoad;

  c.group.position.set(c.x, 0, c.z);
  c.group.rotation.y = c.yaw;
}

function updateFoot(dt){
  const steer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  player.fyaw += steer * 2.4 * dt;
  let v = 0;
  if (input.gas) v = 4.2;
  if (input.brake) v = -2.6;
  const fx = -Math.sin(player.fyaw), fz = -Math.cos(player.fyaw);
  let nx = player.fx + fx * v * dt, nz = player.fz + fz * v * dt;
  if (!hit(nx, nz, 0.5)){ player.fx = nx; player.fz = nz; }
  player.fx = Math.max(bounds.x0, Math.min(bounds.x1, player.fx));
  player.fz = Math.max(bounds.z0, Math.min(bounds.z1, player.fz));
  footAvatar.position.set(player.fx, 0.18 + Math.abs(Math.sin(performance.now() / 190)) * 0.04, player.fz);
  footAvatar.rotation.y = player.fyaw;
}

function updateTraffic(dt){
  for (const c of cars){
    if (c.isPlayer || c.parked || !c.ai) continue;
    const ai = c.ai;
    // stop for the player's car ahead
    const p = player.onFoot ? null : player.car;
    if (p){
      const dx = p.x - c.x, dz = p.z - c.z;
      const d2 = dx * dx + dz * dz;
      const fx = ai.axis === 'x' ? ai.dir : 0, fz = ai.axis === 'z' ? ai.dir : 0;
      const ahead = dx * fx + dz * fz;
      if (d2 < 90 && ahead > 0){ ai.speed = Math.max(0, ai.speed - 22 * dt); }
      else { ai.speed = Math.min(ai.speed + 6 * dt, 12); }
    }
    ai.speed = Math.max(2.2, ai.speed);
    const prev = ai.pos;
    ai.pos += ai.dir * ai.speed * dt;
    // turn decision when crossing an intersection
    for (const r of ROADS){
      const crossed = (prev - r) * (ai.pos - r) <= 0;
      if (crossed && Math.abs(ai.pos - prev) > 0.001){
        if (Math.random() < 0.45){
          const oldLine = ai.line, oldDir = ai.dir;
          ai.axis = ai.axis === 'x' ? 'z' : 'x';
          ai.line = r;
          ai.dir = Math.random() > 0.5 ? 1 : -1;
          ai.pos = oldLine + oldDir * 4.5;
        }
        break;
      }
    }
    if (ai.pos > CITY - 10) ai.dir = -1;
    if (ai.pos < -CITY + 10) ai.dir = 1;
    const wx = ai.axis === 'x' ? ai.pos : ai.line + ai.dir * 4.5;
    const wz = ai.axis === 'x' ? ai.line + ai.dir * 4.5 : ai.pos;
    const targetYaw = ai.axis === 'x' ? (ai.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (ai.dir > 0 ? Math.PI : 0);
    // smooth
    c.x += (wx - c.x) * Math.min(1, dt * 9);
    c.z += (wz - c.z) * Math.min(1, dt * 9);
    let dy = targetYaw - c.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    c.yaw += dy * Math.min(1, dt * 7);
    c.group.position.set(c.x, 0, c.z);
    c.group.rotation.y = c.yaw;
  }
}

function updatePeds(dt){
  const pc = player.car;
  for (const p of peds){
    if (p.dead) continue;
    p.t += dt;
    if (pc && Math.abs(pc.speed) > 5 && !player.onFoot){
      const d2 = (p.x - pc.x) ** 2 + (p.z - pc.z) ** 2;
      if (d2 < 5.3){
        p.dead = true;
        setPedMatrix(p, true);
        crime(1);
        toast('خبطت واحد! الشرطة جاية');
        continue;
      }
    }
    const nx = p.x + Math.sin(p.yaw) * p.speed * dt;
    const nz = p.z + Math.cos(p.yaw) * p.speed * dt;
    if (hit(nx, nz, 0.4) || Math.abs(nx) > CITY || Math.abs(nz) > CITY){ p.yaw += Math.PI * 0.7; }
    else { p.x = nx; p.z = nz; }
    setPedMatrix(p);
  }
  for (const im of pedMeshes) im.instanceMatrix.needsUpdate = true;
}

/* Chase camera built to the reference numbers: the yaw is locked rigidly to
   the car - no lag, no wobble, no lean - and only the distance is damped, in
   the car's own frame, so the car stays pinned near the middle of the frame
   all the way through a corner. */
const CHASE = {
  back: 6.0, up: 2.9, look: 10, lookY: 1.1,
  damp: 0.06,                                  // seconds, distance only
  fovBase: 40, fovGain: 6, fovRef: 200 / 3.6,  // +6 degrees by 200 km/h
  shakeRest: 0.02, shakeTop: 0.13, shakeRef: 180 / 3.6, knock: 0.3
};
const DEG = Math.PI / 180;
let camBack = CHASE.back, camUp = CHASE.up, camKnock = 0, shakeT = 0;

function updateChase(dt){
  const c = player.car;
  if (!c) return;
  const yaw = c.yaw, spd = Math.abs(c.speed);
  /* damped distance, not damped position: a lagging position in world space
     is what makes a chase camera wobble and slide off the car */
  const wantBack = CHASE.back + Math.min(0.7, spd * 0.014);
  const k = 1 - Math.exp(-dt / CHASE.damp);
  camBack += (wantBack - camBack) * k;
  camUp += (CHASE.up * (camBack / CHASE.back) - camUp) * k;   // keeps the framing as it pulls back
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  let back = camBack;
  for (let i = 0; i < 6; i++){
    const tx = c.x - fx * back, tz = c.z - fz * back;
    if (!hit(tx, tz, 0.5)) break;
    back *= 0.78;
    if (back < 1.6){ back = 1.6; break; }
  }
  camera.position.set(c.x - fx * back, camUp, c.z - fz * back);
  const pitch = -Math.atan2(CHASE.up - CHASE.lookY, CHASE.look);
  shakeT += dt;
  const amp = (CHASE.shakeRest + (CHASE.shakeTop - CHASE.shakeRest) * Math.min(1, spd / CHASE.shakeRef) + camKnock) * DEG;
  const sy = Math.sin(shakeT * 31.7) * 0.6 + Math.sin(shakeT * 17.3) * 0.4;
  const sp = Math.sin(shakeT * 23.1 + 1.7) * 0.6 + Math.sin(shakeT * 11.9) * 0.4;
  camera.rotation.set(pitch + amp * sp, yaw + amp * sy, 0, 'YXZ');
  camKnock *= Math.exp(-dt * 5.5);
  const fov = CHASE.fovBase + CHASE.fovGain * Math.min(1, spd / CHASE.fovRef);
  if (Math.abs(camera.fov - fov) > 0.15){ camera.fov = fov; camera.updateProjectionMatrix(); }
  if (c.group) c.group.visible = Math.hypot(camera.position.x - c.x, camera.position.z - c.z) > 2.4;
}

function updateCamera(dt){
  if (!player.onFoot && camMode === 0){ updateChase(dt); return; }
  const m = player.onFoot ? FOOT_CAM : CAM_MODES[camMode];
  let px, pz, yaw, spd;
  if (player.onFoot){ px = player.fx; pz = player.fz; yaw = player.fyaw; spd = 0; }
  else { px = player.car.x; pz = player.car.z; yaw = player.car.yaw; spd = player.car.speed; }
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const tx = px + fx * m.look, tz = pz + fz * m.look;
  const desired = new THREE.Vector3(
    px - fx * m.back,
    m.up + (camMode === 2 ? 1.2 : 0),
    pz - fz * m.back
  );
  // don't let the camera sit inside a building
  {
    const from = new THREE.Vector3(px, 1.9, pz);
    const dir = desired.clone().sub(from);
    const len = dir.length();
    dir.normalize();
    let cut = len;
    for (let s = 1.0; s < len; s += 0.8){
      if (hit(from.x + dir.x * s, from.z + dir.z * s, 0.5)){ cut = Math.max(2.2, s - 0.8); break; }
    }
    desired.copy(from).addScaledVector(dir, cut);
    footAvatar.visible = player.onFoot && cut > 3.0;
  }
  if (!camInit){ camPos.copy(desired); camTarget.set(tx, 1.2, tz); camInit = true; }
  const k = 1 - Math.exp(-7 * dt);
  camPos.lerp(desired, k);
  /* when a wall behind the car forces the camera in close it can end up
     inside the body and fill the screen with a grey slab: hide it there */
  if (!player.onFoot && player.car && player.car.group){
    const d = Math.hypot(camPos.x - player.car.x, camPos.z - player.car.z);
    player.car.group.visible = d > 2.4;
  }
  camTarget.lerp(new THREE.Vector3(tx, 1.4, tz), k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  const fov = 62 + Math.min(10, Math.abs(spd) * 0.32);
  if (Math.abs(camera.fov - fov) > 0.2){ camera.fov = fov; camera.updateProjectionMatrix(); }
}

/* ---------------- HUD ---------------- */
const speedEl = $('speed'), gearEl = $('gearNo'), indLEl = $('indL'), indREl = $('indR'), carNameEl = $('carName'), objTitleEl = $('objTitle'), objDistEl = $('objDist'), arrowEl = $('arrow');
const mapCtx = $('map').getContext('2d');
let hudT = 0;

function updateHUD(dt){
  hudT += dt;
  const inCar = !player.onFoot;
  const spd = inCar ? Math.abs(player.car.speed) * 3.6 : 0;
  speedEl.textContent = Math.round(spd);
  if (gearEl) gearEl.textContent = player.onFoot ? '—' : String((player.car && player.car.gearNo) || 1);
  if (indLEl){
    const blinkOn = (performance.now() % 760) < 400;
    const left = !player.onFoot && player.car && (input.hazard || player.car.steerAngle > 0.12) && blinkOn;
    const right = !player.onFoot && player.car && (input.hazard || player.car.steerAngle < -0.12) && blinkOn;
    indLEl.classList.toggle('on', !!left);
    indREl.classList.toggle('on', !!right);
  }
  if (carNameEl) carNameEl.textContent = inCar ? player.car.name : 'ماشي على رجلك';

  if (performance.now() < toastUntil){
    objDistEl.textContent = '';
    return;
  }
  const m = mission[missionIndex];
  if (!m) { objTitleEl.textContent = 'خلصت الجولة 🎉'; objDistEl.textContent = 'اتفسح براحتك'; arrowEl.style.opacity = 0; return; }
  const px = inCar ? player.car.x : player.fx;
  const pz = inCar ? player.car.z : player.fz;
  const dx = m.x - px, dz = m.z - pz;
  const dist = Math.hypot(dx, dz);
  objTitleEl.textContent = 'روح: ' + m.name;
  objDistEl.textContent = Math.round(dist) + ' متر';
  const yaw = inCar ? player.car.yaw : player.fyaw;
  const fwdAngle = Math.atan2(-Math.sin(yaw), -Math.cos(yaw));
  const tgtAngle = Math.atan2(dx, dz);
  let rel = tgtAngle - fwdAngle;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  arrowEl.style.opacity = 1;
  arrowEl.style.transform = `rotate(${-rel * 180 / Math.PI}deg)`;

  if (dist < 18 && inCar){
    toast('وصلت: ' + m.name + ' ✓');
    missionIndex++;
  }
  if (hudT > 0.1){ hudT = 0; drawMap(); }
}

function drawMap(){
  const S = 236;
  const X0 = -275, X1 = 275, Z0 = -340, Z1 = 275;
  const k = Math.min(S / (X1 - X0), S / (Z1 - Z0));
  const mx = (x) => (x - X0) * k + (S - (X1 - X0) * k) / 2;
  const mz = (z) => (z - Z0) * k + (S - (Z1 - Z0) * k) / 2;
  const px = player.onFoot ? player.fx : player.car.x;
  const pz = player.onFoot ? player.fz : player.car.z;
  const yaw = player.onFoot ? player.fyaw : player.car.yaw;
  mapCtx.setTransform(1, 0, 0, 1, 0, 0);
  mapCtx.fillStyle = '#2a3a3a';
  mapCtx.fillRect(0, 0, S, S);
  // the Nile
  mapCtx.fillStyle = '#2f7f9e';
  mapCtx.fillRect(0, 0, S, mz(-268));
  // blocks
  mapCtx.fillStyle = '#3c4a58';
  for (const b of blockRects){
    mapCtx.fillRect(mx(b.x0), mz(b.z0), (b.x1 - b.x0) * k, (b.z1 - b.z0) * k);
  }
  // roads
  mapCtx.strokeStyle = '#8fa3b6';
  mapCtx.lineWidth = 2.5;
  for (const x of ROADS){
    mapCtx.beginPath(); mapCtx.moveTo(mx(x), mz(-270)); mapCtx.lineTo(mx(x), mz(275)); mapCtx.stroke();
  }
  for (const z of ROADS){
    mapCtx.beginPath(); mapCtx.moveTo(mx(-270), mz(z)); mapCtx.lineTo(mx(270), mz(z)); mapCtx.stroke();
  }
  // target
  const m = mission[missionIndex];
  if (m){
    mapCtx.fillStyle = '#ffcf4d';
    mapCtx.beginPath(); mapCtx.arc(mx(m.x), mz(m.z), 5, 0, 7); mapCtx.fill();
    mapCtx.strokeStyle = 'rgba(255,207,77,.5)'; mapCtx.lineWidth = 2;
    mapCtx.beginPath(); mapCtx.arc(mx(m.x), mz(m.z), 9, 0, 7); mapCtx.stroke();
  }
  // player
  mapCtx.save();
  mapCtx.translate(mx(px), mz(pz));
  mapCtx.rotate(-yaw);
  mapCtx.fillStyle = '#ff5a4d';
  mapCtx.beginPath();
  mapCtx.moveTo(0, -8); mapCtx.lineTo(5.5, 6); mapCtx.lineTo(0, 3); mapCtx.lineTo(-5.5, 6);
  mapCtx.closePath(); mapCtx.fill();
  mapCtx.restore();
}

/* ---------------- main loop ---------------- */
function frame(){
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  frames++; fpsT += dt;
  if (fpsT > 0.5){ fps = frames / fpsT; frames = 0; fpsT = 0; }

  if (player.onFoot) updateFoot(dt); else updatePlayerCar(dt);
  wrapRoad();
  updateTraffic(dt);
  updatePolice(dt);
  updatePeds(dt);
  updateCamera(dt);
  updateHUD(dt);

  // water shimmer
  if (world.waterTex){
    world.waterTex.offset.x += dt * 0.006;
    world.waterTex.offset.y += dt * 0.011;
  }
  /* the clock tower keeps the real time */
  if (world.clockTex && performance.now() - clockTick > 15000){
    clockTick = performance.now();
    drawClock(world.clockTex.image, new Date());
    world.clockTex.needsUpdate = true;
  }
  if (world.waterStreakTex) world.waterStreakTex.offset.y = (world.waterStreakTex.offset.y - dt * 0.012) % 1;
  for (const f of world.feluccas){
    f.g.position.y = Math.sin(performance.now() / 1400 + f.phase) * 0.25;
    f.g.rotation.z = Math.sin(performance.now() / 1700 + f.phase) * 0.02;
  }
  updateMoon();
  updateDust(dt);
  if (!player.onFoot && player.car){
    const cy = player.car.yaw;
    carLamp.position.set(player.car.x + Math.sin(cy) * 2.4, 3.0, player.car.z + Math.cos(cy) * 2.4);
    carLamp.intensity = 16;
  } else carLamp.intensity = 0;
  fx.update(dt, player.onFoot ? null : player.car, {
    braking: !!input.brake,
    gas: !!input.gas,
    slip: player.onFoot ? 0 : (player.car.slip || 0),
    offRoad: !player.onFoot && !!player.car.offRoad
  });
  /* directional fog tint: looking south into the city warms and lifts the
     fog; looking north over the Nile it goes darker and bluer */
  camera.getWorldDirection(_camFwd);
  _fogTarget.lerpColors(FOG_RIVER, FOG_CITY, THREE.MathUtils.clamp(0.5 + _camFwd.z * 0.5, 0, 1));
  scene.fog.color.lerp(_fogTarget, 1 - Math.exp(-2 * dt));
  /* engine sound follows the gearbox state the physics already computed */
  {
    const inCar = !player.onFoot && player.car;
    const spd = inCar ? Math.abs(player.car.speed) : 0;
    const slip = inCar ? Math.abs(player.car.vLat || 0) : 0;
    const thr = inCar ? ((input.gas ? 1 : 0) * 0.85 + (input.brake && spd > 1 ? 0.15 : 0)) : 0;
    if (inCar && player.car.rpmShown !== undefined){
      rpmShown += (player.car.rpmShown - rpmShown) * (1 - Math.exp(-dt * 14));
    }
    if (audio.ready) audio.update(rpmShown, muted ? 0 : thr, spd, slip);
  }

  renderer.render(scene, camera);
}


/* ---------------- the real Emgrand ----------------
   models/emgrand.glb is the CC BY scan from teenlin3, decimated and with its
   textures turned into webp. It replaces the box body of the Emgrand only;
   the plates, wheels, lights and the whole makeCar contract stay as they are. */
function loadEmgrand(){
  const loader = new GLTFLoader();
  loader.load('./models/emgrand.glb', (gltf) => {
    const src = gltf.scene;
    const b0 = new THREE.Box3().setFromObject(src);
    const s0 = b0.getSize(new THREE.Vector3());
    const longest = Math.max(s0.x, s0.z);
    const scale = 4.62 / longest;
    src.scale.setScalar(scale);
    // the scan's nose sits at +z and the car's forward is -z, so the instance
    // gets a half turn; the source scene stays unrotated so the turn is not doubled
    src.updateMatrixWorld(true);
    const b1 = new THREE.Box3().setFromObject(src);
    const c1 = b1.getCenter(new THREE.Vector3());
    src.position.x -= c1.x;
    src.position.z -= c1.z;
    src.position.y -= b1.min.y;
    /* The scan ships one material with no base colour texture at all: just a
       metalness/roughness map, which renders as dull dark metal. Give it a dark
       car paint and a gloss instead, and it reads as a painted body. */
    /* matte it down: the scan's own surface is wavy, so a glossy paint
       reflects that wobble as pale smears across the boot and roof. A rougher,
       less metallic paint spreads the highlight instead of showing the dents. */
    const paint = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.052, 0.056, 0.063),
      metalness: 0.05, roughness: 0.62, envMapIntensity: 0.16
    });
    src.traverse(o => { if (o.isMesh) o.material = paint; });
    /* tail lights: a tapered lens that follows the boot and wraps the quarter,
       dark red glass with a dim light behind it, not a flat glowing block */
    const lensMat = new THREE.MeshStandardMaterial({
      color: 0x4a0808, emissive: 0x8f0b06, emissiveIntensity: 0.55,
      roughness: 0.22, metalness: 0.05
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x3a0303, emissive: 0xd21208, emissiveIntensity: 0.85, roughness: 0.4
    });
    const lensShape = new THREE.Shape();
    lensShape.moveTo(0.00, 0.000);
    lensShape.lineTo(0.30, 0.012);
    lensShape.lineTo(0.335, 0.075);
    lensShape.lineTo(0.325, 0.108);
    lensShape.lineTo(0.02, 0.092);
    lensShape.lineTo(0.00, 0.070);
    lensShape.closePath();
    const lensGeo = new THREE.ExtrudeGeometry(lensShape, {
      depth: 0.028, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012,
      bevelSegments: 2, curveSegments: 4
    });
    const coreGeo = new THREE.BoxGeometry(0.20, 0.035, 0.02);
    const wrapGeo = new THREE.BoxGeometry(0.035, 0.085, 0.10);
    let swapped = 0, tris = 0;
    src.traverse(o => { if (o.isMesh && o.geometry && o.geometry.index) tris += o.geometry.index.count / 3; });
    for (const c of cars){
      if (c.typeKey !== 'emgrand' || !c.glbSlot) continue;
      if (c.glbSlot.children.length) continue;
      const inst = src.clone(true);
      inst.rotation.y = Math.PI;   // nose at +z in the scan, car forward is -z
      c.glbSlot.add(inst);
      for (const sx of [-1, 1]){
        const lens = new THREE.Mesh(lensGeo, lensMat);
        lens.name = 'taillamp';
        lens.position.set(sx * 0.60, 0.845, 2.245);
        if (sx > 0) lens.scale.x = -1;      // mirror to the other side
        c.glbSlot.add(lens);
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.set(sx * 0.44, 0.898, 2.272);
        c.glbSlot.add(core);
        const wrap = new THREE.Mesh(wrapGeo, lensMat);
        wrap.position.set(sx * 0.845, 0.898, 2.205);
        c.glbSlot.add(wrap);
      }
      /* hide the whole procedural body, not just its main mesh: the plates,
         the rear light bars and the indicators are separate meshes and they
         were still drawing as red rectangles under the model */
      if (c.body) for (const ch of c.body.children) if (ch !== c.glbSlot) ch.visible = false;
      if (c.indL) c.indL.visible = false;
      if (c.indR) c.indR.visible = false;
      c.glbModel = true;   // the scan carries its own lights, so never blink the boxes back on
      if (c.bodyMesh) c.bodyMesh.visible = false;
      if (c.wheels) for (const w of c.wheels) w.pivot.visible = false;  // the model has its own
      /* the scan carries its own Egyptian plate on both ends, so no extra mesh */
      swapped++;
    }
    window.__emgrand = { swapped, scale: +scale.toFixed(3), tris: Math.round(tris) };
  }, undefined, (e) => { window.__emgrand = { error: String((e && e.message) || e) }; });
}
loadEmgrand();

/* ---------------- start ---------------- */
renderer.render(scene, camera);
$('loadNote').textContent = 'المنصورة جاهزة — ' + Math.round(1000 / Math.max(fps, 1)) + 'ms للفريم';
const beginBtn = $('begin');
beginBtn.addEventListener('click', () => {
  initAudio();
  $('start').style.display = 'none';
  started = true;
  clock.getDelta();
});

/* debug hook for automated checks */
window.__G = {
  renderer, scene, camera, THREE,
  get fps(){ return fps; },
  get player(){ return player; },
  get cars(){ return cars; },
  get missionIndex(){ return missionIndex; },
  get engineFreq(){ return rpmShown / 30; },
  get gear(){ return gearNo + 1; },
  get rpm(){ return Math.round(rpmShown); },
  get audioReady(){ return audio.ready; },
  get audioFailed(){ return audio.failed; },
  input, toggleVehicle, world, crime, policeCars,
  setInput(k, v){ input[k] = v; },
  /* headless physics driver: runs the car update without rendering, so
     acceleration and braking can be measured independently of frame rate */
  sim(seconds, dt = 1/120){
    const c = player.car; if (!c) return null;
    const n = Math.round(seconds / dt);
    for (let i = 0; i < n; i++) updatePlayerCar(dt);
    return { speed: c.speed, x: c.x, z: c.z, yaw: c.yaw, vLat: c.vLat };
  },
  resetCar(x, z, yaw){
    const c = player.car; if (!c) return null;
    c.x = x; c.z = z; c.yaw = yaw; c.speed = 0; c.vx = 0; c.vz = 0; c.vLat = 0;
    c.yawRate = 0; c.steerAngle = 0; c.spin = 0;
    return true;
  },
  teleport(x, z, yaw){ if (player.car){ player.car.x = x; player.car.z = z; player.car.yaw = yaw; player.car.speed = 0; player.car.vx = 0; player.car.vz = 0; player.car.vLat = 0; player.car.yawRate = 0; player.car.steerAngle = 0; } }
};

frame();
