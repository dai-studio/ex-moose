import * as THREE from 'three';
import { asset, box, cone, cyl, group, ico, rng } from '../engine/lowpoly';
import { C } from '../engine/palette';
import { addHuman, type Human } from '../game/human';
import type { Level, LevelCtx } from '../game/level';
import { inZone, zone, type Prop, type StaticBox, type World } from '../game/world';
import { boardwalk, ground, lamp, mountains, shop, sign, strip, tree } from './env';

// design.dai "Level 5: Saddle Creek Days" (finale).
// Main Street (z = 0, along X) is closed for the parade. North side: the
// storefronts from level 1, with Rosa's hat stand. South side: the fairground,
// west to east: Mayor Bev's bandstand, the pie-contest tent, and the rodeo
// arena with the calf pen and Buckles the clown. The parade floats wait at the
// east end; the parade runs west from the start line to the bandstand.

const TENT_WIDE = zone(-5, -10, 14, 10);
const JUDGES = zone(-1.5, -11.5, 3.4, 1.2);
const ARENA = zone(18, -15, 24, 16); // x 6..30, z -7..-23
const PEN = zone(1.5, -20.5, 5, 5); // x -1..4, z -18..-23, gate on the north side
const PODIUM = new THREE.Vector3(-21, 0, -9.6);
const START = zone(34, 0, 4, 8);
const FINISH_X = -16;
const FLOAT_A = zone(40, 1.9, 6, 3.2);
const FLOAT_B = zone(40, -1.9, 6, 3.2);

function pie(fill: number = C.berry) {
  return group(cyl(0.32, 0.26, 0.12, 8, C.cream, [0, 0.06, 0]), cyl(0.3, 0.3, 0.04, 8, fill, [0, 0.13, 0]), cyl(0.33, 0.33, 0.03, 8, C.woodLight, [0, 0.12, 0]));
}

function cowboyHat(color: number) {
  return group(cyl(0.42, 0.42, 0.05, 8, color, [0, 0.03, 0]), cyl(0.2, 0.24, 0.28, 7, color, [0, 0.18, 0]), cyl(0.245, 0.245, 0.06, 7, C.rustDark, [0, 0.1, 0]));
}

function sashModel() {
  return group(
    box(0.22, 0.04, 1.3, C.red, [0, 0.03, 0], [0, 0.6, 0]),
    box(0.08, 0.04, 1.26, C.snow, [0, 0.055, 0], [0, 0.6, 0]),
    cyl(0.13, 0.13, 0.05, 8, C.mustard, [0.25, 0.07, 0.38]),
    box(0.05, 0.03, 0.18, C.denim, [0.25, 0.05, 0.53]),
  );
}

function calfModel() {
  const legs: THREE.Object3D[] = [];
  const g = group(
    ico(1, 1, C.snow, [0, 0.78, 0], [0.32, 0.3, 0.62], 0.03),
    box(0.34, 0.05, 0.36, C.woodDark, [0.12, 1.05, 0.12]),
    box(0.3, 0.05, 0.26, C.woodDark, [-0.1, 1.04, -0.3]),
    box(0.24, 0.28, 0.34, C.snow, [0, 1.0, 0.66]),
    box(0.2, 0.13, 0.12, C.pink, [0, 0.92, 0.85]),
    box(0.16, 0.06, 0.08, C.snow, [0.16, 1.12, 0.6], [0, 0, -0.5]),
    box(0.16, 0.06, 0.08, C.snow, [-0.16, 1.12, 0.6], [0, 0, 0.5]),
  );
  for (const [x, z] of [[0.15, 0.35], [-0.15, 0.35], [0.15, -0.35], [-0.15, -0.35]]) {
    const l = group(box(0.1, 0.55, 0.1, C.snow, [0, -0.27, 0]));
    l.position.set(x, 0.58, z);
    g.add(l);
    legs.push(l);
  }
  return { g, legs };
}

interface Calf { obj: THREE.Group; legs: THREE.Object3D[]; pos: THREE.Vector3; vel: THREE.Vector3; target: THREE.Vector3; retarget: number; phase: number; caught: boolean }

interface Float { g: THREE.Group; boxes: StaticBox[]; x: number }

export function makeDays(): Level {
  let bev: Human, dale: Human, marge: Human, hank: Human, wes: Human, clown: Human, harold: Human;
  let piePr: Prop, sash: Prop, hat: Prop, barrel: Prop;
  let penOpen = false, penCol: StaticBox, penGate: THREE.Group;
  const calves: Calf[] = [];
  const floats: Float[] = [];
  let speechT = 0, lastBellow = false, photoT = 0;
  let parade = false, finished = false;
  const remembered = new Set<string>();
  const confetti: { m: THREE.Object3D; v: THREE.Vector3; spin: number }[] = [];
  const hinted = new Set<string>();
  let lastSpeech = -9;

  const hint = (ctx: LevelCtx, id: string, text: string, dur = 7) => {
    if (hinted.has(id)) return;
    hinted.add(id);
    ctx.hud.showHint(text, dur);
  };
  const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const loose = () => calves.filter((c) => !inZone(PEN, c.pos));
  const near = (h: Human, p: THREE.Vector3, d: number) => Math.hypot(h.pos.x - p.x, h.pos.z - p.z) < d;

  const REMEMBER: Record<string, string> = {
    marge: 'Not THIS time, pie thief!',
    hank: 'YOU! Stay off my float!',
    dale: 'I still got your ticket, pal.',
    rosa: 'Hat thief! I remember you!',
    wes: 'Keep that moose away from my calves.',
    bev: 'Is that... the MOOSE? Somebody get Dale.',
    lou: 'That moose has my lucky hat!',
    harold: 'IT\'S HIM! Honey, it\'s HIM!',
    dusty: 'Everybody hide your jerky.',
    gus: '...still a look.',
    darlene: 'Checkout was at ELEVEN.',
    clown: 'Ooh! A new act!',
  };

  /** Wes and Buckles round up loose calves and drop them back in the pen. */
  const roundUp = (w: World, h: Human) => {
    h.setState('script');
    h.data.task = 'calves';
    h.scriptAnim = 'wave';
    h.say(h === wes ? 'CALVES ARE OUT!' : 'Rodeo clown, coming through!', true);
    h.data.t = 0;
    h.script = (hh, dt) => {
      hh.data.t += dt;
      if (hh.data.t < (hh === wes ? 4 : 3)) return false; // stunned for a moment
      const l = loose();
      if (!l.length) {
        if (hh !== wes) {
          hh.data.task = null;
          return true;
        }
        if (hh.scriptMove(1.5, -16.8, dt, 2.4)) {
          penOpen = false;
          penCol.enabled = true;
          w.audio?.squeak();
          hh.say('Now STAY.', true);
          hh.data.task = null;
          return true;
        }
        return false;
      }
      let c: Calf = hh.data.calf;
      if (!c || !l.includes(c)) {
        c = l.reduce((a, b) => (a.pos.distanceTo(hh.pos) < b.pos.distanceTo(hh.pos) ? a : b));
        hh.data.calf = c;
        hh.data.lasso = 0;
      }
      hh.scriptMove(c.pos.x, c.pos.z, dt, 2.8);
      // swing the rope a while before it lands
      if (Math.hypot(c.pos.x - hh.pos.x, c.pos.z - hh.pos.z) < 2.4) hh.data.lasso += dt;
      if (hh.data.lasso > 3) {
        hh.data.calf = null;
        c.pos.set(0 + Math.random() * 3, 0, -22.4 + Math.random() * 2.8);
        c.vel.set(0, 0, 0);
        c.caught = true;
        if (Math.random() < 0.5) hh.say(['Got one!', 'Gotcha, little dogie.', 'Back you go!'][Math.floor(Math.random() * 3)], true);
      }
      return false;
    };
  };

  /** Marge shoos calves out of the pie tent. */
  const guardTent = (h: Human) => {
    h.setState('script');
    h.data.task = 'calves';
    h.data.clear = 0;
    h.scriptAnim = 'wave';
    h.say('CALVES! Not near my PIES!', true);
    h.script = (hh, dt) => {
      const inTent = calves.filter((c) => inZone(TENT_WIDE, c.pos));
      if (!inTent.length) {
        hh.data.clear += dt;
        if (hh.data.clear > 2.5) {
          hh.data.task = null;
          return true;
        }
        return false;
      }
      hh.data.clear = 0;
      const c = inTent.reduce((a, b) => (a.pos.distanceTo(hh.pos) < b.pos.distanceTo(hh.pos) ? a : b));
      hh.scriptMove(c.pos.x, c.pos.z, dt, 2.6);
      if (Math.random() < dt * 0.4) hh.say(['Shoo! SHOO!', 'Those are CONTEST pies!', 'Git!'][Math.floor(Math.random() * 3)], true);
      return false;
    };
  };

  /** The judges call the mayor over to announce the pie winner; Dale escorts her. */
  const callMayor = () => {
    bev.setState('script');
    bev.data.task = 'judging';
    bev.data.t = 0;
    bev.scriptAnim = 'idle';
    bev.say('A winner? On my way!', true);
    bev.script = (h, dt) => {
      if (!h.scriptMove(-3.5, -9.6, dt, 2.2)) return false;
      h.turnTo(Math.PI, dt);
      h.scriptAnim = 'wave';
      h.data.t += dt;
      if (h.data.t > 0.5 && !h.data.said1) {
        h.data.said1 = true;
        h.say('And the blue ribbon goes to... Marge\'s huckleberry!', true);
      }
      if (h.data.t > 5 && !h.data.said2) {
        h.data.said2 = true;
        h.say('Marge, honey, why is it covered in moose spit?', true);
        setTimeout(() => marge.say('I DID NOT ENTER IT!', true), 1500);
      }
      if (h.data.t > 13) {
        h.data.task = null;
        return true;
      }
      return false;
    };
    dale.setState('script');
    dale.data.task = 'escort';
    dale.scriptAnim = 'idle';
    dale.script = (h, dt) => {
      if (bev.data.task !== 'judging') {
        h.data.task = null;
        return true;
      }
      h.scriptMove(bev.pos.x - 1.6, bev.pos.z + 0.6, dt, 2.2);
      return false;
    };
  };

  const startParade = (ctx: LevelCtx) => {
    const w = ctx.world, m = ctx.moose;
    parade = true;
    ctx.audio.parade = true;
    ctx.audio.fanfare();
    ctx.hud.flash();
    ctx.hud.showHint('<b>THE PARADE BEGINS!</b> Lead the town down Main Street to the bandstand.', 7);
    const order = ['bev', 'dale', 'marge', 'hank', 'rosa', 'wes', 'clown', 'gus', 'darlene', 'lou', 'harold', 'dusty', 'ray'];
    const people = order.map((id) => w.humans.find((h) => h.id === id)).filter((h): h is Human => !!h);
    people.forEach((h, i) => {
      h.dropHeld();
      h.setState('script');
      h.data.task = 'parade';
      h.scriptAnim = 'wave';
      const row = Math.floor(i / 3), col = (i % 3) - 1;
      h.pos.set(m.pos.x + 3.2 + row * 1.7, 0, col * 1.5);
      h.script = (hh, dt) => {
        const tx = m.pos.x + 3.2 + row * 1.7;
        const tz = THREE.MathUtils.clamp(m.pos.z, -1.8, 1.8) + col * 1.5;
        const gap = Math.hypot(tx - hh.pos.x, tz - hh.pos.z);
        if (hh.scriptMove(tx, tz, dt, THREE.MathUtils.clamp(gap * 1.5, 2.2, 5.8))) hh.turnTo(-Math.PI / 2, dt);
        return false;
      };
    });
    setTimeout(() => bev.say('Make way for our GRAND MARSHAL!', true), 800);
    setTimeout(() => dale.say('...I can\'t believe I\'m doing this.', true), 3500);
  };

  return {
    id: 'days',
    title: 'Saddle Creek Days',
    subtitle: 'The annual rodeo and parade',
    heading: 'Saddle Creek Days Committee<small>Complaints Re: The Moose</small>',
    trophy: 'The Grand Marshal sash',
    spawn: [-44, 0, Math.PI / 2],
    camera: { baseYaw: 0, follow: false, distance: 16, pitch: 0.86 },
    complaints: [
      { id: 'pie', text: 'My huckleberry pie won first prize. I did not enter it. A MOOSE entered it.', author: 'Marge, Prairie Rose Diner' },
      { id: 'float', text: 'There is a moose on the hardware float. It is not part of the display.', author: "Hank, Hank's Hardware" },
      { id: 'speech', text: 'My welcome speech was drowned out by a bellow. It was a very good speech.', author: 'Mayor Bev' },
      { id: 'calves', text: 'Somebody opened the calf pen in the middle of the rodeo. The calves are in the pie tent.', author: 'Wes, Bar-W Ranch' },
      { id: 'barrel', text: 'Somebody knocked over my barrel. I am a professional. That barrel is my career.', author: 'Buckles, Rodeo Clown' },
      { id: 'sash', text: 'The Grand Marshal sash is missing from the bandstand. Again: we have no Grand Marshal.', author: 'Mayor Bev' },
      { id: 'final', text: 'Our Grand Marshal this year was a moose. The whole town followed it. Nobody can explain why.', author: 'The Saddle Creek Gazette', final: true },
    ],

    build(ctx) {
      const w = ctx.world;
      ctx.audio.parade = false;
      w.bounds = { minX: -48, maxX: 48, minZ: -25, maxZ: 8 };
      ground(w, 260, 260, C.grass);
      mountains(w, 0, 0, 130, 9);
      strip(w, [[-120, 0], [120, 0]], 8, C.road);
      // parade route: painted start and finish lines
      for (const lx of [34, FINISH_X]) {
        for (let i = 0; i < 8; i++) {
          for (let j = 0; j < 2; j++) {
            const t = box(0.5, 0.02, 1, (i + j) % 2 ? C.snow : C.black, [lx - 0.25 + j * 0.5, 0.05, -3.5 + i], undefined);
            t.castShadow = false;
            w.root.add(t);
          }
        }
      }
      const startSign = sign(['PARADE', 'STARTS HERE'], 3, 1.4, '#c8402f', '#fff6e0', 'bold 64px Georgia');
      startSign.position.set(34, 3.2, -5.2);
      startSign.rotation.y = Math.PI;
      w.root.add(startSign, box(0.15, 3.2, 0.15, C.woodDark, [34, 1.6, -5.1]));
      w.addCircle(34, -5.1, 0.2, 3);

      // ---- north side: storefronts in parade dress ----
      boardwalk(w, -34, 32, 4, 6.5);
      shop(w, { x0: -32, x1: -18, front: 6.5, depth: 10, dir: 1, height: 4.4, color: C.cream, trim: C.rust, name: 'Prairie Rose Diner', solid: true, windows: [[-29, 2.2], [-22, 2.2]], awning: C.rust, signColor: '#f6d9a6' });
      shop(w, { x0: -14, x1: 2, front: 6.5, depth: 10, dir: 1, height: 4.8, color: C.sage, trim: C.woodDark, name: "Hank's Hardware", solid: true, windows: [[-10.5, 3], [-0.5, 2.2]] });
      shop(w, { x0: 4, x1: 12, front: 6.5, depth: 10, dir: 1, height: 4.2, color: C.teal, trim: C.snow, name: "Gus's Barber", solid: true, windows: [[8, 3.4]], awning: C.snow });
      shop(w, { x0: 14, x1: 30, front: 6.5, depth: 10, dir: 1, height: 4.8, color: C.rust, trim: C.mustard, name: 'Old Saloon Souvenirs', solid: true, windows: [[18, 3], [27, 2.4]] });
      for (const x of [-33, -13, 3, 13, 31]) lamp(w, x, 3.8);
      // bunting across the street
      const flagColors = [C.red, C.snow, C.denim, C.mustard];
      // bunting strung along the boardwalk between the lamps
      const lampsX = [-33, -13, 3, 13, 31];
      for (let k = 0; k < lampsX.length - 1; k++) {
        const x0 = lampsX[k], x1 = lampsX[k + 1], n = Math.round((x1 - x0) / 0.7);
        for (let i = 1; i < n; i++) {
          const t = i / n, x = x0 + t * (x1 - x0), y = 4.1 - Math.sin(t * Math.PI) * 0.8;
          const f = cone(0.2, 0.42, 3, flagColors[i % 4], [x, y - 0.21, 3.8], [Math.PI, 0, 0]);
          f.castShadow = false;
          w.root.add(f);
        }
      }
      // Rosa's hat stand
      w.root.add(asset(group(cyl(0.05, 0.05, 1.5, 5, C.woodDark, [0, 0.75, 0]), cyl(0.35, 0.4, 0.06, 6, C.woodDark, [0, 0.03, 0]), box(0.9, 0.06, 0.06, C.woodDark, [0, 1.5, 0])).translateX(16.5).translateZ(5.3), 'Rosa\'s hat stand', 'structure'));
      w.addCircle(16.5, 5.3, 0.25, 1.5);
      const deco = cowboyHat(C.woodDark);
      deco.position.set(16.05, 1.65, 5.3);
      w.root.add(deco);
      w.boxes.push({ minX: 16.6, maxX: 17.2, minZ: 5.0, maxZ: 5.6, bottom: 1.64, top: 1.65, surface: true, enabled: true });
      hat = w.addProp(cowboyHat(C.woodLight), 16.9, 1.65, 5.3, {
        name: 'cowboy hat', weight: 'small', radius: 0.3, height: 0.3, owner: 'rosa', wearable: true,
        guard: { hold: true, radius: 4.2 },
      });
      addHuman(w, {
        id: 'rosa', name: 'Rosa', voice: 290,
        look: { shirt: C.teal, pants: C.rustDark, hat: 'cowboy', hatColor: C.cream, hair: C.black, skin: C.skin3 },
        routine: [
          { at: [14.6, 5.4], wait: 16, anim: 'sit', face: Math.PI },
          { at: [18.2, 5.0], wait: 4, anim: 'work', face: Math.PI },
        ],
        barks: { snatch: ['Not again, mister!', 'Those are $29.99!'], giveBack: ['That hat is NOT your size!'] },
      }, 14.6, 5.4, Math.PI);

      // ---- bandstand, podium and the sash ----
      const bs = new THREE.Group();
      bs.add(cyl(4, 4, 0.3, 6, C.snow, [0, 0.15, 0], [0, Math.PI / 6, 0]));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        if (i === 1) continue;
        bs.add(box(0.2, 3.2, 0.2, C.snow, [Math.cos(a) * 3.6, 1.9, Math.sin(a) * 3.6]));
      }
      bs.add(cone(4.6, 1.6, 6, C.red, [0, 4.3, 0], [0, Math.PI / 6, 0]), cyl(4.2, 4.2, 0.35, 6, C.snow, [0, 3.4, 0], [0, Math.PI / 6, 0]));
      bs.position.set(-21, 0, -11);
      w.root.add(asset(bs, 'Bandstand', 'building'));
      w.addOccluder(bs);
      w.addBox(-21, -11, 6.6, 6.6, 0.3, { surface: true });
      w.root.add(group(box(0.9, 1.2, 0.6, C.woodDark, [0, 0.9, 0]), box(1.0, 0.08, 0.7, C.wood, [0, 1.52, 0]), box(0.6, 0.4, 0.04, C.mustard, [0, 1.0, 0.31])).translateX(-21).translateZ(-8.8));
      w.addBox(-21, -8.8, 1.0, 0.7, 1.56, { surface: true });
      w.root.add(group(cyl(0.06, 0.06, 1.0, 5, C.mustard, [0, 0.8, 0]), box(0.6, 0.12, 0.6, C.berry, [0, 1.3, 0])).translateX(-18.4).translateZ(-8.7));
      w.addBox(-18.4, -8.7, 0.6, 0.6, 1.36, { surface: true });
      sash = w.addProp(sashModel(), -18.4, 1.36, -8.7, {
        name: 'Grand Marshal sash', weight: 'small', radius: 0.3, height: 0.1, owner: 'bev', wearable: true,
        guard: { safe: new THREE.Vector3(-21, 1.56, -8.8), radius: 4.2 },
      });
      bev = addHuman(w, {
        id: 'bev', name: 'Mayor Bev', voice: 250,
        look: { shirt: C.denim, pants: C.black, hat: 'bun', hair: C.snow, skin: C.skin2 },
        routine: [
          { at: [PODIUM.x, PODIUM.z], wait: 40, anim: 'work', face: 0 },
          { at: [-19.6, -10.6], wait: 5, anim: 'idle', face: 0 },
        ],
        barks: { snatch: ['That is CEREMONIAL!', 'Hooves OFF the sash!'], flee: ['Security! SECURITY!'] },
      }, PODIUM.x, PODIUM.z, 0);
      dale = addHuman(w, {
        id: 'dale', name: 'Sheriff Dale', voice: 140,
        look: { shirt: C.woodLight, pants: C.woodDark, hat: 'sheriff', hatColor: C.woodDark, beard: C.woodDark, skin: C.skin1 },
        post: zone(-21, -11, 11, 9),
        routine: [
          { at: [-15.8, -7.4], wait: 9, anim: 'idle', face: -Math.PI / 2 },
          { at: [-26.2, -7.4], wait: 9, anim: 'idle', face: Math.PI / 2 },
        ],
        barks: { shoo: ['Off the bandstand!', 'Not today, moose.', 'Move along!'] },
      }, -15.8, -7.4, 0);

      // ---- pie contest tent ----
      const tent = new THREE.Group();
      for (const [x, z] of [[-10, -7], [0, -7], [-10, -13], [0, -13]]) {
        tent.add(box(0.15, 3, 0.15, C.snow, [x, 1.5, z]));
        w.addCircle(x, z, 0.12, 3);
      }
      for (let i = 0; i < 10; i++) tent.add(box(1, 0.12, 6.4, i % 2 ? C.snow : C.red, [-10 + 0.5 + i, 3.05, -10]));
      w.root.add(asset(tent, 'Pie contest tent', 'building'));
      w.addOccluder(tent);
      const table = (x: number, z: number, wd: number, cloth: number) => {
        w.root.add(asset(group(box(wd, 0.08, 0.9, cloth, [0, 0.86, 0]), box(wd, 0.5, 0.04, cloth, [0, 0.62, 0.45]), box(0.08, 0.86, 0.8, C.woodDark, [wd / 2 - 0.2, 0.43, 0]), box(0.08, 0.86, 0.8, C.woodDark, [-wd / 2 + 0.2, 0.43, 0])).translateX(x).translateZ(z), 'Contest table', 'structure'));
        w.addBox(x, z, wd, 0.9, 0.9, { surface: true });
      };
      table(-7.5, -8.5, 4, C.snow);
      table(-1.5, -11.5, 3.2, C.denim);
      for (const [x, f] of [[-6.4, C.mustard], [-7.4, C.red]] as const) {
        const p = pie(f);
        p.position.set(x, 0.9, -8.5);
        w.root.add(p);
      }
      const es = sign(['PIE ENTRIES'], 2.2, 0.5, '#f3e8cf', '#7a2a1a', 'bold 60px Georgia');
      es.position.set(-7.5, 2.4, -7.0);
      es.rotation.y = Math.PI;
      const js = sign(['JUDGES'], 1.8, 0.5, '#f3e8cf', '#1f3a5f', 'bold 60px Georgia');
      js.position.set(-1.5, 2.4, -7.0);
      js.rotation.y = Math.PI;
      w.root.add(es, js);
      piePr = w.addProp(pie(), -8.8, 0.9, -8.5, {
        name: 'huckleberry pie', weight: 'small', radius: 0.3, height: 0.18, owner: 'marge',
        guard: { safe: new THREE.Vector3(-9.2, 0.9, -8.75), radius: 4.6 },
      });
      marge = addHuman(w, {
        id: 'marge', name: 'Marge', voice: 330,
        look: { shirt: C.pink, pants: C.denim, hat: 'bun', hair: C.rust, skin: C.skin1, apron: C.snow },
        routine: [
          { at: [-8.6, -7.3], wait: 10, anim: 'work', face: Math.PI },
          { at: [-5.6, -7.4], wait: 6, anim: 'work', face: Math.PI },
        ],
        barks: { snatch: ['Not THIS pie, buster!', 'I know that face!'], retrieve: ['My entry!'] },
      }, -8.6, -7.3, Math.PI);
      for (const [id, name, x, look] of [
        ['gus', 'Gus', -2.4, { shirt: C.snow, pants: C.black, hair: C.black, skin: C.skin3, beard: C.black }],
        ['darlene', 'Darlene', -0.6, { shirt: C.berry, pants: C.denim, hat: 'bun', hair: C.mustard, skin: C.skin1 }],
      ] as const) {
        addHuman(w, { id, name, voice: id === 'gus' ? 240 : 280, passive: true, look, routine: [{ at: [x, -12.6], wait: 99, anim: 'sit', face: 0 }] }, x, -12.6, 0);
      }

      // ---- rodeo arena, calf pen, clown ----
      const H = 1.4;
      strip(w, [[6.5, -15], [29.5, -15]], 15.4, C.dirt, 0.02);
      const fence = (x0: number, z0: number, x1: number, z1: number) => {
        const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 2.5));
        for (let i = 0; i <= n; i++) w.root.add(box(0.16, H, 0.16, C.snow, [x0 + ((x1 - x0) * i) / n, H / 2, z0 + ((z1 - z0) * i) / n]));
        for (const y of [0.5, 1.15]) w.root.add(box(0.08, 0.14, len, C.snow, [(x0 + x1) / 2, y, (z0 + z1) / 2], [0, Math.atan2(x1 - x0, z1 - z0), 0]));
        w.boxes.push({ minX: Math.min(x0, x1) - 0.15, maxX: Math.max(x0, x1) + 0.15, minZ: Math.min(z0, z1) - 0.15, maxZ: Math.max(z0, z1) + 0.15, bottom: 0, top: H, enabled: true });
      };
      fence(6, -7, 30, -7);
      fence(6, -23, 30, -23);
      fence(30, -7, 30, -23);
      fence(6, -7, 6, -10);
      fence(6, -13, 6, -23);
      fence(-1, -18, 0.4, -18);
      fence(2.6, -18, 4, -18);
      fence(-1, -18, -1, -23);
      fence(4, -18, 4, -23);
      fence(-1, -23, 4, -23);
      penCol = w.addBox(1.5, -18, 2.2, 0.3, H);
      penGate = group(box(2.2, 0.14, 0.1, C.woodLight, [1.1, 0.5, 0]), box(2.2, 0.14, 0.1, C.woodLight, [1.1, 1.1, 0]), box(0.12, 1.3, 0.1, C.woodLight, [2.1, 0.7, 0]));
      penGate.position.set(0.4, 0, -18);
      w.root.add(cone(0.8, 0.5, 4, C.mustard, [1.5, 0.25, -21.8], [0, Math.PI / 4, 0])); // hay pile
      w.root.add(asset(penGate, 'Calf pen gate', 'structure'));
      const as = sign(['RODEO'], 3, 0.8, '#7a2a1a', '#fff6e0', 'bold 80px Georgia');
      as.position.set(18, 2.4, -6.9);
      as.rotation.y = Math.PI;
      w.root.add(as, box(0.15, 2.5, 0.15, C.snow, [16.4, 1.25, -6.9]), box(0.15, 2.5, 0.15, C.snow, [19.6, 1.25, -6.9]));
      w.addInteractable({
        id: 'latch', pos: new THREE.Vector3(1.5, 1, -18), radius: 1.4, verbs: ['grab', 'swing'], enabled: true, cooldown: 1,
        prompt: 'E: Lift the latch on the calf pen',
        onTrigger: () => {
          if (penOpen) return;
          penOpen = true;
          penCol.enabled = false;
          calves.forEach((c) => {
            c.caught = false;
            c.target.set(-5 + (Math.random() - 0.5) * 7, 0, -10 + (Math.random() - 0.5) * 4);
            c.retarget = 8;
          });
          ctx.audio.squeak();
          w.noise(new THREE.Vector3(1.5, 0, -18), 10, 'latch');
          if (ctx.board.file('calves')) wes.say('MY CALVES!', true);
        },
      });
      const cr = rng(9);
      for (let i = 0; i < 4; i++) {
        const { g, legs } = calfModel();
        w.root.add(asset(g, 'Calf', 'animal'));
        const pos = v(-0.2 + cr() * 3.4, -22.2 + cr() * 3);
        calves.push({ obj: g, legs, pos, vel: new THREE.Vector3(), target: pos.clone(), retarget: 0, phase: cr() * 6, caught: true });
      }
      barrel = w.addProp(group(cyl(0.55, 0.55, 1.2, 8, C.mustard, [0, 0.6, 0], undefined, 0.02), cyl(0.57, 0.57, 0.12, 8, C.red, [0, 0.3, 0]), cyl(0.57, 0.57, 0.12, 8, C.red, [0, 0.9, 0]), box(0.5, 0.3, 0.02, C.snow, [0, 0.6, 0.56])), 15, 0, -15.6, {
        name: "clown's barrel", weight: 'heavy', radius: 0.6, height: 1.2, owner: 'clown', knockable: true, noise: 22,
      });
      clown = addHuman(w, {
        id: 'clown', name: 'Buckles', voice: 300,
        look: { shirt: C.red, pants: C.mustard, hat: 'cowboy', hatColor: C.berry, hair: C.rust, skin: C.skin1, apron: C.denim },
        post: zone(15, -15.6, 8, 7),
        routine: [
          { at: [15, -14.2], wait: 7, anim: 'wave', face: 0 },
          { at: [13, -16.2], wait: 5, anim: 'work', face: Math.PI / 2 },
        ],
        barks: { shoo: ['Hey! Wait for the show!', 'Back behind the rail, big guy!'], flee: ['That is NOT a bull!'] },
      }, 15, -14.2, 0);
      wes = addHuman(w, {
        id: 'wes', name: 'Wes', voice: 130,
        look: { shirt: C.denim, pants: C.woodDark, hat: 'cowboy', hatColor: C.woodDark, beard: C.snow, skin: C.skin1 },
        post: zone(1.5, -19, 8, 7),
        routine: [
          { at: [1.5, -16.4], wait: 9, anim: 'work', face: Math.PI },
          { at: [13, -12.5], wait: 10, anim: 'wave', face: Math.PI / 2 },
        ],
        barks: { shoo: ['Away from my calves!', 'Git! Not this time!'] },
      }, 1.5, -16.4, Math.PI);

      // ---- parade floats at the east end ----
      const mkFloat = (z: number, color: number, top: THREE.Object3D[], name: string) => {
        const g = new THREE.Group();
        g.add(box(6, 0.3, 3.2, color, [40, 0.15, z], undefined, 0.02), box(6.2, 0.08, 3.4, C.snow, [40, 0.3, z]));
        for (const x of [38, 42]) for (const s of [-1, 1]) g.add(cyl(0.3, 0.3, 0.2, 8, C.black, [x, 0.26, z + s * 1.66], [Math.PI / 2, 0, 0]));
        g.add(...top);
        const s = sign([name], 3.6, 0.7, '#fff6e0', '#2a2724', 'bold 64px Georgia');
        s.position.set(40, 0.75, z - 1.72);
        s.rotation.y = Math.PI;
        g.add(s);
        const boxes = [w.addBox(40, z, 6, 3.2, 0.3, { surface: true })];
        w.root.add(asset(g, `Parade float: ${name}`, 'vehicle'));
        floats.push({ g, boxes, x: 0 });
      };
      mkFloat(1.9, C.sage, [cyl(0.8, 0.8, 1.6, 10, C.snow, [38, 1.1, 1.9]), cyl(0.82, 0.82, 0.3, 10, C.red, [38, 1.7, 1.9]), cyl(0.84, 0.84, 0.08, 10, C.stone, [38, 1.92, 1.9])], "HANK'S HARDWARE");
      floats[0].boxes.push(w.addBox(38, 1.9, 1.6, 1.6, 2.3));
      mkFloat(-1.9, C.cream, [cyl(1.4, 1.2, 0.5, 10, C.cream, [40.5, 0.6, -1.9]), cyl(1.3, 1.3, 0.12, 10, C.berry, [40.5, 0.88, -1.9])], 'PRAIRIE ROSE');
      floats[1].boxes.push(w.addBox(40.5, -1.9, 2.6, 2.6, 1.3));
      w.root.add(box(0.9, 0.8, 0.9, C.wood, [45.2, 0.4, -0.4]));
      w.addBox(45.2, -0.4, 0.9, 0.9, 0.8, { surface: true });
      for (const [i, [x, z]] of [[45.0, -0.6], [45.4, -0.6], [45.0, -0.2], [45.4, -0.2]].entries()) {
        const can = group(cyl(0.14, 0.14, 0.28, 8, [C.red, C.denim, C.mustard, C.teal][i], [0, 0.14, 0]), cyl(0.145, 0.145, 0.03, 8, C.stone, [0, 0.29, 0]));
        w.addProp(can, x, 0.8, z, { name: 'paint can', weight: 'small', radius: 0.17, height: 0.3, owner: 'hank', knockable: true, noise: 10 });
      }
      hank = addHuman(w, {
        id: 'hank', name: 'Hank', voice: 160,
        look: { shirt: C.mustard, pants: C.denim, hat: 'cap', hatColor: C.rust, beard: C.woodDark, skin: C.skin2, apron: C.wood },
        post: zone(40.5, 0, 11, 9.4),
        routine: [
          { at: [45.6, 2.2], wait: 12, anim: 'idle', face: -Math.PI / 2 },
          { at: [45.8, 0.8], wait: 4, anim: 'work', face: Math.PI },
        ],
        barks: { shoo: ['OFF my float!', 'Not this year!', 'I KNOW you!'], retrieve: ['My display!', 'Every. Single. Time.'] },
      }, 45.6, 2.2, -Math.PI / 2);

      // ---- spectators ----
      const spectate = (id: string, name: string, x: number, look: Parameters<typeof addHuman>[1]['look'], face = 0) =>
        addHuman(w, { id, name, voice: 180, passive: true, look, routine: [{ at: [x, -5.4], wait: 99, anim: 'idle', face }] }, x, -5.4, face);
      spectate('lou', 'Lou', -27, { shirt: C.sage, pants: C.pine, hat: 'bald', beard: C.snow, skin: C.skin2 }, Math.PI);
      spectate('dusty', 'Dusty', -31, { shirt: C.red, pants: C.denim, hat: 'cap', hatColor: C.snow, skin: C.skin1 }, Math.PI);
      spectate('ray', 'Ray', -14, { shirt: C.berry, pants: C.denim, hat: 'cap', hatColor: C.red, skin: C.skin1 }, Math.PI);
      harold = spectate('harold', 'Harold', 2, { shirt: C.mustard, pants: C.cream, hat: 'cap', hatColor: C.teal, skin: C.skin1, backpack: C.teal }, 0);

      const tr = rng(33);
      for (let i = 0; i < 40; i++) tree(w, -60 + tr() * 120, 18 + tr() * 30, 0.8 + tr() * 0.6, i, false);
      for (let i = 0; i < 30; i++) tree(w, -60 + tr() * 120, -27 - tr() * 30, 0.8 + tr() * 0.6, i + 50, false);

      w.events.on('knock', ({ prop, newlyTipped }: { prop: Prop; newlyTipped: boolean }) => {
        if (prop === barrel && newlyTipped && ctx.board.file('barrel')) clown.say('My BARREL! My CAREER!', true);
      });
      w.events.on('snatch', ({ prop }: { prop: Prop }) => {
        if (prop === piePr) hint(ctx, 'pie', 'Marge remembers you. She\'ll need something <b>bigger</b> than a moose to worry about.', 8);
        if (prop === sash) hint(ctx, 'sash', 'Mayor Bev won\'t let the sash out of her sight. Maybe the <b>pie judges</b> could use her.', 8);
        if (prop === hat) hint(ctx, 'hat', 'Rosa\'s holding the hat tight. She startles easily.', 6);
      });

      w.nav = ([
        [4.4, -11.5], [7.8, -11.5], [1.5, -16], [1.5, -19.6], [-2.4, -16], [5.2, -16], [-5, -6], [-11, -10], [1, -10], [-5, -14],
        [-21, -6.4], [-16.6, -8], [-25.4, -8], [-21, -14.8], [44.6, 4.8], [44.6, -4.6], [35, 4.8], [35, -4.6], [16, 3.5], [-5, 0], [20, 0],
      ] as [number, number][]).map(([x, z]) => v(x, z));
    },

    update(ctx, dt) {
      const w = ctx.world, m = ctx.moose, b = ctx.board;
      if (w.time > 1.5) hint(ctx, 'start', 'It\'s <b>Saddle Creek Days</b>! The whole town is here, and they all remember you. Check the board <b>(Tab)</b>.', 8);

      // ---- everyone remembers the moose ----
      for (const h of w.humans) {
        if (remembered.has(h.id) || !REMEMBER[h.id] || parade) continue;
        if (Math.hypot(h.pos.x - m.pos.x, h.pos.z - m.pos.z) < 8.5) {
          remembered.add(h.id);
          h.say(REMEMBER[h.id], true);
        }
      }
      // Harold photographs the moose
      photoT -= dt;
      if (photoT <= 0 && Math.hypot(harold.pos.x - m.pos.x, harold.pos.z - m.pos.z) < 12) {
        photoT = 4;
        ctx.audio.shutter();
        ctx.hud.flash();
      }

      // ---- Mayor Bev's speech ----
      if (bev.state === 'routine' && near(bev, PODIUM, 1.2)) lastSpeech = w.time;
      // the bellow itself alerts Bev before this runs, so count the last half second
      const speaking = w.time - lastSpeech < 0.5;
      if (speaking && bev.state === 'routine') {
        speechT -= dt;
        if (speechT <= 0) {
          speechT = 5;
          bev.say(['Welcome, one and all, to the 87th Saddle Creek Days!', 'Our town has faced... challenges this year.', 'Mostly one challenge. A large, brown one.', 'But we are a RESILIENT people!', 'And now, a few words about the new parking meters...'][Math.floor(w.time / 5) % 5], true);
        }
      }
      const bel = m.isBellowing;
      if (bel && !lastBellow && Math.hypot(m.pos.x - PODIUM.x, m.pos.z - PODIUM.z) < 12) {
        if (speaking) {
          if (b.file('speech')) setTimeout(() => bev.say('...I\'m sorry. Was that a MOOSE?', true), 900);
        } else hint(ctx, 'speechwait', 'Wait until Mayor Bev is <b>at the podium</b> giving her speech.', 5);
      }
      lastBellow = bel;
      if (Math.hypot(m.pos.x - PODIUM.x, m.pos.z - PODIUM.z) < 14) hint(ctx, 'bandstand', 'Mayor Bev is giving her big speech. It would be a shame if something <b>drowned it out</b>.', 6);

      // ---- calves ----
      penGate.rotation.y += ((penOpen ? 1.6 : 0) - penGate.rotation.y) * Math.min(1, dt * 5);
      for (const c of calves) {
        const penned = inZone(PEN, c.pos);
        c.retarget -= dt;
        if (c.retarget <= 0) {
          c.retarget = 2 + Math.random() * 3;
          if (penned && (!penOpen || c.caught)) c.target.set(-0.4 + Math.random() * 3.8, 0, -22.4 + Math.random() * 3.8);
          else c.target.set(-10 + Math.random() * 16, 0, -14 + Math.random() * 8);
        }
        let tx = c.target.x, tz = c.target.z;
        const inArena = inZone(ARENA, c.pos), tgtArena = inZone(ARENA, c.target);
        if (penned && !inZone(PEN, c.target)) {
          if (Math.hypot(c.pos.x - 1.5, c.pos.z + 18.4) > 0.8) { tx = 1.5; tz = -18.4; } else { tx = 1.5; tz = -15.5; }
        } else if (inArena && !tgtArena) {
          if (Math.hypot(c.pos.x - 6.8, c.pos.z + 11.5) > 0.9) { tx = 6.8; tz = -11.5; } else { tx = 4; tz = -11.5; }
        }
        const steer = new THREE.Vector3(tx - c.pos.x, 0, tz - c.pos.z);
        let speed = penned && penOpen && !c.caught ? 2.4 : penned ? 1.0 : 1.8;
        if (steer.length() < 0.3) steer.set(0, 0, 0);
        const dm = Math.hypot(c.pos.x - m.pos.x, c.pos.z - m.pos.z);
        if (dm < 4.5 && !penned) {
          steer.set(c.pos.x - m.pos.x, 0, c.pos.z - m.pos.z).normalize().multiplyScalar(3);
          speed = 3.2;
        }
        for (const h of w.humans) {
          if (h.state !== 'script') continue;
          const dh = Math.hypot(c.pos.x - h.pos.x, c.pos.z - h.pos.z);
          if (dh < 2.0 && dh > 1e-3) {
            steer.add(new THREE.Vector3((c.pos.x - h.pos.x) / dh, 0, (c.pos.z - h.pos.z) / dh).multiplyScalar(2));
            speed = Math.max(speed, 2.5);
          }
        }
        for (const o of calves) {
          if (o === c) continue;
          const dx = c.pos.x - o.pos.x, dz = c.pos.z - o.pos.z, d = Math.hypot(dx, dz);
          if (d < 1.1 && d > 1e-4) steer.add(new THREE.Vector3(dx / d, 0, dz / d));
        }
        if (steer.lengthSq() > 1e-4) steer.normalize().multiplyScalar(speed);
        c.vel.lerp(steer, Math.min(1, dt * 3));
        c.pos.addScaledVector(c.vel, dt);
        c.pos.x = THREE.MathUtils.clamp(c.pos.x, -30, 31);
        c.pos.z = THREE.MathUtils.clamp(c.pos.z, -24, 3.5);
        w.resolve(c.pos, 0.45, 0, 1.2);
        const sp = c.vel.length();
        c.phase += sp * dt * 5;
        c.obj.position.copy(c.pos);
        c.obj.position.y = sp > 2 ? Math.abs(Math.sin(c.phase)) * 0.15 : 0;
        if (sp > 0.2) c.obj.rotation.y = Math.atan2(c.vel.x, c.vel.z);
        c.legs.forEach((l, i) => (l.rotation.x = Math.sin(c.phase + (i % 3 === 0 ? 0 : Math.PI)) * 0.6 * Math.min(1, sp)));
      }
      if (!parade && loose().length) {
        if (wes.data.task !== 'calves' && wes.state !== 'flee') roundUp(w, wes);
        if (clown.data.task !== 'calves' && clown.state !== 'flee') roundUp(w, clown);
        if (marge.data.task !== 'calves' && marge.state !== 'flee' && calves.some((c) => inZone(TENT_WIDE, c.pos))) guardTent(marge);
      }
      if (marge.data.task === 'calves' && !b.isDone('pie')) hint(ctx, 'margeout', 'Marge is busy with the calves. Her pie is <b>unguarded</b>! The judges\' table is right there...', 7);
      if (clown.data.task === 'calves' && !b.isDone('barrel')) hint(ctx, 'clownout', 'Buckles has left his <b>barrel</b>.', 5);
      if (Math.hypot(m.pos.x - 1.5, m.pos.z + 18) < 5 && !penOpen) hint(ctx, 'latch', 'The calf pen. Wes keeps an eye on it, but he also <b>helps Buckles in the arena</b>.', 7);

      // ---- pie contest ----
      if (!b.isDone('pie') && !piePr.heldBy && inZone(JUDGES, piePr.pos) && piePr.pos.y > 0.6) {
        b.file('pie');
        ctx.audio.fanfare();
        const gus = w.humans.find((h) => h.id === 'gus');
        gus?.say('A late entry! It\'s... delicious. MAYOR! We have a WINNER!', true);
        if (bev.state !== 'flee') callMayor();
      }
      if (bev.data.task === 'judging' && !b.isDone('sash')) hint(ctx, 'bevout', 'Mayor Bev and Sheriff Dale have left the bandstand. The <b>sash</b> is back on its cushion!', 7);

      // ---- float ----
      if (!b.isDone('float') && m.pos.y > 0.2 && (inZone(FLOAT_A, m.pos) || inZone(FLOAT_B, m.pos))) {
        b.file('float');
        hank.say('GET OFF MY FLOAT!', true);
      }
      if (Math.hypot(m.pos.x - 44, m.pos.z - 1.9) < 6 && !b.isDone('float')) hint(ctx, 'float', 'Hank guards the floats. He can\'t stand a <b>messy display</b>.', 6);

      // ---- sash ----
      if (!b.isDone('sash') && sash.heldBy === 'worn') {
        b.file('sash');
        bev.say('The SASH!', true);
      }

      // ---- the parade ----
      if (b.finalUnlocked && !parade) {
        const ready = m.worn.includes(sash) && m.worn.includes(hat);
        if (inZone(START, m.pos)) {
          if (ready) startParade(ctx);
          else hint(ctx, 'notready', 'A Grand Marshal needs <b>the sash</b> and <b>a cowboy hat</b>. Rosa has one at her stand.', 6);
        }
      }
      if (parade && !finished) {
        // floats roll along behind the town
        const tail = Math.max(...w.humans.filter((h) => h.data.task === 'parade').map((h) => h.pos.x), m.pos.x);
        for (const f of floats) {
          const want = Math.min(0, tail + 4 - 37);
          const dx = THREE.MathUtils.clamp(want - f.x, -2.4 * dt, 0);
          if (dx < 0) {
            f.x += dx;
            f.g.position.x = f.x;
            for (const bx of f.boxes) {
              bx.minX += dx;
              bx.maxX += dx;
            }
          }
        }
        if (m.pos.x < FINISH_X && Math.abs(m.pos.z) < 4.5) {
          if (m.worn.includes(sash) && m.worn.includes(hat)) {
            finished = true;
            ctx.audio.fanfare();
            for (let i = 0; i < 90; i++) {
              const c = box(0.12, 0.02, 0.08, [C.red, C.snow, C.denim, C.mustard, C.pink][i % 5], [m.pos.x + (Math.random() - 0.5) * 8, 6 + Math.random() * 3, m.pos.z + (Math.random() - 0.5) * 8]);
              c.castShadow = false;
              w.root.add(c);
              confetti.push({ m: c, v: new THREE.Vector3((Math.random() - 0.5) * 1.5, -1.2 - Math.random(), (Math.random() - 0.5) * 1.5), spin: (Math.random() - 0.5) * 10 });
            }
            bev.say('Saddle Creek, I give you... your GRAND MARSHAL!', true);
            setTimeout(() => dale.say('Somebody write that moose a ticket.', true), 2500);
            b.file('final');
          } else hint(ctx, 'lostgear', 'The Grand Marshal needs to be wearing <b>the sash and the hat</b>!', 5);
        }
      }
      for (const c of confetti) {
        if (c.m.position.y <= 0.05) continue;
        c.m.position.addScaledVector(c.v, dt);
        c.m.rotation.x += c.spin * dt;
        c.m.rotation.z += c.spin * 0.7 * dt;
      }
    },

    restoreState(ctx) {
      // the pie already won but the sash is still on the bandstand: the judges call the Mayor over again
      if (ctx.board.isDone('pie') && !ctx.board.isDone('sash')) {
        setTimeout(() => {
          ctx.world.humans.find((h) => h.id === 'gus')?.say('Mayor! About that pie...', true);
          if (bev.state !== 'flee') callMayor();
        }, 2500);
      }
    },

    debug: () => ({ penOpen, parade, finished, loose: loose().length, marge: marge.data.task ?? null, bev: bev.data.task ?? null, clown: clown.data.task ?? null }),

    onFinalUnlocked(ctx) {
      ctx.hud.showHint('Final complaint! Wear <b>the Grand Marshal sash</b> and <b>a cowboy hat</b>, then go to the <b>parade start</b> at the east end of Main Street.', 10);
    },
  };
}
