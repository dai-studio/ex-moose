import * as THREE from 'three';
import { box, cone, group, ico, mesh, cyl } from '../engine/lowpoly';
import { C } from '../engine/palette';
import type { InputState } from '../engine/input';
import type { Prop, World, Interactable } from './world';

// design.dai "The Moose" + "Movement and Controls".
// Forward is local +Z. Root sits on the ground.

const ANTLER_OUTLINE: [number, number][] = [
  [0, 0], [0.22, -0.06], [0.5, -0.02], [0.82, 0.06], [1.02, 0.18], [1.12, 0.34], [0.98, 0.32],
  [1.04, 0.52], [0.9, 0.46], [0.9, 0.66], [0.77, 0.55], [0.72, 0.76], [0.62, 0.58], [0.52, 0.74],
  [0.46, 0.54], [0.34, 0.62], [0.3, 0.44], [0.16, 0.36], [0.06, 0.18],
];

function antler(): THREE.Group {
  const shape = new THREE.Shape(ANTLER_OUTLINE.map(([x, y]) => new THREE.Vector2(x, y)));
  const m = mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }), C.antler, { jitter: 0.02 });
  m.position.z = -0.035;
  const beam = cyl(0.06, 0.08, 0.32, 5, C.antler, [0.12, 0.02, 0], [0, 0, Math.PI / 2]);
  const g = group(m, beam);
  g.rotation.set(-1.0, 0, -0.18);
  g.scale.setScalar(0.95);
  return g;
}

interface Leg { hip: THREE.Group; knee: THREE.Group; offset: number }

export class Moose {
  root = new THREE.Group();
  body = new THREE.Group();
  neck = new THREE.Group();
  head = new THREE.Group();
  mouth = new THREE.Object3D();
  hatPoint = new THREE.Object3D();
  antlerPts: THREE.Object3D[] = [];
  private legs: Leg[] = [];

  pos = new THREE.Vector3();
  yaw = 0;
  speed = 0;
  angVel = 0;
  vel = new THREE.Vector3();
  trotting = false;
  headLowered = false;
  holding: Prop | null = null;
  dragging: Prop | null = null;
  worn: Prop[] = [];
  prompt = '';
  frozen = false;
  /** Terrain speed multiplier (e.g. wading); levels set it every frame. */
  speedScale = 1;
  /** 0..1: lying down (head lowered and standing still for a moment). */
  restAmt = 0;
  private stillT = 0;

  private phase = 0;
  private swingT = -1;
  private swingDir = 1;
  private bellowT = -1;
  private bellowCd = 0;
  private trotNoiseT = 0;
  private lowerAmt = 0;
  private dipT = -1;
  private antPrev: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private antVel: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private eatTarget: Interactable | Prop | null = null;
  private eatTime = 0;
  private lastStepSign = 0;
  private puffs: { m: THREE.Mesh; t: number; v: THREE.Vector3 }[] = [];

  constructor(private world: World) {
    this.build();
  }

  private build() {
    const b = this.body;
    b.add(ico(1, 1, C.mooseBody, [0, 1.82, 0], [0.62, 0.6, 1.32], 0.05, 3));
    b.add(ico(0.55, 0, C.mooseDark, [0, 2.2, 0.62], [0.95, 0.85, 1.5], 0.05, 4)); // shoulder hump
    b.add(ico(0.55, 0, C.mooseBody, [0, 1.86, -0.95], [1.05, 0.95, 1], 0.04, 5)); // rump
    b.add(cone(0.06, 0.18, 4, C.mooseDark, [0, 1.95, -1.48], [-2.2, 0, 0])); // tail
    this.root.add(b);

    const hips: [number, number, number, number][] = [
      [-0.3, 1.5, 0.82, 0], [0.3, 1.5, 0.82, Math.PI], [-0.3, 1.5, -0.85, Math.PI * 1.5], [0.3, 1.5, -0.85, Math.PI * 0.5],
    ];
    for (const [x, y, z, off] of hips) {
      const hip = new THREE.Group();
      hip.position.set(x, y, z);
      hip.add(box(0.26, 0.78, 0.32, C.mooseBody, [0, -0.3, 0], undefined, 0.04));
      const knee = new THREE.Group();
      knee.position.set(0, -0.72, 0);
      knee.add(box(0.14, 0.72, 0.16, C.mooseLeg, [0, -0.36, 0], undefined, 0.02));
      knee.add(box(0.19, 0.12, 0.24, C.mooseDark, [0, -0.73, 0.02]));
      hip.add(knee);
      b.add(hip);
      this.legs.push({ hip, knee, offset: off });
    }

    // neck and head
    this.neck.position.set(0, 2.05, 1.0);
    this.neck.add(box(0.46, 0.6, 0.95, C.mooseBody, [0, 0.12, 0.38], undefined, 0.06, 6));
    this.neck.add(box(0.12, 0.3, 0.7, C.mooseDark, [0, 0.48, 0.3])); // mane
    b.add(this.neck);
    this.head.position.set(0, 0.22, 0.85);
    const h = this.head;
    h.add(cyl(0.17, 0.26, 0.9, 6, C.mooseBody, [0, -0.08, 0.38], [Math.PI / 2, 0, 0], 0.03, 7));
    h.add(ico(0.21, 0, C.mooseDark, [0, -0.13, 0.86], [1.05, 0.95, 1.3], 0.02, 8)); // muzzle
    h.add(box(0.07, 0.07, 0.05, C.black, [0.12, -0.12, 1.1]));
    h.add(box(0.07, 0.07, 0.05, C.black, [-0.12, -0.12, 1.1]));
    h.add(box(0.07, 0.07, 0.07, C.black, [0.2, 0.05, 0.25]));
    h.add(box(0.07, 0.07, 0.07, C.black, [-0.2, 0.05, 0.25]));
    h.add(cone(0.09, 0.32, 4, C.mooseBody, [0.25, 0.2, -0.02], [0, 0, -1.1]));
    h.add(cone(0.09, 0.32, 4, C.mooseBody, [-0.25, 0.2, -0.02], [0, 0, 1.1]));
    h.add(cone(0.09, 0.45, 4, C.mooseDark, [0, -0.45, 0.25], [Math.PI, 0, 0])); // dewlap
    const ar = antler();
    ar.position.set(0.16, 0.22, 0.02);
    const al = antler();
    al.position.set(-0.16, 0.22, 0.02);
    al.scale.x = -0.95;
    h.add(ar, al);
    for (const [x, y, z] of [[0.75, 0.55, -0.2], [-0.75, 0.55, -0.2], [0, -0.1, 0.55]]) {
      const pt = new THREE.Object3D();
      pt.position.set(x, y, z);
      h.add(pt);
      this.antlerPts.push(pt);
    }
    this.mouth.position.set(0, -0.32, 0.95);
    this.hatPoint.position.set(0, 0.32, 0.12);
    h.add(this.mouth, this.hatPoint);
    this.neck.add(h);

    this.root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }

  addTo(scene: THREE.Object3D) {
    scene.add(this.root);
  }

  place(x: number, z: number, yaw: number) {
    this.pos.set(x, 0, z);
    this.yaw = yaw;
    this.speed = 0;
    this.root.position.copy(this.pos);
    this.root.rotation.y = yaw;
    this.root.updateMatrixWorld(true);
    this.antlerPts.forEach((p, i) => p.getWorldPosition(this.antPrev[i]));
  }

  /** Forget carried items (level load). */
  resetCarry() {
    this.speedScale = 1;
    this.holding = null;
    this.dragging = null;
    this.worn = [];
  }

  forward(out = new THREE.Vector3()) {
    return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  mouthWorld(out = new THREE.Vector3()) {
    return this.mouth.getWorldPosition(out);
  }

  get resting() {
    return this.restAmt > 0.85;
  }

  get isBellowing() {
    return this.bellowT >= 0;
  }

  update(dt: number, inp: InputState, camYaw: number) {
    const w = this.world;
    if (this.frozen) inp = { ...inp, moveX: 0, moveY: 0, grab: false, swing: false, bellow: false, trot: false };
    this.headLowered = inp.lower && this.bellowT < 0;

    // ---- locomotion ----
    const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
    const dx = fx * inp.moveY - fz * inp.moveX;
    const dz = fz * inp.moveY + fx * inp.moveX;
    const mag = Math.hypot(dx, dz);
    this.trotting = inp.trot && mag > 0.1 && !this.headLowered && !this.dragging;
    let maxSpeed = this.headLowered ? 1.1 : this.trotting ? 5.2 : 2.4;
    if (this.dragging) maxSpeed *= 0.55;
    maxSpeed *= this.speedScale;
    let desired = 0;
    const prevYaw = this.yaw;
    if (mag > 0.1) {
      const target = Math.atan2(dx, dz);
      let diff = target - this.yaw;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      const turnRate = this.speed < 0.8 ? 2.2 : this.trotting ? 1.25 : 1.8;
      this.yaw += THREE.MathUtils.clamp(diff, -turnRate * dt, turnRate * dt);
      desired = maxSpeed * mag * Math.max(0.15, Math.cos(diff));
    }
    this.angVel = (this.yaw - prevYaw) / Math.max(dt, 1e-4);
    const accel = this.trotting ? 2.8 : 2.2;
    this.speed += THREE.MathUtils.clamp(desired - this.speed, -3.4 * dt, accel * dt);
    const fwd = this.forward();
    const before = this.pos.clone();
    this.pos.addScaledVector(fwd, this.speed * dt);

    // ---- collision: three body circles + head ----
    let bumped = false;
    for (let iter = 0; iter < 2; iter++) {
      for (const off of [-0.95, 0, 0.95]) {
        const c = new THREE.Vector3(this.pos.x + fwd.x * off, 0, this.pos.z + fwd.z * off);
        const c0 = c.clone();
        if (w.resolve(c, 0.58, this.pos.y + 0.9, this.pos.y + 2.4)) {
          bumped = true;
          this.pos.x += c.x - c0.x;
          this.pos.z += c.z - c0.z;
        }
      }
      const hy = this.headLowered ? 1.0 : 2.4;
      const hc = new THREE.Vector3(this.pos.x + fwd.x * 2.0, 0, this.pos.z + fwd.z * 2.0);
      const hc0 = hc.clone();
      if (w.resolve(hc, 0.4, this.pos.y + hy - 0.4, this.pos.y + hy + 0.5, this.headLowered)) {
        bumped = true;
        this.pos.x += hc.x - hc0.x;
        this.pos.z += hc.z - hc0.z;
      }
    }
    if (bumped) {
      const moved = this.pos.clone().sub(before);
      const along = moved.dot(fwd) / Math.max(dt, 1e-4);
      this.speed = Math.max(0, Math.min(this.speed, along + 0.4));
    }
    const gh = w.groundHeight(this.pos.x, this.pos.z, this.pos.y);
    this.pos.y += (gh - this.pos.y) * Math.min(1, dt * 12);
    this.vel.copy(this.pos).sub(before).divideScalar(Math.max(dt, 1e-4));

    // ---- body vs props ----
    this.pushProps(dt, fwd);

    // ---- actions ----
    this.bellowCd -= dt;
    if (inp.bellow && this.bellowCd <= 0) this.bellow();
    if (inp.swing && this.swingT < 0) {
      this.swingT = 0;
      this.swingDir *= -1;
      w.audio?.whoosh();
    }
    if (inp.grab) this.grab();

    // trot noise
    if (this.trotting && this.speed > 3) {
      this.trotNoiseT -= dt;
      if (this.trotNoiseT <= 0) {
        this.trotNoiseT = 0.5;
        w.noise(this.pos, 8, 'trot');
      }
    }

    this.animate(dt);
    this.root.updateMatrixWorld(true);
    this.antlerHits(dt);
    this.updateHeld();
    this.updateEat(dt);
    this.updatePrompt();
    this.updatePuffs(dt);
  }

  private pushProps(_dt: number, fwd: THREE.Vector3) {
    const w = this.world;
    for (const p of w.props) {
      if (p.heldBy || p.removed) continue;
      if (p.pos.y > this.pos.y + 2.3 || p.pos.y + p.height < this.pos.y + 0.35) continue;
      for (const off of [-0.95, 0, 0.95]) {
        const cx = this.pos.x + fwd.x * off, cz = this.pos.z + fwd.z * off;
        const dx = p.pos.x - cx, dz = p.pos.z - cz;
        const d = Math.hypot(dx, dz), m = 0.6 + p.radius;
        if (d >= m || d < 1e-6) continue;
        const nx = dx / d, nz = dz / d, pen = m - d;
        if (p.weight === 'heavy') {
          p.pos.x += nx * pen * 0.6;
          p.pos.z += nz * pen * 0.6;
          this.pos.x -= nx * pen * 0.4;
          this.pos.z -= nz * pen * 0.4;
          this.speed *= 0.97;
          if (p.knockable && !p.tipped && Math.abs(this.speed) > 3.8) {
            w.knock(p, new THREE.Vector3(nx * 2, 0, nz * 2));
          }
        } else {
          p.pos.x += nx * pen;
          p.pos.z += nz * pen;
          const s = Math.max(0.5, Math.abs(this.speed));
          p.vel.x = nx * s;
          p.vel.z = nz * s;
          if (p.knockable && !p.tipped && Math.abs(this.speed) > 2.8) {
            w.knock(p, new THREE.Vector3(nx * 3, 0, nz * 3));
          }
        }
      }
    }
  }

  private antlerHits(dt: number) {
    const w = this.world;
    const tmp = new THREE.Vector3();
    const c = new THREE.Vector3();
    this.antlerPts.forEach((pt, i) => {
      pt.getWorldPosition(tmp);
      this.antVel[i].copy(tmp).sub(this.antPrev[i]).divideScalar(Math.max(dt, 1e-4));
      this.antPrev[i].copy(tmp);
      const sp = this.antVel[i].length();
      if (sp < 1.8) return;
      for (const p of w.props) {
        if (p.heldBy || p.removed) continue;
        p.center(c);
        const dy = Math.abs(c.y - tmp.y);
        if (dy > p.height / 2 + 0.75) continue;
        const dh = Math.hypot(c.x - tmp.x, c.z - tmp.z);
        if (dh > 0.6 + p.radius) continue;
        if (p.weight === 'heavy' && sp < 3.5) continue;
        const imp = this.antVel[i].clone().setY(0).multiplyScalar(0.9);
        w.knock(p, imp);
      }
      for (const it of w.interactables) {
        if (!it.enabled || !it.verbs.includes('swing')) continue;
        if (it.pos.distanceTo(tmp) < it.radius + 0.5) this.trigger(it, 'swing');
      }
    });
  }

  /** Mid-swing: knock everything in the arc in front of the head, high or low. */
  private sweep() {
    const w = this.world;
    const f = this.forward();
    const right = new THREE.Vector3(-f.z, 0, f.x);
    for (const p of w.props) {
      if (p.heldBy || p.removed) continue;
      const rx = p.pos.x - this.pos.x, rz = p.pos.z - this.pos.z;
      const along = rx * f.x + rz * f.z;
      const lat = rx * right.x + rz * right.z;
      if (along < 0.6 || along > 3.4 || Math.abs(lat) > 1.9 || p.pos.y > this.pos.y + 3.2) continue;
      const imp = new THREE.Vector3(rx, 0, rz).normalize().multiplyScalar(2.5).addScaledVector(right, -this.swingDir * 3);
      w.knock(p, imp);
    }
  }

  trigger(it: Interactable, verb: string) {
    const t = this.world.time;
    if (it.last !== undefined && t - it.last < (it.cooldown ?? 0.6)) return;
    it.last = t;
    it.onTrigger(verb);
  }

  private bellow() {
    const w = this.world;
    this.bellowT = 0;
    this.bellowCd = 1.8;
    w.audio?.bellow();
    const mp = this.mouthWorld();
    w.noise(this.pos, 14, 'bellow');
    w.events.emit('bellow', { pos: this.pos.clone() });
    for (const it of w.interactables) {
      if (it.enabled && it.verbs.includes('bellow') && it.pos.distanceTo(mp) < it.radius + 8) this.trigger(it, 'bellow');
    }
    for (let i = 0; i < 6; i++) {
      const m = ico(0.18, 0, C.snow, undefined, undefined);
      m.castShadow = false;
      m.position.copy(mp);
      const v = this.forward().multiplyScalar(2.5 + Math.random()).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8 + Math.random(), (Math.random() - 0.5) * 1.2));
      this.world.root.add(m);
      this.puffs.push({ m, t: -i * 0.08, v });
    }
  }

  private updatePuffs(dt: number) {
    for (const p of this.puffs) {
      p.t += dt;
      if (p.t < 0) { p.m.visible = false; continue; }
      p.m.visible = true;
      p.m.position.addScaledVector(p.v, dt);
      p.m.scale.setScalar(1 + p.t * 3);
      p.v.multiplyScalar(Math.exp(-2 * dt));
    }
    for (const p of this.puffs.filter((q) => q.t > 1.1)) p.m.removeFromParent();
    this.puffs = this.puffs.filter((q) => q.t <= 1.1);
  }

  /** Nearest 'grab' interactable in reach of the mouth. */
  private reachInteractable(): Interactable | null {
    const fwd = this.forward();
    const reach = new THREE.Vector3(this.pos.x + fwd.x * 2.1, 0, this.pos.z + fwd.z * 2.1);
    const mp = this.mouthWorld();
    let best: Interactable | null = null, bd = 1e9;
    for (const it of this.world.interactables) {
      if (!it.enabled || !it.verbs.includes('grab')) continue;
      const d = Math.hypot(it.pos.x - reach.x, it.pos.z - reach.z);
      if (d < it.radius + 0.9 && Math.abs(it.pos.y - mp.y) < 2.4 && d < bd) { bd = d; best = it; }
    }
    return best;
  }

  private grab() {
    const w = this.world;
    if (this.holding) {
      // use what we're holding on something nearby (a key on a door), otherwise drop it
      const it = this.reachInteractable();
      if (it) return this.trigger(it, 'grab');
      return this.drop();
    }
    if (this.dragging) {
      const p = this.dragging;
      this.dragging = null;
      p.heldBy = null;
      w.events.emit('drop', { prop: p });
      return;
    }
    const mp = this.mouthWorld();
    const fwd = this.forward();
    const reach = new THREE.Vector3(this.pos.x + fwd.x * 2.1, 0, this.pos.z + fwd.z * 2.1);
    // interactables first
    let bestI: Interactable | null = null, bi = 1e9;
    for (const it of w.interactables) {
      if (!it.enabled || !it.verbs.includes('grab')) continue;
      const d = Math.hypot(it.pos.x - reach.x, it.pos.z - reach.z);
      if (d < it.radius + 0.9 && Math.abs(it.pos.y - mp.y) < 2.4 && d < bi) { bi = d; bestI = it; }
    }
    const prop = this.grabCandidate(reach);
    const pd = prop ? Math.hypot(prop.pos.x - reach.x, prop.pos.z - reach.z) : 1e9;
    if (bestI && bi <= pd) {
      this.dipT = 0;
      this.trigger(bestI, 'grab');
      return;
    }
    if (!prop) return;
    this.dipT = 0;
    prop.tipped = false;
    prop.tip = 0;
    prop.stashed = false;
    prop.everHeldByMoose = true;
    prop.vel.set(0, 0, 0);
    if (prop.wearable) {
      prop.heldBy = 'worn';
      this.worn.push(prop);
      w.audio?.pop();
    } else if (prop.weight === 'small') {
      prop.heldBy = 'moose';
      this.holding = prop;
      w.audio?.pop();
    } else {
      prop.heldBy = 'drag';
      this.dragging = prop;
      w.audio?.thud('medium');
    }
    w.events.emit('grab', { prop });
  }

  grabCandidate(reach: THREE.Vector3): Prop | null {
    let best: Prop | null = null, bd = 1e9;
    for (const p of this.world.props) {
      if (p.removed || p.heldBy || p.stashed || p.weight === 'heavy' || p.data.noGrab) continue;
      if (p.pos.y > this.pos.y + 3.0) continue;
      const d = Math.hypot(p.pos.x - reach.x, p.pos.z - reach.z) - p.radius;
      if (d < 1.0 && d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /** Put a wearable prop on the moose (loading a save). */
  wear(p: Prop) {
    p.vel.set(0, 0, 0);
    p.stashed = false;
    p.everHeldByMoose = true;
    p.heldBy = 'worn';
    this.worn.push(p);
  }

  /** Put a small prop straight into the moose's mouth (scripted catches). */
  take(p: Prop) {
    if (this.holding) this.drop();
    p.vel.set(0, 0, 0);
    p.everHeldByMoose = true;
    p.heldBy = 'moose';
    this.holding = p;
    this.world.audio?.pop();
    this.world.events.emit('grab', { prop: p });
  }

  drop() {
    const p = this.holding;
    if (!p) return;
    this.holding = null;
    p.heldBy = null;
    this.mouthWorld(p.pos);
    p.pos.y -= p.height / 2;
    p.vel.copy(this.vel).multiplyScalar(0.6);
    p.airborne = true;
    this.world.events.emit('drop', { prop: p });
  }

  /** Remove a held/dragged/worn prop from the moose (e.g. a human takes it). */
  release(p: Prop) {
    if (this.holding === p) this.holding = null;
    if (this.dragging === p) this.dragging = null;
    this.worn = this.worn.filter((q) => q !== p);
    p.heldBy = null;
  }

  private updateHeld() {
    const q = new THREE.Quaternion();
    if (this.holding) {
      const p = this.holding;
      this.mouthWorld(p.pos);
      p.pos.y -= p.height * 0.5;
      p.obj.position.copy(p.pos);
      this.head.getWorldQuaternion(q);
      p.obj.quaternion.copy(q);
      p.yaw = this.yaw;
    }
    this.worn.forEach((p, i) => {
      this.hatPoint.getWorldPosition(p.pos);
      p.pos.y += i * 0.12;
      p.obj.position.copy(p.pos);
      this.head.getWorldQuaternion(q);
      p.obj.quaternion.copy(q);
      p.obj.rotateX(-0.5);
    });
    if (this.dragging) {
      const p = this.dragging;
      const f = this.forward();
      p.pos.set(this.pos.x + f.x * (2.0 + p.radius * 0.6), p.pos.y, this.pos.z + f.z * (2.0 + p.radius * 0.6));
      this.world.resolve(p.pos, p.radius * 0.6, p.pos.y, p.pos.y + p.height);
      p.pos.y = this.world.groundHeight(p.pos.x, p.pos.z, p.pos.y, 0.3, true);
      p.yaw = this.yaw;
      this.world.syncProp(p);
    }
  }

  private updateEat(dt: number) {
    const w = this.world;
    if (!this.headLowered || this.holding) {
      this.eatTarget = null;
      this.eatTime = 0;
      return;
    }
    const mp = this.mouthWorld();
    let target: Interactable | Prop | null = null;
    for (const it of w.interactables) {
      if (it.enabled && it.verbs.includes('eat') && Math.hypot(it.pos.x - mp.x, it.pos.z - mp.z) < it.radius + 0.6) target = it;
    }
    if (!target) {
      const p = w.nearestProp(mp, 0.9, (p) => p.edible);
      if (p) target = p;
    }
    if (target !== this.eatTarget) {
      this.eatTarget = target;
      this.eatTime = 0;
    }
    if (!target) return;
    this.eatTime += dt;
    if (Math.random() < dt * 6) w.audio?.munch();
    if (this.eatTime > 1.2) {
      this.eatTime = 0;
      if ('verbs' in target) this.trigger(target, 'eat');
      else {
        w.events.emit('eat', { prop: target });
        w.removeProp(target);
      }
      this.eatTarget = null;
    }
  }

  private updatePrompt() {
    const w = this.world;
    if (this.holding) {
      const it = this.reachInteractable();
      this.prompt = it?.prompt ?? `E: Drop ${this.holding.name}`;
      return;
    }
    if (this.dragging) { this.prompt = `E: Let go of ${this.dragging.name}`; return; }
    const fwd = this.forward();
    const reach = new THREE.Vector3(this.pos.x + fwd.x * 2.1, 0, this.pos.z + fwd.z * 2.1);
    const mp = this.mouthWorld();
    for (const it of w.interactables) {
      if (!it.enabled || !it.prompt) continue;
      const d = it.verbs.includes('grab') || it.verbs.includes('eat') ? Math.hypot(it.pos.x - reach.x, it.pos.z - reach.z) : it.pos.distanceTo(mp);
      if (d < it.radius + 1.0) { this.prompt = it.prompt; return; }
    }
    const p = this.grabCandidate(reach);
    if (p) {
      this.prompt = p.wearable ? `E: Wear ${p.name}` : p.weight === 'small' ? `E: Grab ${p.name}` : `E: Drag ${p.name}`;
      if (p.edible) this.prompt += `  ·  C: Eat`;
      return;
    }
    this.prompt = '';
  }

  private animate(dt: number) {
    const sp = Math.abs(this.speed);
    this.stillT = this.headLowered && sp < 0.15 && !this.dragging ? this.stillT + dt : 0;
    this.restAmt += ((this.stillT > 0.9 ? 1 : 0) - this.restAmt) * Math.min(1, dt * 3);
    const gait = this.trotting ? 1.9 : 1.35;
    this.phase += sp * dt * gait;
    const amp = Math.min(1, sp / 2) * (this.trotting ? 0.55 : 0.4);
    for (const l of this.legs) {
      const off = this.trotting ? (l.offset === 0 || l.offset === Math.PI * 0.5 ? 0 : Math.PI) : l.offset;
      const s = Math.sin(this.phase * 2.4 + off);
      l.hip.rotation.x = s * amp;
      l.knee.rotation.x = Math.max(0, -Math.cos(this.phase * 2.4 + off)) * amp * 1.4;
      if (this.restAmt > 0.01) {
        const front = l.hip.position.z > 0;
        l.hip.rotation.x = THREE.MathUtils.lerp(l.hip.rotation.x, front ? -1.25 : 1.3, this.restAmt);
        l.knee.rotation.x = THREE.MathUtils.lerp(l.knee.rotation.x, front ? 2.4 : -2.5, this.restAmt);
      }
    }
    // footstep sounds
    const stepSign = Math.sign(Math.sin(this.phase * 4.8));
    if (sp > 0.3 && stepSign !== this.lastStepSign) {
      this.world.audio?.clop(this.world.groundHeight(this.pos.x, this.pos.z, this.pos.y) > 0.05, this.trotting);
    }
    this.lastStepSign = stepSign;
    this.body.position.y = Math.abs(Math.sin(this.phase * 2.4)) * 0.05 * Math.min(1, sp) - this.restAmt * 0.95;

    // neck/head pose
    this.lowerAmt += ((this.headLowered ? 1 : 0) - this.lowerAmt) * Math.min(1, dt * 6);
    let neckX = THREE.MathUtils.lerp(-0.45, 0.55, this.lowerAmt);
    let headX = THREE.MathUtils.lerp(0.95, 0.65, this.lowerAmt);
    neckX = THREE.MathUtils.lerp(neckX, -0.2, this.restAmt);
    headX = THREE.MathUtils.lerp(headX, 0.9, this.restAmt);
    let neckY = 0;
    if (this.bellowT >= 0) {
      this.bellowT += dt;
      const k = Math.sin(Math.min(1, this.bellowT / 1.3) * Math.PI);
      neckX = THREE.MathUtils.lerp(neckX, -1.0, k);
      headX = THREE.MathUtils.lerp(headX, 0.25, k);
      if (this.bellowT > 1.3) this.bellowT = -1;
    }
    if (this.swingT >= 0) {
      const before = this.swingT / 0.5;
      this.swingT += dt;
      const t = this.swingT / 0.5;
      if (before < 0.4 && t >= 0.4) this.sweep();
      neckY = this.swingDir * (t < 0.3 ? -0.5 * (t / 0.3) : t < 0.55 ? -0.5 + 1.6 * ((t - 0.3) / 0.25) : 1.1 * (1 - (t - 0.55) / 0.45));
      neckX += 0.7 * Math.sin(Math.min(1, t) * Math.PI);
      if (t >= 1) this.swingT = -1;
    }
    if (this.dipT >= 0) {
      this.dipT += dt;
      const k = Math.sin(Math.min(1, this.dipT / 0.4) * Math.PI);
      neckX += k * 0.6;
      if (this.dipT > 0.4) this.dipT = -1;
    }
    if (this.eatTarget) neckX += Math.sin(this.world.time * 14) * 0.06;
    this.neck.rotation.x = neckX + Math.sin(this.phase * 4.8) * 0.03 * Math.min(1, sp);
    this.neck.rotation.y = neckY;
    this.head.rotation.x = headX;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }
}
