---
name: calm-landscape
description: The team's standard way to build landscape and paths in 3D web scenes (Three.js / WebGL), taken from the Calm koi-pond app. Use whenever building or changing terrain or a heightfield, a pond basin, banks, cliffs or gorge walls, stream beds, cut-ins for stairs, bridges or lawns, a walking path or trail, the ground shader (rock, moss, earth, lawn, path layers), or deciding where props, plants, rocks or creatures may be placed on the ground, so every scene shapes and dresses its ground the same way.
---

# Calm landscape

The house approach: **the ground is one CPU height function**. The mesh, prop placement,
creature steering, particles and the path router all ask that one function. Features are cut
into it (`min()` for stream beds, blended cut-and-fill for paths and terraces), each feature
exports a `near<Feature>(x, z, pad)` keep-off test, and a single world-space shader paints rock,
moss, pebbles, lawn and path from the same shapes. Nothing is hand-modelled, so nothing disagrees.

Exact numbers are in [references/values.md](references/values.md). Copy-ready TypeScript (height
function, stream channel, ground queries, A* path router with Chaikin smoothing and grade clamp,
carve, mask bake, warped mesh) is in [references/landscape.ts](references/landscape.ts). The ground
shader layers are in [references/ground.glsl](references/ground.glsl). Read the file you need
before writing code; don't re-derive values.

Related skills: lighting and grade → `calm-3d-look`; boulders and cliff stones → `calm-rocks`;
grass, flowers, trees → `calm-plants`; water surfaces → `calm-water`; animals → `calm-creatures`.

## 1. One height function

- Write `terrainHeight(x, z)` as pure maths on seeded noise (2D simplex, fbm with frequency
  × 2.03). Same seed, same world, every load. No height textures as the source of truth.
- Build it in layers, each one a function that takes the height so far:
  `base → stream cuts → built cuts (bridge ramps, stair cutting, lawn) → prop pads → path carve →
  bed carve`.
- Keep `terrainBase` (everything except the pads, path and beds) separate. The path is routed over
  the padded base, then `terrainHeight = bedCarve(pathCarve(stallPad(terrainBase)))`, each layer only
  once it is ready (the beds are found beside the finished path).
- Build the mesh and place anything **after** the path exists.

## 2. Pond basin, banks and walls

- Shape the basin with a **normalised radius** `poolR`: a superellipse (power 2.4) with a
  wandering centre line and noisy outline. `< 1` is water, `> 1` is bank. Everything near the
  water is driven by this one number.
- Floor: shallow shelf at the rim (−0.3, −1.3 more by r 0.75), then a steep drop (−4.4 more by
  r 0.2). Blend floor to wall over r 0.92 → 1.06.
- Walls: rise 4.5 by r 1.4, plus rounded ridges (`1 − sqrt(n² + 0.05)`) of **two octaves only**.
  Fine noise on a steep face reads as spikes; keep only broad undulation there.
- Strata: soft steps of 0.85 m with wavy rounded risers, blended in at 0.32, only between
  r ≈ 1.0 and 2.4. They give moss and plants flat shelves to sit on.
- Lower the banks on the camera side (to half height) so the default view sees the water.
- Rolling hills beyond r 1.6 fill the horizon.

## 3. Stream beds

- A stream only ever lowers ground: `h = min(h, channel(x − centreX(z), surf(z)))`.
- Channel: half-width 1.7, 0.55 deep at the centre, parabolic to the edge, then banks rising
  1.6 per m. Surface falls 0.03 per m. Meander with a 2.5 m sine.
- Find the waterfall lip by walking the axis (0.05 steps) until the base height crosses a
  threshold. Cut a **plunge notch** below an inflow fall and a shallow **sill** at the outflow.
- Expose `waterLevel(x, z)` (height + pond/stream/dry) on CPU and GPU with identical maths.

## 4. Cuts for built things

- Bridge approaches: level for 1 m, then climb 0.42 per m (about 1 in 2.5), faded sideways.
- Stairs: carve a cutting at pitch 0.6 with 1.5-per-m sides and a flat landing (3.2 m).
- Terraces (lawn): flat at a set height with a 0.035 crown and a wobbly, never-straight outline;
  soften the uphill edge more than the downhill one.
- **A pad under a bought or modelled prop** (Calm's ramen stall): its footprint is a rounded
  rectangle (half-sizes × the prop's scale, corner radius 0.5 m) at a position and yaw. Level the
  ground to the **average height over the footprint before levelling** (sampled on a 9 × 7 grid,
  cached), blended out by `smoothstep(2.2, 0.5, distance from the footprint)`. Skip the work beyond
  5 m. Export `nearStall(x, z, pad)` (a cheap box test, then the footprint distance).
- **Small garden beds** (Calm: a 3 × 2 m raked gravel bed and a 0.7 m round planting bed): found once,
  beside the finished path - the flattest clear spot along it, nearer the end seen from the pond,
  at least 0.6 m above the water - then cut in flat at their average height with a 0.9 m margin
  (`smooth(0.9, 0.05, distance)`). If nowhere is gentle enough, leave them out.

## 5. Garden paths

- **Route, don't draw.** A* over a 0.5 m grid of the base ground, 8 neighbours. Step cost
  `step × (1 + 9·grade² + 1.5·max(0, slope − 0.45))`: short and level wins, climbs and
  cross-slopes cost more.
- Block cells that are water or under 0.3 m above it, near streams (+1.2), big rocks (+1.0 to
  +1.1), stairs (+0.5), bridges (+0.4), or below 0.6 m. Free the cells next to each endpoint.
- Smooth with **Chaikin** (4 passes), resample every 0.4 m. End with a short straight lead-in
  square to whatever the path meets.
- Height: ground averaged over ±6 points, eased to the fixed endpoint heights over 5 m, then
  **grade-clamped to 0.28** (about 1 in 3.5) with 4 forward/backward passes.
- Carve: flat bed 0.03 below the line to `halfW − 0.05`, soft shoulder out to `halfW + 1.1`.
  Standard `halfW` is 0.7.
- File segments in a 2 m lookup grid so `pathQuery` stays cheap. If no route is found, leave the
  ground untouched.

## 6. Ground shader

One world-space material for terrain and boulders. Layer order (ground.glsl):
rock/earth base → cracks → moss on upward faces above water → pebbles on the pool floor →
algae tint and a 0.45 m wet band at the water line → lawn → path → brush strokes → snow →
`lightSurfacePBR` + `applyHaze` from `calm-3d-look`.

- Bake the path to a mask (0.08 m per texel): **r = worn core, g = mossy margin**.
- The path is a trodden earth-and-grit track: ragged edge, narrower than its carved bed, broken
  by grass in patches, and **tinted 25% by the ground it crosses** so it sits in the same light.
- Moss is suppressed on the path core. Grass and moss go through `seasonGrass`.

## 7. Keep-off and placement rules

- Every feature exports `near<Feature>(x, z, pad)`. Placement checks a list of them. Anything new
  with a footprint (a prop pad, garden beds) gets its own test and joins every list: Calm's stall
  is kept off by bank spots (pad 0.1), the path router (1.0), boulders (r), bushes (r + 0.35) and rim
  trees (2); `nearPath` includes the beds.
- Standard pads for small props: streams 0.4, bridge 0.4, path 0.35, stairs 0.1, lawn 0.1, big
  rock 0.1, cliff stones −0.2. For large props add their own radius to the pad.
- Also require: dry ground (y ≥ 0.12, with the pond surface at 0), slope ≤ 1.3, inside the wanted
  `poolR` band. Reject-sample up to 300 tries; return null rather than force a bad spot.
- Seat things on `groundMin(x, z, r)` (lowest ground under the footprint) so nothing floats.
- Creatures walk on `walkHeight` (ground, or the top of a deck, tread or bridge), not raw ground.

## 8. Wild vs garden (`WILD` flag)

The same ground serves both. In the wild setting the path carve stays but the shader shows only
a faint trail (core darkened by `0.5·pm.r`); no mowing stripes, no deck. Switch with a uniform.

## 9. Ground mesh and phones (LITE)

- Mesh: `PlaneGeometry(2, 2, seg, seg)` warped by `sign(u)·(24|u| + 46u⁴)`: dense by the pond,
  sparse to 70 m out. `frustumCulled = false`.
- Phones (`pointer: coarse`): **seg 320** instead of 640 (a quarter of the triangles, still about
  15 cm cells by the pond), 2-octave ground noise (`fbm3l`), no voronoi cracks, `DETAIL.lite`.
- Decide LITE before any shader or geometry is built.

## Checklist before handing over

- [ ] One `terrainHeight`; mesh, props, creatures and particles all read it.
- [ ] Streams cut with `min()`; CPU and GPU `waterLevel` match.
- [ ] Path routed with A*, Chaikin-smoothed, grade ≤ 0.28, carved with a soft shoulder.
- [ ] Path mask baked and painted as worn earth tinted by the ground; mossy margins.
- [ ] Every feature has a `near*` test; props use the standard pads, slope and dryness limits.
- [ ] A modelled prop stands on a levelled pad, and every placement list keeps off it.
- [ ] Props seated on `groundMin`; nothing floats or sits in the path or stream.
- [ ] Phone path: seg 320, 2-octave noise, no cracks.
