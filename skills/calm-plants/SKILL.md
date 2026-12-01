---
name: calm-plants
description: The team's standard way to build trees and plants in Three.js scenes, taken from the Calm koi-pond app. Use whenever growing procedural trees, bushes, shrubs, hedges, grass, lawns, ferns, flowers, mushrooms or water plants (lily pads, reeds, seagrass), writing leaf or bark materials, adding wind sway or falling leaves, making vegetation change with the seasons, or deciding where vegetation may grow and what it must keep clear of, so every scene's plants share one shape language, palette and planting rules.
---

# Calm plants

Plants in the house style are **soft painted masses, not botanical models**. A tree is a few
curved, tapered tubes with clumps of leaves at the branch tips. A bush is a cloud of leaf cards that
is lit as **one rounded blob**, so it reads like a brush stroke. Everything is seeded, instanced, lit
through the shared `lightSurface()` / `applyHaze()` from the calm-3d-look skill, sways in one shared
wind, and turns with one shared season.

Exact numbers: [references/numbers.md](references/numbers.md). Copy-ready TypeScript (tree grower,
leaf cards, placement): [references/trees.ts](references/trees.ts). Copy-ready GLSL (leaf shader,
wind, seasons): [references/foliage.glsl](references/foliage.glsl). Read the one you need before
writing code; don't re-derive values.

## 1. Trees: grown, not modelled

- A tree is recursive branches. Each branch is a `CatmullRomCurve3` through 7 points (trunk) or 5
  (limbs). At each step the direction gets a random nudge (0.3 trunk, 0.45 limbs) and a pull up
  (0.12 trunk, `upPull` for limbs).
- Each branch is a **tapered tube**: radius goes r0 → r1 along `t^0.8`; the trunk base flares by
  `1 + flare·e^(−14t)`; the cross-section wobbles (`gnarl`) so it is never perfectly round.
- Branch end radius: 0.55 × start on the trunk, 0.5 × on limbs. Children start at 0.85–0.95 × the
  parent's end radius, 0.62–0.77 × (`lenFalloff` + up to 0.15) its length, and start a little back
  along the parent (t = 0.93 − k·0.05) so the joint is buried.
- Stop when depth reaches `maxDepth` or radius < 0.035. Put a leaf crown at every tip
  (radius 0.75–1.2) and, 70% of the time, one part-way along each upper limb (0.65–1.0). This makes
  the crown **clumpy, never one ball**.
- Roots crawl over the ground: drawn gently downhill, snaking side to side, dipping in and out of the
  soil (a third to two thirds showing), throwing off rootlets. The first root always heads for the
  water.
- Start the trunk 0.2 below the **lowest** ground around it (0.6 radius) so it never floats on a slope.

Shape presets (all values in numbers.md):

| Preset | Use | maxDepth | trunkLen | trunkR | lean | spread | upPull | roots |
|---|---|---|---|---|---|---|---|---|
| LEAFY | default rim tree, leans over water | 2 | 3.4 | 0.3 | 0.55 | 0.55 | 0.2 | 4 |
| PATHSIDE | smaller, upright, arches over a path | 2 | 2.6 | 0.2 | 0.3 | 0.6 | 0.26 | 4 |
| CLIFF | slim, twisting, grows from rock | 3 | 3.1 | 0.26 | 1.0 | 0.85 | 0.06 | 6 |
| BLOSSOM | one old centrepiece, buttress roots | 4 | 5.6 | 1.0 | 0.35 | 1.1 | 0.05 | 11 |

Use one centrepiece tree per scene at most. Bark: ridges and furrows from value noise along the
branch, dark `(0.09,0.06,0.04)` to `(0.36,0.26,0.16)`, moss on upward faces near the base, then
`snowOn`, then `lightSurfacePBR`.

## 2. Leaves: cards lit as one blob

- Each crown/bush is `{x, y, z, r, seed, squash}`. Fill it with `round(r²·62 + 16)` plane cards
  (blossom: `r²·120 + 25`), in a squashed shell biased outward (`0.55 + 0.45·√rand` of r) so the
  silhouette stays full. Random rotation, scale `(0.62–1.02)·r^0.35`. **Fewer, larger cards** read as
  bolder painted masses.
- Light each card with the normal of its **cluster's sphere** (`rel / (1, 0.75, 1)`), not its own.
  Darken the inside of the clump by `vInner`. That gives the soft anime volume.
- Leaf texture: a 128² canvas of 7 leaf shapes with mid-ribs, alpha-cut at 0.5, no colour space,
  mipmapped. Draw the leaf mesh as one `InstancedMesh`, `DoubleSide`, with a matching shadow material.
- **Shuffle the card list** with its own seed after building, so drawing only the first part (lower
  quality) thins every clump evenly instead of dropping whole bushes.
- Dissolve leaves within 1.8 m of the camera (`nearCameraCut`) so a close camera never sits inside a bush.

## 3. Foliage colour

- Four-stop green ramp by light amount `l` (dark shade → mid → green → warm yellow-green), blended
  at `smoothstep(0.12,0.35)`, `(0.42,0.62)`, `(0.7,0.9)`. Shade leans blue-green and light leans warm
  as `uStyle` rises. Exact stops in foliage.glsl.
- Per-bush **character** from `seed.x`: < 0.1 rust maple; < 0.24 lime; < 0.38 blue-green evergreen;
  0.38–0.47 pink-flowering (azalea); > 0.93 white-flowering. The rest is plain green with a small
  per-bush tint.
- Warm rim where the clump edge turns away from the camera towards the sun (× 0.22 × style).
- Ground plants use the same family: stems `(0.16,0.36,0.08)`, grass base `(0.06,0.18,0.04)` to tips
  around `(0.2–0.28, 0.42–0.5, 0.09–0.12)`. Flowers keep their own petal colours (numbers.md).

## 4. Wind

One wind for everything: `uWind` (Calm sets `0.35 + wind·1.6` from the weather) and `uWindDir`.

- `windBend(base, h)`: a lean in the wind direction, `max(uWind − 0.6, 0)·0.07·h·gust`, gust
  `0.6 + 0.4·sin(...)`. Only noticeable above a light breeze.
- Plus a per-plant sway: leaf clusters 0.05·uWind (blossom 0.045) scaled by height in the clump,
  and a fast per-leaf flutter (0.018·uWind on y). Ground plants 0.05·uWind·h; lawn 0.008·uWind·t².
- Weight sway by height (`t²` on blades) so bases stay planted.
- Underwater seagrass ignores the wind and sways with the current instead.

## 5. Seasons

One `uSeason` vec4 (spring, summer, autumn, winter weights, cross-faded over 4 s) and one `uSnow`
(= winter² × snow slider). Every plant shader reads them; see sibling calm-landscape for the ground.

- Leaves: `seasonGreen(col, seed)` — fresh, then darker summer, then each plant its own orange,
  crimson or gold (about 8% stay mostly green), dull olive-brown in winter. Grass and moss: `seasonGrass`.
- Leaves drop: discard when `seed.y < winter·0.86 + autumn·0.18`. Evergreens keep theirs and only
  darken. Blossom is bare in winter (`winter·0.92 + autumn·0.15`) and gives way to leaves after spring.
- Flowers show by season with `inSeason(pos, amounts)`: wildflowers (1, 0.85, 0.25, 0), tulips
  (1, 0.12, 0, 0), water lilies (1, 1, 0.3, 0), flowering shrubs spring + 0.3 summer.
- Snow settles on clump tops and blade tips; lawn blades shrink 55% under snow.
- Falling leaves: rate × (spring 0.6, summer 0.4, autumn 5); petals in spring only.

## 6. Where plants may grow

- Plant with rejection sampling: random point, then reject until every rule passes. Never hand-place
  except one centrepiece.
- **Keep-off rules** (each with a padding): water, river channels, bridge, path, steps, lawn, big
  rocks, cliffs, too-steep slope, and each other. Bushes overlap no more than
  `dist > (r1 + r2)·0.62`. Leave room around the centrepiece so its roots stay in view.
- Use bands of distance from water (Calm's `poolR`): trees 1.08–1.28, bushes 1.12–3.4, flowers
  1.03–1.9, grass 1.0–2.4. Small bushes near water, big ones further out.
- Plant in **clumps** (a patch centre, then members within a radius), with gaps so a row never
  reads as a hedge (path shrubs skip 30% of spots).
- **Every planting group gets its own seed** (`mulberry32(n)`). Adding a new group must not
  reshuffle the old ones. Calm seeds: rim 77, blossom tree 9090, cliff tree 4040, path trees 5151,
  bank shrubs 616, path shrubs 6262, leaf cards 1234, card shuffle 31337, flora 4242, lawn 6161, water
  plants 31. Never insert new `rand()` calls into an existing group's loop.
- Publish trunk footprints (x, z, r) so other systems (creatures, camera, sibling calm-creatures)
  can avoid them.

## 7. Water plants and ground cover

- Seagrass: clumps of tapered blades in water 0.6–4.5 deep, kept clear of inflow/outflow.
- Lily pads: notched discs riding the water sim height and tilting with its slope, 35% with a flower,
  never overlapping; they cast into the fish-shadow map. Coordinate with sibling calm-water.
- Lawn: crossed three-blade tufts on a 0.05 grid with jitter and a noisy, ragged edge; no tufts on
  slopes over 0.6.

## 8. Phones (see calm-3d-look references/mobile.md)

- Leaf shader `LITE` path: lift the darkest shade (`l = 0.3 + 0.7·l`, inner floor 0.68 not 0.45).
- No TAA and no depth of field on phones: both make leaves shake or speckle.
- Bark tubes: ~35% fewer rings and ~30% fewer sides (min 4 rings, 5 sides).
- Leaf count: 55% of cards on Potato, 70% on phone Low (works because the list is shuffled).
- Trees and bushes cost about 6 fps on a Galaxy S22; leaves alone about 3.

## Checklist before handing over

- [ ] Trees grown with `growTree` and a named preset; trunk sunk to the lowest nearby ground.
- [ ] Leaves are instanced cards lit by cluster sphere normal, with shadow material and camera cut.
- [ ] Foliage colour uses the 4-stop ramp, per-bush character, `seasonGreen` / `seasonGrass`.
- [ ] All plants read the shared `uWind`, `uWindDir`, `uSeason`, `uSnow`; all end in `applyHaze`.
- [ ] Placement uses rejection sampling with keep-off padding; each group has its own seed.
- [ ] Leaf list shuffled; quality levels thin it; phone `LITE` leaf floor applied.
- [ ] Checked in all four seasons and in strong wind.
