import * as THREE from 'three';
import { Stage } from '../engine/stage';
import { Input } from '../engine/input';
import { Audio } from '../engine/audio';
import { World } from './world';
import { Moose } from './moose';
import { FollowCam } from './camera';
import { Board, Bubbles, Hud } from './ui';
import type { Level, LevelCtx } from './level';
import { clearSave, readSave, writeSave, type SaveData } from './save';

type Mode = 'title' | 'play' | 'paused' | 'complete' | 'end';

export class Game {
  stage: Stage;
  input: Input;
  audio = new Audio();
  world: World;
  moose: Moose;
  cam: FollowCam;
  board: Board;
  bubbles: Bubbles;
  hud: Hud;
  fade: HTMLElement;
  mode: Mode = 'title';
  level: Level | null = null;
  levelIndex = 0;
  levelTime = 0;
  ctx: LevelCtx;
  private timer = new THREE.Timer();
  private transitioning = false;
  /** False for a ?level= debug session: never touches the real save. */
  private persist = true;
  private debugStart = false;
  private pending: SaveData | null = null;
  private saveT = 0;

  constructor(app: HTMLElement, private levels: (() => Level)[]) {
    this.stage = new Stage(app);
    this.input = new Input(this.stage.renderer.domElement);
    this.world = new World(this.stage.scene);
    this.world.audio = this.audio;
    this.moose = new Moose(this.world);
    this.world.moose = this.moose;
    this.cam = new FollowCam(this.stage.camera);

    const ui = document.createElement('div');
    ui.id = 'ui';
    document.body.appendChild(ui);
    this.bubbles = new Bubbles(ui);
    this.board = new Board(ui, this.audio);
    this.board.hide();
    this.hud = new Hud(ui);
    this.fade = document.createElement('div');
    this.fade.className = 'fade';
    ui.appendChild(this.fade);
    this.world.say = (a, t, d) => this.bubbles.say(a, t, d);

    this.ctx = {
      world: this.world,
      moose: this.moose,
      board: this.board,
      hud: this.hud,
      audio: this.audio,
      cam: this.cam,
      complete: () => this.completeLevel(),
    };
    this.board.onComplete = () => this.completeLevel();
    this.board.onFinalUnlocked = () => this.level?.onFinalUnlocked?.(this.ctx);
    this.board.onFiled = (c) => {
      this.save();
      this.cam.shake = 0.25;
      if (!c.final) this.hud.showHint(`Complaint filed: <i>${c.text}</i>`, 3.5);
    };

    this.boot();
    this.showTitle();
    const flush = () => this.save();
    addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
    (window as any).game = this;
    this.stage.renderer.setAnimationLoop(() => this.frame());
  }

  /** Pick the starting level: ?level= (debug), else the saved game, else the Woods. */
  private boot() {
    const q = new URLSearchParams(location.search).get('level');
    if (q !== null) {
      const ids = this.levels.map((mk) => mk().id);
      const i = /^\d+$/.test(q) ? Number(q) : ids.indexOf(q);
      if (i >= 0 && i < this.levels.length) {
        this.persist = false;
        this.debugStart = true;
        this.loadLevel(i, true);
        return;
      }
      console.warn(`[re-the-moose] ?level=${q} not found. Use 0-${this.levels.length - 1} or one of: ${ids.join(', ')}`);
    }
    const save = readSave();
    if (save) {
      let i = save.level;
      if (this.levels[i]?.().id !== save.levelId) i = this.levels.findIndex((mk) => mk().id === save.levelId);
      if (i >= 0) {
        this.loadLevel(i, true);
        if (!save.fresh) {
          this.pending = save;
          this.levelTime = save.time ?? 0;
          this.moose.place(save.pos[0], save.pos[2], save.yaw);
          this.cam.configure(this.level!.camera, this.moose);
          this.cam.update(0.016, this.moose, 0, { x: 0, y: 0 }, this.world);
        }
        return;
      }
    }
    this.loadLevel(0, true);
  }

  /** Re-apply a saved game once the board is up: filed complaints, carried items, level flags. */
  private applyRestore(s: SaveData) {
    this.board.restore(s.filed);
    const find = (name: string) => this.world.props.find((p) => p.name === name && !p.removed && !p.heldBy);
    for (const n of s.worn) {
      const p = find(n);
      if (p?.wearable) this.moose.wear(p);
    }
    if (s.holding) {
      const p = find(s.holding);
      if (p && p.weight === 'small') this.moose.take(p);
    }
    this.level?.restoreState?.(this.ctx, s.state ?? {});
    if (this.board.finalUnlocked) this.level?.onFinalUnlocked?.(this.ctx);
  }

  /** Autosave the current spot. Skipped for debug sessions and outside play. */
  save(override?: Partial<SaveData>) {
    if (!this.persist || !this.level) return;
    if (!override && this.mode !== 'play') return;
    const m = this.moose;
    writeSave({
      v: 1,
      level: this.levelIndex,
      levelId: this.level.id,
      fresh: false,
      filed: this.board.filedIds(),
      pos: [+m.pos.x.toFixed(2), +m.pos.y.toFixed(2), +m.pos.z.toFixed(2)],
      yaw: +m.yaw.toFixed(3),
      worn: m.worn.map((p) => p.name),
      holding: m.holding?.name ?? null,
      time: Math.round(this.levelTime),
      state: this.level.saveState?.(),
      ...override,
    });
  }

  private showTitle() {
    this.mode = 'title';
    const resume = this.pending || (this.levelIndex > 0 && !this.debugStart);
    const go = this.debugStart
      ? `Debug start: ${this.level!.title}. Progress here is not saved. Press Enter`
      : resume
        ? `Press Enter to continue: ${this.level!.title}`
        : 'Press Enter to wander into town';
    this.cam.startPortrait(this.moose);
    this.hud.showCard(`<div class="card-inner">
      <h1>Re: The Moose</h1>
      <div class="tag">A moose. Saddle Creek, Wyoming. Mischief, never malice.</div>
      <div class="keys">
        <b>WASD / arrows</b><span>Walk (camera-relative)</span>
        <b>Shift</b><span>Trot: loud, scary, hard to stop</span>
        <b>E</b><span>Grab / drag / let go</span>
        <b>Space</b><span>Antler swing</span>
        <b>Q</b><span>Bellow</span>
        <b>C</b><span>Lower head: graze, sneak, duck</span>
        <b>Drag mouse / Z X</b><span>Orbit camera</span>
        <b>Tab</b><span>Show / hide the complaint board</span>
      </div>
      <p>Gamepad works too.</p>
      <div class="go">${go}</div>
    </div>`);
    this.hud.card.classList.add('title');
    this.hud.card.onclick = () => this.startFromTitle();
  }

  private startFromTitle() {
    if (this.mode !== 'title') return;
    this.audio.start();
    this.hud.hideCard();
    this.hud.card.classList.remove('title');
    this.hud.card.onclick = null;
    this.cam.portraitOn = false;
    this.mode = 'play';
    this.board.load(this.level!.heading, this.level!.complaints);
    if (this.pending) {
      this.applyRestore(this.pending);
      this.pending = null;
    }
    this.hud.flashLevel(this.level!.title, this.level!.subtitle);
  }

  loadLevel(i: number, silent = false) {
    this.levelIndex = i;
    this.world.reset();
    this.bubbles.clear();
    const level = this.levels[i]();
    this.level = level;
    this.levelTime = 0;
    level.build(this.ctx);
    const [x, z, yaw] = level.spawn;
    this.moose.resetCarry();
    this.audio.parade = false;
    this.moose.place(x, z, yaw);
    this.moose.frozen = false;
    this.moose.addTo(this.world.root);
    this.cam.configure(level.camera, this.moose);
    this.cam.update(0.016, this.moose, 0, { x: 0, y: 0 }, this.world);
    if (!silent) {
      this.board.load(level.heading, level.complaints);
      this.hud.flashLevel(level.title, level.subtitle);
    }
  }

  private completeLevel() {
    if (this.mode !== 'play') return;
    this.mode = 'complete';
    // a returning player picks up at the start of the next level (or from the top after the finale)
    const nextI = this.levelIndex + 1 < this.levels.length ? this.levelIndex + 1 : 0;
    this.save({ level: nextI, levelId: this.levels[nextI]().id, fresh: true, filed: [], worn: [], holding: null, time: 0, state: undefined });
    this.audio.fanfare();
    const mins = Math.floor(this.levelTime / 60), secs = Math.floor(this.levelTime % 60);
    const last = this.levelIndex >= this.levels.length - 1;
    const trophy = this.level?.trophy ? `<p>Taken to the Moose Stash: <b>${this.level.trophy}</b></p>` : '';
    setTimeout(() => {
      this.hud.showCard(`<div class="card-inner">
        <h2>All complaints filed</h2>
        <div class="tag">${this.level!.title}: ${this.level!.subtitle}</div>
        <p>Time in town: ${mins}:${String(secs).padStart(2, '0')}</p>
        ${trophy}
        ${last ? '<p>Saddle Creek will never be the same. Thanks for playing!</p>' : ''}
        <div class="go">${last ? 'Press Enter to play again' : 'Press Enter to keep wandering'}</div>
      </div>`);
    }, 1400);
  }

  private next() {
    if (this.transitioning) return;
    this.transitioning = true;
    this.hud.hideCard();
    this.fade.classList.add('on');
    setTimeout(() => {
      const nextI = this.levelIndex + 1 < this.levels.length ? this.levelIndex + 1 : 0;
      this.loadLevel(nextI);
      this.mode = 'play';
      this.fade.classList.remove('on');
      this.transitioning = false;
    }, 900);
  }

  private pause() {
    this.mode = 'paused';
    this.hud.showCard(`<div class="card-inner">
      <h2>Paused</h2>
      <p>${this.level!.title}: ${this.level!.subtitle}</p>
      <button id="b-resume">Resume (Esc)</button>
      <button id="b-restart" class="alt">Restart level</button>
      <button id="b-newgame" class="alt">Start over from the beginning</button>
      <button id="b-music" class="alt">Music: ${this.audio.musicOn ? 'on' : 'off'}</button>
      <button id="b-mute" class="alt">Sound: ${this.audio.muted ? 'off' : 'on'}</button>
    </div>`);
    document.getElementById('b-resume')!.onclick = () => this.resume();
    document.getElementById('b-restart')!.onclick = () => {
      this.hud.hideCard();
      this.loadLevel(this.levelIndex);
      this.mode = 'play';
    };
    document.getElementById('b-newgame')!.onclick = () => {
      if (this.persist) clearSave();
      this.hud.hideCard();
      this.loadLevel(0);
      this.mode = 'play';
    };
    document.getElementById('b-music')!.onclick = () => {
      this.audio.musicOn = !this.audio.musicOn;
      this.pause();
    };
    document.getElementById('b-mute')!.onclick = () => {
      this.audio.setMuted(!this.audio.muted);
      this.pause();
    };
  }

  /** The "Built with" dialog covers the game: pause it and leave the keys to the dialog. */
  setDialogOpen(open: boolean) {
    this.input.setBlocked(open);
    if (open && this.mode === 'play') this.pause();
  }

  private resume() {
    this.hud.hideCard();
    this.mode = 'play';
  }

  private frame() {
    this.timer.update();
    const dt = Math.min(this.timer.getDelta(), 1 / 20);
    const inp = this.input.poll(dt);

    if (this.mode === 'title') {
      if (inp.confirm) this.startFromTitle();
    } else if (this.mode === 'paused') {
      if (inp.pause) this.resume();
    } else if (this.mode === 'complete') {
      if (inp.confirm && this.hud.cardVisible) this.next();
    } else if (this.mode === 'play') {
      if (inp.pause) this.pause();
      if (inp.board) this.board.toggle();
    }

    const simulate = this.mode === 'play' || this.mode === 'complete' || this.mode === 'title';
    if (simulate) {
      const w = this.world;
      w.time += dt;
      if (this.mode === 'play') {
        this.levelTime += dt;
        this.saveT += dt;
        if (this.saveT > 2) {
          this.saveT = 0;
          this.save();
        }
      }
      const live = this.mode === 'play' ? inp : { ...inp, moveX: 0, moveY: 0, grab: false, swing: false, bellow: false, trot: false, lower: false };
      this.moose.update(dt, live, this.cam.groundYaw);
      for (const h of w.humans) h.update(dt);
      w.stepProps(dt);
      if (this.mode === 'play') this.level?.update(this.ctx, dt);
      if (this.moose.isBellowing) this.cam.shake = Math.max(this.cam.shake, 0.15);
      const orbit = live === inp ? inp.orbit : 0;
      this.cam.update(dt, this.moose, orbit, { x: live.moveX, y: live.moveY }, w);
      this.stage.followSun(this.moose.pos);
      // music intensity: humans upset nearby
      let upset = 0;
      for (const h of w.humans) {
        if ((h.state === 'shoo' || h.state === 'flee' || (h.state === 'retrieve' && !h.holding)) && h.pos.distanceTo(this.moose.pos) < 16) upset++;
      }
      this.audio.intensity = Math.min(1, upset * 0.4 + (this.moose.trotting ? 0.25 : 0));
    }
    this.audio.update(dt);
    this.bubbles.update(dt, this.stage.camera);
    this.hud.setPrompt(this.mode === 'play' ? this.moose.prompt : '');
    this.hud.update(dt);
    this.stage.render();
  }
}
