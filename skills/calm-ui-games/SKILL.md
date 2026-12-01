---
name: calm-ui-games
description: The team's standard user interface and mini-game feel for interactive 3D web scenes (Three.js / WebGL), taken from the Calm koi-pond app. Use whenever adding HUD or overlay UI over a 3D scene - toolbars, settings panels (lil-gui), loading screens, hints, toasts, tips cards, catch or result cards - or wiring touch and mouse controls, keyboard shortcuts, full screen, background music start, or a calm casual mini-game (fishing, feeding, collecting, finding). Covers design tokens, component CSS, mobile layout rules, input rules, audio unlock and the calm game loop, so every scene the team ships looks and plays the same way.
---

# Calm UI and mini-games

The house style is **calm, compact, never dominating the scene**. The 3D world is the main thing;
the UI is a few soft ivory pills and cards on frosted glass, forest-green accents, a serif for
names and titles, a system sans for everything else. Panels start closed on phones, hints fade on
their own, full screen hides everything. Games can't be lost: they slow you down, never punish.

Copy-ready CSS for every component is in [references/ui.css](references/ui.css). A TypeScript
skeleton of the calm game state machine and its pill HUD is in
[references/calm-game.ts](references/calm-game.ts). Read the file you need before writing code;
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
   coloured icon, the name, and a faint watercolour vignette on the right (see `decoratePanel` in
   Calm's `panelDecor.ts`). Sliders: 6 px track, forest fill, 18 px white knob. Booleans: 40x23
   switches. Segmented: one shared track, only the chosen option is a forest pill.
4. **Hint** (`#hint.hud`, bottom centre above the timeline): one short line. **Toast**
   (`#toast.hud`, top centre): one line, shown 2600 ms, fades over 1.2 s.
5. **Tips card** (`.keys-card`, from a 40 px `?` button bottom-left): two columns - gestures
   (Touch or Mouse) and keys with `<kbd>` chips. Shortcut **?**, closes on Esc or an outside tap.
6. **Game pill HUD** (`.game-ui`, bottom centre, 60 px above the safe bottom): one slim pill:
   round stop (x) - status text (+ progress bar / small count) - one big action button (min 84 px
   wide, 38 px tall). Hides itself when it has nothing to say and no button.
7. **Result card** (`.game-card`, centred at 30% height, max 300 px): warm paper, a swatch, a
   serif title, a one-line subtitle (size and a short description), one button. A small
   "First catch" tag when it is the first of its kind. While the card is up it is the whole UI:
   the pill HUD hides.
8. **Loading screen**: plain HTML/CSS in `index.html` so it paints before the 3D engine loads. Art
   tile, serif title, small caps tagline, 3 px progress bar with a caption per step ("Filling the
   pond...", "Growing the trees..."), then an **Enter** button that breathes. Fades out over 1.1 s.

## 3. Phone and small-screen rules (`max-width: 600px` or `pointer: coarse`)

- Every fixed element uses `max(16px, env(safe-area-inset-*))`; viewport has `viewport-fit=cover`,
  `user-scalable=no`; canvas has `touch-action: none`.
- Settings panel **starts closed** on phones (and below 700 px wide); 286 px wide and **centred**.
- Timeline 340 px (from 440), tips button 36 px and lifted above it, keys card one column.
- Hint is one short line ("Tap the water to feed the koi"); the desktop one adds "? shortcuts".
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
- [ ] Toolbar top-left, settings top-right, tips bottom-left, hint/game HUD bottom centre, toast top.
- [ ] Phone rules: safe areas, panel closed and centred, outside tap closes it, short hint.
- [ ] Camera mode default, tap still acts; pinch/two-finger pan; shortcuts listed in the tips card.
- [ ] Full screen hides UI, settings button at 20%.
- [ ] Music preloaded in the loader, starts on the Enter tap, on by default, unlock retried on phones.
- [ ] Any game: can't lose, tap-to-aim, one action button, short messages, card replaces HUD.
- [ ] Reduced motion respected; every icon button has a label.
