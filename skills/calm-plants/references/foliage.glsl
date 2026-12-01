// Calm plants: copy-ready GLSL for leaves, wind and seasons.
// Extracted from the Calm koi-pond app (foliage.ts, glsl.ts, lawn.ts, flora.ts).
//
// Expects the shared block from calm-3d-look references/shaders.glsl, included first:
//   hash12, vnoise, uSunDir, uSunColor, uSkyColor, uStyle, uShadowStrength, uTime,
//   sunShadow(p), lightSurface(albedo, p, n, ao), applyHaze(col, p).
// Adds these uniforms (one shared set for every plant material):
//   uWind (Calm: 0.35 + weatherWind * 1.6), uWindDir (unit xz the wind blows towards, default (0.8, 0.6)),
//   uSeason (spring, summer, autumn, winter weights, sum 1), uSnow (winter^2 * snow slider).
// Define LITE on phones (pointer: coarse).

// ===================================================================== shared plant helpers
uniform float uWind;
uniform vec2 uWindDir;
uniform vec4 uSeason;
uniform float uSnow;
const vec3 SNOW = vec3(0.84, 0.88, 0.95);

// Direct-sun visibility for foliage. Calm also multiplies drifting cloud light and softens the
// shadow in rain: (1 - uShadowStrength * (1 - 0.75*uRain) * (1 - sunShadow(p))) * cloudLight(p).
float canopyShadow(vec3 p){ return 1. - uShadowStrength * (1. - sunShadow(p)); }

/** Gentle lean + gust in the wind direction. h = how far up the plant (0 at the root). */
vec3 windBend(vec3 base, float h){
  float gust = 0.6 + 0.4 * sin(uTime * 0.9 + base.x * 0.13 + base.z * 0.11);
  return vec3(uWindDir.x, 0., uWindDir.y) * max(uWind - 0.6, 0.) * 0.07 * h * gust;
}

/** Ground plants (flowers, ferns, leaf clumps): small sway plus the shared lean. */
vec3 sway(vec3 base, float h){
  return vec3(sin(uTime * 1.6 + base.x * 1.3 + base.z), 0., cos(uTime * 1.3 + base.z * 1.1 - base.x * 0.7)) * 0.05 * uWind * h
    + windBend(base, h * 2.5);
}

/** Leaves within 1.8 m of the camera dissolve (dithered), so a close camera never sits inside a bush. */
bool nearCameraCut(vec3 p, vec2 frag){
  float d = distance(p, cameraPosition);
  return d < 1.8 && hash12(floor(frag)) > smoothstep(0.5, 1.8, d);
}

/** Tree and shrub leaves through the year. seed picks each plant's autumn colour. */
vec3 seasonGreen(vec3 col, float seed){
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  vec3 summer = col * vec3(0.8, 0.95, 0.7);
  vec3 hue = seed < 0.3 ? vec3(2.6, 0.85, 0.16) : seed < 0.55 ? vec3(2.4, 0.42, 0.14) : seed < 0.85 ? vec3(2.2, 1.55, 0.24) : vec3(1.4, 1.2, 0.45);
  vec3 autumn = mix(lum * hue, col, step(0.92, seed) * 0.7);   // a few stay green
  vec3 winter = lum * vec3(1.05, 0.92, 0.72) * 0.85;
  return col * uSeason.x + summer * uSeason.y + autumn * uSeason.z + winter * uSeason.w;
}

/** Grass and moss: lush, then straw-gold in autumn, faded tawny in winter. */
vec3 seasonGrass(vec3 col){
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  return col * uSeason.x + col * vec3(0.82, 0.96, 0.72) * uSeason.y + lum * vec3(1.75, 1.38, 0.55) * uSeason.z + lum * vec3(1.35, 1.12, 0.8) * uSeason.w;
}

/** Whether a small plant shows this season. amount = (spring, summer, autumn, winter) 0..1.
 *  Calm: wildflowers (1, .85, .25, 0), tulips (1, .12, 0, 0). Hide by moving the vertex underground. */
float inSeason(vec2 seedPos, vec4 amount){ return step(hash12(seedPos * 7.31), dot(uSeason, amount)); }

/** Leaves thin in late autumn and are mostly gone in winter; blue-green evergreens keep theirs.
 *  seed.x = per-bush character, seed.y = per-leaf random. */
bool leafGone(vec2 seed){
  bool evergreen = seed.x >= 0.24 && seed.x < 0.38;
  return !evergreen && seed.y < uSeason.w * 0.86 + uSeason.z * 0.18;
}

// ===================================================================== leaf card vertex shader
// Instanced PlaneGeometry(1,1). aBush = clump centre + radius, aLeaf = (bush seed, leaf seed).
attribute vec4 aBush; attribute vec2 aLeaf;
varying vec2 vUv; varying vec3 vSph; varying float vInner; varying vec2 vSeed; varying vec3 vWorld;
void main(){
  vUv = uv;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
  vec3 rel = w.xyz - aBush.xyz;
  float lift = clamp(rel.y / aBush.w * 0.5 + 0.5, 0., 1.) + 0.3;     // tops move more than bottoms
  vec3 sw = vec3(sin(uTime * 1.1 + aLeaf.x * 6.28 + w.x * 0.3), 0., cos(uTime * 0.9 + aLeaf.x * 4.0 + w.z * 0.3));
  w.xyz += sw * 0.05 * uWind * lift + windBend(aBush.xyz, lift * aBush.w * 1.2);
  w.y += sin(uTime * 4.2 + dot(w.xyz, vec3(3.1, 1.7, 2.3))) * 0.018 * uWind;   // per-leaf flutter
  vSph = normalize(rel / vec3(1., 0.75, 1.));                           // the CLUSTER's normal, not the card's
  vInner = clamp(length(rel) / aBush.w, 0., 1.);
  vSeed = aLeaf;
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}

// ===================================================================== leaf card fragment shader
// side: DoubleSide. uLeafTex = leafTexture() from trees.ts.
uniform sampler2D uLeafTex;
void main(){
  vec4 tex = texture(uLeafTex, vUv);
  if (tex.a < 0.5) discard;
  if (leafGone(vSeed) || nearCameraCut(vWorld, gl_FragCoord.xy)) discard;
  float l = dot(normalize(vSph), uSunDir) * 0.5 + 0.5;
#ifdef LITE
  l = 0.3 + 0.7 * l;                                          // phones: no near-black leaves in the gaps
  l *= mix(0.68, 1.0, smoothstep(0.4, 1.0, vInner));
#else
  l *= mix(0.45, 1.0, smoothstep(0.4, 1.0, vInner));          // inside of the clump is darker
#endif
  l *= mix(0.62, 1.0, canopyShadow(vWorld + vec3(0., 0.15, 0.)));
  l += (vSeed.y - 0.5) * mix(0.12, 0.04, uStyle);             // painted: leaves vary only a little
  // 4-stop ramp: shade leans blue-green, light leans warm yellow-green
  vec3 c0 = mix(vec3(0.015, 0.05, 0.02), vec3(0.02, 0.06, 0.07), uStyle), c1 = mix(vec3(0.05, 0.17, 0.035), vec3(0.04, 0.17, 0.11), uStyle);
  vec3 c2 = vec3(0.2, 0.42, 0.05), c3 = mix(vec3(0.55, 0.72, 0.16), vec3(0.66, 0.78, 0.2), uStyle);
  vec3 col = mix(c0, c1, smoothstep(0.12, 0.35, l));
  col = mix(col, c2, smoothstep(0.42, 0.62, l));
  col = mix(col, c3, smoothstep(0.7, 0.9, l));
  col *= vec3(0.9 + 0.25 * vSeed.x, 1.0, 0.85 + 0.2 * vSeed.y);
  // per-bush character
  float k = vSeed.x;
  float lum = dot(col, vec3(0.3, 0.55, 0.15));
  if (k < 0.1) col = mix(col, lum * vec3(2.3, 0.95, 0.35), 0.55);   // rust maple
  else if (k < 0.24) col *= vec3(1.18, 1.1, 0.6);                    // lime
  else if (k < 0.38) col *= vec3(0.7, 0.92, 1.05);                   // blue-green evergreen
  col = k >= 0.24 && k < 0.38 ? col * mix(vec3(1.), vec3(0.82, 0.92, 0.85), uSeason.z + uSeason.w) : seasonGreen(col, fract(k * 7.3));
  float bloom = uSeason.x + uSeason.y * 0.3;                         // flowering shrubs: spring, a little summer
  if (k >= 0.38 && k < 0.47 && vSeed.y < 0.38) col = mix(col, vec3(0.95, 0.42, 0.55) * (0.4 + l * 0.75), 0.85 * bloom);
  else if (k > 0.93 && vSeed.y < 0.3) col = mix(col, vec3(0.98, 0.95, 0.85) * (0.45 + l * 0.7), 0.8 * bloom);
  col = mix(col, SNOW * (0.55 + 0.5 * l), smoothstep(0.25, 0.75, vSph.y + (vSeed.y - 0.5) * 0.3) * uSnow * 0.85);
  col *= mix(mix(0.7, 0.88, uStyle), 1.0, tex.r);
  vec3 c = col * (uSunColor * 1.05 + uSkyColor * 0.9);
  vec3 V = normalize(cameraPosition - vWorld);
  float rim = pow(1. - abs(dot(normalize(vSph), V)), 2.5) * smoothstep(0.35, 0.9, dot(normalize(vSph), uSunDir) * 0.5 + 0.5);
  c += vec3(0.75, 0.85, 0.3) * uSunColor * rim * 0.22 * uStyle * canopyShadow(vWorld);
  gl_FragColor = vec4(applyHaze(c, vWorld), 1.);
}

// Leaf SHADOW material: same vertex shader, fragment:
//   if (texture(uLeafTex, vUv).a < 0.5 || leafGone(vSeed)) discard; gl_FragColor = vec4(1.);

// ===================================================================== lawn / grass blade (vertex part)
// Three crossed PlaneGeometry(1,1,1,3) blades per tuft, base at y = 0, t = position.y.
//   width 0.022 * (1 - 0.7t); height = tuft height * (1 - uSnow * 0.55)   // half buried in snow
//   w.xz += vec2(sin(uTime*2.3 + base.x*3.1), cos(uTime*1.9 + base.z*2.7)) * 0.008 * uWind * t*t;
//   w += windBend(base, t*t*0.6);
// Fragment: col = seasonGrass(mix((0.06,0.18,0.04), mix((0.2,0.42,0.09), (0.28,0.5,0.12), tint), t));
//   col = mix(col, SNOW, uSnow * smoothstep(0.2, 0.9, t) * 0.85);
//   lightSurface(col, p, up, 0.75 + 0.25t) -> applyHaze.

// ===================================================================== bark (fragment part)
//   ridge = vnoise(uv * (9, 1.4)) * 0.65 + vnoise(uv * (23, 3.5)) * 0.35; furrow = smoothstep(0.35, 0.6, ridge);
//   col = mix((0.09,0.06,0.04), (0.36,0.26,0.16), furrow);
//   moss = smoothstep(0.35, 0.8, n.y + noise*0.4) * smoothstep(2.5, 0.5, uv.y);  // near the base, facing up
//   col = mix(col, (0.16,0.3,0.06), moss * 0.7); col = mix(col, seasonGrass(col), moss);
//   then snow on upward faces, then lightSurface (Calm: lightSurfacePBR, roughness 0.85) -> applyHaze.
