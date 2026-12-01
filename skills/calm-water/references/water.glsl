// Calm water: copy-ready GLSL blocks (WebGL2 / three.js ShaderMaterial, r187).
// Taken from the Calm koi-pond app (waterSim.ts, water.ts, caustics.ts, river.ts, glsl.ts) and
// lightly generalised. Numbers are Calm's standard; see water.json for the full list.
//
// Helpers these blocks expect (not repeated here):
//   hash12, vnoise                   -> calm-3d-look/references/shaders.glsl
//   canopyShadow(p)  sun visibility 0..1 (sun shadow map x clouds), applyHaze(col, p),
//   skyColor(dir)    procedural sky, dayLight() overall light level 0..1.5
//                    -> calm-3d-look shaders.glsl / your scene's lighting
//   #include <packing> for perspectiveDepthToViewZ
// Shared uniforms (one object, shared by reference across materials, like Calm's `G`):
//   uTime, uSunDir, uSunColor, uSkyColor, uAbsorb (vec3, per metre), uHeightMap (top-down floor
//   height), uDomain (minX, minZ, size, 0), uPondY (water level), uCaustics, uCausticIntensity,
//   uFlowSpeed, uWind, uSwell, uNight.
//
// =============================================================== 1. small water helpers
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
// value noise + analytic derivatives (x = value, yz = gradient): cheap ripple normals
vec3 noised(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f); vec2 du = 6. * f * (1. - f);
  float a = hash12(i), b = hash12(i + vec2(1, 0)), c = hash12(i + vec2(0, 1)), d = hash12(i + vec2(1, 1));
  return vec3(a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y,
              du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx));
}
const float IOR_W = 0.75;                                   // air -> water (1 / 1.33)
vec2 domainUV(vec2 xz){ return (xz - uDomain.xy) / uDomain.z; }

// Pond current: source at the inflow, sink at the outflow, gentle drift between them.
// uFlowPts = (inflow x, z, outflow x, z). Use any smooth 2D field for your own water body.
vec2 flowAt(vec2 p){
  vec2 a = p - uFlowPts.xy, b = p - uFlowPts.zw;
  vec2 d = normalize(uFlowPts.zw - uFlowPts.xy);
  return (a * (2.6 / (dot(a, a) + 3.)) - b * (2.6 / (dot(b, b) + 3.)) + d * 0.05) * uFlowSpeed;
}
vec2 swellAt(vec2 p){
  vec3 a = noised(p * 1.3 + uTime * vec2(0.09, 0.05));
  vec3 b = noised(p * 2.7 + uTime * vec2(-0.13, 0.1) + 21.);
  return a.yz * 0.065 + b.yz * 0.06;
}
// Flow-mapped mid-scale waves: two copies advected along the current, cross-faded so neither
// stretches. Use the SAME function in the surface and the caustic pass so light matches waves.
vec2 swellGrad(vec2 p){
  vec2 f = flowAt(p) * 5.;
  float ph = fract(uTime * 0.2), ph1 = fract(ph + 0.5);
  return mix(swellAt(p - f * ph), swellAt(p - f * ph1 + vec2(3.7, 1.3)), abs(ph - 0.5) * 2.) * uSwell;
}

// =============================================================== 2. ripple simulation (full-screen passes)
// State texture: r height, g velocity, b/a normal x/z. Ping-pong two float targets.
// solid(uv) = 1 where the ground is above the water: step(uPondY - 0.03, floorHeight).
float solid(vec2 uv){ return step(uPondY - 0.03, texture(uHeightMap, uv).r); }

// --- update (run `substeps` times per 1/60 s). uK = min(0.48, (waveSpeed*dtSub/cell)^2),
//     uDamping = 0.988^(1/substeps), uWindAmp = windAmp * windMul / substeps
void simUpdate(){                       // vUv from a full-screen quad
  vec4 s = texture(uState, vUv);
  if (solid(vUv) > 0.5) { gl_FragColor = vec4(0.); return; }
  float h = s.r;
  vec2 dx = vec2(uTexel.x, 0.), dy = vec2(0., uTexel.y);
  // a wall neighbour returns the centre height: waves bounce off the shore
  float hl = mix(texture(uState, vUv - dx).r, h, solid(vUv - dx));
  float hr = mix(texture(uState, vUv + dx).r, h, solid(vUv + dx));
  float hd = mix(texture(uState, vUv - dy).r, h, solid(vUv - dy));
  float hu = mix(texture(uState, vUv + dy).r, h, solid(vUv + dy));
  float v = s.g + uK * (hl + hr + hd + hu - 4. * h);
  // ambient forcing so the surface is never dead still: slow swell + patchy wind ripples
  vec2 p = vUv * 24.;
  float swell = vnoise(p * 0.35 + uTime * vec2(0.05, 0.08)) - 0.5;
  float gust = smoothstep(0.45, 0.85, vnoise(p * 0.2 - uTime * vec2(0.06, 0.02)));
  float ripple = vnoise(p * 3.1 + uTime * vec2(1.1, -0.7)) - 0.5;
  v += (swell * 0.6e-5 + ripple * gust * 2.2e-5) * uWindAmp;
  v *= uDamping;
  h = (h + v) * 0.99985;                 // tiny leak so the level never creeps
  gl_FragColor = vec4(h, v, s.b, s.a);
}
// --- normals (once, after the substeps). uCell = domain size / res
//     same hl/hr/hd/hu as above, then:
//     vec3 n = normalize(vec3(hl - hr, 2. * uCell, hd - hu)); gl_FragColor = vec4(s.r, s.g, n.x, n.z);
// --- drops (batches of 16): uDrops[i] = (u, v, radius / size, strength)
//     float l = length(vUv - d.xy) / d.z;
//     if (l < 1.) s.r += (0.5 + 0.5 * cos(l * 3.14159265)) * d.w;
//     s.r *= 1. - solid(vUv);

// =============================================================== 3. pond surface (fragment)
// Drawn after the opaque scene into an HDR target with a depth texture. Needs uSceneColor,
// uSceneDepth, uResolution, uNear, uFar, uProjInv, uCamWorld, uViewProj, uRefl/uReflMat/uReflOn,
// uScatter (in-scatter colour), uNormalScale 1.6, uDetail 1, uSpec 1, uReflDistort 1.
float viewZ(float d){ return perspectiveDepthToViewZ(d, uNear, uFar); }
vec3 worldFromDepth(vec2 uv, float d){
  vec4 v = uProjInv * vec4(uv * 2. - 1., d * 2. - 1., 1.); v /= v.w; return (uCamWorld * v).xyz;
}
void pondSurface(){
  vec2 suv = gl_FragCoord.xy / uResolution;
  float sceneD = texture(uSceneDepth, suv).r;
  float wz = viewZ(gl_FragCoord.z);
  if (viewZ(sceneD) > wz + 0.002) discard;                    // manual depth test

  // normal: simulated waves + fine ripples advected by the current (two phases) + swell
  vec4 s = texture(uSim, vSimUv);
  vec2 p = vWorld.xz;
  float gust = 0.55 + 0.9 * vnoise(p * 0.25 + uTime * vec2(0.07, 0.03));
  vec2 fv = flowAt(p) * 4.;
  float ph = fract(uTime * 0.25), ph1 = fract(ph + 0.5);
  vec2 q0 = p - fv * ph, q1 = p - fv * ph1 + vec2(5.3, 2.9);
  vec2 g0 = noised(q0 * 6.1 + uTime * vec2(0.29, -0.21)).yz * 0.02 + noised(q0 * 13. - uTime * vec2(0.4, 0.33) + 3.).yz * 0.019 + noised(q0 * 27. + uTime * vec2(0.5, 0.45) + 9.).yz * 0.014;
  vec2 g1 = noised(q1 * 6.1 + uTime * vec2(0.29, -0.21)).yz * 0.02 + noised(q1 * 13. - uTime * vec2(0.4, 0.33) + 3.).yz * 0.019 + noised(q1 * 27. + uTime * vec2(0.5, 0.45) + 9.).yz * 0.014;
  vec2 g = mix(g0, g1, abs(ph - 0.5) * 2.) * uDetail * gust * (0.55 + 0.45 * uWind);
  g += swellGrad(p);
  vec3 N = normalize(vec3(s.b * uNormalScale - g.x, 1.0, s.a * uNormalScale - g.y));
  vec3 V = normalize(cameraPosition - vWorld);

  // refraction: offset from the SMOOTH floor-height map, not per-pixel scene depth, so a fish and
  // the floor beside it shift together (no torn edges, no ghost copies)
  vec3 sceneP = worldFromDepth(suv, sceneD);
  vec3 Nr = normalize(vec3(N.x * 0.55, 1.0, N.z * 0.55));
  vec3 Rr = refract(-V, Nr, IOR_W);
  float wdepth = clamp(vWorld.y - texture(uHeightMap, vSimUv).r, 0.05, 2.5);
  vec3 hitR = vWorld + Rr * (wdepth / max(-Rr.y, 0.2));
  vec3 hitS = vWorld - V * (wdepth / max(V.y, 0.2));
  vec4 cR = uViewProj * vec4(hitR, 1.), cS = uViewProj * vec4(hitS, 1.);
  vec2 off = clamp((cR.xy / cR.w - cS.xy / cS.w) * 0.5, vec2(-0.03), vec2(0.03));
  vec2 ruv = clamp(suv + off, vec2(0.001), vec2(0.999));
  float rd = texture(uSceneDepth, ruv).r;
  float bad = step(wz, viewZ(rd));                             // landed on something above water
  ruv = mix(ruv, suv, bad); rd = mix(rd, sceneD, bad);
  vec3 bottomP = worldFromDepth(ruv, rd);
  float path = min(distance(vWorld, bottomP), 20.);
  vec2 dd = ruv - suv;
  vec3 refr = vec3(texture(uSceneColor, ruv + dd * 0.03).r, texture(uSceneColor, ruv).g, texture(uSceneColor, ruv - dd * 0.03).b);

  // absorption (Beer-Lambert along the real path) + in-scattered colour, dimmer in shade
  vec3 T = exp(-uAbsorb * path);
  float sh = canopyShadow(vWorld);
  vec3 under = refr * T + uScatter * (0.35 + 0.65 * sh) * (1. - T);

  // reflection: planar mirror, nudged by the ripple normal, short vertical smear
  vec3 Rf = reflect(-V, N); Rf.y = max(Rf.y, 0.03);
  vec3 refl = skyColor(Rf);                                    // fallback when reflections are off
  if (uReflOn > 0.5) {
    vec4 rc = uReflMat * vec4(vWorld.x, uPondY, vWorld.z, 1.);
    vec2 r0 = rc.xy / rc.w;
    vec2 wob = N.xz * 0.05 * uReflDistort * (0.6 + 0.4 * clamp(-wz / 30., 0., 1.));
    refl = texture(uRefl, clamp(r0 + wob, vec2(0.001), vec2(0.999))).rgb * 0.5
         + texture(uRefl, clamp(r0 + wob * 1.6 + vec2(0., 0.006), vec2(0.001), vec2(0.999))).rgb * 0.25
         + texture(uRefl, clamp(r0 + wob * 0.5 - vec2(0., 0.006), vec2(0.001), vec2(0.999))).rgb * 0.25;
  }
  float F = 0.02 + 0.98 * pow(1. - max(dot(N, V), 0.), 5.);   // Schlick, water F0 = 0.02

  // glints: very tight sun lobes; a broad lobe at night for the moon path
  float sd = max(dot(reflect(-V, N), uSunDir), 0.);
  vec3 spec = uSunColor * (pow(sd, 2400.) * 14. + pow(sd, 300.) * 0.35) * sh * uSpec;
  spec += uSunColor * (pow(sd, 260.) * 2.2 + pow(sd, 60.) * 0.12) * uNight * uSpec;
  spec = min(spec, vec3(16.));

  vec3 col = mix(under, refl, F) + spec;
  // soft bright lip where the water thins out against the shore (last 0.1 m)
  float shore = smoothstep(0.1, 0.0, vWorld.y - sceneP.y);
  col += vec3(0.85, 1.0, 0.95) * dayLight() * shore * 0.18 * sh * (0.5 + 0.5 * vnoise(p * 14. + uTime));
  col = applyHaze(col, vWorld);
  gl_FragColor = vec4(col, -wz);                               // alpha = linear depth for post
}

// =============================================================== 4. pond caustics (light map)
// A grid (sim res^2, phones max 192^2) over the domain, drawn top-down into a float target with
// additive blending (One, One). Each vertex refracts the sun through the simulated normal.
// --- vertex (uv = grid uv)
vec3 hitFloor(vec3 o, vec3 d){                                 // two-step floor intersection
  float b = texture(uHeightMap, domainUV(o.xz)).r;
  vec3 p = o + d * ((b - o.y) / d.y);
  b = texture(uHeightMap, domainUV(p.xz)).r;
  return o + d * ((min(b, uPondY - 0.01) - o.y) / d.y);
}
void causticVertex(){
  vec4 s = texture(uSim, uv);
  vec3 pos = vec3(uDomain.x + uv.x * uDomain.z, uPondY, uDomain.y + uv.y * uDomain.z);
  vec2 sg = swellGrad(pos.xz);
  vec3 N = normalize(vec3(s.b * 1.6 - sg.x, 1., s.a * 1.6 - sg.y));
  vOld = hitFloor(pos, refract(-uSunDir, vec3(0., 1., 0.), IOR_W));
  vNew = hitFloor(pos + vec3(0., s.r, 0.), refract(-uSunDir, N, IOR_W));
  vWet = step(texture(uHeightMap, uv).r, uPondY - 0.02);
  gl_Position = vec4(domainUV(vNew.xz) * 2. - 1., 0., 1.);
}
// --- fragment: light focused into a smaller area = brighter
void causticFragment(){
  float oldArea = length(dFdx(vOld)) * length(dFdy(vOld));
  float newArea = length(dFdx(vNew)) * length(dFdy(vNew));
  gl_FragColor = vec4(min(oldArea / max(newArea, 1e-7), 6.) * vWet, 0., 0., 1.);
}
// --- lookup on any underwater surface (weaker when the sun is low)
float causticAt(vec3 p){
  float c = texture(uCaustics, domainUV(p.xz)).r;
  return max(mix(1.0, pow(c, 1.7) * 0.75 + 0.08, uCausticIntensity * smoothstep(0.12, 0.55, uSunDir.y)), 0.);
}

// =============================================================== 5. stream caustics (procedural)
// For running water with no simulation. Cell centres circle on their own paths so the network
// keeps stretching, splitting and closing up instead of sliding past as a fixed mesh.
vec2 cellEdge(vec2 x, float t){
  vec2 n = floor(x), f = fract(x);
  float d1 = 8., d2 = 8.;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 h = hash22(n + g);
    vec2 o = 0.5 + 0.42 * sin(t * (0.55 + 0.6 * h) + 6.2831 * h);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
  }
  return vec2(sqrt(d1), sqrt(d2) - sqrt(d1));                  // y = F2 - F1, small near a wall
}
// Returns a light multiplier (1 = none). depth = water depth above p. Flow runs towards +z; for
// any other direction rotate p.xz into stream coordinates first.
float streamCaustic(vec3 p, float depth){
  float t = uTime;
  vec2 flow = vec2(0., t * 0.5 * uFlowSpeed);
  vec2 q = p.xz * vec2(0.85, 0.68) - flow;                      // large cells: few lines
  // bend the straight cell walls into wavy lines with a slow, drifting two-level warp
  q += 0.62 * (vec2(vnoise(q * 0.8 + vec2(t * 0.22, 0.)), vnoise(q * 0.8 + vec2(4.1, -t * 0.2))) - 0.5);
  q += 0.22 * (vec2(vnoise(q * 1.9 + vec2(-t * 0.3, 2.3)), vnoise(q * 1.9 + vec2(7.7, t * 0.27))) - 0.5);
  vec2 c1 = cellEdge(q, t * 1.25);
#ifdef LITE
  float e = c1.y;                                               // phones: one network
#else
  vec2 c2 = cellEdge(q * 1.65 + vec2(5.3, 1.7) - flow * 0.35, t * 1.6);
  float e = min(c1.y, c2.y * 1.9);                              // faint second network crossing
#endif
  float dist = distance(p, cameraPosition);
  float w = 0.035 + depth * 0.07 + dist * 0.003;               // softer when deep or far
  float line = 1. - smoothstep(0., w, e);
  line *= line;
  line *= 0.55 + 0.6 * vnoise(q * 1.4 + vec2(t * 0.35, -t * 0.2));            // uneven along lines
  line *= smoothstep(0.3, 0.75, vnoise(q * 0.42 + vec2(t * 0.12, -t * 0.09))); // patches come and go
  float fade = exp(-depth * 0.9) * (1. - smoothstep(16., 42., dist));          // no far shimmer
  return mix(1., mix(1., 0.9 + line * 0.6, fade), uCausticIntensity);
}
// In the shared lighting, apply it only to faces turned up to the light:
//   floorLight = mix(1., streamCaustic(p, d), smoothstep(0.2, 0.8, n.y));
// and attenuate the sun along its refracted path:
//   vec3 Lr = -refract(-uSunDir, vec3(0,1,0), IOR_W);
//   sun *= floorLight * exp(-uAbsorb * d / max(Lr.y, 0.25));  ambient *= exp(-uAbsorb * d * 1.5);

// =============================================================== 6. stream surface around rocks
// Ribbon mesh with aFlow = (s along, a across, extra foam) and aTan (flow direction xz).
// uRockTex = field baked by bakeRockField() in water.ts. rkUv maps (s, a) into it.
// Inside the stream fragment, after the manual depth test:
//   vec2 T = normalize(vTan), B = vec2(-T.y, T.x);
//   float s = vFlow.x, a0 = vFlow.y, t = uTime * 1.6 * uFlowSpeed;
//   vec4 rk = texture(uRockTex, rkUv);
//   float edgeD = (rk.r - 0.5) * 1.2;                // metres from nearest stone waterline (<0 inside)
//   float wake = rk.g;
//   float collar = (1. - smoothstep(0., 0.1 + 0.16 * rk.a, max(edgeD, 0.))) * rk.a;
//   float overStone = smoothstep(0.03, -0.06, edgeD);
//   float a = a0 - (rk.b - 0.5) * 1.2;               // flow lines bow out round each stone
//   // ripples stretched along the flow, each layer meandering across it so the surface keeps
//   // changing shape instead of sliding past like a fixed sheet
//   vec3 n1 = noised(vec2(a * 1.6 + 0.45 * sin(s * 0.35 + uTime * 0.55), (s - t) * 0.7));
//   vec3 n2 = noised(vec2(a * 3.5 + 0.3 * sin(s * 0.9 - uTime * 1.05), (s - t * 1.1) * 1.6) + 7.);
//   vec3 n3 = noised(vec2(a * 8. + 0.18 * sin(s * 2.3 + uTime * 1.7), (s - t * 1.25) * 3.5) + 3.);
//   vec2 g = n1.yz * vec2(1.6, 0.7) * 0.09 + n2.yz * vec2(3.5, 1.6) * 0.035 + n3.yz * vec2(8., 3.5) * 0.012 * (1. + wake * 2.5);
//   g *= 1. + wake * 0.8 + collar * 0.6;
//   vec2 gw = g.x * B + g.y * T;
//   vec3 N = normalize(vec3(-gw.x, 1., -gw.y));
//   ... refraction offset N.xz * 0.02, absorb * path * 0.9 (path max 6), F as the pond ...
//   vec3 spec = min(uSunColor * (pow(sd, 1500.) * 9. + pow(sd, 260.) * 0.15) * sh, vec3(10.));
//   vec3 col = mix(under, skyColor(Rf), F) + spec;
//   // foam streaks: heavier below falls (vFlow.z), along banks, over shallows
//   float streak = vnoise(vec2(a * 5., (s - t * 1.05) * 0.5)) * 0.6 + vnoise(vec2(a * 11., (s - t) * 1.3) + 5.) * 0.4;
//   float amt = clamp(vFlow.z + smoothstep(0.55, 1., abs(a) / uHalfW) * 0.3 + smoothstep(0.25, 0., vWorld.y - bp.y) * 0.4 * (1. - overStone), 0., 1.);
//   float foam = smoothstep(0.78 - amt * 0.5, 0.95 - amt * 0.45, streak) * (0.25 + 0.75 * amt);
//   // white water round stones: two ROTATED noise layers, so no grid-aligned edges
//   vec2 cq = mat2(0.82, -0.57, 0.57, 0.82) * vec2(a * 8. + uTime * 0.7, (s - t * 0.6) * 6.5);
//   float churn = vnoise(cq) * 0.6 + vnoise(mat2(0.57, 0.82, -0.82, 0.57) * cq * 1.9 + 4.3) * 0.4;
//   float wakeStreak = vnoise(vec2(a * 7., (s - t * 1.3) * 2.2)) * 0.65 + vnoise(vec2(a * 15., (s - t * 1.4) * 4.) + 3.) * 0.35;
//   float rockFoam = max(collar * smoothstep(0.35, 0.85, churn + collar * 0.25) * 0.75,
//                        wake * smoothstep(0.62, 0.9, wakeStreak) * 0.5);
//   vec3 white = uSkyColor * 1.6 + uSunColor * 0.55 * sh;
//   col = mix(col, white, foam * 0.85);
//   col = mix(col, white * 0.72, rockFoam);          // softer white: stays under the bloom threshold
