import * as THREE from 'three';
import type { Moose } from './moose';
import type { World } from './world';

// design.dai "Camera": third-person, behind and above, high angle, limited
// orbit. Pulls back in the open, tightens in alleys and interiors.

export interface CamConfig {
  /** Direction the camera looks (radians, 0 = +Z). */
  baseYaw: number;
  /** Max orbit away from baseYaw. Infinity = free. */
  orbitLimit: number;
  /** Base yaw slowly follows the moose heading. */
  follow: boolean;
  distance: number;
  pitch: number;
  /** Optional per-position distance override (tight spaces). */
  distanceAt?: (p: THREE.Vector3) => number | undefined;
}

export class FollowCam {
  yaw = 0;
  orbit = 0;
  dist = 13;
  target = new THREE.Vector3();
  shake = 0;
  cfg: CamConfig = { baseYaw: 0, orbitLimit: 1.1, follow: false, distance: 13, pitch: 0.82 };
  private ray = new THREE.Ray();

  constructor(public camera: THREE.PerspectiveCamera) {}

  configure(cfg: CamConfig, moose: Moose) {
    this.cfg = cfg;
    this.yaw = cfg.follow ? moose.yaw : cfg.baseYaw;
    this.orbit = 0;
    this.dist = cfg.distance;
    this.target.copy(moose.pos).add(new THREE.Vector3(0, 1.6, 0));
  }

  update(dt: number, moose: Moose, orbitInput: number, world: World) {
    const c = this.cfg;
    if (c.follow) {
      if (Math.abs(moose.speed) > 0.5 && Math.abs(orbitInput) < 1e-4) {
        let diff = moose.yaw - this.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.yaw += diff * Math.min(1, dt * 0.6);
      }
    } else this.yaw = c.baseYaw;
    this.orbit = THREE.MathUtils.clamp(this.orbit + orbitInput, -c.orbitLimit, c.orbitLimit);
    if (!c.follow && Math.abs(orbitInput) < 1e-4 && c.orbitLimit < 3) this.orbit *= Math.exp(-dt * 0.15);

    const want = c.distanceAt?.(moose.pos) ?? c.distance;
    this.dist += (want - this.dist) * Math.min(1, dt * 1.5);
    const look = moose.pos.clone().add(new THREE.Vector3(0, 1.6, 0)).addScaledVector(moose.forward(), Math.min(2, Math.abs(moose.speed) * 0.5));
    this.target.lerp(look, Math.min(1, dt * 4));
    const yaw = this.yaw + this.orbit;
    const h = Math.cos(c.pitch) * this.dist;
    const pos = new THREE.Vector3(this.target.x - Math.sin(yaw) * h, this.target.y + Math.sin(c.pitch) * this.dist, this.target.z - Math.cos(yaw) * h);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      pos.x += (Math.random() - 0.5) * this.shake * 0.6;
      pos.y += (Math.random() - 0.5) * this.shake * 0.6;
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(this.target);

    // fade buildings between camera and moose
    const mp = moose.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
    const dir = mp.clone().sub(pos);
    const len = dir.length();
    this.ray.set(pos, dir.normalize());
    const hit = new THREE.Vector3();
    for (const o of world.occluders) {
      const blocking = !!this.ray.intersectBox(o.box, hit) && hit.distanceTo(pos) < len - 0.5;
      const t = blocking ? 0.22 : 1;
      o.opacity += (t - o.opacity) * Math.min(1, dt * 6);
      for (const m of o.mats) {
        m.opacity = o.opacity;
        m.depthWrite = o.opacity > 0.95;
      }
    }
  }

  /** Movement axes for the moose controller: the camera's ground yaw. */
  get groundYaw() {
    return this.yaw + this.orbit;
  }
}
