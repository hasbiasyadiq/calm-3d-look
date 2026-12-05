---
name: calm-ui-games
description: The team's standard user interface and mini-game feel for interactive 3D web scenes (Three.js / WebGL), taken from the Calm koi-pond app. Use whenever adding HUD or overlay UI over a 3D scene - toolbars, settings panels (lil-gui), loading screens, a first-visit welcome or onboarding, hints, toasts, tips cards, a journal or collection book, catch, found or result cards - or wiring touch and mouse controls, keyboard shortcuts, full screen, background music start, or a calm casual mini-game (fishing, feeding, collecting, finding). Covers design tokens, component CSS, mobile layout rules, input rules, audio unlock and the calm game loop, so every scene the team ships looks and plays the same way.
---

# Calm UI and mini-games

The house style is **calm, compact, never dominating the scene**. The 3D world is the main thing;
the UI is a few soft ivory pills and cards on frosted glass, forest-green accents, a serif for
names and titles, a system sans for everything else. Panels start closed on phones, hints fade on
their own, full screen hides everything. Games can't be lost: they slow you down, never punish.

Copy-ready CSS for every component is in [references/ui.css](references/ui.css). A TypeScript
skeleton of the calm game state machine and its pill HUD is in
[references/calm-game.ts](references/calm-game.ts); the first-visit welcome and one-time hints are in
[references/welcome.ts](references/welcome.ts). Read the file you need before writing code;
don't re-derive values. Scene look and quality levels live in `calm-3d-look`; fish species data
(name, blurb, swatch, bite weight) in `calm-creatures`; water ripples/drops in `calm-water`.

## 1. Design tokens

| Token | Value | Use |
|---|---|---|
| `--forest` / `--forest-2` | `#0f5132` / `#1d6b45` | accent, pressed buttons, values, slider fill |
| `--mint` | `#b7d9c1` | focus rings |
| `--ivory` / `--card` | `#faf9f4` / `#fdfcf8` | surfaces, text on forest |
| `--stone` / `--track` | `#d6d3c8` / `#e6e4dc` | scrollbars, slider tracks |
| `--ink` / `--ink-soft` | `#26332b` / `#5d6b62` | text / secondary text |
| primary button | `linear-gradient(180deg, #2f7a43, #1d6038)` | action and card buttons |
| alert button | `linear-gradient(180deg, #e0663a, #c2491f)` | "act now" (a bite) |
| warm paper | `linear-gradient(165deg, rgba(252,248,238,.97), rgba(243,235,216,.96))`, border `rgba(196,172,124,.38)` | settings panel, result card |
| `--serif` | Iowan Old Style, Palatino, Georgia | titles, clock, card names |
| `--sans` | -apple-system, SF Pro Text, Segoe UI, system-ui | all UI text |
| `--mono` | SF Mono, ui-monospace, Menlo | numbers, readouts |

- **Glass surface:** `rgba(250, 249, 244, 0.92)` + `backdrop-filter: blur(12px)` (8-16 px by size),
  1 px border `rgba(15, 81, 50, 0.08)`, shadow tinted forest: `0 12px 28px -14px rgba(15,81,50,.5)`
  plus `0 1px 0 #fff inset`.
- **Radii:** pills `999px`; cards 16 px; result card 22 px; settings panel 26 px (22 on phones).
- **Text sizes:** UI 12.5-14 px; small caps labels 9.5-10.5 px, letter-spacing 0.18-0.24em; card
  title 24 px serif.
- **Icons:** one line family on a 24-unit grid, stroke 1.8, round caps and joins, `currentColor`
  (forest, ivory when pressed). Icon-only buttons put the name in `title` and `aria-label`.

## 2. Component recipes (classes in references/ui.css)

1. **Toolbar** (`.hud-group`, top-left): one glass pill of 32 px icon buttons, 3 px padding, 2 px
   gap; pressed = forest fill. A chevron after a hairline folds it to one button; the folded state is
   remembered in `localStorage` (wrapped in try/catch).
2. **Settings button** (`.settings-btn`, top-right, 40 px round). The panel opens just under it
   (top + 50 px). Shortcut **G**. `aria-pressed` follows the panel.
3. **Settings panel** (lil-gui restyled as `.calm-panel`, 320 px): no title bar, a top card with
   segmented controls (quality etc.), a small diamond divider, then section rows - each with a
   coloured icon, the name, and a small **painted picture** on the right (see `decoratePanel` in
   Calm's `panelDecor.ts`). The pictures are art, not code: one transparent illustration per row,
   painted as one sheet in the row order, cut apart, trimmed, 120 px tall, saved as WebP (about
   20 KB each; PNG is 2-3x heavier), shown `contain`, right-aligned, faded in from the left by a
   mask. Sliders: 6 px track, forest fill, 18 px white knob. Booleans: 40x23 switches.
   Segmented: one shared track, only the chosen option is a forest pill.
   - **One important on/off gets a labelled switch**, not a button (Calm: sound, first row of
     Sound): an icon that shows the state (speaker / speaker with a cross), the state in words
     ("Sound on"), the shortcut in a small key chip. The switch, the HUD button and the shortcut
     all change the same state, and each repaints all three.
4. **Hint** (`#hint.hud`, bottom centre above the timeline): one short line, driven by the
   one-time hints (section 2b). It is **hidden at load**: nothing sits over the first view.
   **Toast** (`#toast.hud`, top centre): one line, shown 2600 ms, fades over 1.2 s.
5. **Tips card** (`.keys-card`, from a 40 px `?` button bottom-left): two columns - gestures
   (Touch or Mouse) and keys with `<kbd>` chips. Shortcut **?**, closes on Esc or an outside tap.
6. **Game pill HUD** (`.game-ui`, bottom centre, 60 px above the safe bottom): one slim pill:
   round stop (x) - status text (+ progress bar / small count) - one big action button (min 84 px
   wide, 38 px tall). Hides itself when it has nothing to say and no button. **While a game runs
   on a wide screen** the timeline folds (without saving that as the visitor's choice) and moves to
   the bottom-right corner, and the pill drops into the bottom row between it and the round
   buttons, all three sharing one bottom edge and one height (54 px). Below 1000 px the pill stays
   raised; phones keep their joined bottom bar. Stopping the game puts the timeline back as it was.
7. **Result card** (`.game-card`, centred at 30% height, max 300 px): warm paper, a swatch, a
   serif title, a one-line subtitle (size and a short description), one button. A small
   "First catch" tag when it is the first of its kind. While the card is up it is the whole UI:
   the pill HUD hides.
8. **Loading screen**: plain HTML/CSS in `index.html` so it paints before the 3D engine loads. Art
   tile, serif title, small caps tagline, 3 px progress bar with a caption per step ("Filling the
   pond...", "Growing the trees..."), then an **Enter** button that breathes. Fades out over 1.1 s.
   On a **first visit** the welcome (2b) goes between the tagline and Enter.
9. **Journal / book** (a scene with things to keep: moments, photos, notes, a collection): a
   warm-paper sheet with serif **tabs** on one soft track - a 16 px icon before each name and a
   count after it ("Album · 14", "Insects · 2/28"); one white pill glides between tabs and the
   chosen tab's icon turns forest. Narrow screens scroll the tabs and keep the chosen one in view.
   New entries are a small count on the book button, not a toast.

## 2b. First visit: the welcome and one-time hints (references/welcome.ts)

Never a multi-page tour or a slideshow before the scene. Two parts:

- **On the loading screen, first visit only** (a `localStorage` flag): one unhurried sentence in
  the serif italic, then **one small frosted card of 2-3 rows**, then Enter. Calm's line:
  *"Nothing here needs you to hurry. Breathe out, and let the water hold the rest."* Each row is
  an icon + one-word name on the left and a compact segmented control on the right, 2-4 options
  of 1-2 words (full names in `title`). Calm: **Music** Golden / Yubari / Ambient / Off, **Time**
  Day passes / My clock. Every option has a sensible default already chosen and applies at once,
  so Enter works without touching anything. Keep comfort settings (less motion, larger text) in
  Settings, not here: the welcome is a greeting, not a form. Enter/Space on a focused chip picks
  it and must not also enter the scene.
- **Inside the scene, one hint at a time** (`Guide`): nothing on arrival. Each hint shows only
  when it is useful, leaves as soon as the visitor does the thing (or after 10-16 s for hints you
  only read), never comes back, and waits while the visitor is busy (a game, a card, the journal,
  playing as an animal, full screen). 2.5 s between hints. Calm's order: *feed* ("Tap the water
  to feed the koi", only if they still haven't after 25 s) -> *look* ("Drag the land to look
  around · scroll to zoom") -> *journal* (when the book first lights up) -> *fish* (when the rod
  is within 24 m and on screen) -> *help* (the ? button, after about 50 s). A visitor who does
  something before its hint calls `guide.did(id)` and the hint never shows.
- **"Show the welcome again"** at the foot of the tips card opens the same choices in a light
  card over the scene and restarts the hints. Returning visitors otherwise see the plain loader.

## 3. Phone and small-screen rules (`max-width: 600px` or `pointer: coarse`)

- Every fixed element uses `max(16px, env(safe-area-inset-*))`; viewport has `viewport-fit=cover`,
  `user-scalable=no`; canvas has `touch-action: none`.
- Settings panel **starts closed** on phones (and below 700 px wide); 286 px wide and **centred**.
- Timeline 340 px (from 440), tips button 36 px and lifted above it, keys card one column.
- Hints stay one short line; on phones say "pinch to zoom" where desktop says "scroll to zoom".
- The welcome card is `min(360px, 100%)`; below 400 px the chips tighten (8 px side padding) so
  every row stays on one line. Short screens (< 760 px tall) shrink the loader art; < 560 px hide it.
- On-screen help in a sub-mode (e.g. playing as an animal) **fades after 5 s** on touch screens.
- A tap or click **outside the settings panel closes it** (capture-phase `pointerdown`).

## 4. Input rules

- Default mode is **camera**: one-finger/left drag orbits. A second **ripple** mode makes drags
  on water interact. In both modes a **quick tap still acts** (feeds the koi): tap = moved < 6 px and
  < 350 ms (ripple mode: < 8 px, < 400 ms). Toggle with the toolbar or **C**.
- Two fingers: pinch zooms (spread change > 40 px wins), swipe together pans (> 30 px; halve each
  finger's delta). Mouse: right/middle drag pans, wheel zooms, context menu off.
- Tappable 3D things (a rod, a bird) are hit-tested on `pointerdown` in capture phase and stop the
  event so they don't also orbit; show a `pointer` cursor on hover.
- UI elements stop `pointerdown`, `wheel` and `contextmenu` from reaching the canvas.
- Keys (single letters, ignored inside inputs): C camera, T tour, N day/night, S season, R rain,
  M sound, F full screen, G settings, ? tips, Esc closes/leaves. Games: Space = the action, Esc = stop.
- **Full screen** adds `body.fs-clean`: every panel, bar and hint hides; a toast says "Press F or
  Esc to exit full screen"; the settings button stays at **20% opacity** (full on hover/focus/open).

## 5. Audio start rules

- Sound is **on by default** every visit (a mute lasts for this visit only).
- Download the default music **during loading** with progress in the bar ("Tuning the music... 42%");
  give up waiting after 25 s and stream instead.
- Build the audio graph before the Enter tap; the **Enter tap itself starts the music**. Phones
  only count a tap when the finger lifts, so listen on `pointerdown, pointerup, touchend, click,
  keydown` (capture) and keep calling `unlock()` until it reports everything is playing.
- Fades: master in 0.8 s / out 0.15 s; music track in with time constant 1.2 s. Suspend when the
  tab is hidden. One speaker icon button toggles; shortcut M.

## 6. The calm game loop

Pattern (Calm's fishing; skeleton in references/calm-game.ts):
`ready -> cast -> wait (nibbles) -> bite -> reel (hold) -> landed card -> release -> retrieve -> ready`.

- **Start** by tapping the object in the world; the camera glides to a clear seat and the settings
  panel closes. **Stop** with the x or Esc; the camera glides back.
- **Tap the world to aim**: in `ready` (or while waiting) a tap on the water casts there; if out of
  reach or too shallow, the nearest valid spot is used (Calm: 2.2-12 m from the tip, rings out
  0.25-3 m). The button casts to a random good spot.
- **Waiting is short and readable:** 1-3 nibbles (small dips) before the bite, 0.7-1.5 s apart,
  once a fish has been near for 0.8 s. After 18 s, a reassuring line ("A koi is coming...").
- **Bite:** the button turns orange and pulses; 1.6 s to tap. Missing it is not a loss: "It
  slipped off", the float comes back, you cast again.
- **Reel by holding.** Holding pulls it in; letting go lets it swim about but **it never gets
  away and the line never breaks**. Now and then it "fights" even while you hold (it only swims
  across). The progress bar fills by distance covered. Reel icon states: `slack` (still),
  `pull` (spins, bar shimmers), `fight` (strains, button shakes, brown).
- **Landed:** show the card, count kinds found ("3 caught - 2 of 6 kinds"). **Release** with
  one button; the fish swims off and rejoins the world.

**Message tone:** 2-5 words, present tense, friendly, no scores or failure words. Calm's lines:
"Cast, or tap the water" - "Casting..." - "Watch the float..." - "A nibble..." - "A bite! Hook it" -
"Hold to reel in" - "Reeling in..." - "It's pulling, hold on" - "Off it goes" - "It slipped off".
Button labels: Cast / Wait / Hook! / Reel / Reeling; card button "Let it go". Toasts are the same:
"Seeds scattered - the birds are coming", "Frame rate low - switched to low quality".

The same loop fits feeding or collecting: *ready -> act at a tapped spot -> short wait with small
signs -> one clear moment to tap -> gentle hold/progress -> a card about what you found -> let go*.

### Collecting: spot it, tap it (Calm's insects)

No mode and no button: rare things simply appear in the world now and then, and a tap writes them
into the book. (How they are drawn and placed is in `calm-creatures`, section 8.)

- **Spot:** a faint twinkle gives each one away. Tap it (a generous hit radius: the larger of 0.9 x
  its size and 3.2% of its distance, within 40 m), or as an animal walk up to it.
- **Found card** (`.found-card`, top centre, a small engraved plate): the picture, a kicker ("New
  to your collection" / "Seen again · 3 times"), the name in serif italic, a meta line ("No. 8 ·
  Rare · 2 of 28 found"). Tap the card to open its page in the journal. It leaves on its own.
- **The book page:** numbered plates in groups (beetles, butterflies...), each with its picture,
  name and when to look ("Summer nights"). **One not found yet is its own silhouette** (the same
  picture, `brightness(0)`, 14% opacity), so the page shows what is still out there. A line at the
  top says how many could be about right now ("6 you haven't found may be out right now").
- **Pace:** a check every 8-18 s, at most 3 out at once, each stays 2.5-5 minutes. Rarity weights
  1 / 0.45 / 0.2 (uncommon / rare / very rare), x1.5 for kinds not yet found; a check finds
  something with chance `min(0.85, 0.35 + 0.12 x total weight)`.

## 7. Accessibility and motion

- `@media (prefers-reduced-motion: reduce)`: loading-screen animations off; game loop animations
  (reel spin, strain, shake, shimmer) slowed to 2 s.
- Buttons are real `<button type="button">` with `aria-label`; toggles use `aria-pressed`, folds
  `aria-expanded`; the loader is `role="status" aria-live="polite"`; Enter/Space also step in.
- Focus rings use mint (`0 0 0 2-3px var(--mint)`), never removed without a replacement.

## 8. Speed readout (dev aid)

Settings -> Post -> "show speed (fps)" shows a small mono readout under the toolbar (fps, level,
resolution), remembered in `localStorage`. "Run speed test (~50 s)" closes the panel, switches one
feature off at a time, then shows a centred report card with a close button. See `calm-3d-look`.

## Checklist before handing over

- [ ] Tokens, fonts and component CSS from references/ui.css; no new colours or radii.
- [ ] Toolbar top-left, settings top-right, tips bottom-left, hint/game HUD bottom centre, toast top;
      during a game on wide screens the timeline folds into the bottom-right corner.
- [ ] First visit: a line and 2-3 rows of choices on the loader, defaults chosen; no text over the
      first view; one-time hints only when useful; "Show the welcome again" in the tips card.
- [ ] Phone rules: safe areas, panel closed and centred, outside tap closes it, short hint.
- [ ] Camera mode default, tap still acts; pinch/two-finger pan; shortcuts listed in the tips card.
- [ ] Full screen hides UI, settings button at 20%.
- [ ] Music preloaded in the loader, starts on the Enter tap, on by default, unlock retried on phones.
- [ ] Any game: can't lose, tap-to-aim, one action button, short messages, card replaces HUD.
- [ ] Reduced motion respected; every icon button has a label.
