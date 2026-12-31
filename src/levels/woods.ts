import * as THREE from 'three';
import { asset, box, cyl, group, ico, rng } from '../engine/lowpoly';
import { C } from '../engine/palette';
import { addHuman } from '../game/human';
import type { Level, LevelCtx } from '../game/level';
import { inZone, zone, type Prop } from '../game/world';
import { bush, ground, mountains, rock, sign, strip, tree } from './env';

// design.dai "Level 0: The Woods" — tutorial.

const TRAIL: [number, number][] = [[0, -40], [1.5, -28], [-1, -16], [1.5, -4], [0, 8], [-1.5, 20], [0, 32], [0, 44]];

function distToTrail(x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < TRAIL.length - 1; i++) {
    const [ax, az] = TRAIL[i], [bx, bz] = TRAIL[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

export function makeWoods(): Level {
  let map: Prop, mix: Prop, log: Prop, welcome: Prop;
  let berriesLeft = 3;
  const berryMeshes: THREE.Object3D[] = [];
  const hinted = new Set<string>();
  const exitZone = zone(0, 42, 12, 6);

  const hint = (ctx: LevelCtx, id: string, text: string, dur = 7) => {
    if (hinted.has(id)) return;
    hinted.add(id);
    ctx.hud.showHint(text, dur);
  };

  return {
    id: 'woods',
    title: 'The Woods',
    subtitle: 'Just outside Saddle Creek',
    heading: 'Trailhead Notice<small>Complaints Re: The Moose</small>',
    trophy: 'The trail mix',
    spawn: [0, -36, 0],
    camera: { baseYaw: 0, follow: true, distance: 12, pitch: 0.72 },
    complaints: [
      { id: 'berries', text: 'Somebody ate every huckleberry on the bush. Those were for my jam.', author: 'Ranger Pat' },
      { id: 'map', text: 'The trail map is on the ground. AGAIN.', author: 'Ranger Pat' },
      { id: 'mix', text: 'A moose took my trail mix. Right out of my hand!', author: 'A hiker' },
      { id: 'log', text: 'There is a log across the trail. It was not there this morning.', author: 'Ranger Pat' },
      { id: 'final', text: 'The "Welcome to Saddle Creek" sign is flat on the ground, and a moose is headed into town.', author: 'Ranger Pat', final: true },
    ],

    build(ctx) {
      const w = ctx.world;
      w.bounds = zone(0, 2, 64, 92);
      ground(w, 260, 260, C.grass);
      strip(w, TRAIL, 3, C.dirt);
      mountains(w, 0, 0, 120);

      // forest, keeping the trail and key spots open
      const r = rng(11);
      const keep: [number, number, number][] = [[5, -22, 4], [4, -9, 4], [-7, 9, 5], [3.5, 31, 4], [-5, -12, 3], [0, -36, 5]];
      for (let i = 0; i < 230; i++) {
        const x = (r() - 0.5) * 120, z = (r() - 0.5) * 140 - 2;
        if (distToTrail(x, z) < 4.5) continue;
        if (keep.some(([kx, kz, kr]) => Math.hypot(x - kx, z - kz) < kr)) continue;
        const inside = Math.abs(x) < 32 && z > -44 && z < 48;
        tree(w, x, z, 0.8 + r() * 0.7, i, inside);
      }
      for (let i = 0; i < 40; i++) {
        const x = (r() - 0.5) * 60, z = (r() - 0.5) * 90;
        if (distToTrail(x, z) < 3) continue;
        if (r() < 0.5) rock(w, x, z, 0.4 + r() * 0.9, i);
        else bush(w, x, z, 0.5 + r() * 0.6, r() < 0.5 ? C.grassDark : C.sage, i);
      }
      // town glimpsed to the north
      for (let i = 0; i < 6; i++) {
        const b = box(6, 4 + (i % 3), 5, [C.rust, C.mustard, C.woodLight, C.teal][i % 4], [-18 + i * 7, 2.5, 62]);
        w.root.add(b);
      }
      strip(w, [[-60, 52], [60, 52]], 6, C.road);

      // moose bed
      w.root.add(asset(group(...[0, 1, 2, 3, 4].map((i) => ico(0.5, 0, C.grassDark, [Math.cos(i * 1.3) * 1.8, 0.1, -36 + Math.sin(i * 1.3) * 1.8], [1.4, 0.35, 1]))), 'Moose bed (flattened grass)', 'scenery'));

      // 1. huckleberry bush (eat)
      const bushObj = bush(w, 5, -22, 1.6, C.pineLight, 42);
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4, b = ico(0.09, 0, C.berry, [5 + Math.cos(a) * 0.9, 0.5 + (i % 4) * 0.2, -22 + Math.sin(a) * 0.9]);
        b.castShadow = false;
        w.root.add(b);
        berryMeshes.push(b);
      }
      asset(bushObj, 'Huckleberry bush', 'scenery');
      w.addCircle(5, -22, 0.55, 1);
      w.addInteractable({
        id: 'berries', pos: new THREE.Vector3(5, 0.6, -22), radius: 1.3, verbs: ['eat'], enabled: true,
        prompt: 'Hold C to eat huckleberries', cooldown: 0.2,
        onTrigger: () => {
          berriesLeft--;
          ctx.audio.munch();
          const n = Math.ceil(berryMeshes.length / 3);
          berryMeshes.splice(0, n).forEach((m) => m.removeFromParent());
          if (berriesLeft <= 0) {
            berryMeshes.forEach((m) => m.removeFromParent());
            ctx.board.file('berries');
            const it = w.interactables.find((i) => i.id === 'berries');
            if (it) it.enabled = false;
          } else ctx.hud.showHint('Mmm. Keep grazing.', 2);
        },
      });

      // trailhead notice board (decor) and trail map on a post
      const nb = group(box(0.18, 2.2, 0.18, C.woodDark, [-0.9, 1.1, 0]), box(0.18, 2.2, 0.18, C.woodDark, [0.9, 1.1, 0]), box(2.2, 1.3, 0.12, C.wood, [0, 1.6, 0]), box(2.5, 0.15, 0.5, C.woodDark, [0, 2.3, 0]));
      const nbs = sign(['TRAILHEAD', 'Complaints', 'Re: The Moose'], 1.9, 1.05, '#f4ecd6', '#2a2724', 'bold 52px Georgia');
      nbs.position.set(0, 1.6, -0.13);
      nbs.rotation.y = Math.PI;
      nb.add(nbs);
      nb.position.set(-5, 0, -12);
      nb.rotation.y = -0.4;
      w.root.add(asset(nb, 'Trailhead notice board', 'structure'));
      w.addBox(-5, -12, 2.2, 0.5, 2.3);

      w.root.add(box(0.2, 1.7, 0.2, C.woodDark, [4, 0.85, -9]));
      w.addBox(4, -9, 0.22, 0.22, 1.7);
      w.boxes.push({ minX: 3.6, maxX: 4.4, minZ: -9.15, maxZ: -8.85, bottom: 1.69, top: 1.7, surface: true, enabled: true });
      const mapObj = group(box(0.9, 0.7, 0.06, C.wood, [0, 0.35, 0]), (() => {
        const s = sign(['TRAIL MAP', '~ you are here ~'], 0.8, 0.6, '#e9dcc0', '#2f4a35', 'bold 60px Georgia');
        s.position.set(0, 0.35, -0.06);
        s.rotation.y = Math.PI;
        return s;
      })());
      map = w.addProp(mapObj, 4, 1.7, -9, { name: 'trail map', weight: 'small', radius: 0.4, height: 0.7, knockable: true, owner: 'ranger', tidy: false }, 0);

      // hiker with trail mix, walking the trail
      const hiker = addHuman(w, {
        id: 'hiker', name: 'Hiker', voice: 300,
        look: { shirt: C.teal, pants: C.woodLight, hat: 'cap', hatColor: C.mustard, backpack: C.rust, skin: C.skin2 },
        routine: [
          { at: [1, -2], wait: 2, anim: 'idle' },
          { at: [-1, 12], wait: 1 },
          { at: [0, 22], wait: 3, face: 0, anim: 'idle' },
          { at: [-1, 12], wait: 1 },
        ],
        barks: { calm: ['Was that a MOOSE?', 'Nobody will believe this.'], alert: ['Hello? Bear?', 'Huh?'] },
      }, 1, 0, 0);
      const mixObj = group(box(0.28, 0.34, 0.12, C.mustard, [0, 0.17, 0]), box(0.29, 0.06, 0.13, C.rust, [0, 0.33, 0]));
      mix = w.addProp(mixObj, 1, 1, 0, { name: 'trail mix', weight: 'small', radius: 0.22, height: 0.34, owner: 'hiker', edible: false });
      hiker.hold(mix);

      // log beside the trail
      const logObj = group(cyl(0.32, 0.36, 3.4, 7, C.wood, [0, 0.34, 0], [0, 0, Math.PI / 2], 0.04), cyl(0.28, 0.28, 0.02, 7, C.woodLight, [1.71, 0.34, 0], [0, 0, Math.PI / 2]));
      log = w.addProp(logObj, -7, 0, 9, { name: 'log', weight: 'medium', radius: 0.7, height: 0.7 }, 0.4);

      // the welcome sign
      const ws = group(box(0.25, 2.2, 0.25, C.woodDark, [-1.6, 1.1, 0]), box(0.25, 2.2, 0.25, C.woodDark, [1.6, 1.1, 0]), box(3.8, 1.5, 0.15, C.wood, [0, 1.85, 0]));
      const wst = sign(['Welcome to', 'SADDLE CREEK', 'Pop. 412'], 3.5, 1.3, '#a4452c', '#f3e8cf', 'bold 60px Georgia');
      wst.position.set(0, 1.85, -0.09);
      wst.rotation.y = Math.PI;
      ws.add(wst);
      welcome = w.addProp(ws, 4, 0, 31, { name: 'welcome sign', weight: 'heavy', radius: 0.9, height: 2.6, knockable: true, noise: 10 }, -0.3);
      welcome.data.noGrab = true;
    },

    update(ctx, dt) {
      const w = ctx.world, m = ctx.moose, b = ctx.board;
      void dt;
      const t = w.time;
      // tutorial hints, in order of the trail
      if (t > 1.5) hint(ctx, 'move', '<b>WASD</b> or <b>arrow keys</b> to walk. Hold <b>Shift</b> to trot. Drag the mouse to look around.');
      if (m.pos.z > -27 && !b.isDone('berries')) hint(ctx, 'eat', 'Huckleberries! Walk up to the bush and hold <b>C</b> to lower your head and graze.');
      if (m.pos.z > -14) hint(ctx, 'swing', 'A trail map on a post. Press <b>Space</b> to swing your antlers.');
      if (m.pos.z > -4 && !b.isDone('mix')) hint(ctx, 'bellow', 'A hiker with trail mix. Press <b>Q</b> to bellow. People drop things when startled.');
      if (m.pos.z > 4 && !b.isDone('log')) hint(ctx, 'drag', 'A log. Press <b>E</b> to grab and drag it, and <b>E</b> again to let go.');

      // complaints
      if (!b.isDone('map') && map.pos.y < 0.6 && !map.heldBy) b.file('map');
      if (!b.isDone('mix') && mix.heldBy === 'moose') b.file('mix');
      if (!b.isDone('log') && !log.heldBy && distToTrail(log.pos.x, log.pos.z) < 1.4 && log.pos.distanceTo(log.home) > 2) b.file('log');
      if (b.finalUnlocked && welcome.tipped && inZone(exitZone, m.pos)) b.file('final');
      if (inZone(exitZone, m.pos) && !b.finalUnlocked) hint(ctx, 'early', 'Town can wait. There are still complaints on the board <b>(Tab)</b>.', 4);
      if (b.finalUnlocked && !welcome.tipped && m.pos.z > 24) hint(ctx, 'sign', 'Flatten the welcome sign: trot into it, or swing your antlers at it.', 6);
    },

    onFinalUnlocked(ctx) {
      ctx.hud.showHint('Final complaint! Flatten the <b>Welcome to Saddle Creek</b> sign and walk into town.', 7);
    },
  };
}
