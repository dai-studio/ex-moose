import * as THREE from 'three';
import { asset, box, cone, cyl, group, ico, mesh, rng } from '../engine/lowpoly';
import { C } from '../engine/palette';
import { addHuman, type Human } from '../game/human';
import type { Level, LevelCtx } from '../game/level';
import { Traffic } from '../game/traffic';
import { inZone, zone, type Prop, type StaticBox } from '../game/world';
import { fence, ground, lamp, mountains, shop, sign, strip, tree } from './env';

// design.dai "Level 2: Gas Station and Motel".
// Highway along X (z = 0). North of it, west to east: Gas-N-Go forecourt and
// mini-mart, the car wash, the motel office, rooms 1–6, Room 7. Pool and RV
// sit in the motel lot.

const ROOM7 = zone(44.5, 23, 4.4, 7.4);
/** Inside the Gas-N-Go mini-mart. */
const STORE = zone(-22, 23.6, 17.4, 8.4);
/** The store's front doorway, both sides of it. */
const STORE_DOOR = zone(-15.5, 19.15, 3.4, 4.4);
const BED = zone(44.7, 23.2, 3.4, 3.6);

export function makeGasStation(): Level {
  let jerky: Prop, key: Prop, ring: Prop, iceMachine: Prop;
  let dusty: Human, darlene: Human, dad: Human;
  let traffic: Traffic;
  let washing = false;
  let washT = 0;
  const brushes: THREE.Object3D[] = [];
  const drops: { m: THREE.Object3D; v: THREE.Vector3; t: number }[] = [];
  let ice: Prop[] = [];
  let backDoor: THREE.Object3D, backCol: StaticBox;
  let backOpen = false;
  let tvOn = false;
  let storeDoor: THREE.Object3D, storeCol: StaticBox;
  let storeOpen = false;
  let screenMat: THREE.MeshLambertMaterial;
  let photoT = 0;
  let restT = 0;
  let camFlash: THREE.PointLight;
  const hinted = new Set<string>();

  const hint = (ctx: LevelCtx, id: string, text: string, dur = 7) => {
    if (hinted.has(id)) return;
    hinted.add(id);
    ctx.hud.showHint(text, dur);
  };

  return {
    id: 'gas',
    title: 'Gas Station and Motel',
    subtitle: 'Where the highway leaves town',
    heading: 'Elk Horn Motel Guest Feedback<small>Complaints Re: The Moose</small>',
    trophy: 'The Room 7 key and a flamingo pool float',
    spawn: [-44, 0, Math.PI / 2],
    camera: {
      baseYaw: 0, follow: false, distance: 15, pitch: 0.86,
      distanceAt: (p) => (inZone(ROOM7, p) ? 9 : undefined),
    },
    complaints: [
      { id: 'photo', text: 'We drove 900 miles for a wildlife photo. We got a moose in a flamingo float.', author: 'The Tourist Family' },
      { id: 'honk', text: 'Somebody honked our RV horn. We checked. It was a moose.', author: 'The Tourist Family' },
      { id: 'ice', text: 'Ice all over my walkway. The machine was KICKED over.', author: 'Darlene, Elk Horn Motel' },
      { id: 'jerky', text: 'One jar of jerky, stolen. Unpaid. The suspect has antlers.', author: 'Dusty, Gas-N-Go' },
      { id: 'pool', text: 'Something drank from the pool. It\'s down two inches.', author: 'Darlene, Elk Horn Motel' },
      { id: 'key', text: 'The key to Room 7 is missing from the front desk.', author: 'Darlene, Elk Horn Motel' },
      { id: 'final', text: 'A moose checked into Room 7. It is lying on the bed watching TV. It did not pay.', author: 'Darlene, Elk Horn Motel', final: true },
    ],

    build(ctx) {
      const w = ctx.world;
      w.bounds = { minX: -46, maxX: 54, minZ: -6.5, maxZ: 34 };
      traffic = new Traffic(w, { lanes: [-1.9, 1.9], spawnX: 52, interval: [5, 10], speed: 9 });
      ground(w, 260, 260, C.grass);
      mountains(w, 0, 0, 130, 17);
      strip(w, [[-120, 0], [120, 0]], 8, C.road);
      for (let x = -60; x < 60; x += 4) {
        const l = box(2, 0.02, 0.18, C.roadLine, [x, 0.05, 0]);
        l.castShadow = false;
        w.root.add(l);
      }
      fence(w, -60, -6.8, 60, -6.8);
      // paved areas
      const pave = (x0: number, x1: number, z0: number, z1: number, color: number = C.stone, y = 0.025) => {
        const m = box(x1 - x0, 0.04, z1 - z0, color, [(x0 + x1) / 2, y, (z0 + z1) / 2]);
        m.castShadow = false;
        w.root.add(m);
      };
      pave(-33, -11, 4, 19);
      pave(-11, 1, 4, 24, C.stoneDark);
      pave(4, 48, 4, 19.18, C.stoneDark); // edges tucked inside the motel's front wall
      pave(5.05, 46.95, 17, 19.1, C.cream, 0.045); // sits 2 cm above the forecourt; ends hidden in the walls
      strip(w, [[-40, 30.5], [52, 30.5]], 6, C.dirt, 0.015);

      // dressing
      const r = rng(31);
      for (let i = 0; i < 40; i++) {
        const x = -60 + r() * 120, z = 36 + r() * 40;
        tree(w, x, z, 0.8 + r() * 0.6, i, false);
      }
      for (let i = 0; i < 25; i++) {
        const x = -70 + r() * 140, z = -14 - r() * 40;
        tree(w, x, z, 0.7 + r() * 0.6, i + 50, false);
      }
      fence(w, -40, 34, 52, 34, false);
      for (const x of [-33, -11, 3, 20, 36, 48]) lamp(w, x, 4.6);

      // ---- Gas-N-Go: forecourt, pumps, mini-mart ----
      for (const x of [-25, -19]) {
        w.root.add(asset(group(box(0.9, 1.8, 0.6, C.red, [0, 0.9, 0], undefined, 0.02), box(0.6, 0.4, 0.05, C.glass, [0, 1.35, 0.31]), cyl(0.04, 0.04, 1, 4, C.black, [0.5, 0.9, 0])).translateX(x).translateZ(12), 'Fuel pump', 'structure'));
        w.addBox(x, 12, 1, 0.7, 1.8);
      }
      const gsign = group(cyl(0.2, 0.2, 7, 6, C.stoneDark, [0, 3.5, 0]), box(3.4, 2, 0.52, C.red, [0, 7.4, 0]));
      const gst = sign(['GAS-N-GO', 'JERKY · ICE · BAIT'], 3.1, 1.7, '#c0392b', '#fff', 'bold 64px Georgia');
      gst.position.set(0, 7.4, -0.28);
      gst.rotation.y = Math.PI;
      gsign.add(gst);
      gsign.position.set(-34, 0, 6);
      w.root.add(asset(gsign, 'Gas-N-Go pole sign', 'structure'));
      w.addCircle(-34, 6, 0.25, 7);

      shop(w, { x0: -31, x1: -13, front: 19, depth: 9, dir: 1, height: 4.2, color: C.snow, trim: C.red, name: 'Gas-N-Go', doors: [[-15.5, 2.6]], windows: [[-27.5, 3.2], [-22, 2.2]], signColor: '#f6d9a6' });
      // service window counter (outside) and inside counter
      w.addBox(-22, 18.65, 2.4, 0.5, 1.1, { surface: true, bottom: 0.8 });
      w.root.add(box(2.4, 0.12, 0.5, C.red, [-22, 1.04, 18.65]));
      w.addBox(-22, 20.6, 4, 0.6, 1.1, { surface: true });
      w.root.add(box(4, 1.1, 0.6, C.woodLight, [-22, 0.55, 20.6]));
      // the front doors: Dusty keeps them shut on moose, and leaves them open when he rushes out
      storeCol = w.addBox(-15.5, 19.15, 2.6, 0.3, 3.2);
      storeDoor = group(
        box(1.28, 2.5, 0.08, C.red, [-0.65, 1.25, 0]), box(1.28, 2.5, 0.08, C.red, [0.65, 1.25, 0]),
        box(0.9, 1.5, 0.14, C.glass, [-0.65, 1.45, 0]), box(0.9, 1.5, 0.14, C.glass, [0.65, 1.45, 0]),
        box(0.06, 0.5, 0.14, C.stone, [-0.12, 1.2, 0]), box(0.06, 0.5, 0.14, C.stone, [0.12, 1.2, 0]),
      );
      storeDoor.position.set(-15.5, 0, 19.15);
      w.root.add(asset(storeDoor, 'Gas-N-Go double doors', 'structure'));
      const nomoose = sign(['NO MOOSE'], 0.8, 0.26, '#f4ecd6', '#c0392b', 'bold 90px Georgia');
      nomoose.position.set(0, 0.2, -0.1);
      nomoose.rotation.y = Math.PI;
      storeDoor.children[1].add(nomoose);
      w.addInteractable({
        id: 'storedoor', pos: new THREE.Vector3(-15.5, 1.2, 18.6), radius: 1.4, verbs: ['grab', 'swing'], enabled: true, cooldown: 1,
        prompt: 'E: Nudge the Gas-N-Go door',
        onTrigger: () => {
          ctx.audio.thud('small');
          dusty.say('Nice try. No moose in the store!', true);
          ctx.hud.showHint('Dusty keeps the door shut. Give him a reason to <b>leave the store</b>... that <b>car wash</b> next door has a big red button.', 7);
        },
      });
      // back shelf, where the jerky lives
      // tall enough that the moose's body stops at it (it steps over anything lower than ~1.2 m)
      w.addBox(-25.5, 27.3, 4.6, 0.8, 1.35, { surface: true });
      w.root.add(
        box(4.6, 1.27, 0.8, C.woodDark, [-25.5, 0.635, 27.3]),
        box(4.7, 0.08, 0.84, C.woodLight, [-25.5, 1.31, 27.3]),
        ...[-27.2, -26.4, -24.4, -23.6].map((x, i) => box(0.5, 0.5, 0.35, [C.mustard, C.berry, C.denim, C.sage][i], [x, 1.6, 27.45])),
      );
      const jar = group(cyl(0.2, 0.2, 0.36, 7, C.glass, [0, 0.18, 0]), cyl(0.235, 0.235, 0.06, 7, C.red, [0, 0.39, 0]));
      for (let i = 0; i < 5; i++) jar.add(box(0.04, 0.4, 0.04, C.rustDark, [Math.cos(i * 1.3) * 0.09, 0.3, Math.sin(i * 1.3) * 0.09], [0.15 * Math.cos(i), 0, 0.15 * Math.sin(i)]));
      jerky = w.addProp(jar, -25.5, 1.35, 27.4, {
        name: 'jar of jerky', weight: 'small', radius: 0.22, height: 0.42, owner: 'dusty',
        guard: { safe: new THREE.Vector3(-25.5, 1.35, 27.4), radius: 3.4 },
      });
      dusty = addHuman(w, {
        id: 'dusty', name: 'Dusty', voice: 200,
        look: { shirt: C.red, pants: C.denim, hat: 'cap', hatColor: C.snow, skin: C.skin1, hair: C.mustard },
        routine: [
          { at: [-22, 21.8], wait: 8, anim: 'work', face: Math.PI },
          { at: [-25.5, 23.5], wait: 4, anim: 'work' },
          { at: [-22, 21.8], wait: 6, anim: 'idle', face: Math.PI },
          { at: [-19, 23.5], wait: 3, anim: 'work' },
        ],
        post: STORE,
        barks: { shoo: ['No moose in the store!', 'Out! OUT!', 'We don\'t serve your kind.'], snatch: ['That\'s $3.99 a stick!', 'Not for moose!', 'Nope.'], giveBack: ['You gotta PAY for that!'], retrieve: ['Aw, man.'] },
      }, -22, 21.8, Math.PI);

      // ---- Car wash ----
      for (const x of [-9, -1]) {
        w.root.add(box(0.3, 4, 12, C.teal, [x, 2, 17]));
        w.addBox(x, 17, 0.3, 12, 4);
      }
      w.root.add(box(8.6, 0.35, 12.4, C.snow, [-5, 4.15, 17]));
      const cws = sign(['SUDS', 'CAR WASH'], 5, 1.4, '#4f8a86', '#fff', 'bold 80px Georgia');
      cws.position.set(-5, 5.1, 10.75);
      cws.rotation.y = Math.PI;
      w.root.add(cws, box(5.2, 1.6, 0.2, C.snow, [-5, 5.1, 10.9]));
      for (const x of [-7.2, -2.8]) {
        const br = group(cyl(0.7, 0.7, 3.2, 8, C.denim, [0, 0, 0], undefined, 0.15), cyl(0.08, 0.08, 3.6, 4, C.stone, [0, 0, 0]));
        br.position.set(x, 1.9, 17);
        w.root.add(asset(br, 'Car wash brush', 'structure'));
        brushes.push(br);
      }
      w.root.add(asset(group(box(0.3, 1.1, 0.3, C.stoneDark, [0, 0.55, 0]), cyl(0.18, 0.18, 0.15, 8, C.red, [0, 1.15, 0]), box(0.5, 0.3, 0.05, C.mustard, [0, 0.8, -0.16])).translateX(0.4).translateZ(10), 'Car wash button', 'structure'));
      w.addCircle(0.4, 10, 0.25, 1.1);
      w.addInteractable({
        id: 'wash', pos: new THREE.Vector3(0.4, 1.15, 10), radius: 0.8, verbs: ['grab', 'swing'], enabled: true, cooldown: 1,
        prompt: 'E: Push the big red button',
        onTrigger: () => {
          if (washing) return;
          washing = true;
          washT = 0;
          ctx.audio.pop();
          ctx.audio.spray();
          w.noise(new THREE.Vector3(-5, 0, 17), 8, 'carwash');
          // Dusty hurries out to shut it off
          dusty.say('Is the car wash ON?', true);
          dusty.dropHeld();
          storeOpen = true;
          dusty.setState('script');
          dusty.scriptAnim = 'work';
          dusty.data.t = 0;
          dusty.script = (h, dt) => {
            if (!h.scriptMove(1.3, 9, dt, 2.6)) return false;
            if (!h.data.t) h.data.inspected = false;
            h.turnTo(-Math.PI / 2, dt);
            h.data.t += dt;
            if (h.data.t > 2.5 && washing) {
              washing = false;
              ctx.audio.pop();
              h.say('Who keeps DOING this?', true);
            }
            if (h.data.t > 5 && !h.data.inspected) {
              h.data.inspected = true;
              h.say('Better check the brushes...', true);
            }
            return h.data.t > 11;
          };
        },
      });

      // ---- Motel: office, rooms 1–6, Room 7 ----
      const pole = group(cyl(0.22, 0.22, 8, 6, C.woodDark, [0, 4, 0]), box(4.4, 2.4, 0.56, C.mustard, [0, 8.6, 0]), box(1.8, 0.6, 0.56, C.red, [0, 7, 0]));
      const ms = sign(['ELK HORN', 'MOTEL'], 4, 2, '#d9a33a', '#2a2724', 'bold 90px Georgia');
      ms.position.set(0, 8.6, -0.3);
      ms.rotation.y = Math.PI;
      const vac = sign(['VACANCY'], 1.6, 0.45, '#c0392b', '#fff', 'bold 100px Georgia');
      vac.position.set(0, 7, -0.3);
      vac.rotation.y = Math.PI;
      pole.add(ms, vac);
      // antlers on the sign, naturally
      for (const s of [-1, 1]) pole.add(cone(0.12, 1.4, 4, C.antler, [s * 1.6, 10.3, 0], [0, 0, -s * 0.5]), cone(0.1, 0.9, 4, C.antler, [s * 2.2, 10.1, 0], [0, 0, -s * 1.1]));
      pole.position.set(2.5, 0, 6);
      w.root.add(asset(pole, 'Elk Horn Motel pole sign', 'structure'));
      w.addCircle(2.5, 6, 0.3, 8);

      shop(w, { x0: 5, x1: 11.9, front: 19, depth: 9, dir: 1, height: 4, color: C.mustard, trim: C.rust, name: 'Office', doors: [[10.8, 1.0]], windows: [[7.2, 1.8]] });
      w.addBox(8.7, 18.65, 1.8, 0.5, 1.1, { surface: true, bottom: 0.8 });
      w.root.add(box(1.8, 0.12, 0.5, C.rust, [8.7, 1.04, 18.65]));
      w.addBox(8.4, 20.6, 3, 0.6, 1.1, { surface: true });
      w.root.add(box(3, 1.1, 0.6, C.wood, [8.4, 0.55, 20.6]));
      w.root.add(box(0.6, 0.15, 0.4, C.snow, [8.1, 1.18, 18.65])); // bell + guest book
      key = w.addProp(group(box(0.08, 0.3, 0.02, C.mustard, [0, 0.15, 0]), box(0.3, 0.16, 0.05, C.red, [0, 0.36, 0])), 9.2, 1.1, 18.65, {
        name: 'Room 7 key', weight: 'small', radius: 0.15, height: 0.45, owner: 'darlene',
        guard: { safe: new THREE.Vector3(7.8, 1.1, 20.6), radius: 3.4 },
      });
      darlene = addHuman(w, {
        id: 'darlene', name: 'Darlene', voice: 310,
        look: { shirt: C.berry, pants: C.black, hat: 'bun', hair: C.rustDark, skin: C.skin2 },
        routine: [
          { at: [8.6, 21.8], wait: 10, anim: 'work', face: Math.PI },
          { at: [6.5, 24], wait: 4, anim: 'work' },
          { at: [9.8, 21.8], wait: 5, anim: 'idle', face: Math.PI },
        ],
        barks: { snatch: ['Check-in is at THREE.', 'Not for you, sweetie.', 'Uh-uh.'], retrieve: ['My walkway!', 'Lord, give me strength.'], giveBack: ['That key is MOTEL PROPERTY!'] },
      }, 8.6, 21.8, Math.PI);

      const motel = shop(w, { x0: 12, x1: 42, front: 19, depth: 8, dir: 1, height: 3.6, color: C.woodLight, trim: C.rust, name: 'Elk Horn Motel', solid: true });
      const mf = motel.face; // doors stand 6 cm proud of the facade, numbers 4 cm proud of the doors
      for (let n = 1; n <= 6; n++) {
        const x = 14.5 + (n - 1) * 5;
        w.root.add(box(1.1, 2.3, 0.1, C.rust, [x, 1.15, mf + 0.04 - 0.06]), box(1.6, 1.1, 0.08, C.glass, [x + 1.6, 1.6, mf + 0.04 - 0.05]));
        const num = sign([String(n)], 0.35, 0.35, '#d9a33a', '#2a2724', 'bold 200px Georgia');
        num.position.set(x, 2.0, mf - 0.06 - 0.04);
        num.rotation.y = Math.PI;
        w.root.add(num);
      }
      shop(w, { x0: 42, x1: 47, front: 19, depth: 8, dir: 1, height: 3.6, color: C.woodLight, trim: C.rust, name: 'Room 7', backDoors: [[44.5, 2.6]], windows: [[43.3, 1.2]] });
      // the front door is shut (the way in is the back door, with the key); it reads as a door, not a gap
      w.root.add(
        box(1.0, 2.3, 0.1, C.rust, [45.6, 1.15, 18.94]),
        box(1.3, 0.2, 0.2, C.rust, [45.6, 2.4, 18.92]),
        box(0.08, 0.08, 0.08, C.mustard, [45.2, 1.1, 18.86]),
      );
      const fn = sign(['7'], 0.35, 0.35, '#d9a33a', '#2a2724', 'bold 200px Georgia');
      fn.position.set(45.6, 2.0, 18.86);
      fn.rotation.y = Math.PI;
      w.root.add(fn);
      w.addInteractable({
        id: 'frontdoor', pos: new THREE.Vector3(45.6, 1.2, 18.6), radius: 1.0, verbs: ['grab', 'swing'], enabled: true, cooldown: 1,
        prompt: 'E: Try the door of Room 7',
        onTrigger: () => {
          ctx.audio.thud('small');
          ctx.hud.showHint(backOpen ? 'This one is still locked. The <b>back door</b> is open.' : 'Locked and chained. Room 7 has a <b>back door</b> (the key is at the motel office front desk).', 5);
        },
      });
      backCol = w.addBox(44.5, 27, 2.6, 0.3, 3);
      backDoor = box(2.6, 2.5, 0.1, C.rust, [44.5, 1.25, 27.2]);
      w.root.add(backDoor);
      const n7 = sign(['7'], 0.5, 0.5, '#d9a33a', '#2a2724', 'bold 200px Georgia');
      n7.position.set(44.5, 2.7, 27.3);
      w.root.add(n7);
      w.addInteractable({
        id: 'backdoor', pos: new THREE.Vector3(44.5, 1.2, 27.6), radius: 1.3, verbs: ['grab'], enabled: true, cooldown: 1,
        prompt: 'E: Unlock the back door of Room 7',
        onTrigger: () => {
          if (backOpen) return;
          if (ctx.moose.holding === key) {
            backOpen = true;
            backCol.enabled = false;
            ctx.moose.release(key);
            w.removeProp(key);
            ctx.audio.pop();
            ctx.audio.thud('medium');
            ctx.hud.showHint('Click. Room 7 is open.', 3);
            const it = w.interactables.find((i) => i.id === 'backdoor');
            if (it) it.enabled = false;
          } else {
            ctx.audio.thud('small');
            ctx.hud.showHint('Locked. The <b>key to Room 7</b> is at the motel office front desk.', 5);
          }
        },
      });
      // Room 7 interior: bed (walkable, low), dresser and TV
      w.addBox(BED.minX + 1.7, BED.minZ + 1.8, 3.4, 3.6, 0.25, { surface: true });
      w.root.add(
        box(3.4, 0.25, 3.6, C.woodDark, [44.7, 0.125, 23.2]),
        box(3.3, 0.12, 3.5, C.snow, [44.7, 0.28, 23.2]),
        box(3.36, 0.06, 2.2, C.berry, [44.7, 0.36, 23.8]),
        box(3.0, 0.18, 0.6, C.cream, [44.7, 0.42, 21.8]),
        box(3.6, 1.2, 0.2, C.woodDark, [44.7, 0.6, 25.1]),
      );
      w.addBox(44.5, 19.8, 1.8, 0.5, 0.8, { surface: true });
      w.root.add(box(1.8, 0.8, 0.5, C.wood, [44.5, 0.4, 19.8]), box(1.1, 0.75, 0.5, C.black, [44.5, 1.18, 19.8]));
      screenMat = new THREE.MeshLambertMaterial({ color: 0x223040, emissive: 0x000000 });
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.58), screenMat);
      screen.position.set(44.5, 1.2, 20.09);
      w.root.add(screen);
      w.addInteractable({
        id: 'tv', pos: new THREE.Vector3(44.5, 1.2, 20.2), radius: 1.0, verbs: ['grab', 'swing'], enabled: true, cooldown: 0.8,
        prompt: 'E: Turn on the TV',
        onTrigger: () => {
          if (tvOn) return;
          tvOn = true;
          ctx.audio.tv();
          const it = w.interactables.find((i) => i.id === 'tv');
          if (it) it.prompt = undefined;
        },
      });

      // ---- Ice machine ----
      iceMachine = w.addProp(group(box(1.1, 1.7, 0.8, C.snow, [0, 0.85, 0], undefined, 0.02), box(0.9, 0.35, 0.05, C.denim, [0, 1.35, 0.41]), box(0.4, 0.3, 0.05, C.black, [0, 0.6, 0.41])), 30, 0, 17.9, {
        name: 'ice machine', weight: 'heavy', radius: 0.6, height: 1.7, owner: 'darlene', knockable: true, noise: 28,
      });
      iceMachine.data.noGrab = true;

      // ---- Pool ----
      const water = box(10, 0.06, 6, C.water, [23, 0.04, 11]);
      water.castShadow = false;
      w.root.add(water);
      for (const [x, z, ww, dd] of [[23, 7.85, 10.6, 0.3], [23, 14.15, 10.6, 0.3], [17.85, 11, 0.3, 6.6], [28.15, 11, 0.3, 6.6]] as const) w.root.add(box(ww, 0.2, dd, C.cream, [x, 0.1, z]));
      w.root.add(group(box(0.06, 1.2, 0.06, C.stone, [0, 0.6, 0]), box(0.06, 1.2, 0.06, C.stone, [0.5, 0.6, 0])).translateX(26.5).translateZ(14.2));
      w.addInteractable({
        id: 'pool', pos: new THREE.Vector3(23, 0.1, 11), radius: 4.4, verbs: ['eat'], enabled: true, cooldown: 1,
        prompt: 'Hold C to drink from the pool',
        onTrigger: () => {
          ctx.audio.splash();
          if (ctx.board.file('pool')) darlene.say('Is that thing drinking the POOL?', true);
        },
      });
      const lounger = () => group(box(0.7, 0.12, 2, C.snow, [0, 0.4, 0]), box(0.7, 0.6, 0.12, C.snow, [0, 0.7, -0.95], [-0.5, 0, 0]), box(0.06, 0.4, 0.06, C.stone, [0.3, 0.2, 0.8]), box(0.06, 0.4, 0.06, C.stone, [-0.3, 0.2, 0.8]));
      for (const x of [19.5, 22, 24.5]) w.addProp(lounger(), x, 0, 16.2, { name: 'pool lounger', weight: 'medium', radius: 0.6, height: 0.8, owner: 'darlene', knockable: true });
      w.root.add(asset(group(cyl(0.04, 0.04, 2.4, 4, C.stone, [0, 1.2, 0]), cone(1.4, 0.6, 8, C.red, [0, 2.5, 0])).translateX(29.6).translateZ(15.8), 'Pool umbrella', 'structure'));
      const torus = mesh(new THREE.TorusGeometry(0.42, 0.16, 5, 8), C.pink);
      torus.rotation.x = Math.PI / 2;
      torus.position.y = 0.16;
      const flamingo = group(torus, cyl(0.06, 0.07, 0.6, 5, C.pink, [0, 0.5, -0.42]), ico(0.1, 0, C.pink, [0, 0.82, -0.38]), cone(0.04, 0.12, 4, C.black, [0, 0.82, -0.26], [Math.PI / 2, 0, 0]));
      ring = w.addProp(flamingo, 29.4, 0, 12.5, { name: 'flamingo float', weight: 'small', radius: 0.5, height: 0.4, owner: 'kid', wearable: true });

      // ---- RV and the Tourist Family ----
      const rv = group(
        box(9, 2.6, 2.7, C.cream, [0, 1.75, 0], undefined, 0.03),
        box(9.05, 0.35, 2.75, C.teal, [0, 1.6, 0]),
        box(2, 0.9, 2.5, C.cream, [3.6, 3.3, 0]),
        box(0.1, 0.9, 2.3, C.glass, [4.52, 2.3, 0]),
        box(1.2, 0.7, 0.05, C.glass, [-1.5, 2.3, 1.37]),
        box(1.2, 0.7, 0.05, C.glass, [0.5, 2.3, 1.37]),
        box(0.8, 1.8, 0.05, C.woodLight, [-3.2, 1.6, 1.37]),
      );
      for (const [x, z] of [[-2.8, 1.3], [-2.8, -1.3], [2.8, 1.3], [2.8, -1.3]]) rv.add(cyl(0.5, 0.5, 0.35, 8, C.black, [x, 0.5, z], [Math.PI / 2, 0, 0]));
      rv.position.set(40, 0, 11);
      w.root.add(asset(rv, 'Tourist RV', 'vehicle'));
      w.addBox(40, 11, 9, 2.7, 3.2);
      w.addInteractable({
        id: 'horn', pos: new THREE.Vector3(44.9, 1.6, 11), radius: 1.4, verbs: ['grab', 'swing'], enabled: true, cooldown: 0.7,
        prompt: 'E: Honk the RV horn',
        onTrigger: () => {
          ctx.audio.honk(0.7);
          setTimeout(() => ctx.audio.honk(0.7), 250);
          w.noise(new THREE.Vector3(44, 0, 11), 14, 'honk');
          if (ctx.board.file('honk')) dad.say('Linda! The moose is in the RV!', true);
        },
      });
      for (const x of [37, 38.6]) w.addProp(group(box(0.6, 0.08, 0.6, C.teal, [0, 0.45, 0]), box(0.6, 0.6, 0.08, C.teal, [0, 0.75, -0.3]), box(0.05, 0.45, 0.05, C.stone, [0.25, 0.22, 0.25]), box(0.05, 0.45, 0.05, C.stone, [-0.25, 0.22, 0.25])), x, 0, 14.6, { name: 'camp chair', weight: 'medium', radius: 0.4, height: 1, owner: 'mom', knockable: true });
      dad = addHuman(w, {
        id: 'dad', name: 'Harold', voice: 180,
        look: { shirt: C.teal, pants: C.woodLight, hat: 'cap', hatColor: C.mustard, skin: C.skin1, backpack: undefined },
        routine: [
          { at: [36, 15.5], wait: 5, anim: 'idle' },
          { at: [31, 16.4], wait: 4, anim: 'idle', face: Math.PI },
          { at: [34, 7], wait: 4, anim: 'idle' },
        ],
        barks: { flee: ['WHOA, big fella!', 'Linda, the camera!'], calm: ['Did you get that?', 'Incredible.'] },
      }, 36, 15.5, 0);
      dad.obj.add(box(0.26, 0.18, 0.14, C.black, [0, 1.3, 0.3]));
      camFlash = new THREE.PointLight(0xffffff, 0, 8);
      camFlash.position.set(0, 1.5, 0.5);
      dad.obj.add(camFlash);
      addHuman(w, {
        id: 'mom', name: 'Linda', voice: 280,
        look: { shirt: C.pink, pants: C.denim, hat: 'none', hair: C.mustard, skin: C.skin1 },
        routine: [
          { at: [38, 16], wait: 8, anim: 'work' },
          { at: [42.5, 7.5], wait: 6, anim: 'idle' },
        ],
      }, 38, 16, 0);
      addHuman(w, {
        id: 'kid', name: 'Kid', voice: 420,
        look: { shirt: C.mustard, pants: C.red, hat: 'cap', hatColor: C.teal, skin: C.skin1, scale: 0.72 },
        routine: [
          { at: [28.9, 13.6], wait: 4, anim: 'idle' },
          { at: [18.5, 15.5], wait: 3, anim: 'idle' },
          { at: [23, 7], wait: 3, anim: 'idle' },
        ],
        barks: { giveBack: ['MY FLAMINGO!', 'Moooom!'], flee: ['MOOSE!!!', 'Cool!!'] },
      }, 28.9, 13.6, 0);

      // events
      w.events.on('knock', ({ prop, newlyTipped }: { prop: Prop; newlyTipped: boolean }) => {
        if (prop !== iceMachine || !newlyTipped) return;
        ctx.audio.ice();
        for (let i = 0; i < 14; i++) {
          const c = w.addProp(box(0.18, 0.18, 0.18, 0xdff3fb), prop.pos.x, 0.8, prop.pos.z, { name: 'ice', weight: 'small', radius: 0.1, height: 0.18 });
          c.data.noGrab = true;
          c.vel.set((Math.random() - 0.5) * 6, 2 + Math.random() * 2, (Math.random() - 0.5) * 4);
          c.airborne = true;
          ice.push(c);
        }
        ctx.board.file('ice');
      });
      w.events.on('restored', (p: Prop) => {
        if (p !== iceMachine || !ice.length) return;
        // Darlene sweeps up the ice before going back to the desk
        darlene.setState('script');
        darlene.scriptAnim = 'sweep';
        darlene.data.t = 0;
        darlene.script = (h, dt) => {
          if (!h.scriptMove(29, 16.6, dt)) return false;
          h.data.t += dt;
          if (h.data.t > 6) {
            ice.forEach((c) => w.removeProp(c));
            ice = [];
            h.say('Ice-free. Finally.', true);
            return true;
          }
          return false;
        };
      });
      w.events.on('snatch', ({ prop }: { prop: Prop }) => {
        if (prop === jerky) hint(ctx, 'jerky', 'Dusty guards the jerky. Something nearby might need his attention... like that <b>car wash</b>.', 8);
        if (prop === key) hint(ctx, 'key', 'Darlene never leaves the front desk, unless something makes a <b>mess on her walkway</b>.', 8);
      });

      const nav: [number, number][] = [
        [-15.5, 19.9], [-15.5, 17.8], [-18.6, 21.8], [-12, 9], [1.3, 8.6], [-10, 18], [3.5, 17.5],
        [10.8, 19.9], [10.8, 17.8], [11.3, 21.8], [17, 7], [29.2, 7], [17, 16.8], [29.2, 16.8],
        [34.5, 8.4], [34.5, 13.8], [45.6, 8.4], [45.6, 13.8], [45.6, 17.8], [30, 16.6],
      ];
      w.nav = nav.map(([x, z]) => new THREE.Vector3(x, 0, z));
    },

    update(ctx, dt) {
      const w = ctx.world, m = ctx.moose, b = ctx.board;
      if (w.time > 1.5) hint(ctx, 'start', 'The edge of town: a gas station, a car wash and the Elk Horn Motel. Check the board <b>(Tab)</b>.', 7);
      traffic.update(dt, m);

      // car wash
      for (const br of brushes) br.rotation.y += (washing ? 9 : 0) * dt;
      if (washing) {
        washT += dt;
        if (Math.random() < dt * 30) {
          const d = ico(0.07, 0, C.water);
          d.castShadow = false;
          d.position.set(-5 + (Math.random() - 0.5) * 7, 3.8, 12 + Math.random() * 10);
          w.root.add(d);
          drops.push({ m: d, v: new THREE.Vector3((Math.random() - 0.5) * 2, -3, 0), t: 0 });
        }
        if (Math.floor(washT * 2) !== Math.floor((washT - dt) * 2)) ctx.audio.spray();
        if (washT > 40) washing = false;
        if (m.pos.x > -9 && m.pos.x < -1 && m.pos.z > 11 && m.pos.z < 23) hint(ctx, 'washed', 'Squeaky clean moose.', 3);
      }
      for (const d of drops) {
        d.t += dt;
        d.v.y -= 9 * dt;
        d.m.position.addScaledVector(d.v, dt);
      }
      for (const d of drops.filter((d) => d.m.position.y < 0)) d.m.removeFromParent();
      drops.splice(0, drops.length, ...drops.filter((d) => d.m.position.y >= 0));
      if (dusty.state === 'script' && !b.isDone('jerky')) hint(ctx, 'dustyout', 'Dusty left the <b>store doors open</b>. The jerky is on the back shelf. <b>Go!</b>', 6);

      // back door of Room 7
      backDoor.rotation.y += ((backOpen ? -1.6 : 0) - backDoor.rotation.y) * Math.min(1, dt * 4);
      backDoor.position.x = 44.5 + (backOpen ? -1.2 : 0) * Math.min(1, Math.abs(backDoor.rotation.y) / 1.6);
      const tvIt = w.interactables.find((i) => i.id === 'tv');
      if (tvIt) tvIt.enabled = !tvOn && inZone(ROOM7, m.pos);
      // Gas-N-Go doors: shut whenever Dusty is calmly inside (and nobody is in the doorway)
      const dustyHome = (dusty.state === 'routine' || dusty.state === 'alert' || dusty.state === 'shoo') && inZone(STORE, dusty.pos);
      const doorwayBusy = inZone(STORE_DOOR, m.pos) || inZone(STORE, m.pos) || inZone(STORE_DOOR, dusty.pos);
      if (b.isDone('jerky') || !dustyHome) storeOpen = true;
      else if (!doorwayBusy) storeOpen = false;
      storeCol.enabled = !storeOpen;
      const sdIt = w.interactables.find((i) => i.id === 'storedoor');
      if (sdIt) sdIt.enabled = !storeOpen;
      const leaf = (i: number) => storeDoor.children[i];
      const so = storeOpen ? 1.25 : 0;
      for (const [i, s] of [[0, -1], [1, 1], [2, -1], [3, 1], [4, -1], [5, 1]] as const) {
        const base = [-0.65, 0.65, -0.65, 0.65, -0.12, 0.12][i];
        leaf(i).position.x += (base + s * so - leaf(i).position.x) * Math.min(1, dt * 5);
        leaf(i).position.z += ((storeOpen ? 0.22 : 0) - leaf(i).position.z) * Math.min(1, dt * 5);
      }
      const fdIt = w.interactables.find((i) => i.id === 'frontdoor');
      if (fdIt) fdIt.enabled = !inZone(ROOM7, m.pos);
      if (tvOn) screenMat.emissive.setHSL(0.6 + Math.sin(w.time * 3) * 0.05, 0.5, 0.45 + Math.random() * 0.08);

      // complaints
      if (!b.isDone('jerky') && jerky.heldBy === 'moose') {
        b.file('jerky');
        dusty.say('HEY! You gotta pay for that!', true);
      }
      if (!b.isDone('key') && (key.heldBy === 'moose' || key.removed)) b.file('key');
      if (darlene.state === 'script' && !b.isDone('key')) hint(ctx, 'darleneout', 'Darlene is busy sweeping. The front desk is <b>unattended</b>.', 5);

      // tourists' camera
      if (dad.data.photoCd) dad.data.photoCd = Math.max(0, dad.data.photoCd - dt);
      const dd = dad.pos.distanceTo(m.pos);
      if (dad.state === 'routine' && !dad.data.photoCd && dd < 13 && w.segmentClear(dad.pos, m.pos)) {
        dad.setState('script');
        dad.scriptAnim = 'work';
        dad.say(['Honey, look! A MOOSE!', 'Hold still, big fella!', 'Nobody move.'][Math.floor(Math.random() * 3)], true);
        photoT = 1;
        dad.script = (h, sdt) => {
          h.turnTo(Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z), sdt);
          photoT -= sdt;
          if (photoT <= 0) {
            photoT = 2.2;
            ctx.audio.shutter();
            camFlash.intensity = 40;
            if (h.pos.distanceTo(m.pos) < 16) ctx.hud.flash();
            if (m.worn.includes(ring)) {
              if (ctx.board.file('photo')) h.say('This one\'s going on the fridge!', true);
            } else if (Math.random() < 0.5) {
              h.say(['Eh. Kind of boring.', 'Do something wild!', 'Smile!'][Math.floor(Math.random() * 3)], true);
              hint(ctx, 'photo', 'The tourists want a wildlife photo, but a plain moose is boring. Maybe something <b>sillier</b>... like that pool float?', 8);
            }
          }
          const done = h.pos.distanceTo(m.pos) > 16 || h.stateT > 9 || ctx.board.isDone('photo');
          if (done) h.data.photoCd = 6;
          return done;
        };
      }
      camFlash.intensity *= Math.exp(-dt * 25);

      // final: check in
      if (b.finalUnlocked && !b.isDone('final')) {
        const onBed = inZone(BED, m.pos);
        if (onBed && m.resting && !tvOn) hint(ctx, 'tvfirst', 'Comfy. But the <b>TV</b> isn\'t on.', 5);
        if (onBed && m.resting && tvOn) {
          restT += dt;
          if (restT > 2) {
            b.file('final');
            m.frozen = true;
            darlene.setState('script');
            darlene.scriptAnim = 'idle';
            darlene.script = (h, sdt) => {
              if (h.scriptMove(45.6, 17.6, sdt, 2)) h.say('Checkout is at eleven.', true);
              return false;
            };
          }
        } else restT = 0;
      } else if (inZone(BED, m.pos) && m.resting) hint(ctx, 'early', 'Room 7 isn\'t ready yet. There are still complaints on the board <b>(Tab)</b>.', 5);
      if (backOpen && !b.finalUnlocked && inZone(ROOM7, m.pos)) hint(ctx, 'inroom', 'Room 7. Nice. Hold <b>C</b> on the bed to lie down.', 5);
    },

    saveState: () => ({ backOpen, tvOn }),

    restoreState(ctx, s) {
      const w = ctx.world;
      if (s.backOpen && !backOpen) {
        // the key was used on Room 7's door: door open, key gone
        backOpen = true;
        backCol.enabled = false;
        if (ctx.moose.holding === key) ctx.moose.release(key);
        w.removeProp(key);
        const it = w.interactables.find((i) => i.id === 'backdoor');
        if (it) it.enabled = false;
      }
      if (s.tvOn && !tvOn) {
        tvOn = true;
        const it = w.interactables.find((i) => i.id === 'tv');
        if (it) it.prompt = undefined;
      }
    },

    onFinalUnlocked(ctx) {
      ctx.hud.showHint('Final complaint! <b>Check in</b>: get into Room 7 through the back door, turn on the TV, and lie on the bed (hold <b>C</b>).', 9);
    },
  };
}
