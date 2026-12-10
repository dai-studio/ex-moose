// Saved progress (localStorage): which level, what's filed, where the moose is.

export interface SaveData {
  v: 1;
  /** Level index, with its id as a cross-check in case the level order changes. */
  level: number;
  levelId: string;
  /** True when the level should start fresh at its spawn (e.g. right after completing the previous one). */
  fresh: boolean;
  filed: string[];
  pos: [number, number, number];
  yaw: number;
  /** Camera orbit around the level's base view. */
  cam?: number;
  worn: string[];
  holding: string | null;
  time: number;
  /** Level-specific flags from Level.saveState(). */
  state?: Record<string, unknown>;
}

const KEY = 'saddle-creek-save-v1';

export function readSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SaveData;
    if (s?.v !== 1 || typeof s.level !== 'number' || !Array.isArray(s.filed)) return null;
    return s;
  } catch {
    return null;
  }
}

export function writeSave(s: SaveData) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage full or blocked (private mode): play on without saving
  }
}

export function clearSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
