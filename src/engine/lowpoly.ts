import * as THREE from 'three';

// Low-poly helpers (design.dai "Low Polygon"): every mesh is flat-shaded,
// non-indexed geometry so each facet gets its own normal and the polygon
// edges read clearly between colors. Optional vertex jitter breaks up
// perfect primitives; it is keyed on the vertex position so shared corners
// move together and the surface stays closed.

const matCache = new Map<string, THREE.MeshLambertMaterial>();

export function mat(color: number, emissive = 0): THREE.MeshLambertMaterial {
  const key = `${color}:${emissive}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true, emissive });
    matCache.set(key, m);
  }
  return m;
}

function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(Math.round(x * 1000), 73856093) ^ Math.imul(Math.round(y * 1000), 19349663) ^ Math.imul(Math.round(z * 1000), 83492791) ^ Math.imul(seed, 2654435761);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function facet(g: THREE.BufferGeometry, jitter = 0, seed = 1): THREE.BufferGeometry {
  const geo = g.index ? g.toNonIndexed() : g;
  if (g.index) g.dispose();
  if (jitter > 0) {
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(
        i,
        x + (hash3(x, y, z, seed) - 0.5) * jitter,
        y + (hash3(x, y, z, seed + 7) - 0.5) * jitter,
        z + (hash3(x, y, z, seed + 13) - 0.5) * jitter,
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function mesh(geo: THREE.BufferGeometry, color: number, opts: { jitter?: number; seed?: number; shadow?: boolean } = {}): THREE.Mesh {
  const m = new THREE.Mesh(facet(geo, opts.jitter ?? 0, opts.seed ?? 1), mat(color));
  m.castShadow = opts.shadow ?? true;
  m.receiveShadow = true;
  return m;
}

type V3 = [number, number, number];

function place<T extends THREE.Object3D>(o: T, pos?: V3, rot?: V3): T {
  if (pos) o.position.set(pos[0], pos[1], pos[2]);
  if (rot) o.rotation.set(rot[0], rot[1], rot[2]);
  return o;
}

export function box(w: number, h: number, d: number, color: number, pos?: V3, rot?: V3, jitter = 0, seed = 1) {
  return place(mesh(new THREE.BoxGeometry(w, h, d), color, { jitter, seed }), pos, rot);
}

export function cyl(rTop: number, rBot: number, h: number, seg: number, color: number, pos?: V3, rot?: V3, jitter = 0, seed = 1) {
  return place(mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), color, { jitter, seed }), pos, rot);
}

export function cone(r: number, h: number, seg: number, color: number, pos?: V3, rot?: V3, jitter = 0, seed = 1) {
  return place(mesh(new THREE.ConeGeometry(r, h, seg), color, { jitter, seed }), pos, rot);
}

export function ico(r: number, detail: number, color: number, pos?: V3, scale?: V3, jitter = 0, seed = 1) {
  const m = place(mesh(new THREE.IcosahedronGeometry(r, detail), color, { jitter, seed }), pos);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  return m;
}

export function dodeca(r: number, color: number, pos?: V3, scale?: V3, jitter = 0, seed = 1) {
  const m = place(mesh(new THREE.DodecahedronGeometry(r, 0), color, { jitter, seed }), pos);
  if (scale) m.scale.set(scale[0], scale[1], scale[2]);
  return m;
}

/** A flat plate from a 2D outline (used for antlers, signs). */
export function plate(points: [number, number][], depth: number, color: number) {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  return mesh(geo, color);
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  for (const c of children) g.add(c);
  return g;
}

/** Deterministic random for level dressing. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A canvas texture with text, for signs and the bulletin board in-world. */
export function textPlane(lines: string[], w: number, h: number, bg: string, fg: string, font = 'bold 64px Georgia') {
  // 1024 px wide; the font size given is its size on a 512 px-wide sign, shrunk as needed so every line fits
  const W = 1024;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = Math.max(32, Math.round((W * h) / w));
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  let size = (m ? Number(m[1]) : 64) * (W / 512);
  const setSize = (px: number) => (ctx.font = m ? font.replace(m[0], `${px}px`) : `bold ${px}px Georgia`);
  setSize(size);
  const LEADING = 1.18;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width), 1);
  const fit = Math.min(1, (cv.width * 0.88) / widest, (cv.height * 0.84) / (lines.length * size * LEADING));
  size = Math.floor(size * fit);
  setSize(size);
  const lh = size * LEADING;
  const top = cv.height / 2 - (lh * (lines.length - 1)) / 2;
  lines.forEach((l, i) => ctx.fillText(l, cv.width / 2, top + lh * i));
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
}

/** Asset-viewer categories (dev tool only: dev/viewer.html). */
export type AssetKind = 'character' | 'animal' | 'prop' | 'vehicle' | 'building' | 'structure' | 'scenery';

/**
 * Label a model for the dev asset viewer. A plain userData tag: no effect on the game.
 * Give the model a name a reviewer can refer to; models with the same name in a level are shown once.
 */
export function asset<T extends THREE.Object3D>(o: T, name: string, kind: AssetKind): T {
  o.userData.asset = { name, kind };
  return o;
}
