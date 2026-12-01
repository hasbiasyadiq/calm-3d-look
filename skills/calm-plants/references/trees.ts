// Calm plants: copy-ready tree grower, leaf cards and placement helpers.
// Extracted from the Calm koi-pond app (foliage.ts) and lightly generalised: world queries that
// were global imports in Calm are passed in as a `World` object. Numbers are Calm's standard.
//
// Expects:
//   - three (r187), BufferGeometryUtils.mergeGeometries for merging bark parts
//   - a World with: height(x,z) ground height, lowestGround(x,z,r) lowest height within r,
//     isWater(x,z,pad), and optional keepOff(x,z,pad) -> true when (x,z) is blocked
//     (paths, bridges, rocks, lawn...)
//   - `lite`: true on phones (pointer: coarse); see calm-3d-look references/mobile.md
//   - the leaf shader in foliage.glsl (attributes aBush = centre+radius, aLeaf = bushSeed, leafSeed)
import * as THREE from 'three';

/** Seeded random, 0..1. Give every planting group its own seed. */
export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface World {
  height(x: number, z: number): number;
  lowestGround(x: number, z: number, r: number): number;
  isWater(x: number, z: number, pad: number): boolean;
  keepOff?(x: number, z: number, pad: number): boolean;
}

/** A leaf clump: centre, radius, per-bush character seed (0..1), vertical squash. */
export interface Bush { x: number; y: number; z: number; r: number; seed: number; squash: number }

export interface TreeShape {
  maxDepth: number; upPull: number; spread: number; trunkLen: number; trunkR: number; lean: number;
  kids0: number; kids: number; lenFalloff: number; crownScale: number; roots: number; flare: number; gnarl: number;
  rootLen?: number; rootLift?: number; rootDown?: number; rootWiggle?: number;
}
export const LEAFY: TreeShape = { maxDepth: 2, upPull: 0.2, spread: 0.55, trunkLen: 3.4, trunkR: 0.3, lean: 0.55, kids0: 3, kids: 2, lenFalloff: 0.62, crownScale: 1, roots: 4, flare: 0.9, gnarl: 0.08 };
export const PATHSIDE: TreeShape = { maxDepth: 2, upPull: 0.26, spread: 0.6, trunkLen: 2.6, trunkR: 0.2, lean: 0.3, kids0: 3, kids: 2, lenFalloff: 0.62, crownScale: 0.78, roots: 4, flare: 0.8, gnarl: 0.1 };
export const CLIFF: TreeShape = { maxDepth: 3, upPull: 0.06, spread: 0.85, trunkLen: 3.1, trunkR: 0.26, lean: 1.0, kids0: 3, kids: 2, lenFalloff: 0.68, crownScale: 0.8, roots: 6, flare: 1.3, gnarl: 0.18 };
export const BLOSSOM: TreeShape = { maxDepth: 4, upPull: 0.05, spread: 1.1, trunkLen: 5.6, trunkR: 1.0, lean: 0.35, kids0: 4, kids: 2, lenFalloff: 0.66, crownScale: 1.35, roots: 11, flare: 1.5, gnarl: 0.16, rootLen: 1.9, rootLift: 1.2, rootDown: 0.09, rootWiggle: 0.7 };

/** Tapered, flared, knobbly tube along a curve. UV = (around, distance along). */
export function taperedTube(curve: THREE.CatmullRomCurve3, r0: number, r1: number, flare: number, lite: boolean, segs = 18, radial = 9, gnarl = 0.08) {
  if (lite) { segs = Math.max(4, Math.ceil(segs * 0.65)); radial = Math.max(5, Math.round(radial * 0.7)); }
  const frames = curve.computeFrenetFrames(segs, false);
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], idx: number[] = [];
  const len = curve.getLength();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, c = curve.getPointAt(t);
    let r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    r *= 1 + flare * Math.exp(-t * 14);
    const N = frames.normals[i], B = frames.binormals[i];
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const wob = 1 + gnarl * Math.sin(a * 3 + t * 9) + gnarl * 0.6 * Math.sin(a * 7 - t * 23 + 1.3);
      const n = N.clone().multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
      pos.push(c.x + n.x * r * wob, c.y + n.y * r * wob, c.z + n.z * r * wob);
      nrm.push(n.x, n.y, n.z);
      uv.push(j / radial, t * len);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < radial; j++) {
    const a = i * (radial + 1) + j, b = a + radial + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b); // outward-facing
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/**
 * Grow one tree. Pushes bark tubes into `parts` and leaf crowns into `crowns`.
 * `surface` is what the roots crawl over (ground, or a rock surface for a cliff tree).
 * (Calm's centrepiece also has one long "reach" limb over the pond; left out here.)
 */
export function growTree(base: THREE.Vector3, lean: THREE.Vector3, rand: () => number, parts: THREE.BufferGeometry[], crowns: Bush[],
  shape: TreeShape, world: World, lite: boolean, surface: (x: number, z: number) => number = world.height) {
  const up = new THREE.Vector3(0, 1, 0);
  const randDir = () => new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5);
  const crown = (p: THREE.Vector3, r: number, squash: number) => crowns.push({ x: p.x, y: p.y, z: p.z, r: r * shape.crownScale, seed: rand(), squash });

  const branch = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, depth: number) => {
    const pts = [start.clone()], d = dir.clone().normalize(), p = start.clone();
    const steps = depth === 0 ? 7 : 5;
    for (let k = 1; k <= steps; k++) {
      d.addScaledVector(randDir(), depth === 0 ? 0.3 : 0.45).addScaledVector(up, depth === 0 ? 0.12 : shape.upPull).normalize();
      p.addScaledVector(d, length / steps);
      pts.push(p.clone());
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const r1 = radius * (depth === 0 ? 0.55 : 0.5);
    const big = radius > 0.3;
    parts.push(taperedTube(curve, radius, r1, depth === 0 ? shape.flare : 0, lite,
      big ? 28 : depth <= 1 ? 16 : 10, big ? 18 : depth <= 1 ? 10 : 7, depth <= 1 ? shape.gnarl : 0.06));
    if (depth >= shape.maxDepth || radius < 0.035) { crown(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 0.75 + rand() * 0.45, 0.62); return; }
    if (depth >= 1 && rand() < 0.7) crown(curve.getPointAt(0.6).add(new THREE.Vector3(0, 0.3, 0)), 0.65 + rand() * 0.35, 0.6);
    const kids = depth === 0 ? shape.kids0 : shape.kids + (rand() < 0.45 ? 1 : 0);
    const end = curve.getPointAt(1), tan = curve.getTangentAt(1);
    for (let k = 0; k < kids; k++) {
      const spread = shape.spread + rand() * 0.45;
      const around = (k / kids) * Math.PI * 2 + rand() * 1.2;
      const side = new THREE.Vector3(Math.cos(around), 0, Math.sin(around));
      const cd = tan.clone().addScaledVector(side, spread).addScaledVector(up, shape.upPull + 0.05).normalize();
      const s0 = curve.getPointAt(0.93 - k * 0.05);           // start back along the parent: buried joint
      branch(depth === 0 ? s0 : end, cd, length * (shape.lenFalloff + rand() * 0.15), r1 * (0.85 + rand() * 0.1), depth + 1);
    }
  };
  const trunkDir = up.clone().addScaledVector(lean, shape.lean).normalize();
  branch(base, trunkDir, shape.trunkLen + rand() * (shape.roots ? 0.8 : 1.4), shape.trunkR + rand() * 0.08, 0);

  // roots: arch out of the flare, then crawl downhill in S-curves, dipping in and out of the soil
  const downhillAt = (x: number, z: number) => {
    const e = 0.25;
    const g = new THREE.Vector3(surface(x - e, z) - surface(x + e, z), 0, surface(x, z - e) - surface(x, z + e));
    return g.lengthSq() > 1e-6 ? g.normalize() : g;
  };
  const crawl = (start: THREE.Vector3, dir: THREE.Vector3, len: number, r0: number, depth: number) => {
    const pts = [start.clone()], d = dir.clone().setY(0).normalize(), p = start.clone();
    const steps = Math.max(8, Math.round(len / 0.16));
    const phase = rand() * 6.28, wiggle = 0.75 + rand() * 0.45;
    let wet = 0;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, down = downhillAt(p.x, p.z), side = new THREE.Vector3(-d.z, 0, d.x);
      d.addScaledVector(down, shape.rootDown ?? 0.14).addScaledVector(side, Math.sin(k * 0.42 + phase) * wiggle * 0.38 * (shape.rootWiggle ?? 1)).setY(0).normalize();
      p.addScaledVector(d, len / steps);
      const rr = r0 + (Math.max(0.012, r0 * 0.12) - r0) * Math.pow(t, 0.8);
      const g0 = surface(p.x, p.z);
      const ground = Math.max(g0 - rr * 0.35, Math.min(g0, surface(p.x + down.x * rr, p.z + down.z * rr) + rr * 0.3));
      const proud = Math.min(0.85, (0.3 + 0.38 * (0.5 + 0.5 * Math.sin(k * 0.55 + phase))) * (shape.rootLift ?? 1));
      const arch = Math.max(0, 1 - t * 5) * Math.max(0, start.y - ground);
      p.y = ground + rr * (2 * proud - 1) + arch * 0.6;
      pts.push(p.clone());
      if (world.isWater(p.x, p.z, 0.05) && ++wet > 2) break;
      if (depth < 1 && k > 3 && k % 4 === 0 && rand() < 0.7) {
        const off = side.clone().multiplyScalar(rand() < 0.5 ? 1 : -1).addScaledVector(d, 0.6);
        crawl(p.clone(), off, len * (0.25 + rand() * 0.2), r0 * (0.45 - t * 0.2), depth + 1);
      }
    }
    if (pts.length < 3) return;
    parts.push(taperedTube(new THREE.CatmullRomCurve3(pts), r0, Math.max(0.012, r0 * 0.12), 0, lite, Math.min(90, pts.length * 3), depth ? 6 : 8, 0.16));
  };
  const toWater = downhillAt(base.x, base.z);
  for (let i = 0; i < shape.roots; i++) {
    const a = i === 0 && toWater.lengthSq() > 0 ? Math.atan2(toWater.z, toWater.x) + (rand() - 0.5) * 0.3 : (i / shape.roots) * Math.PI * 2 + rand() * 0.6;
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    if (shape.rootDown && toWater.lengthSq() > 0 && out.dot(toWater) < -0.15) out.addScaledVector(toWater, -out.dot(toWater) + 0.1).normalize();
    const start = base.clone().addScaledVector(out, shape.trunkR * 0.5).add(new THREE.Vector3(0, 0.55 + rand() * 0.2, 0));
    crawl(start, out, ((i === 0 ? 3.2 : 1.6) + rand() * 1.8) * (shape.rootLen ?? 1), shape.trunkR * (0.38 + rand() * 0.14), 0);
  }
}

/** Trunk base: 0.2 below the lowest ground within 0.6, so it never floats on a slope. */
export const trunkBase = (world: World, x: number, z: number) => new THREE.Vector3(x, world.lowestGround(x, z, 0.6) - 0.2, z);

/**
 * Rejection-sampled bush scatter (Calm's rim/hill bushes, seed 77, max 230, 20000 tries).
 * `band(x,z)` returns a size range for that spot or null if nothing may grow there.
 */
export function scatterBushes(rand: () => number, world: World, bushes: Bush[], want: number, tries: number,
  area: { x0: number; z0: number; w: number; d: number }, band: (x: number, z: number) => [number, number] | null) {
  const ok = (x: number, z: number, r: number) =>
    bushes.every(b => Math.hypot(b.x - x, b.z - z) > (b.r + r) * 0.62) && !(world.keepOff?.(x, z, r * 0.5) ?? false);
  for (let t = 0; t < tries && bushes.length < want; t++) {
    const x = area.x0 + rand() * area.w, z = area.z0 + rand() * area.d;
    const range = band(x, z);
    if (!range) continue;
    const r = range[0] + rand() * (range[1] - range[0]);
    if (!ok(x, z, r)) continue;
    bushes.push({ x, z, r, y: (world.height(x, z) + world.lowestGround(x, z, r * 0.8)) / 2 + r * 0.38, seed: rand(), squash: 0.7 });
  }
}

/** Leaf cards for all clumps, shuffled so quality levels can draw a fraction evenly. */
export function buildLeafCards(bushes: Bush[], material: THREE.Material) {
  const rand = mulberry32(1234);
  const leaves: { m: THREE.Matrix4; b: Bush }[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3();
  for (const b of bushes) {
    const n = Math.round(b.r * b.r * 62 + 16);                    // fewer, larger cards
    for (let i = 0; i < n; i++) {
      const u = rand() * 2 - 1, th = rand() * Math.PI * 2, sq = Math.sqrt(1 - u * u);
      const rr = b.r * (0.55 + 0.45 * Math.sqrt(rand()));           // biased outward: full silhouette
      p.set(Math.cos(th) * sq, u * b.squash, Math.sin(th) * sq).multiplyScalar(rr).add(new THREE.Vector3(b.x, b.y, b.z));
      e.set(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2);
      q.setFromEuler(e);
      const sc = (0.62 + rand() * 0.4) * Math.pow(b.r, 0.35);
      leaves.push({ m: new THREE.Matrix4().compose(p.clone(), q.clone(), s.set(sc, sc, sc).clone()), b });
    }
  }
  const sh = mulberry32(31337);
  for (let i = leaves.length - 1; i > 0; i--) { const j = Math.floor(sh() * (i + 1)); [leaves[i], leaves[j]] = [leaves[j], leaves[i]]; }

  const geo = new THREE.PlaneGeometry(1, 1);
  const aBush = new Float32Array(leaves.length * 4), aLeaf = new Float32Array(leaves.length * 2);
  leaves.forEach((l, i) => { aBush.set([l.b.x, l.b.y, l.b.z, l.b.r], i * 4); aLeaf.set([l.b.seed, rand()], i * 2); });
  geo.setAttribute('aBush', new THREE.InstancedBufferAttribute(aBush, 4));
  geo.setAttribute('aLeaf', new THREE.InstancedBufferAttribute(aLeaf, 2));
  const mesh = new THREE.InstancedMesh(geo, material, leaves.length);
  leaves.forEach((l, i) => mesh.setMatrixAt(i, l.m));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Quality: Calm draws 55% of cards on Potato, 70% on phone Low, all otherwise. */
export function setLeafQuality(mesh: THREE.InstancedMesh, potato: boolean, phoneLow: boolean) {
  mesh.count = Math.floor(mesh.instanceMatrix.count * (potato ? 0.55 : phoneLow ? 0.7 : 1));
}

/** 128² leaf-cluster texture: 7 leaves with mid-ribs. Alpha = shape, r = shading. */
export function leafTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, rand = mulberry32(3);
  g.translate(64, 64);
  for (let k = 0; k < 7; k++) {
    g.save();
    g.rotate(k * 0.9 + rand() * 0.4);
    g.translate(0, -18 - rand() * 14);
    const w = 8 + rand() * 4, h = 20 + rand() * 6;
    g.fillStyle = `rgb(${200 + rand() * 55 | 0},255,255)`;
    g.beginPath(); g.moveTo(0, -h);
    g.quadraticCurveTo(w * 1.4, 0, 0, h); g.quadraticCurveTo(-w * 1.4, 0, 0, -h); g.fill();
    g.strokeStyle = 'rgba(120,120,120,1)'; g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(0, -h * 0.8); g.lineTo(0, h * 0.9); g.stroke();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
