// Re: The Moose asset viewer: development only.
// Served by the dev server at /dev/viewer.html. The production build only bundles
// index.html, so nothing here ships with the game.
//
// Every model is taken from a real build of its level (in an off-screen World), so the
// viewer always shows exactly what the game builds: props and people by their in-game
// names, plus anything a level labels with asset() from src/engine/lowpoly.ts.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Audio } from '../src/engine/audio';
import type { AssetKind } from '../src/engine/lowpoly';
import { FollowCam } from '../src/game/camera';
import type { Level, LevelCtx } from '../src/game/level';
import { Moose } from '../src/game/moose';
import { pickup } from '../src/game/traffic';
import { Board, Hud } from '../src/game/ui';
import { World } from '../src/game/world';
import { makeDays } from '../src/levels/days';
import { makeGasStation } from '../src/levels/gasstation';
import { makeMainStreet } from '../src/levels/mainstreet';
import { makeRanch } from '../src/levels/ranch';
import { makeRiver, troutModel } from '../src/levels/river';
import { makeWoods } from '../src/levels/woods';
import { C } from '../src/engine/palette';

type Kind = AssetKind;
interface Asset {
  id: string;
  name: string;
  kind: Kind;
  level: string;
  levelTitle: string;
  source: string;
  obj: THREE.Object3D;
  count: number;
  note?: string;
}

const LEVELS: [() => Level, string][] = [
  [makeWoods, 'src/levels/woods.ts'],
  [makeMainStreet, 'src/levels/mainstreet.ts'],
  [makeGasStation, 'src/levels/gasstation.ts'],
  [makeRanch, 'src/levels/ranch.ts'],
  [makeRiver, 'src/levels/river.ts'],
  [makeDays, 'src/levels/days.ts'],
];
/** Models built by the shared helpers in env.ts. */
const ENV_NAMES = new Set(['Pine tree', 'Boulder', 'Bush', 'Split-rail fence', 'Corral fence', 'Hitching post', 'Street lamp']);
const KIND_ORDER: Kind[] = ['character', 'animal', 'prop', 'vehicle', 'building', 'structure', 'scenery'];
const KIND_LABEL: Record<Kind, string> = {
  character: 'Characters', animal: 'Animals', prop: 'Props', vehicle: 'Vehicles', building: 'Buildings', structure: 'Structures', scenery: 'Scenery',
};

const slug = (s: string) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------- collect

function collect(): Asset[] {
  const assets: Asset[] = [];
  const byId = new Map<string, Asset>();
  const add = (a: Omit<Asset, 'id' | 'count'> & { id?: string }) => {
    const id = a.id ?? `${a.level}/${slug(a.name)}`;
    const have = byId.get(id);
    if (have) {
      have.count++;
      return;
    }
    const full: Asset = { ...a, id, count: 1 };
    byId.set(id, full);
    assets.push(full);
  };

  const audio = new Audio();
  const offscreenUi = document.createElement('div');
  offscreenUi.style.display = 'none';
  document.body.appendChild(offscreenUi);
  let mooseAdded = false;

  for (const [make, file] of LEVELS) {
    const scene = new THREE.Scene();
    const world = new World(scene);
    world.say = () => {};
    const moose = new Moose(world);
    world.moose = moose;
    const ctx: LevelCtx = {
      world, moose, audio,
      board: new Board(offscreenUi, audio),
      hud: new Hud(offscreenUi),
      cam: new FollowCam(new THREE.PerspectiveCamera()),
      complete: () => {},
    };
    const level = make();
    try {
      level.build(ctx);
    } catch (e) {
      console.error(`[viewer] ${level.id} failed to build`, e);
      continue;
    }
    const base = { level: level.id, levelTitle: level.title };

    if (!mooseAdded) {
      mooseAdded = true;
      add({ ...base, id: 'moose/the-moose', name: 'The Moose', kind: 'character', level: 'moose', levelTitle: 'Every level', source: 'src/game/moose.ts', obj: moose.root });
    }
    for (const h of world.humans) add({ ...base, name: h.name, kind: 'character', source: `${file} (look) · src/game/human.ts (model)`, obj: h.obj });
    for (const p of world.props) add({ ...base, name: cap(p.name), kind: 'prop', source: file, obj: p.obj });
    // labelled models (outermost label wins; anything inside a labelled model belongs to it)
    const walk = (o: THREE.Object3D) => {
      const tag = o.userData.asset as { name: string; kind: Kind } | undefined;
      if (tag && !world.props.some((p) => p.obj === o) && !world.humans.some((h) => h.obj === o)) {
        add({ ...base, name: tag.name, kind: tag.kind, source: ENV_NAMES.has(tag.name) || tag.name.endsWith('(building)') ? `src/levels/env.ts (via ${file})` : file, obj: o });
        return;
      }
      for (const c of o.children) walk(c);
    };
    walk(world.root);
    if (level.id === 'river') add({ ...base, name: 'The legendary trout', kind: 'animal', source: `${file} (troutModel)`, obj: troutModel(), note: 'Spawned mid-level, not at build.' });
  }
  // traffic is spawned while playing, so build one of each colour here
  [C.red, C.denim, C.sage, C.mustard].forEach((col, i) => {
    const g = pickup(col);
    add({ level: 'traffic', levelTitle: 'Highway traffic', id: `traffic/pickup-truck-${i + 1}`, name: `Pickup truck ${i + 1}`, kind: 'vehicle', source: 'src/game/traffic.ts (pickup)', obj: g, note: 'Highway traffic, spawned while playing.' });
  });
  return assets;
}

// ---------------------------------------------------------------- scene

const canvas = document.getElementById('c') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdfe9ee);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 500);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.autoRotate = true;
controls.autoRotateSpeed = 1.6;

scene.add(new THREE.HemisphereLight(0xfff6e0, 0x6b7a55, 1.6));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshLambertMaterial({ color: 0xa9b98a }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.002;
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(40, 40, 0x6e7c5a, 0x8a9a70);
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.45;
scene.add(grid);
// 1.8 m reference figure (a person's height), stands beside the model
const ref = new THREE.Group();
const refMat = new THREE.MeshLambertMaterial({ color: 0x4f6d8f, transparent: true, opacity: 0.55 });
ref.add(
  new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.45, 8), refMat).translateY(0.725),
  new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), refMat).translateY(1.63),
);
ref.visible = false;
scene.add(ref);

let current: THREE.Object3D | null = null;
let currentSize = new THREE.Vector3(1, 1, 1);
let wire = false;
/** +1 when the model's front faces +z (people, animals), -1 when it faces -z (buildings and signs face the road). */
let facing = 1;

function resize() {
  const r = canvas.parentElement!.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height;
  const shift = Math.min(170, r.width * 0.14);
  camera.setViewOffset(r.width, r.height, -shift, 0, r.width, r.height);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

function show(a: Asset) {
  if (current) scene.remove(current);
  const o = a.obj.clone(true);
  o.position.set(0, 0, 0);
  o.rotation.set(0, 0, 0);
  o.visible = true;
  o.traverse((m) => {
    m.visible = true;
    if ((m as THREE.Mesh).isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o);
  const c = box.getCenter(new THREE.Vector3());
  o.position.set(-c.x, -box.min.y, -c.z);
  scene.add(o);
  current = o;
  currentSize = box.getSize(new THREE.Vector3());
  // the front is the side its sign text faces; models without text face +z
  let fz = 0;
  const n = new THREE.Vector3();
  o.updateMatrixWorld(true);
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh || !(mesh.material as THREE.MeshLambertMaterial).map) return;
    n.set(0, 0, 1).transformDirection(mesh.matrixWorld);
    const p = (mesh.geometry as THREE.PlaneGeometry).parameters;
    fz += n.z * (p?.width ?? 1) * (p?.height ?? 1);
  });
  facing = fz < -1e-3 ? -1 : 1;
  setWire(wire);
  ref.position.set(currentSize.x / 2 + 0.6, 0, 0);
  // shadow camera fits the model
  const R = Math.max(currentSize.x, currentSize.y, currentSize.z, 1);
  sun.position.set(R * 1.2, R * 2.2, R * 1.6);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -R * 1.5;
  sc.right = sc.top = R * 1.5;
  sc.far = R * 8;
  sc.updateProjectionMatrix();
  frame('front');
  renderInfo(a, o);
}

function frame(view: 'front' | 'side' | 'back' | 'top' | 'keep') {
  const s = currentSize;
  const R = Math.max(s.length() / 2, 0.3);
  const dist = (R / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.25;
  const target = new THREE.Vector3(0, s.y / 2, 0);
  let dir: THREE.Vector3;
  if (view === 'keep') dir = camera.position.clone().sub(controls.target).normalize();
  else if (view === 'front') dir = new THREE.Vector3(0.55 * facing, 0.35, facing);
  else if (view === 'side') dir = new THREE.Vector3(1, 0.12, 0);
  else if (view === 'back') dir = new THREE.Vector3(-0.4 * facing, 0.3, -facing);
  else dir = new THREE.Vector3(0, 1, 0.001);
  controls.target.copy(target);
  camera.position.copy(target).addScaledVector(dir.normalize(), dist);
  camera.near = dist / 100;
  camera.far = dist * 20;
  camera.updateProjectionMatrix();
  controls.update();
}

function setWire(on: boolean) {
  wire = on;
  current?.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      // materials are shared with the off-screen level: clone once so toggling is local
      if (!mat.userData.viewerOwned) {
        const c = mat.clone();
        c.userData.viewerOwned = true;
        mesh.material = c;
      }
    }
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) (mat as THREE.MeshLambertMaterial).wireframe = on;
  });
}

// ---------------------------------------------------------------- UI

const $ = (id: string) => document.getElementById(id)!;
const info = $('info');
const list = $('list');
const q = $('q') as HTMLInputElement;
let assets: Asset[] = [];
let visible: Asset[] = [];
let selected: Asset | null = null;
const kindsOn = new Set<Kind>(KIND_ORDER);

function stats(o: THREE.Object3D) {
  let tris = 0, meshes = 0;
  const mats = new Set<number>();
  o.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (!mesh.isMesh) return;
    meshes++;
    const g = mesh.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
      const col = (mat as THREE.MeshLambertMaterial).color;
      if (col) mats.add(col.getHex());
    }
  });
  return { tris: Math.round(tris), meshes, colors: [...mats] };
}

function renderInfo(a: Asset, o: THREE.Object3D) {
  const s = stats(o);
  const f = (n: number) => n.toFixed(2);
  const swatches = s.colors.slice(0, 14).map((c) => `<span title="#${c.toString(16).padStart(6, '0')}" style="display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:2px;vertical-align:-2px;background:#${c.toString(16).padStart(6, '0')}"></span>`).join('');
  info.hidden = false;
  info.innerHTML = `
    <h2>${a.name}</h2>
    <div class="id">${a.id}</div>
    <dl>
      <dt>Type</dt><dd>${KIND_LABEL[a.kind].replace(/s$/, '')}</dd>
      <dt>Level</dt><dd>${a.levelTitle}${a.count > 1 ? ` · ×${a.count} in level` : ''}</dd>
      <dt>Size (W×H×D)</dt><dd>${f(currentSize.x)} × ${f(currentSize.y)} × ${f(currentSize.z)} m</dd>
      <dt>Geometry</dt><dd>${s.tris.toLocaleString()} triangles · ${s.meshes} parts</dd>
      <dt>Colours</dt><dd>${swatches}</dd>
      <dt>Front</dt><dd>${facing > 0 ? '+z' : '−z (faces the road)'}</dd>
      <dt>Source</dt><dd><code>${a.source}</code></dd>
      ${a.note ? `<dt>Note</dt><dd>${a.note}</dd>` : ''}
    </dl>`;
}

function buildChips() {
  const el = $('kinds');
  el.innerHTML = '';
  for (const k of KIND_ORDER) {
    const n = assets.filter((a) => a.kind === k).length;
    if (!n) continue;
    const chip = document.createElement('span');
    chip.className = 'chip' + (kindsOn.has(k) ? ' on' : '');
    chip.textContent = `${KIND_LABEL[k]} ${n}`;
    chip.onclick = () => {
      if (kindsOn.has(k)) kindsOn.delete(k);
      else kindsOn.add(k);
      buildChips();
      buildList();
    };
    el.appendChild(chip);
  }
}

function buildList() {
  const term = q.value.trim().toLowerCase();
  visible = assets.filter((a) => kindsOn.has(a.kind) && (!term || a.name.toLowerCase().includes(term) || a.id.includes(term)));
  list.innerHTML = '';
  let lastGroup = '';
  for (const a of visible) {
    if (a.levelTitle !== lastGroup) {
      lastGroup = a.levelTitle;
      const g = document.createElement('div');
      g.className = 'group';
      g.textContent = a.levelTitle;
      list.appendChild(g);
    }
    const it = document.createElement('div');
    it.className = 'item' + (a === selected ? ' sel' : '');
    it.innerHTML = `<span class="n">${a.name}${a.count > 1 ? ` <span class="k">×${a.count}</span>` : ''}</span><span class="k">${KIND_LABEL[a.kind].replace(/s$/, '')}</span><span class="id">${a.id}</span>`;
    it.onclick = () => select(a);
    a === selected && requestAnimationFrame(() => it.scrollIntoView({ block: 'nearest' }));
    list.appendChild(it);
  }
}

function select(a: Asset) {
  selected = a;
  history.replaceState(null, '', `#${a.id}`);
  show(a);
  for (const el of list.querySelectorAll('.item')) el.classList.remove('sel');
  const idx = visible.indexOf(a);
  const el = list.querySelectorAll('.item')[idx];
  el?.classList.add('sel');
  el?.scrollIntoView({ block: 'nearest' });
}

function step(d: number) {
  if (!visible.length) return;
  const i = selected ? visible.indexOf(selected) : -1;
  select(visible[(i + d + visible.length) % visible.length]);
}

function toast(msg: string) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 1400);
}

const spinBtn = $('b-spin'), wireBtn = $('b-wire'), refBtn = $('b-ref'), gridBtn = $('b-grid');
const toggleSpin = () => { controls.autoRotate = !controls.autoRotate; spinBtn.classList.toggle('on', controls.autoRotate); };
const toggleWire = () => { setWire(!wire); wireBtn.classList.toggle('on', wire); };
const toggleRef = () => { ref.visible = !ref.visible; refBtn.classList.toggle('on', ref.visible); };
const toggleGrid = () => { grid.visible = !grid.visible; gridBtn.classList.toggle('on', grid.visible); };
const copyId = () => {
  if (!selected) return;
  navigator.clipboard?.writeText(selected.id).then(() => toast(`Copied ${selected!.id}`), () => toast(selected!.id));
};
spinBtn.onclick = toggleSpin;
wireBtn.onclick = toggleWire;
refBtn.onclick = toggleRef;
gridBtn.onclick = toggleGrid;
$('b-copy').onclick = copyId;
$('b-front').onclick = () => frame('front');
$('b-side').onclick = () => frame('side');
$('b-back').onclick = () => frame('back');
$('b-top').onclick = () => frame('top');
q.oninput = () => buildList();
// stop auto-rotate while the user drags, resume after
controls.addEventListener('start', () => { if (controls.autoRotate) { controls.autoRotate = false; spinBtn.dataset.resume = '1'; } });
controls.addEventListener('end', () => { if (spinBtn.dataset.resume) { delete spinBtn.dataset.resume; setTimeout(() => { controls.autoRotate = true; spinBtn.classList.add('on'); }, 2500); spinBtn.classList.remove('on'); } });

addEventListener('keydown', (e) => {
  if (e.target === q) {
    if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); q.blur(); step(selected && visible.includes(selected) ? 1 : 0); }
    return;
  }
  const k = e.key.toLowerCase();
  if (k === 'arrowdown' || k === 'j') { e.preventDefault(); step(1); }
  else if (k === 'arrowup' || k === 'k') { e.preventDefault(); step(-1); }
  else if (k === 'r') toggleSpin();
  else if (k === 'w') toggleWire();
  else if (k === 'h') toggleRef();
  else if (k === 'g') toggleGrid();
  else if (k === 'c') copyId();
  else if (k === 'f') frame('keep');
  else if (k === '1') frame('front');
  else if (k === '2') frame('side');
  else if (k === '3') frame('back');
  else if (k === '4') frame('top');
  else if (k === '/') { e.preventDefault(); q.focus(); }
});

// ---------------------------------------------------------------- go

resize();
requestAnimationFrame(() => {
  assets = collect().sort((a, b) => {
    const lv = ['moose', ...LEVELS.map(([m]) => m().id), 'traffic'];
    return lv.indexOf(a.level) - lv.indexOf(b.level) || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name);
  });
  $('loading').remove();
  buildChips();
  buildList();
  const fromHash = assets.find((a) => a.id === decodeURIComponent(location.hash.slice(1)));
  select(fromHash ?? assets[0]);
  (window as unknown as { viewer: unknown }).viewer = { assets: () => assets.map((a) => ({ id: a.id, name: a.name, kind: a.kind, count: a.count })), select: (id: string) => { const a = assets.find((x) => x.id === id); if (a) select(a); return !!a; } };
});
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
