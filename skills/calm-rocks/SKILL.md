---
name: calm-rocks
description: The team's standard way to build rocks and stones in Three.js / WebGL scenes, taken from the Calm koi-pond app. Use whenever making boulders, cliff rocks or rock walls, river or stream stones, stepping stones, path or garden slabs, pebbles or pebbly floors, moss on stones, or writing a stone/rock material or shader, and whenever scattering or placing rocks so they sit in the ground without overlapping or floating. Gives the shape recipes, colours, moss and wetness rules, placement spacing and phone settings so every scene's stones look and perform the same.
---

# Calm rocks

Calm's stones are **soft, lumpy shapes with painted, world-space shading**. Every rock starts as a
displaced icosphere (or a cylinder or rounded box for laid stone), is squashed and seated into the
ground so it never floats, and is merged with its kind into one mesh. The shader gives warm ochre
rock, cracks, moss on the tops, a dark wet band at the water line and soft brush strokes. Rocks
share light and haze with the rest of the scene, so read the **calm-3d-look** skill first.

Exact numbers: [references/numbers.md](references/numbers.md). Copy-ready builders and placement:
[references/geometry.ts](references/geometry.ts). Copy-ready shading:
[references/materials.glsl](references/materials.glsl). Use these; don't re-derive values.

## 1. Pick the right kind

| You need | Use | Calm example |
|---|---|---|
| Scattered boulders on banks and slopes | `lumpyBoulder` + natural rock material | shore, wall, pool and stream-bank rocks |
| Stones standing in a stream | `riverStone` + natural rock with `STREAM_STONE` | stones in both streams |
| One hero rock people look at | `bigBoulder` + granite | the big rock beside the steps |
| Rock walls, ledges, terraces | `cliffBlock` + granite (tinted, less moss) | the cliff rock garden |
| Path stones, wading stones | `steppingStone` (path) or a flat `bigBoulder` (wild) | the garden path, the wild trail |
| Steps, kerbs, flagstones | `RoundedBoxGeometry` via `placed()` + dressed stone | stairs, landing, bench |
| Pebbles on a pond or stream bed | shader only (voronoi pebbles), no meshes | the pool floor |

## 2. Shape recipe

1. **Base mesh.** `IcosahedronGeometry(1, detail)`. Delete `normal` and `uv`, then `mergeVertices`
   before you move any vertex, or the seams tear open. Recompute normals at the end.
2. **Detail level.** Desktop: boulders 4, river stones 3, hero boulder 5, cliff blocks 4. Phones one
   step lower (section 6). Moss lumps use 2.
3. **Displace along the normal** (multiply the unit vertex by `d`):
   - boulders: `1 + 0.22·fbm(3 oct, freq 1.2) + 0.06·fbm(2 oct, freq 4)`;
   - river stones, smoother: `1 + 0.2·fbm(3 oct, freq 0.9) + 0.05·fbm(2 oct, freq 3)`;
   - hero / cliff: sine lumps (0.16 + 0.07, or 0.07 + 0.03), then **planar cuts**: push any vertex
     past a random plane back onto it (6 cuts at 85% for a hero, 9 full cuts + one sheer face for a
     cliff block). Cuts are what make a rock read as broken stone, not a potato.
4. **Squash and flatten.** Boulders: squash below y −0.7 by ×0.4 (a slightly flat base that digs
   into slopes). River stones: squash above y 0.7 by ×0.85 (worn tops). Hero: flatten above 0.5
   by ×0.2. Cliff: a level crown at 0.4–0.5, slightly slanted, ×0.12 above it.
5. **Scale and turn.** Boulders: scale `(r·1..1.3, r·sy, r)` with `sy` 0.5–0.8 (always wider than
   tall), random yaw only. River stones: scale `(r, h, along)`, long axis with the current
   (`along` = 1.1–1.7 × r), tilt ±0.175 on x and z, yaw = flow ±0.3. Cliff blocks lean out over the
   drop by 0.06–0.18.
6. **Grow into the ground.** Hero and cliff rocks keep their width below the waist, flare out a
   little and stretch down (`downStretch`) until they reach below the lowest ground under them.
   Write `aLocalY` (−1 bottom … 1 top) so the material can darken the buried band.

Always seed every random stream (`mulberry32(seed)`, `Simplex2(seed)`) so rocks are the same each load.

## 3. Material

- **Shade in world space** (`vWorld`, world normal). The ground and the boulders use the *same*
  natural rock material, so rocks melt into the bank. Use a `define` for variants (Calm:
  `STREAM_STONE`), not a second shader.
- **Colours.** Natural rock: warm brown `(0.27, 0.19, 0.12)` to ochre `(0.6, 0.48, 0.33)` by two
  fbm layers (p × 0.7 and p × 2.6). Stream stones: cool grey-brown `(0.2, 0.2, 0.18)` to
  `(0.4, 0.38, 0.32)`. Hero/cliff: grey granite `(0.34, 0.35, 0.34)` to `(0.6, 0.6, 0.58)` with
  speckle, dark grains, streaks and pale lichen. Laid stone: slate/olive grey with ochre stains,
  one `aTone` per piece so neighbouring slabs differ.
- **Cracks.** Voronoi edges (`F2 − F1 < 0.035`), only where the mid noise is high and only above
  water, darkened 45% toward `(0.13, 0.09, 0.06)`; each voronoi cell also gets a ±12% tone.
- **Moss.** On upward faces: `smoothstep(0.55, 0.8, n.y + noise)`, never in the 0.1 m above water
  (full from 0.45 m up). Colour dark `(0.08, 0.2, 0.03)` to bright `(0.4, 0.55, 0.1)`. Granite also
  gets moss low down near the ground. Add 3D moss **lumps** (instanced cushions) on ledges and tops;
  the shader moss alone looks painted on.
- **Wetness.** Darken 35% in the band 0–0.45 m above the water line; tint `(0.8, 0.98, 0.86)` under
  water. Stream stones blend to a wet colour (×(0.55, 0.58, 0.6)) below 0.02–0.2 m above the
  surface and lose moss there.
- **Brush strokes.** `brushStroke(p × 1.3, n)` changes brightness by ±12% × `uStyle`, twice as
  strong on steep faces as on flat tops. Granite: p × 2.2, ±11%.
- **AO and roughness.** AO from the mid noise (0.55–1.0) and the cracks; stream stones 0.75 wet to
  1.0 dry. Roughness 0.78 bare stone, 0.95 moss (granite 0.6–0.9, laid stone 0.62–0.9).
- Finish with `detailNormal` (fine relief, only with realism on) and the shared light and haze.

## 4. Placement

- **Rejection sampling with a spacing check.** Pick a random point, reject it if it is in a
  keep-out (path, water channel, other props, all padded by the rock's radius) or too close to a
  rock already placed. Boulder rule: centres further apart than `(r1 + r2) × 0.75`, so neighbours
  may touch a little and read as a group. Stream stones: footprint `max(r, along) × 1.25` each plus
  a 0.18 m gap; if it fails, nudge 0.4 m downstream up to 6 times, else leave it out.
- **Sink, never float.** Sample the lowest ground under the footprint (`groundMin`: 12 directions
  at half and full radius). `seat()` puts the centre at `min(ground − r·sink, lowest + r·sy·0.2)`,
  checked out to 1.7 r because the displaced rock reaches that far. Sink 0.2–0.3 of r.
- **No rocks glued to cliffs.** Skip points where the slope is over 1.5.
- **Size by zone.** Big rocks higher up (r 1.1–2.7), medium at the shore (0.6–1.7), smaller in the
  pool (0.5–1.4) and on stream banks (0.35–0.95), bigger again (0.9–1.4) framing a waterfall lip.
- **Clusters.** In streams 35% of spots get 2–3 stones huddled downstream of the first, always
  leaving a channel open; sides alternate 70% of the time. A hero rock gets ~5 scree stones at its
  downhill foot. Cliff gardens stack tiers and wedge smaller filler stones into the gaps.
- **Stepping stones** sit 0.065 below their top, top 0.02 above the ground; mostly one every
  1.6–2.8 m, a pair a stride apart (0.62–0.72 m) a quarter of the time; ±0.45 yaw.
- **Water around stones** (foam rings, wakes, flow bending): see the **calm-water** skill. Export
  each stream stone's waterline half-sizes (`rw`, `rl`) for it.

## 5. Merging and draw calls

Push every stone of one material into an array and `mergeGeometries` once: one mesh per material
(Calm: every scattered boulder is in one mesh, all steps in one mesh). Moss lumps are **one `InstancedMesh`**
per group. Scene-wide merged meshes get `frustumCulled = false`. Add the rock meshes as sun-shadow
casters (Calm does this for stream stones, hero and cliff rocks, steps).

## 6. Phones (LITE)

- `LITE = matchMedia('(pointer: coarse)').matches`, decided before anything is built.
- One icosphere detail step lower for every rock: boulders 3 (320 faces instead of 500), river
  stones 2, hero 4, cliff 3.
- In the shader: 2-octave `fbm3l` instead of `fbm3`; no voronoi cracks (use a constant).
- Wrap expensive branches so pixels that don't need them skip them (Calm: pebbles only
  `if (pebbleMask > 0.)`, ivy only where it grows).
- Phones are pixel-bound: in Calm, hiding all rocks, cliffs and paths gained only 2 fps
  (calm-3d-look → mobile.md). Don't cut rock counts first; cut shader work per pixel.

## Checklist before handing over

- [ ] Every rock is a welded, displaced mesh with seeded noise; no plain spheres or boxes left.
- [ ] Boulders are wider than tall, turned at random, and hero/cliff rocks have planar facets.
- [ ] Nothing floats: every rock seated with `groundMin`, sunk 0.2–0.3 r, checked on slopes.
- [ ] No overlaps beyond the 0.75 spacing rule; keep-outs padded by the radius.
- [ ] Rock material is world-space, shares the scene's light + haze, has cracks, moss on tops,
      a wet band at the water and brush strokes scaled by `uStyle`.
- [ ] Moss lumps added on ledges and tops as one instanced mesh.
- [ ] One merged mesh per material; shadow casters registered.
- [ ] LITE path: one detail level lower, 2-octave noise, no cracks. Checked on a real phone.
