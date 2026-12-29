import * as THREE from 'three';

/* Small driver-seat effects that read at 720p:
   - headlight pool on the road (one additive quad, no extra lights)
   - brake glow on the road behind the car
   - tyre marks when the rear breaks away
   - dust when the car leaves the tarmac
   Everything here is 3 extra draw calls total. */

function poolTexture(){
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
  x.globalCompositeOperation = 'lighter';
  for (const cx of [c.width * 0.30, c.width * 0.70]){
    const g = x.createRadialGradient(cx, c.height * 0.26, 2, cx, c.height * 0.34, c.height * 0.58);
    g.addColorStop(0, 'rgba(255,244,214,0.95)');
    g.addColorStop(0.32, 'rgba(255,230,176,0.42)');
    g.addColorStop(1, 'rgba(255,220,150,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, c.width, c.height);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture(){
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 1, 32, 32, 31);
  g.addColorStop(0, 'rgba(210,196,168,0.85)');
  g.addColorStop(1, 'rgba(210,196,168,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createFx(scene, opts = {}){
  /* in daylight there is no headlight pool and no brake glow on the road:
     additive light on sunlit asphalt just reads as a pale patch of tarmac */
  const poolOn = opts.headlightPool !== false;
  const pool = poolTexture();

  /* ---- headlight pool ---- */
  const hlRig = new THREE.Group();
  const hl = new THREE.Mesh(
    new THREE.PlaneGeometry(10, 22),
    new THREE.MeshBasicMaterial({
      map: pool, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, opacity: 0.34
    })
  );
  hl.rotation.x = -Math.PI / 2;
  hl.position.set(0, 0.05, -10.5);
  hl.renderOrder = 3;
  hlRig.add(hl);
  hlRig.visible = false;
  scene.add(hlRig);

  /* ---- brake glow ---- */
  const brake = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 3.6),
    new THREE.MeshBasicMaterial({
      map: pool, color: 0xff2a12, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, opacity: 0.55
    })
  );
  brake.rotation.x = -Math.PI / 2;
  brake.renderOrder = 3;
  brake.visible = false;
  scene.add(brake);

  /* ---- tyre marks ---- */
  const SKID = 280;
  const skidPos = new Float32Array(SKID * 18);
  const skidGeo = new THREE.BufferGeometry();
  skidGeo.setAttribute('position', new THREE.BufferAttribute(skidPos, 3).setUsage(THREE.DynamicDrawUsage));
  const skidMesh = new THREE.Mesh(skidGeo, new THREE.MeshBasicMaterial({
    color: 0x05070a, transparent: true, opacity: 0.6, depthWrite: false
  }));
  skidMesh.frustumCulled = false;
  skidMesh.renderOrder = 1;
  scene.add(skidMesh);
  let skidIdx = 0;
  let skidCount = 0;

  function pushSkid(x0, z0, x1, z1, half){
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.02) return;
    const nx = -dz / len * half, nz = dx / len * half;
    const y = 0.035;
    const ax = x0 + nx, az = z0 + nz, bx = x0 - nx, bz = z0 - nz;
    const cx = x1 - nx, cz = z1 - nz, ex = x1 + nx, ez = z1 + nz;
    const o = skidIdx * 18;
    skidPos[o] = ax; skidPos[o + 1] = y; skidPos[o + 2] = az;
    skidPos[o + 3] = bx; skidPos[o + 4] = y; skidPos[o + 5] = bz;
    skidPos[o + 6] = cx; skidPos[o + 7] = y; skidPos[o + 8] = cz;
    skidPos[o + 9] = ax; skidPos[o + 10] = y; skidPos[o + 11] = az;
    skidPos[o + 12] = cx; skidPos[o + 13] = y; skidPos[o + 14] = cz;
    skidPos[o + 15] = ex; skidPos[o + 16] = y; skidPos[o + 17] = ez;
    skidIdx = (skidIdx + 1) % SKID;
    if (skidCount < SKID) skidCount++;
    skidGeo.setDrawRange(0, skidCount * 6);
    skidGeo.attributes.position.needsUpdate = true;
  }
  const lastWheel = [null, null];

  /* ---- dust ---- */
  const DN = 90;
  const dPos = new Float32Array(DN * 3);
  const dVel = new Float32Array(DN * 3);
  const dLife = new Float32Array(DN);
  for (let i = 0; i < DN; i++) dPos[i * 3 + 1] = -100;
  const dGeo = new THREE.BufferGeometry();
  dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3).setUsage(THREE.DynamicDrawUsage));
  const dust = new THREE.Points(dGeo, new THREE.PointsMaterial({
    map: dotTexture(), size: 2.2, transparent: true, opacity: 0.3,
    depthWrite: false, color: 0xc4b49a, sizeAttenuation: true
  }));
  dust.frustumCulled = false;
  scene.add(dust);
  let dIdx = 0;

  function spawnDust(x, y, z, spd){
    const o = dIdx * 3;
    dPos[o] = x + (Math.random() - 0.5) * 1.2;
    dPos[o + 1] = y + 0.15;
    dPos[o + 2] = z + (Math.random() - 0.5) * 1.2;
    dVel[o] = (Math.random() - 0.5) * 1.6;
    dVel[o + 1] = 0.8 + Math.random() * 1.2;
    dVel[o + 2] = (Math.random() - 0.5) * 1.6;
    dLife[dIdx] = 0.7 + Math.random() * 0.5;
    dIdx = (dIdx + 1) % DN;
  }

  /* ---- exhaust ---- */
  const EN = 44;
  const ePos = new Float32Array(EN * 3);
  const eVel = new Float32Array(EN * 3);
  const eLife = new Float32Array(EN);
  for (let i = 0; i < EN; i++) ePos[i * 3 + 1] = -100;
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3).setUsage(THREE.DynamicDrawUsage));
  const exhaust = new THREE.Points(eGeo, new THREE.PointsMaterial({
    map: dotTexture(), size: 1.3, transparent: true, opacity: 0.20,
    depthWrite: false, color: 0x9a9a9a, sizeAttenuation: true
  }));
  exhaust.frustumCulled = false;
  scene.add(exhaust);
  let eIdx = 0, eTimer = 0;

  function spawnExhaust(x, z, yaw){
    const o = eIdx * 3;
    ePos[o] = x;
    ePos[o + 1] = 0.26;
    ePos[o + 2] = z;
    eVel[o] = Math.sin(yaw) * 1.4 + (Math.random() - 0.5) * 0.5;
    eVel[o + 1] = 0.25 + Math.random() * 0.3;
    eVel[o + 2] = Math.cos(yaw) * 1.4 + (Math.random() - 0.5) * 0.5;
    eLife[eIdx] = 0.5 + Math.random() * 0.4;
    eIdx = (eIdx + 1) % EN;
  }

  let t = 0;
  function update(dt, car, st){
    t += dt;
    if (!car){
      hlRig.visible = false; brake.visible = false;
      lastWheel[0] = lastWheel[1] = null;
    } else {
      hlRig.visible = poolOn;
      hlRig.position.set(car.x, 0, car.z);
      hlRig.rotation.y = car.yaw;
      /* tail lights are on all night; they flare when he brakes */
      brake.visible = poolOn;
      brake.material.opacity = (st.braking && Math.abs(car.speed) > 0.4) ? 0.34 : 0.05;
      brake.position.set(
        car.x + Math.sin(car.yaw) * (car.len * 0.5 + 1.9),
        0.045,
        car.z + Math.cos(car.yaw) * (car.len * 0.5 + 1.9)
      );
      brake.rotation.z = 0;
      brake.rotation.y = 0;

      /* tyre marks from the two rear wheels */
      const slip = st.slip || 0;
      if (slip > 3.0 && Math.abs(car.speed) > 3){
        const f = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
        const r = { x: -f.z, z: f.x };
        const back = car.len * 0.33, halfTrack = car.wid * 0.46;
        for (let i = 0; i < 2; i++){
          const s = i === 0 ? 1 : -1;
          const wx = car.x - f.x * back + r.x * halfTrack * s;
          const wz = car.z - f.z * back + r.z * halfTrack * s;
          if (lastWheel[i]) pushSkid(lastWheel[i][0], lastWheel[i][1], wx, wz, 0.13);
          lastWheel[i] = [wx, wz];
        }
      } else {
        lastWheel[0] = lastWheel[1] = null;
      }

      /* exhaust: a puff when he pulls away or stands on it */
      if (st.gas && Math.abs(car.speed) < 12){
        eTimer -= dt;
        if (eTimer <= 0){
          eTimer = 0.055;
          const f = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
          const r = { x: -f.z, z: f.x };
          spawnExhaust(
            car.x - f.x * (car.len * 0.5 + 0.05) - r.x * 0.35,
            car.z - f.z * (car.len * 0.5 + 0.05) - r.z * 0.35,
            car.yaw
          );
        }
      }

      /* dust off the tarmac */
      if (st.offRoad && Math.abs(car.speed) > 5 && Math.random() < 0.7){
        const f = { x: -Math.sin(car.yaw), z: -Math.cos(car.yaw) };
        spawnDust(car.x - f.x * car.len * 0.4, 0, car.z - f.z * car.len * 0.4, car.speed);
      }
    }

    /* advance dust */
    for (let i = 0; i < DN; i++){
      if (dLife[i] <= 0) continue;
      dLife[i] -= dt;
      const o = i * 3;
      dPos[o] += dVel[o] * dt;
      dPos[o + 1] += dVel[o + 1] * dt;
      dPos[o + 2] += dVel[o + 2] * dt;
      dVel[o + 1] -= 0.4 * dt;
      if (dLife[i] <= 0) dPos[o + 1] = -100;
    }
    dGeo.attributes.position.needsUpdate = true;

    /* advance exhaust */
    for (let i = 0; i < EN; i++){
      if (eLife[i] <= 0) continue;
      eLife[i] -= dt;
      const o = i * 3;
      ePos[o] += eVel[o] * dt;
      ePos[o + 1] += eVel[o + 1] * dt;
      ePos[o + 2] += eVel[o + 2] * dt;
      eVel[o + 1] -= 0.15 * dt;
      if (eLife[i] <= 0) ePos[o + 1] = -100;
    }
    eGeo.attributes.position.needsUpdate = true;
  }

  return { update, pushSkid };
}
