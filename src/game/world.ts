import * as THREE from 'three';
import { Events } from './events';
import type { Moose } from './moose';
import type { Human } from './human';
import type { Audio } from '../engine/audio';

// Lightweight custom physics (design.dai "Objects"): static boxes/circles,
// dynamic props with gravity, friction and push-out, three weight classes,
// and a home position for every owned prop.

export type Weight = 'small' | 'medium' | 'heavy';

export interface StaticBox {
  minX: number; maxX: number; minZ: number; maxZ: number;
  bottom: number; top: number;
  /** Awnings etc.: the moose can pass under with its head lowered. */
  lowClear?: boolean;
  /** Props can rest on top. */
  surface?: boolean;
  enabled: boolean;
  tag?: string;
  /** Water: only props float on it (no step limit); movers and collisions ignore it. */
  propsOnly?: boolean;
}

export interface StaticCircle { x: number; z: number; r: number; top: number; enabled: boolean }

export interface Zone { minX: number; maxX: number; minZ: number; maxZ: number }
export const inZone = (z: Zone, p: { x: number; z: number }) => p.x >= z.minX && p.x <= z.maxX && p.z >= z.minZ && p.z <= z.maxZ;
export const zone = (cx: number, cz: number, w: number, d: number): Zone => ({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });

export interface Guard { radius: number; safe?: THREE.Vector3; hold?: boolean }

export interface PropOpts {
  name: string;
  weight: Weight;
  radius: number;
  height: number;
  owner?: string;
  knockable?: boolean;
  wearable?: boolean;
  /** Owner snatches the prop when the moose comes near: puts it at `safe`, or holds it (dropped if startled). */
  guard?: Guard;
  /** How loud it is when knocked or tipped. */
  noise?: number;
  /** Do humans put it back? Default true when owned. */
  tidy?: boolean;
  /** Can the moose eat it? */
  edible?: boolean;
}

let nextId = 1;

export class Prop {
  id = nextId++;
  name: string;
  obj: THREE.Object3D; // visual root; pivot at the base centre
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  yaw = 0;
  radius: number;
  height: number;
  weight: Weight;
  home = new THREE.Vector3();
  homeYaw = 0;
  owner?: string;
  knockable: boolean;
  wearable: boolean;
  tidy: boolean;
  edible: boolean;
  noise: number;
  guard?: Guard;
  /** True while sitting in its guard safe spot. */
  stashed = false;
  tipped = false;
  tip = 0; // visual 0..1
  heldBy: 'moose' | 'worn' | 'drag' | Human | null = null;
  airborne = false;
  spin = new THREE.Vector3();
  rx = 0;
  rz = 0;
  removed = false;
  lastKnock = -10;
  everHeldByMoose = false;
  data: Record<string, any> = {};

  constructor(obj: THREE.Object3D, o: PropOpts) {
    this.obj = obj;
    this.name = o.name;
    this.weight = o.weight;
    this.radius = o.radius;
    this.height = o.height;
    this.owner = o.owner;
    this.knockable = o.knockable ?? false;
    this.wearable = o.wearable ?? false;
    this.guard = o.guard;
    this.noise = o.noise ?? (o.weight === 'heavy' ? 14 : o.weight === 'medium' ? 10 : 7);
    this.tidy = o.tidy ?? !!o.owner;
    this.edible = o.edible ?? false;
  }

  get displaced() {
    return !this.stashed && (this.tipped || Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z) > 0.7 || Math.abs(this.pos.y - this.home.y) > 0.4);
  }

  center(out = new THREE.Vector3()) {
    return out.set(this.pos.x, this.pos.y + this.height / 2, this.pos.z);
  }
}

export interface Interactable {
  id: string;
  pos: THREE.Vector3;
  radius: number;
  /** grab: press E near it. swing: hit with antlers. eat: lower head near it. bellow: bellow near it. */
  verbs: ('grab' | 'swing' | 'eat' | 'bellow')[];
  enabled: boolean;
  prompt?: string;
  cooldown?: number;
  last?: number;
  eatTime?: number;
  onTrigger: (verb: string) => void;
}

export interface NoiseEvent { pos: THREE.Vector3; radius: number; kind: string; time: number; prop?: Prop }

const G = 22;

export class World {
  root = new THREE.Group();
  events = new Events();
  boxes: StaticBox[] = [];
  circles: StaticCircle[] = [];
  props: Prop[] = [];
  humans: Human[] = [];
  interactables: Interactable[] = [];
  time = 0;
  moose!: Moose;
  audio!: Audio;
  bounds: Zone = zone(0, 0, 200, 200);
  /** Waypoints for human navigation (doorways, corners). */
  nav: THREE.Vector3[] = [];
  /** Buildings that fade when they block the camera's view of the moose. */
  occluders: { obj: THREE.Object3D; box: THREE.Box3; mats: THREE.Material[]; opacity: number }[] = [];
  /** Speech bubble hook, set by the game. */
  say: (anchor: THREE.Object3D, text: string, dur?: number) => void = () => {};

  constructor(public scene: THREE.Scene) {
    scene.add(this.root);
  }

  reset() {
    this.scene.remove(this.root);
    this.root.traverse((o) => {
      if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
    });
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.events.clear();
    this.boxes = [];
    this.circles = [];
    this.props = [];
    this.humans = [];
    this.interactables = [];
    this.nav = [];
    this.occluders = [];
    this.time = 0;
  }

  /** Register a building group as a camera occluder (gets its own fadeable materials). */
  addOccluder(obj: THREE.Object3D) {
    const mats: THREE.Material[] = [];
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const cloned = (m.material as THREE.Material).clone();
      cloned.transparent = true;
      m.material = cloned;
      mats.push(cloned);
    });
    obj.updateMatrixWorld(true);
    this.occluders.push({ obj, box: new THREE.Box3().setFromObject(obj), mats, opacity: 1 });
  }

  // ---------- navigation ----------
  /** Is the straight segment a→b free of walls for a walker of radius r? */
  segmentClear(a: THREE.Vector3, b: THREE.Vector3, r = 0.35): boolean {
    const dx = b.x - a.x, dz = b.z - a.z;
    for (const bx of this.boxes) {
      if (!bx.enabled || bx.top < 0.6 || bx.bottom > 1.6) continue;
      const minX = bx.minX - r, maxX = bx.maxX + r, minZ = bx.minZ - r, maxZ = bx.maxZ + r;
      let t0 = 0, t1 = 1;
      const clip = (p: number, q: number) => {
        if (Math.abs(p) < 1e-9) return q >= 0;
        const t = q / p;
        if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
        else { if (t < t0) return false; if (t < t1) t1 = t; }
        return true;
      };
      if (clip(-dx, a.x - minX) && clip(dx, maxX - a.x) && clip(-dz, a.z - minZ) && clip(dz, maxZ - a.z) && t0 <= t1) return false;
    }
    for (const c of this.circles) {
      if (!c.enabled || c.top < 0.6) continue;
      const len2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.z - a.z) * dz) / len2));
      if (Math.hypot(a.x + dx * t - c.x, a.z + dz * t - c.z) < c.r + r) return false;
    }
    return true;
  }

  /** Path from a to b through nav waypoints (A*). Falls back to a straight line. */
  pathTo(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3[] {
    if (this.segmentClear(a, b)) return [b.clone()];
    const N = this.nav;
    if (!N.length) return [b.clone()];
    const starts = N.map((n, i) => [i, n.distanceTo(a)] as const).filter(([i]) => this.segmentClear(a, N[i])).sort((x, y) => x[1] - y[1]);
    const goals = new Set(N.map((_, i) => i).filter((i) => this.segmentClear(N[i], b)));
    if (!starts.length || !goals.size) return [b.clone()];
    const g = new Map<number, number>(), prev = new Map<number, number>();
    const open: number[] = [];
    for (const [i, d] of starts) { g.set(i, d); open.push(i); }
    const h = (i: number) => N[i].distanceTo(b);
    const closed = new Set<number>();
    while (open.length) {
      open.sort((x, y) => g.get(x)! + h(x) - (g.get(y)! + h(y)));
      const cur = open.shift()!;
      if (goals.has(cur)) {
        const path = [b.clone()];
        let c: number | undefined = cur;
        while (c !== undefined) { path.unshift(N[c].clone()); c = prev.get(c); }
        return path;
      }
      closed.add(cur);
      for (let j = 0; j < N.length; j++) {
        if (j === cur || closed.has(j)) continue;
        const nd = g.get(cur)! + N[cur].distanceTo(N[j]);
        if (nd >= (g.get(j) ?? Infinity)) continue;
        if (!this.segmentClear(N[cur], N[j])) continue;
        g.set(j, nd);
        prev.set(j, cur);
        if (!open.includes(j)) open.push(j);
      }
    }
    return [b.clone()];
  }

  // ---------- statics ----------
  addBox(cx: number, cz: number, w: number, d: number, top: number, opts: Partial<StaticBox> = {}): StaticBox {
    const b: StaticBox = { minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2, bottom: 0, top, enabled: true, ...opts };
    this.boxes.push(b);
    return b;
  }

  addCircle(x: number, z: number, r: number, top = 10): StaticCircle {
    const c = { x, z, r, top, enabled: true };
    this.circles.push(c);
    return c;
  }

  /** Highest walkable surface under (x,z) that is no higher than y + step. */
  groundHeight(x: number, z: number, y: number, step = 0.3, forProp = false): number {
    let h = 0;
    for (const b of this.boxes) {
      if (!b.enabled || !b.surface) continue;
      if (b.propsOnly) {
        if (forProp && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.top <= y + 1 && b.top > h) h = b.top;
        continue;
      }
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.top <= y + step && b.top > h) h = b.top;
    }
    return h;
  }

  /**
   * Push a vertical cylinder (x,z,r spanning y0..y1) out of statics.
   * Returns true if it collided. Mutates p.
   */
  resolve(p: THREE.Vector3, r: number, y0: number, y1: number, headLowered = false): boolean {
    let hit = false;
    for (const b of this.boxes) {
      if (!b.enabled || b.propsOnly) continue;
      if (b.top <= y0 + 0.31 || b.bottom >= y1) continue; // step over low things, pass under high things
      if (b.lowClear && headLowered) continue;
      const cx = Math.max(b.minX, Math.min(p.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
      let dx = p.x - cx, dz = p.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      hit = true;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        p.x = cx + (dx / d) * r;
        p.z = cz + (dz / d) * r;
      } else {
        // centre inside the box: push out the shortest way
        const l = p.x - b.minX, rr = b.maxX - p.x, n = p.z - b.minZ, f = b.maxZ - p.z;
        const m = Math.min(l, rr, n, f);
        if (m === l) p.x = b.minX - r;
        else if (m === rr) p.x = b.maxX + r;
        else if (m === n) p.z = b.minZ - r;
        else p.z = b.maxZ + r;
      }
    }
    for (const c of this.circles) {
      if (!c.enabled || c.top <= y0 + 0.31) continue;
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m) {
        hit = true;
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
        p.x = c.x + nx * m;
        p.z = c.z + nz * m;
      }
    }
    // level bounds
    const B = this.bounds;
    if (p.x < B.minX + r) { p.x = B.minX + r; hit = true; }
    if (p.x > B.maxX - r) { p.x = B.maxX - r; hit = true; }
    if (p.z < B.minZ + r) { p.z = B.minZ + r; hit = true; }
    if (p.z > B.maxZ - r) { p.z = B.maxZ - r; hit = true; }
    return hit;
  }

  // ---------- props ----------
  addProp(obj: THREE.Object3D, x: number, y: number, z: number, o: PropOpts, yaw = 0): Prop {
    const p = new Prop(obj, o);
    p.pos.set(x, y, z);
    p.home.set(x, y, z);
    p.yaw = p.homeYaw = yaw;
    this.root.add(obj);
    this.props.push(p);
    this.syncProp(p);
    return p;
  }

  removeProp(p: Prop) {
    p.removed = true;
    this.root.remove(p.obj);
    this.props = this.props.filter((q) => q !== p);
  }

  addInteractable(i: Interactable) {
    this.interactables.push(i);
    return i;
  }

  noise(pos: THREE.Vector3, radius: number, kind: string, prop?: Prop) {
    const ev: NoiseEvent = { pos: pos.clone(), radius, kind, time: this.time, prop };
    for (const h of this.humans) h.hear(ev);
    this.events.emit('noise', ev);
  }

  /** Knock a prop: impulse plus tip if knockable. */
  knock(p: Prop, impulse: THREE.Vector3) {
    if (p.heldBy || p.removed || p.stashed) return;
    if (this.time - p.lastKnock < 0.35) return;
    p.lastKnock = this.time;
    const massScale = p.weight === 'small' ? 1 : p.weight === 'medium' ? 0.55 : 0.25;
    p.vel.addScaledVector(impulse, massScale);
    if (p.weight !== 'heavy') p.vel.y += 2.5 * massScale;
    if (p.vel.y > 0.5) p.airborne = true;
    p.spin.set((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 10).multiplyScalar(massScale);
    const wasTipped = p.tipped;
    if (p.knockable) p.tipped = true;
    p.stashed = false;
    this.audio?.thud(p.weight);
    this.noise(p.pos, p.noise, 'knock', p);
    this.events.emit('knock', { prop: p, newlyTipped: p.tipped && !wasTipped });
  }

  stepProps(dt: number) {
    for (const p of this.props) {
      if (p.heldBy) {
        this.syncProp(p);
        continue;
      }
      // gravity
      const ground = this.groundHeight(p.pos.x, p.pos.z, p.pos.y, 0.05, true);
      if (p.pos.y > ground + 0.001 || p.vel.y > 0) {
        p.vel.y -= G * dt;
        p.airborne = true;
      }
      p.pos.addScaledVector(p.vel, dt);
      if (p.airborne) {
        p.rx += p.spin.x * dt;
        p.rz += p.spin.z * dt;
      }
      if (p.pos.y <= ground) {
        p.rx = p.rz = 0;
        if (p.airborne && p.vel.y < -4) this.audio?.thud(p.weight);
        p.pos.y = ground;
        if (p.vel.y < 0) p.vel.y = 0;
        p.airborne = false;
        // ground friction
        const f = Math.exp(-(p.weight === 'heavy' ? 7 : 4.5) * dt);
        p.vel.x *= f;
        p.vel.z *= f;
        p.spin.multiplyScalar(Math.exp(-8 * dt));
      }
      if (Math.abs(p.vel.x) + Math.abs(p.vel.z) > 0.01) p.yaw += p.spin.y * dt;
      // statics
      const before = p.pos.clone();
      if (this.resolve(p.pos, p.radius, p.pos.y, p.pos.y + p.height)) {
        const nx = p.pos.x - before.x, nz = p.pos.z - before.z;
        const n = Math.hypot(nx, nz);
        if (n > 1e-6) {
          const vn = (p.vel.x * nx + p.vel.z * nz) / n;
          if (vn < 0) {
            p.vel.x -= (vn * nx) / n * 1.5;
            p.vel.z -= (vn * nz) / n * 1.5;
          }
        }
      }
      this.syncProp(p);
    }
    // prop vs prop separation
    const ps = this.props;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      if (a.heldBy) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (b.heldBy) continue;
        if (a.pos.y > b.pos.y + b.height || b.pos.y > a.pos.y + a.height) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz), m = a.radius + b.radius;
        if (d < m && d > 1e-6) {
          const push = (m - d) / 2, nx = dx / d, nz = dz / d;
          const wa = a.weight === 'heavy' ? 0.3 : 1, wb = b.weight === 'heavy' ? 0.3 : 1;
          a.pos.x -= nx * push * wa; a.pos.z -= nz * push * wa;
          b.pos.x += nx * push * wb; b.pos.z += nz * push * wb;
        }
      }
    }
  }

  syncProp(p: Prop) {
    if (p.heldBy && p.heldBy !== 'drag') return; // holder positions obj directly
    const target = p.tipped ? 1 : 0;
    p.tip += (target - p.tip) * 0.25;
    p.obj.position.copy(p.pos);
    p.obj.rotation.set(0, p.yaw, 0);
    if (p.airborne) {
      p.obj.rotation.x = p.rx;
      p.obj.rotation.z = p.rz;
    } else if (p.tip > 0.01) {
      p.obj.rotateZ((p.tip * Math.PI) / 2);
      p.obj.position.y += p.tip * Math.min(p.radius, p.height / 2) * 0.9;
    }
  }

  /** Put a prop back home, upright (humans call this). */
  restore(p: Prop) {
    p.pos.copy(p.home);
    p.yaw = p.homeYaw;
    p.vel.set(0, 0, 0);
    p.spin.set(0, 0, 0);
    p.tipped = false;
    p.tip = 0;
    p.airborne = false;
    p.stashed = false;
    this.syncProp(p);
    this.events.emit('restored', p);
  }

  nearestProp(pos: THREE.Vector3, maxDist: number, filter: (p: Prop) => boolean): Prop | null {
    let best: Prop | null = null, bd = maxDist;
    const c = new THREE.Vector3();
    for (const p of this.props) {
      if (p.removed || p.heldBy || !filter(p)) continue;
      const d = p.center(c).distanceTo(pos) - p.radius;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  humanById(id: string) {
    return this.humans.find((h) => h.id === id);
  }
}
