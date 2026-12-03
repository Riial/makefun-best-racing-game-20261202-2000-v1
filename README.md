# NEON HARBOR GP — 8 cars · 3 laps · 9 corners · 4 crane gates

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/Riial/makefun-best-racing-game-20261202-2000-v1/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/Riial/makefun-best-racing-game-20261202-2000-v1/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

Three wet laps of a container terminal at night. Eight racers thread a
circuit walled with stacked shipping containers, under four crane
gantries whose hanging containers open and close shortcut gates on a
published 40-second schedule. The forecast panel always shows the next
gate event with its computed saving; take the shortcut and save ~2.1 s,
or misjudge the closing gate and scrape the wall.

## Play

Open `game/index.html` in desktop Chrome (or run `node serve.ts` and
visit http://localhost:8080). No network, no build step.

- **WASD / arrows** — drive; **SPACE** — drift; **C** — camera; **R** — restart
- **Hold mouse** — steer
- Wet asphalt caps cornering grip: brake early, use the 100/50 boards
- Win: finish P1 after 3 laps. Lose: finish below P4

## How it works

- `game/js/track.js` — harbour spline, curvature, crane-gate schedule
- `game/js/physics.js` — arcade car model: grip-limited cornering, gate shortcuts
- `game/js/ai.js` — rival drivers + staging autopilot (same input path)
- `game/js/world.js` — PBR night harbour: wet asphalt, container walls, cranes
- `game/js/cars.js` — eight silhouette-distinct racers
- `game/js/race.js` — laps, standings, incident log, goals
- `game/js/hud.js` — forecast, rival watch, gate call, minimap
- `game/js/shots.js` — deterministic screenshot staging (`?shot=cover|grid|duel|finish`)
- `game/js/fx.js` — tyre spray, scrape sparks, drizzle

Rendering: Three.js (vendored) with ACES tone mapping, PMREM environment
reflections on wet asphalt and car paint, soft shadows, emissive neon.

## Hand in

`mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts` writes `out/` with
the game, screenshots and dossier.

MIT licensed. Original art, names and code.
