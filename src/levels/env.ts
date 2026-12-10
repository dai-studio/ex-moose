import * as THREE from 'three';
import { asset, box, cone, cyl, dodeca, group, ico, mesh, rng, textPlane } from '../engine/lowpoly';
import { C } from '../engine/palette';
import type { World } from '../game/world';

// Shared low-poly scenery builders.

export function ground(w: World, width: number, depth: number, color: number, cx = 0, cz = 0) {
  const geo = new THREE.PlaneGeometry(width, depth, Math.round(width / 4), Math.round(depth / 4));
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const r = rng(7);
  for (let i = 0; i < p.count; i++) p.setY(i, (r() - 0.5) * 0.12 - 0.06);
  const m = mesh(geo, color, { shadow: false });
  m.position.set(cx, 0, cz);
  w.root.add(m);
  return m;
}

/** Flat strip (road, trail, boardwalk visual) along a polyline. */
export function strip(w: World, pts: [number, number][], width: number, color: number, y = 0.02) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const m = box(width, 0.04, len + width * 0.6, color, [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, Math.atan2(x1 - x0, z1 - z0), 0]);
    m.castShadow = false;
    w.root.add(m);
  }
}

export function mountains(w: World, cx: number, cz: number, radius: number, seed = 3) {
  const r = rng(seed);
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + r() * 0.2;
    const d = radius + r() * 40;
    const h = 30 + r() * 45;
    const far = r() > 0.5;
    const m = cone(18 + r() * 22, h, 5 + Math.floor(r() * 3), far ? C.mountainFar : C.mountain, [cx + Math.cos(a) * d, h / 2 - 2, cz + Math.sin(a) * d], [0, r() * 3, 0], 4, i);
    m.castShadow = false;
    w.root.add(m);
    if (h > 50) {
      const cap = cone(18 * 0.35 + 2, h * 0.3, 5, C.snow, [m.position.x, h - h * 0.15 - 2.2, m.position.z], [0, m.rotation.y, 0], 1, i);
      cap.castShadow = false;
      w.root.add(cap);
    }
  }
}

export function tree(w: World, x: number, z: number, s = 1, seed = 1, collide = true) {
  const g = group(
    cyl(0.18 * s, 0.28 * s, 1.4 * s, 5, C.woodDark, [0, 0.7 * s, 0]),
    cone(1.7 * s, 2.6 * s, 6, C.pine, [0, 2.2 * s, 0], [0, seed, 0], 0.25 * s, seed),
    cone(1.35 * s, 2.3 * s, 6, C.pineLight, [0, 3.4 * s, 0], [0, seed * 2, 0], 0.2 * s, seed + 1),
    cone(0.9 * s, 2.0 * s, 6, C.pine, [0, 4.6 * s, 0], [0, seed * 3, 0], 0.15 * s, seed + 2),
  );
  g.position.set(x, 0, z);
  w.root.add(asset(g, 'Pine tree', 'scenery'));
  if (collide) w.addCircle(x, z, 0.45 * s);
  return g;
}

export function rock(w: World, x: number, z: number, s = 1, seed = 1, collide = true) {
  const m = dodeca(0.8 * s, C.stone, [x, 0.3 * s, z], [1.2, 0.7, 1], 0.3 * s, seed);
  m.rotation.y = seed;
  w.root.add(asset(m, 'Boulder', 'scenery'));
  if (collide && s > 0.8) w.addCircle(x, z, 0.8 * s, 0.6 * s);
  return m;
}

export function bush(w: World, x: number, z: number, s = 1, color: number = C.grassDark, seed = 1) {
  const m = ico(0.7 * s, 0, color, [x, 0.45 * s, z], [1.2, 0.8, 1.1], 0.2 * s, seed);
  w.root.add(asset(m, 'Bush', 'scenery'));
  return m;
}

export function fence(w: World, x0: number, z0: number, x1: number, z1: number, collide = true, h = 1.2) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(len / 2.5));
  const yaw = Math.atan2(x1 - x0, z1 - z0);
  const f = new THREE.Group();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    f.add(box(0.16, h, 0.16, C.woodDark, [x0 + (x1 - x0) * t, h / 2, z0 + (z1 - z0) * t]));
  }
  for (const y of [h * 0.38, h * 0.8]) f.add(box(0.08, 0.14, len, C.wood, [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, yaw, 0]));
  w.root.add(asset(f, h > 1.3 ? 'Corral fence' : 'Split-rail fence', 'structure'));
  if (collide) {
    const minX = Math.min(x0, x1) - 0.15, maxX = Math.max(x0, x1) + 0.15, minZ = Math.min(z0, z1) - 0.15, maxZ = Math.max(z0, z1) + 0.15;
    w.boxes.push({ minX, maxX, minZ, maxZ, bottom: 0, top: h, enabled: true });
  }
}

export function sign(lines: string[], w: number, h: number, bg = '#f4ecd6', fg = '#2a2724', font?: string) {
  return textPlane(lines, w, h, bg, fg, font);
}

export interface ShopOpts {
  x0: number; x1: number;
  /** Front wall z; the building extends away from the street. */
  front: number;
  depth: number;
  /** +1: building extends to +z (north side of street); -1: to -z. */
  dir: 1 | -1;
  height: number;
  color: number;
  trim: number;
  name: string;
  /** Door gaps on the front wall: [x, width]. Narrow (≤1.1) keeps the moose out. */
  doors?: [number, number][];
  /** Extra door gaps on the back wall. */
  backDoors?: [number, number][];
  /** Big front windows: [x, width]. */
  windows?: [number, number][];
  awning?: number;
  /** Solid block (no interior). */
  solid?: boolean;
  signColor?: string;
}

/** Old false-front storefront. Hollow with walls unless solid. Registers as a camera occluder. */
export function shop(w: World, o: ShopOpts) {
  const g = new THREE.Group();
  const cx = (o.x0 + o.x1) / 2, width = o.x1 - o.x0;
  const back = o.front + o.dir * o.depth;
  const cz = (o.front + back) / 2;
  const T = 0.3;
  const zf = o.front + o.dir * T / 2, zb = back - o.dir * T / 2;
  // walls (visual + collision)
  const wall = (x0: number, x1: number, z: number, gaps: [number, number][] = []) => {
    const segs: [number, number][] = [];
    let cur = x0;
    for (const [gx, gw] of [...gaps].sort((a, b) => a[0] - b[0])) {
      if (gx - gw / 2 > cur) segs.push([cur, gx - gw / 2]);
      cur = gx + gw / 2;
      g.add(box(gw, o.height - 2.6, T, o.color, [gx, 2.6 + (o.height - 2.6) / 2, z])); // lintel
    }
    if (cur < x1) segs.push([cur, x1]);
    for (const [a, b] of segs) {
      g.add(box(b - a, o.height, T, o.color, [(a + b) / 2, o.height / 2, z], undefined, 0.02));
      w.boxes.push({ minX: a, maxX: b, minZ: z - T / 2, maxZ: z + T / 2, bottom: 0, top: o.height, enabled: true });
    }
  };
  if (o.solid) {
    g.add(box(width, o.height, o.depth, o.color, [cx, o.height / 2, cz], undefined, 0.02));
    w.addBox(cx, cz, width, o.depth, o.height);
  } else {
    wall(o.x0, o.x1, zf, o.doors);
    wall(o.x0, o.x1, zb, o.backDoors);
    for (const x of [o.x0 + T / 2, o.x1 - T / 2]) {
      g.add(box(T, o.height, o.depth, o.color, [x, o.height / 2, cz]));
      w.boxes.push({ minX: x - T / 2, maxX: x + T / 2, minZ: Math.min(o.front, back), maxZ: Math.max(o.front, back), bottom: 0, top: o.height, enabled: true });
    }
    // floor + roof
    const floor = box(width - 0.4, 0.06, o.depth - 0.4, C.woodLight, [cx, 0.03, cz]);
    floor.castShadow = false;
    g.add(floor);
    g.add(box(width + 0.3, 0.25, o.depth + 0.3, C.woodDark, [cx, o.height + 0.1, cz]));
  }
  // false front facade
  const ff = o.height + 2.2;
  // stagger each facade's depth (adjacent shops' widened fronts overlap at their shared edge).
  // Staggered inward only, so a facade never covers decor the level placed in front of the shop.
  const stagger = (Math.abs(Math.round(o.x0 * 7 + o.x1 * 3)) % 4) * 0.03;
  const fz = o.front - o.dir * (0.05 - stagger);
  /** z of the facade's outer face: put doors, numbers and other decor in front of this */
  const face = fz - o.dir * 0.125;
  // the false front rises above the roofline (the front wall covers below it)
  const fb = o.solid ? 0 : o.height - 0.3;
  g.add(box(width + 0.4, ff - fb, 0.25, o.color, [cx, (ff + fb) / 2, fz], undefined, 0.02));
  g.add(box(width + 0.8, 0.3, 0.45, o.trim, [cx, ff + 0.1, fz]));
  g.add(box(width + 0.5, 0.2, 0.35, o.trim, [cx, o.height + 0.2, fz]));
  // sign
  const s = sign([o.name], Math.min(width - 1, 9), 1.3, o.signColor ?? '#f4ecd6', '#2a2724', 'bold 72px Georgia');
  s.position.set(cx, o.height + 1.2, fz - o.dir * 0.17);
  s.rotation.y = o.dir === 1 ? Math.PI : 0;
  g.add(s);
  // windows and doors (visual)
  for (const [x, ww] of o.windows ?? []) {
    g.add(box(ww, 1.7, 0.1, C.glass, [x, 1.75, fz - o.dir * 0.12]));
    g.add(box(ww + 0.25, 0.18, 0.2, o.trim, [x, 0.85, fz - o.dir * 0.15]));
  }
  for (const [x, dw] of o.doors ?? []) {
    g.add(box(dw + 0.3, 0.2, 0.3, o.trim, [x, 2.65, fz - o.dir * 0.1]));
  }
  if (o.awning) {
    const aw = box(width - 0.5, 0.12, 2.4, o.awning, [cx, 3.2, o.front - o.dir * 1.2], [o.dir * -0.18, 0, 0]);
    g.add(aw);
  }
  w.root.add(asset(g, `${o.name} (building)`, 'building'));
  w.addOccluder(g);
  return { group: g, cx, cz, back, face };
}

/** Raised wooden boardwalk (walkable surface). */
export function boardwalk(w: World, x0: number, x1: number, z0: number, z1: number) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, wd = x1 - x0, d = Math.abs(z1 - z0);
  const m = box(wd, 0.15, d, C.woodLight, [cx, 0.075, cz]);
  m.castShadow = false;
  w.root.add(m);
  for (let x = x0 + 1; x < x1; x += 1.2) {
    const l = box(0.04, 0.02, d, C.wood, [x, 0.155, cz]);
    l.castShadow = false;
    w.root.add(l);
  }
  w.addBox(cx, cz, wd, d, 0.15, { surface: true });
}

export function hitchingPost(w: World, x: number, z: number) {
  w.root.add(asset(group(box(0.15, 1.1, 0.15, C.woodDark, [x - 1, 0.55, z]), box(0.15, 1.1, 0.15, C.woodDark, [x + 1, 0.55, z]), box(2.2, 0.12, 0.12, C.wood, [x, 0.95, z])), 'Hitching post', 'structure'));
}

export function lamp(w: World, x: number, z: number) {
  w.root.add(asset(group(cyl(0.07, 0.1, 4, 6, C.black, [x, 2, z]), box(0.4, 0.5, 0.4, C.mustard, [x, 4.1, z])), 'Street lamp', 'structure'));
  w.addCircle(x, z, 0.15, 4);
}
