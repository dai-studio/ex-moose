import * as THREE from 'three';
import { box, cyl, group } from '../engine/lowpoly';
import { C } from '../engine/palette';
import type { Moose } from './moose';
import type { StaticBox, World } from './world';

// Road traffic shared by levels with a street or highway along X.
// Cars never hit anything: they brake for the moose, people, heavy props
// and the car ahead, then honk. Light props get shoved off the road.

interface Car {
  obj: THREE.Group;
  x: number;
  lane: number; // z
  dir: 1 | -1;
  speed: number;
  stopped: boolean;
  byMoose: boolean;
  honkT: number;
  col: StaticBox;
}

export function pickup(color: number) {
  const g = group(
    box(4.2, 0.8, 1.9, color, [0, 0.75, 0], undefined, 0.02),
    box(1.9, 0.85, 1.8, color, [0.5, 1.55, 0]),
    box(0.1, 0.6, 1.6, C.glass, [1.47, 1.55, 0]),
    box(4.25, 0.15, 1.95, C.black, [0, 0.38, 0]),
    box(0.1, 0.2, 0.4, C.mustard, [2.12, 0.85, 0.6]),
    box(0.1, 0.2, 0.4, C.mustard, [2.12, 0.85, -0.6]),
  );
  for (const [x, z] of [[-1.3, 0.95], [-1.3, -0.95], [1.3, 0.95], [1.3, -0.95]]) g.add(cyl(0.4, 0.4, 0.3, 8, C.black, [x, 0.4, z], [Math.PI / 2, 0, 0]));
  return g;
}

export interface TrafficOpts {
  /** Eastbound (+x) lane z and westbound (-x) lane z. */
  lanes: [number, number];
  /** Cars spawn at ±spawnX and despawn beyond ±(spawnX + 6). */
  spawnX: number;
  /** Seconds between cars [min, max]. */
  interval: [number, number];
  speed?: number;
}

export class Traffic {
  cars: Car[] = [];
  interval: [number, number];
  stoppedByMoose = 0;
  private spawnT = 3;
  private n = 0;
  private colors = [C.rust, C.teal, C.mustard, C.denim, C.snow, C.sage];

  constructor(private w: World, private o: TrafficOpts) {
    this.interval = o.interval;
  }

  private blocked(c: Car, m: Moose) {
    const w = this.w;
    const f = m.forward();
    for (const off of [-1.4, 0, 1.4, 2.1]) {
      const cx = m.pos.x + f.x * off, cz = m.pos.z + f.z * off;
      const ahead = (cx - c.x) * c.dir;
      if (Math.abs(cz - c.lane) < 2.2 && ahead > -2.5 && ahead < 8.5) return 'moose';
    }
    for (const h of w.humans) {
      const ahead = (h.pos.x - c.x) * c.dir;
      if (Math.abs(h.pos.z - c.lane) < 1.6 && ahead > 0 && ahead < 6) return 'human';
    }
    for (const o of this.cars) {
      if (o === c || o.lane !== c.lane) continue;
      const ahead = (o.x - c.x) * c.dir;
      if (ahead > 0 && ahead < 6.5) return o.stopped && o.byMoose ? 'queue' : 'car';
    }
    for (const p of w.props) {
      if (p.heldBy || p.weight !== 'heavy') continue;
      const ahead = (p.pos.x - c.x) * c.dir;
      if (Math.abs(p.pos.z - c.lane) < 1.4 && ahead > 0 && ahead < 4) return 'prop';
    }
    return null;
  }

  /** Returns how many cars are currently held up by the moose (directly or queued behind). */
  update(dt: number, m: Moose): number {
    const w = this.w, o = this.o;
    const maxSpeed = o.speed ?? 7;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = this.interval[0] + Math.random() * (this.interval[1] - this.interval[0]);
      const dir: 1 | -1 = this.n % 2 === 0 ? 1 : -1;
      const lane = dir === 1 ? o.lanes[0] : o.lanes[1];
      const x = -dir * o.spawnX;
      if (!this.cars.some((c) => c.lane === lane && Math.abs(c.x - x) < 8)) {
        const obj = pickup(this.colors[this.n % this.colors.length]);
        obj.rotation.y = dir === 1 ? 0 : Math.PI;
        w.root.add(obj);
        const col = w.addBox(x, lane, 4.3, 2, 1.8);
        this.cars.push({ obj, x, lane, dir, speed: maxSpeed, stopped: false, byMoose: false, honkT: 0, col });
      }
      this.n++;
    }
    let byMoose = 0;
    for (const c of this.cars) {
      const blk = this.blocked(c, m);
      c.stopped = !!blk;
      c.byMoose = blk === 'moose' || blk === 'queue';
      const target = c.stopped ? 0 : maxSpeed;
      c.speed += Math.max(-14 * dt, Math.min(5 * dt, target - c.speed));
      c.x += c.speed * c.dir * dt;
      if (c.byMoose) {
        byMoose++;
        c.honkT -= dt;
        if (c.honkT <= 0) {
          c.honkT = 1.5 + Math.random() * 2;
          w.audio?.honk(0.85 + Math.random() * 0.3);
        }
      }
      for (const p of w.props) {
        if (p.heldBy || p.weight === 'heavy') continue;
        const ahead = (p.pos.x - c.x) * c.dir;
        if (Math.abs(p.pos.z - c.lane) < 1.2 && ahead > -2 && ahead < 2.6 && c.speed > 1) {
          p.vel.set(c.dir * 3, 2, Math.sign(p.pos.z - c.lane || 1) * 4);
          p.airborne = true;
        }
      }
      c.obj.position.set(c.x, 0, c.lane);
      c.col.minX = c.x - 2.15;
      c.col.maxX = c.x + 2.15;
    }
    const limit = o.spawnX + 6;
    for (const c of this.cars.filter((c) => Math.abs(c.x) > limit)) {
      c.obj.removeFromParent();
      w.boxes = w.boxes.filter((bx) => bx !== c.col);
    }
    this.cars = this.cars.filter((c) => Math.abs(c.x) <= limit);
    this.stoppedByMoose = byMoose;
    return byMoose;
  }
}
