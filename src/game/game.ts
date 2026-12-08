import * as THREE from 'three';
import { Stage } from '../engine/stage';
import { Input } from '../engine/input';
import { Audio } from '../engine/audio';
import { World } from './world';
import { Moose } from './moose';
import { FollowCam } from './camera';
import { Board, Bubbles, Hud } from './ui';
import type { Level, LevelCtx } from './level';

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
  private clock = new THREE.Clock();
  private transitioning = false;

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
      this.cam.shake = 0.25;
      if (!c.final) this.hud.showHint(`Complaint filed: <i>${c.text}</i>`, 3.5);
    };

    this.loadLevel(0, true);
    this.showTitle();
    (window as any).game = this;
    this.stage.renderer.setAnimationLoop(() => this.frame());
  }

  private showTitle() {
    this.mode = 'title';
    this.hud.showCard(`<div class="card-inner">
      <h1>Saddle Creek</h1>
      <div class="tag">A moose. A small Wyoming town. Mischief, never malice.</div>
      <div class="keys">
        <b>WASD</b><span>Walk (camera-relative)</span>
        <b>Shift</b><span>Trot: loud, scary, hard to stop</span>
        <b>E</b><span>Grab / drag / let go</span>
        <b>Space</b><span>Antler swing</span>
        <b>Q</b><span>Bellow</span>
        <b>C</b><span>Lower head: graze, sneak, duck</span>
        <b>Drag mouse / ← →</b><span>Orbit camera</span>
        <b>Tab</b><span>Show / hide the complaint board</span>
      </div>
      <p>Gamepad works too.</p>
      <div class="go">Press Enter to wander into town</div>
    </div>`);
    this.hud.card.onclick = () => this.startFromTitle();
  }

  private startFromTitle() {
    if (this.mode !== 'title') return;
    this.audio.start();
    this.hud.hideCard();
    this.hud.card.onclick = null;
    this.mode = 'play';
    this.board.load(this.level!.heading, this.level!.complaints);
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
    this.moose.place(x, z, yaw);
    this.moose.frozen = false;
    this.moose.addTo(this.world.root);
    this.cam.configure(level.camera, this.moose);
    this.cam.update(0.016, this.moose, 0, this.world);
    if (!silent) {
      this.board.load(level.heading, level.complaints);
      this.hud.flashLevel(level.title, level.subtitle);
    }
  }

  private completeLevel() {
    if (this.mode !== 'play') return;
    this.mode = 'complete';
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
        ${last ? '<p>That\'s as far as Saddle Creek goes for now. The river park and Saddle Creek Days are still to come.</p>' : ''}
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
      <button id="b-music" class="alt">Music: ${this.audio.musicOn ? 'on' : 'off'}</button>
      <button id="b-mute" class="alt">Sound: ${this.audio.muted ? 'off' : 'on'}</button>
    </div>`);
    document.getElementById('b-resume')!.onclick = () => this.resume();
    document.getElementById('b-restart')!.onclick = () => {
      this.hud.hideCard();
      this.loadLevel(this.levelIndex);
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

  private resume() {
    this.hud.hideCard();
    this.mode = 'play';
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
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
      if (this.mode === 'play') this.levelTime += dt;
      const live = this.mode === 'play' ? inp : { ...inp, moveX: 0, moveY: 0, grab: false, swing: false, bellow: false, trot: false, lower: false };
      this.moose.update(dt, live, this.cam.groundYaw);
      for (const h of w.humans) h.update(dt);
      w.stepProps(dt);
      if (this.mode === 'play') this.level?.update(this.ctx, dt);
      if (this.moose.isBellowing) this.cam.shake = Math.max(this.cam.shake, 0.15);
      const orbit = this.mode === 'title' ? dt * 0.12 : live === inp ? inp.orbit : 0;
      this.cam.update(dt, this.moose, orbit, w);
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
