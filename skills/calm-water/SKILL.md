---
name: calm-water
description: The team's standard way to simulate and render water in Three.js / WebGL scenes, taken from the Calm koi-pond app. Use whenever a scene has a pond, lake, pool, stream, river or waterfall, or when adding interactive ripples or splashes, water reflections or refraction, underwater colour and absorption, caustics (light patterns on the floor), sun glints, foam or white water, or water flowing around rocks, or a pond that freezes in winter, so every water surface the team ships looks, moves and performs the same way.
---

# Calm water

Calm water is **clear, teal and calm**: you see the floor and the fish in the shallows, it darkens
to deep green-teal with depth, the sky and trees reflect at grazing angles, small sharp sun
sparkles ride the ripples, and soft light patterns play on the floor. Nothing is ever dead still,
and nothing moves fast. Streams run over a visible bed, part around stones, and carry thin foam.

It is built from four parts that share the same numbers, so light, surface and floor agree:

1. a **GPU ripple simulation** (heightfield) for still water, which taps, fish and rain disturb;
2. a **surface shader** drawn after the opaque scene: refraction, absorption, reflection, glints;
3. **caustics**: a light map baked from the simulation for ponds, a procedural pattern for streams;
4. **stream ribbons** with a baked **rock field** so the flow bends round stones with foam and wakes.

Exact values: [references/water.json](references/water.json). Shader code:
[references/water.glsl](references/water.glsl). TypeScript (sim stepping, reflection, colour,
rock-field bake): [references/water.ts](references/water.ts). Quality-tier sizes are not repeated
here; they are in `calm-3d-look/references/look.json` → `qualityTiers` and `phoneOverrides.waterCaps`.
Read the file you need before writing code.

## 1. Ripple simulation (still water)

- One square float texture covers the whole water body (Calm: 38 m across). Texel: r height,
  g velocity, b/a normal x/z. Use `FloatType` when float filtering and float render targets exist,
  else `HalfFloatType`. Ping-pong two targets.
- Wave equation with symplectic Euler, at a **fixed 60 Hz**, catching up at most 3 steps.
  `k = min(0.48, (waveSpeed · dtSub / cell)²)` — keep it under 0.5 or it explodes.
- Standard: **wave speed 2.2 m/s, damping 0.988** per 1/60 s (use `0.988^(1/substeps)` per
  substep), height leak ×0.99985 per step. Substeps and resolution come from the quality tier.
- **Shores are walls**: any texel whose ground is above `waterY − 0.03` is solid; a solid neighbour
  returns the centre height, so waves bounce off rocks and banks. Bake the floor height once,
  top-down, into a 1024² map (highest surface wins); the sim, caustics and refraction all read it.
- **Never dead still**: every substep adds a slow swell (amp 0.6e-5) and patchy wind ripples
  (2.2e-5, gated by a gust mask). Scale with weather (Calm: `0.4 + wind × 2.2`).
- **Drops** are cosine bumps, batched 16 per pass, queue capped at 64. Negative strength = a dent.
  A tap is radius 0.18 / strength −0.045; a leaf −0.006; rain −0.003 to −0.009; a waterfall base
  pours 45 small drops a second. Full list in water.json. Who makes drops: see **calm-creatures**.
- Normals are computed once after the substeps, from the 4 neighbours and the cell size.

## 2. Surface look

Draw water **after** the opaque scene into the HDR target, with no depth test; test depth by hand
against the scene depth texture, and write linear view depth to alpha for post (see calm-3d-look).
The mesh is a plane with `sim res / 2` segments, lifted by the sim height in the vertex shader.

- **Normal** = sim normal × **1.6** + three fine ripple octaves (6.1, 13, 27 per m) advected by the
  current with two cross-faded phases + a mid-scale **swell**, scaled by a gust mask and wind.
- **Refraction**: IOR ratio 0.75. Soften the normal (×0.55), and take the screen offset from the
  **smooth floor-height map**, not the per-pixel scene depth. Clamp the offset to 0.03 of the screen.
  If the offset sample lands on something above the water, fall back to the straight sample.
  **Things just under the surface barely bend:** scale the offset by `clamp(thickHere / depth, 0, 1)`
  (`thickHere` = water height minus the scene point seen here, max 2.5 m), sample once, then shrink
  it again by `clamp(thickThere / max(thickHere, 0.05), 0, 1)` and resample. Without this a koi
  just under the surface slides off its own back and looks hollow.
  A tiny RGB split (0.03 of the offset) gives the edge of a lens.
- **Absorption**: Beer-Lambert along the real underwater path (max 20 m), plus in-scattered colour
  where light is lost. Set colour with two pickers: **tint `#4dbfae`** = light left after ~3 m,
  **deep `#0a5c55`** = scatter colour (×0.9), **clarity 0.9**. `absorb = −ln(tint) / (3·clarity)`.
  Scatter dims in shade (`0.35 + 0.65 × sun`), at night (×(1−0.88·night)), at dusk and in rain,
  and follows the season (w = winter, a = autumn amount): × `(1 − 0.25w + 0.08a, 1 − 0.3w − 0.06a,
  1 − 0.1w − 0.2a)` - colder, clearer and bluer in winter, a touch of tea-brown from fallen leaves.
- **Fresnel**: Schlick, F0 **0.02**, power 5. Reflected ray y clamped to ≥ 0.03.
- **Reflection**: a planar mirror render with an oblique near plane at the water, at **0.5** of the
  screen on Medium and **0.65** on High, off below. Look it up at the water plane, push it by
  `N.xz × 0.05` (more on distant water), and smear with 3 vertical taps (0.5/0.25/0.25). When off,
  use the sky colour plus a canopy tint and a short height-map march so banks still darken it.
- **Glints**: tight lobes only — `pow(sd, 2400) × 14 + pow(sd, 300) × 0.35`, shadowed, clamped to 16.
  At night a broader moon path (`pow 260` and `pow 60`).
- **Shore lip**: a soft bright line in the last 0.1 m where water thins against the bank (0.18).
- **From below**: Snell's window — the world shows through, bent; only the most grazing strip
  turns to a faint mirror (max 0.55).

## 3. Caustics

- **Ponds (light map)**: push a dense grid (sim res², phones ≤ 192²) through the sim: each vertex
  refracts the sun through the surface normal onto the floor. Brightness = area before / area after
  (screen derivatives), additive, capped at 6, only where wet. Read it on every underwater surface
  as `pow(c, 1.7) × 0.75 + 0.08`, faded in as the sun's height (`sunDir.y`) rises from 0.12 to 0.55.
- Add the **same swell** to the caustic normal as to the surface, so light matches the waves.
- **Fish shadows**: project silhouettes along the refracted sun ray into a 512² map, 5-tap blur,
  darkness 0.55.
- **Streams (procedural)**: `streamCaustic()` — a *living* cell network (each cell centre circles on
  its own path), warped twice by slow noise (0.62 and 0.22) so walls become wavy lines, drifting
  downstream at 0.5 × flow. A faint second network crosses it (desktop only). Lines widen with
  depth and distance, vary in brightness, come and go in patches, and fade by
  `exp(−depth × 0.9)` and between 16 and 42 m from the camera.
- Apply stream caustics only to faces turned up (`smoothstep(0.2, 0.8, n.y)`), and attenuate
  underwater sun by `exp(−absorb × d / max(Lr.y, 0.25))`.

## 3b. Winter ice

- `ice = smoothstep(winter, 0.55, 0.95)` from the season cross-fade, eased (freezes at rate 0.25/s,
  thaws a little faster at 0.4/s), into a shared `uIce` uniform.
- **Surface:** the normal flattens, `N = normalize(mix(N, up, uIce × 0.96))`. Then the ice itself is
  mixed over the water by `uIce`: clear and dark over deep water (`under × 0.65 + (0.03, 0.07, 0.09)`,
  the koi still faintly seen), milky `(0.36, 0.45, 0.5)` toward the shallows (always at least 38%
  frosted, at most 88%), fine broken white cracks from the edges of a warped Voronoi cell pattern
  (`smoothstep(0.06, 0, F2 − F1)`, broken up by noise), snow drifts on top as the snow slider allows,
  matte lighting `× 0.8`; only the glassy part still mirrors the sky (`F × 0.5`) and takes a soft sun
  sheen (exponent 90, × 0.35). The bright shore lip goes away under ice.
- **From below:** a milky ceiling `(0.5, 0.62, 0.68) × daylight` over `uIce × 0.8`.
- **Behaviour above 0.4:** the sim ignores every drop (`frozen`), so taps, rain and creatures don't
  ripple; feeding stops with a one-time toast ("The pond has frozen over · the koi rest quietly below
  the ice"); the heron leaves; the fishing rod says it waits for spring. Fish keep swimming below.

## 4. Streams, rocks and falls

- A stream is a **ribbon mesh** along its centre line (Calm: 600 segments, half-width 1.45 × the
  channel) carrying `s` (metres downstream), `a` (metres across) and extra foam. Discard outside a
  wobbly bank line. Same refraction/absorption/fresnel as the pond (path max 6 m, absorb × 0.9).
- **Flow ripples**: three noise layers stretched along the flow, carried downstream at
  `t = time × 1.6 × flow`, **each meandering across the flow** with its own sine, so the surface
  keeps changing shape. Glints: `pow 1500 × 9 + pow 260 × 0.15`, clamp 10.
- **Rocks in the water**: bake a **rock field** texture once per stream in (s, a) space
  (1024 × 128, RGBA8, linear filter): R = distance to the nearest stone's waterline, G = wake,
  B = sideways shift of the flow lines, A = how much white water piles up (1 upstream, 0.55 behind).
  The shader shifts `a` by B so the ripples and foam **bow round each stone**, draws a **collar**
  of foam from R (`width 0.1 + 0.16 × A`), and broken streaks in the wake from G.
- Foam: noise streaks heavier below falls, along banks (0.3) and over shallows (0.4). Rock foam is
  ×0.72 of the foam white so it **stays under the bloom threshold**.
- Rock placement and shading: see **calm-rocks**. Banks and channel shape: see **calm-landscape**.
- **Waterfalls**: a ballistic sheet (launch 1.3 m/s, g 9.8, 16 × 24 grid) with ragged streaked
  edges, a churning foam disc at the base, 140 mist sprites, and drops into the pond sim.

## 5. Lessons learned (what looked fake, and the fix)

- **Ghost copies of fish** in refraction → offset from the smooth floor-height map, not scene depth.
- **Caustics as two rigid layers sliding past** → animated cell centres + two-level slow warp +
  patches that fade in and out + distance fade.
- **Stream looked like a sheet on a conveyor** → each ripple layer meanders across the flow.
- **Square, blocky foam around rocks** → bake a smooth *distance* to the waterline (not a mask) and
  threshold it in the shader; rotate the churn noise layers so no edge lines up with the grid.
- **Glints blooming into blobs** → very high exponents, a small soft term, and a clamp.
- **Shimmer far away** → fade caustic lines and fine detail out with distance.
- **Bake bug to avoid**: `THREE.MathUtils.smoothstep` is `(x, min, max)`, not GLSL order. Calm's
  bake once passed GLSL order, which zeroed the wake channel (fixed in Calm since); water.ts uses a
  GLSL-order helper so the order can't be mixed up.

## 6. Phones (with calm-3d-look/mobile.md)

- Caps: sim **256² × 2 substeps**, caustic map **512²** drawn by a **192²** grid.
- Caustics and fish shadows every **2nd** frame (also on Potato); reflection every 2nd frame;
  reflection off on Low and Potato; skip it when the camera is under water.
- `LITE` shader path: stream caustics use one cell network. On the S22 speed test, switching off the water
  surface or the reflection each gained ~2 fps and caustics 0 — resolution matters far more than water.

## Checklist before handing over

- [ ] Sim at fixed 60 Hz, `k < 0.5`, wave speed 2.2, damping 0.988, shores are walls.
- [ ] Ambient swell and wind ripples on; taps, creatures and rain add drops.
- [ ] Surface uses the shared `uAbsorb`, tint/deep/clarity pickers, fresnel F0 0.02.
- [ ] Refraction offset from the floor-height map, shrunk near the surface; no ghosting at fish or rock edges.
- [ ] If the scene has winter: the ice fades in with the season, drops stop above 0.4.
- [ ] Reflection on Medium/High at 0.5/0.65; fallback sky + bank darkening when off.
- [ ] Caustics move, warp and fade; weaker with a low sun; nothing slides rigidly.
- [ ] Streams bend round rocks with soft round foam collars; foam stays below bloom threshold.
- [ ] Phone caps applied and checked on a real phone with the speed test.
