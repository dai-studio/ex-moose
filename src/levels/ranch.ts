import * as THREE from 'three';
import { asset, box, cone, cyl, group, ico, rng } from '../engine/lowpoly';
import { C } from '../engine/palette';
import { addHuman, type Human } from '../game/human';
import type { Level, LevelCtx } from '../game/level';
import { pickup } from '../game/traffic';
import { inZone, zone, type Prop, type StaticBox, type StaticCircle, type World } from '../game/world';
import { bush, fence, ground, mountains, shop, sign, strip, tree } from './env';

// design.dai "Level 3: Feed Store and Ranch".
// Dirt lane along X (z = 0). North of it: Hank's Feed & Seed and the hay
// stack (west), the Bar-W corral with Duchess's stable on its north side
// (centre), the windmill tank and the chicken run (east).

const CORRAL = zone(4, 14, 20, 16); // x -6..14, z 6..22
const STALL = zone(4, 26, 11.4, 7.4);
const RUN = zone(30, 18.5, 10, 11); // x 25..35, z 13..24
const GATE_X = 4;

interface Chicken {
  obj: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
  retargetT: number;
  peck: number;
}

function chickenModel(color: number) {
  return group(
    ico(0.2, 0, color, [0, 0.28, 0], [1, 0.9, 1.25], 0.02),
    ico(0.11, 0, color, [0, 0.48, 0.17]),
    box(0.04, 0.07, 0.1, C.red, [0, 0.6, 0.16]),
    cone(0.035, 0.08, 4, C.mustard, [0, 0.47, 0.3], [Math.PI / 2, 0, 0]),
    cone(0.09, 0.16, 4, color, [0, 0.36, -0.24], [-0.9, 0, 0]),
    box(0.03, 0.16, 0.03, C.mustard, [0.06, 0.08, 0]),
    box(0.03, 0.16, 0.03, C.mustard, [-0.06, 0.08, 0]),
  );
}

function horseModel() {
  const coat = 0x8b4a2b, dark = 0x3b2417, muzzle = 0x6e3a22;
  // neck: a tapered, deep-but-narrow column rising forward from the withers
  const NECK_TILT = 0.62; // from vertical, toward the front
  const neckBase: [number, number, number] = [0, 1.62, 0.78], NECK_LEN = 1.05;
  const nd = [0, Math.cos(NECK_TILT), Math.sin(NECK_TILT)];
  const neckMid: [number, number, number] = [0, neckBase[1] + nd[1] * NECK_LEN / 2, neckBase[2] + nd[2] * NECK_LEN / 2];
  const poll: [number, number, number] = [0, neckBase[1] + nd[1] * NECK_LEN, neckBase[2] + nd[2] * NECK_LEN];
  const neck = cyl(0.17, 0.34, NECK_LEN, 6, coat, neckMid, [NECK_TILT, 0, 0], 0.02);
  neck.scale.x = 0.62;
  // mane along the crest (behind/above the neck's axis)
  const crest = [0, nd[2], -nd[1]]; // perpendicular to the neck, pointing up and back
  const mane = box(0.07, NECK_LEN * 0.95, 0.16, dark, [0, neckMid[1] + crest[1] * 0.17, neckMid[2] + crest[2] * 0.17], [NECK_TILT, 0, 0]);
  // head: long, angled nose-down, wide at the cheeks and narrow at the muzzle
  const HEAD_ANGLE = 2.2; // axis rotated from +y: points forward and down
  const HEAD_LEN = 0.78;
  const hd = [0, Math.cos(HEAD_ANGLE), Math.sin(HEAD_ANGLE)];
  const headStart: [number, number, number] = [0, poll[1] + 0.02, poll[2] + 0.06];
  const headMid: [number, number, number] = [0, headStart[1] + hd[1] * HEAD_LEN / 2, headStart[2] + hd[2] * HEAD_LEN / 2];
  const nose: [number, number, number] = [0, headStart[1] + hd[1] * HEAD_LEN, headStart[2] + hd[2] * HEAD_LEN];
  const head = cyl(0.11, 0.17, HEAD_LEN, 6, coat, headMid, [HEAD_ANGLE, 0, 0], 0.02);
  head.scale.x = 0.8;
  const g = group(
    ico(1, 1, coat, [0, 1.45, 0], [0.45, 0.48, 1.05], 0.03, 2),
    neck, mane,
    ico(1, 0, coat, [0, headStart[1] - 0.06, headStart[2] + 0.02], [0.15, 0.17, 0.2]), // cheeks/jowl
    head,
    ico(1, 0, muzzle, nose, [0.12, 0.11, 0.13]), // soft muzzle
    box(0.06, 0.14, 0.12, dark, [0, poll[1] + 0.12, poll[2] + 0.12], [0.9, 0, 0]), // forelock
    cone(0.05, 0.2, 4, coat, [0.07, poll[1] + 0.17, poll[2] - 0.02], [-0.25, 0, -0.2]), // ears
    cone(0.05, 0.2, 4, coat, [-0.07, poll[1] + 0.17, poll[2] - 0.02], [-0.25, 0, 0.2]),
    box(0.03, 0.05, 0.06, dark, [0.13, headStart[1] - 0.04, headStart[2] + 0.12]), // eyes
    box(0.03, 0.05, 0.06, dark, [-0.13, headStart[1] - 0.04, headStart[2] + 0.12]),
    cone(0.1, 0.7, 4, dark, [0, 1.45, -1.1], [-2.4, 0, 0]),
  );
  const legs: THREE.Group[] = [];
  for (const [x, z] of [[0.2, 0.7], [-0.2, 0.7], [0.2, -0.7], [-0.2, -0.7]]) {
    const l = group(box(0.14, 1.15, 0.16, coat, [0, -0.55, 0]), box(0.19, 0.12, 0.22, dark, [0, -1.12, 0.01]));
    l.position.set(x, 1.15, z);
    g.add(l);
    legs.push(l);
  }
  return { g, legs };
}

export function makeRanch(): Level {
  let wes: Human, hank: Human, buyer: Human | null = null;
  let ribbon: Prop;
  const topBales: Prop[] = [];
  let gateOpen = true, gateCol: StaticBox, gateMesh: THREE.Group;
  let runOpen = false, runCol: StaticBox, runGate: THREE.Group;
  let stallOpen = false, stallCol: StaticBox, stallDoor: THREE.Object3D;
  const chickens: Chicken[] = [];
  let horse: { g: THREE.Group; legs: THREE.Group[]; pos: THREE.Vector3; yaw: number; target: THREE.Vector3; retarget: number; spook: number; phase: number; col: StaticCircle };
  let pumping = false, pumpT = 0, water: THREE.Object3D, blades: THREE.Object3D, puddle: THREE.Object3D;
  const spills: { m: THREE.Object3D; v: THREE.Vector3 }[] = [];
  let finalStage = 0, finalT = 0;
  let hankMet = false;
  const hinted = new Set<string>();

  const hint = (ctx: LevelCtx, id: string, text: string, dur = 7) => {
    if (hinted.has(id)) return;
    hinted.add(id);
    ctx.hud.showHint(text, dur);
  };
  const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const loose = () => chickens.filter((c) => !inZone(RUN, c.pos));

  const setGate = (w: World, open: boolean) => {
    gateOpen = open;
    gateCol.enabled = !open;
    w.audio?.squeak();
  };

  /** Wes rounds up every loose chicken, then latches the run. */
  const chaseChickens = (w: World, h: Human) => {
    h.setState('script');
    h.scriptAnim = 'wave';
    h.data.task = 'chickens';
    h.say('MY CHICKENS!', true);
    h.script = (hh, dt) => {
      const l = loose();
      if (!l.length) {
        hh.data.goal = v(23.6, 18);
        if (hh.scriptMove(23.6, 18, dt, 2.2)) {
          runOpen = false;
          runCol.enabled = true;
          w.audio?.squeak();
          hh.say('And STAY in there.', true);
          hh.data.task = null;
          return true;
        }
        return false;
      }
      const c = l.reduce((a, b) => (a.pos.distanceTo(hh.pos) < b.pos.distanceTo(hh.pos) ? a : b));
      hh.data.goal = c.pos.clone();
      hh.scriptMove(c.pos.x, c.pos.z, dt, 3.4);
      if (c.pos.distanceTo(hh.pos) < 0.9) {
        c.pos.set(28 + Math.random() * 5, 0, 15 + Math.random() * 7);
        c.vel.set(0, 0, 0);
        w.audio?.cluck();
        if (Math.random() < 0.4) hh.say(['Gotcha!', 'Back you go.', 'C\'mere, Henrietta.'][Math.floor(Math.random() * 3)], true);
      }
      return false;
    };
  };

  return {
    id: 'ranch',
    title: 'Feed Store and Ranch',
    subtitle: 'Out past the edge of town',
    heading: 'Bar-W Ranch Notice Board<small>Complaints Re: The Moose</small>',
    trophy: "Duchess's blue ribbon",
    spawn: [-44, 0, Math.PI / 2],
    camera: {
      baseYaw: 0, follow: false, distance: 16, pitch: 0.86,
      distanceAt: (p) => (inZone(STALL, p) ? 10 : undefined),
    },
    complaints: [
      { id: 'oats', text: 'Something ate Duchess\'s oats. Duchess is a horse. The something was not.', author: 'Wes, Bar-W Ranch' },
      { id: 'chickens', text: 'Who let my chickens out?! They\'re in the lane. One is on the tractor.', author: 'Wes, Bar-W Ranch' },
      { id: 'gate', text: 'Got stuck on the wrong side of my own gate. A moose shut it.', author: 'Wes, Bar-W Ranch' },
      { id: 'hay', text: 'Top bale knocked clean off the stack. Antler marks on it.', author: "Hank, Hank's Feed & Seed" },
      { id: 'tank', text: 'Stock tank overflowed. The north pasture is now a swamp.', author: 'Wes, Bar-W Ranch' },
      { id: 'ribbon', text: 'Duchess\'s blue ribbon is missing from the stable wall.', author: 'Wes, Bar-W Ranch' },
      { id: 'final', text: 'Showed my prize horse to a buyer. Opened the stall. Moose. Wearing the ribbon.', author: 'Wes, Bar-W Ranch', final: true },
    ],

    build(ctx) {
      const w = ctx.world;
      w.bounds = { minX: -46, maxX: 46, minZ: -8, maxZ: 34 };
      ground(w, 260, 260, C.grass);
      mountains(w, 0, 0, 120, 23);
      strip(w, [[-120, 0], [120, 0]], 6, C.dirt);
      strip(w, [[4, 3], [4, 6]], 4, C.dirt, 0.02);
      fence(w, -60, -7.5, 60, -7.5, true, 1.4);
      fence(w, -46, 33.8, 46, 33.8, false, 1.4);
      const r = rng(41);
      for (let i = 0; i < 40; i++) tree(w, -70 + r() * 140, 38 + r() * 40, 0.8 + r() * 0.6, i, false);
      for (let i = 0; i < 30; i++) tree(w, -70 + r() * 140, -12 - r() * 40, 0.7 + r() * 0.6, i + 70, false);
      for (let i = 0; i < 18; i++) bush(w, -40 + r() * 80, 26 + r() * 6, 0.5 + r() * 0.5, C.grassDark, i);
      const rs = group(box(0.2, 3.2, 0.2, C.woodDark, [-1.6, 1.6, 0]), box(0.2, 3.2, 0.2, C.woodDark, [1.6, 1.6, 0]), box(3.6, 0.9, 0.12, C.wood, [0, 3.2, 0]));
      const rst = sign(['BAR-W RANCH'], 2.9, 0.75, '#553d2a', '#f3e8cf', 'bold 80px Georgia');
      rst.position.set(0, 3.2, -0.13);
      rst.rotation.y = Math.PI;
      rs.add(rst);
      rs.position.set(GATE_X, 0, 3.6);
      w.root.add(asset(rs, 'Bar-W Ranch gate sign', 'structure'));

      // ---- Hank's Feed & Seed and the hay stack ----
      shop(w, { x0: -34, x1: -20, front: 6, depth: 14, dir: 1, height: 5.5, color: C.rust, trim: C.snow, name: "Hank's Feed & Seed", solid: true });
      w.root.add(box(4, 3.6, 0.1, C.snow, [-27, 1.8, 5.9]), box(3.6, 3.2, 0.12, C.rustDark, [-27, 1.7, 5.85]));
      for (const [x, y] of [[-17, 0.45], [-15, 0.45], [-17, 1.35], [-15, 1.35]]) w.root.add(box(1.95, 0.88, 1.95, C.mustard, [x, y, 9], undefined, 0.04));
      w.addBox(-16, 9, 4, 2, 1.8, { surface: true });
      for (const x of [-17, -15]) {
        const p = w.addProp(box(1.9, 0.88, 1.9, C.mustard, [0, 0.44, 0], undefined, 0.04), x, 1.8, 9, { name: 'hay bale', weight: 'medium', radius: 0.9, height: 0.9, owner: 'hank', knockable: true, noise: 14 });
        topBales.push(p);
      }
      for (let i = 0; i < 4; i++) w.addProp(group(box(0.5, 0.6, 0.3, C.cream, [0, 0.3, 0], undefined, 0.04), box(0.3, 0.2, 0.02, C.red, [0, 0.35, 0.16])), -29.5 + i * 0.7, 0, 5.2, { name: 'feed sack', weight: 'small', radius: 0.28, height: 0.6, owner: 'hank', knockable: true });
      const truck = pickup(C.denim);
      truck.position.set(-12, 0, 4.6);
      w.root.add(truck);
      w.addBox(-12, 4.6, 4.3, 2, 1.8);
      hank = addHuman(w, {
        id: 'hank', name: 'Hank', voice: 160,
        look: { shirt: C.mustard, pants: C.denim, hat: 'cap', hatColor: C.rust, beard: C.woodDark, skin: C.skin2, apron: C.wood },
        post: zone(-16, 8, 9, 6),
        routine: [
          { at: [-27, 4.9], wait: 5, anim: 'work', face: Math.PI },
          { at: [-14.5, 6.4], wait: 4, anim: 'work', face: Math.PI },
          { at: [-16, 6.8], wait: 4, anim: 'idle', face: 0 },
        ],
        barks: { shoo: ['YOU again?!', 'Not my hay, you don\'t!', 'Shoo! I know you!'], retrieve: ['Every. Single. Time.', 'My stack!'] },
      }, -27, 4.9, Math.PI);

      // ---- Corral, gate, stable ----
      const H = 1.4;
      fence(w, -6, 6, GATE_X - 2, 6, true, H);
      fence(w, GATE_X + 2, 6, 14, 6, true, H);
      fence(w, -6, 6, -6, 22, true, H);
      fence(w, 14, 6, 14, 22, true, H);
      fence(w, -6, 22, -2, 22, true, H);
      fence(w, 10, 22, 14, 22, true, H);
      gateCol = w.addBox(GATE_X, 6, 4, 0.3, H);
      gateCol.enabled = false;
      gateMesh = new THREE.Group();
      gateMesh.add(box(4, 0.14, 0.1, C.woodLight, [2, 0.5, 0]), box(4, 0.14, 0.1, C.woodLight, [2, 1.1, 0]), box(0.12, 1.3, 0.1, C.woodLight, [3.9, 0.7, 0]), box(4.4, 0.12, 0.1, C.woodLight, [2, 0.8, 0], [0, 0, 0.28]));
      gateMesh.position.set(GATE_X - 2, 0, 6);
      w.root.add(asset(gateMesh, 'Corral gate', 'structure'));
      w.addInteractable({
        id: 'gate', pos: new THREE.Vector3(GATE_X, 1, 6), radius: 1.8, verbs: ['grab', 'swing'], enabled: true, cooldown: 1,
        prompt: 'E: Swing the gate shut',
        onTrigger: () => {
          setGate(w, !gateOpen);
          const it = w.interactables.find((i) => i.id === 'gate');
          if (it) it.prompt = gateOpen ? 'E: Swing the gate shut' : 'E: Swing the gate open';
        },
      });

      shop(w, { x0: -2, x1: 10, front: 22, depth: 8, dir: 1, height: 4.2, color: C.rust, trim: C.snow, name: 'Duchess', doors: [[4, 3]], backDoors: [[4, 3]], signColor: '#e9dcc0' });
      stallCol = w.addBox(4, 22.15, 3, 0.3, 3);
      stallDoor = group(box(3, 2.6, 0.12, C.snow, [0, 1.3, 0]), box(3.2, 0.12, 0.22, C.rustDark, [0, 1.3, 0], [0, 0, 0.7]), box(3.2, 0.12, 0.22, C.rustDark, [0, 1.3, 0], [0, 0, -0.7]));
      stallDoor.position.set(4, 0, 21.95);
      w.root.add(asset(stallDoor, 'Stable stall door', 'structure'));
      for (let i = 0; i < 3; i++) w.root.add(box(1.4, 0.9, 1.4, C.mustard, [8.6, 0.45, 24.2 + i * 1.6], undefined, 0.04));
      w.addBox(8.6, 25.8, 1.4, 4.8, 0.9);
      // ribbon on the stable wall (corral side), with a plaque
      w.root.add(box(1.2, 0.7, 0.06, C.woodDark, [0.4, 2.3, 21.9]));
      const pl = sign(['DUCHESS', '1st Prize'], 1.05, 0.55, '#553d2a', '#f3e8cf', 'bold 70px Georgia');
      pl.position.set(0.4, 2.3, 21.84);
      pl.rotation.y = Math.PI;
      w.root.add(pl);
      w.boxes.push({ minX: 0.1, maxX: 0.7, minZ: 21.6, maxZ: 21.9, bottom: 1.59, top: 1.6, surface: true, enabled: true });
      const rib = group(cyl(0.16, 0.16, 0.04, 8, C.denim, [0, 0.2, 0], [Math.PI / 2, 0, 0]), cyl(0.09, 0.09, 0.05, 8, C.mustard, [0, 0.2, 0.01], [Math.PI / 2, 0, 0]), box(0.08, 0.22, 0.02, C.denim, [-0.05, 0.02, 0], [0, 0, 0.2]), box(0.08, 0.22, 0.02, C.denim, [0.05, 0.02, 0], [0, 0, -0.2]));
      ribbon = w.addProp(rib, 0.4, 1.6, 21.75, {
        name: 'blue ribbon', weight: 'small', radius: 0.2, height: 0.35, owner: 'wes', wearable: true,
        guard: { safe: new THREE.Vector3(1.5, 0.06, 27), radius: 3.6 },
      });
      // oats trough
      w.addBox(8.2, 20.9, 2.4, 0.7, 0.7);
      w.root.add(box(2.4, 0.7, 0.7, C.wood, [8.2, 0.35, 20.9]), box(2.2, 0.06, 0.5, C.mustard, [8.2, 0.7, 20.9]));
      w.addInteractable({
        id: 'oats', pos: new THREE.Vector3(8.2, 0.7, 20.9), radius: 1.2, verbs: ['eat'], enabled: true, cooldown: 1,
        prompt: 'Hold C to eat the oats',
        onTrigger: () => {
          ctx.audio.munch();
          if (ctx.board.file('oats')) wes.say('Those are DUCHESS\'S oats!', true);
          const it = w.interactables.find((i) => i.id === 'oats');
          if (it) it.enabled = false;
        },
      });

      // ---- Duchess ----
      const hm = horseModel();
      w.root.add(asset(hm.g, 'Duchess (horse)', 'animal'));
      horse = { ...hm, pos: v(2, 13), yaw: 0, target: v(2, 13), retarget: 0, spook: 0, phase: 0, col: w.addCircle(2, 13, 0.7, 2.2) };

      // ---- Tractor (decor) ----
      w.root.add(asset(group(box(2.4, 1.2, 1.4, C.red, [0, 1.1, 0], undefined, 0.03), box(1, 1, 1.2, C.red, [-0.6, 2.1, 0]), cyl(0.75, 0.75, 0.4, 8, C.black, [-0.7, 0.75, 0.85], [Math.PI / 2, 0, 0]), cyl(0.75, 0.75, 0.4, 8, C.black, [-0.7, 0.75, -0.85], [Math.PI / 2, 0, 0]), cyl(0.45, 0.45, 0.3, 8, C.black, [0.9, 0.45, 0.8], [Math.PI / 2, 0, 0]), cyl(0.45, 0.45, 0.3, 8, C.black, [0.9, 0.45, -0.8], [Math.PI / 2, 0, 0]), cyl(0.06, 0.06, 0.8, 4, C.black, [0.6, 2, 0.3])).translateX(-2).translateZ(3.8), 'Tractor', 'vehicle'));
      w.addBox(-2, 3.8, 2.6, 2, 2.2);

      // ---- Windmill and stock tank ----
      const tower = new THREE.Group();
      // lattice tower: wide at the ground, narrowing to the wheel head
      const BASE = 1.1, TOP = 0.2, TH = 8.2;
      const legR = (y: number) => BASE + (TOP - BASE) * (y / TH);
      const lean = Math.atan((BASE - TOP) / TH);
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        tower.add(box(0.12, Math.hypot(TH, (BASE - TOP) * Math.SQRT2), 0.12, C.stone, [x * legR(TH / 2), TH / 2, z * legR(TH / 2)], [-z * lean, 0, x * lean]));
      }
      for (const y of [1.6, 3.4, 5.2, 6.8]) {
        const r = legR(y), len = 2 * r + 0.1;
        for (const s of [-1, 1]) tower.add(box(len, 0.08, 0.08, C.stone, [0, y, s * r]), box(0.08, 0.08, len, C.stone, [s * r, y, 0]));
      }
      blades = new THREE.Group();
      for (let i = 0; i < 8; i++) {
        const b = box(0.35, 1.6, 0.04, C.snow, [0, 0.95, 0]);
        const arm = group(b);
        arm.rotation.z = (i / 8) * Math.PI * 2;
        blades.add(arm);
      }
      blades.position.set(0, 8.3, 0.5);
      tower.add(blades, box(0.3, 0.3, 0.9, C.stone, [0, 8.3, 0]), box(0.06, 0.9, 1.2, C.red, [0, 8.3, -0.9]));
      tower.position.set(20, 0, 15);
      w.root.add(asset(tower, 'Windmill', 'structure'));
      w.addBox(20, 15, 1.4, 1.4, 8);
      w.root.add(cyl(1.7, 1.7, 1.3, 10, C.stoneDark, [20, 0.65, 10.5]));
      water = cyl(1.55, 1.55, 0.1, 10, C.water, [20, 0.9, 10.5]);
      water.castShadow = false;
      w.root.add(water);
      w.addCircle(20, 10.5, 1.7, 1.4);
      puddle = cyl(1, 1, 0.03, 12, 0x6f9fae, [20, 0.03, 10.5]);
      puddle.scale.set(0.01, 1, 0.01);
      puddle.castShadow = false;
      w.root.add(puddle);
      w.root.add(group(box(0.2, 1.2, 0.2, C.woodDark, [0, 0.6, 0]), box(0.08, 0.8, 0.08, C.black, [0, 1.4, 0.2], [0.5, 0, 0])).translateX(18).translateZ(9.5));
      w.addInteractable({
        id: 'pump', pos: new THREE.Vector3(18, 1.3, 9.5), radius: 1.0, verbs: ['grab', 'swing'], enabled: true, cooldown: 1.5,
        prompt: 'E: Yank the pump lever',
        onTrigger: () => {
          if (pumping) return;
          pumping = true;
          pumpT = 0;
          ctx.audio.squeak();
        },
      });

      // ---- Chicken run and coop ----
      fence(w, 25, 13, 35, 13, true, H);
      fence(w, 25, 24, 35, 24, true, H);
      fence(w, 35, 13, 35, 24, true, H);
      fence(w, 25, 13, 25, 17, true, H);
      fence(w, 25, 19, 25, 24, true, H);
      runCol = w.addBox(25, 18, 0.3, 2, H);
      runGate = group(box(0.1, 0.14, 2, C.woodLight, [0, 0.5, 1]), box(0.1, 0.14, 2, C.woodLight, [0, 1.1, 1]), box(0.1, 1.3, 0.12, C.woodLight, [0, 0.7, 1.9]));
      runGate.position.set(25, 0, 17);
      w.root.add(asset(runGate, 'Chicken run gate', 'structure'));
      w.root.add(asset(group(box(4, 2.2, 3, C.mustard, [0, 1.1, 0], undefined, 0.03), cone(2.9, 1.3, 4, C.rust, [0, 2.85, 0], [0, Math.PI / 4, 0]), box(0.7, 0.7, 0.05, C.black, [-1, 0.8, -1.52])).translateX(31.5).translateZ(21.5), 'Chicken coop', 'building'));
      w.addBox(31.5, 21.5, 4, 3, 2.4);
      w.addInteractable({
        id: 'latch', pos: new THREE.Vector3(25, 1, 18), radius: 1.3, verbs: ['grab', 'swing'], enabled: true, cooldown: 1,
        prompt: 'E: Flip the latch on the chicken run',
        onTrigger: () => {
          if (runOpen) return;
          runOpen = true;
          runCol.enabled = false;
          ctx.audio.squeak();
          ctx.audio.cluck();
          w.noise(new THREE.Vector3(25, 0, 18), 6, 'latch');
        },
      });
      const cr = rng(5);
      for (let i = 0; i < 9; i++) {
        const obj = chickenModel(i % 3 === 0 ? C.rustDark : i % 3 === 1 ? C.snow : C.cream);
        w.root.add(asset(obj, 'Chicken', 'animal'));
        const pos = v(27 + cr() * 6, 15 + cr() * 7);
        chickens.push({ obj, pos, vel: new THREE.Vector3(), target: pos.clone(), retargetT: 0, peck: cr() * 5 });
      }

      // ---- Wes ----
      wes = addHuman(w, {
        id: 'wes', name: 'Wes', voice: 130,
        look: { shirt: C.denim, pants: C.woodDark, hat: 'cowboy', hatColor: C.woodDark, beard: C.snow, skin: C.skin1 },
        routine: [
          { at: [1.2, 20.5], wait: 10, anim: 'work', face: 0 },
          { at: [6.4, 19.9], wait: 5, anim: 'work', face: 0 },
          { at: [3, 16.5], wait: 6, anim: 'work' },
        ],
        barks: {
          snatch: ['That ribbon\'s for Duchess.', 'Hands off. Hooves off.', 'Nope.'],
          shoo: ['Git along, now!', 'Hyah! Hyah!'],
          retrieve: ['Well, dang.'],
          giveBack: ['That ribbon ain\'t yours!'],
        },
      }, 1.2, 20.5, 0);

      w.events.on('knock', ({ prop }: { prop: Prop }) => {
        if (topBales.includes(prop) && !hankMet) {
          hankMet = true;
          hank.say('YOU again?!', true);
        }
      });
      w.events.on('snatch', ({ prop }: { prop: Prop }) => {
        if (prop === ribbon) hint(ctx, 'ribbon', 'Wes won\'t let you near Duchess\'s ribbon. What would make a rancher <b>drop everything</b>?', 8);
      });

      const nav: [number, number][] = [
        [GATE_X, 7.6], [GATE_X, 4.4], [-7.6, 4.4], [15.6, 4.4], [15.6, 23.6], [-7.6, 23.6], [4, 20.4],
        [23.6, 18], [26.4, 18], [23.4, 11.8], [36.4, 11.8], [36.4, 25.4], [23.4, 25.4], [4, 31.5], [-27, 4.2], [12, 31.5], [-4, 31.5],
      ];
      w.nav = nav.map(([x, z]) => v(x, z));
    },

    update(ctx, dt) {
      const w = ctx.world, m = ctx.moose, b = ctx.board;
      if (w.time > 1.5) hint(ctx, 'start', 'The Bar-W Ranch. Wes is very proud of his horse, Duchess. Check the board <b>(Tab)</b>.', 7);

      // gates
      gateMesh.rotation.y += ((gateOpen ? -1.6 : 0) - gateMesh.rotation.y) * Math.min(1, dt * 5);
      runGate.rotation.y += ((runOpen ? 1.5 : 0) - runGate.rotation.y) * Math.min(1, dt * 5);
      stallDoor.position.y += ((stallOpen ? 2.9 : 0) - stallDoor.position.y) * Math.min(1, dt * 3);
      stallCol.enabled = !stallOpen;

      // ---- chickens ----
      const l = loose().length;
      for (const c of chickens) {
        const penned = inZone(RUN, c.pos);
        c.retargetT -= dt;
        if (c.retargetT <= 0) {
          c.retargetT = 1.5 + Math.random() * 3;
          const spread = penned && !runOpen ? 3 : 6;
          c.target.set(c.pos.x + (Math.random() - 0.5) * spread * 2, 0, c.pos.z + (Math.random() - 0.5) * spread * 2);
          if (runOpen && penned && Math.random() < 0.7) c.target.set(14 + Math.random() * 8, 0, 18 + (Math.random() - 0.5) * 12);
        }
        let tx = c.target.x, tz = c.target.z;
        // penned chickens heading out go via the gate gap
        if (penned && runOpen && !inZone(RUN, c.target)) {
          if (Math.hypot(c.pos.x - 25.8, c.pos.z - 18) > 0.8) { tx = 25.8; tz = 18; }
          else { tx = 22; tz = 18; }
        }
        const steer = new THREE.Vector3(tx - c.pos.x, 0, tz - c.pos.z);
        let speed = penned && runOpen ? 1.7 : 0.9;
        if (steer.length() < 0.3) steer.set(0, 0, 0);
        const dm = Math.hypot(c.pos.x - m.pos.x, c.pos.z - m.pos.z);
        if (dm < 5) {
          steer.set(c.pos.x - m.pos.x, 0, c.pos.z - m.pos.z).normalize().multiplyScalar(3);
          speed = 3.4;
          if (Math.random() < dt * 2) ctx.audio.cluck();
        }
        const dw = Math.hypot(c.pos.x - wes.pos.x, c.pos.z - wes.pos.z);
        if (dw < 2 && wes.data.task === 'chickens') {
          steer.add(new THREE.Vector3(c.pos.x - wes.pos.x, 0, c.pos.z - wes.pos.z).normalize().multiplyScalar(2));
          speed = Math.max(speed, 2.2);
        }
        for (const o of chickens) {
          if (o === c) continue;
          const dx = c.pos.x - o.pos.x, dz = c.pos.z - o.pos.z, d = Math.hypot(dx, dz);
          if (d < 0.5 && d > 1e-4) steer.add(new THREE.Vector3(dx / d, 0, dz / d));
        }
        if (steer.lengthSq() > 1e-4) steer.normalize().multiplyScalar(speed);
        c.vel.lerp(steer, Math.min(1, dt * 4));
        c.pos.addScaledVector(c.vel, dt);
        w.resolve(c.pos, 0.2, 0, 0.5);
        c.obj.position.copy(c.pos);
        if (c.vel.lengthSq() > 0.05) c.obj.rotation.y = Math.atan2(c.vel.x, c.vel.z);
        c.peck += dt;
        c.obj.rotation.x = c.vel.lengthSq() < 0.05 && Math.sin(c.peck * 3) > 0.7 ? 0.5 : 0;
        c.obj.position.y = c.vel.lengthSq() > 2 ? Math.abs(Math.sin(c.peck * 18)) * 0.12 : 0;
      }
      if (l >= 3 && b.file('chickens')) ctx.audio.cluck();
      if (l >= 2 && wes.data.task !== 'chickens' && wes.data.task !== 'locked' && wes.state !== 'flee' && finalStage === 0) chaseChickens(w, wes);
      if (wes.data.task === 'chickens' && !b.isDone('ribbon')) hint(ctx, 'wesout', 'Wes is busy chasing chickens. The ribbon is <b>unguarded</b>!', 5);

      // ---- Wes vs his own gate ----
      const goal: THREE.Vector3 | undefined = wes.state === 'routine' ? v(...wes.routine[wes.step % wes.routine.length].at) : wes.state === 'script' ? wes.data.goal : undefined;
      if (!gateOpen && goal && wes.data.task !== 'locked' && wes.data.task !== 'buyer' && inZone(CORRAL, wes.pos) !== inZone(CORRAL, goal)) {
        const inside = inZone(CORRAL, wes.pos);
        wes.setState('script');
        wes.data.task = 'locked';
        wes.data.t = 0;
        wes.scriptAnim = 'wave';
        wes.say(inside ? 'Hey! Who shut me in?!' : 'Who latched my gate?!', true);
        b.file('gate');
        wes.script = (h, sdt) => {
          if (!h.scriptMove(GATE_X + 0.6, inside ? 7.4 : 4.6, sdt, 2)) return false;
          h.data.t += sdt;
          if (Math.random() < sdt * 0.5) h.say(['Dang latch...', 'Come ON.', 'This gate. This MOOSE.'][Math.floor(Math.random() * 3)], true);
          if (h.data.t > 6) {
            setGate(w, true);
            const it = w.interactables.find((i) => i.id === 'gate');
            if (it) it.prompt = 'E: Swing the gate shut';
            h.data.task = null;
            return true;
          }
          return false;
        };
      }

      // ---- Duchess ----
      const hs = horse;
      hs.retarget -= dt;
      hs.spook -= dt;
      const dmh = hs.pos.distanceTo(m.pos);
      if ((dmh < 4.5 || (m.isBellowing && dmh < 11)) && hs.spook < -1.5) {
        hs.spook = 2.2;
        ctx.audio.neigh();
        hs.target.set(THREE.MathUtils.clamp(hs.pos.x + (hs.pos.x - m.pos.x) * 2, -4.5, 12.5), 0, THREE.MathUtils.clamp(hs.pos.z + (hs.pos.z - m.pos.z) * 2, 7.5, 20.5));
      } else if (hs.retarget <= 0) {
        hs.retarget = 4 + Math.random() * 5;
        hs.target.set(-4 + Math.random() * 16, 0, 8 + Math.random() * 12);
      }
      const hd = new THREE.Vector3(hs.target.x - hs.pos.x, 0, hs.target.z - hs.pos.z);
      const hsp = hs.spook > 0 ? 4 : 1.1;
      if (hd.length() > 0.4) {
        const step = Math.min(hd.length(), hsp * dt);
        hd.normalize();
        hs.pos.addScaledVector(hd, step);
        let diff = Math.atan2(hd.x, hd.z) - hs.yaw;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        hs.yaw += diff * Math.min(1, dt * 4);
        hs.phase += step * 3;
      }
      hs.pos.x = THREE.MathUtils.clamp(hs.pos.x, -4.8, 12.8);
      hs.pos.z = THREE.MathUtils.clamp(hs.pos.z, 7.2, 20.8);
      hs.g.position.copy(hs.pos);
      hs.g.rotation.y = hs.yaw;
      hs.legs.forEach((lg, i) => (lg.rotation.x = Math.sin(hs.phase + (i % 3 === 0 ? 0 : Math.PI)) * 0.5));
      hs.col.x = hs.pos.x;
      hs.col.z = hs.pos.z;

      // ---- windmill and tank ----
      blades.rotation.z += (pumping ? 9 : 1.2) * dt;
      if (pumping) {
        pumpT += dt;
        water.position.y = Math.min(1.32, 0.9 + pumpT * 0.07);
        if (pumpT > 6) {
          if (b.file('tank')) w.noise(new THREE.Vector3(20, 0, 10.5), 24, 'overflow');
          if (Math.random() < dt * 25) {
            const d = ico(0.08, 0, C.water);
            d.castShadow = false;
            const a = Math.random() * Math.PI * 2;
            d.position.set(20 + Math.cos(a) * 1.6, 1.3, 10.5 + Math.sin(a) * 1.6);
            w.root.add(d);
            spills.push({ m: d, v: new THREE.Vector3(Math.cos(a) * 1.2, 0.5, Math.sin(a) * 1.2) });
          }
          const s = Math.min(4.5, (pumpT - 6) * 0.4 + 1.8);
          puddle.scale.set(s, 1, s);
          if (Math.floor(pumpT) !== Math.floor(pumpT - dt)) ctx.audio.splash();
        }
        if (pumpT > 16) pumping = false;
      } else {
        water.position.y += (0.9 - water.position.y) * dt * 0.1;
      }
      for (const s of spills) {
        s.v.y -= 9 * dt;
        s.m.position.addScaledVector(s.v, dt);
      }
      for (const s of spills.filter((s) => s.m.position.y < 0)) s.m.removeFromParent();
      spills.splice(0, spills.length, ...spills.filter((s) => s.m.position.y >= 0));

      // ---- complaints ----
      if (!b.isDone('hay') && topBales.some((p) => !p.heldBy && p.pos.y < 1.0)) b.file('hay');
      if (!b.isDone('ribbon') && ribbon.heldBy === 'worn') {
        b.file('ribbon');
        wes.say('DUCHESS\'S RIBBON!', true);
      }
      if (inZone(zone(-16, 7, 8, 6), m.pos)) hint(ctx, 'hay', 'Hank\'s hay stack. The top bales are right at <b>antler height</b>.', 5);
      if (Math.hypot(m.pos.x - 25, m.pos.z - 18) < 4 && !runOpen) hint(ctx, 'latch', 'The chicken run\'s latch. Chickens love an <b>open gate</b>.', 5);

      // ---- final: the buyer ----
      if (b.finalUnlocked && !b.isDone('final')) {
        if (finalStage === 0 && wes.data.task !== 'chickens' && wes.data.task !== 'locked' && wes.state !== 'flee') {
          finalStage = 1;
          buyer = addHuman(w, {
            id: 'buyer', name: 'Buyer', voice: 170, passive: true,
            look: { shirt: C.snow, pants: C.black, hat: 'cowboy', hatColor: C.snow, skin: C.skin3, beard: C.black },
          }, -44, 1, Math.PI / 2);
          buyer.setState('script');
          buyer.script = (h, sdt) => {
            if (finalStage === 1) {
              // along the lane, then up to the gate (clear of the tractor)
              if (!h.data.atLane) h.data.atLane = h.scriptMove(GATE_X - 1, 1, sdt, 2.4);
              else h.scriptMove(GATE_X - 1, 3.2, sdt, 2.2);
            }
            else h.scriptMove(GATE_X - 1.4, 18.6, sdt, 1.8);
            return false;
          };
          wes.setState('script');
          wes.data.task = 'buyer';
          wes.scriptAnim = 'idle';
          wes.say('Buyer\'s here! Places, everybody!', true);
          wes.script = (h, sdt) => {
            if (finalStage === 1) {
              h.data.goal = v(GATE_X + 0.8, 3.4);
              if (!gateOpen && inZone(CORRAL, h.pos)) {
                // big day: he just opens his own gate
                if (h.scriptMove(GATE_X + 0.6, 7.4, sdt, 2)) {
                  setGate(w, true);
                  h.say('Who keeps shutting this thing?', true);
                }
                return false;
              }
              if (h.scriptMove(GATE_X + 0.8, 3.4, sdt, 2) && buyer && buyer.pos.distanceTo(h.pos) < 3) {
                h.say('Come on in. You\'re gonna love her.', true);
                if (!gateOpen) setGate(w, true);
                finalStage = 2;
              }
              return false;
            }
            h.data.goal = v(GATE_X + 1.4, 19.6);
            if (finalStage === 2 && h.scriptMove(GATE_X + 1.4, 19.6, sdt, 1.8) && buyer && buyer.pos.distanceTo(h.pos) < 3.5) {
              finalStage = 3;
              finalT = 0;
              h.say('Feast your eyes on... DUCHESS!', true);
            }
            if (finalStage >= 2) h.turnTo(0, sdt);
            return false;
          };
          ctx.hud.showHint('A buyer is coming to see Duchess! Get into the <b>stall</b> through the <b>back door</b> of the stable, wearing the ribbon, before Wes opens the front.', 10);
        }
        if (finalStage === 3) {
          finalT += dt;
          if (finalT > 1.5 && !stallOpen) {
            stallOpen = true;
            ctx.audio.squeak();
          }
          if (finalT > 2.6 && finalStage === 3) {
            const inStall = inZone(STALL, m.pos) && m.worn.includes(ribbon);
            if (inStall) {
              finalStage = 4;
              b.file('final');
              m.frozen = true;
              buyer?.say('That... is a moose.', true);
              setTimeout(() => wes.say('...Duchess?', true), 1800);
            } else {
              finalStage = 5;
              buyer?.say('It\'s an empty stall, Wes.', true);
              setTimeout(() => wes.say('Huh. Hang on, let me try that again.', true), 1500);
            }
          }
        }
        if (finalStage === 5) {
          finalT += dt;
          if (finalT > 6 && stallOpen) {
            stallOpen = false;
            ctx.audio.squeak();
          }
          if (finalT > 14) {
            finalStage = 3;
            finalT = 0;
            wes.say('Okay. For real this time. DUCHESS!', true);
          }
        }
      }
    },

    debug: () => ({ buyer: buyer ? [+buyer.pos.x.toFixed(1), +buyer.pos.z.toFixed(1)] : null, runOpen, gateOpen, stallOpen, finalStage, chickens: chickens.map((c) => [+c.pos.x.toFixed(1), +c.pos.z.toFixed(1)]) }),

    onFinalUnlocked(ctx) {
      ctx.hud.showHint('Final complaint! A buyer is coming to see Duchess. Be <b>in her stall wearing the ribbon</b> when Wes opens the door.', 9);
    },
  };
}
