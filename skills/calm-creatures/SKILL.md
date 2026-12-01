---
name: calm-creatures
description: The team's standard way to build and animate creatures in Three.js / WebGL scenes, taken from the Calm koi-pond app. Use whenever adding fish or a new fish species, schools, flocks or boids, birds, small animals (foxes, squirrels, crabs, frogs, deer, herons), insects, making wildlife react to taps, splashes or the pointer, letting the player become, ride or steer an animal, or building a follow camera behind a creature, so every creature the team ships is built, moves and behaves the same calm way.
---

# Calm creatures

Calm's creatures are **procedural, instanced and gentle**. Each kind is one small mesh built in code,
drawn many times as one `InstancedMesh`. The CPU only decides where each animal goes and writes a
few numbers per instance; the vertex shader does the swimming, flapping and walking. Behaviour is a
handful of soft forces or a small state machine. Creatures startle, but **always settle back**: fear
fades over seconds and every animal returns to its normal life.

Exact species values are in [references/species.json](references/species.json). Copy-ready code is
in [references/creatures.ts](references/creatures.ts) (fish geometry, boids core, follow camera) and
[references/fish-deform.glsl](references/fish-deform.glsl) (the swimming wave). Read the file you
need before writing code; don't re-derive values. Lighting and colour come from the calm-3d-look skill.

## 1. One instanced mesh per species

- One `InstancedMesh` per species (or per animal kind). Allocate the maximum (`MAX = 24` fish per
  species, 24 birds, 16 crabs, 6 foxes, 6 squirrels) and set `mesh.count` to the live count.
- `frustumCulled = false` on creature meshes: instances roam far from the base bounding sphere.
- Per-vertex `aPart` (body / fins / wings / legs...) tells the shader which part moves how.
- Per-instance animation data in one `vec4` `InstancedBufferAttribute` with `DynamicDrawUsage`
  (fish: `aFish = phase, seed, bend, speed`; foxes use `aFox` + `aFox2` for gait, sit, lie, head, tail, ear).
- A per-instance seed or tint gives each animal its own pattern; pick it from a **seeded** random
  (`mulberry32(sp.seed)`) so the scene looks the same every visit.
- Species colouring is a `#define SPECIES <code>` branch in one shared shader, not separate materials.
- All bodies use `lightSurfaceEx(col, world, n, 1.0, 0.35)` from calm-3d-look; fins flip their normal on back faces.

## 2. The species template (fish)

Every fish species is one `Species` record: size, cruising depth, minimum depth, speed, shyness,
wander, separation, flock radius, cohesion, alignment, surface rises, lure range, bite weight, optional
home and night activity, plus a `FishShape` of multipliers on the koi body. The six Calm fish:

| id | count | size m | depth m | speed | shy | sep / flock | coh / align | surface s | habit |
|---|---|---|---|---|---|---|---|---|---|
| koi | 18 | 0.6–0.9 | 0.45–2.25 | 1 | 1 | 0.75 / 2.2 | 0.22 / 0.5 | 18–58 | the main school |
| goldfish | 7 | 0.17–0.24 | 0.25–0.8 | 0.55 | 1.2 | 0.3 / 1.4 | 0.3 / 0.4 | 8–26 | double tail, shallow |
| orfe | 5 | 0.32–0.45 | 0.3–1.1 | 1.3 | 1.4 | 0.5 / 3.2 | 0.4 / 0.8 | 10–30 | quick, sociable |
| ginbuna | 6 | 0.22–0.32 | 1.0–2.4 | 0.85 | 1.1 | 0.42 / 1.8 | 0.3 / 0.5 | 30–80 | stays deep |
| yamame | 4 | 0.26–0.36 | 0.4–1.2 | 1.15 | 1.6 | 0.9 / 0 | 0 / 0 | 12–40 | solitary, home r 4 m at the inflow |
| namazu | 2 | 0.65–0.85 | floor | 0.5 | 0.6 | 1.4 / 0 | 0 / 0 | never | bottom, night 1 |

To add a species: copy the closest row, change shape multipliers and colouring, give it a new `code`
and `seed`. Solitary fish use `flock: 0`. Shy fish raise `shy`, not the flee force.

## 3. Fish body and swimming

- Body: lathed tube, 30 segments × 16 rings, unit length, nose at +x 0.5; width `0.01 + 0.115·body`,
  depth `0.008 + 0.09·body`, belly 0.8 of the back. Forked tail (21 points), dorsal fin, two pectorals,
  optional whiskers. Instance scale = body length.
- Swimming (`FISH_DEFORM`): a sine wave `sin(x·7 + phase)` along the body; amplitude
  `0.012 + 0.12·t²` from head to tail, × `(0.7 + 0.5·speed)`. Turning bends the body `bend·x²·1.3`.
  Fins trail behind the sway; pectorals paddle.
- CPU: `phase += dt·(4 + speed·10)`; `bend` eases (rate 6) to `clamp(−turnRate·0.14, ±0.7)`.
- Use the same `fishDeform()` in every pass that draws fish (colour, floor shadow), or shadows slide.

## 4. Behaviour forces (fish boids)

Forces add up; speed is then eased to a target. Calm weights:

- **Separation** inside `sep`: `(sep − d)/sep × 3.5 × 0.75`. **Alignment** and **cohesion** over
  neighbours inside `flock`, × `align` and × `coh`.
- **Wander**: a heading that random-walks at `wander` rad/s, pulling with 0.35.
- **Depth probes**: ahead 1.2 m (weight 1.6) and ±0.6 rad at 0.9 m (1.0). Shallower than `minDepth`:
  push down the floor slope × 2.2. Stranded below `minDepth × 0.65`: head for the pond centre × 3.
- **Home waters**: outside `home.r`, pull back by `min(1.2, (d − r)·0.4)`.
- **Flee**: disturbances within 3.4 m for 1.6 s, force × 7, panic `min(1, s·1.5·shy)`.
- **Pointer / float**: once calm (panic < 0.25), between 0.5 m and `lure`, × 1.3.
- **Food**: calm fish (panic < 0.3) go for the nearest pellet within 9 m (3 m bottom fish), × 2.4, and rise under it.
- **Speed**: cruise 0.44 m/s × species speed (0.55 hungry, 0.32 near the pointer), +80% at night
  for night fish, −45% while rising, + `panic × 1.9`. Eased at rate 1.6; never below 0.08 m/s.
- **Height**: cruise at its own depth with a slow ±0.12 m bob; `rise` lerps up to just under the
  surface for food or an unprompted kiss every `surface` seconds (gives up after 8 s).
- Clamp `dt` to 1/20 s for fish (0.1 s for land animals) so a stalled tab can't fling them.

## 5. Calm behaviour rules (all creatures)

- **Nothing flees forever.** Fish panic decays `× exp(−1.1·dt)`. Land animals use a state machine
  that always ends back in normal life: crabs threat 0.7–1.0 s → run into the water → hide 4–9 s →
  emerge elsewhere; foxes bolt to the nearest bush within 12 m → hide 8–18 s → come out; squirrels
  dash to the nearest trunk and climb; birds fly to a free perch at least 9 m away (tapped), 6 m
  (neighbours) or 5 m (splash), then may move on 8–20 s later; frogs dive, hide 6–18 s and climb back; the heron flies to a shore spot over 8 m away.
- **Startle radii** (tap or splash): fish 3.4 m (fast drags only, speed > 0.6 m/s, strength
  `min(1.6, 0.3 + speed·0.12)`); birds on low perches `1.6 + strength·2.2` m, below 2.5 m height;
  crabs `1.3 + strength·1.5` m; frogs 1.4 m; heron 3.2 m; deer 5 m. Splash strength =
  `min(1, −drop.strength / 0.05)`. Debounce area disturbances (birds 0.25 s, crabs 0.2 s).
- **Tapping one animal**: hit-test with `ray.distanceToPoint(centre) < radius × size`, nearest along
  the ray. A tap goes to one kind only (birds → crabs → foxes → squirrels → frogs → heron → deer)
  and stops the event, so it doesn't also ripple the water or orbit the camera.
- A poked bird's neighbours within 3.5 m scatter too (80% chance, staggered 80–430 ms). Give each
  reaction a sound hook (`onChirp`, `onSplash`, `onGulp`) rather than playing audio inside the creature.
- Day and weather: birds roost on branches at night (> 0.6) and shelter in heavy rain (> 0.55);
  insects fade out at night (> 0.35) or rain (> 0.3); the heron leaves after dark (> 0.65).
- Never let a startle touch the animal the player is steering (`if (i === this.player) return`).

## 6. Riding an animal and the follow camera

- Every rideable kind exposes `player` (index, −1 none), `input: PlayerCmd | null`, `playerPose()`
  → `{ pos, yaw }`, `takeOver(i)` and `letGo()`. On take-over pick the animal nearest the camera
  target; on let-go it returns to its own routine (bird flies to a perch, fox stands, deer leaves).
- `PlayerCmd` is camera-relative: `mx, mz, mag, fwd, up, down, fast, action`. Keys: WASD/arrows,
  Shift run, Space up/jump, C down, E action, Esc leave. Phones: joystick left, ▲ ▼ ✦ buttons right;
  a stick push over 0.92 counts as fast; the hint fades after 5 s.
- Steered fish: speed 0.6 (1.15 fast) × push, eased at rate 3; vertical 0.6 m/s; kept between floor
  + 0.15 and surface − 0.06; always a small forward drift so it has a heading.
- Follow distances (dist m / target lift m / pitch °): fox 5.5/0.9/16, squirrel 3.2/0.35/14,
  deer 7.5/1.6/15, fish 2.4/0.05/4, bird 3.2/0.25/15. While riding: min distance 1.4, ground
  clearance 0.5 (watching: 7 and 1.5). Save the view on take-over and restore it on exit.
- Start yaw: behind the animal if the sight line is clear, else the most open of 16 directions.
- Each frame: target eases at rate 8; every 4th frame ray from target to camera against trunks,
  rocks and structures; if hit, pull in to `hit − 0.5` (min 1.2) fast (rate 8), ease out slowly (1.5);
  if the sight line clears the ground by less than 0.15, lift pitch +25° (max 70); swing behind
  the animal at rate 1.3 only while it moves away (`mag > 0.1`, `fwd > 0.3`) and the user isn't dragging.
- Fishing hooks (game lives in calm-ui-games): `calmWithin(x, z, r)`, `nearestCalm`, `koiAt(i)`
  (mouth at 0.42 × size ahead), `sp.lure`, `sp.bite`, and `player`/`input` for a hooked fish.

## 7. Phones

- Schooling species with count > 3 drop to `round(count × 0.6)` on `pointer: coarse`; the koi keep 18.
- Keep all animation in the vertex shader and per-instance attributes; never rebuild geometry per frame.
- Simple neighbour loops are fine at ≤ 24 per species; don't add spatial grids unless counts grow.

## Checklist before handing over

- [ ] One `InstancedMesh` per species, `MAX` allocated, `count` live, `frustumCulled = false`.
- [ ] New fish species is a `Species` row with Calm-scale values and its own `code` + `seed`.
- [ ] `fishDeform()` (or the animal's own deform) used in every pass that draws it.
- [ ] Every startle has a radius, a decay or timer, and a way back to calm life.
- [ ] Taps hit one creature, stop the event, and fire a sound hook.
- [ ] Rideable animals expose `player`, `input`, `playerPose`, `takeOver`, `letGo`; camera uses the follow rules.
- [ ] Phone counts reduced; tried on a real phone.
