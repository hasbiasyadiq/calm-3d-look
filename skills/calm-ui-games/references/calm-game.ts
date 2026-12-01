// Calm game skeleton: the state machine and pill HUD behind Calm's fishing (src/fishing.ts),
// with the scene-specific parts (rod, float, line, fish steering) left as hooks.
// Loop: ready -> cast -> wait (nibbles) -> bite -> reel (hold) -> landed card -> release -> retrieve -> ready.
// Rules: tap the world to aim, one action button (or Space), short messages, it can't be lost.
// CSS: references/ui.css (.game-ui, .game-card). Timings are Calm's; keep them unless a scene needs otherwise.
import * as THREE from 'three';

type Phase = 'idle' | 'ready' | 'cast' | 'wait' | 'bite' | 'reel' | 'landed' | 'release' | 'retrieve';

/** Calm's timings (seconds) and distances (metres). */
export const CALM_GAME = {
  castTime: 1.0,          // flight of the float
  castArc: 1.6,           // height of the arc
  aimMin: 2.2, aimMax: 12,// reach from the rod tip; a tap outside is pulled in along the line
  aimSearch: 3,           // look up to 3 m (in 0.25 m rings) for a valid spot near the tap
  nearBeforeNibble: 0.8,  // a fish must be near the float this long
  nibbles: [1, 3],        // small dips before the real bite
  nibbleGap: [0.7, 1.5],
  reassureAfter: 18,      // "A koi is coming…"
  biteWindow: 1.6,        // then "It slipped off" and back to ready (not a loss)
  landDistance: 0.9,      // reel ends when the catch is this close
  releaseTime: 1.4,
  retrieveTime: 0.7,
};

/** Lines and labels: 2–5 words, friendly, present tense, no scores or failure words. */
export const SAY = {
  ready: 'Cast, or tap the water', cast: 'Casting…', wait: 'Watch the float…', nibble: 'A nibble…',
  reassure: 'A koi is coming…', bite: 'A bite! Hook it', reel: 'Hold to reel in', pull: 'Reeling in…',
  fight: 'It’s pulling, hold on', release: 'Off it goes', missed: 'It slipped off',
};
const LABEL: Partial<Record<Phase, string>> = { ready: 'Cast', cast: 'Cast', wait: 'Wait', bite: 'Hook!', reel: 'Reel' };

export interface Catch { kind: string; title: string; sub: string; swatch: string }

/** What the scene supplies. Fish species data (name, about, swatch, bite weight) comes from calm-creatures. */
export interface CalmGameHooks {
  /** a valid target spot (deep enough water, etc.) */
  canAim: (x: number, z: number) => boolean;
  /** world position of the rod tip / the thing that throws */
  origin: () => THREE.Vector3;
  /** a fish near the target, or null; called every frame while waiting */
  candidateNear: (target: THREE.Vector3) => { id: number; kind: string } | null;
  /** steer the hooked fish: toward = true while the player holds and it isn't fighting */
  steer: (id: number, mode: 'pull' | 'fight' | 'slack' | 'rest' | 'away', dt: number) => void;
  /** distance from the hooked fish to the landing spot */
  distanceToLanding: (id: number) => number;
  describe: (id: number) => Catch;
  /** small water touches: splash on landing, nibble dips, hook, release (see calm-water) */
  splash: (p: THREE.Vector3, strength: number) => void;
  totalKinds: number;
  onStart: () => void;   // close the settings panel, stop any tour, glide the camera to a clear seat
  onStop: () => void;    // glide the camera back
}

export class CalmGame {
  active = false;
  /** where calm fish are drawn while the float waits (feed this to the school) */
  attractor: THREE.Vector2 | null = null;
  caught = 0;
  private kinds = new Set<string>();
  private phase: Phase = 'idle';
  private t = 0;
  private target = new THREE.Vector3();
  private hooked = -1;
  private holding = false;
  private startDist = 1;
  private nearFor = 0;
  private nibblesLeft = 0;
  private nextNibble = 0;
  private reassured = false;
  private reelState: '' | 'slack' | 'pull' | 'fight' = '';
  private wobble = 0;
  private rand = Math.random;

  private ui: HTMLElement; private msg: HTMLElement; private bar: HTMLElement; private count: HTMLElement;
  private act: HTMLButtonElement; private label: HTMLElement; private card: HTMLElement;

  constructor(private hooks: CalmGameHooks) {
    this.ui = document.createElement('div');
    this.ui.className = 'game-ui';
    this.ui.innerHTML = `
      <div class="game-panel">
        <button type="button" class="game-exit" aria-label="Stop" title="Stop"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
        <div class="game-msg"><span class="game-text"></span><span class="game-bar"><i></i></span><span class="game-count"></span></div>
        <button type="button" class="game-act"><svg class="game-reel" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/>
          <circle cx="12" cy="12" r="2.3" fill="currentColor"/>
          <path d="M12 12 18.2 5.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
        </svg><span class="game-label">Cast</span></button>
      </div>`;
    this.card = document.createElement('div');
    this.card.className = 'game-card';
    this.card.innerHTML = `<div class="gc-swatch"></div><div class="gc-title"></div><div class="gc-sub"></div><button type="button" class="gc-go">Let it go</button>`;
    document.body.append(this.ui, this.card);
    const q = (s: string) => this.ui.querySelector(s) as HTMLElement;
    this.msg = q('.game-text'); this.bar = q('.game-bar'); this.count = q('.game-count'); this.label = q('.game-label');
    this.act = q('.game-act') as HTMLButtonElement;

    // the HUD never lets taps fall through to the 3D canvas (no orbit, no ripple)
    for (const el of [this.ui, this.card]) for (const ev of ['pointerdown', 'wheel', 'contextmenu']) el.addEventListener(ev, e => e.stopPropagation());
    q('.game-exit').addEventListener('click', () => this.stop());
    this.card.querySelector('.gc-go')!.addEventListener('click', () => this.release());
    // pointerdown (not click) so holding works on touch; any lift ends the hold
    this.act.addEventListener('pointerdown', e => { e.preventDefault(); this.press(); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) this.act.addEventListener(ev, () => { this.holding = false; });
    addEventListener('keydown', e => {
      if (!this.active) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.stop(); }
      else if (e.key === ' ' && !e.repeat) { e.preventDefault(); e.stopImmediatePropagation(); this.press(); }
    }, { capture: true });
    addEventListener('keyup', e => { if (e.key === ' ') this.holding = false; });
  }

  /** Call when the player taps the game's object in the world (hit-test on pointerdown, capture phase). */
  start() {
    if (this.active) return;
    this.active = true; this.caught = 0; this.hooked = -1;
    document.body.classList.add('playing');           // hides the scene hint
    this.ui.classList.add('show');
    this.setPhase('ready');
    this.hooks.onStart();
  }

  stop() {
    if (!this.active) return;
    this.active = false; this.attractor = null; this.holding = false; this.hooked = -1;
    this.card.classList.remove('show'); this.ui.classList.remove('show');
    document.body.classList.remove('playing');
    this.setPhase('retrieve');
    this.hooks.onStop();
  }

  /** Route the scene's "tap on water" here first; returns true if the game used it. */
  tapWorld(p: THREE.Vector3) {
    if (!this.active) return false;
    if (this.phase === 'ready' || this.phase === 'wait') { this.attractor = null; this.cast(this.aimNear(p)); }
    else if (this.phase === 'bite') this.hook();
    return true;
  }

  private press() {
    if (this.phase === 'ready') this.cast();
    else if (this.phase === 'bite') this.hook();
    else if (this.phase === 'reel') this.holding = true;
  }

  /** The tapped spot if it works; else pulled into reach, then the nearest valid spot (nearer the origin wins). */
  private aimNear(p: THREE.Vector3) {
    const o = this.hooks.origin(), C = CALM_GAME;
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz) || 1e-3, dc = THREE.MathUtils.clamp(d, C.aimMin, C.aimMax);
    const x = o.x + (dx / d) * dc, z = o.z + (dz / d) * dc;
    const fits = (qx: number, qz: number) => { const r = Math.hypot(qx - o.x, qz - o.z); return r >= C.aimMin && r <= C.aimMax && this.hooks.canAim(qx, qz); };
    if (fits(x, z)) return new THREE.Vector3(x, 0, z);
    for (let r = 0.25; r <= C.aimSearch; r += 0.25) {
      const n = Math.max(8, Math.round(r * 14));
      let best: THREE.Vector3 | null = null, bestD = Infinity;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r;
        const od = Math.hypot(qx - o.x, qz - o.z);
        if (fits(qx, qz) && od < bestD) { bestD = od; best = new THREE.Vector3(qx, 0, qz); }
      }
      if (best) return best;
    }
    return undefined;
  }

  private cast(to?: THREE.Vector3) {
    if (to) this.target.copy(to);
    else {
      // the button: a random good spot out in front (Calm: 3.5–8 m, within ±0.45 rad of the rod)
      const o = this.hooks.origin();
      for (let k = 0; k < 40; k++) {
        const a = (this.rand() - 0.5) * 0.9, d = 3.5 + this.rand() * 4.5;
        const x = o.x + Math.sin(a) * d, z = o.z + Math.cos(a) * d;
        if (this.hooks.canAim(x, z)) { this.target.set(x, 0, z); break; }
      }
    }
    this.setPhase('cast');
  }

  private hook() {
    if (this.phase !== 'bite' || this.hooked < 0) return;
    this.startDist = Math.max(1, this.hooks.distanceToLanding(this.hooked));
    this.hooks.splash(this.target, 0.5);
    this.setPhase('reel');
  }

  private release() {
    if (this.phase !== 'landed') return;
    this.card.classList.remove('show');
    this.caught++;
    this.hooks.splash(this.target, 0.7);
    this.setPhase('release');
  }

  private setPhase(p: Phase) {
    this.phase = p; this.t = 0; this.holding = false; this.reelState = '';
    this.ui.classList.toggle('reeling', p === 'reel');
    this.ui.classList.remove('pull', 'fight');
    this.ui.classList.toggle('caught', p === 'landed');          // the card is the whole UI
    this.act.classList.toggle('pulse', p === 'bite');
    this.act.hidden = p === 'landed' || p === 'release';
    this.act.disabled = p === 'cast' || p === 'wait' || p === 'retrieve';
    if (LABEL[p]) this.label.textContent = LABEL[p]!;
    this.count.textContent = this.caught ? `${this.caught} caught · ${this.kinds.size} of ${this.hooks.totalKinds} kinds` : '';
    const text: Partial<Record<Phase, string>> = { ready: SAY.ready, cast: SAY.cast, wait: SAY.wait, bite: SAY.bite, reel: SAY.reel, release: SAY.release };
    this.msg.textContent = text[p] ?? '';
    if (p === 'wait') {
      this.reassured = false; this.nearFor = 0; this.nextNibble = 0;
      this.nibblesLeft = CALM_GAME.nibbles[0] + Math.floor(this.rand() * CALM_GAME.nibbles[1]);
    }
  }

  private showCard() {
    const c = this.hooks.describe(this.hooked);
    this.card.classList.toggle('first', !this.kinds.has(c.kind));
    this.kinds.add(c.kind);
    (this.card.querySelector('.gc-swatch') as HTMLElement).dataset.kind = c.swatch;
    (this.card.querySelector('.gc-title') as HTMLElement).textContent = c.title;   // e.g. "A Kohaku koi"
    (this.card.querySelector('.gc-sub') as HTMLElement).textContent = c.sub;       // e.g. "62 cm · red and white"
    this.card.classList.add('show');
  }

  update(dt: number, time: number) {
    dt = Math.min(dt, 0.1);
    this.t += dt;
    const C = CALM_GAME;
    switch (this.phase) {
      case 'retrieve': if (this.t >= C.retrieveTime) this.setPhase(this.active ? 'ready' : 'idle'); break;
      case 'cast':
        // animate the throw here: lerp origin -> target, y + sin(k·π)·castArc
        if (this.t >= C.castTime) {
          this.hooks.splash(this.target, 0.45);
          this.attractor = new THREE.Vector2(this.target.x, this.target.z);
          this.setPhase('wait');
        }
        break;
      case 'wait': {
        const near = this.hooks.candidateNear(this.target);
        this.nearFor = near ? this.nearFor + dt : Math.max(0, this.nearFor - dt);
        if (this.t > C.reassureAfter && !this.reassured) { this.msg.textContent = SAY.reassure; this.reassured = true; }
        if (near && this.nearFor > C.nearBeforeNibble && time > this.nextNibble) {
          if (this.nibblesLeft > 0) {
            this.nibblesLeft--;
            this.hooks.splash(this.target, 0.1);                    // a small dip of the float
            this.nextNibble = time + C.nibbleGap[0] + this.rand() * (C.nibbleGap[1] - C.nibbleGap[0]);
            this.msg.textContent = SAY.nibble;
          } else {
            this.hooked = near.id;
            this.hooks.splash(this.target, 0.35);                   // the float goes under
            this.setPhase('bite');
          }
        }
        break;
      }
      case 'bite':
        if (this.t > C.biteWindow) {                                // too slow: no penalty, just try again
          this.hooked = -1; this.attractor = null;
          this.setPhase('retrieve');
          this.msg.textContent = SAY.missed;
        }
        break;
      case 'reel': {
        this.attractor = null;
        this.wobble += (this.rand() - 0.5) * dt * 4;
        // now and then it struggles even while you hold: it swims across, never backs off or escapes
        const struggle = Math.sin(time * 0.9 + this.wobble) < -0.8;
        const st = !this.holding ? 'slack' : struggle ? 'fight' : 'pull';
        this.hooks.steer(this.hooked, st, dt);
        if (st !== this.reelState) {                                // the HUD only changes when the reel does
          this.reelState = st;
          this.ui.classList.toggle('pull', st === 'pull');
          this.ui.classList.toggle('fight', st === 'fight');
          this.msg.textContent = st === 'pull' ? SAY.pull : st === 'fight' ? SAY.fight : SAY.reel;
          this.label.textContent = st === 'slack' ? 'Reel' : 'Reeling';
        }
        const dist = this.hooks.distanceToLanding(this.hooked);
        (this.bar.firstElementChild as HTMLElement).style.width = `${Math.round(THREE.MathUtils.clamp(1 - dist / this.startDist, 0, 1) * 100)}%`;
        if (dist < C.landDistance) { this.setPhase('landed'); this.showCard(); }
        break;
      }
      case 'landed': this.hooks.steer(this.hooked, 'rest', dt); break;   // it rests by the landing while you look
      case 'release':
        this.hooks.steer(this.hooked, 'away', dt);
        if (this.t >= C.releaseTime) { this.hooked = -1; this.setPhase('retrieve'); }
        break;
    }
  }
}
