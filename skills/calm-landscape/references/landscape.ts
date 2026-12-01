// Calm landscape toolkit: one CPU height function, keep-off helpers, and a routed garden path
// that is cut into the ground. Extracted and lightly generalised from Calm (koi-pond)
// src/world.ts and src/terrain.ts. Every default below is the Calm value.
//
// Expects (bring your own, or copy Calm's src/noise.ts):
//   - Simplex2 class with .noise(x, y) in about [-1, 1]
//   - fbm(s, x, y, octaves): amp 0.5, halves each octave, frequency x 2.03, normalised by total amp
//   - smooth(e0, e1, x): smoothstep that also works with e0 > e1 (falls instead of rising)
//   - three.js only for the path texture bake at the bottom.
import * as THREE from 'three';
import { Simplex2, fbm, smooth } from './noise';

// --------------------------------------------------------------------------- 1. height function
// ONE function answers "how high is the ground here". The mesh, prop placement, creature
// steering and particles all call it. Never bake a height that disagrees with it.

const sx = new Simplex2(11);

/** Pond centre line wanders sideways along z (Calm: 1.6 * sin(z * 0.15 + 0.5)). */
const pondCentreX = (z: number) => 1.6 * Math.sin(z * 0.15 + 0.5);

/** Normalised pool radius: < 1 is water, > 1 is bank. A superellipse (p = 2.4) plus noise. */
export function poolR(x: number, z: number): number {
  const a = 8.1 + 1.0 * Math.sin(z * 0.21 + 2.0);   // half-width, varies along the pond
  const zc = -1, b = 13.5, p = 2.4;                   // centre z, half-length, squareness
  const dx = Math.abs(x - pondCentreX(z)) / a;
  const dz = Math.abs(z - zc) / b;
  return Math.pow(dx ** p + dz ** p, 1 / p) + fbm(sx, x * 0.17, z * 0.17, 3) * 0.1;
}

/** Basin + banks + walls + strata, blended by pool radius. */
export function baseTerrain(x: number, z: number): number {
  const r = poolR(x, z);
  const rocky = fbm(sx, x * 0.3 + 10, z * 0.3 - 3, 4);
  const detail = fbm(sx, x * 1.9 - 7, z * 1.9 + 2, 3);
  // shallow shelf near the rim, then a steep drop into a deep basin
  const bottom = -0.3 - 1.3 * smooth(1.0, 0.75, r) - 4.4 * smooth(0.8, 0.2, r) + rocky * 0.6 + detail * 0.08;
  // banks lower on the camera (+z) side so the default view sees over them
  const near = 1 - 0.5 * smooth(1, 13, z);
  // rounded ridge crests: softened |noise|, TWO octaves only (more = little spikes on walls)
  const rn = fbm(sx, x * 0.15 - 4, z * 0.15 + 8, 2);
  const ridge = 1 - Math.sqrt(rn * rn + 0.05);
  const hills = smooth(1.6, 3.0, r) * (fbm(sx, x * 0.06 + 3, z * 0.06, 3) * 3 + 1.5);
  // walls keep only broad undulation: fine noise on a steep face reads as spikes
  const soft = fbm(sx, x * 0.18 + 10, z * 0.18 - 3, 3);
  let wall = 0.25 + (4.5 * smooth(1.0, 1.4, r) + ridge * ridge * 2.4 * smooth(1.05, 1.5, r)) * near
    + soft * 0.38 + detail * 0.02 + hills;
  // (Calm also lifts one bank into a knoll: near -> near + (0.95 - near) * knoll,
  //  knoll = smooth(7.5, 3.5, distance to the knoll centre))
  // layered rock: wavy strata steps up the wall, flat-ish shelves with short rounded risers
  const strata = smooth(1.0, 1.12, r) * (1 - smooth(1.7, 2.4, r));
  if (strata > 0) {
    const stepH = 0.85, wob = fbm(sx, x * 0.11 + 31, z * 0.11 - 17, 2) * 0.9;
    const k = (wall + wob) / stepH, fl = Math.floor(k), f = k - fl;
    const shaped = (fl + smooth(0.15, 1.0, f)) * stepH - wob;
    wall += (shaped - wall) * 0.32 * strata;
  }
  return bottom + (wall - bottom) * smooth(0.92, 1.06, r);
}

// --------------------------------------------------------------------------- 2. stream beds
// A stream is a min() cut: h = min(h, channel(...)). Its surface falls 0.03 per metre.
export const RIVER_W = 1.7;
export function channel(dx: number, surf: number): number {
  const a = Math.abs(dx);
  // 0.55 deep at the centre line, parabolic to the edge at RIVER_W, then banks rising 1.6 per metre
  return surf - 0.55 + 0.55 * Math.min(1, a / RIVER_W) ** 2 + Math.max(0, a - RIVER_W) * 1.6;
}
// Calm: inlet surface 1.5 + (lipIn - z) * 0.03, outlet -1.4 - (z - lipOut) * 0.03.
// Meander: centreX(z) = x0 + 2.5 * sin((z - lip) * 0.12) (in) / * 0.1 (out).
// Lips found by walking the pond axis until baseTerrain > 1.3 (in) / > 0.15 (out), step 0.05.
// Plunge notch below the upper fall: -1.5 + 0.8*min(1,a/W)^2 + max(0,a-W)*2.2, faded by smooth(lip+2.5, lip+5, z)*10.
// Spill sill at the outlet:       -0.35 + 0.3*min(1,a/W)^2 + max(0,a-W)*2.2, faded by smooth(lip-2, lip-5, z)*10.

// --------------------------------------------------------------------------- 3. ground queries
export type HeightFn = (x: number, z: number) => number;

/** Rise over run, central difference with e = 0.2. */
export function slopeAt(h: HeightFn, x: number, z: number): number {
  const e = 0.2;
  return Math.hypot(h(x + e, z) - h(x - e, z), h(x, z + e) - h(x, z - e)) / (2 * e);
}

/** Lowest ground under a circular footprint (12 directions x radius 0.5r and r). Seat props on this. */
export function groundMin(h: HeightFn, x: number, z: number, r: number): number {
  let m = h(x, z);
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    for (const f of [0.5, 1]) m = Math.min(m, h(x + Math.cos(a) * r * f, z + Math.sin(a) * r * f));
  }
  return m;
}

/** "Keep-off" test: every feature exports near<Feature>(x, z, pad). Combine them in one list. */
export type NearFn = (x: number, z: number, pad: number) => boolean;
export const nearCircle = (cx: number, cz: number, r: number): NearFn =>
  (x, z, pad) => Math.hypot(x - cx, z - cz) < r + pad;

/** Rejection-sample a dry, not-too-steep spot (Calm randomBankSpot: 300 tries, y >= 0.12, slope <= 1.3). */
export function randomSpot(
  h: HeightFn, rand: () => number, inside: (x: number, z: number) => boolean,
  keepOff: [NearFn, number][], area: { x0: number; z0: number; w: number; d: number },
  maxSlope = 1.3, minY = 0.12,
) {
  for (let k = 0; k < 300; k++) {
    const x = area.x0 + rand() * area.w, z = area.z0 + rand() * area.d;
    if (!inside(x, z) || keepOff.some(([f, pad]) => f(x, z, pad))) continue;
    const y = h(x, z);
    if (y < minY || slopeAt(h, x, z) > maxSlope) continue;
    return { x, y, z };
  }
  return null;
}

// --------------------------------------------------------------------------- 4. routed path
export interface PathPoint { x: number; z: number; y: number }
export interface Path {
  pts: PathPoint[]; halfW: number; box: { x0: number; z0: number; x1: number; z1: number };
  grid: Map<number, number[]>; ready: boolean;
}
const PATH_CELL = 2;                                   // lookup grid cell, metres
const cellKey = (ix: number, iz: number) => ix * 4096 + iz;

export interface RouteOptions {
  base: HeightFn;                                      // ground BEFORE the path is carved
  blocked: (x: number, z: number) => boolean;          // water, streams, rocks, steep... (with pads)
  a: { x: number; z: number; y: number };              // start point and its fixed height
  b: { x: number; z: number; y: number };              // end point and its fixed height
  tail?: { x: number; z: number }[];                   // straight lead-in after the routed goal (Calm: 2 pts square to a landing)
  halfW?: number;     // 0.7
  cell?: number;      // 0.5 m search grid
  pad?: number;       // 7 m around the endpoints' box
  minY?: number;      // 0.6: cells lower than this are blocked (keeps the path above the water line)
  spacing?: number;   // 0.4 m between final points
  maxGrade?: number;  // 0.28 (about 1 in 3.5)
  ease?: number;      // 5 m: blend to the endpoint heights over this distance
}

export function routePath(o: RouteOptions): Path | null {
  const halfW = o.halfW ?? 0.7, cs = o.cell ?? 0.5, pad = o.pad ?? 7, minY = o.minY ?? 0.6;
  const SP = o.spacing ?? 0.4, maxGrade = o.maxGrade ?? 0.28, ease = o.ease ?? 5;
  const goalPt = o.tail?.length ? o.tail[0] : o.b;
  const x0 = Math.min(o.a.x, o.b.x) - pad, z0 = Math.min(o.a.z, o.b.z) - pad;
  const nx = Math.ceil((Math.max(o.a.x, o.b.x) + pad - x0) / cs), nz = Math.ceil((Math.max(o.a.z, o.b.z) + pad - z0) / cs);
  const N = nx * nz, hgt = new Float32Array(N), blocked = new Uint8Array(N);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * cs, z = z0 + j * cs, k = j * nx + i;
    hgt[k] = o.base(x, z);
    blocked[k] = o.blocked(x, z) || hgt[k] < minY ? 1 : 0;
  }
  const slope = (i: number, j: number) => {
    const k = j * nx + i;
    const hx = (hgt[k + (i < nx - 1 ? 1 : 0)] - hgt[k - (i > 0 ? 1 : 0)]) / (cs * 2);
    const hz = (hgt[k + (j < nz - 1 ? nx : 0)] - hgt[k - (j > 0 ? nx : 0)]) / (cs * 2);
    return Math.hypot(hx, hz);
  };
  const toCell = (p: { x: number; z: number }) => Math.round((p.z - z0) / cs) * nx + Math.round((p.x - x0) / cs);
  const start = toCell(o.a), goal = toCell(goalPt);
  blocked[start] = blocked[goal] = 0;
  const dist = new Float32Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), done = new Uint8Array(N);
  dist[start] = 0;
  // A* over 8 neighbours with a small binary heap of [cost, cell]
  const heap: [number, number][] = [[0, start]];
  const push = (e: [number, number]) => { heap.push(e); let c = heap.length - 1; while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let c = 0; for (;;) { const l = c * 2 + 1, r = l + 1; let m = c; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  const gx = goal % nx, gz = Math.floor(goal / nx);
  while (heap.length) {
    const [, k] = pop();
    if (done[k]) continue;
    done[k] = 1;
    if (k === goal) break;
    const i = k % nx, j = Math.floor(k / nx);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= nx || jj >= nz) continue;
      const kk = jj * nx + ii;
      if (blocked[kk] || done[kk]) continue;
      const step = cs * (di && dj ? Math.SQRT2 : 1);
      const grade = Math.abs(hgt[kk] - hgt[k]) / step;
      // short and level is best; climbs cost 9 x grade^2, cross-slopes above 0.45 cost 1.5 x excess
      const c = step * (1 + 9 * grade * grade + 1.5 * Math.max(0, slope(ii, jj) - 0.45));
      const nd = dist[k] + c;
      if (nd < dist[kk]) { dist[kk] = nd; prev[kk] = k; push([nd + Math.hypot(ii - gx, jj - gz) * cs, kk]); }
    }
  }
  if (prev[goal] < 0 && goal !== start) return null;   // no way through: leave the ground alone
  const raw: { x: number; z: number }[] = [];
  for (let k = goal; k >= 0; k = prev[k]) raw.push({ x: x0 + (k % nx) * cs, z: z0 + Math.floor(k / nx) * cs });
  raw.reverse();
  raw[0] = { x: o.a.x, z: o.a.z }; raw[raw.length - 1] = { ...goalPt };
  if (o.tail?.length) { raw.push(...o.tail.slice(1)); raw.push({ x: o.b.x, z: o.b.z }); }

  // Chaikin corner cutting, 4 passes (1/4 - 3/4), endpoints kept
  let line = raw;
  for (let it = 0; it < 4; it++) {
    const out = [line[0]];
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i], c = line[i + 1];
      out.push({ x: a.x * 0.75 + c.x * 0.25, z: a.z * 0.75 + c.z * 0.25 }, { x: a.x * 0.25 + c.x * 0.75, z: a.z * 0.25 + c.z * 0.75 });
    }
    out.push(line[line.length - 1]);
    line = out;
  }
  // resample to even spacing; drop a last point closer than 0.25 m to the true end
  const even: { x: number; z: number }[] = [line[0]];
  let carry = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], c = line[i + 1], L = Math.hypot(c.x - a.x, c.z - a.z);
    let t = SP - carry;
    while (t <= L) { even.push({ x: a.x + (c.x - a.x) * (t / L), z: a.z + (c.z - a.z) * (t / L) }); t += SP; }
    carry = L - (t - SP);
  }
  const end = line[line.length - 1], lastE = even[even.length - 1];
  if (Math.hypot(lastE.x - end.x, lastE.z - end.z) < 0.25) even.pop();
  even.push(end);

  // height profile: ground averaged over +-6 points, eased to the endpoint heights, grade-clamped
  const n = even.length, ground = even.map(p => o.base(p.x, p.z));
  const y = ground.map((_, i) => {
    let s = 0, c = 0;
    for (let k = Math.max(0, i - 6); k <= Math.min(n - 1, i + 6); k++) { s += ground[k]; c++; }
    return s / c;
  });
  for (let i = 0; i < n; i++) {
    y[i] += (o.a.y - y[i]) * smooth(ease, 0, i * SP);
    y[i] += (o.b.y - y[i]) * smooth(ease, 0, (n - 1 - i) * SP);
  }
  y[0] = o.a.y; y[n - 1] = o.b.y;
  const G = maxGrade * SP;                              // max rise between neighbours
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < n - 1; i++) y[i] = Math.min(Math.max(y[i], y[i - 1] - G), y[i - 1] + G);
    for (let i = n - 2; i > 0; i--) y[i] = Math.min(Math.max(y[i], y[i + 1] - G), y[i + 1] + G);
  }
  const pts = even.map((p, i) => ({ x: p.x, z: p.z, y: y[i] }));

  // lookup grid: each segment filed under every 2 m cell within halfW + 4.5 of it
  const reach = halfW + 4.5, grid = new Map<number, number[]>();
  let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], c = pts[i + 1];
    const lx = Math.min(a.x, c.x) - reach, hx = Math.max(a.x, c.x) + reach, lz = Math.min(a.z, c.z) - reach, hz = Math.max(a.z, c.z) + reach;
    bx0 = Math.min(bx0, lx); bz0 = Math.min(bz0, lz); bx1 = Math.max(bx1, hx); bz1 = Math.max(bz1, hz);
    for (let ix = Math.floor(lx / PATH_CELL); ix <= Math.floor(hx / PATH_CELL); ix++)
      for (let iz = Math.floor(lz / PATH_CELL); iz <= Math.floor(hz / PATH_CELL); iz++) {
        const key = cellKey(ix, iz), list = grid.get(key);
        if (list) list.push(i); else grid.set(key, [i]);
      }
  }
  return { pts, halfW, box: { x0: bx0, z0: bz0, x1: bx1, z1: bz1 }, grid, ready: true };
}

/** Distance to the path's centre line and the path height there; null when far away. */
export function pathQuery(P: Path, x: number, z: number): { d: number; y: number } | null {
  const B = P.box;
  if (x < B.x0 || x > B.x1 || z < B.z0 || z > B.z1) return null;
  const segs = P.grid.get(cellKey(Math.floor(x / PATH_CELL), Math.floor(z / PATH_CELL)));
  if (!segs) return null;
  let best = Infinity, y = 0;
  for (const i of segs) {
    const a = P.pts[i], b = P.pts[i + 1];
    const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1e-6;
    const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2));
    const d = Math.hypot(x - a.x - ex * t, z - a.z - ez * t);
    if (d < best) { best = d; y = a.y + (b.y - a.y) * t; }
  }
  return { d: best, y };
}

/** Cut and fill: flat bed 0.03 below the path line, soft shoulder out to halfW + 1.1. */
export function pathCarve(P: Path, x: number, z: number, h: number): number {
  const q = pathQuery(P, x, z);
  if (!q) return h;
  const w = smooth(P.halfW + 1.1, P.halfW - 0.05, q.d);
  return w > 0 ? h + (q.y - 0.03 - h) * w : h;
}

export const nearPath = (P: Path): NearFn => (x, z, pad) => {
  const q = pathQuery(P, x, z);
  return !!q && q.d < P.halfW + pad;
};

// Wire-up (Calm order): terrainBase() excludes the path; route over it; then
//   terrainHeight = (x, z) => path?.ready ? pathCarve(path, x, z, terrainBase(x, z)) : terrainBase(x, z)
// Build the mesh and place props only AFTER the path exists.

// --------------------------------------------------------------------------- 5. path mask bake
/** 0.08 m/texel mask over path.box: r = worn core, g = mossy margin. Feed to the ground shader. */
export function pathTexture(P: Path | null): THREE.DataTexture {
  if (!P?.ready) {
    const t = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
    t.needsUpdate = true;
    return t;
  }
  const B = P.box, res = 0.08, W = Math.ceil((B.x1 - B.x0) / res), H = Math.ceil((B.z1 - B.z0) / res);
  const data = new Uint8Array(W * H * 4);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const q = pathQuery(P, B.x0 + (i + 0.5) * res, B.z0 + (j + 0.5) * res);
    if (!q) continue;
    const core = 1 - THREE.MathUtils.smoothstep(q.d, P.halfW - 0.3, P.halfW + 0.05);
    const edge = (1 - THREE.MathUtils.smoothstep(q.d, P.halfW + 0.05, P.halfW + 0.8)) * (1 - core);
    const k = (j * W + i) * 4;
    data[k] = Math.round(core * 255); data[k + 1] = Math.round(edge * 255); data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
// uniform uPathBox = (box.x0, box.z0, max(1e-3, box.x1 - box.x0), max(1e-3, box.z1 - box.z0))

// --------------------------------------------------------------------------- 6. ground mesh
/** seg x seg plane warped so cells are dense near the centre and sparse at the horizon.
 *  Calm: extent 70, linear zone 24, z offset -1; seg 640 desktop, 320 phones. */
export function terrainGeometry(h: HeightFn, seg = 640, extent = 70, inner = 24, zOff = -1): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(2, 2, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const warp = (u: number) => Math.sign(u) * (inner * Math.abs(u) + (extent - inner) * u ** 4);
  for (let i = 0; i < pos.count; i++) {
    const x = warp(pos.getX(i)), z = warp(pos.getZ(i)) + zOff;
    pos.setXYZ(i, x, h(x, z), z);
  }
  geo.computeVertexNormals();
  return geo;
}
