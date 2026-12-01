# calm-3d-look

A Claude Code plugin that gives Claude one consistent visual style, and one consistent way of
building, for 3D web scenes made with Three.js / WebGL: a soft painted world with a gentle anime
touch, tuned to run well on phones.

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

Claude then picks the right skill automatically whenever you build, restyle or tune a 3D web scene.

## Skills

| Skill | Use it when you're… |
|---|---|
| `calm-3d-look` | setting up lighting, colour grade, post-processing, quality levels or phone performance |
| `calm-landscape` | building terrain, a pond basin, banks, stream beds, or a natural winding path; deciding where props may go |
| `calm-rocks` | making boulders, cliff rocks, river stones, stepping stones or stone materials, and placing them without overlap |
| `calm-plants` | growing trees, bushes, grass, flowers or water plants; leaf materials, wind, seasons and planting rules |
| `calm-water` | adding a pond or stream: ripple simulation, reflection and refraction, natural caustics, flow and foam around rocks |
| `calm-creatures` | adding fish species, schools, birds or small animals, reactions to taps, riding an animal, follow cameras |
| `calm-ui-games` | building HUD and settings UI over a 3D scene, loading screens, music start, touch controls, calm mini-games |

Each skill has a `SKILL.md` with the rules and a hand-over checklist, and a `references/` folder
with every number and copy-ready TypeScript / GLSL.

## What's inside

| File | What it holds |
|---|---|
| `skills/calm-3d-look/SKILL.md` | The look in words and the rules in order, with a hand-over checklist |
| `skills/calm-3d-look/references/look.json` | Every value: post settings, lighting, time-of-day colours, water, camera, quality levels, phone overrides, UI palette |
| `skills/calm-3d-look/references/shaders.glsl` | Copy-ready GLSL: shared lighting, distance haze, final colour grade, with a cheaper `LITE` path for phones |
| `skills/calm-3d-look/references/mobile.md` | The phone speed-test results and the rules they led to |
| `skills/calm-landscape/` | Height function, stream cuts, path routing and carving, ground shader layers, placement helpers |
| `skills/calm-rocks/` | Rock and stone builders, placement with spacing, rock and stone shaders, moss lumps |
| `skills/calm-plants/` | Tree presets and grower, leaf cards, foliage shader, wind and seasons, planting tables |
| `skills/calm-water/` | Ripple simulation, pond surface, caustics, stream rock field, phone caps |
| `skills/calm-creatures/` | Fish species table, fish body builder, swimming shader, boids, follow camera |
| `skills/calm-ui-games/` | Design tokens and component CSS, calm game state machine and HUD |

## Licence

[MIT](LICENSE)
