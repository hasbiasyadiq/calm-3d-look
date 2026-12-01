// Calm ground shader: one world-space material for terrain AND boulders, so they read as one
// surface. Layer order: rock/earth base -> cracks -> moss -> (lush ivy patch) -> pool-floor
// pebbles -> algae + wet line -> lawn -> path -> brush strokes -> snow -> light + haze.
// Extracted from Calm src/terrain.ts (ROCK_FRAG). Colours are linear RGB.
//
// Expects these helpers (Calm src/glsl.ts NOISE + GLOBALS; the calm-3d-look skill has the
// lighting ones):
//   vnoise(vec2), vnoise3(vec3), fbm3(vec3) [4 oct], fbm3l(vec3) [2 oct, phones],
//   voronoi(vec2) -> (F1, F2-F1, cell hash),
//   waterLevel(vec2 xz) -> (surface height, 1 stream / 0 pond / -1 dry),
//   seasonGrass(vec3), snowOn(col, p, n, k), brushStroke(p, n), detailNormal(p, n, freq, amt),
//   lightSurfacePBR(col, p, n, ao, roughness), applyHaze(col, p), uniforms uStyle, uWild.
// LITE is defined on phones (matchMedia('(pointer: coarse)')) before any shader is built.

uniform sampler2D uPathTex;  // r = worn core, g = mossy margin (baked on the CPU, 0.08 m/texel)
uniform vec4 uPathBox;       // x0, z0, width, depth of the mask in world XZ
varying vec3 vWorld; varying vec3 vNormalW;

void main(){
  vec3 p = vWorld;
  vec3 n = normalize(vNormalW);
  vec2 wl = waterLevel(p.xz);
  float ref = wl.y < -0.5 ? -50. : wl.x;                 // local water line (pond, stream or none)
  float under = smoothstep(ref + 0.05, ref - 0.12, p.y);  // 1 below the water
#ifdef LITE
  float f1 = fbm3l(p * 0.7);
  float f2 = fbm3l(p * 2.6 + 4.);
#else
  float f1 = fbm3(p * 0.7);
  float f2 = fbm3(p * 2.6 + 4.);
#endif

  // 1. rock / earth base
  vec3 rockA = vec3(0.27, 0.19, 0.12), rockB = vec3(0.6, 0.48, 0.33), rockDark = vec3(0.13, 0.09, 0.06);
  vec3 col = mix(rockA, rockB, smoothstep(0.3, 0.68, f1 + f2 * 0.35));

  // 2. faint cracks on dry rock (skipped on phones)
#ifdef LITE
  vec3 vr = vec3(1., 1., 0.5);
#else
  vec3 vr = voronoi(p.xz * 0.7 + vec2(p.y * 0.6, -p.y * 0.4));
#endif
  float crack = (1. - smoothstep(0.0, 0.035, vr.y)) * smoothstep(0.3, 0.7, f2) * (1. - under);
  col = mix(col, rockDark, crack * 0.45);
  col *= 0.88 + 0.24 * vr.z;

  // 3. moss on upward faces, only above the water line
  float mossMask = smoothstep(0.55, 0.8, n.y + (f2 - 0.45) * 0.7 + (f1 - 0.45) * 0.4) * smoothstep(0.1, 0.45, p.y - ref);
  vec3 moss = mix(vec3(0.08, 0.2, 0.03), vec3(0.4, 0.55, 0.1), smoothstep(0.3, 0.65, f2 + vnoise(p.xz * 6.) * 0.2));
  col = mix(col, seasonGrass(moss), mossMask);
  // (Calm adds a "lush" ivy/cushion-moss patch on chosen banks, steep faces included. Use 3D noise
  //  there: 2D noise sheared by height smears into diagonal streaks on a steep face.)

  // 4. pebbles on the pool floor (only computed where there is water above)
  float pebbleMask = smoothstep(0.45, 0.8, n.y) * under;
  if (pebbleMask > 0.) {
    vec3 big = voronoi(p.xz * 1.15 + 3.);
    vec3 pb = voronoi(p.xz * 3.1);
    vec3 sc = big.z < 0.3 ? vec3(0.55, 0.53, 0.43) : big.z < 0.55 ? vec3(0.34, 0.39, 0.27) : big.z < 0.8 ? vec3(0.47, 0.39, 0.28) : vec3(0.64, 0.6, 0.5);
    float dome = smoothstep(0.0, 0.3, big.y);
    float inStream = step(0.5, wl.y);                     // stream stones: worn smooth, edges barely darken
    vec3 stone = sc * mix(0.62 + 0.45 * dome, 0.86 + 0.18 * dome, inStream);
    vec3 pc = pb.z < 0.33 ? vec3(0.6, 0.57, 0.48) : pb.z < 0.66 ? vec3(0.4, 0.42, 0.32) : vec3(0.52, 0.45, 0.35);
    vec3 pebble = pc * mix(0.7 + 0.35 * smoothstep(0.0, 0.15, pb.y), 0.88 + 0.14 * smoothstep(0.0, 0.15, pb.y), inStream);
    vec3 floorCol = mix(pebble, stone, smoothstep(0.1 - inStream * 0.06, 0.25 + inStream * 0.15, big.y + (f1 - 0.45) * 0.4));
    col = mix(col, floorCol, pebbleMask);
  }

  // 5. algae tint below the surface, wet darkening in a 0.45 m band above the water line
  col *= mix(vec3(1.), vec3(0.8, 0.98, 0.86), under);
  col *= 1. - 0.35 * smoothstep(0.45, 0.0, p.y - ref) * (1. - under);
  float ao = mix(0.55, 1.0, smoothstep(0.25, 0.65, f2)) * (1. - crack * 0.4);

  // 6. lawn (optional): baked mask lt (r coverage, g flat core) in the lawn's own frame.
  //   lawn  = smoothstep(0.25,0.65, lt.r + (vnoise(xz*6)-.5)*.35 + (vnoise(xz*19)-.5)*.15)
  //           * smoothstep(0.25,0.45, p.y) * smoothstep(0.45,0.75, n.y);     // steep bank stays rock
  //   turf  = vnoise(xz*42)*.5 + vnoise(xz*9)*.3 + vnoise(xz*2.2)*.2;
  //   grass = mix(vec3(0.1,0.26,0.05), vec3(0.24,0.45,0.1), turf);
  //   mowing stripes +-7% on the flat (none when uWild); shaggier x vec3(0.75,0.85,0.7) on the bank;
  //   col = mix(col, seasonGrass(grass), lawn); ao = mix(ao, 0.9 + 0.1*turf, lawn).

  // 7. path: a trodden earth-and-grit track, ragged, narrower than its carved bed, mossy margins
  vec2 puv = (p.xz - uPathBox.xy) / uPathBox.zw;
  if (all(greaterThan(puv, vec2(0.))) && all(lessThan(puv, vec2(1.)))) {
    vec2 pm = texture(uPathTex, puv).rg;
    if (pm.r + pm.g > 0.002) {
      float garden = 1. - uWild;
      float g1 = vnoise(p.xz * 9.), g2 = vnoise(p.xz * 31. + 3.), g3 = vnoise(p.xz * 1.7 + 11.);
      float core = smoothstep(0.35, 0.85, pm.r + (g1 - 0.5) * 0.6 + (g3 - 0.5) * 0.35);
      core *= 1. - 0.45 * smoothstep(0.55, 0.8, g2 * 0.6 + g3 * 0.6);    // grass creeping in, in patches
      vec3 earth = mix(vec3(0.27, 0.22, 0.15), vec3(0.4, 0.35, 0.26), g1) * (0.85 + 0.25 * g2);
      earth = mix(earth, col * vec3(0.8, 0.7, 0.55), 0.25);              // tinted by the ground it crosses
      col = mix(col, earth, core * garden * 0.85);
      vec3 mossCol = mix(col, seasonGrass(vec3(0.12, 0.25, 0.06)), 0.5);
      col = mix(col, mossCol, smoothstep(0.2, 0.75, pm.g + (g2 - 0.5) * 0.4) * (1. - core) * garden * 0.5);
      col = mix(col, col * vec3(0.9, 0.86, 0.78), pm.r * uWild * 0.5);   // wild: only a faint trail
      mossMask *= 1. - core * garden;
    }
  }

  // 8. painted brush strokes (strongest on steep walls), snow, fine relief, light, haze
  float stroke = brushStroke(p * 1.3, n);
  col *= 1. + (stroke - 0.5) * 0.24 * uStyle * (0.5 + 0.5 * smoothstep(0.9, 0.4, n.y));
  col = snowOn(col, p, n, 1.);
  vec3 nd = detailNormal(p, n, 2.6, 0.35 * (1. - under));          // Calm also multiplies by (1 - lawn)
  float rough = mix(0.78, 0.95, mossMask);                         // Calm: max(lawn, mossMask)
  gl_FragColor = vec4(applyHaze(lightSurfacePBR(col, p, nd, ao, rough), p), 1.);
}

// Stream-stone variant (#define STREAM_STONE), replaces col/ao after the path block:
//   sg  = mix(vec3(0.2,0.2,0.18), vec3(0.4,0.38,0.32), smoothstep(0.3,0.72, f1 + f2*0.3));
//   dry = smoothstep(0.02, 0.2, p.y - ref);
//   col = mix(sg * vec3(0.55,0.58,0.6), sg, dry);
//   col = mix(col, seasonGrass(vec3(0.15,0.3,0.06)), smoothstep(0.62,0.86, n.y + (f2-0.5)*0.7) * dry * 0.85);
//   ao  = mix(0.75, 1., dry);
