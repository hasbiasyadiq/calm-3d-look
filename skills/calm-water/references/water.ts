// Calm water: copy-ready TypeScript (three.js r187). From the Calm koi-pond app (waterSim.ts,
// reflection.ts, streamRocks.ts, main.ts), lightly generalised. Shader halves are in water.glsl.
//
// Expects: a full-screen-quad helper (`fsq.render(renderer, material, target)`) and
// `makeRT(w, h, opts)` = WebGLRenderTarget with HalfFloat RGBA, linear filter, clamp, no depth.
import * as THREE from 'three';

// ---------------------------------------------------------------- 1. ripple simulation stepping
export interface Drop { x: number; z: number; radius: number; strength: number }   // strength < 0 = dent

export const SIM = {
  waveSpeed: 2.2,    // m/s
  damping: 0.988,    // energy kept per 1/60 s
  windAmp: 1.0,      // ambient ripples (Calm scales it by 0.4 + wind * 2.2)
  maxDropsPerPass: 16,
  queueLimit: 64,
};

/** Float state if the GPU can filter and render float, else half float. */
export function simTextureType(renderer: THREE.WebGLRenderer) {
  const gl = renderer.getContext();
  const ok = !!gl.getExtension('OES_texture_float_linear') && !!gl.getExtension('EXT_color_buffer_float');
  return ok ? THREE.FloatType : THREE.HalfFloatType;
}

/**
 * Fixed 60 Hz with `substeps` integration passes each; catch up at most 3 frames.
 * Call once per rendered frame. `pass(mat)` renders mat into the back target and swaps.
 */
export function makeStepper(o: {
  res: () => number; domainSize: number; substeps: () => number;
  update: THREE.ShaderMaterial; normals: THREE.ShaderMaterial;
  pass: (m: THREE.ShaderMaterial) => void; applyDrops: () => void;
}) {
  let acc = 0, time = 0;
  return (dt: number, windMul = 1) => {
    const fixed = 1 / 60;
    acc = Math.min(acc + dt, fixed * 3);
    const res = o.res(), texel = 1 / res, cell = o.domainSize / res;
    const sub = Math.max(1, o.substeps()), dts = fixed / sub;
    const u = o.update.uniforms;
    u.uTexel.value.set(texel, texel);
    u.uK.value = Math.min(0.48, Math.pow((SIM.waveSpeed * dts) / cell, 2));   // < 0.5 keeps it stable
    u.uDamping.value = Math.pow(SIM.damping, 1 / sub);
    u.uWindAmp.value = (SIM.windAmp * windMul) / sub;
    o.applyDrops();
    let stepped = false;
    while (acc >= fixed) {
      acc -= fixed; time += fixed;
      for (let i = 0; i < sub; i++) { u.uTime.value = time; o.pass(o.update); }
      stepped = true;
    }
    if (stepped) {
      const n = o.normals.uniforms;
      n.uTexel.value.set(texel, texel);
      n.uCell.value = cell;
      o.pass(o.normals);
    }
  };
}

/** Drag across the water: a wake of drops along the segment, stronger and wider with speed. */
export function dragWake(from: THREE.Vector3, to: THREE.Vector3, dtSec: number, add: (d: Drop) => void) {
  const dist = to.distanceTo(from);
  if (dist <= 0.03) return;
  const speed = dist / dtSec;
  const strength = -Math.min(0.004 + speed * 0.0016, 0.03);
  const radius = 0.16 + Math.min(speed * 0.012, 0.18);
  const n = Math.min(8, Math.ceil(dist / (radius * 0.6)));
  for (let i = 1; i <= n; i++) {
    const q = from.clone().lerp(to, i / n);
    add({ x: q.x, z: q.z, radius, strength: strength / Math.sqrt(n) });
  }
}
// A tap on the water: add({ x, z, radius: 0.18, strength: -0.045 }). More sizes in water.json.

// ---------------------------------------------------------------- 2. water colour from two pickers
/** tint = light left after ~3 m of water; clarity stretches that distance. */
export function waterColour(tintHex = '#4dbfae', deepHex = '#0a5c55', clarity = 0.9) {
  const tint = new THREE.Color(tintHex);                     // linear (r187 colour management)
  const k = 1 / (3 * clarity);
  const absorb = new THREE.Vector3(
    -Math.log(Math.max(tint.r, 0.02)) * k, -Math.log(Math.max(tint.g, 0.02)) * k, -Math.log(Math.max(tint.b, 0.02)) * k);
  const deep = new THREE.Color(deepHex);
  const scatterDay = new THREE.Vector3(deep.r, deep.g, deep.b).multiplyScalar(0.9);
  return { absorb, scatterDay };   // per frame: scatter = scatterDay * (1 - 0.88*night) * (1 - 0.3*dusk) * (1 - 0.3*rain)
}

// ---------------------------------------------------------------- 3. planar reflection
/** Mirror camera with an oblique near plane at the water (Lengyel), so nothing under the surface
 *  leaks in. Render at `scale` of the screen (Medium 0.5, High 0.65, off below). */
export class PlanarReflection {
  enabled = true; scale = 0.5;
  textureMatrix = new THREE.Matrix4();
  rt: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane(); private clip = new THREE.Vector4(); private q = new THREE.Vector4();
  private v = new THREE.Vector3(); private look = new THREE.Vector3(); private up = new THREE.Vector3();
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  constructor(private renderer: THREE.WebGLRenderer, public level = 0, makeRT: (w: number, h: number, o: object) => THREE.WebGLRenderTarget) {
    this.rt = makeRT(1, 1, { depthBuffer: true });
  }
  setSize(w: number, h: number) { this.rt.setSize(Math.max(1, Math.round(w * this.scale)), Math.max(1, Math.round(h * this.scale))); }
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    if (!this.enabled) return;
    const h = this.level, cam = this.cam;
    cam.position.copy(camera.position).setY(2 * h - camera.position.y);
    camera.getWorldDirection(this.v);
    this.look.copy(camera.position).add(this.v).setY(2 * h - (camera.position.y + this.v.y));
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    cam.up.set(this.up.x, -this.up.y, this.up.z);
    cam.lookAt(this.look);
    cam.near = camera.near; cam.far = camera.far; cam.fov = camera.fov; cam.aspect = camera.aspect;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    cam.layers.mask = camera.layers.mask;
    this.textureMatrix.copy(this.bias).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    this.plane.setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, h, 0));
    this.plane.applyMatrix4(cam.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const p = cam.projectionMatrix.elements;
    this.q.set((Math.sign(this.clip.x) + p[8]) / p[0], (Math.sign(this.clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    p[2] = this.clip.x; p[6] = this.clip.y; p[10] = this.clip.z + 1; p[14] = this.clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.renderer.setRenderTarget(this.rt); this.renderer.clear(); this.renderer.render(scene, cam);
  }
}

// ---------------------------------------------------------------- 4. per-level water sizes
/** Phones cap sim 256² x 2 substeps, caustic map 512², caustic grid 192². Desktop uses the level's
 *  own numbers (calm-3d-look look.json -> qualityTiers). Water mesh segments = sim / 2. */
export function waterFor(q: { simRes: number; substeps: number; causticRes: number }, isMobile: boolean) {
  return isMobile
    ? { sim: Math.min(q.simRes, 256), steps: Math.min(q.substeps, 2), caustic: Math.min(q.causticRes, 512), grid: Math.min(q.simRes, 192) }
    : { sim: q.simRes, steps: q.substeps, caustic: q.causticRes, grid: q.simRes };
}

// ---------------------------------------------------------------- 5. rock field for a stream
/** A stone in stream coordinates: s = metres downstream along the centre line, a = metres across
 *  (same s/a your ribbon mesh writes into aFlow). rw / rl = waterline half-size across / along. */
export interface FieldRock { s: number; a: number; rw: number; rl: number }

/**
 * Bake once per stream into RGBA8 (Calm: 1024 along x 128 across). Read with LINEAR filtering.
 *  R  distance to the nearest stone's waterline: 0.5 + metres / 1.2 (capped at 0.6 m). A smooth
 *     ramp, so foam drawn from it has round, soft outlines at any texel size.
 *  G  wake behind each stone, widening and fading downstream.
 *  B  sideways push of the flow lines: 0.5 + shift / 1.2 (shift clamped to +-0.6 m).
 *  A  how much white water piles up there: 0.55 sides/behind .. 1.0 on the upstream face.
 */
export function bakeRockField(rocks: FieldRock[], length: number, halfWidth: number, texW = 1024, texH = 128) {
  // GLSL-order smoothstep (edge0, edge1, x). THREE.MathUtils.smoothstep is (x, min, max): Calm's
  // source once passed GLSL order to it, which zeroed the wake channel. Use this helper instead.
  const ss = (e0: number, e1: number, x: number) => { const t = THREE.MathUtils.clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
  const data = new Uint8Array(texW * texH * 4);
  for (let iv = 0; iv < texH; iv++) {
    const a = ((iv + 0.5) / texH * 2 - 1) * halfWidth;
    for (let iu = 0; iu < texW; iu++) {
      const s = ((iu + 0.5) / texW) * length;
      let edge = 0.6, upW = 0.55, wake = 0, shift = 0;
      for (const r of rocks) {
        const ds = s - r.s, da = a - r.a;
        if (Math.abs(ds) > r.rl * 2 + 6 || Math.abs(da) > r.rw * 4 + 1.2) continue;   // cheap reject
        const d = Math.hypot(da / Math.max(r.rw, 0.05), ds / Math.max(r.rl, 0.05));
        // distance from the elliptical waterline, measured along the ray from the centre
        const em = Math.hypot(da, ds) * (1 - 1 / Math.max(d, 1e-3));
        if (em < edge) {
          edge = em;
          upW = 0.55 + 0.45 * ss(0.25, -0.35, ds / Math.max(r.rl, 0.05));   // 1 upstream, 0.55 behind
        }
        if (ds > 0) {
          const width = r.rw * (0.75 + ds * 0.22);
          const fade = Math.exp(-ds / (r.rl * 3 + 1.0)) * 0.8 * ss(r.rl * 0.6, r.rl * 1.6 + 0.25, ds);
          wake = Math.max(wake, fade * ss(width, width * 0.25, Math.abs(da)));
        }
        const reach = Math.exp(-((ds / (r.rl * 2.4 + 0.3)) ** 2));
        shift += Math.sign(da || 1) * (r.rw * r.rw) / (Math.abs(da) + r.rw) * reach * (ds < 0 ? 0.85 : 1);
      }
      shift = Math.max(-0.6, Math.min(0.6, shift));
      const o = (iv * texW + iu) * 4;
      data[o] = Math.round(THREE.MathUtils.clamp(0.5 + edge / 1.2, 0, 1) * 255);
      data[o + 1] = Math.round(wake * 255);
      data[o + 2] = Math.round((0.5 + shift / 1.2) * 255);
      data[o + 3] = Math.round(upW * 255);
    }
  }
  const tex = new THREE.DataTexture(data, texW, texH, THREE.RGBAFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;   // shader uv: (s / length, a / halfWidth * 0.5 + 0.5)
}
// Neutral 1x1 field before the bake: new DataTexture(new Uint8Array([255, 0, 128, 140]), 1, 1).
// Calm packs both streams into one 1024 x 256 texture (upstream rows 0-127, downstream 128-255).
