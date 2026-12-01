// FISH_DEFORM — the Calm swimming wave (from koi-pond src/caustics.ts).
// Paste into the vertex shader of EVERY pass that draws fish (colour pass, the floor-shadow
// pass, any depth/shadow pass) so the silhouette matches. Geometry is unit length, nose at +x 0.5,
// tail at -x 0.5, built by fishGeometry() in creatures.ts.
//
// Expects:
//   attribute float aPart  per vertex:   0 body, 1 tail/dorsal fins + whiskers, 2 pectoral fins
//   attribute vec4  aFish  per instance: x phase, y seed, z bend, w speed (clamped to 2.5)
// CPU side, per frame:  phase += dt * (4 + speed * 10);  bend eases to clamp(-turnRate*0.14, ±0.7)
// at rate dt*6. Write [phase, seed, bend, min(speed, 2.5)] into aFish.

attribute float aPart;
attribute vec4 aFish;
vec3 fishDeform(vec3 p){
  float phase = aFish.x, bend = aFish.z, sp = aFish.w;
  float t = clamp((0.42 - p.x) / 1.15, 0., 1.);          // 0 at the head, 1 at the tail tip
  float amp = (0.012 + 0.12 * t * t) * (0.7 + 0.5 * sp);  // head almost still, tail sweeps; faster = wider
  p.z += amp * sin(p.x * 7.0 + phase);                    // travelling wave along the body
  p.z += bend * p.x * p.x * 1.3;                          // turning bends the whole body into an arc
  if (aPart > 1.5) p.y += sin(phase * 0.5 + sign(p.z) * 1.3) * 0.35 * max(abs(p.z) - 0.08, 0.);   // pectorals paddle
  // fins trail a little behind the body's sway, rippling towards their edges
  if (aPart > 0.5 && aPart < 1.5) p.z += sin(phase - 1.1 + p.x * 9. + p.y * 6.) * 0.025 * clamp(abs(p.y) * 6. + t * t, 0., 1.);
  return p;
}

// Vertex main (colour pass):
//   vec4 w = modelMatrix * instanceMatrix * vec4(fishDeform(position), 1.);
//   vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
//   gl_Position = projectionMatrix * viewMatrix * w;
//
// Fragment notes (Calm):
//   - material: ShaderMaterial, side DoubleSide, defines { SPECIES: code }; one #if branch per species.
//   - fins (vPart > 0.5): flip the normal on back faces: if (!gl_FrontFacing) n = -n;
//   - light with lightSurfaceEx(col, vWorld, n, 1.0, 0.35) from the calm-3d-look skill,
//     then add sun specular pow(max(dot(reflect(-uSunDir,n),V),0.),40.) * (1. - vPart*0.5) * 0.25,
//     faded underwater by exp(-uAbsorb * max(uPondY - vWorld.y, 0.) * 2.).
//   - per-species spec scale: catfish 0.12 (matte skin), ginbuna 0.5, others 1.
