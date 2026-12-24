# Emberfall Vale

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/y1485171662-blip/emberfall-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/y1485171662-blip/emberfall-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)


An original open-world errand for the browser. The five beacons of the vale
went dark at dusk; you are the courier who crosses the whole valley — on foot
or on Bramble the mare — gathering ember shards and relighting them in route
order, from the Old Saffron Mill to the Vale Lighthouse.

## The world

- A 112×84-tile (3584×2688) hand-placed vale: Tallowbrook Village, cider orchard, heron
  ford, beacon tower, sunken ruins, shrine of first rain and the lighthouse,
  joined by roads and a river.
- A golden A* route thread in the world and on the map (M) always points to
  the next beacon, with a compass arrow and pace count in the HUD. The
  fullscreen map shows region, quest, exploration fog and a legend.
- Four vale-folk to talk to (E), fourteen glinting ember shards to gather,
  wolves past the ford to swing your lantern-staff at (Space).
- Walk at 75 u/s, run at 115, ride Bramble at 155 (F by the mill fence;
  she stays where you leave her); a slow day cycle
  tints the vale toward night while lit beacons glow.
- Lighting all five beacons ends the errand with a settlement screen.

## Play

Serve `game/` with any static server, or run `node serve.ts` and open
http://localhost:8080. WASD/arrows move, Shift runs or gallops, F mounts,
E talks and lights beacons, Space swings, M opens the map.
All art is image sprites: four AI-generated pixel-art sheets (terrain tiles;
buildings; trees/characters/horse/wolf; UI panels and icons) were cut into
39 PNGs (incl. a seated rider+horse sprite and three cottage variants) under `game/assets/`, magenta-keyed to transparency, and are drawn
on canvas each frame. No network requests; everything ships locally.
Rendering: 32px tiles, a 384×216 world-unit camera scaled ×4 to 1536×864,
native-resolution UI over the world, Y-sorted entities for canopy occlusion.

## Layout

- `game/index.html`, `game/src/main.js` — the whole game
- `game/assets/` — 39 cut sprite PNGs (tiles, buildings, nature, characters, UI)
- `main.ts` — hand-in program; copies `game/` and `screenshots/`, writes the dossier
- `vendor/makefun-game.ts` — the kit library, unchanged
- `screenshots/` — real 1536×864 renders (`?shot=1..4`): 1 cover panorama,
  2 walk/mount proof, 3 quest log + A* route, 4 fullscreen world map
