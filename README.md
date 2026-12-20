# Ternlight Post

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Genxyng/ternlight-post-flight/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Genxyng/ternlight-post-flight/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

The evening island mail run. You fly a little red mail plane over a sunset
archipelago and finish six jobs before dark: thread the golden ring over
the Gullrock lighthouse, drop a parcel onto a raft in Brine Bay, land at
Brine Village, slalom three rings down to Palm Atoll, drop medicine below
Ember Peak, and bring her home to Ternlight Strip.

It is a complete flight game in plain static files. Open `game/index.html`
through any static server and it plays offline in a desktop browser, with
no network request, no library and no build step. The 3D is hand-rolled on
a 2D canvas: a height-field archipelago, a projected sea, trees, houses
with lit windows, a lighthouse, boats, clouds and birds, all drawn from
arithmetic. Every sound is synthesised in the browser too.

## Flying

- **W / S** or **Shift / Ctrl**: throttle. The mouse wheel works too.
- **Arrow keys** or **A / D**: bank, turn, climb and dive. Or steer with
  the mouse: right to bank right, up to climb.
- **Space** or click: drop the parcel. Low and slow, into the wind.
- **F** flaps, **G** landing gear, **B** wheel brakes, **C** cockpit view.
- **P** pause, **H** help, **M** sound, **R** restart, **Enter** start.

Throttle buys speed, speed buys climb, banking turns you and bleeds speed,
and flying too slowly stalls the wing. The evening wind veers and gusts,
fuel burns, landings are graded on sink rate, speed and alignment, and a
hard arrival costs hull. Park at a strip and the ground crew refuels you.
The light deepens as the run goes on, and the chart in the corner always
shows the next job in gold.

## Layout

- `game/index.html` and `game/style.css`: the page.
- `game/src/world.js`: the archipelago, terrain height, strips, scenery.
- `game/src/physics.js`: the flight model, ground roll, parcels, wind.
- `game/src/missions.js`: the six jobs and the scoring.
- `game/src/render.js`: the software 3D renderer and the plane.
- `game/src/hud.js`: instruments, chart, and the title and end screens.
- `game/src/audio.js`: engine, wind and chimes, all synthesised.
- `game/src/input.js`: keyboard and mouse.
- `game/src/main.js`: game state, job logic, particles, screenshot staging.
- `main.ts`: hands the game in, writing the dossier with the vendored
  make.fun library in `vendor/`.
- `serve.ts`: a tiny static server for local play (`node serve.ts`).
- `screenshots/`: real renders of the game, cover first.

## Running it

```
node serve.ts
# open http://localhost:8080
```

To build the hand-in dossier the way the grader does:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed. Built for the make.fun flight game competition.
