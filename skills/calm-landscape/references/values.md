# Calm landscape: exact values

All values from Calm (koi-pond) `src/world.ts`, `src/terrain.ts`, `src/main.ts`. Units are metres.
The Calm world is a pond about 16 m wide and 27 m long, in a ground mesh 140 m across.
For a different scale, scale distances; keep ratios, grades and pads in proportion.

## Noise (CPU)

| Item | Value |
|---|---|
| Noise | 2D simplex, seeded (terrain seed 11), `mulberry32` PRNG |
| fbm | amplitude 0.5, halves each octave, frequency × 2.03, normalised |
| `smooth(e0, e1, x)` | smoothstep; e0 > e1 gives a falling edge |

## Pond basin and banks (`poolR`, `baseTerrain`)

| Item | Value |
|---|---|
| Pool shape | superellipse, power 2.4; half-width 8.1 + 1.0·sin(z·0.21 + 2.0); half-length 13.5; centre z −1 |
| Centre-line wander | x = 1.6·sin(z·0.15 + 0.5) |
| Outline noise | fbm(x·0.17, 3 oct) × 0.1 added to the radius |
| Water / bank | radius < 1 water, > 1 bank |
| Floor | −0.3, shelf −1.3 by r 1.0→0.75, deep drop −4.4 by r 0.8→0.2 (deepest ≈ −6.0) |
| Floor noise | rocky fbm(0.3, 4 oct) × 0.6 + detail fbm(1.9, 3 oct) × 0.08 |
| Floor→wall blend | smooth(0.92, 1.06, r) |
| Wall rise | 0.25 + 4.5 by r 1.0→1.4, ridges ridge²·2.4 by r 1.05→1.5 |
| Ridge crest | 1 − sqrt(n² + 0.05), fbm 0.15, **2 octaves only** |
| Wall noise | soft fbm(0.18) × 0.38 + detail × 0.02 (broad only) |
| Hills beyond | from r 1.6→3.0: fbm(0.06)·3 + 1.5 |
| Camera-side banks | wall × (1 − 0.5·smooth(1, 13, z)) — half height on the near side |
| Knoll (one raised bank) | factor → 0.95 within smooth(7.5, 3.5, distance) |
| Strata | between r 1.0–1.12 and 1.7–2.4; step 0.85; wobble fbm(0.11, 2 oct) × 0.9; riser smooth(0.15, 1.0); blend 0.32 |

## Streams (`RIVER`, `channel`)

| Item | Value |
|---|---|
| Channel half-width `RIVER_W` | 1.7 |
| Channel profile | centre 0.55 below surface, parabolic to RIVER_W, banks 1.6 per m beyond |
| Surface fall | 0.03 per m (inlet starts at 1.5, outlet at −1.4) |
| Meander | amplitude 2.5; frequency 0.12 (inlet), 0.1 (outlet) |
| Lip search | walk the axis in 0.05 steps until base > 1.3 (inlet) / > 0.15 (outlet) |
| Plunge notch | floor −1.5, curve 0.8, walls 2.2/m, fades over lip+2.5 → lip+5 |
| Spill sill | floor −0.35, curve 0.3, walls 2.2/m, fades over lip−2 → lip−5 |
| Stream water band | \|x − centre\| < 2.4 |
| Cut rule | `h = min(h, channel)` — streams only ever lower the ground |

## Built cuts in the ground (garden)

| Item | Value |
|---|---|
| Bridge landing | level for the first 1 m past the bridge end, then climbs 0.42 per m (≈ 1 in 2.5), −0.02 |
| Bridge ramp extent | out to 9 m; width fade smooth(2.5, 1.3, \|v\|); end fade smooth(9, 6.5) |
| Stair cutting | width 2.4, pitch 0.6, bottom −0.3, top 4.2, landing 3.2; bed 0.25 below the stair line |
| Cutting sides | 1.5 per m beyond width/2 + 0.3; 1.2 per m beyond the landing; floor never below −0.6 |
| Lawn terrace | flat at y 0.55, crown 0.035·(1 − r²); outline wobble 0.13·sin3a + 0.07·sin5a + 0.06·noise |
| Lawn edge | eases out over 0.2 (downhill) to 0.85 (uphill) of its radius |

## Garden path

| Item | Value |
|---|---|
| Half-width `halfW` | 0.7 |
| Search grid | 0.5 m cells, 7 m padding round the endpoints, 8 neighbours, A* |
| Step cost | step × (1 + 9·grade² + 1.5·max(0, slope − 0.45)) |
| Heuristic | straight-line distance to goal |
| Blocked | water or ground < 0.3 above water (`isWater(x, z, −0.3)`); stream + 1.2; cliff rocks + 1.1; big rock + 1.0; stairs + 0.5; bridge + 0.4; ground < 0.6 |
| Endpoint exemption | stairs/bridge blocks ignored within 2.2 m of the end/start they lead to |
| Smoothing | Chaikin 1/4–3/4, 4 passes, endpoints kept |
| Resample | every 0.4 m; drop a last point within 0.25 m of the end |
| Height | ground averaged over ±6 points; eased to endpoint heights over 5 m |
| Grade clamp | max 0.28 (≈ 1 in 3.5), i.e. ±0.112 per 0.4 m; 4 forward + backward passes |
| Endpoints | start: top of bridge ramp (6 m out); end: landing paving, last 2 points straight in |
| Carve | flat bed 0.03 below path line, full to halfW − 0.05, shoulder out to halfW + 1.1 |
| Lookup grid | 2 m cells, each segment filed within halfW + 4.5 |
| Mask bake | 0.08 m per texel; core 1→0 over halfW − 0.3 → halfW + 0.05; margin to halfW + 0.8 |
| No route found | leave the ground untouched (no path) |

## Ground queries

| Helper | Value |
|---|---|
| `slopeAt` | central difference, e = 0.2, rise over run |
| `groundMin` | 12 directions × radius 0.5r and r |
| `isWater(x, z, minDepth)` | ground < pond level − minDepth (pond only; streams separate) |
| `randomBankSpot` | 300 tries; y ≥ 0.12; slope ≤ 1.3 |
| `walkHeight` | max(ground, bridge top if within 0.3, deck, stair tread) |

## Placement pads (Calm `randomBankSpot`)

| Keep off | Pad |
|---|---|
| streams | 0.4 |
| bridge + approaches | 0.4 |
| path | 0.35 |
| stairs | 0.1 |
| lawn | 0.1 |
| big rock | 0.1 |
| cliff rocks | −0.2 (may tuck slightly under) |
| a modelled prop's pad (Calm: the stall) | 0.1 |
| garden beds | through `nearPath` |

Large props use their own radius in the pad: Calm boulders keep off path r + 0.2, bridge r + 0.3,
stairs r + 0.2, lawn r, streams RIVER_W + r + 0.3, the stall r. Bushes keep off the stall r + 0.35,
rim trees 2; the path router keeps 1.0 off it.

## Prop pads and beds

| Item | Value |
|---|---|
| Stall pad | rounded rectangle, half-sizes 1.5 × 1.0 m × scale 1.3, corner 0.5 m, at x −10, z −26, yaw 2.13 (counter faces the morning sun) |
| Pad level | average of the unlevelled ground on a 9 × 7 grid over the footprint (cached) |
| Pad blend | `smoothstep(2.2, 0.5, footprint distance)`; skipped beyond 5 m |
| Gravel bed | 3 × 2 m rectangle beside the path, flat at its average height |
| Planting bed | round, r 0.7 m, beside the gravel bed |
| Bed margin | 0.9 m, `smooth(0.9, 0.05, distance)`; spot must be ≥ 0.6 m above the water |

## Ground mesh

| Item | Value |
|---|---|
| Grid | `PlaneGeometry(2, 2, seg, seg)`, warped |
| Warp | sign(u)·(24·\|u\| + 46·u⁴): linear 24 m near the centre, out to 70 m |
| seg | 640 desktop, 320 phones (¼ triangles, still ≈ 15 cm cells by the pond) |
| Normals | `computeVertexNormals()` after sampling the height function |
| Flags | `frustumCulled = false`; enable the ground layer (2) for the top-down height bake |

## Phones (LITE)

| Item | Desktop | Phone |
|---|---|---|
| Ground grid | 640 | 320 |
| Ground fbm | 4 octaves (`fbm3`) | 2 octaves (`fbm3l`, same mean) |
| Rock cracks (voronoi) | on | off |
| Fine relief normal | on (realism, fades 25–60 m) | off with realism 0 |
| `DETAIL.lite` | false | true (lighter rock models; see calm-rocks) |
