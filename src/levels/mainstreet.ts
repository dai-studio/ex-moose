import * as THREE from 'three';
import { asset, box, cyl, group, ico, rng } from '../engine/lowpoly';
import { C } from '../engine/palette';
import { addHuman, type Human } from '../game/human';
import { Traffic } from '../game/traffic';
import type { Level, LevelCtx } from '../game/level';
import { inZone, zone, type Prop, type StaticBox, type World } from '../game/world';
import { boardwalk, bush, ground, hitchingPost, lamp, mountains, shop, sign, strip, tree } from './env';

// design.dai "Level 1: Main Street".
// Street runs along X. North storefronts face south (toward the camera).

const ROAD = zone(-2, 0, 100, 7.2);
const HARDWARE_IN = zone(-6, 11.5, 14, 8);

function pie() {
  return group(cyl(0.32, 0.26, 0.12, 8, C.cream, [0, 0.06, 0]), cyl(0.3, 0.3, 0.04, 8, C.berry, [0, 0.13, 0]), cyl(0.33, 0.33, 0.03, 8, C.woodLight, [0, 0.12, 0]));
}

function cowboyHat(color: number) {
  return group(cyl(0.42, 0.42, 0.05, 8, color, [0, 0.03, 0]), cyl(0.2, 0.24, 0.28, 7, color, [0, 0.18, 0]), cyl(0.245, 0.245, 0.06, 7, C.rustDark, [0, 0.1, 0]));
}

export function makeMainStreet(): Level {
  let piePr: Prop, hat: Prop, newsbox: Prop;
  let marge: Human, hank: Human, gus: Human, customer: Human, rosa: Human, dale: Human;
  let loadDoor: THREE.Object3D, loadCol: StaticBox;
  let doorOpen = false, closeRequested = false;
  let bellRings = 0;
  let traffic: Traffic;
  let stopT = 0;
  let snatchCount: Record<string, number> = {};
  const hinted = new Set<string>();

  const hint = (ctx: LevelCtx, id: string, text: string, dur = 7) => {
    if (hinted.has(id)) return;
    hinted.add(id);
    ctx.hud.showHint(text, dur);
  };

  const setDoor = (w: World, open: boolean) => {
    doorOpen = open;
    loadCol.enabled = !open;
    w.audio?.thud('medium');
  };

  return {
    id: 'main',
    title: 'Main Street',
    subtitle: 'Downtown Saddle Creek',
    heading: 'Saddle Creek Community Board<small>Complaints Re: The Moose</small>',
    trophy: 'A huckleberry pie and a cowboy hat',
    spawn: [-44, 0, Math.PI / 2],
    camera: {
      baseYaw: 0, follow: false, distance: 15, pitch: 0.86,
      distanceAt: (p) => (inZone(HARDWARE_IN, p) ? 9.5 : undefined),
    },
    complaints: [
      { id: 'hardware', text: 'There was a MOOSE in my hardware store. Inside. Near the paint.', author: "Hank, Hank's Hardware" },
      { id: 'pie', text: 'A moose took a huckleberry pie right off my windowsill.', author: 'Marge, Prairie Rose Diner' },
      { id: 'haircut', text: 'I asked for "a little off the top." The moose had other ideas.', author: "A customer at Gus's Barber Shop" },
      { id: 'bell', text: 'Somebody rang the shop bell five times and nobody came in.', author: 'Rosa, Old Saloon Souvenirs' },
      { id: 'meter', text: 'Parking meter knocked flat. Coins everywhere. Suspect: large, brown.', author: 'Sheriff Dale' },
      { id: 'hat', text: 'One cowboy hat missing from the rack. Last seen on a moose.', author: 'Rosa, Old Saloon Souvenirs' },
      { id: 'final', text: 'Moose standing in the middle of Main Street, in a hat, holding a pie. Traffic backed up to the county line.', author: 'Sheriff Dale', final: true },
    ],

    build(ctx) {
      const w = ctx.world;
      w.bounds = { minX: -48, maxX: 46, minZ: -22, maxZ: 25 };
      traffic = new Traffic(w, { lanes: [-1.9, 1.9], spawnX: 50, interval: [6, 12] });
      ground(w, 260, 260, C.grass);
      mountains(w, 0, 0, 130, 9);
      // road
      strip(w, [[-120, 0], [120, 0]], 8, C.road);
      for (let x = -60; x < 60; x += 4) {
        const l = box(2, 0.02, 0.18, C.roadLine, [x, 0.05, 0]);
        l.castShadow = false;
        w.root.add(l);
      }
      // back lots
      strip(w, [[-34, 20.5], [32, 20.5]], 8, C.dirt, 0.015);
      strip(w, [[-34, -20], [32, -20]], 7, C.dirt, 0.015);
      boardwalk(w, -34, 32, 4, 6.5);
      boardwalk(w, -34, 32, -6.5, -4);

      // ---- north side ----
      shop(w, { x0: -32, x1: -18, front: 6.5, depth: 10, dir: 1, height: 4.4, color: C.cream, trim: C.rust, name: 'Prairie Rose Diner', doors: [[-20, 1.0]], windows: [[-29, 2.2]], awning: C.rust, signColor: '#f6d9a6' });
      shop(w, { x0: -14, x1: 2, front: 6.5, depth: 10, dir: 1, height: 4.8, color: C.sage, trim: C.woodDark, name: "Hank's Hardware", doors: [[-5, 1.0]], backDoors: [[-8, 3.4]], windows: [[-10.5, 3], [-0.5, 2.2]] });
      shop(w, { x0: 6, x1: 16, front: 6.5, depth: 10, dir: 1, height: 4.2, color: C.teal, trim: C.snow, name: "Gus's Barber", doors: [[8, 1.0]], windows: [[12, 3.4]], awning: C.snow });
      shop(w, { x0: 18, x1: 30, front: 6.5, depth: 10, dir: 1, height: 5.4, color: C.stone, trim: C.stoneDark, name: 'Saddle Creek Bank', solid: true, windows: [[21, 2], [27, 2]] });
      // ---- south side ----
      shop(w, { x0: -30, x1: -12, front: -6.5, depth: 10, dir: -1, height: 4.8, color: C.rust, trim: C.mustard, name: 'Old Saloon Souvenirs', doors: [[-19, 1.0]], windows: [[-25, 3], [-15, 2.4]] });
      shop(w, { x0: -8, x1: 4, front: -6.5, depth: 10, dir: -1, height: 4.2, color: C.cream, trim: C.denim, name: 'Post Office', solid: true, windows: [[-2, 3]] });
      shop(w, { x0: 8, x1: 20, front: -6.5, depth: 10, dir: -1, height: 4.4, color: C.woodLight, trim: C.woodDark, name: 'Sheriff', solid: true, windows: [[14, 2.5]] });
      shop(w, { x0: 22, x1: 30, front: -6.5, depth: 10, dir: -1, height: 4.6, color: C.mustard, trim: C.rust, name: 'Gazette', solid: true });

      // dressing
      const r = rng(21);
      for (let i = 0; i < 70; i++) {
        const x = -48 - r() * 70, z = (r() - 0.5) * 100;
        if (Math.abs(z) < 6) continue;
        tree(w, x + 10, z, 0.8 + r() * 0.7, i, x + 10 > -48);
      }
      for (let i = 0; i < 30; i++) {
        const x = 36 + r() * 60, z = (r() - 0.5) * 90;
        if (Math.abs(z) < 7) continue;
        tree(w, x, z, 0.8 + r() * 0.6, i + 100, false);
      }
      for (let i = 0; i < 12; i++) tree(w, -30 + i * 5.5 + r() * 2, 27 + r() * 4, 0.9 + r() * 0.4, i + 200, false);
      for (let i = 0; i < 12; i++) tree(w, -30 + i * 5.5 + r() * 2, -25 - r() * 4, 0.9 + r() * 0.4, i + 300, false);
      for (const x of [-33, -13, 5, 17, 31]) lamp(w, x, 3.8);
      for (const x of [-31, -11, 6, 21, 31]) lamp(w, x, -3.8);
      hitchingPost(w, -36, 3.6);
      hitchingPost(w, 34, -3.6);
      bush(w, -16, 5.8, 0.6, C.grassDark, 3);
      bush(w, 4, 5.8, 0.6, C.grassDark, 4);
      // barber pole
      const pole = group(cyl(0.12, 0.12, 1.3, 8, C.snow, [0, 2.2, 0]), cyl(0.125, 0.125, 0.18, 8, C.red, [0, 2.0, 0]), cyl(0.125, 0.125, 0.18, 8, C.denim, [0, 2.45, 0]), ico(0.15, 0, C.snow, [0, 2.95, 0]));
      pole.position.set(6.6, 0, 6.1);
      w.root.add(asset(pole, 'Barber pole', 'structure'));
      // barrels for mischief
      const barrel = () => group(cyl(0.38, 0.38, 1.0, 8, C.wood, [0, 0.5, 0], undefined, 0.02), cyl(0.4, 0.4, 0.08, 8, C.black, [0, 0.25, 0]), cyl(0.4, 0.4, 0.08, 8, C.black, [0, 0.75, 0]));
      for (const [x, z] of [[-33, 5.5], [2.8, 5.6], [-11, -5.6], [5.5, -5.6], [31, 5.5]]) w.addProp(barrel(), x, 0.15, z, { name: 'barrel', weight: 'medium', radius: 0.4, height: 1.0, knockable: true });

      // ---- Diner: Marge and the pie ----
      w.addBox(-24, 10.85, 6, 0.7, 1.1, { surface: true });
      w.root.add(box(6, 1.1, 0.7, C.woodLight, [-24, 0.55, 10.85]));
      w.addBox(-24.5, 6.25, 2, 0.5, 1.2, { surface: true, bottom: 0.9 });
      w.root.add(box(2, 0.12, 0.5, C.snow, [-24.5, 1.14, 6.25]));
      w.root.add(box(1.8, 1.3, 0.1, C.glass, [-24.5, 1.9, 6.35]));
      const decoyPie = pie();
      decoyPie.position.set(-26, 1.1, 10.85);
      w.root.add(decoyPie);
      piePr = w.addProp(pie(), -24.5, 1.2, 6.25, {
        name: 'huckleberry pie', weight: 'small', radius: 0.3, height: 0.18, owner: 'marge',
        guard: { safe: new THREE.Vector3(-23.5, 1.1, 10.85), radius: 3.4 },
      });
      for (const [x, z] of [[-29, 9], [-29, 13.5]]) {
        w.root.add(cyl(0.6, 0.6, 0.08, 8, C.snow, [x, 0.9, z]), cyl(0.08, 0.08, 0.9, 5, C.black, [x, 0.45, z]));
      }
      marge = addHuman(w, {
        id: 'marge', name: 'Marge', voice: 330,
        look: { shirt: C.rust, pants: C.woodDark, hat: 'bun', hair: C.snow, apron: C.snow, skin: C.skin1 },
        routine: [
          { at: [-24, 11.8], wait: 5, anim: 'work', face: Math.PI },
          { at: [-24.3, 7.5], wait: 4, anim: 'idle', face: Math.PI },
          { at: [-28, 10.5], wait: 4, anim: 'work' },
          { at: [-22, 11.8], wait: 3, anim: 'work', face: Math.PI },
        ],
        barks: { snatch: ['Oh no you don\'t!', 'Not my pies!', 'Shoo! These are for paying customers!'], retrieve: ['My newspaper box!', 'Oh, for Pete\'s sake.'], giveBack: ['That pie is $4.50!', 'Bring that back!'] },
      }, -24, 11.8, Math.PI);

      // newspaper box across the street, belongs to the diner
      const nb = group(box(0.7, 1.1, 0.6, C.red, [0, 0.55, 0], undefined, 0.02), box(0.6, 0.4, 0.05, C.glass, [0, 0.85, 0.31]), box(0.78, 0.08, 0.68, C.black, [0, 1.13, 0]));
      const nbt = sign(['THE GAZETTE'], 0.6, 0.14, '#c0392b', '#fff', 'bold 80px Georgia');
      nbt.position.set(0, 0.45, 0.34);
      nb.add(nbt);
      newsbox = w.addProp(nb, -24.5, 0.15, -5.2, { name: 'newspaper box', weight: 'heavy', radius: 0.45, height: 1.1, owner: 'marge', knockable: true, noise: 20 });
      newsbox.data.noGrab = true;

      // ---- Hardware: Hank and the loading door ----
      for (const x of [-11, -7.5]) {
        w.addBox(x, 10.8, 0.8, 3.6, 1.7, { surface: true });
        w.root.add(box(0.8, 1.7, 3.6, C.woodDark, [x, 0.85, 10.8]));
        for (let i = 0; i < 4; i++) {
          const can = group(cyl(0.16, 0.16, 0.3, 7, [C.rust, C.teal, C.mustard, C.snow][i], [0, 0.15, 0]), cyl(0.17, 0.17, 0.03, 7, C.stone, [0, 0.3, 0]));
          w.addProp(can, x, 1.7, 9.4 + i * 0.95, { name: 'paint can', weight: 'small', radius: 0.17, height: 0.3, owner: 'hank', knockable: true, noise: 9 });
        }
      }
      w.addBox(-1.5, 8.6, 4, 0.7, 1.1, { surface: true });
      w.root.add(box(4, 1.1, 0.7, C.wood, [-1.5, 0.55, 8.6]));
      w.root.add(box(0.5, 0.35, 0.4, C.stoneDark, [-0.5, 1.28, 8.6]));
      loadCol = w.addBox(-8, 16.5, 3.4, 0.3, 3);
      loadDoor = box(3.4, 2.6, 0.12, C.woodLight, [-8, 1.3, 16.62]);
      w.root.add(loadDoor);
      w.root.add(box(5, 0.25, 2.2, C.stone, [-8, 0.125, 17.8]));
      w.addBox(-8, 17.8, 5, 2.2, 0.25, { surface: true });
      hank = addHuman(w, {
        id: 'hank', name: 'Hank', voice: 160,
        look: { shirt: C.mustard, pants: C.denim, hat: 'cap', hatColor: C.rust, beard: C.woodDark, skin: C.skin2, apron: C.wood },
        post: HARDWARE_IN,
        routine: [
          { at: [-1.5, 9.6], wait: 6, anim: 'work', face: Math.PI },
          { at: [-9.25, 10.5], wait: 4, anim: 'work', face: -Math.PI / 2 },
          {
            at: [-8, 15.3], wait: 12, anim: 'sweep', face: 0, id: 'dock',
            arrive: (h) => { setDoor(w, true); h.say('Delivery day...', true); },
            leave: () => { closeRequested = true; },
          },
          { at: [-3, 13], wait: 3, anim: 'idle' },
        ],
        barks: { shoo: ['Not in the STORE!', 'Out! Out! Mind the paint!', 'Customers only!'], retrieve: ['My display!', 'I JUST stacked those.'] },
      }, -1.5, 9.6, Math.PI);

      // ---- Barber: Gus, sidewalk haircut ----
      w.root.add(group(box(0.8, 0.5, 0.8, C.rust, [0, 0.4, 0]), box(0.8, 0.8, 0.15, C.rust, [0, 0.9, -0.35]), cyl(0.25, 0.3, 0.3, 6, C.stone, [0, 0.1, 0])).translateX(12).translateZ(5.6));
      w.addBox(12, 5.6, 0.9, 0.9, 1.3);
      customer = addHuman(w, { id: 'customer', name: 'Customer', passive: true, voice: 200, look: { shirt: C.snow, pants: C.denim, hair: C.mustard, skin: C.skin1 } }, 12, 5.55, Math.PI);
      customer.anim = 'sit';
      customer.routine = [{ at: [12, 5.55], wait: 999, anim: 'sit', face: Math.PI }];
      gus = addHuman(w, {
        id: 'gus', name: 'Gus', voice: 240,
        look: { shirt: C.snow, pants: C.black, hat: 'bald', beard: C.stone, skin: C.skin3 },
        routine: [
          { at: [13.1, 5.4], wait: 14, anim: 'work', face: -Math.PI / 2, id: 'cut', arrive: (h) => (h.data.cutting = true), leave: (h) => (h.data.cutting = false) },
          { at: [10, 5.4], wait: 5, anim: 'sweep' },
        ],
        barks: { calm: ['Now where was I...', 'Steady hands, Gus.'] },
      }, 13.1, 5.4, -Math.PI / 2);

      // ---- Old Saloon: Rosa, the bell and the hat rack ----
      w.root.add(group(box(0.06, 0.3, 0.06, C.black, [0, 3.1, 0]), cyl(0.12, 0.22, 0.28, 7, C.mustard, [0, 2.85, 0])).translateX(-19).translateZ(-6.15));
      w.addInteractable({
        id: 'bell', pos: new THREE.Vector3(-19, 2.85, -6.1), radius: 0.9, verbs: ['swing', 'grab'], enabled: true, cooldown: 0.45,
        prompt: 'Space or E: Ring the shop bell',
        onTrigger: () => {
          bellRings++;
          ctx.audio.bell();
          if (bellRings === 2) rosa.say('Coming!', true);
          if (bellRings === 4) rosa.say("Who's there?", true);
          if (bellRings >= 5 && ctx.board.file('bell')) rosa.say('Oh, come ON.', true);
        },
      });
      w.root.add(group(box(1.6, 0.1, 0.5, C.wood, [0, 0.5, 0]), box(1.6, 0.5, 0.08, C.wood, [0, 0.8, -0.22]), box(0.1, 0.5, 0.4, C.woodDark, [-0.7, 0.25, 0]), box(0.1, 0.5, 0.4, C.woodDark, [0.7, 0.25, 0])).translateX(-13.6).translateZ(-5.68).rotateY(Math.PI));
      w.root.add(group(cyl(0.05, 0.05, 1.5, 5, C.woodDark, [0, 0.75, 0]), cyl(0.35, 0.4, 0.06, 6, C.woodDark, [0, 0.03, 0]), box(0.9, 0.06, 0.06, C.woodDark, [0, 1.5, 0])).translateX(-16.4).translateZ(-5.2));
      w.addCircle(-16.4, -5.2, 0.25, 1.5);
      const deco = cowboyHat(C.woodDark);
      deco.position.set(-16.85, 1.5, -5.2);
      w.root.add(deco);
      w.boxes.push({ minX: -16.2, maxX: -15.6, minZ: -5.5, maxZ: -4.9, bottom: 1.49, top: 1.5, surface: true, enabled: true });
      hat = w.addProp(cowboyHat(C.woodLight), -15.95, 1.5, -5.2, {
        name: 'cowboy hat', weight: 'small', radius: 0.3, height: 0.3, owner: 'rosa', wearable: true,
        guard: { hold: true, radius: 3.6 },
      });
      rosa = addHuman(w, {
        id: 'rosa', name: 'Rosa', voice: 290,
        look: { shirt: C.teal, pants: C.rustDark, hat: 'cowboy', hatColor: C.cream, hair: C.black, skin: C.skin3 },
        routine: [
          { at: [-13.6, -5.4], wait: 18, anim: 'sit', face: 0 },
          { at: [-15.6, -5.9], wait: 4, anim: 'work', face: -0.6 },
        ],
        barks: { snatch: ['Hands off the merchandise!', 'Those are $29.99!'], giveBack: ['That hat is NOT your size!', 'You break it, you buy it!'] },
      }, -13.6, -5.4, 0);

      // ---- Parking meters + Sheriff Dale ----
      for (const x of [-8, -2, 4, 10, 16]) {
        const m = group(cyl(0.06, 0.06, 1.1, 6, C.stoneDark, [0, 0.55, 0]), box(0.3, 0.42, 0.22, C.stone, [0, 1.25, 0]), box(0.2, 0.14, 0.02, C.glass, [0, 1.32, 0.12]));
        const p = w.addProp(m, x, 0.15, -4.35, { name: 'parking meter', weight: 'heavy', radius: 0.25, height: 1.45, owner: 'dale', knockable: true, noise: 12 });
        p.data.meter = true;
        p.data.noGrab = true;
      }
      dale = addHuman(w, {
        id: 'dale', name: 'Sheriff Dale', voice: 140,
        look: { shirt: C.woodLight, pants: C.woodDark, hat: 'sheriff', hatColor: C.cream, beard: C.woodDark, skin: C.skin1 },
        routine: [
          { at: [-7, -5.3], wait: 4, anim: 'work', face: 0 },
          { at: [3, -5.3], wait: 3, anim: 'work', face: 0 },
          { at: [15, -5.3], wait: 4, anim: 'work', face: 0 },
          { at: [26, -5.3], wait: 5, anim: 'idle', face: 0 },
        ],
        barks: { shoo: ['Move along, sir. Ma\'am. Moose.', 'This is a warning!'], retrieve: ['That\'s city property!', 'Vandalism. Classic.'] },
      }, -7, -5.3, 0);

      w.events.on('knock', ({ prop, newlyTipped }: { prop: Prop; newlyTipped: boolean }) => {
        if (prop.data.meter && newlyTipped) {
          ctx.audio.coins();
          for (let i = 0; i < 7; i++) {
            const c = w.addProp(cyl(0.06, 0.06, 0.02, 6, C.mustard), prop.pos.x, 0.6, prop.pos.z, { name: 'coin', weight: 'small', radius: 0.06, height: 0.02 });
            c.data.noGrab = true;
            c.vel.set((Math.random() - 0.5) * 4, 3 + Math.random() * 2, (Math.random() - 0.5) * 4);
            c.airborne = true;
          }
          ctx.board.file('meter');
        }
      });
      w.events.on('snatch', ({ prop }: { prop: Prop }) => {
        snatchCount[prop.name] = (snatchCount[prop.name] ?? 0) + 1;
        if (prop === piePr && snatchCount[prop.name] >= 1) hint(ctx, 'pie', 'Marge won\'t let a moose near her pies while she\'s close by. Something <b>across the street</b> might draw her out...', 8);
        if (prop === hat) hint(ctx, 'hat', 'Rosa guards the hat rack from her bench. Something might <b>scare her off it</b>...', 8);
      });
      w.events.on('bellow', ({ pos }: { pos: THREE.Vector3 }) => {
        if (gus.data.cutting && pos.distanceTo(gus.pos) < 11 && !ctx.board.isDone('haircut')) {
          gus.data.cutting = false;
          if (customer.hairTop) {
            customer.hairTop.scale.set(0.35, 0.6, 1);
            customer.hairTop.position.x = 0.1;
          }
          setTimeout(() => customer.say('MY HAIR!', true), 400);
          setTimeout(() => gus.say('...it\'s a look.', true), 2200);
          ctx.board.file('haircut');
        }
      });

      // navigation waypoints: both sides of every door, alley mouths
      const nav: [number, number][] = [
        [-20, 7.6], [-20, 5.3], [-5, 7.4], [-5, 5.3], [-8, 15.4], [-8, 17.6], [8, 7.4], [8, 5.3], [-19, -7.4], [-19, -5.3],
        [-16, 5.3], [-16, 17.6], [4, 5.3], [4, 17.6], [-25, 8.5], [-19.8, 12.2], [-19.8, 9.6], [-28.2, 12.2], [-28.2, 9.6], [-3, 10.5], [1.2, 10.5], [-6, 12.5], [-24, 0], [-5, 0], [10, 0],
      ];
      w.nav = nav.map(([x, z]) => new THREE.Vector3(x, 0, z));
    },

    update(ctx, dt) {
      const w = ctx.world, m = ctx.moose, b = ctx.board;
      if (w.time > 1.5) hint(ctx, 'start', 'Welcome to Main Street. Every townsperson has a routine. Watch them, then check the board <b>(Tab)</b>.', 7);

      // hardware loading door
      loadDoor.position.y += ((doorOpen ? 3.6 : 1.3) - loadDoor.position.y) * Math.min(1, dt * 4);
      if (closeRequested && doorOpen) {
        const nearDoor = Math.hypot(m.pos.x + 8, m.pos.z - 16.5) < 4.5;
        if (!inZone(HARDWARE_IN, m.pos) && !nearDoor) {
          setDoor(w, false);
          closeRequested = false;
        }
      }
      if (!b.isDone('hardware') && inZone(zone(-6, 11.5, 13, 7), m.pos)) {
        b.file('hardware');
        hank.say('IN MY STORE?!', true);
      }
      if (Math.hypot(m.pos.x + 5, m.pos.z - 5) < 2.5) hint(ctx, 'hwfront', 'That door is far too narrow for a moose. Hank\'s store has a <b>loading door out back</b>.', 7);
      if (gus.data.cutting && Math.hypot(m.pos.x - 12, m.pos.z - 4) < 7) hint(ctx, 'gus', 'Gus is mid-haircut. It would be a shame if something <b>startled</b> him...', 6);

      // pie and hat
      if (!b.isDone('pie') && marge.pos.z < 4 && snatchCount['huckleberry pie']) hint(ctx, 'margeout', 'Marge has left the diner. <b>Now\'s your chance!</b>', 4);
      if (!b.isDone('pie') && piePr.heldBy === 'moose') b.file('pie');
      if (!b.isDone('hat') && hat.heldBy === 'worn') b.file('hat');

      // ---- traffic ----
      traffic.interval = b.finalUnlocked ? [2.5, 4.5] : [6, 12];
      const stoppedByMoose = traffic.update(dt, m);

      // ---- final: stop traffic ----
      if (b.finalUnlocked && !b.isDone('final')) {
        const onRoad = inZone(ROAD, m.pos) && m.pos.x > -40 && m.pos.x < 36;
        const wearingHat = m.worn.includes(hat);
        const hasPie = m.holding === piePr;
        if (onRoad && (!wearingHat || !hasPie)) hint(ctx, 'finalreq', 'Not yet! You need to be <b>wearing the cowboy hat</b> and <b>holding the pie</b>.', 5);
        if (onRoad && wearingHat && hasPie && stoppedByMoose >= 2) {
          stopT += dt;
          if (dale.state !== 'script') {
            dale.setState('script');
            dale.scriptAnim = 'wave';
            dale.script = (h, sdt) => {
              const tx = THREE.MathUtils.clamp(m.pos.x - 3, -40, 36), tz = m.pos.z > 0 ? -4.8 : 4.8;
              if (h.scriptMove(tx, tz, sdt, 3.2)) {
                h.turnTo(Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z), sdt);
                if (Math.random() < sdt * 0.6) h.say(['Go around! Go AROUND!', 'Nothing to see here, folks!', 'Sir, this is a road.'][Math.floor(Math.random() * 3)], true);
              }
              return b.isDone('final');
            };
          }
          if (stopT > 4) {
            b.file('final');
            dale.say("Well, I'll be...", true);
            m.frozen = true;
          }
        } else stopT = Math.max(0, stopT - dt * 0.5);
      }
    },

    onFinalUnlocked(ctx) {
      ctx.hud.showHint('Final complaint! Stand in the <b>middle of Main Street</b> wearing the cowboy hat and holding a pie until traffic backs up.', 9);
    },
  };
}
