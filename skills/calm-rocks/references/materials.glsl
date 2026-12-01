// Calm rocks: copy-ready stone shading (GLSL ES 3.0 / three.js ShaderMaterial fragment code).
// Extracted from Calm's terrain.ts (ROCK_FRAG), structures.ts (graniteMaterial, stoneMaterial)
// and glsl.ts (helpers). Numbers are Calm's.
//
// Expects, from the calm-3d-look skill (references/shaders.glsl):
//   lightSurface(albedo, p, n, ao), applyHaze(col, p), hash12, vnoise, uStyle (0.49), LITE define.
// Calm itself ends with lightSurfacePBR(col, p, n, ao, rough): lightSurface plus GGX sun shine and a
// Fresnel sky reflection weighted by realism (0.4) and wetness. If you don't have it, use
// lightSurface(col, p, n, ao) and drop the rough argument. Calm also applies seasonGrass() to moss
// colours and snowOn() before lighting; both are optional (identity if your scene has no seasons).
//
// Vertex shader for all of these: pass world position and world normal.
//   varying vec3 vWorld; varying vec3 vNormalW;
//   vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz;
//   vNormalW = normalize(mat3(modelMatrix) * normal);
// Shade in WORLD space so separate rock meshes and the ground read as one material.

// ---------------------------------------------------------------- extra helpers (glsl.ts)
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3. - 2. * f);
  float a = hash13(i), b = hash13(i + vec3(1, 0, 0)), c = hash13(i + vec3(0, 1, 0)), d = hash13(i + vec3(1, 1, 0));
  float e = hash13(i + vec3(0, 0, 1)), f1 = hash13(i + vec3(1, 0, 1)), g = hash13(i + vec3(0, 1, 1)), h = hash13(i + vec3(1, 1, 1));
  return mix(mix(mix(a, b, u.x), mix(c, d, u.x), u.y), mix(mix(e, f1, u.x), mix(g, h, u.x), u.y), u.z);
}
float fbm3(vec3 p){ float s = 0., a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise3(p); p = p * 2.02 + vec3(3.1, 1.7, 5.3); a *= 0.5; } return s; }
// two octaves only (phones): same average, less fine detail
float fbm3l(vec3 p){ return 0.5 * vnoise3(p) + 0.25 * vnoise3(p * 2.02 + vec3(3.1, 1.7, 5.3)) + 0.094; }
// x = distance to nearest feature, y = F2 - F1 (edge distance), z = cell id hash
vec3 voronoi(vec2 x){
  vec2 n = floor(x), f = fract(x);
  float d1 = 8., d2 = 8.; vec2 id = vec2(0.);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + hash22(n + g) * 0.85 + 0.075 - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) { d2 = d; }
  }
  d1 = sqrt(d1); d2 = sqrt(d2);
  return vec3(d1, d2 - d1, hash12(id));
}
// Painted brush strokes: short dabs on a diagonal across the surface, 0..1 (fade in with uStyle).
float brushStroke(vec3 p, vec3 n){
  vec3 t = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.)));
  vec3 b = cross(n, t);
  vec2 q = vec2(dot(p, t), dot(p, b));
  q = mat2(0.8, -0.6, 0.6, 0.8) * q;
  float s = vnoise(vec2(q.x * 1.6, q.y * 7.5)) * 0.6 + vnoise(vec2(q.x * 3.7 + 9., q.y * 16.)) * 0.4;
  return smoothstep(0.25, 0.75, s);
}
// Fine relief as a bent normal from 3D noise; fades out 25..60 m from the camera. uReal = realism
// (0.4 Natural, 0 Painted; calm-3d-look says skip realism on phones), so it costs nothing at 0.
uniform float uReal;
vec3 detailNormal(vec3 p, vec3 n, float freq, float amt){
  float k = amt * uReal * (1. - smoothstep(25., 60., distance(p, cameraPosition)));
  if (k <= 0.) return n;
  const mat3 ROT = mat3(0.788, -0.461, 0.408, 0.555, 0.815, -0.168, -0.255, 0.351, 0.901);
  vec3 q = ROT * p * freq; float e = 0.33;
  float v = vnoise3(q) + 0.5 * vnoise3(q * 2.7 + 5.);
  vec3 g = vec3(vnoise3(q + vec3(e, 0., 0.)) + 0.5 * vnoise3((q + vec3(e, 0., 0.)) * 2.7 + 5.),
                vnoise3(q + vec3(0., e, 0.)) + 0.5 * vnoise3((q + vec3(0., e, 0.)) * 2.7 + 5.),
                vnoise3(q + vec3(0., 0., e)) + 0.5 * vnoise3((q + vec3(0., 0., e)) * 2.7 + 5.)) - v;
  g /= e;
  return normalize(n - k * (g - n * dot(g, n)));
}

// ================================================================ A. NATURAL ROCK (boulders + ground)
// Calm's ROCK_FRAG, trimmed to the rock part. Warm brown-ochre rock, cracks, moss on tops,
// wet band at the waterline, algae tint below it. #define STREAM_STONE for river stones.
// uWaterY: local water surface height (Calm reads waterLevel(p.xz); use -50. where there is none).
uniform float uWaterY;
varying vec3 vWorld; varying vec3 vNormalW;
void main(){
  vec3 p = vWorld, n = normalize(vNormalW);
  float ref = uWaterY;
  float under = smoothstep(ref + 0.05, ref - 0.12, p.y);         // 0 above water, 1 below
#ifdef LITE
  float f1 = fbm3l(p * 0.7), f2 = fbm3l(p * 2.6 + 4.);
#else
  float f1 = fbm3(p * 0.7),  f2 = fbm3(p * 2.6 + 4.);
#endif
  vec3 rockA = vec3(0.27, 0.19, 0.12), rockB = vec3(0.6, 0.48, 0.33), rockDark = vec3(0.13, 0.09, 0.06);
  vec3 col = mix(rockA, rockB, smoothstep(0.3, 0.68, f1 + f2 * 0.35));
  // faint facets / cracks on dry rock only
#ifdef LITE
  vec3 vr = vec3(1., 1., 0.5);                                   // phones: no fine crack pattern
#else
  vec3 vr = voronoi(p.xz * 0.7 + vec2(p.y * 0.6, -p.y * 0.4));
#endif
  float crack = (1. - smoothstep(0.0, 0.035, vr.y)) * smoothstep(0.3, 0.7, f2) * (1. - under);
  col = mix(col, rockDark, crack * 0.45);
  col *= 0.88 + 0.24 * vr.z;                                     // per-facet tone
  // moss on upward faces, only 0.1..0.45 m and more above the water line
  float mossMask = smoothstep(0.55, 0.8, n.y + (f2 - 0.45) * 0.7 + (f1 - 0.45) * 0.4) * smoothstep(0.1, 0.45, p.y - ref);
  vec3 moss = mix(vec3(0.08, 0.2, 0.03), vec3(0.4, 0.55, 0.1), smoothstep(0.3, 0.65, f2 + vnoise(p.xz * 6.) * 0.2));
  col = mix(col, moss, mossMask);                                // Calm: seasonGrass(moss)
  // algae tint below the surface, wet darkening (35%) in the 0.45 m above it
  col *= mix(vec3(1.), vec3(0.8, 0.98, 0.86), under);
  col *= 1. - 0.35 * smoothstep(0.45, 0.0, p.y - ref) * (1. - under);
  float ao = mix(0.55, 1.0, smoothstep(0.25, 0.65, f2)) * (1. - crack * 0.4);
#ifdef STREAM_STONE
  // river stones: cool grey-brown, darker and a touch richer where wet, a little moss on dry tops
  vec3 sg = mix(vec3(0.2, 0.2, 0.18), vec3(0.4, 0.38, 0.32), smoothstep(0.3, 0.72, f1 + f2 * 0.3));
  float dry = smoothstep(0.02, 0.2, p.y - ref);
  col = mix(sg * vec3(0.55, 0.58, 0.6), sg, dry);
  col = mix(col, vec3(0.15, 0.3, 0.06), smoothstep(0.62, 0.86, n.y + (f2 - 0.5) * 0.7) * dry * 0.85);
  ao = mix(0.75, 1., dry);
#endif
  // painted strokes, strongest on steep walls
  float stroke = brushStroke(p * 1.3, n);
  col *= 1. + (stroke - 0.5) * 0.24 * uStyle * (0.5 + 0.5 * smoothstep(0.9, 0.4, n.y));
  vec3 nd = detailNormal(p, n, 2.6, 0.35 * (1. - under));
  float rough = mix(0.78, 0.95, mossMask);                       // bare stone smoother than moss
  gl_FragColor = vec4(applyHaze(lightSurface(col, p, nd, ao), p), 1.);   // Calm: lightSurfacePBR(col, p, nd, ao, rough)
}

// ---------------------------------------------------------------- A2. optional pool-floor pebbles
// Calm draws the pond/stream bed as rounded stones in the same shader, only where water is above
// (wrap in `if (pebbleMask > 0.)` so dry pixels skip it). inStream = 1 in streams (smoother, silted).
//   float pebbleMask = smoothstep(0.45, 0.8, n.y) * under;
//   vec3 big = voronoi(p.xz * 1.15 + 3.), pb = voronoi(p.xz * 3.1);
//   vec3 sc = big.z < 0.3 ? vec3(0.55, 0.53, 0.43) : big.z < 0.55 ? vec3(0.34, 0.39, 0.27)
//           : big.z < 0.8 ? vec3(0.47, 0.39, 0.28) : vec3(0.64, 0.6, 0.5);
//   float dome = smoothstep(0.0, 0.3, big.y);
//   vec3 stone = sc * mix(0.62 + 0.45 * dome, 0.86 + 0.18 * dome, inStream);
//   vec3 pc = pb.z < 0.33 ? vec3(0.6, 0.57, 0.48) : pb.z < 0.66 ? vec3(0.4, 0.42, 0.32) : vec3(0.52, 0.45, 0.35);
//   vec3 pebble = pc * mix(0.7 + 0.35 * smoothstep(0.0, 0.15, pb.y), 0.88 + 0.14 * smoothstep(0.0, 0.15, pb.y), inStream);
//   vec3 floorCol = mix(pebble, stone, smoothstep(0.1 - inStream * 0.06, 0.25 + inStream * 0.15, big.y + (f1 - 0.45) * 0.4));
//   col = mix(col, floorCol, pebbleMask);

// ================================================================ B. GRANITE (hero boulder, cliff blocks)
// Speckled grey granite, pale lichen, moss on tops and low down, earthy band where it enters the
// ground. Needs attribute aLocalY (-1 bottom .. 1 top, written by bigBoulder / cliffBlock) passed
// as varying vLocalY. uTint / uMoss: Calm hero (1,1,1)/1; cliff blocks (0.66,0.73,0.76)/0.45;
// wild-pond stones (0.95,0.97,0.92)/1.4.
//   float big = fbm3(p * 0.9), mid = fbm3(p * 3.1 + 5.), fine = vnoise3(p * 40.);
//   vec3 col = mix(vec3(0.34, 0.35, 0.34), vec3(0.6, 0.6, 0.58), smoothstep(0.3, 0.7, big + mid * 0.3));
//   col *= 0.88 + 0.22 * fine;                                                       // speckle
//   col = mix(col, vec3(0.16, 0.17, 0.17), smoothstep(0.62, 0.7, vnoise3(p * 20.)) * 0.5); // dark grains
//   col *= 0.9 + 0.12 * vnoise(vec2(p.x * 4. + p.z * 3., p.y * 0.6));                // weather streaks
//   col *= uTint;
//   vec3 lv = voronoi(p.xz * 2.2 + p.y * 1.3);                                      // lichen rosettes
//   col = mix(col, vec3(0.74, 0.76, 0.62), smoothstep(0.22, 0.12, lv.x) * step(0.72, lv.z) * 0.7);
//   float low = smoothstep(0.1, -0.7, vLocalY);
//   float moss = smoothstep(0.55, 0.85, n.y + (mid - 0.45) * 0.8) * smoothstep(0.45, 0.6, big + 0.12);
//   moss = max(moss, low * smoothstep(0.4, 0.62, mid + 0.1));
//   vec3 mcol = mix(vec3(0.12, 0.26, 0.05), vec3(0.42, 0.56, 0.13), vnoise(p.xz * 7.));
//   col = mix(col, mcol, clamp(moss * uMoss, 0., 0.9));
//   col = mix(col, col * vec3(0.55, 0.5, 0.42), smoothstep(-0.35, -0.85, vLocalY));  // earth + damp
//   col *= 1. + (brushStroke(p * 2.2, n) - 0.5) * 0.22 * uStyle;
//   float crevice = smoothstep(0.35, 0.2, mid);
//   float ao = (0.65 + 0.35 * smoothstep(-0.9, 0.2, vLocalY)) * (1. - crevice * 0.3);
//   n = detailNormal(p, n, 3.5, 0.45);
//   rough = mix(0.6, 0.9, clamp(moss * uMoss, 0., 1.));

// ================================================================ C. DRESSED STONE (steps, slabs, stepping stones)
// Slate / olive-grey with ochre stains, fine grit, moss creeping in, algae near water. Needs
// attribute aTone (0..1 per piece, written by placed()) passed as varying vTone.
//   vec3 col = mix(vec3(0.2, 0.23, 0.21), vec3(0.34, 0.33, 0.26), vTone);
//   col = mix(col, vec3(0.46, 0.36, 0.2), smoothstep(0.5, 0.8, fbm3(p * 1.3 + vTone * 5.)) * 0.55);
//   col *= 0.75 + 0.4 * fbm3(p * 2.5);
//   col *= 0.9 + 0.15 * vnoise3(p * 18.);                                           // fine grit
//   float moss = smoothstep(0.55, 0.7, fbm3(p * 1.6 + 7.) + (1. - n.y) * 0.08);
//   moss = max(moss, smoothstep(0.7, 0.85, vnoise(p.xz * 5.)) * 0.6);
//   vec3 mcol = mix(vec3(0.16, 0.32, 0.05), vec3(0.45, 0.6, 0.12), vnoise(p.xz * 7.));
//   col = mix(col, mcol, moss * 0.85);
//   float wet = smoothstep(0.35, -0.05, p.y - uWaterY);                             // Calm: water at y = 0
//   col = mix(col, col * vec3(0.55, 0.7, 0.55), wet);                               // algae / wet stone
//   n = detailNormal(p, n, 5., 0.4);
//   ao = 0.85; rough = mix(0.62, 0.9, moss);

// ================================================================ D. MOSS LUMPS (instanced cushions)
// Vertex: w = modelMatrix * instanceMatrix * vec4(position, 1.); vN = normalize(mat3(instanceMatrix) * normal).
//   float f = vnoise(vWorld.xz * 22. + vWorld.y * 11.) * 0.5 + vnoise(vWorld.xz * 6.) * 0.5;
//   vec3 col = mix(vec3(0.17, 0.34, 0.05), vec3(0.55, 0.72, 0.14), smoothstep(0.25, 0.85, f));
//   vec3 n = normalize(normalize(vN) + vec3(0., 0.6, 0.));                         // soft, sky-facing
//   vec3 c = lightSurface(col, vWorld, n, 0.75 + 0.25 * f);
//   c += col * uSunColor * 0.08 * (1. - abs(dot(normalize(vN), uSunDir)));         // fuzzy rim
//   gl_FragColor = vec4(applyHaze(c, vWorld), 1.);
