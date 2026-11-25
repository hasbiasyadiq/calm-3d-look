// Calm 3D look: shared shader code. Copy into your materials (GLSL ES 3.0 / three.js ShaderMaterial).
// Numbers match references/look.json ('Natural'). Uniform names are suggestions; keep the maths.
//
// Phones: define LITE (e.g. prepend "#define LITE 1" when matchMedia('(pointer: coarse)') matches)
// to switch to the cheaper paths marked below.

// ---------------------------------------------------------------- helpers
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash12(i), hash12(i + vec2(1., 0.)), f.x), mix(hash12(i + vec2(0., 1.)), hash12(i + vec2(1., 1.)), f.x), f.y);
}
// procedural detail: 4 octaves on desktop, 2 on phones (same average brightness)
float fbm2(vec2 p){
#ifdef LITE
  return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + vec2(1.7, 9.2)) + 0.094;
#else
  float s = 0., a = 0.5;
  for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return s;
#endif
}

// ---------------------------------------------------------------- shared lighting
uniform vec3 uSunDir;         // towards the sun, normalized
uniform vec3 uSunColor;       // timeOfDay.sun (HDR, ~2.0 by day)
uniform vec3 uSkyColor;       // timeOfDay.sky
uniform vec3 uGroundAmb;      // timeOfDay.ground
uniform vec3 uHaze;           // timeOfDay.haze
uniform float uStyle;         // look.style (0.49)
uniform float uNight;         // 0 day .. 1 night
uniform float uShadowStrength;// 0.78
uniform sampler2D uSunShadow; uniform mat4 uSunMatrix; uniform float uSunTexel;

const vec2 POISSON[8] = vec2[8](vec2(-0.613, 0.617), vec2(0.170, -0.040), vec2(-0.299, -0.792), vec2(0.645, 0.493),
  vec2(-0.651, -0.218), vec2(0.422, -0.506), vec2(-0.035, 0.977), vec2(0.888, -0.162));

// 1 = lit, 0 = in shadow. Desktop: 8 rotated Poisson taps. Phones: 4 fixed taps.
float sunShadow(vec3 p){
  vec4 l = uSunMatrix * vec4(p, 1.);
  vec3 c = l.xyz / l.w * 0.5 + 0.5;
  if (c.x < 0. || c.y < 0. || c.x > 1. || c.y > 1. || c.z > 1.) return 1.;
  float s = 0.;
#ifdef LITE
  for (int i = 0; i < 4; i++) s += step(c.z - 0.0006, texture(uSunShadow, c.xy + POISSON[i * 2] * uSunTexel * 2.2).r);
  return s / 4.;
#else
  float a = hash12(p.xz * 41.3 + p.y) * 6.283;
  mat2 R = mat2(cos(a), -sin(a), sin(a), cos(a));
  for (int i = 0; i < 8; i++) s += step(c.z - 0.0006, texture(uSunShadow, c.xy + R * POISSON[i] * uSunTexel * 2.2).r);
  return s / 8.;
#endif
}

// Painted lighting: soft two-band sun, cool shade, warm rim. Use for every opaque lit material.
vec3 lightSurface(vec3 albedo, vec3 p, vec3 n, float ao){
  float sh = 1. - uShadowStrength * (1. - sunShadow(p));
  float ndl0 = max(dot(n, uSunDir), 0.);
  float ndl = mix(ndl0, smoothstep(0.1, 0.55, ndl0), 0.5);
  float bands = smoothstep(0.04, 0.2, ndl0) * 0.62 + smoothstep(0.42, 0.62, ndl0) * 0.38;
  ndl = mix(ndl, bands, uStyle * 0.75);
  vec3 sun = uSunColor * ndl * sh;
  vec3 amb = mix(uGroundAmb, uSkyColor, n.y * 0.5 + 0.5) * ao;
  float lit = ndl * sh;
  amb *= mix(vec3(1.), vec3(0.88, 0.92, 1.22), uStyle * (1. - lit) * (1. - uNight * 0.7));   // cool shade
  vec3 V = normalize(cameraPosition - p);
  float rim = pow(1. - max(dot(n, V), 0.), 3.) * smoothstep(-0.1, 0.5, dot(n, uSunDir));
  sun += uSunColor * rim * 0.32 * sh * uStyle;                                               // warm rim
  return albedo * (sun + amb);
}

// Distance haze (30-110 m, max 80%). Optional low mist pooled near y = 0.
uniform float uMist; uniform float uTime;
vec3 applyHaze(vec3 col, vec3 p){
  float d = distance(p, cameraPosition);
  col = mix(col, uHaze, smoothstep(30., 110., d) * 0.8);
  float low = smoothstep(2.6, -0.4, p.y);
  float drift = 0.55 + 0.45 * vnoise(p.xz * 0.12 + vec2(uTime * 0.018, -uTime * 0.011));
  float m = low * drift * smoothstep(6., 34., d) * uMist * 0.5;
  return mix(col, uHaze * 0.92 + uSunColor * 0.09 * (1. - uNight), clamp(m, 0., 0.5));
}

// ---------------------------------------------------------------- final grade (full-screen pass)
// Input: linear HDR scene (after bloom/DOF/etc. are combined). Output: display sRGB.
uniform sampler2D tSrc; uniform vec2 uRes; uniform vec2 uTexel;
uniform float uExposure;   // 0.53
uniform float uWarmth;     // 1.5
uniform float uGrade;      // 0.81
uniform float uSaturation; // 1.41
uniform float uContrast;   // 0.44
uniform float uSharpen;    // 0.35
uniform float uCA;         // 0.0015
uniform float uVignette;   // 1.0
uniform float uGrain;      // 0.012
varying vec2 vUv;

vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0., 1.); }
vec3 toSRGB(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - 0.055, step(0.0031308, c)); }

void finalGrade(){
  vec2 d = vUv - 0.5;
  // light unsharp mask on luminance (no colour fringes)
  vec3 c0 = texture(tSrc, vUv).rgb;
  vec3 nb = (texture(tSrc, vUv + vec2(uTexel.x, 0.)).rgb + texture(tSrc, vUv - vec2(uTexel.x, 0.)).rgb
           + texture(tSrc, vUv + vec2(0., uTexel.y)).rgb + texture(tSrc, vUv - vec2(0., uTexel.y)).rgb) * 0.25;
  float lc = luma(c0);
  float sh = clamp((lc - luma(nb)) * uSharpen, -0.25 * lc, 0.25 * lc + 0.05);
  vec3 col = c0 * (1. + sh / max(lc, 1e-3));
  if (uCA > 0.) {                                   // chromatic aberration towards the edges
    vec2 off = d * dot(d, d) * uCA * 4.;
    col.r += texture(tSrc, vUv + off).r - c0.r;
    col.b += texture(tSrc, vUv - off).b - c0.b;
  }
  col *= uExposure;
  col *= mix(vec3(1.), vec3(1.05, 1.0, 0.93), uWarmth);
  col = aces(col);
  // anime grade: cool teal-violet shadows, warm peach highlights, airy (lifted) blacks
  float l = luma(col);
  float shadowW = (1. - l) * (1. - l), lightW = smoothstep(0.35, 1., l);
  col = mix(col, col * vec3(0.86, 0.96, 1.12), shadowW * 0.45 * uGrade);
  col = mix(col, col * vec3(1.06, 1.01, 0.9), lightW * 0.3 * uGrade * (0.5 + uWarmth));
  col = mix(vec3(luma(col)), col, uSaturation);
  col = mix(col, col * col * (3. - 2. * col), uContrast);
  col = vec3(0.012, 0.018, 0.035) * uGrade + col * (1. - 0.025 * uGrade);
  float v = smoothstep(0.95, 0.25, length(d * vec2(1.0, 1.15)));
  col *= mix(1., v, uVignette);
  col = toSRGB(clamp(col, 0., 1.));
  col += (hash12(vUv * uRes + fract(uTime * 7.31) * 517.) - 0.5) * uGrain;
  gl_FragColor = vec4(col, 1.);
}
