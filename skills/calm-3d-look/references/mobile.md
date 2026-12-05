# Phones: what we measured and the rules that follow

All rules switch on with `matchMedia('(pointer: coarse)')` (call it `isMobile`). Desktop stays as is.
Exact numbers are in `look.json` → `phoneOverrides`.

## The evidence (Galaxy S22, Adreno 730, Chrome, Medium, ~0.98× resolution)

One-tap speed test: switch one thing off for ~3 s each, measure fps with no frame cap.

| Switched off | fps | change |
|---|---|---|
| nothing | 17 | |
| **half resolution** | **30** | **+13** |
| ground (procedural rock/grass shader) | 23 | +6 |
| trees & bushes | 23 | +6 |
| leaves only | 20 | +3 |
| rocks, cliffs, paths | 20 | +2 |
| grass & flowers / water surface / reflection | 19 | +2 |
| whole post chain | 19 | +2 |
| post effects / sky / shadows / smoothing | 18 | +1 |
| caustics | 18 | 0 |

**Conclusion:** phones are limited by *work per pixel*, spread over everything on screen — not by
one effect, not by triangles. Desktop GPU timers (e.g. Apple via ANGLE/Metal) gave misleading
per-pass numbers; only on-device tests told the truth.

## Rules

### Resolution
- Pixel budget per level (`budgetMP`), not a fixed multiplier — otherwise a 3× phone renders at ~8%
  of its pixels on Low and looks blurry.
- **Dynamic resolution**: start at 80% of the budget's extra sharpness; drop a 0.1 step after 0.8 s
  below 88% of the target fps; try one step sharper after a calm spell; double the wait each time a
  step up fails. May go down to 70% of the level's own ratio. Only drop a whole quality level when
  resolution is already at its floor.

### Frame rate
- Hold a steady **30 fps** on Potato, Low and Medium. Phones that chase 60 heat up and throttle,
  and the uneven frame rate feels worse than a steady 30.

### Shading (the biggest lever after resolution)
- Procedural noise per pixel is cheap on desktop and expensive on phones. Behind a `LITE` define:
  2 noise octaves instead of 4–5, no Voronoi crack patterns, 4 shadow taps instead of 8 (no per-pixel
  rotation), and compute detail only where it is visible (e.g. pond-floor pebbles only under water,
  which is free speed on every device).

### Effects to switch off on phones
- **Temporal AA**: its sub-pixel jitter shows as trembling leaves at phone resolutions.
- Foliage: lift the darkest leaf shade (`l = 0.3 + 0.7 * l`) so single shaded leaves don't read as
  black dots through gaps.

### Lighter work that looks the same
- Depth of field: keep it (Low, Medium, High; not Potato) but with the lighter blur, 20 taps
  instead of 36, so tap-to-focus still works. (Earlier versions switched it off.)
- Ground grid at half density (a quarter of the triangles); fewer facets on rocks; ~35% fewer rings
  and ~30% fewer sides on bark tubes.
- Sun shadow map every 3rd frame; reflection and caustics every other frame; ambient occlusion every
  other frame with a 4-tap blur; light shafts at quarter resolution with 16 steps.
- Water simulation capped at 256² × 2 steps; caustic map 512² drawn by a 192² grid.

### Loading and sound
- Download background music during the loading screen and start it from the Enter tap itself:
  phones only allow audio from a completed tap (`pointerup` / `touchend` / `click`), not `pointerdown`.

## Tools every scene should ship (Settings → Post)
- **Speed readout**: fps (and the cap), quality level, current resolution and sharpness, GPU name
  (`WEBGL_debug_renderer_info`). Lets testers report real numbers.
- **One-tap speed test**: the table above, generated on the device. Uncap fps and freeze resolution
  while it runs; show a report card the tester can screenshot.
