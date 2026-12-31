import * as THREE from 'three';
import type { Audio } from '../engine/audio';

// design.dai "Complaint Board": complaints pinned to the town bulletin
// board, stamped FILED when done; the final complaint appears last.

export interface ComplaintDef {
  id: string;
  text: string;
  author: string;
  final?: boolean;
}

interface Complaint extends ComplaintDef {
  done: boolean;
  el?: HTMLElement;
}

function el(tag: string, cls: string, parent?: HTMLElement, html?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
}

/** Repeatable random numbers from a string, so a note hangs the same way after a reload. */
function rngFrom(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Steepest a note hangs, in degrees. Any more and neighbours cover each other's text. */
const MAX_TILT = 3.6;

export class Board {
  root: HTMLElement;
  private list: HTMLElement;
  private header: HTMLElement;
  private items: Complaint[] = [];
  collapsed = false;
  onFinalUnlocked: () => void = () => {};
  onComplete: () => void = () => {};
  onFiled: (c: ComplaintDef) => void = () => {};

  constructor(parent: HTMLElement, private audio: Audio) {
    this.root = el('div', 'board', parent);
    this.header = el('div', 'board-head', this.root);
    this.list = el('div', 'board-list', this.root);
    el('div', 'board-foot', this.root, 'Tab: show / hide');
  }

  load(heading: string, defs: ComplaintDef[]) {
    this.header.innerHTML = heading;
    this.list.innerHTML = '';
    this.items = defs.map((d) => ({ ...d, done: false }));
    let last = 0, lean = 0;
    this.items.forEach((c) => {
      const note = el('div', 'note' + (c.final ? ' final hidden' : ''), this.list);
      // pinned up by hand: every note sits a little differently, and never quite like the one above
      const r = rngFrom(c.text);
      const between = (a: number, b: number) => a + r() * (b - a);
      let tilt = 0;
      // try again if it matches the note above, or if the whole board starts to lean one way
      for (let n = 0; n < 30; n++) {
        tilt = between(-MAX_TILT, MAX_TILT);
        if (Math.abs(tilt - last) > 1.2 && Math.abs(Math.abs(tilt) - Math.abs(last)) > 0.5 && Math.abs(lean + tilt) < 3.8) break;
      }
      lean += tilt;
      last = tilt;
      note.style.setProperty('--tilt', `${tilt.toFixed(2)}deg`);
      note.style.setProperty('--shift', `${between(-5, 5).toFixed(1)}px`);
      note.style.setProperty('--pin', `${between(38, 62).toFixed(0)}%`);
      note.style.setProperty('--stamp-tilt', `${between(-24, 9).toFixed(1)}deg`);
      note.style.setProperty('--stamp-right', `${between(4, 46).toFixed(0)}px`);
      el('div', 'pin', note);
      el('div', 'note-text', note, c.text);
      el('div', 'note-author', note, '— ' + c.author);
      el('div', 'stamp', note, 'FILED');
      c.el = note;
    });
    this.root.classList.remove('hidden');
  }

  hide() {
    this.root.classList.add('hidden');
  }

  toggle() {
    this.collapsed = !this.collapsed;
    this.root.classList.toggle('collapsed', this.collapsed);
  }

  /** Ids of the complaints filed so far. */
  filedIds() {
    return this.items.filter((c) => c.done).map((c) => c.id);
  }

  /** Mark complaints filed without fanfare (loading a save). */
  restore(ids: string[]) {
    for (const c of this.items) {
      if (!ids.includes(c.id) || (c.final && !this.finalUnlocked)) continue;
      c.done = true;
      c.el?.classList.add('filed');
    }
    if (this.finalUnlocked) this.items.find((x) => x.final)?.el?.classList.remove('hidden');
  }

  isDone(id: string) {
    return !!this.items.find((c) => c.id === id)?.done;
  }

  get finalUnlocked() {
    return this.items.filter((c) => !c.final).every((c) => c.done);
  }

  get remaining() {
    return this.items.filter((c) => !c.done && (!c.final || this.finalUnlocked)).length;
  }

  file(id: string) {
    const c = this.items.find((x) => x.id === id);
    if (!c || c.done) return false;
    if (c.final && !this.finalUnlocked) return false;
    c.done = true;
    c.el?.classList.add('filed');
    if (this.collapsed) this.toggle();
    this.audio.stamp();
    this.onFiled(c);
    if (c.final) {
      setTimeout(() => this.onComplete(), 1200);
    } else if (this.finalUnlocked) {
      setTimeout(() => {
        const f = this.items.find((x) => x.final);
        if (f?.el) {
          f.el.classList.remove('hidden');
          f.el.classList.add('reveal');
        }
        this.audio.fanfare();
        this.onFinalUnlocked();
      }, 900);
    }
    return true;
  }
}

/** Speech bubbles that follow a 3D anchor. */
export class Bubbles {
  private items: { anchor: THREE.Object3D; el: HTMLElement; t: number; dur: number }[] = [];
  constructor(private parent: HTMLElement) {}

  say(anchor: THREE.Object3D, text: string, dur = 2.2) {
    for (const b of this.items.filter((b) => b.anchor === anchor)) b.t = b.dur;
    const e = el('div', 'bubble', this.parent, text);
    this.items.push({ anchor, el: e, t: 0, dur });
  }

  update(dt: number, camera: THREE.Camera) {
    const v = new THREE.Vector3();
    for (const b of this.items) {
      b.t += dt;
      b.anchor.getWorldPosition(v);
      v.y += 0.6;
      v.project(camera);
      const vis = v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2;
      b.el.style.display = vis ? 'block' : 'none';
      b.el.style.left = `${((v.x + 1) / 2) * window.innerWidth}px`;
      b.el.style.top = `${((1 - v.y) / 2) * window.innerHeight}px`;
      b.el.style.opacity = String(Math.min(1, (b.dur - b.t) * 3));
    }
    for (const b of this.items.filter((b) => b.t >= b.dur)) b.el.remove();
    this.items = this.items.filter((b) => b.t < b.dur);
  }

  clear() {
    this.items.forEach((b) => b.el.remove());
    this.items = [];
  }
}

/** Prompt line, hint toast, controls card and full-screen cards. */
export class Hud {
  prompt: HTMLElement;
  hint: HTMLElement;
  controls: HTMLElement;
  card: HTMLElement;
  levelName: HTMLElement;
  private flashEl: HTMLElement;
  private hintT = 0;

  constructor(parent: HTMLElement) {
    this.prompt = el('div', 'prompt', parent);
    this.hint = el('div', 'hint', parent);
    this.levelName = el('div', 'level-name', parent);
    this.controls = el(
      'div',
      'controls',
      parent,
      `<b>WASD / arrows</b> walk · <b>Shift</b> trot · <b>E</b> grab · <b>Space</b> antler swing · <b>Q</b> bellow · <b>C</b> lower head · <b>Drag / Z X</b> camera · <b>Esc</b> pause`,
    );
    this.card = el('div', 'card hidden', parent);
    this.flashEl = el('div', 'camflash', parent);
  }

  /** Camera-flash overlay. */
  flash() {
    this.flashEl.classList.remove('on');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('on');
  }

  setPrompt(t: string) {
    if (this.prompt.textContent !== t) this.prompt.textContent = t;
    this.prompt.style.opacity = t ? '1' : '0';
  }

  showHint(t: string, dur = 6) {
    this.hint.innerHTML = t;
    this.hint.classList.add('show');
    this.hintT = dur;
  }

  update(dt: number) {
    if (this.hintT > 0) {
      this.hintT -= dt;
      if (this.hintT <= 0) this.hint.classList.remove('show');
    }
  }

  showCard(html: string) {
    this.card.innerHTML = html;
    this.card.classList.remove('hidden');
  }

  hideCard() {
    this.card.classList.add('hidden');
  }

  get cardVisible() {
    return !this.card.classList.contains('hidden');
  }

  flashLevel(title: string, sub: string) {
    this.levelName.innerHTML = `<div class="ln-title">${title}</div><div class="ln-sub">${sub}</div>`;
    this.levelName.classList.remove('show');
    void this.levelName.offsetWidth;
    this.levelName.classList.add('show');
  }
}
