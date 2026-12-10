import * as THREE from 'three';
import { asset, box, cone, cyl, group, ico, rng } from '../engine/lowpoly';
import { C } from '../engine/palette';
import { addHuman, type Human } from '../game/human';
import type { Level, LevelCtx } from '../game/level';
import { inZone, zone, type Prop, type World } from '../game/world';
import { bush, ground, mountains, rock, shop, strip, tree } from './env';

// design.dai "Level 4: River Park".
// The river runs along X (z 14..22) and flows east (+x). The park is on the
// south bank: gazebo, barbecue, picnic blanket, canoe rentals and dock. The
// old bridge crosses at x = -14; the deep pool sits upstream of it. Lou
// fishes in the shallows and never leaves the river.

const RIVER = zone(0, 18, 240, 8); // z 14..22
const POOL = { x: -27, z: 18, r: 2.6 };
const UNDER_BRIDGE = zone(-14, 17, 6.5, 14);
const CURRENT = 1.3;
const WATER_FLOAT = 0.08;
const LOU: [number, number] = [8, 15.6];
const GAZEBO = new THREE.Vector3(-2, 0, 1);
const DOCK_BEACH: [number, number] = [23, 12.4];

function canoeModel(color: number) {
  const hull = ico(1, 1, color, [0, 0.32, 0], [0.55, 0.32, 1.9], 0.02, 4);
  return group(
    hull,
    box(0.9, 0.06, 3.2, C.woodDark, [0, 0.62, 0]),
    box(0.9, 0.08, 0.16, C.wood, [0, 0.5, 0.7]),
    box(0.9, 0.08, 0.16, C.wood, [0, 0.5, -0.7]),
    box(0.1, 0.06, 1.3, C.woodLight, [0.3, 0.68, 0.2], [0, 0.4, 0]),
  );
}

export function troutModel() {
  return group(
    ico(0.2, 1, C.sage, [0, 0, 0], [0.55, 0.7, 1.9], 0.02),
    box(0.04, 0.12, 0.3, C.pink, [0.08, 0, 0]),
    box(0.04, 0.12, 0.3, C.pink, [-0.08, 0, 0]),
    cone(0.16, 0.25, 4, C.sage, [0, 0, -0.42], [Math.PI / 2, 0, 0], 0, 1).rotateY(Math.PI / 4),
  );
}

export function makeRiver(): Level {
  let lou: Human, gary: Human, ray: Human;
  let hat: Prop, hotdog: Prop, blanket: Prop, lure: Prop;
  const canoes: Prop[] = [];
  let chase: Prop | null = null, towing = false;
  let rod: THREE.Line, line: THREE.Line, tangleRing: THREE.Object3D;
  let winding = 0, lastAngle: number | null = null, tangled = false;
  let shadowFish: THREE.Object3D, fishT = 0;
  let trout: Prop | null = null, poolT = 0;
  let finalDone = false;
  let lastBellow = false;
  const hinted = new Set<string>();

  const hint = (ctx: LevelCtx, id: string, text: string, dur = 7) => {
    if (hinted.has(id)) return;
    hinted.add(id);
    ctx.hud.showHint(text, dur);
  };
  const inRiver = (p: THREE.Vector3) => inZone(RIVER, p);
  const inPool = (p: THREE.Vector3) => Math.hypot(p.x - POOL.x, p.z - POOL.z) < POOL.r;
  const rodTip = () => {
    const f = new THREE.Vector3(Math.sin(lou.yaw), 0, Math.cos(lou.yaw));
    return lou.pos.clone().addScaledVector(f, 2.2).setY(lou.pos.y + 2.6);
  };
  const rodHand = () => {
    const f = new THREE.Vector3(Math.sin(lou.yaw), 0, Math.cos(lou.yaw));
    return lou.pos.clone().addScaledVector(f, 0.45).setY(lou.pos.y + 1.15);
  };
  const setLine = (l: THREE.Line, a: THREE.Vector3, b: THREE.Vector3) => {
    const p = l.geometry.attributes.position as THREE.BufferAttribute;
    p.setXYZ(0, a.x, a.y, a.z);
    p.setXYZ(1, b.x, b.y, b.z);
    p.needsUpdate = true;
    l.geometry.computeBoundingSphere();
  };
  const mkLine = (w: World, color: number) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color }));
    l.frustumCulled = false;
    w.root.add(l);
    return l;
  };

  /** Lou wades off after a runaway canoe and tows it back to the dock. */
  const startChase = (w: World, c: Prop) => {
    chase = c;
    towing = false;
    gary.say('CANOE! LOU! Grab it, Lou!', true);
    lou.setState('script');
    lou.scriptAnim = 'wave';
    lou.say('I got it, Gary!', true);
    lou.data.task = 'canoe';
    lou.script = (h, dt) => {
      if (!towing) {
        h.scriptMove(c.pos.x - 1.3, c.pos.z, dt, 3.0);
        if (Math.hypot(h.pos.x - c.pos.x, h.pos.z - c.pos.z) < 1.9) {
          towing = true;
          c.data.towed = true;
          h.say('Gotcha!', true);
          w.audio?.splash();
        }
        return false;
      }
      c.pos.set(h.pos.x + Math.sin(h.yaw) * 1.6, 0, h.pos.z + Math.cos(h.yaw) * 1.6);
      c.yaw = h.yaw;
      w.syncProp(c);
      if (h.scriptMove(DOCK_BEACH[0] + 1, DOCK_BEACH[1] - 0.8, dt, 1.8)) {
        c.data.towed = false;
        c.tidy = true;
        w.restore(c);
        h.say(['There.', 'Rented, not drowned.', 'Back to the fish.'][Math.floor(Math.random() * 3)], true);
        h.data.task = null;
        chase = null;
        return true;
      }
      return false;
    };
  };

  return {
    id: 'river',
    title: 'River Park',
    subtitle: 'Down by the old bridge',
    heading: 'River Park Bulletin<small>Complaints Re: The Moose</small>',
    trophy: 'The legendary trout',
    spawn: [-38, 0, Math.PI / 2],
    camera: { baseYaw: 0, follow: false, distance: 16, pitch: 0.86 },
    complaints: [
      { id: 'hat', text: 'My lucky fishing hat. Forty years of luck, walked off on a moose.', author: 'Lou, Fly Fisherman' },
      { id: 'canoe', text: 'Somebody capsized a rental canoe. On dry land. How?', author: 'Gary, River Rentals' },
      { id: 'hotdog', text: 'A moose took a hot dog right off my fork. I had ketchup ready.', author: 'Ray, Picnicker' },
      { id: 'blanket', text: 'Our picnic blanket is floating to Nebraska.', author: 'Pam, Picnicker' },
      { id: 'echo', text: 'Something under the old bridge sounded like the end of the world. Twice.', author: 'Mayor Bev' },
      { id: 'tangle', text: 'My line is wrapped three times around the gazebo. Felt like a record catch.', author: 'Lou, Fly Fisherman' },
      { id: 'final', text: 'Forty years I\'ve been after that trout. A MOOSE paraded it right past me.', author: 'Lou, Fly Fisherman', final: true },
    ],

    build(ctx) {
      const w = ctx.world;
      w.bounds = { minX: -46, maxX: 46, minZ: -8, maxZ: 32 };
      ground(w, 260, 260, C.grass);
      mountains(w, 0, 0, 120, 31);
      // river, banks, deep pool
      strip(w, [[-130, 13.5], [130, 13.5]], 1.2, C.dirt, 0.025);
      strip(w, [[-130, 22.5], [130, 22.5]], 1.2, C.dirt, 0.025);
      strip(w, [[-130, 18], [130, 18]], 8, C.water, 0.04); // top at 0.06
      // loose props float just above the water surface
      w.boxes.push({ minX: -130, maxX: 130, minZ: 14, maxZ: 22, bottom: 0, top: WATER_FLOAT, surface: true, propsOnly: true, enabled: true });
      const pool = cyl(POOL.r, POOL.r, 0.02, 12, 0x2f5f74, [POOL.x, 0.065, POOL.z]);
      pool.castShadow = false;
      w.root.add(pool);
      shadowFish = troutModel();
      shadowFish.scale.setScalar(1.6);
      shadowFish.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          (o as THREE.Mesh).material = new THREE.MeshBasicMaterial({ color: 0x1c3644, transparent: true, opacity: 0.7 });
          o.castShadow = false;
        }
      });
      w.root.add(shadowFish);
      const r = rng(17);
      for (let i = 0; i < 26; i++) rock(w, -44 + r() * 88, 13.6 + (r() > 0.5 ? 8.8 : 0) + (r() - 0.5) * 0.6, 0.35 + r() * 0.3, i, false);
      // gravel path along the south of the park
      strip(w, [[-130, -5], [130, -5]], 3.5, C.road);
      // trees: north bank and the far south
      for (let i = 0; i < 46; i++) tree(w, -60 + r() * 120, 24.5 + r() * 40, 0.8 + r() * 0.6, i, false);
      for (let i = 0; i < 26; i++) tree(w, -70 + r() * 140, -9 - r() * 40, 0.7 + r() * 0.6, i + 70, false);
      for (const [x, z] of [[-34, 8], [-24, -1], [30, 2], [38, 8], [-40, -2], [14, -1]] as const) tree(w, x, z, 1 + r() * 0.3, x);
      for (let i = 0; i < 14; i++) bush(w, -40 + r() * 80, 10.5 + r() * 2, 0.5 + r() * 0.4, C.grassDark, i);

      // ---- the old bridge ----
      const br = new THREE.Group();
      br.add(box(6, 0.5, 46, C.stoneDark, [-14, 4.4, 12]));
      br.add(box(0.25, 0.8, 46, C.woodDark, [-16.9, 5.05, 12]), box(0.25, 0.8, 46, C.woodDark, [-11.1, 5.05, 12]));
      for (const z of [-4, 6, 13, 23, 30]) {
        for (const x of [-16.4, -11.6]) {
          br.add(box(0.8, 4.2, 0.8, C.stone, [x, 2.1, z], undefined, 0.03));
          w.addCircle(x, z, 0.5, 4.2);
        }
        br.add(box(5.6, 0.5, 0.6, C.stone, [-14, 3.95, z]));
      }
      w.root.add(asset(br, 'Footbridge', 'structure'));
      w.addOccluder(br);

      // ---- gazebo ----
      const gz = new THREE.Group();
      gz.add(cyl(3.2, 3.2, 0.25, 8, C.woodLight, [0, 0.12, 0]));
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        gz.add(box(0.18, 2.8, 0.18, C.snow, [Math.cos(a) * 2.9, 1.5, Math.sin(a) * 2.9]));
        if (i !== 6) gz.add(box(2.2, 0.1, 0.1, C.snow, [Math.cos(a + Math.PI / 8) * 2.75, 0.9, Math.sin(a + Math.PI / 8) * 2.75], [0, -a - Math.PI / 8 + Math.PI / 2, 0]));
        w.addCircle(GAZEBO.x + Math.cos(a) * 2.9, GAZEBO.z + Math.sin(a) * 2.9, 0.15, 3);
      }
      gz.add(cone(3.9, 1.6, 8, C.rust, [0, 3.7, 0], [0, Math.PI / 8, 0]), cone(0.2, 0.6, 6, C.snow, [0, 4.7, 0]));
      gz.position.copy(GAZEBO);
      w.root.add(asset(gz, 'Gazebo', 'building'));
      w.addOccluder(gz);
      tangleRing = new THREE.Group();
      for (let k = 0; k < 3; k++) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i <= 32; i++) {
          const a = (i / 32) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * (3.0 + k * 0.03), 0.7 + k * 0.35 + Math.sin(a * 3) * 0.08, Math.sin(a) * (3.0 + k * 0.03)));
        }
        tangleRing.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf6f1e0 })));
      }
      tangleRing.position.copy(GAZEBO);
      tangleRing.visible = false;
      w.root.add(tangleRing);

      // ---- barbecue and picnic ----
      w.root.add(asset(group(
        cyl(0.55, 0.45, 0.5, 8, C.black, [0, 0.95, 0]),
        box(0.06, 0.8, 0.06, C.black, [0.3, 0.4, 0.3]), box(0.06, 0.8, 0.06, C.black, [-0.3, 0.4, 0.3]),
        box(0.06, 0.8, 0.06, C.black, [0.3, 0.4, -0.3]), box(0.06, 0.8, 0.06, C.black, [-0.3, 0.4, -0.3]),
        cyl(0.5, 0.5, 0.03, 8, C.rustDark, [0, 1.2, 0]),
      ).translateX(7).translateZ(5.4), 'Barbecue grill', 'structure'));
      w.addCircle(7, 5.4, 0.6, 1.2);
      const table = (x: number, z: number) => {
        w.root.add(asset(group(
          box(3, 0.12, 1.1, C.wood, [0, 0.8, 0]),
          box(3, 0.1, 0.4, C.wood, [0, 0.45, 0.85]), box(3, 0.1, 0.4, C.wood, [0, 0.45, -0.85]),
          box(0.12, 0.8, 1.9, C.woodDark, [1.1, 0.4, 0], [0.0, 0, 0]), box(0.12, 0.8, 1.9, C.woodDark, [-1.1, 0.4, 0]),
        ).translateX(x).translateZ(z), 'Picnic table', 'structure'));
        w.addBox(x, z, 3, 1.1, 0.86);
      };
      table(11, 3);
      table(-26, 4);
      hotdog = w.addProp(group(box(0.12, 0.1, 0.5, C.cream, [0, 0.05, 0]), box(0.08, 0.08, 0.6, C.red, [0, 0.11, 0])), 7, 1.23, 5.4, {
        name: 'hot dog', weight: 'small', radius: 0.2, height: 0.16, owner: 'ray', edible: true,
        guard: { hold: true, radius: 3.4 },
      });
      blanket = w.addProp(group(
        box(2.4, 0.04, 2.4, C.red, [0, 0.02, 0]),
        ...[-0.8, 0, 0.8].map((x) => box(0.16, 0.05, 2.3, C.snow, [x, 0.04, 0])),
        ...[-0.8, 0, 0.8].map((z) => box(2.3, 0.05, 0.16, C.snow, [0, 0.04, z])),
        box(0.6, 0.4, 0.4, C.woodLight, [0.5, 0.25, 0.4]),
      ), 1, 0, 9.5, { name: 'picnic blanket', weight: 'medium', radius: 1.0, height: 0.4, owner: 'pam' });

      // ---- River Rentals ----
      shop(w, { x0: 14, x1: 22, front: 9, depth: 6, dir: -1, height: 3.6, color: C.teal, trim: C.snow, name: 'River Rentals', solid: true });
      w.root.add(box(2, 0.25, 4.2, C.woodLight, [19, 0.3, 13.1]));
      for (const z of [11.2, 13.1, 15]) for (const x of [18.2, 19.8]) w.root.add(box(0.18, 0.8, 0.18, C.woodDark, [x, 0.1, z]));
      w.addBox(19, 13.1, 2, 4.2, 0.42, { surface: true });
      w.root.add(box(0.1, 1.4, 0.1, C.woodDark, [12.4, 0.7, 10]));
      for (const [i, x] of [22.6, 25.4, 28.2].entries()) {
        const c = w.addProp(canoeModel([C.red, C.mustard, C.teal][i]), x, 0, 12.2, {
          name: 'canoe', weight: 'medium', radius: 0.95, height: 0.7, owner: 'gary', knockable: true, noise: 14,
        }, 0);
        canoes.push(c);
      }

      // ---- Lou, his hat stump, his line ----
      w.root.add(cyl(0.45, 0.5, 0.5, 7, C.woodDark, [10.4, 0.25, 12.8]));
      w.addBox(10.4, 12.8, 0.8, 0.8, 0.5, { surface: true });
      hat = w.addProp(group(
        cyl(0.42, 0.42, 0.04, 10, C.sage, [0, 0.02, 0]),
        cyl(0.24, 0.27, 0.2, 10, C.sage, [0, 0.13, 0]),
        box(0.06, 0.06, 0.06, C.red, [0.25, 0.15, 0.08]), box(0.06, 0.06, 0.06, C.mustard, [0.22, 0.15, -0.12]),
      ), 10.4, 0.5, 12.8, {
        name: "Lou's fishing hat", weight: 'small', radius: 0.3, height: 0.24, owner: 'lou', wearable: true,
        guard: { safe: new THREE.Vector3(LOU[0], 1.72, LOU[1]), radius: 3.6 },
      });
      lure = w.addProp(group(ico(0.08, 0, C.red, [0, 0.08, 0]), box(0.18, 0.03, 0.03, C.mustard, [0, 0.12, 0])), LOU[0], 0.04, 19.6, {
        name: "Lou's line", weight: 'small', radius: 0.25, height: 0.15, owner: 'lou', tidy: false,
      });
      rod = mkLine(w, 0x3b2a1a);
      line = mkLine(w, 0xf6f1e0);
      lou = addHuman(w, {
        id: 'lou', name: 'Lou', voice: 110, stoic: true,
        look: { shirt: C.sage, pants: C.pine, hat: 'bald', beard: C.snow, skin: C.skin2, backpack: C.wood },
        routine: [{ at: LOU, wait: 30, anim: 'work', face: 0 }],
        barks: { snatch: ['Not the lucky hat.', 'Easy, big fella. That\'s my lucky hat.'], calm: ['Now, where was I.'] },
      }, LOU[0], LOU[1], 0);

      // ---- people ----
      gary = addHuman(w, {
        id: 'gary', name: 'Gary', voice: 150,
        look: { shirt: C.teal, pants: C.denim, hat: 'cap', hatColor: C.snow, skin: C.skin3 },
        post: zone(19, 13, 4, 6),
        routine: [
          { at: [18, 7.6], wait: 6, anim: 'idle', face: 0 },
          { at: [19, 11.2], wait: 5, anim: 'work', face: 0 },
          { at: [25, 11], wait: 4, anim: 'work', face: 0 },
        ],
        barks: { shoo: ['Rentals are for paying customers!', 'Off my dock!'], retrieve: ['My canoes!'] },
      }, 18, 7.6, 0);
      ray = addHuman(w, {
        id: 'ray', name: 'Ray', voice: 140,
        look: { shirt: C.berry, pants: C.denim, hat: 'cap', hatColor: C.red, skin: C.skin1, apron: C.snow },
        routine: [
          { at: [7, 4.3], wait: 8, anim: 'work', face: 0 },
          { at: [10, 1.8], wait: 4, anim: 'idle', face: 0 },
        ],
        barks: { snatch: ['Hey! That\'s a people dog.', 'Wait your turn!'], flee: ['WHOA!', 'Moose! MOOSE!'], giveBack: ['That\'s my dog!'] },
      }, 7, 4.3, 0);
      addHuman(w, {
        id: 'pam', name: 'Pam', voice: 210, passive: true,
        look: { shirt: C.pink, pants: C.denim, hat: 'bun', hair: C.woodDark, skin: C.skin1 },
        routine: [{ at: [11, 1.9], wait: 99, anim: 'sit', face: 0 }],
      }, 11, 1.9, 0);

      w.events.on('knock', ({ prop, newlyTipped }: { prop: Prop; newlyTipped: boolean }) => {
        if (canoes.includes(prop) && newlyTipped && !inRiver(prop.pos)) {
          if (ctx.board.file('canoe')) gary.say('How do you capsize a canoe on GRASS?!', true);
        }
      });
      w.events.on('grab', ({ prop }: { prop: Prop }) => {
        if (prop === lure && !tangled) {
          lou.say('FISH ON! ...big one...', true);
          hint(ctx, 'lure', 'You\'ve got Lou\'s line! Wrap it <b>all the way around the gazebo</b>.', 7);
        }
      });
      w.events.on('snatch', ({ prop }: { prop: Prop }) => {
        if (prop === hat) hint(ctx, 'hat', 'Lou won\'t leave the river. But he\'s a <b>good neighbor</b>. What if something floated away from the rental dock?', 9);
        if (prop === hotdog) hint(ctx, 'dog', 'Ray is holding that hot dog tight. A <b>surprise</b> might loosen his grip.', 7);
      });

      w.nav = ([
        [-2, 5.2], [-2, -3.4], [2.6, 1], [-6.6, 1], [12, 8], [23, 8], [13, 10], [23, 10.4], [12.5, 0], [7, 2.6], [LOU[0], 12.6],
      ] as [number, number][]).map(([x, z]) => new THREE.Vector3(x, 0, z));
    },

    update(ctx, dt) {
      const w = ctx.world, m = ctx.moose, b = ctx.board;
      if (w.time > 1.5) hint(ctx, 'start', 'River Park. Lou has been fishing here for forty years and has never caught a thing. Check the board <b>(Tab)</b>.', 7);

      // wading
      const wet = inRiver(m.pos);
      m.speedScale = inPool(m.pos) ? 0.4 : wet ? 0.6 : 1;
      if (wet && m.speed > 0.6 && Math.random() < dt * 1.5) ctx.audio.splash();

      // ---- the current carries anything loose downstream ----
      for (const p of w.props) {
        if (p.removed || p.heldBy || p.stashed || p.data.towed || !inRiver(p.pos) || p === lure) continue;
        if (p.airborne) continue;
        p.pos.x += CURRENT * dt;
        p.yaw += Math.sin(w.time * 0.7 + p.id) * dt * 0.3;
        if (canoes.includes(p)) {
          p.tidy = false;
          gary.queue = gary.queue.filter((q) => q !== p);
          if (p.pos.x > 44) p.pos.x = 44; // snagged on the reeds
        }
        if (p.pos.x > 46) {
          p.removed = true;
          p.obj.visible = false;
        }
        w.syncProp(p);
      }
      if (!chase) {
        const runaway = canoes.find((c) => !c.heldBy && !c.removed && inRiver(c.pos));
        if (runaway) startChase(w, runaway);
      }
      if (lou.data.task === 'canoe' && !b.isDone('hat')) hint(ctx, 'louout', 'Lou has left the river! His <b>lucky hat</b> is back on the stump.', 6);

      // ---- complaints ----
      if (!b.isDone('hat') && hat.heldBy === 'worn') {
        b.file('hat');
        lou.say('My LUCKY HAT!', true);
      }
      if (!b.isDone('hotdog') && (hotdog.heldBy === 'moose' || hotdog.removed)) {
        b.file('hotdog');
        ray.say('He took my DOG!', true);
      }
      if (!b.isDone('blanket') && !blanket.heldBy && inRiver(blanket.pos)) {
        b.file('blanket');
        ctx.audio.splash();
      }
      // echo
      const bel = m.isBellowing;
      if (bel && !lastBellow && inZone(UNDER_BRIDGE, m.pos)) {
        ctx.audio.echo();
        w.noise(m.pos.clone(), 40, 'echo');
        setTimeout(() => b.file('echo'), 1100);
      }
      lastBellow = bel;
      if (inZone(UNDER_BRIDGE, m.pos)) hint(ctx, 'bridge', 'It\'s nice and <b>echoey</b> under the old bridge.', 5);

      // ---- Lou's rod and line ----
      setLine(rod, rodHand(), rodTip());
      const end = lure.heldBy === 'moose' ? m.mouthWorld() : lure.pos.clone().setY(lure.pos.y + 0.1);
      setLine(line, rodTip(), tangled ? GAZEBO.clone().setY(1.0).add(new THREE.Vector3(2.9, 0, 0.6)) : end);
      if (lure.heldBy === 'moose' && !tangled) {
        const dx = m.pos.x - GAZEBO.x, dz = m.pos.z - GAZEBO.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 9 && dist > 2.6) {
          const a = Math.atan2(dz, dx);
          if (lastAngle !== null) {
            let d = a - lastAngle;
            d = Math.atan2(Math.sin(d), Math.cos(d));
            winding += d;
          }
          lastAngle = a;
        } else lastAngle = null;
        if (Math.abs(winding) > Math.PI * 1.9) {
          tangled = true;
          tangleRing.visible = true;
          m.drop();
          lure.data.noGrab = true;
          lure.pos.set(GAZEBO.x + 2.9, 0.9, GAZEBO.z + 0.6);
          w.syncProp(lure);
          b.file('tangle');
          lou.say('My LINE! It\'s... around the GAZEBO?', true);
        }
        if (m.pos.distanceTo(lou.pos) > 34) {
          m.drop();
          w.restore(lure);
          winding = 0;
          lastAngle = null;
          lou.say('Aw, she spat the hook.', true);
        }
      } else if (!tangled) {
        winding = 0;
        lastAngle = null;
        if (!lure.heldBy && !inRiver(lure.pos) && Math.random() < dt * 0.3) w.restore(lure); // Lou reels it back in
      }

      // ---- the legendary trout ----
      fishT += dt;
      shadowFish.visible = !trout;
      shadowFish.position.set(POOL.x + Math.cos(fishT * 0.6) * 1.4, 0.075, POOL.z + Math.sin(fishT * 0.6) * 1.4);
      shadowFish.rotation.y = -fishT * 0.6;
      if (Math.hypot(m.pos.x - lou.pos.x, m.pos.z - lou.pos.z) < 8 && Math.random() < dt * 0.04) {
        lou.say(['Forty years I\'ve been after the big one.', 'She lives in the deep pool, past the bridge.', 'Nobody\'s ever caught her.'][Math.floor(Math.random() * 3)]);
      }
      if (Math.hypot(m.pos.x - POOL.x, m.pos.z - POOL.z) < 5) hint(ctx, 'pool', 'The deep pool. Something <b>big</b> is circling down there.', 5);
      if (b.finalUnlocked && !trout) {
        const mouth = m.mouthWorld();
        if (m.headLowered && Math.hypot(mouth.x - POOL.x, mouth.z - POOL.z) < POOL.r + 0.4) {
          poolT += dt;
          if (Math.random() < dt * 3) ctx.audio.splash();
          if (poolT > 2.2) {
            const t = troutModel();
            trout = w.addProp(t, mouth.x, mouth.y, mouth.z, { name: 'the legendary trout', weight: 'small', radius: 0.3, height: 0.3, tidy: false });
            m.take(trout);
            ctx.audio.splash();
            ctx.hud.showHint('You caught <b>the legendary trout</b>! Now show Lou.', 6);
          }
        } else poolT = Math.max(0, poolT - dt);
      }
      if (trout && !finalDone && trout.heldBy === 'moose' && Math.hypot(m.pos.x - lou.pos.x, m.pos.z - lou.pos.z) < 5.5) {
        finalDone = true;
        lou.say('THE LEGEND! In a... MOOSE?!', true);
        setTimeout(() => lou.say('Forty years...', true), 2200);
        b.file('final');
      }
    },

    saveState: () => ({ tangled, trout: !!trout && trout.heldBy === 'moose' }),

    restoreState(ctx, s) {
      const w = ctx.world, m = ctx.moose;
      if (s.tangled && !tangled) {
        tangled = true;
        tangleRing.visible = true;
        if (lure.heldBy === 'moose') m.drop();
        lure.data.noGrab = true;
        lure.pos.set(GAZEBO.x + 2.9, 0.9, GAZEBO.z + 0.6);
        w.syncProp(lure);
      }
      if (s.trout && !trout) {
        const mouth = m.mouthWorld();
        trout = w.addProp(troutModel(), mouth.x, mouth.y, mouth.z, { name: 'the legendary trout', weight: 'small', radius: 0.3, height: 0.3, tidy: false });
        m.take(trout);
      }
    },

    debug: () => ({ chase: chase?.name ?? null, towing, winding: +winding.toFixed(2), tangled, louTask: lou.data.task, lure: lure.heldBy }),

    onFinalUnlocked(ctx) {
      ctx.hud.showHint('Final complaint! Wade into the <b>deep pool</b> past the bridge, <b>hold C</b> to catch the legendary trout, and parade it past Lou.', 10);
    },
  };
}
