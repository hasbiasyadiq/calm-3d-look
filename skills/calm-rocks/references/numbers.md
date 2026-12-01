# Calm rock numbers

All values from the Calm koi-pond source. Units are metres and radians. `rand` is a seeded
`mulberry32`; "a..b" means `a + rand() * (b - a)`.

## Base meshes and detail

| Rock kind | Base mesh | Desktop | Phone (LITE) | Builder |
|---|---|---|---|---|
| Lumpy boulder | `IcosahedronGeometry(1, d)` | d 4 (500 faces) | d 3 (320 faces) | `lumpyBoulder` |
| River stone | icosphere | d 3 | d 2 | `riverStone` |
| Big faceted boulder | icosphere | d 5 | d 4 | `bigBoulder` |
| Cliff block | icosphere | d 4 | d 3 | `cliffBlock` |
| Stepping stone | `CylinderGeometry(1,1,1,13,2)` | same | same | `steppingStone` |
| Dressed slab / step | `RoundedBoxGeometry(w,h,d,2,0.04..0.08)` | same | same | `placed` |
| Moss lump | `IcosahedronGeometry(1, 2)`, instanced | same | same | `mossMesh` |

Before displacing an icosphere: delete `normal` and `uv`, then `mergeVertices`. Recompute normals after.

## Shape recipes

| Kind | Big lumps | Fine lumps | Squash / flatten | Other |
|---|---|---|---|---|
| Lumpy boulder | 0.22 × fbm 3 oct, freq 1.2 | 0.06 × fbm 2 oct, freq 4 | below y -0.7 squashed ×0.4 | scale (r·1..1.3, r·sy, r), random yaw |
| River stone | 0.2 × fbm 3 oct, freq 0.9 | 0.05 × fbm 2 oct, freq 3 | above y 0.7 squashed ×0.85 | tilt x/z ±0.175, yaw = flow ±0.3, scale (r, h, along) |
| Big boulder | 0.16 sine | 0.07 sine | above y 0.5 ×0.2 (flat top) | 6 planar cuts, offset 0.72..0.88, pulled 85%; base flares ×(1 + 0.2·depth) |
| Cliff block | 0.07 sine | 0.03 sine | crown 0.4..0.5 ×0.12, slant ±0.225 / 0..-0.25 | 9 cuts offset 0.6..0.8 + sheer face at 0.66; bedding ±0.015; base flare ×0.18, max 1.3 |
| Stepping stone | outline 0.08..0.16 sin 2a | 0..0.06 sin 3a, 0.035 sin 5a | top dome 0.5 + 0.08(1-r²), rim 0.36 | thickness 0.13 |
| Moss lump | 0.18 sine | — | below y -0.2 ×0.3 | scale (r·1..1.6, r·(0.45+droop), r·1..1.6) |

## Sizes and placement (Calm values)

| Set | Radius r | Height sy | Sink | Count / tries | Rule |
|---|---|---|---|---|---|
| Shoreline boulders | 0.6..1.7 | 0.55..0.75 | 0.25 | 70 / 9000 | inside a ring band at the shore |
| Gorge-wall boulders | 1.1..2.7 | 0.5..0.75 | 0.3 | to 110 / 8000 | skip slope > 1.5 (no rocks glued to cliffs) |
| Submerged pool stones | 0.5..1.4 | 0.55 | 0.2 | to 128 / 4000 | spacing test with r + 0.6 |
| Stream-bank stones | 0.35..0.95 (0.9..1.4 within 1.5 of a waterfall lip) | 0.6..0.8 | 0.25 | every 1.1..2.5 along, 35% skipped per side | x = bank + r·0.55 + 0..0.4 |

- Spacing (boulders): centres further apart than `(r1 + r2) × 0.75`. Overlap of up to a quarter
  is allowed on purpose, so neighbours touch and read as a group.
- Keep-outs: pad by the rock radius (Calm: paths +0.2, bridge +0.3, cliff rocks +0.2, streams +0.3).
- Seating: `seat()` = min(ground − r·sink, max(groundMin(r·1.7), −0.35) + r·sy·0.2).
  `groundMin` samples 12 directions at half and full radius.
- Hero boulder: scale (1.95, 1.45, 1.55); keep-out radius 1.9; base stretched to reach
  `groundMin(2.4) − 0.7`; 5 scree stones r 0.22..0.52 at its downhill foot, 1.9..2.5 m out.
- Cliff garden: tiers 0–3 (waterline, mid-wall, high ledge, rim). rx about 1.1–1.3 at the
  waterline (small ones 0.5–0.7), 1.6–2.0 higher up, ry ≈ 0.7–0.75 × rx, rz ≈ 0.75–0.86 × rx.
  (A second, "big crag" wall uses fewer, upright stones: width 1.5–2.4, height 1.1–1.9 × width,
  rz 0.85 × width, 3/3/2 stones per tier.)
  Each stone ×0.8..1.25 in size, height ×0.85..1.15, jittered ±0.25 m. Filler stones at
  0.55..0.75 of the neighbours' mean size wedged between neighbours closer than 3.2 m, pushed
  back into the wall. Crown: waterline max(ground + 0.5ry, 0.15 + 0.4ry); else ground + ry·(0.3..0.55).
  Centre at crown − 0.46 ry, leaning out 0.06..0.18, extra yaw ±0.65.

## Stream stones

| Value | Calm |
|---|---|
| Step along the stream | 1.2 + rand·rand·4.5 (mostly short, now and then long gaps) |
| Cluster chance | 35% → 2–3 stones; extras 0.35..1.25 downstream |
| Side | alternates 70% of the time; offset 0.3..(0.8·W − 0.2) from centre, clamp ±0.85·W |
| Big stone | 40% of a cluster's first: r 0.4..0.7; else 0.14..0.36 |
| Length along flow | r × 1.1..1.7 |
| Stands proud of water | 0.03..0.25 (big) / 0.03..0.13 (small) |
| Half-height | (depth + poke) × 0.56 |
| Clearance | max(r, along)·1.25 each + 0.18 gap; nudge +0.4 downstream up to 6×, else drop |

W = stream half-width (Calm `RIVER_W`). The water reacting to the stones lives in calm-water.

## Moss lump sizes

Steps 0.05–0.11 (35% of slabs) · kerbs 0.08–0.15 (55%) · flagstones 0.06–0.11 (25%) · path
stones 0.045–0.095 beside (30%) · hero boulder top 0.08–0.15 ×6 · cliff ledge (0.08–0.18)·min(1.4, rx),
0–2 per ledge, droop 0.1 · wild boulder 0.1–0.2 ×6 · trail stones 0.05–0.1 (35%).

## Colours (linear)

| Material | Base | Light | Dark / accent | Moss |
|---|---|---|---|---|
| Natural rock | (0.27, 0.19, 0.12) | (0.6, 0.48, 0.33) | cracks (0.13, 0.09, 0.06) | (0.08, 0.2, 0.03) → (0.4, 0.55, 0.1) |
| Stream stone | (0.2, 0.2, 0.18) | (0.4, 0.38, 0.32) | wet ×(0.55, 0.58, 0.6) | (0.15, 0.3, 0.06) |
| Granite | (0.34, 0.35, 0.34) | (0.6, 0.6, 0.58) | grains (0.16, 0.17, 0.17), lichen (0.74, 0.76, 0.62) | (0.12, 0.26, 0.05) → (0.42, 0.56, 0.13) |
| Dressed stone | (0.2, 0.23, 0.21) | (0.34, 0.33, 0.26) | ochre (0.46, 0.36, 0.2) | (0.16, 0.32, 0.05) → (0.45, 0.6, 0.12) |
| Moss lumps | (0.17, 0.34, 0.05) | (0.55, 0.72, 0.14) | — | — |
