// Calm rocks: copy-ready geometry builders and placement helpers (three.js r187, TypeScript).
// Extracted from the Calm koi-pond app (terrain.ts, streamRocks.ts, structures.ts, world.ts,
// noise.ts) and lightly generalised. Numbers are Calm's; comments say where a value came from.
//
// Expects:
//   - three, and from three/examples/jsm: mergeGeometries, mergeVertices (BufferGeometryUtils)
//   - groundHeight(x, z): your scene's terrain height (Calm: terrainHeight in world.ts)
//   - LITE: true on phones (Calm: DETAIL.lite = matchMedia('(pointer: coarse)').matches,
//     set before anything is built)
//   - the CPU noise below (copied verbatim from Calm's noise.ts)
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const LITE = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
declare function groundHeight(x: number, z: number): number; // provide your own

// ------------------------------------------------------------------ seeded noise (noise.ts)
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1];
export class Simplex2 {
  private perm = new Uint8Array(512);
  constructor(seed = 1) {
    const rand = mulberry32(seed), p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255];
  }
  /** Roughly [-1, 1]. */
  noise(xin: number, yin: number): number {
    const perm = this.perm, s = (xin + yin) * F2, i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2, x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) { const g = (perm[ii + perm[jj]] & 7) * 2; t0 *= t0; n += t0 * t0 * (GRAD[g] * x0 + GRAD[g + 1] * y0); }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) { const g = (perm[ii + i1 + perm[jj + j1]] & 7) * 2; t1 *= t1; n += t1 * t1 * (GRAD[g] * x1 + GRAD[g + 1] * y1); }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) { const g = (perm[ii + 1 + perm[jj + 1]] & 7) * 2; t2 *= t2; n += t2 * t2 * (GRAD[g] * x2 + GRAD[g + 1] * y2); }
    return 70 * n;
  }
}
export function fbm(s: Simplex2, x: number, y: number, octaves = 4): number {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let i = 0; i < octaves; i++) { sum += amp * s.noise(x * f, y * f); norm += amp; amp *= 0.5; f *= 2.03; }
  return sum / norm;
}

/** Unit icosphere ready for displacement: normals/uvs dropped and seams welded, so pushing
 *  vertices out never tears the mesh. */
function weldedIco(detail: number) {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g);
}

// ------------------------------------------------------------------ 1. lumpy boulder (terrain.ts)
/** Shoreline / hillside boulder. Detail 4 (500 faces), phones 3 (320). Calm: buildBoulders. */
export function lumpyBoulder(noise: Simplex2, rand: () => number, x: number, y: number, z: number, r: number, sy: number) {
  const g = weldedIco(LITE ? 3 : 4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const seed = rand() * 100, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const d = 1 + 0.22 * fbm(noise, v.x * 1.2 + seed, v.z * 1.2 + v.y * 0.8, 3) + 0.06 * fbm(noise, v.x * 4 + v.y * 3 + seed, v.z * 4, 2);
    v.multiplyScalar(d);
    if (v.y < -0.7) v.y = -0.7 + (v.y + 0.7) * 0.4;   // only slightly flattened underneath: it digs into slopes
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI * 2, 0)),
    new THREE.Vector3(r * (1 + rand() * 0.3), r * sy, r),
  ));
  return g;
}

/** Lowest ground under a circular footprint: 12 directions at half and full radius (world.ts). */
export function groundMin(x: number, z: number, r: number) {
  let m = groundHeight(x, z);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    for (const f of [0.5, 1]) m = Math.min(m, groundHeight(x + Math.cos(a) * r * f, z + Math.sin(a) * r * f));
  }
  return m;
}

/** Boulder centre height. Flat ground: sunk by r*sink. Slope: low enough that the underside
 *  reaches below the lowest ground under the footprint. The displaced, stretched rock reaches
 *  ~1.7 r sideways. floorClamp = Calm's -0.35 (deep pool floor doesn't count). */
export function seat(x: number, z: number, r: number, sy: number, sink: number, floorClamp = -0.35) {
  return Math.min(groundHeight(x, z) - r * sink, Math.max(groundMin(x, z, r * 1.7), floorClamp) + r * sy * 0.2);
}

/** Rejection-sampled boulder field with a spacing check. Calm shore band: r 0.6..1.7,
 *  sy 0.55..0.75, sink 0.25, up to 70 rocks in 9000 tries (seed 42). */
export interface RockSpec { x: number; y: number; z: number; r: number; sy: number }
export function scatterBoulders(opts: {
  rand: () => number; out: RockSpec[]; tries: number; max: number;
  pick: () => { x: number; z: number };           // candidate position
  rMin: number; rRange: number;                    // r = rMin + rand * rRange
  syMin: number; syRange: number; sink: number;
  allowed: (x: number, z: number, r: number) => boolean; // keep-outs: paths, water, other props (pad by r)
  spacingPad?: number;                             // Calm submerged stones: +0.6 on r
}) {
  const { rand, out } = opts;
  const fits = (x: number, z: number, r: number) => out.every(o => Math.hypot(o.x - x, o.z - z) > (o.r + r) * 0.75);
  for (let t = 0; t < opts.tries && out.length < opts.max; t++) {
    const { x, z } = opts.pick();
    const r = opts.rMin + rand() * opts.rRange;
    if (!opts.allowed(x, z, r) || !fits(x, z, r + (opts.spacingPad ?? 0))) continue;
    const sy = opts.syMin + rand() * opts.syRange;
    out.push({ x, z, r, sy, y: seat(x, z, r, sy, opts.sink) });
  }
  return out;
}

// ------------------------------------------------------------------ 2. river-worn stone (streamRocks.ts)
/** Smooth stream stone: soft ellipsoid, gentle lumps, slightly worn top. Detail 3, phones 2.
 *  r = half-width across the flow, along = half-length with the flow, h = half-height,
 *  yaw = flow direction (atan2(tx, tz)). Calm seeds: Simplex2(77), mulberry32(919). */
export function riverStone(noise: Simplex2, rand: () => number, pos: THREE.Vector3, r: number, h: number, along: number, yaw: number) {
  const g = weldedIco(LITE ? 2 : 3);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seed = rand() * 50, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    v.multiplyScalar(1 + 0.2 * fbm(noise, v.x * 0.9 + seed, v.z * 0.9 + v.y * 0.6, 3) + 0.05 * fbm(noise, v.x * 3 + seed, v.y * 3 - v.z * 2, 2));
    if (v.y > 0.7) v.y = 0.7 + (v.y - 0.7) * 0.85;   // only slightly worn on top
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().compose(
    pos,
    new THREE.Quaternion().setFromEuler(new THREE.Euler((rand() - 0.5) * 0.35, yaw + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.35, 'YXZ')),
    new THREE.Vector3(r, h, along),
  ));
  return g;
}

/** Size and height of one stream stone standing in water of the given surface/floor height.
 *  big: Calm makes 40% of a cluster's first stone big. Returns the waterline half-sizes too
 *  (the water shader uses them for foam rings; see calm-water). */
export function streamStoneSize(rand: () => number, big: boolean, surf: number, floor: number) {
  const r = big ? 0.4 + rand() * 0.3 : 0.14 + rand() * 0.22;   // half-width across
  const along = r * (1.1 + rand() * 0.6);                      // longer along the current
  const depth = Math.max(0.1, surf - floor);
  const poke = 0.03 + rand() * (big ? 0.22 : 0.1);             // how far it stands proud
  const h = (depth + poke) * 0.56;                             // half-height
  const cy = surf + poke - h;
  const wr = Math.sqrt(Math.max(0, 1 - ((surf - cy) / h) ** 2));
  return { r, along, h, cy, rw: r * wr, rl: along * wr };
}

/** Stream spacing test in (s along, a across) coordinates: footprint ~1.25x the radius after
 *  lumps and tilt, plus a 0.18 m gap. If it fails, nudge s downstream by 0.4 up to 6 times,
 *  then leave the stone out. */
export function streamClear(others: { s: number; a: number; r: number; along: number }[], s: number, a: number, r: number, along: number) {
  const reach = Math.max(r, along) * 1.25;
  return others.every(o => Math.hypot(s - o.s, a - o.a) > reach + Math.max(o.r, o.along) * 1.25 + 0.18);
}

// ------------------------------------------------------------------ 3. big faceted boulder (structures.ts)
/** Hero boulder: lumpy sphere broken by 6 planar facets, broad flat top, straight flared base
 *  that carries on into the ground. Detail 5, phones 4. Writes aLocalY (-1 bottom .. 1 top)
 *  for the granite material's ground band. Calm hero scale (1.95, 1.45, 1.55).
 *  downStretch = max(1, (centreY - groundMin(x, z, 2.4) + 0.7) / scale.y). Calm's extra
 *  stair-side shelf is left out here. */
export function bigBoulder(rand: () => number, place: THREE.Matrix4, scale: THREE.Vector3, downStretch = 1) {
  const g = weldedIco(LITE ? 4 : 5);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const cuts = Array.from({ length: 6 }, () => ({
    n: new THREE.Vector3(rand() - 0.5, rand() * 0.6 - 0.1, rand() - 0.5).normalize(),
    o: 0.72 + rand() * 0.16,
  }));
  const v = new THREE.Vector3(), ly: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const q = v.clone();
    v.multiplyScalar(1 + 0.16 * Math.sin(q.x * 3.1 + q.z * 2.3) * Math.cos(q.y * 2.7 + q.x) + 0.07 * Math.sin(q.x * 9 + q.y * 7 + q.z * 5));
    for (const c of cuts) { const k = v.dot(c.n) - c.o; if (k > 0) v.addScaledVector(c.n, -k * 0.85); } // broken facets
    if (v.y > 0.5) v.y = 0.5 + (v.y - 0.5) * 0.2;                                                     // broad top
    ly.push(v.y);
    if (v.y < 0) {                                       // keep the equator's girth down into the ground, flared
      const ring = Math.sqrt(Math.max(0.12, 1 - Math.min(1, q.y * q.y)));
      const w = (1 / ring) * (1 + -q.y * 0.2);
      v.x *= w; v.z *= w;
      v.y *= downStretch;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('aLocalY', new THREE.Float32BufferAttribute(ly, 1));
  g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z));
  g.applyMatrix4(place);
  return g;
}
// Calm reuses bigBoulder at small sizes:
//   scree at the hero's downhill foot: 5 stones, r 0.22..0.52, scale (1.2r, 0.8r, r),
//     1.9..2.5 m downhill, +-0.8 m sideways, y = groundMin(x, z, r) + r * 0.15
//   wild boulder in shallows: scale (1.35, 0.7, 1.1), downStretch 3, top at y 0.38
//   wading stones: s 0.42 / 0.36, scale (s, 0.5s, 0.85s), downStretch 4
//   trail stones: s 0.26..0.46, scale (s, 0.32s, 0.8s), downStretch 2, y = ground + 0.08s,
//     every 0.5..0.75 m; 40% get a loose side stone s 0.15..0.3, scale (s, 0.6s, s)

// ------------------------------------------------------------------ 4. cliff block (structures.ts)
/** Chiselled slate block: lumpy sphere hacked by 9 planar cuts plus a sheer face towards +z,
 *  a level (slanted) crown, faint bedding planes, buttressed base. Detail 4, phones 3.
 *  Place with: cy = top - 0.46 * ry; tilt out over the drop 0.06..0.18 rad (rotateX);
 *  extra yaw +-0.65; downStretch = max(1, (cy - (groundMin(x, z, max(rx, rz) * 1.2) - 0.6)) / ry). */
export function cliffBlock(rand: () => number, place: THREE.Matrix4, scale: THREE.Vector3, downStretch = 1) {
  const g = weldedIco(LITE ? 3 : 4);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const cuts = Array.from({ length: 9 }, () => ({
    n: new THREE.Vector3(rand() - 0.5, rand() * 0.8 - 0.3, rand() - 0.5).normalize(),
    o: 0.6 + rand() * 0.2,
  }));
  cuts.push({ n: new THREE.Vector3((rand() - 0.5) * 0.3, 0.05, 1).normalize(), o: 0.66 }); // sheer face
  const topY = 0.4 + rand() * 0.1, slant = (rand() - 0.5) * 0.45, slantZ = -rand() * 0.25;
  const v = new THREE.Vector3(), ly: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const q = v.clone();
    v.multiplyScalar(1 + 0.07 * Math.sin(q.x * 4.1 + q.z * 2.9) * Math.cos(q.y * 3.3 + q.z) + 0.03 * Math.sin(q.x * 11 + q.y * 9 + q.z * 7));
    for (const c of cuts) { const k = v.dot(c.n) - c.o; if (k > 0) v.addScaledVector(c.n, -k); } // crisp facets
    const cap = topY + slant * v.x + slantZ * v.z;
    if (v.y > cap) v.y = cap + (v.y - cap) * 0.12;                                             // level ledge
    v.y += 0.015 * Math.sign(Math.sin(v.y * 9 + q.x * 0.6)) * (1 - Math.abs(q.y));            // bedding planes
    ly.push(v.y);
    if (v.y < 0) {
      const ring = Math.sqrt(Math.max(0.15, 1 - Math.min(1, q.y * q.y)));
      const w = Math.min(1 / ring, 1.3) * (1 + -q.y * 0.18);
      v.x *= w; v.z *= w;
      v.y *= downStretch;
    }
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('aLocalY', new THREE.Float32BufferAttribute(ly, 1));
  g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z));
  g.applyMatrix4(place);
  return g;
}

// ------------------------------------------------------------------ 5. stepping stone (structures.ts)
/** Flat, irregular, slightly domed slab with softened edges, at the origin. Half-sizes rx, rz,
 *  thickness th (Calm 0.13). Calm path stones: rz 0.19..0.27, rx = rz * (1.05..1.45). */
export function steppingStone(rand: () => number, rx: number, rz: number, th: number) {
  const g = new THREE.CylinderGeometry(1, 1, 1, 13, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const ph = rand() * 6.28, k1 = 0.08 + rand() * 0.08, k2 = rand() * 0.06;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 1e-3) {
      const a = Math.atan2(z, x);
      const f = 1 + k1 * Math.sin(a * 2 + ph) + k2 * Math.sin(a * 3 + ph * 1.7) + 0.035 * Math.sin(a * 5 + ph * 2.3);
      x *= f; z *= f;
    }
    if (y > 0.4) y = r > 0.99 ? 0.36 : 0.5 + 0.08 * (1 - r * r);   // domed top, rounded rim
    pos.setXYZ(i, x * rx, y * th, z * rz);
  }
  g.computeVertexNormals();
  return g;
}

/** Place a stone piece with an axis basis and a per-piece tone (aTone, 0..1) that the dressed
 *  stone material reads. Collect pieces in an array and merge once per material. */
export function placed(geo: THREE.BufferGeometry, c: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, tone: number) {
  const z = new THREE.Vector3().crossVectors(x, y).normalize();
  const yy = new THREE.Vector3().crossVectors(z, x).normalize();
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(x.clone().normalize(), yy, z).setPosition(c));
  geo.setAttribute('aTone', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count).fill(tone), 1));
  return geo;
}
// Calm path stones: top = ground + 0.02, centre y = top - 0.065 (sunk into the track), yaw +-0.45,
// side offset 0.04..0.14 m alternating (80% switch), tone 0.2..0.8. Spacing: 25% of the time
// 0.62..0.72 m (a pair a stride apart), otherwise 1.6..2.8 m. 30% get a moss lump beside them.

// ------------------------------------------------------------------ 6. moss lumps (structures.ts)
export interface Lump { p: THREE.Vector3; s: THREE.Vector3; yaw: number }
/** A moss cushion of base size r; droop (0..0.5) makes it taller/hanging. */
export const lump = (rand: () => number, p: THREE.Vector3, r: number, droop = 0): Lump =>
  ({ p, s: new THREE.Vector3(r * (1 + rand() * 0.6), r * (0.45 + droop), r * (1 + rand() * 0.6)), yaw: rand() * 6.28 });

/** All moss lumps of one group as ONE InstancedMesh: icosphere detail 2, bumpy top, flat bottom. */
export function mossMesh(lumps: Lump[], material: THREE.Material) {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    v.multiplyScalar(1 + 0.18 * Math.sin(v.x * 7 + v.z * 5) * Math.cos(v.y * 6));
    if (v.y < -0.2) v.y = -0.2 + (v.y + 0.2) * 0.3;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const UP = new THREE.Vector3(0, 1, 0);
  const mesh = new THREE.InstancedMesh(geo, material, lumps.length);
  lumps.forEach((l, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(l.p, new THREE.Quaternion().setFromAxisAngle(UP, l.yaw), l.s)));
  mesh.frustumCulled = false;
  return mesh;
}

// ------------------------------------------------------------------ merging
/** One draw call per material: merge every stone of a kind, then one mesh. Calm sets
 *  frustumCulled = false on these scene-wide merged meshes and registers them as sun-shadow
 *  casters. */
export function mergeRocks(parts: THREE.BufferGeometry[], material: THREE.Material) {
  const m = new THREE.Mesh(mergeGeometries(parts), material);
  m.frustumCulled = false;
  return m;
}
