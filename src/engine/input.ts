// Keyboard, mouse and gamepad input (design.dai "Movement and Controls").
// Walk is on WASD and the arrow keys; the keyboard camera is on Z / X.
// Lower Head is on C, not Ctrl: Ctrl+W would close the browser tab.

export interface InputState {
  moveX: number; // -1..1 (right +)
  moveY: number; // -1..1 (forward +)
  trot: boolean;
  grab: boolean; // pressed this frame
  swing: boolean; // pressed this frame
  bellow: boolean; // pressed this frame
  lower: boolean; // held
  orbit: number; // camera orbit, radians this frame
  confirm: boolean; // pressed this frame
  board: boolean; // pressed this frame
  pause: boolean; // pressed this frame
  any: boolean; // any key/button pressed this frame
}

const PREVENT = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private mouseDX = 0;
  private dragging = false;
  private padPrev: boolean[] = [];
  /** A pad only drives the game after one of its buttons is pressed (ignores idle stick drift). */
  private padActive = false;
  /** While a dialog is open, keys and pads belong to it. */
  private blocked = false;
  state: InputState = this.empty();

  constructor(el: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (this.blocked) return;
      if (PREVENT.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      this.padActive = false;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    el.addEventListener('mousedown', () => (this.dragging = true));
    window.addEventListener('mouseup', () => (this.dragging = false));
    window.addEventListener('mousemove', (e) => {
      if (this.dragging) this.mouseDX += e.movementX;
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  setBlocked(on: boolean) {
    this.blocked = on;
    this.keys.clear();
    this.pressed.clear();
  }

  private empty(): InputState {
    return { moveX: 0, moveY: 0, trot: false, grab: false, swing: false, bellow: false, lower: false, orbit: 0, confirm: false, board: false, pause: false, any: false };
  }

  poll(dt: number) {
    if (this.blocked) return (this.state = this.empty());
    const k = (c: string) => this.keys.has(c);
    const p = (c: string) => this.pressed.has(c);
    const s = this.empty();
    s.moveX = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0);
    s.moveY = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0);
    s.trot = k('ShiftLeft') || k('ShiftRight');
    s.grab = p('KeyE');
    s.swing = p('Space');
    s.bellow = p('KeyQ');
    s.lower = k('KeyC');
    s.orbit = -this.mouseDX * 0.006 + ((k('KeyZ') ? 1 : 0) - (k('KeyX') ? 1 : 0)) * 2.0 * dt;
    s.confirm = p('Enter') || p('Space');
    s.board = p('Tab');
    s.pause = p('Escape') || p('KeyP');
    s.any = this.pressed.size > 0;

    const pad = navigator.getGamepads?.().find((g) => g);
    if (pad) {
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
      const btn = (i: number) => !!pad.buttons[i]?.pressed;
      const edge = (i: number) => btn(i) && !this.padPrev[i];
      if (pad.buttons.some((_, i) => edge(i))) this.padActive = true;
      if (this.padActive && (dz(pad.axes[0]) || dz(pad.axes[1]))) {
        s.moveX = dz(pad.axes[0]);
        s.moveY = -dz(pad.axes[1]);
      }
      if (this.padActive) s.orbit += -dz(pad.axes[2] ?? 0) * 2.2 * dt;
      s.trot ||= (pad.buttons[7]?.value ?? 0) > 0.3;
      s.grab ||= edge(0);
      s.lower ||= btn(1);
      s.swing ||= edge(2);
      s.bellow ||= edge(3);
      s.confirm ||= edge(0) || edge(9);
      s.board ||= edge(8);
      s.pause ||= edge(9);
      s.any ||= pad.buttons.some((_, i) => edge(i));
      this.padPrev = pad.buttons.map((b) => b.pressed);
    }
    const len = Math.hypot(s.moveX, s.moveY);
    if (len > 1) {
      s.moveX /= len;
      s.moveY /= len;
    }
    this.state = s;
    this.pressed.clear();
    this.mouseDX = 0;
    return s;
  }
}
