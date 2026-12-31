import * as THREE from 'three';
import type { Moose } from './moose';
import type { World } from './world';

// design.dai "Camera": third-person, behind and above, high angle, free 360°
// orbit. Pulls back in the open, tightens in alleys and interiors.

export interface CamConfig {
  /** Direction the camera looks (radians, 0 = +Z). */
  baseYaw: number;
  /** The view slowly settles behind the moose while it walks away from the camera. */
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
  /** Title-screen portrait: 1 frames the moose close up on the right of the screen. */
  portrait = 0;
  portraitOn = false;
  /** Extra yaw of the portrait shot, circling the moose. */
  private spin = 0;
  cfg: CamConfig = { baseYaw: 0, follow: false, distance: 13, pitch: 0.82 };
  private ray = new THREE.Ray();

  constructor(public camera: THREE.PerspectiveCamera) {}

  configure(cfg: CamConfig, moose: Moose) {
    this.cfg = cfg;
    this.yaw = cfg.follow ? moose.yaw : cfg.baseYaw;
    this.orbit = 0;
    this.dist = cfg.distance;
    this.target.copy(moose.pos).add(new THREE.Vector3(0, 1.6, 0));
  }

  /** Start the title-screen portrait: a slow circle that opens on the moose's three-quarter front. */
  startPortrait(moose: Moose) {
    this.portraitOn = true;
    this.portrait = 1;
    const want = moose.yaw + Math.PI - 0.75;
    const d = want - (this.yaw + this.orbit);
    this.spin = Math.atan2(Math.sin(d), Math.cos(d));
  }

  update(dt: number, moose: Moose, orbitInput: number, world: World) {
    const c = this.cfg;
    this.portrait += ((this.portraitOn ? 1 : 0) - this.portrait) * Math.min(1, dt * 2.2);
    if (this.portrait < 0.002) this.portrait = 0;
    const f = this.portrait * this.portrait * (3 - 2 * this.portrait);
    if (this.portraitOn) this.spin += dt * 0.12;
    if (c.follow) {
      if (Math.abs(moose.speed) > 0.5 && Math.abs(orbitInput) < 1e-4) {
        // Settle the whole view (yaw + orbit) behind the moose. Chasing with yaw alone keeps the
        // orbit offset, and since walking is camera-relative the moose would circle forever.
        // Walking sideways or toward the camera doesn't turn the view, for the same reason.
        let diff = moose.yaw - (this.yaw + this.orbit);
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.yaw += diff * Math.max(0, Math.cos(diff)) * Math.min(1, dt * 0.6);
      }
    } else this.yaw = c.baseYaw;
    // free 360° orbit: the view stays wherever the player leaves it
    this.orbit = Math.atan2(Math.sin(this.orbit + orbitInput), Math.cos(this.orbit + orbitInput));

    const want = c.distanceAt?.(moose.pos) ?? c.distance;
    this.dist += (want - this.dist) * Math.min(1, dt * 1.5);
    const look = moose.pos.clone().add(new THREE.Vector3(0, 1.6, 0)).addScaledVector(moose.forward(), Math.min(2, Math.abs(moose.speed) * 0.5));
    this.target.lerp(look, Math.min(1, dt * 4));
    const yaw = this.yaw + this.orbit + this.spin * f;
    const dist = this.dist + (9 - this.dist) * f;
    const pitch = c.pitch + (0.3 - c.pitch) * f;
    // portrait: aim left of the moose so it sits in the right third, clear of the title card
    const cam = this.camera;
    const halfW = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * cam.aspect * dist;
    const side = halfW * 0.4 * f * Math.min(1, Math.max(0, (cam.aspect - 1) / 0.5));
    const aim = this.target.clone().add(new THREE.Vector3(Math.cos(yaw) * side, -0.3 * f, -Math.sin(yaw) * side));
    const h = Math.cos(pitch) * dist;
    const pos = new THREE.Vector3(aim.x - Math.sin(yaw) * h, aim.y + Math.sin(pitch) * dist, aim.z - Math.cos(yaw) * h);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      pos.x += (Math.random() - 0.5) * this.shake * 0.6;
      pos.y += (Math.random() - 0.5) * this.shake * 0.6;
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(aim);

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
    return this.yaw + this.orbit + this.spin * this.portrait;
  }
}
