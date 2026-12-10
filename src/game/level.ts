import type { Audio } from '../engine/audio';
import type { CamConfig, FollowCam } from './camera';
import type { Moose } from './moose';
import type { Board, ComplaintDef, Hud } from './ui';
import type { World } from './world';

// design.dai "Level Structure": walk in from the edge, learn routines,
// solve complaints in any order, finish the final one, exit.

export interface LevelCtx {
  world: World;
  moose: Moose;
  board: Board;
  hud: Hud;
  audio: Audio;
  cam: FollowCam;
  /** Finish the level (after the final complaint is filed). */
  complete(): void;
}

export interface Level {
  id: string;
  title: string;
  subtitle: string;
  /** Board header HTML. */
  heading: string;
  complaints: ComplaintDef[];
  spawn: [number, number, number];
  camera: CamConfig;
  /** Item that goes to the Moose Stash. */
  trophy?: string;
  build(ctx: LevelCtx): void;
  update(ctx: LevelCtx, dt: number): void;
  onFinalUnlocked?(ctx: LevelCtx): void;
  /** Level-specific flags to persist (doors unlocked, etc.). */
  saveState?(): Record<string, unknown>;
  /** Re-apply saved flags after a reload; runs after the board has its filed complaints back. */
  restoreState?(ctx: LevelCtx, state: Record<string, unknown>): void;
  /** Test hook: internal state snapshot. */
  debug?(): unknown;
}
