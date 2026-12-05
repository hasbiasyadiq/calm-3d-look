---
name: calm-3d-look
description: The team's standard visual style and settings for 3D web scenes (Three.js / WebGL), taken from the Calm koi-pond app's "Natural" look. Use whenever building, restyling or tuning a Three.js scene, choosing lighting, colours, tone mapping or post-processing values, setting up quality levels, or making a 3D scene run well on phones, so every scene the team ships looks and performs the same way.
---

# Calm 3D look

The house style is a **soft painted world with a gentle anime touch**: light falls off in soft bands
instead of a smooth gradient, shade leans cool blue-violet, highlights lean warm peach, blacks are
lifted and airy, distance fades into a pale haze, and a light glow, vignette and film grain finish
the frame. It is tuned as one whole: lighting, grade and post chain only look right together.

All exact numbers are in [references/look.json](references/look.json). Copy-ready shader code is in
[references/shaders.glsl](references/shaders.glsl). Phone rules and the measurements behind them are
in [references/mobile.md](references/mobile.md). Read the file you need before writing code; don't
re-derive values.

## 1. Renderer and colour pipeline

- Render the scene **linear, in HDR**, into a half-float render target (`HalfFloatType`), with a
  depth texture. Do **not** use three.js tone mapping or `outputColorSpace` conversion on the scene
  pass; the final pass does tone mapping and sRGB itself.
- Store linear view depth in the colour target's alpha (or resolve it from the depth texture) —
  depth of field, ambient occlusion and haze all read it.
- Final pass order (see `finalGrade` in shaders.glsl): luminance unsharp mask → chromatic
  aberration → exposure → warmth → **ACES** (`agx = 0`) → anime split-tone grade → saturation →
  S-curve contrast → lifted blacks → vignette → sRGB → grain.
- Camera: perspective, **fov 45°**, near 0.5, far ~260 for a scene ~140 m across.

## 2. Lighting model (every lit material)

Use `lightSurface()` from shaders.glsl for all opaque materials so everything shares one light:

- Direct sun: Lambert, blended toward **two soft bands** (`smoothstep(0.04,0.2)` × 0.62 +
  `smoothstep(0.42,0.62)` × 0.38) by `style × 0.75`. The standard `style` is **0.49**.
- Ambient: hemisphere between ground bounce and sky colour by `n.y`; in shade tint it cool
  `(0.88, 0.92, 1.22)` (fades at night).
- Warm rim on edges turned away from the camera on the sun side (× 0.32 × style).
- Sun shadows from one shadow map, soft Poisson PCF, darkening strength **0.78**; drifting cloud
  shadows on top (cover 0.42, shade 0.55).
- Foliage: colour from a 4-stop green ramp by light amount, per-plant hue variation, warm rim. Keep the
  darkest leaf shade **above near-black** on phones (see mobile.md).
- Every material ends with `applyHaze()`: distance haze from 30 m to 110 m (max 80%), optional low
  mist pooled near the ground.

`realism` (**0.4** standard) only adds fine normal relief and PBR shine; skip it on phones.

**Bought or modelled props (GLB)** join the same look, never with three.js materials: bake all of a
model's materials into **one colour texture** in Blender, export at real size, load the texture with
`NoColorSpace` (the shaders take colours as stored), and draw it with a small `ShaderMaterial` that
calls `lightSurfacePBR(albedo, pos, n, 0.9, 0.68)` (plus the snow helper where the scene has winter)
and `applyHaze()`, flipping the normal on back faces. Anything that glows (paper lanterns, a bulb)
is a second material in the file: a faint warmth by day, lit from within at night
(`alb × glow × (0.1 + 1.1 × night)`), and at night it lights the parts around it with 2-3 point
lights found from that material's vertices (falloff `1 / (1 + 2.5 r²)`, warm `(1, 0.62, 0.32)`).
Scale it to sit between the life-size built things and the larger-than-life animals (Calm's stall:
1.3×), turn its front to the morning sun so it isn't in its own shade, add its meshes to the shadow
map, and level the ground under it (calm-landscape §4).

## 3. Time of day

The scene is lit by a 0–24 h clock. Blend sun colour, sky ambient, ground bounce and haze between
the **day / dusk / night** keys in look.json (golden-hour sun `(2.25, 0.98, 0.36)`, moon
`(0.1, 0.15, 0.3)`). The default opening time is **08:46**: a low golden morning sun with long
shafts through the trees. Let the clock run slowly (0.05 game-hours per real second).

## 4. Post-processing chain

Order: (optional painterly Kuwahara, off) → bloom mip chain → depth of field (half res) → god rays
from the sky (quarter res) → ambient occlusion (half res) → volumetric light shafts (half res,
marched through the sun shadow map, averaged over frames) → combine → final grade.

Standard ("Natural") values — full table in look.json:

| Setting | Value | | Setting | Value |
|---|---|---|---|---|
| exposure | 0.53 | | bloom / threshold | 1.45 / 1.25 |
| saturation | 1.41 | | depth of field | on, strength 0.95 |
| contrast | 0.44 | | god rays | 1.5 |
| warmth | 1.5 | | light shafts | 0.55 |
| anime grade | 0.81 | | ambient occlusion | 1.5 |
| sharpen | 0.35 | | ink outlines | 0.18 |
| vignette | 1.0 | | grain | 0.012 |
| chromatic ab. | 0.0015 | | temporal AA | off |

Alternatives the team may use on purpose: **Painted** (style 1.0, realism 0, shafts 3, TAA on) for a
stronger anime look; **Magical** (Natural with shafts 3) for dramatic light beams.

## 5. Quality levels

Offer **Auto, Potato, Low, Medium, High**. Auto starts at Low on phones, Medium on desktop, and steps
down one level after ~2.5 s under 80% of the target frame rate. Per-level resolution, shadow map,
water/caustic sizes, bloom levels and particle counts are in look.json → `qualityTiers`.

Resolution is a **pixel budget**, not a fixed multiplier: `ratio = max(level ratio, sqrt(budget /
css pixels))`, capped at the device's own ratio. Small high-density screens (phones) then get a
higher ratio for the same cost; desktops keep the level's ratio.

## 6. Phones (read references/mobile.md before shipping)

Phones are **pixel-bound**: halving resolution doubled the frame rate on a Galaxy S22, while
removing any single effect gained only 1–2 fps. The rules, all switched on by `pointer: coarse`:

1. Dynamic resolution between 70% of the level's ratio and the full budget, stepping on frame rate.
2. Steady **30 fps** on Potato, Low and Medium.
3. A `LITE` shader path: 4 shadow taps (not 8), 2 noise octaves for clouds and procedural ground,
   no fine crack patterns, procedural detail only where it can be seen.
4. **No temporal AA on phones**: at phone resolutions TAA jitter reads as shaking leaves.
   **Depth of field stays on** (every level but Potato) with the lighter blur, 20 taps instead of
   36, so tap-to-focus works on phones too.
5. Lighter geometry (half-density ground grid, fewer facets on rocks and bark) and every-3rd-frame
   shadow updates, every-other-frame reflections and caustics.
6. Ship an on-screen speed readout and a one-tap speed test (switch one feature off at a time,
   measure fps) so you can see what a real phone does; desktop timers mislead.

## Checklist before handing over a scene

- [ ] All lit materials use the shared `lightSurface()` + `applyHaze()`.
- [ ] Final pass is the shared `finalGrade` with the Natural values (or a named alternative).
- [ ] Quality levels and Auto present; resolution follows the pixel budget.
- [ ] Phone rules applied (30 fps, LITE path, no TAA, light 20-tap DOF, dynamic resolution).
- [ ] Modelled props drawn with the shared lighting and haze, not three.js materials.
- [ ] Speed test run on at least one real mid/high-end phone, numbers noted.
