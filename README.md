# Calm 3D

A Claude Code plugin with seven skills for building 3D web scenes in **Three.js / WebGL**, so
everyone on the team gets the same look, the same building rules and the same phone performance.

The style is a soft painted world with a gentle anime touch. Everything comes from **Calm**, an
interactive koi-pond scene, where each rule and value was tuned by eye and measured on real phones.

## Install

In Claude Code:

```
/plugin marketplace add hasbiasyadiq/calm-3d-look
/plugin install calm-3d-look@calm-3d
```

Claude picks the right skill automatically whenever you build, restyle or tune a 3D web scene.
To get a newer version later:

```
/plugin marketplace update calm-3d
```

## The seven skills

| Skill | What it standardises | Use it when you're… |
|---|---|---|
| **calm-3d-look** | Lighting, colour grade, post-processing, time of day, quality levels, phone rules | starting any scene, or tuning how it looks or how fast it runs |
| **calm-landscape** | Ground height function, pond basins and banks, stream beds, natural winding paths, pads for modelled props, garden beds, ground shader layers | shaping terrain, cutting a path, or deciding where props may go |
| **calm-rocks** | Boulders, cliff rocks, river stones, stepping stones, stone materials, moss | adding rocks or stone, and placing them so nothing overlaps or floats |
| **calm-plants** | Tree presets and growth, bushes, grass, flowers, water plants, wind, seasons | growing vegetation and choosing where it may grow |
| **calm-water** | Ripple simulation, reflection and refraction, natural caustics, flow and foam around rocks, winter ice | adding a pond, lake, stream or waterfall |
| **calm-creatures** | Fish species, schools and flocks, small animals, reactions to taps, birds landing on built things, rare insects to collect, riding an animal, follow camera | adding wildlife or letting the player become an animal |
| **calm-ui-games** | Design tokens, toolbar, settings panel, loading screen, first-visit welcome and one-time hints, journal tabs, music start, touch controls, calm mini-games and collecting | building UI over the scene or a small relaxing game |

Each skill has a `SKILL.md` with the rules in order and a checklist to run before handing over, plus a
`references/` folder with every number and copy-ready TypeScript / GLSL.

## What's new in 0.3.0

- **calm-ui-games**: a first-visit welcome on the loading screen (one calm line and a small card of
  choices, with a replay card), one-time hints that only appear when useful, a labelled on/off
  switch, painted pictures on the settings rows, journal tabs with icons, the game HUD moving into
  the bottom row during a game, and a "spot it, tap it" collecting game. New `references/welcome.ts`.
- **calm-creatures**: birds landing on built things (perch spots and a height field from the model),
  and rare insects to find (drawn as painted pictures, each with its season, hours, weather and place).
- **calm-water**: winter ice, near-surface refraction that keeps fish whole, seasonal water colour.
- **calm-landscape**: a levelled pad under a modelled prop, small garden beds by the path, new keep-off pads.
- **calm-3d-look**: how a modelled prop (GLB) joins the shared look; phones now keep a lighter
  depth of field so tap-to-focus works.

## The look at a glance

- **Lighting**: soft two-band sun, cool blue-violet shade, warm rim light, one shared shadow map,
  drifting cloud shadows, distance haze.
- **Colour grade**: ACES tone mapping, cool shadows and warm highlights, lifted blacks, vignette,
  light grain.
- **Post-processing**: bloom, depth of field, god rays, ambient occlusion and volumetric light shafts,
  with every value written down.
- **Time of day**: day, dusk and night colour keys for sun, sky, ground and haze.
- **Quality levels**: Auto, Potato, Low, Medium, High, with resolution set by a pixel budget.
- **Phones**: measured on a Galaxy S22 (Adreno 730), including a 30 fps cap, a lighter shader path,
  dynamic resolution, a lighter depth of field, and which effects to switch off on phones and why.

## Principles shared by every skill

- **Built by code, mostly.** Ground, rocks, trees, fish and water are generated from seeded code, so
  scenes are small to download and easy to change. The odd modelled prop (a stall) or painted picture
  (insects, settings art) is drawn through the same shared lighting.
- **One shared light.** Every material uses the same lighting and haze functions, so nothing looks
  pasted in.
- **Calm, never stressful.** Creatures settle back after a scare, games can't be lost, and the UI
  stays compact so the scene stays the focus.
- **Phones first.** Each skill says what to drop or lighten on phones, based on real measurements.

## Folder layout

```
skills/
  calm-3d-look/     look.json, shaders.glsl, mobile.md
  calm-landscape/   height function, path routing and carving, ground shader
  calm-rocks/       rock and stone builders, stone shaders, placement numbers
  calm-plants/      tree presets and grower, foliage shader, planting tables
  calm-water/       ripple sim, surface and caustic shaders, stream rock field
  calm-creatures/   fish species table, body builder, swimming shader, follow camera
  calm-ui-games/    design tokens and component CSS, calm game state machine, welcome and hints
```

## Licence

[MIT](LICENSE)
