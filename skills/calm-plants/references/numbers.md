# Calm plants: exact numbers

All values are from the Calm koi-pond source (`foliage.ts`, `blossom.ts`, `flora.ts`, `plants.ts`,
`lawn.ts`, `fallingLeaves.ts`, `seasons.ts`, `glsl.ts`, `main.ts`). Units are metres; Calm's valley is
~140 m across, the pond ~16 × 27 m.

## Tree shape presets (`TreeShape`)

| field | LEAFY | PATHSIDE | CLIFF | BLOSSOM | meaning |
|---|---|---|---|---|---|
| maxDepth | 2 | 2 | 3 | 4 | branch levels below the trunk |
| upPull | 0.2 | 0.26 | 0.06 | 0.05 | pull towards the sky per step (limbs) |
| spread | 0.55 | 0.6 | 0.85 | 1.1 | sideways push of children (+ rand 0–0.45) |
| trunkLen | 3.4 | 2.6 | 3.1 | 5.6 | + rand 0–0.8 (0–1.4 if no roots) |
| trunkR | 0.3 | 0.2 | 0.26 | 1.0 | + rand 0–0.08 |
| lean | 0.55 | 0.3 | 1.0 | 0.35 | how far the trunk tips toward the lean vector |
| kids0 | 3 | 3 | 3 | 4 | children off the trunk |
| kids | 2 | 2 | 2 | 2 | children per limb (+1 with 45% chance) |
| lenFalloff | 0.62 | 0.62 | 0.68 | 0.66 | child length ratio (+ rand 0–0.15) |
| crownScale | 1 | 0.78 | 0.8 | 1.35 | multiplies every crown radius |
| roots | 4 | 4 | 6 | 11 | surface roots |
| flare | 0.9 | 0.8 | 1.3 | 1.5 | trunk base flare |
| gnarl | 0.08 | 0.1 | 0.18 | 0.16 | cross-section wobble on trunk + first limbs (0.06 deeper) |
| rootLen | 1 | 1 | 1 | 1.9 | root length multiplier |
| rootLift | 1 | 1 | 1 | 1.2 | how proud of the soil roots ride |
| rootDown | 0.14 | 0.14 | 0.14 | 0.09 | downhill pull per step |
| rootWiggle | 1 | 1 | 1 | 0.7 | side-to-side snaking |

## Tree growth constants

- Branch points: 7 (trunk) / 5 (limbs). Random nudge 0.3 / 0.45. Up pull 0.12 / `upPull`.
  Children: `+ (upPull + 0.05)` up.
- End radius: 0.55 × (trunk), 0.5 × (limbs). Child radius 0.85–0.95 × parent end radius.
- Children start at `t = 0.93 − k·0.05` on the trunk; at the tip on limbs. Around angle
  `k/kids·2π + rand·1.2`.
- Stop at `maxDepth` or radius < 0.035.
- Crowns: tip crown radius 0.75–1.2, lifted 0.2, squash 0.62. Mid-limb crown (depth ≥ 1, 70% chance)
  at t = 0.6, radius 0.65–1.0, lifted 0.3, squash 0.6.
- Tube detail: radius > 0.3 → 28 rings × 18 sides; depth ≤ 1 → 16 × 10; deeper → 10 × 7.
  Defaults 18 × 9. Phones (`LITE`): rings × 0.65 (min 4), sides × 0.7 (min 5).
- Tube radius curve `r0 + (r1 − r0)·t^0.8`, flare `× (1 + flare·e^(−14t))`, wobble
  `1 + g·sin(3a + 9t) + 0.6g·sin(7a − 23t + 1.3)`. UV: (around, t·length).
- Roots: start 0.55–0.75 above the base, 0.5·trunkR out. Length 3.2 (first root) or 1.6, + 0–1.8,
  × rootLen. Radius `trunkR·(0.38–0.52)` tapering to `max(0.012, 0.12·r0)`. Steps one per 0.16 m (min 8).
  Snake `sin(0.42k + phase)·(0.75–1.2)·0.38·rootWiggle`. Proud `min(0.85, (0.3 + 0.38·wave)·rootLift)`.
  Rootlet every 4th step after step 3, 70% chance, length 0.25–0.45 ×, one level only. A root that
  reaches water ends after 2 wet steps. Root tube 6–8 sides, gnarl 0.16, at most 90 rings.
- Trunk base: `groundMin(x, z, 0.6) − 0.2` (path trees `groundMin(…, 0.5) − 0.15`).
- Trunk footprints published for other systems: centrepiece `trunkR·1.25`, cliff `trunkR`, others
  `trunkR·1.5`.

## Planting (Calm's `placeVegetation`)

`poolR` is a normalised distance from the pond: < 1 water, > 1 bank.

| Group | Seed | Count / tries | Band and rules |
|---|---|---|---|
| Centrepiece blossom tree | 9090 (spot via 77) | 1 / 4000 tries | poolR 1.04–1.12, 4 off the river |
| Cliff tree | 4040 | 1 | in a ledge crack, `top − 0.45`, leans out over the drop |
| Rim trees (LEAFY) | 77 | up to 7 trees total / 6000 tries | poolR 1.08–1.28; river 2.5, bridge 3, path 2.2, steps 2.5, lawn 2.5, big rock 2, cliff 2.2; slope ≤ 1.3; 14 from centrepiece, 8 from other trees |
| Path trees (PATHSIDE) | 5151 | one per ≥ 11 path points (~4–6 m), alternating sides | 2.3–3.5 off the path line; slope ≤ 1.1; path 1.5; 10 from centrepiece, 4.5 from other trees; lean toward the path ± 0.3 |
| Rim and hill bushes | 77 | up to 230 (+ path-tree crowns) / 20000 tries | poolR 1.12–3.4; river 1.4; r 0.7–1.4 if poolR < 1.5 else 1.1–2.4; y = mean(ground, lowest ground) + 0.38r; squash 0.7 |
| Bank shrubs | 616 | 9 and 12 in two discs (r 3.4, 5.2) | ground ≥ 0.35; 1.6 from centrepiece; r 0.45–0.9; overlap `(r1+r2)·0.75`; y = g + 0.3r; squash 0.65; seed 0.5–0.9 |
| Path shrubs | 6262 | every 2–4 path points | 35% both sides; skip 30%; r 0.4–0.9; offset halfW + 0.9r + 0.3 + 0–0.9; y +0.34r; squash 0.68 |

Bush `ok()` check: `dist > (r1 + r2)·0.62` to every bush/blossom crown; > r + 6 from the
centrepiece; bridge r + 0.6; path 0.85r + 0.25; steps r + 0.2; lawn 0.6r; big rock 0.5r; cliff rocks −0.2r.

Ground flora (`randomBankSpot(rand, rMin, rMax, maxSlope, riverPad)`, 300 tries, ground ≥ 0.12,
steps 0.1, bridge 0.4, path 0.35, lawn 0.1, big rock 0.1, cliff −0.2). One seed 4242 for all flora.

| Kind | Patches | Members | poolR band | max slope |
|---|---|---|---|---|
| Wildflowers | 85 | 6–17 within 0.5–1.4 | 1.03–1.9 | 1.1 |
| Heart / round leaf clumps | 70 (45% round) | 5–11 within 0.45 | 1.08–1.8 / 1.0–1.25 | 1.2 / 1.4 |
| Ferns | 75 | 6–11 fronds, size 0.7–1.4 | 1.08–2.2 | 1.6 |
| Grass tufts | 260 | 8–17 blades within 0.18, tall 0.25–0.65 | 1.0–2.4 | 1.5 |
| Mushrooms | 40 | | 1.06–2.0 | 1.0 |
| Tulip beds | 32 | | 1.05–1.8 | 0.9 |

Wildflower species (petals, petal rgb, centre rgb, head radius, stem height):
daisy 13 (0.96,0.95,0.9) (1,0.72,0.1) 0.12 0.25–0.45; cosmos 8 (0.95,0.52,0.72) (1,0.8,0.2) 0.15 0.4–0.7;
buttercup 5 (1,0.84,0.14) (0.9,0.62,0.1) 0.08 0.18–0.32; forget-me-not 5 (0.48,0.62,0.98)
(1,0.92,0.45) 0.055 0.1–0.2; poppy 6 (0.95,0.33,0.12) (0.12,0.08,0.05) 0.13 0.35–0.55; violet 6
(0.62,0.46,0.86) (0.95,0.85,0.5) 0.09 0.25–0.45. Petal colour × 0.88–1.12 per flower.

Water plants (seed 31): seagrass 170 clumps of 14–35 blades in depth 0.6–4.5, clump r 0.3–0.8,
blade width 0.05–0.1, floor below −0.4, height capped at depth − 0.25; 4 off inflow, 5 off outflow.
Lily pads: 10 groups of 4–9, depth 0.4–1.6 (min 0.3), r 0.3–0.58, 35% with flower, no overlap.
Lawn (seed 6161): grid step 0.05, tuft height 0.05–0.08, slope ≤ 0.6, coverage mask + noise 0.18/0.08.

## Leaf cards

- Cards per bush `round(r²·62 + 16)`; blossom `round(r²·120 + 25)`.
- Shell radius `r·(0.55 + 0.45·√rand)` (blossom `0.45 + 0.55·√rand`, y × 0.6); y × squash.
- Card scale `(0.62 + rand·0.4)·r^0.35`. Blossom: flower 0.16–0.24 (78%), bud 0.07–0.1 (10%),
  leaf 0.17–0.25 (12%).
- Card seeds 1234; shuffle 31337; blossom 5150; leaf texture 3 (128², 7 leaves, width 8–12, length 20–26).
- Quality: draw 55% of cards on Potato, 70% on phone Low, 100% otherwise.

## Colour

- Ramp (style 0 → 1): c0 (0.015,0.05,0.02) → (0.02,0.06,0.07); c1 (0.05,0.17,0.035) → (0.04,0.17,0.11);
  c2 (0.2,0.42,0.05); c3 (0.55,0.72,0.16) → (0.66,0.78,0.2).
- Inner darkening floor 0.45 (phones 0.68); shadow floor 0.62; per-leaf jitter 0.12 → 0.04 with style.
- Per-bush tint `(0.9 + 0.25·seed.x, 1, 0.85 + 0.2·seed.y)`.
- Character by seed.x: < 0.1 rust `lum·(2.3,0.95,0.35)` at 55%; < 0.24 `× (1.18,1.1,0.6)`;
  < 0.38 evergreen `× (0.7,0.92,1.05)`; 0.38–0.47 pink bloom (0.95,0.42,0.55) on 38% of leaves;
  > 0.93 white bloom (0.98,0.95,0.85) on 30%.
- Texture shading `mix(0.7 → 0.88 by style, 1, tex.r)`. Light `uSunColor·1.05 + uSkyColor·0.9`.
  Rim (0.75,0.85,0.3) × 0.22 × style.
- Bark (0.09,0.06,0.04) → (0.36,0.26,0.16); moss (0.16,0.3,0.06) × 0.7.
- Falling leaf colours (green, green, gold, orange, red, brown) weights 0.3, 0.2, 0.18, 0.14, 0.1, 0.08.

## Wind, seasons, falling leaves

- `uWind = 0.35 + wind·1.6`; `windBend` only above uWind 0.6.
- Season transition 4 s; uSnow = winter² × snow. Seasonal sun multipliers: spring (1,1,1),
  summer (1.05,1.02,0.94), autumn (1.08,0.94,0.78), winter (0.86,0.93,1.06).
- Falling: max 700; leaves 5/s, petals 12/s base, × (0.5 + windiness·1.4); leaf rate spring 0.6,
  summer 0.4, autumn 5; petals spring only. Terminal fall −0.6 (leaf) / −0.38 (petal). Size leaf
  0.14–0.22, petal 0.07–0.11. Float on pond 22–37 s, on ground 8–16 s, then fade.
