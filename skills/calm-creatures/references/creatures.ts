// Copy-ready creature code, lightly generalised from the Calm koi-pond app (src/fish.ts, main.ts).
// Three.js r187 + TypeScript. Calm's numbers are kept as defaults; where code was generalised the
// comment says what Calm used.
//
// Helpers this file expects you to provide (Calm names in brackets):
//   floorAt(x, z)            ground height under water          [terrainHeight in world.ts]
//   isWater(x, z, margin)    true if (x,z) is water, margin in m [isWater in world.ts]
//   WATER_Y                  water surface height                [POND.level, 0 in Calm]
//   rand()                   seeded 0..1 generator, one per species [mulberry32(sp.seed) in noise.ts]
//   night()                  0 day .. 1 night                    [G.uNight.value]
// Shader side: FISH_DEFORM (fish-deform.glsl), vnoise (NOISE chunk) and lightSurfaceEx (calm-3d-look).
import * as THREE from 'three';

// ============================================================================ 1. species template
export interface FishShape {
  w?: number; h?: number;            // body width / depth multipliers
  headW?: number; headFlat?: number; // broad, flat head (catfish)
  tail?: number; tailSpread?: number; tailFork?: number; doubleTail?: boolean;
  dorsal?: number; pectoral?: number;
  barbels?: [number, number][];      // [length, side angle] whisker pairs
}
export interface Species {
  id: string; code: number; count: number; seed: number;
  size: [number, number]; depth: [number, number]; bottom?: boolean; minDepth: number;
  speed: number; shy: number; wander: number;
  sep: number; flock: number; coh: number; align: number;
  surface: [number, number] | null; lure: number; bite: number;
  home?: { x: number; z: number; r: number }; night?: number;
  shape: FishShape;
}
// Values for all six Calm fish: species.json.

// ============================================================================ 2. geometry
/** Lathed body (30 segments x 16 rings) + forked tail + dorsal + pectorals + optional whiskers.
 *  Unit length, nose at +x 0.5. Adds aPart (0 body, 1 tail/dorsal/whiskers, 2 pectorals). */
export function fishGeometry(sh: FishShape = {}) {
  const W = sh.w ?? 1, H = sh.h ?? 1, headW = sh.headW ?? 0, headFlat = sh.headFlat ?? 0;
  const pos: number[] = [], nrm: number[] = [], part: number[] = [], idx: number[] = [];
  const segs = 30, rings = 16;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, x = -0.5 + t;                                   // 0 tail .. 1 nose
    const body = Math.pow(Math.sin(Math.PI * Math.pow(t, 1.36)), 0.6);  // fullest just ahead of the middle
    const head = THREE.MathUtils.smoothstep(t, 0.55, 0.9);
    const w = (0.01 + 0.115 * body) * W * (1 + headW * head), h = (0.008 + 0.09 * body) * H * (1 - headFlat * head);
    for (let j = 0; j <= rings; j++) {
      const a = (j / rings) * Math.PI * 2, cy = Math.cos(a), sz = Math.sin(a);
      pos.push(x, cy * h * (cy > 0 ? 1 : 0.8), sz * w);                 // belly a little flatter than the back
      nrm.push(0, cy, sz); part.push(0);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < rings; j++) {
    const a = i * (rings + 1) + j, b = a + rings + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const fan = (cx: number, cy: number, cz: number, pts: [number, number][], p: number, y = 0) => {
    const base = pos.length / 3;
    pos.push(cx, cy, cz); nrm.push(0, 1, 0); part.push(p);
    for (const [px, pz] of pts) { pos.push(px, y, pz); nrm.push(0, 1, 0); part.push(p); }
    for (let k = 1; k < pts.length; k++) idx.push(base, base + k, base + k + 1);
  };
  const fanXY = (cx: number, cy: number, pts: [number, number][], p: number, z = 0) => {   // upright fins
    const base = pos.length / 3;
    pos.push(cx, cy, 0); nrm.push(0, 0, 1); part.push(p);
    for (const [px, py] of pts) { pos.push(px, py, z * Math.min(1, Math.abs(px - cx) * 4)); nrm.push(0, 0, 1); part.push(p); }
    for (let k = 1; k < pts.length; k++) idx.push(base, base + k, base + k + 1);
  };
  // tail: two rounded lobes with a fork between them
  const tail: [number, number][] = [];
  for (let k = 0; k <= 20; k++) {
    const s = -1 + (2 * k) / 20;
    const lobe = 1 - 0.5 * (sh.tailFork ?? 1) * Math.exp(-s * s * 9);
    const tip = Math.sin(Math.abs(s) * Math.PI);
    const reach = (0.13 + 0.15 * lobe * (0.55 + 0.45 * tip)) * (sh.tail ?? 1);
    tail.push([-0.44 - reach * Math.cos(s * 1.15), Math.sin(s * 1.15) * 0.21 * (0.5 + 0.5 * lobe) * (sh.tailSpread ?? 1) * Math.min(1.6, H)]);
  }
  if (sh.doubleTail) { fanXY(-0.43, 0, tail, 1, 0.09); fanXY(-0.43, 0, tail, 1, -0.09); } else fanXY(-0.43, 0, tail, 1);
  // dorsal: rises behind the head, trails off towards the tail
  const hAt = (x: number) => (0.008 + 0.09 * Math.pow(Math.sin(Math.PI * Math.pow(x + 0.5, 1.36)), 0.6)) * H;
  const dorsal: [number, number][] = [];
  for (let k = 0; k <= 10; k++) {
    const x = 0.12 - (k / 10) * 0.42;
    const rise = Math.sin(Math.min(1, (k / 10) * 2.2) * Math.PI / 2) * (1 - (k / 10) * 0.55);
    dorsal.push([x, hAt(x) - 0.012 + 0.065 * rise * (sh.dorsal ?? 1)]);
  }
  dorsal.push([-0.3, hAt(-0.3) - 0.012]);
  fanXY(-0.05, hAt(-0.05) - 0.02, dorsal, 1);
  // pectorals (scaled about their root by sh.pectoral)
  const pe = sh.pectoral ?? 1;
  for (const side of [-1, 1]) {
    const pts: [number, number][] = [[0.22, side * 0.09], [0.15, side * 0.21], [0.06, side * 0.24], [0.02, side * 0.18], [0.08, side * 0.09]];
    const zr = side * 0.08 * (pe !== 1 ? W : 1);
    fan(0.2, -0.03, zr, pts.map(([x, z]) => [0.2 + (x - 0.2) * pe, zr + (z - side * 0.08) * pe]), 2, -0.035 * (pe !== 1 ? H : 1));
  }
  // whiskers: thin tapering strips from the corners of the mouth
  for (const [len, ang] of sh.barbels ?? []) for (const side of [-1, 1]) {
    const base = pos.length / 3, x0 = 0.47, z0 = side * 0.03 * W * (1 + headW), y0 = -0.01, n = 6;
    for (let k = 0; k <= n; k++) {
      const t = k / n, wdt = 0.008 * (1 - t * 0.85);
      const x = x0 - Math.cos(ang) * len * t, z = z0 + side * Math.sin(ang) * len * t, y = y0 - 0.03 * t * t;
      pos.push(x, y + wdt, z, x, y - wdt, z); nrm.push(0, 1, 0, 0, 1, 0); part.push(1, 1);
      if (k) { const a = base + (k - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(idx);
  return g;
}

/** One InstancedMesh per species, MAX instances allocated, mesh.count = live count. */
export function makeSchoolMesh(sp: Species, material: THREE.ShaderMaterial, MAX = 24) {
  const geo = fishGeometry(sp.shape);
  const aFish = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);   // phase, seed, bend, speed
  aFish.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aFish', aFish);
  material.defines = { ...material.defines, SPECIES: sp.code };
  const mesh = new THREE.InstancedMesh(geo, material, MAX);
  mesh.name = sp.id;
  mesh.frustumCulled = false;   // instances move far from the base bounding sphere
  return { mesh, aFish };
}

// ============================================================================ 3. boids update core
export interface Fish {
  p: THREE.Vector3; v: THREE.Vector2;   // v is (x, z) velocity
  heading: number; wander: number; phase: number; bend: number; panic: number;
  seed: number; size: number; depth: number; rise: number;
}
export interface Disturbance { x: number; z: number; strength: number; time: number }
export interface World { floorAt(x: number, z: number): number; isWater(x: number, z: number, m: number): boolean; WATER_Y: number; centre: { x: number; z: number } }

const _t = new THREE.Vector2();
/** Steering force for one fish (not steered by the player). Calm weights inline. */
export function fishForce(i: number, fish: Fish[], n: number, sp: Species, w: World, rand: () => number,
  dt: number, time: number, disturbances: Disturbance[], attractor: THREE.Vector2 | null, out: THREE.Vector2) {
  const k = fish[i];
  out.set(0, 0);
  // separation (inside sp.sep, weight 3.5 * 0.75 at contact) + alignment/cohesion (inside sp.flock)
  const align = new THREE.Vector2(), coh = new THREE.Vector2();
  let cnt = 0;
  for (let j = 0; j < n; j++) {
    if (j === i) continue;
    const o = fish[j], dx = o.p.x - k.p.x, dz = o.p.z - k.p.z, d = Math.hypot(dx, dz);
    if (d < sp.sep && d > 1e-4) out.add(_t.set(-dx / d, -dz / d).multiplyScalar((sp.sep - d) * 3.5 / sp.sep * 0.75));
    if (d < sp.flock) { align.add(o.v); coh.add(_t.set(o.p.x, o.p.z)); cnt++; }
  }
  if (cnt) {
    align.divideScalar(cnt).sub(k.v).multiplyScalar(sp.align);
    coh.divideScalar(cnt).sub(_t.set(k.p.x, k.p.z)).multiplyScalar(sp.coh);
    out.add(align).add(coh);
  }
  // wander: a heading that random-walks, pulling with weight 0.35
  k.wander += (rand() - 0.5) * dt * sp.wander;
  if (sp.home) {   // home waters: pull back once outside r, up to 1.2
    const dx = sp.home.x - k.p.x, dz = sp.home.z - k.p.z, dh = Math.hypot(dx, dz);
    if (dh > sp.home.r) out.add(_t.set(dx / dh, dz / dh).multiplyScalar(Math.min(1.2, (dh - sp.home.r) * 0.4)));
  }
  out.add(_t.set(Math.cos(k.wander), Math.sin(k.wander)).multiplyScalar(0.35));
  // depth probes: ahead 1.2 m (w 1.6) and +-0.6 rad at 0.9 m (w 1.0); push down the floor gradient
  const speed = Math.max(k.v.length(), 1e-3), hx = k.v.x / speed, hz = k.v.y / speed;
  for (const [ang, dist, wt] of [[0, 1.2, 1.6], [0.6, 0.9, 1.0], [-0.6, 0.9, 1.0]] as const) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const px = k.p.x + (hx * c - hz * s) * dist, pz = k.p.z + (hx * s + hz * c) * dist;
    const depth = w.WATER_Y - w.floorAt(px, pz);            // Calm: -terrainHeight (water at y 0)
    if (depth < sp.minDepth) {
      const e = 0.25;
      const gx = w.floorAt(px + e, pz) - w.floorAt(px - e, pz), gz = w.floorAt(px, pz + e) - w.floorAt(px, pz - e);
      const gl = Math.hypot(gx, gz) || 1;
      out.add(_t.set(-gx / gl, -gz / gl).multiplyScalar(wt * 2.2 * Math.min(1, (sp.minDepth - depth) * 2)));
    }
  }
  // stranded in very shallow water: head for the pond centre (Calm centre (0, -1)), weight 3
  if (w.WATER_Y - w.floorAt(k.p.x, k.p.z) < sp.minDepth * 0.65)
    out.add(_t.set(w.centre.x - k.p.x, w.centre.z - k.p.z).normalize().multiplyScalar(3));
  // flee disturbances: radius 3.4 m, lasting 1.6 s, force x7; panic = min(1, s*1.5*shy)
  for (const d of disturbances) {
    const age = time - d.time;
    if (age > 1.6) continue;
    const dx = k.p.x - d.x, dz = k.p.z - d.z, dist = Math.hypot(dx, dz);
    if (dist > 3.4 || dist < 1e-4) continue;
    const s = (1 - dist / 3.4) * d.strength * (1 - age / 1.6);
    out.add(_t.set(dx / dist, dz / dist).multiplyScalar(s * 7));
    k.panic = Math.max(k.panic, Math.min(1, s * 1.5 * sp.shy));
  }
  // come to a held pointer / float once calm (panic < 0.25), between 0.5 m and sp.lure
  if (attractor && k.panic < 0.25) {
    const dx = attractor.x - k.p.x, dz = attractor.y - k.p.z, dist = Math.hypot(dx, dz);
    if (dist > 0.5 && dist < sp.lure) out.add(_t.set(dx / dist, dz / dist).multiplyScalar(1.3 * Math.min(1, dist / 1.5)));
  }
  // (food: calm fish (panic < 0.3) steer to the nearest pellet within 9 m (3 m for bottom fish),
  //  force 2.4 * min(1, dist/0.8 + 0.3), rise = smoothstep(2.2, 0.6, dist). See fish.ts.)
  return out;
}

/** Integrate speed, position, depth and the shader numbers. `hungry`/`rise` from food/surface logic. */
export function fishIntegrate(k: Fish, f: THREE.Vector2, sp: Species, w: World, dt: number, time: number,
  nightAmt: number, hungry: boolean, attracted: boolean) {
  dt = Math.min(dt, 1 / 20);
  const night = nightAmt * (sp.night ?? 0);
  k.v.addScaledVector(f, dt);
  // cruise 0.44 m/s, 0.55 when hungry, 0.32 near a held pointer; x species speed; panic adds up to 1.9x
  const target = (hungry ? 0.55 : attracted && k.panic < 0.25 ? 0.32 : 0.44) * sp.speed * (1 + night * 0.8) * (1 - k.rise * 0.45)
    + k.panic * 1.9 * Math.min(1.2, sp.speed + 0.3);
  let vel = k.v.length();
  vel += (target - vel) * Math.min(1, dt * 1.6);
  if (k.v.lengthSq() > 1e-8) k.v.setLength(Math.max(0.08, vel));   // never fully stops
  k.p.x += k.v.x * dt; k.p.z += k.v.y * dt;
  k.panic *= Math.exp(-dt * 1.1);                                   // fear fades on its own: the school settles
  const floor = w.floorAt(k.p.x, k.p.z), L = w.WATER_Y;
  const cruise = sp.bottom
    ? Math.min(floor + 0.1 + k.size * 0.08 + night * 0.4, L - 0.38)
    : Math.max(floor + 0.15, Math.min(Math.max(floor + 0.6, L - k.depth - k.panic * 0.8), L - 0.38)) + Math.sin(time * 0.4 + k.seed * 9) * 0.12;
  const yT = THREE.MathUtils.lerp(cruise, Math.max(L - 0.1, floor + 0.25), k.rise);
  k.p.y += (yT - k.p.y) * Math.min(1, dt * 1.5);
  // orientation, body bend and tail phase (feed aFish)
  const heading = Math.atan2(-k.v.y, k.v.x);
  let dh = heading - k.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  k.heading += dh;
  const bendT = Math.max(-0.7, Math.min(0.7, -(dh / dt) * 0.14));
  k.bend += (bendT - k.bend) * Math.min(1, dt * 6);
  k.phase += dt * (4 + k.v.length() * 10);
}

/** Write instance matrices + aFish. Rotation is about +y by heading; uniform scale = body length. */
export function writeInstances(mesh: THREE.InstancedMesh, aFish: THREE.InstancedBufferAttribute, fish: Fish[], n: number) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const arr = aFish.array as Float32Array;
  for (let i = 0; i < n; i++) {
    const k = fish[i];
    m.compose(k.p, q.setFromAxisAngle(up, k.heading), s.setScalar(k.size));
    mesh.setMatrixAt(i, m);
    arr.set([k.phase, k.seed, k.bend, Math.min(k.v.length(), 2.5)], i * 4);
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;
  aFish.needsUpdate = true;
}

// ============================================================================ 4. follow camera
/** Per-animal follow distances (Calm FOLLOW table, main.ts). dist m, h = target lift m, pitch deg. */
export const FOLLOW = {
  fox: { dist: 5.5, h: 0.9, pitch: 16 },
  squirrel: { dist: 3.2, h: 0.35, pitch: 14 },
  deer: { dist: 7.5, h: 1.6, pitch: 15 },
  fish: { dist: 2.4, h: 0.05, pitch: 4 },   // low and close: follows it under the water
  bird: { dist: 3.2, h: 0.25, pitch: 15 },
};

/** Smallest gap between the sight line (target -> camera) and the ground/water; < 0 = blocked.
 *  Samples t = 0.15 .. 1 in steps of 0.12. Underwater cameras ignore the water surface. */
export function sightClearance(p: THREE.Vector3, yawDeg: number, pitchDeg: number, dist: number, w: World, underwater = false) {
  const y = THREE.MathUtils.degToRad(yawDeg), pt = THREE.MathUtils.degToRad(pitchDeg);
  let worst = Infinity;
  for (let t = 0.15; t <= 1.001; t += 0.12) {
    const x = p.x + Math.sin(y) * Math.cos(pt) * dist * t, z = p.z + Math.cos(y) * Math.cos(pt) * dist * t;
    const h = p.y + Math.sin(pt) * dist * t;
    worst = Math.min(worst, h - Math.max(w.floorAt(x, z), !underwater && w.isWater(x, z, 0) ? w.WATER_Y : -99));
  }
  return worst;
}

/** On take-over: start behind the animal, else the most open of 16 directions (22.5 deg apart). */
export function bestStartYaw(target: THREE.Vector3, animalYawRad: number, f: { dist: number; pitch: number }, w: World, underwater: boolean) {
  const behind = THREE.MathUtils.radToDeg(animalYawRad) + 180;
  let best = behind, bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    const yd = behind + k * 22.5;
    const score = Math.min(sightClearance(target, yd, f.pitch, f.dist, w, underwater), 1) - Math.abs(((k * 22.5 + 180) % 360) - 180) * 0.002;
    if (score > bestScore) { bestScore = score; best = yd; }
  }
  return best;
}

export interface Rig { target: THREE.Vector3; yaw: number; pitch: number; distance: number }
/** Each frame while riding. `occluders` = trunks, rocks, structures (not instanced leaves).
 *  cmd = PlayerCmd (mag 0..1, fwd -1..1). Calm also sets rig.minDist 1.4, ground clearance 0.5
 *  while riding (7 and 1.5 when watching), and restores the saved view on exit. */
export function makeFollowCam(camera: THREE.Camera, occluders: () => THREE.Object3D[], w: World) {
  const ray = new THREE.Raycaster();
  let blockDist = Infinity, tick = 0;
  const visible = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  return (rig: Rig, pose: { pos: THREE.Vector3; yaw: number }, f: { dist: number; h: number; pitch: number },
    cmd: { mag: number; fwd: number }, dragging: boolean, underwater: boolean, dt: number) => {
    rig.target.lerp(new THREE.Vector3(pose.pos.x, pose.pos.y + f.h, pose.pos.z), 1 - Math.exp(-dt * 8));
    // a trunk or rock between animal and camera: pull in front of it (ray every 4th frame)
    if (++tick % 4 === 0) {
      const dir = camera.position.clone().sub(rig.target), len = dir.length();
      ray.set(rig.target, dir.normalize());
      ray.far = Math.max(len, f.dist) + 0.5;
      const hit = ray.intersectObjects(occluders(), true).find(h => visible(h.object) && !h.object.userData.noPerch);
      blockDist = hit ? hit.distance : Infinity;
    }
    const wantDist = Math.max(1.2, Math.min(f.dist, blockDist - 0.5));
    rig.distance += (wantDist - rig.distance) * Math.min(1, dt * (wantDist < rig.distance ? 8 : 1.5));   // in fast, out slow
    // a bank in the way: lift the pitch by 25 deg (max 70), ease back after
    const blocked = sightClearance(rig.target, rig.yaw, rig.pitch, rig.distance, w, underwater) < 0.15;
    const wantPitch = blocked ? Math.min(70, rig.pitch + 25) : f.pitch;
    rig.pitch += (wantPitch - rig.pitch) * Math.min(1, dt * (blocked ? 4 : 1.2));
    // swing round behind it while it heads away from the camera (never while the user drags)
    if (!dragging && cmd.mag > 0.1 && cmd.fwd > 0.3) {
      let d = THREE.MathUtils.radToDeg(pose.yaw) + 180 - rig.yaw;
      d = ((d + 540) % 360) - 180;
      rig.yaw += d * Math.min(1, dt * 1.3);
    }
  };
}
