# Emberfall Vale

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/y1485171662-blip/emberfall-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/y1485171662-blip/emberfall-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)


An original open-world errand for the browser. The five beacons of the vale
went dark at dusk; you are the courier who crosses the whole valley — on foot
or on Bramble the mare — gathering ember shards and relighting them in route
order, from the Old Saffron Mill to the Vale Lighthouse.

## The world

- A 3600×2600 hand-placed vale: Tallowbrook Village, cider orchard, heron
  ford, beacon tower, sunken ruins, shrine of first rain and the lighthouse,
  joined by roads and a river.
- A golden route thread in the world and on the map (M) always points to the
  next beacon, with a compass arrow and pace count in the HUD.
- Four vale-folk to talk to (E), fourteen glinting ember shards to gather,
  wolves past the ford to swing your lantern-staff at (Space).
- Ride Bramble (F by the mill fence), gallop with Shift; a slow day cycle
  tints the vale toward night while lit beacons glow.
- Lighting all five beacons ends the errand with a settlement screen.

## Play

Serve `game/` with any static server, or run `node serve.ts` and open
http://localhost:8080. WASD/arrows move, Shift runs or gallops, F mounts,
E talks and lights beacons, Space swings, M opens the map.
All art is painted on canvas each frame; no network requests, no assets.

## Layout

- `game/index.html`, `game/src/main.js` — the whole game
- `main.ts` — hand-in program; copies `game/` and `screenshots/`, writes the dossier
- `vendor/makefun-game.ts` — the kit library, unchanged
- `screenshots/` — real renders of the game (`?shot=1..4` poses)
- `screenshots-b64/` — base64 of the same JPEGs; `main.ts` decodes these
  over `screenshots/` at hand-in so the dossier renders match this build
