# calm-3d-look

A Claude Code plugin that gives Claude one consistent visual style for 3D web scenes built with
Three.js / WebGL: a soft painted world with a gentle anime touch, tuned to run well on phones.

It comes from **Calm**, an interactive koi-pond scene, and packages its "Natural" look:

- **Lighting**: soft two-band sun, cool blue-violet shade, warm rim light, one shared shadow map,
  drifting cloud shadows, distance haze.
- **Colour grade**: ACES tone mapping, cool shadows and warm highlights, lifted blacks, vignette,
  light grain.
- **Post-processing**: bloom, depth of field, god rays, ambient occlusion and volumetric light shafts,
  with every value written down.
- **Time of day**: day, dusk and night colour keys for sun, sky, ground and haze.
- **Quality levels**: Auto, Potato, Low, Medium, High, with resolution set by a pixel budget.
- **Phone rules**: measured on a Galaxy S22 (Adreno 730), including a 30 fps cap, a lighter shader
  path, dynamic resolution, and which effects to switch off on phones and why.

## Install

In Claude Code:

```
/plugin marketplace add hasbiasyadiq/calm-3d-look
/plugin install calm-3d-look@calm-3d
```

Claude then uses the skill automatically whenever you build, restyle or tune a 3D web scene.

## What's inside

| File | What it holds |
|---|---|
| `skills/calm-3d-look/SKILL.md` | The look in words and the rules in order, with a hand-over checklist |
| `skills/calm-3d-look/references/look.json` | Every value: post settings, lighting, time-of-day colours, water, camera, quality levels, phone overrides, UI palette |
| `skills/calm-3d-look/references/shaders.glsl` | Copy-ready GLSL: shared lighting, distance haze, final colour grade, with a cheaper `LITE` path for phones |
| `skills/calm-3d-look/references/mobile.md` | The phone speed-test results and the rules they led to |

## Licence

[MIT](LICENSE)
