// Calm welcome: a first-visit setup on the loading screen, a replay card, and one-time hints.
// Taken from Calm's welcome.ts; the app-specific choices (music, time of day) are passed in as rows.
// CSS: the "welcome" section of ui.css.
//
// Use:
//   const rows: ChoiceRow[] = [
//     { icon: ICON.music, label: 'Music', options: [{ id: 'golden', text: 'Golden' }, { id: 'off', text: 'Off' }],
//       selected: () => [sound.enabled ? music : 'off'], pick: id => setMusic(id) },
//     { icon: ICON.sun, label: 'Time', options: [{ id: 'pass', text: 'Day passes' }, { id: 'clock', text: 'My clock' }],
//       selected: () => [clock ? 'clock' : 'pass'], pick: id => setClock(id === 'clock') },
//   ];
//   if (firstVisit) addToLoader(choicePanel(rows), WELCOME_LINE);
//   const guide = new Guide(steps, document.getElementById('hint')!, () => (keepHints ? 2.5 : 1));
//   onEnter(() => { markWelcomed(); guide.start(); });
//   every frame: guide.update(dt);   when the visitor does a thing: guide.did('feed');
//   "Show the welcome again" in the tips card: openWelcomeCard(choicePanel(rows), WELCOME_LINE, () => guide.reset());

const SEEN_KEY = 'calm.welcomed';
const HINTS_KEY = 'calm.hints';

export const firstVisit = (() => { try { return !localStorage.getItem(SEEN_KEY); } catch { return false; } })();
export function markWelcomed() { try { localStorage.setItem(SEEN_KEY, '1'); } catch { /* private mode */ } }

/** One unhurried sentence, in the serif italic. Calm's: */
export const WELCOME_LINE = 'Nothing here needs you to hurry.<br>Breathe out, and let the water hold the rest.';

// ---------------------------------------------------------------- the choices

export interface ChoiceRow {
  /** a 16 px line icon (svg markup) */
  icon: string;
  /** one word: Music, Time */
  label: string;
  /** 2-4 short options, 1-2 words each; put the full name in `title` */
  options: { id: string; text: string; title?: string }[];
  selected(): string[];
  /** applies at once (the scene behind changes live) */
  pick(id: string): void;
}

/** The choices as one small card: a row each, the name on the left, a segmented control on the right. */
export function choicePanel(rows: ChoiceRow[]): HTMLElement {
  const el = document.createElement('div');
  el.className = 'welcome-setup';
  el.innerHTML = rows.map((r, i) => `
    <div class="ws-row" role="group" aria-labelledby="ws-l${i}">
      <span class="ws-label" id="ws-l${i}">${r.icon}${r.label}</span>
      <div class="ws-seg">${r.options.map(o =>
        `<button type="button" class="ws-chip" data-row="${i}" data-id="${o.id}"${o.title ? ` title="${o.title}"` : ''}>${o.text}</button>`).join('')}</div>
    </div>`).join('');
  const sync = () => el.querySelectorAll<HTMLButtonElement>('.ws-chip').forEach(b => {
    const on = rows[+b.dataset.row!].selected().includes(b.dataset.id!);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.ws-chip');
    if (!b) return;
    rows[+b.dataset.row!].pick(b.dataset.id!);
    sync();
  });
  sync();
  return el;
}

/** First visit: the line and the choices go on the loading screen, just above Enter.
 *  The loader's own Enter/Space key handler must ignore keys from inside `.welcome-setup`
 *  (Enter on a focused chip picks it; it must not also enter the scene). */
export function addToLoader(panel: HTMLElement, line: string) {
  const root = document.getElementById('loader');
  const enter = document.getElementById('ld-enter');
  if (!root || !enter) return;
  root.classList.add('setup');
  const p = document.createElement('p');
  p.className = 'ws-line';
  p.innerHTML = line;
  enter.before(p, panel);
}

/** The same choices in a light card over the scene ("Show the welcome again", from the tips card). */
export function openWelcomeCard(panel: HTMLElement, line: string, onClose: () => void, title = 'Welcome to the pond') {
  const card = document.createElement('div');
  card.className = 'welcome-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  card.setAttribute('aria-labelledby', 'welcome-title');
  card.innerHTML = `<div class="wc-sheet"><h2 id="welcome-title">${title}</h2><p class="wc-sub ws-line">${line}</p></div>`;
  const sheet = card.querySelector('.wc-sheet')!;
  sheet.appendChild(panel);
  const done = document.createElement('button');
  done.type = 'button';
  done.className = 'wc-done';
  done.textContent = 'Back to the pond';
  sheet.appendChild(done);
  document.body.appendChild(card);
  requestAnimationFrame(() => card.classList.add('show'));
  const close = () => {
    removeEventListener('keydown', onKey, true);
    card.classList.remove('show');
    setTimeout(() => card.remove(), 300);
    onClose();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  addEventListener('keydown', onKey, true);
  done.addEventListener('click', close);
  card.addEventListener('pointerdown', e => { if (e.target === card) close(); });
  for (const ev of ['pointerdown', 'wheel', 'keydown'] as const) card.addEventListener(ev, e => e.stopPropagation());
  done.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- one hint at a time

export interface HintStep {
  id: string;
  /** one short line; may hold <b> or <kbd> */
  text: string;
  /** may it show now? Return false while the visitor is busy (in a game, a card, playing as an animal) */
  when?: () => boolean;
  /** has the visitor done it? the hint leaves and never comes back */
  done?: () => boolean;
  /** a hint you only need to read leaves on its own after this long (s) */
  readFor?: number;
  /** wait until these steps are finished */
  after?: string[];
}

/** Shows the first unfinished step whose `when` holds, one at a time, 2.5 s apart, each only once
 *  (remembered on the device). Nothing shows until start(). Hide the hint element at page load. */
export class Guide {
  private finished = new Set<string>();
  private current: HintStep | null = null;
  private shownFor = 0;
  private gap = 1.5;
  private started = false;

  constructor(private steps: HintStep[], private el: HTMLElement, private readScale: () => number) {
    try { (JSON.parse(localStorage.getItem(HINTS_KEY) ?? '[]') as string[]).forEach(id => this.finished.add(id)); } catch { /* none */ }
  }

  start() { this.started = true; this.gap = 1.2; }
  /** Every hint again, from the first. */
  reset() { this.finished.clear(); this.save(); this.hide(); this.start(); }
  /** True while hints are still to come (keep any other hint logic out of the way). */
  get active() { return this.started && this.steps.some(s => !this.finished.has(s.id)); }
  /** The visitor did the thing (even before its hint showed): it never shows. */
  did(id: string) { if (!this.finished.has(id) && this.steps.some(s => s.id === id)) this.finish(id); }

  update(dt: number) {
    if (!this.started) return;
    if (this.current) {
      const s = this.current;
      this.shownFor += dt;
      if (s.done?.()) this.finish(s.id);
      else if (s.readFor && this.shownFor > s.readFor * this.readScale()) this.finish(s.id);
      else if (s.when && !s.when()) this.hide();          // busy now: wait for a better moment
      return;
    }
    if ((this.gap -= dt) > 0) return;
    const next = this.steps.find(s => !this.finished.has(s.id) && (s.after ?? []).every(a => this.finished.has(a)) && (!s.when || s.when()));
    if (!next) return;
    if (next.done?.()) { this.finish(next.id); return; }
    this.current = next;
    this.shownFor = 0;
    this.el.innerHTML = next.text;
    this.el.style.opacity = '1';
  }

  private finish(id: string) { this.finished.add(id); this.save(); if (this.current?.id === id) this.hide(); }
  private hide() { this.current = null; this.el.style.opacity = '0'; this.gap = 2.5; }
  private save() { try { localStorage.setItem(HINTS_KEY, JSON.stringify([...this.finished])); } catch { /* private mode */ } }
}
