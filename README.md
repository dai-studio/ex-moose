# Re: The Moose

A low-poly browser game about a bull moose causing mischief in Saddle Creek, Wyoming (pop. 412).

You are the moose: huge, slow and unbothered. Wander into town, work out everyone's routines, and give them something to complain about. It's mischief, never malice. Nobody gets hurt, though Sheriff Dale would very much like to write you a ticket.

**Play it: [moose.by.dai.studio](https://moose.by.dai.studio)**

## How to play

Each level's objectives are complaints pinned to the town bulletin board under "Complaints Re: The Moose". Do the deed and the complaint is stamped **FILED**. File them all to unlock one final, bigger complaint.

Most puzzles follow the same pattern: **disturb, distract, take**. If someone is guarding the thing you want, upset something of theirs somewhere else. While they deal with it, help yourself.

Being a moose also helps. People are afraid to get close, and your antlers knock over whatever they touch.

### Controls

| Key | Action |
|---|---|
| WASD or arrow keys | Walk |
| Shift | Trot: loud, scary and hard to stop |
| E | Grab, drag or use |
| Space | Antler swing |
| Q | Bellow |
| C | Lower head |
| Mouse drag, or Z and X | Look around (the camera trails the moose by itself) |
| Tab | Show or hide the complaint board |
| Esc | Pause |

Gamepads work too; press any button to start using one. Progress saves automatically in your browser.

### Levels

0. **The Woods:** a short tutorial on the trail outside town
1. **Main Street:** storefronts, a windowsill pie and a haircut in progress
2. **Gas Station and Motel:** jerky, tourists and the key to Room 7
3. **Feed Store and Ranch:** chickens, a squeaky gate and a prize horse
4. **River Park:** a barbecue, canoes and a fisherman who never catches anything
5. **Saddle Creek Days:** the annual rodeo and parade, where everyone remembers you

## Run it locally

You need Node.js 22.12 or later.

```sh
git clone https://github.com/dai-studio/ex-moose.git
cd ex-moose
npm install
npm run dev
```

No environment variables or API keys are needed.

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run viewer` | Open the model viewer, for inspecting the game's 3D models |
| `npm run typecheck` | Check types |
| `npm run build` | Check types and build to `dist/` |
| `npm run preview` | Serve the production build locally |

To jump straight to a level, add `?level=` to the URL with `woods`, `main`, `gas`, `ranch`, `river` or `days`. This never touches your saved progress.

`npm run deploy` publishes to Cloudflare using `wrangler.jsonc`. To deploy your own copy, change the `name` and `routes` there first.

## How it's built

The game uses [Three.js](https://threejs.org), TypeScript and Vite. Three.js is the only runtime dependency.

- **Physics** is a small custom solver. Objects are light enough to carry, medium enough to drag, or heavy enough to push.
- **Townsfolk** are state machines. They follow a routine, get alerted, shoo you away, put things back or flee, and they always deal with the newest disturbance first.

| Path | Contents |
|---|---|
| `src/engine/` | Rendering, input, audio, palette and low-poly helpers |
| `src/game/` | The moose, humans, physics, camera, UI and saving |
| `src/levels/` | One file per level, plus shared scenery |
| `dev/` | The model viewer, which isn't part of the shipped game |

### Design files

The game was planned in [DAI Studio](https://dai.studio). The `.dai` files open there, and are also readable as XML:

- `design.dai`: the game design, covering the world, characters, rules and levels
- `plan.dai`: the build plan
- `progress.dai`: status, decisions and where the game departs from the design

## Status

All six levels are playable. Still to come:

- The Moose Stash, a hideout in the woods that displays your trophies
- Level select
- Night versions of each level, with bonus complaints
- Key remapping, a reduced-motion option and more polish

## License

[BSD 2-Clause](LICENSE) © 2026 DAI Studio

The built game includes Three.js, which is under the MIT license. Its notice ships with the game in [`third-party-licenses.txt`](public/third-party-licenses.txt).
