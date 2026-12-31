import * as THREE from 'three';
import type { Moose } from './moose';
import type { World } from './world';

// design.dai "Camera": third-person, behind and above, high angle. Trails the
// moose, and can be turned a full 360° to look around. Pulls back in the open,
// tightens in alleys and interiors.

/** Seconds of walking before the camera trails again after the player turns it. */
const LOOK_HOLD = 1.2;
/** How eagerly the view swings behind the moose (per second), walking and standing. */
const TRAIL_WALK = 0.55;
const TRAIL_IDLE = 1.6;
/** Fastest the view swings by itself (radians per second). */
const TRAIL_MAX = 1.6;

export interface CamConfig {
  distance: number;
  pitch: number;
  /** Optional per-position distance override (tight spaces). */
  distanceAt?: (p: THREE.Vector3) => number | undefined;
}

export class FollowCam {
  /** Ground direction the camera looks (radians, 0 = +Z). */
  yaw = 0;
  /** Counts down while walking after the player turns the camera; trailing waits for it. */
  private lookT = 0;
  /** Current speed of the automatic swing, eased so it never jerks. */
  private swing = 0;
  dist = 13;
  target = new THREE.Vector3();
  shake = 0;
  /** Title-screen portrait: 1 frames the moose close up on the right of the screen. */
  portrait = 0;
  portraitOn = false;
  /** Extra yaw of the portrait shot, circling the moose. */
  private spin = 0;
  cfg: CamConfig = { distance: 13, pitch: 0.82 };
  private ray = new THREE.Ray();

  constructor(public camera: THREE.PerspectiveCamera) {}

  configure(cfg: CamConfig, moose: Moose) {
    this.cfg = cfg;
    this.yaw = moose.yaw;
    this.lookT = 0;
    this.swing = 0;
    this.dist = cfg.distance;
    this.target.copy(moose.pos).add(new THREE.Vector3(0, 1.6, 0));
  }

  /** Start the title-screen portrait: a slow circle that opens on the moose's three-quarter front. */
  startPortrait(moose: Moose) {
    this.portraitOn = true;
    this.portrait = 1;
    const want = moose.yaw + Math.PI - 0.75;
    const d = want - this.yaw;
    this.spin = Math.atan2(Math.sin(d), Math.cos(d));
  }

  update(dt: number, moose: Moose, orbitInput: number, move: { x: number; y: number }, world: World) {
    const c = this.cfg;
    this.portrait += ((this.portraitOn ? 1 : 0) - this.portrait) * Math.min(1, dt * 2.2);
    if (this.portrait < 0.002) this.portrait = 0;
    const f = this.portrait * this.portrait * (3 - 2 * this.portrait);
    if (this.portraitOn) this.spin += dt * 0.12;
    this.trail(dt, moose, orbitInput, move);

    const want = c.distanceAt?.(moose.pos) ?? c.distance;
    this.dist += (want - this.dist) * Math.min(1, dt * 1.5);
    const look = moose.pos.clone().add(new THREE.Vector3(0, 1.6, 0)).addScaledVector(moose.forward(), Math.min(2, Math.abs(moose.speed) * 0.5));
    this.target.lerp(look, Math.min(1, dt * 4));
    const yaw = this.yaw + this.spin * f;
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
      // Up close the camera can sit inside the box itself (above the ceiling, below the top of a
      // false front). The ray then only reports where it leaves the box, so check for that first.
      const inside = o.box.distanceToPoint(pos) < 0.3;
      const blocking = inside || (!!this.ray.intersectBox(o.box, hit) && hit.distanceTo(pos) < len - 0.5);
      const t = blocking ? 0.07 : 1;
      o.opacity += (t - o.opacity) * Math.min(1, dt * 6);
      for (const m of o.mats) {
        m.opacity = o.opacity;
        m.depthWrite = o.opacity > 0.95;
      }
    }
  }

  /** Swing behind the moose, unless the player is looking around or walking toward the camera. */
  private trail(dt: number, moose: Moose, orbitInput: number, move: { x: number; y: number }) {
    const walking = Math.hypot(move.x, move.y) > 0.1;
    let want = 0;
    if (Math.abs(orbitInput) > 1e-4) {
      this.yaw += orbitInput;
      this.lookT = LOOK_HOLD;
      this.swing = 0;
    } else {
      // standing still, a view the player chose stays put
      if (walking) this.lookT = Math.max(0, this.lookT - dt);
      if (this.lookT === 0) {
        const d = moose.yaw - this.yaw;
        const diff = Math.atan2(Math.sin(d), Math.cos(d));
        // Walking is camera-relative: trailing while the moose heads for the camera would spin both forever.
        const ease = walking ? Math.max(0, 1 + 1.5 * Math.min(0, move.y)) * TRAIL_WALK : TRAIL_IDLE;
        want = THREE.MathUtils.clamp(diff * ease, -TRAIL_MAX, TRAIL_MAX);
      }
    }
    this.swing += (want - this.swing) * Math.min(1, dt * 6);
    this.yaw += this.swing * dt;
  }

  /** Movement axes for the moose controller: the camera's ground yaw (ignoring the title-screen sweep). */
  get groundYaw() {
    return this.yaw;
  }
}
