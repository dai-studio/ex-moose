import * as THREE from 'three';
import { box, cone, cyl, ico } from '../engine/lowpoly';
import { C } from '../engine/palette';
import type { NoiseEvent, Prop, World, Zone } from './world';
import { inZone } from './world';

// design.dai "Human AI": routine loop + awareness states. Humans are scared
// of the moose and never fight it. They always deal with the most recent
// disturbance first; the puzzles exploit this.

export type HumanState = 'routine' | 'alert' | 'shoo' | 'retrieve' | 'flee' | 'script';

export interface Look {
  skin?: number;
  shirt?: number;
  pants?: number;
  hat?: 'cowboy' | 'sheriff' | 'cap' | 'bun' | 'none' | 'bald';
  hatColor?: number;
  hair?: number;
  apron?: number;
  beard?: number;
  backpack?: number;
  scale?: number;
}

export interface RoutineStep {
  at: [number, number];
  wait?: number;
  face?: number;
  anim?: 'idle' | 'work' | 'sweep' | 'wave' | 'sit';
  /** Called once on arrival. */
  arrive?: (h: Human) => void;
  /** Called once when leaving. */
  leave?: (h: Human) => void;
  id?: string;
}

export interface HumanOpts {
  id: string;
  name: string;
  look: Look;
  voice?: number;
  routine?: RoutineStep[];
  /** The moose inside this zone gets shooed. */
  post?: Zone;
  hearing?: number;
  sight?: number;
  barks?: Partial<Record<'alert' | 'shoo' | 'flee' | 'retrieve' | 'snatch' | 'giveBack' | 'restore' | 'calm', string[]>>;
  /** Will not flee or shoo (e.g. seated customer). */
  passive?: boolean;
  /** Never flees (e.g. a fisherman who will not leave the river). */
  stoic?: boolean;
}

const DEFAULT_BARKS = {
  alert: ['Huh?', 'What was that?', 'Hello?'],
  shoo: ['Shoo! Go on!', 'Git! Git!', 'Not here, buddy!', 'Oh, come ON.'],
  flee: ['AAAH!', 'Nope nope nope!', 'Yikes!'],
  retrieve: ['Not again...', 'Who did this?', 'Oh, for Pete\'s sake.'],
  snatch: ['Oh no you don\'t!', 'Nice try!', 'Mine!'],
  giveBack: ['Hey! Give that back!', 'Drop it!', 'That\'s mine!'],
  restore: ['There.', 'Good as new.', 'Hmph.'],
  calm: ['Phew.', 'Okay... okay.', 'Where was I?'],
};

export class Human {
  id: string;
  name: string;
  obj = new THREE.Group();
  head = new THREE.Group();
  hairTop: THREE.Object3D | null = null;
  pos = new THREE.Vector3();
  yaw = 0;
  state: HumanState = 'routine';
  routine: RoutineStep[];
  step = 0;
  waitT = 0;
  arrived = false;
  holding: Prop | null = null;
  queue: Prop[] = [];
  post?: Zone;
  hearing: number;
  sight: number;
  voice: number;
  passive: boolean;
  stoic: boolean;
  barks: typeof DEFAULT_BARKS;
  anim: RoutineStep['anim'] = 'idle';
  stateT = 0;
  script: ((h: Human, dt: number) => boolean) | null = null;
  scriptAnim: RoutineStep['anim'] = 'idle';
  /** Scheduled overrides from level scripts. */
  data: Record<string, any> = {};

  private path: THREE.Vector3[] = [];
  private pathTarget = new THREE.Vector3(Infinity, 0, Infinity);
  private repathT = 0;
  private investigate = new THREE.Vector3();
  private barkT = 0;
  private legs: THREE.Group[] = [];
  private arms: THREE.Group[] = [];
  private walkPhase = 0;
  private moving = false;
  private guardAwayT = 0;
  private stuckT = 0;
  private lastPos = new THREE.Vector3();

  constructor(private world: World, o: HumanOpts) {
    this.id = o.id;
    this.name = o.name;
    this.routine = o.routine ?? [];
    this.post = o.post;
    this.hearing = o.hearing ?? 1;
    this.sight = o.sight ?? 11;
    this.voice = o.voice ?? 220;
    this.passive = o.passive ?? false;
    this.stoic = o.stoic ?? false;
    this.barks = { ...DEFAULT_BARKS, ...o.barks } as typeof DEFAULT_BARKS;
    this.build(o.look);
  }

  private build(l: Look) {
    const skin = l.skin ?? C.skin1, shirt = l.shirt ?? C.rust, pants = l.pants ?? C.denim;
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.11, 0.85, 0);
      leg.add(box(0.15, 0.82, 0.17, pants, [0, -0.41, 0]));
      leg.add(box(0.18, 0.1, 0.3, C.woodDark, [0, -0.8, 0.04]));
      this.obj.add(leg);
      this.legs.push(leg);
      const arm = new THREE.Group();
      arm.position.set(s * 0.3, 1.42, 0);
      arm.add(box(0.12, 0.6, 0.13, shirt, [0, -0.28, 0]));
      arm.add(box(0.085, 0.12, 0.095, skin, [0, -0.62, 0]));
      this.obj.add(arm);
      this.arms.push(arm);
    }
    this.obj.add(cyl(0.22, 0.27, 0.65, 6, shirt, [0, 1.17, 0], undefined, 0.02));
    if (l.apron) this.obj.add(box(0.36, 0.6, 0.04, l.apron, [0, 1.05, 0.22]));
    if (l.backpack) this.obj.add(box(0.36, 0.45, 0.2, l.backpack, [0, 1.25, -0.28], undefined, 0.03));
    this.head.position.set(0, 1.62, 0);
    this.head.add(ico(0.17, 0, skin, [0, 0.06, 0], [1, 1.15, 1], 0.02));
    this.head.add(box(0.04, 0.04, 0.02, C.black, [0.06, 0.09, 0.16]));
    this.head.add(box(0.04, 0.04, 0.02, C.black, [-0.06, 0.09, 0.16]));
    this.head.add(cone(0.035, 0.08, 4, skin, [0, 0.04, 0.18], [Math.PI / 2, 0, 0]));
    if (l.beard) this.head.add(box(0.26, 0.12, 0.1, l.beard, [0, -0.06, 0.12]));
    const hair = l.hair ?? C.woodDark;
    const hc = l.hatColor ?? C.woodLight;
    switch (l.hat ?? 'none') {
      case 'cowboy':
      case 'sheriff':
        this.head.add(cyl(0.34, 0.34, 0.04, 8, hc, [0, 0.2, 0]));
        this.head.add(cyl(0.15, 0.18, 0.2, 6, hc, [0, 0.3, 0]));
        if (l.hat === 'sheriff') this.head.add(box(0.06, 0.06, 0.02, C.mustard, [0, 0.29, 0.17]));
        break;
      case 'cap':
        this.head.add(cyl(0.18, 0.19, 0.12, 6, hc, [0, 0.21, 0]));
        this.head.add(box(0.22, 0.03, 0.16, hc, [0, 0.17, 0.2]));
        break;
      case 'bun':
        this.head.add(ico(0.18, 0, hair, [0, 0.14, -0.02], [1, 0.7, 1]));
        this.head.add(ico(0.09, 0, hair, [0, 0.24, -0.14]));
        break;
      case 'bald':
        break;
      default: {
        const top = ico(0.18, 0, hair, [0, 0.15, -0.01], [1, 0.6, 1]);
        this.head.add(top);
        this.hairTop = top;
      }
    }
    this.obj.add(this.head);
    if (l.scale) this.obj.scale.setScalar(l.scale);
    this.obj.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }

  place(x: number, z: number, yaw = 0) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.sync();
  }

  say(group: keyof typeof DEFAULT_BARKS | string, force = false) {
    if (!force && this.barkT > 0) return;
    const list = (this.barks as any)[group] as string[] | undefined;
    const text = list ? list[Math.floor(Math.random() * list.length)] : group;
    this.world.say(this.head, text, 2.2);
    this.world.audio?.bark(this.voice, Math.min(6, 2 + Math.floor(text.length / 5)));
    this.barkT = 2.5;
  }

  setState(s: HumanState) {
    if (this.state === s) return;
    this.state = s;
    this.stateT = 0;
    this.path = [];
    this.pathTarget.set(Infinity, 0, Infinity);
  }

  /** Give the human something to carry. */
  hold(p: Prop) {
    this.holding = p;
    p.heldBy = this;
  }

  dropHeld() {
    const p = this.holding;
    if (!p) return;
    this.holding = null;
    p.heldBy = null;
    p.pos.set(this.pos.x + Math.sin(this.yaw) * 0.5, this.pos.y + 0.9, this.pos.z + Math.cos(this.yaw) * 0.5);
    p.vel.set((Math.random() - 0.5) * 2, 2, (Math.random() - 0.5) * 2);
    p.airborne = true;
    this.world.events.emit('humanDrop', { human: this, prop: p });
  }

  flee() {
    if (this.passive || this.stoic || this.state === 'script') return;
    if (this.state !== 'flee') this.say('flee', true);
    this.dropHeld();
    this.setState('flee');
    this.world.events.emit('flee', { human: this });
  }

  hear(ev: NoiseEvent) {
    if (this.passive || this.state === 'flee' || this.state === 'script') return;
    const d = ev.pos.distanceTo(this.pos);
    if (ev.kind === 'bellow' && d < 7) return this.flee();
    if (d > ev.radius * this.hearing) return;
    if (ev.prop && ev.prop.owner === this.id && ev.prop.tidy) this.enqueue(ev.prop);
    if (this.state === 'retrieve' && this.holding) return; // finish carrying first
    this.investigate.copy(ev.prop ? ev.prop.pos : ev.pos);
    if (this.state !== 'alert') this.say('alert');
    this.setState('alert');
  }

  enqueue(p: Prop) {
    this.queue = this.queue.filter((q) => q !== p);
    this.queue.push(p); // newest last
  }

  private moveTo(target: THREE.Vector3, speed: number, dt: number, stopDist = 0.25): boolean {
    this.repathT -= dt;
    if (this.pathTarget.distanceTo(target) > 0.6 || this.repathT <= 0 || !this.path.length) {
      this.path = this.world.pathTo(this.pos, target);
      this.pathTarget.copy(target);
      this.repathT = 1.5;
    }
    const next = this.path[0];
    if (!next) return true;
    const dx = next.x - this.pos.x, dz = next.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const last = this.path.length === 1;
    if (d < (last ? stopDist : 0.4)) {
      this.path.shift();
      return last;
    }
    const step = Math.min(d, speed * dt);
    this.pos.x += (dx / d) * step;
    this.pos.z += (dz / d) * step;
    this.turnTo(Math.atan2(dx, dz), dt);
    this.moving = true;
    return false;
  }

  turnTo(yaw: number, dt: number) {
    let diff = yaw - this.yaw;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.yaw += diff * Math.min(1, dt * 8);
  }

  private faceMoose(dt: number) {
    const m = this.world.moose.pos;
    this.turnTo(Math.atan2(m.x - this.pos.x, m.z - this.pos.z), dt);
  }

  update(dt: number) {
    const w = this.world, m = w.moose;
    this.stateT += dt;
    this.barkT -= dt;
    this.moving = false;
    const md = Math.hypot(m.pos.x - this.pos.x, m.pos.z - this.pos.z);

    if (!this.passive && this.state !== 'script' && this.state !== 'flee') {
      // charging moose
      const toMe = new THREE.Vector3(this.pos.x - m.pos.x, 0, this.pos.z - m.pos.z).normalize();
      if (m.trotting && m.speed > 3 && md < 5 && m.forward().dot(toMe) > 0.6) this.flee();
      // spot displaced belongings
      for (const p of w.props) {
        if (p.owner !== this.id || !p.tidy || p.removed || p.heldBy === this) continue;
        if (!p.displaced || this.queue.includes(p)) continue;
        if (p.pos.distanceTo(this.pos) < this.sight && p.heldBy !== 'moose' && p.heldBy !== 'worn' && p.heldBy !== 'drag') this.enqueue(p);
      }
    }
    if (!this.passive && this.state !== 'flee') this.guardProps(dt, md);

    switch (this.state) {
      case 'routine': this.doRoutine(dt, md); break;
      case 'alert': this.doAlert(dt); break;
      case 'retrieve': this.doRetrieve(dt); break;
      case 'shoo': this.doShoo(dt, md); break;
      case 'flee': this.doFlee(dt, md); break;
      case 'script':
        if (this.script && this.script(this, dt)) {
          this.script = null;
          this.setState('routine');
        }
        break;
    }

    // never walk through the moose
    if (md < 2.4 && !this.passive) {
      const k = (2.4 - md) / Math.max(md, 0.01);
      this.pos.x += (this.pos.x - m.pos.x) * k * 0.5;
      this.pos.z += (this.pos.z - m.pos.z) * k * 0.5;
    }
    if (!this.passive || this.state === 'script') w.resolve(this.pos, 0.3, 0.05, 1.8);
    // stuck safeguard: trying to walk but not getting anywhere
    const moved = Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
    this.stuckT = this.moving && moved < 0.2 * dt ? this.stuckT + dt : Math.max(0, this.stuckT - dt);
    this.lastPos.copy(this.pos);
    if (this.stuckT > 2.5) {
      this.stuckT = 0;
      if (this.state === 'retrieve' && !this.holding) this.queue.pop();
      if (this.state === 'retrieve' && this.holding) {
        const p = this.holding;
        this.holding = null;
        p.heldBy = null;
        w.restore(p);
        this.queue = this.queue.filter((q) => q !== p);
      }
      if (this.state !== 'script') {
        this.arrived = false;
        if (this.state === 'routine') this.step = (this.step + 1) % Math.max(1, this.routine.length);
        this.setState('routine');
      }
    }
    this.pos.y += (w.groundHeight(this.pos.x, this.pos.z, this.pos.y) - this.pos.y) * Math.min(1, dt * 12);
    this.animate(dt);
    this.sync();
  }

  private guardProps(dt: number, md: number) {
    const w = this.world, m = w.moose;
    const mouth = m.mouthWorld();
    const calm = this.state === 'routine' || this.state === 'shoo' || this.state === 'alert';
    for (const p of w.props) {
      if (p.owner !== this.id || !p.guard || p.removed) continue;
      if (p.heldBy && p.heldBy !== this) continue;
      const near = this.pos.distanceTo(p.home) < 6.5;
      const threatened = Math.hypot(mouth.x - p.pos.x, mouth.z - p.pos.z) < p.guard.radius;
      if (!p.heldBy && !p.stashed && !p.displaced && calm && near && threatened && !this.holding) {
        if (p.guard.hold) this.hold(p);
        else {
          p.stashed = true;
          p.pos.copy(p.guard.safe!);
          p.vel.set(0, 0, 0);
        }
        this.say('snatch', true);
        w.audio?.pop();
        w.events.emit('snatch', { human: this, prop: p });
        this.guardAwayT = 0;
      }
      // called away from the post: whatever was tucked away goes back on display
      if (p.stashed && (this.state === 'script' || this.state === 'retrieve' || this.state === 'alert') && md > 5) {
        w.restore(p);
        continue;
      }
      const guarded = p.stashed || (p.guard.hold && this.holding === p);
      if (guarded && this.state === 'routine') {
        this.guardAwayT = md > 7 ? this.guardAwayT + dt : 0;
        if (this.guardAwayT > 3) {
          this.guardAwayT = 0;
          if (this.holding === p) {
            this.holding = null;
            p.heldBy = null;
          }
          w.restore(p);
        }
      }
    }
  }

  private doRoutine(dt: number, md: number) {
    if (this.queue.length && !this.passive) return this.setState('retrieve');
    if (this.post && !this.passive && inZone(this.post, this.world.moose.pos) && md < 8) {
      this.say('shoo');
      return this.setState('shoo');
    }
    if (!this.routine.length) {
      this.anim = 'idle';
      return;
    }
    const s = this.routine[this.step % this.routine.length];
    if (!this.arrived) {
      this.anim = 'idle';
      const target = new THREE.Vector3(s.at[0], 0, s.at[1]);
      if (this.moveTo(target, 1.6, dt)) {
        this.arrived = true;
        this.waitT = s.wait ?? 0;
        s.arrive?.(this);
      }
    } else {
      this.anim = s.anim ?? 'idle';
      if (s.face !== undefined) this.turnTo(s.face, dt);
      this.waitT -= dt;
      if (this.waitT <= 0) {
        s.leave?.(this);
        this.arrived = false;
        this.step = (this.step + 1) % this.routine.length;
      }
    }
  }

  /** Jump the routine to a step by id. */
  gotoStep(id: string) {
    const i = this.routine.findIndex((s) => s.id === id);
    if (i >= 0) {
      this.step = i;
      this.arrived = false;
    }
  }

  private doAlert(dt: number) {
    this.anim = 'idle';
    if (this.queue.length && this.stateT > 0.3) return this.setState('retrieve');
    if (this.moveTo(this.investigate, 2.4, dt, 1.2) || this.stateT > 10) {
      if (this.stateT > 10 || (this.data.lookT = (this.data.lookT ?? 0) + dt) > 1.6) {
        this.data.lookT = 0;
        this.arrived = false;
        this.setState('routine');
      }
    }
  }

  private doRetrieve(dt: number) {
    const w = this.world;
    this.queue = this.queue.filter((p) => !p.removed && p.tidy && (p.displaced || p.heldBy === this));
    const p = this.holding ?? this.queue[this.queue.length - 1];
    if (!p) {
      this.arrived = false;
      return this.setState('routine');
    }
    if (this.holding) {
      this.anim = 'work';
      const home = p.home.clone();
      if (this.moveTo(home, 1.7, dt, 0.7)) {
        this.holding = null;
        p.heldBy = null;
        w.restore(p);
        this.queue = this.queue.filter((q) => q !== p);
        this.say('restore');
        this.arrived = false;
        this.setState(this.queue.length ? 'retrieve' : 'routine');
      }
      return;
    }
    if (p.heldBy === 'moose' || p.heldBy === 'worn' || p.heldBy === 'drag') {
      // keep a nervous distance and complain, then give up
      const m = w.moose.pos;
      const d = this.pos.distanceTo(m);
      this.anim = 'wave';
      if (d > 4.5) this.moveTo(m, 2.0, dt, 4.5);
      else this.faceMoose(dt);
      if (this.barkT <= 0) this.say('giveBack');
      if (this.stateT > 7) {
        this.queue = this.queue.filter((q) => q !== p);
        this.arrived = false;
        this.setState('routine');
      }
      return;
    }
    if (p.heldBy && p.heldBy !== this) {
      this.queue = this.queue.filter((q) => q !== p);
      return;
    }
    this.anim = 'idle';
    if (this.stateT < 0.1) this.say('retrieve');
    const target = new THREE.Vector3(p.pos.x, 0, p.pos.z);
    if (this.moveTo(target, 2.0, dt, 0.4 + p.radius)) {
      this.data.pickT = (this.data.pickT ?? 0) + dt;
      this.anim = 'work';
      if (this.data.pickT > 0.8) {
        this.data.pickT = 0;
        p.tipped = false;
        p.stashed = false;
        this.hold(p);
        this.stateT = 0;
      }
    }
  }

  private doShoo(dt: number, md: number) {
    this.anim = 'wave';
    const m = this.world.moose.pos;
    if (md < 3.2) {
      const away = new THREE.Vector3(this.pos.x - m.x, 0, this.pos.z - m.z).normalize();
      this.pos.addScaledVector(away, 1.8 * dt);
      this.moving = true;
    } else if (md > 5.5) {
      this.moveTo(m, 1.8, dt, 5);
    }
    this.faceMoose(dt);
    if (this.barkT <= 0) this.say('shoo');
    const inPost = this.post ? inZone(this.post, m) : false;
    if ((!inPost && md > 7) || md > 11 || this.stateT > 9) {
      this.arrived = false;
      this.setState('routine');
    }
  }

  private doFlee(dt: number, md: number) {
    this.anim = 'idle';
    const m = this.world.moose.pos;
    if (this.stateT < 3.5 && md < 13) {
      const away = new THREE.Vector3(this.pos.x - m.x, 0, this.pos.z - m.z).normalize();
      const tgt = this.pos.clone().addScaledVector(away, 3);
      this.world.resolve(tgt, 0.3, 0.05, 1.8);
      const dx = tgt.x - this.pos.x, dz = tgt.z - this.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        this.pos.x += (dx / d) * 4.2 * dt;
        this.pos.z += (dz / d) * 4.2 * dt;
        this.turnTo(Math.atan2(dx, dz), dt);
        this.moving = true;
      }
    } else if (this.stateT > 5) {
      this.say('calm');
      this.arrived = false;
      this.setState(this.queue.length ? 'retrieve' : 'routine');
    }
  }

  /** Walk helper for level scripts. Returns true on arrival. */
  scriptMove(x: number, z: number, dt: number, speed = 1.7) {
    return this.moveTo(new THREE.Vector3(x, 0, z), speed, dt);
  }

  private animate(dt: number) {
    const running = this.state === 'flee' && this.moving;
    if (this.moving) this.walkPhase += dt * (running ? 13 : 8);
    const sw = this.moving ? Math.sin(this.walkPhase) * (running ? 0.9 : 0.5) : 0;
    this.legs[0].rotation.x = sw;
    this.legs[1].rotation.x = -sw;
    const anim = this.state === 'script' ? this.scriptAnim : this.anim;
    const t = this.world.time;
    let a0 = -sw * 0.8, a1 = sw * 0.8, az = 0;
    if (running) { a0 = -2.6 + Math.sin(t * 20) * 0.4; a1 = -2.6 + Math.cos(t * 20) * 0.4; }
    else if (!this.moving) {
      if (anim === 'wave') { a0 = -2.7 + Math.sin(t * 12) * 0.5; a1 = -2.7 + Math.cos(t * 12) * 0.5; az = 0.3; }
      else if (anim === 'work') { a0 = -1.0 + Math.sin(t * 8) * 0.3; a1 = -1.0 + Math.cos(t * 8) * 0.3; }
      else if (anim === 'sweep') { a0 = -0.6 + Math.sin(t * 5) * 0.5; a1 = -0.7 + Math.sin(t * 5) * 0.5; }
      else if (anim === 'sit') { this.legs[0].rotation.x = this.legs[1].rotation.x = -1.4; }
    }
    if (this.holding) { a0 = a1 = -1.2; }
    this.arms[0].rotation.set(a0, 0, -az);
    this.arms[1].rotation.set(a1, 0, az);
    this.obj.position.y = anim === 'sit' && !this.moving ? -0.2 : this.moving ? Math.abs(Math.sin(this.walkPhase)) * 0.05 : 0;
  }

  private sync() {
    this.obj.position.x = this.pos.x;
    this.obj.position.z = this.pos.z;
    this.obj.position.y += this.pos.y;
    this.obj.rotation.y = this.yaw;
    if (this.holding) {
      const p = this.holding;
      p.pos.set(this.pos.x + Math.sin(this.yaw) * 0.45, this.pos.y + (p.weight === 'heavy' ? 0 : 0.95), this.pos.z + Math.cos(this.yaw) * 0.45);
      p.obj.position.copy(p.pos);
      p.obj.rotation.set(0, this.yaw, 0);
    }
  }
}

export function addHuman(world: World, o: HumanOpts, x: number, z: number, yaw = 0) {
  const h = new Human(world, o);
  h.place(x, z, yaw);
  world.root.add(h.obj);
  world.humans.push(h);
  return h;
}

