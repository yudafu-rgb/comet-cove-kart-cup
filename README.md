# comet-cove-kart-cup

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/yudafu-rgb/comet-cove-kart-cup/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/yudafu-rgb/comet-cove-kart-cup/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Comet Cove Kart Cup** — an original 8-kart, 5-lap seaside grand prix. You start 4th on the grid against seven AI rivals (Mira, Otto, Pip, Zara, Hugo, Lena and Boro) on a lantern-lit island circuit with a lighthouse hairpin, harbour esses and a cove sweeper. Grab item boxes for a Turbo Chili boost, a Bubble Shield, a Honey Puddle trap, a Seagull Swoop that slows the kart ahead, or a rare Comet Dash. Drift through corners with Shift to charge a mini-turbo, watch the lap counter, standings tower and minimap, and cross the chequered line first for the podium.

- Title screen with the full circuit panorama, countdown on the grid, live HUD (place, lap, race/best time, speed, item slot, standings, minimap), wrong-way and off-track warnings, and a podium finish screen with full results.
- Keyboard: WASD/arrows drive, Shift drifts, Space/E uses your item, P pauses, M mutes. Mouse: click to start, hold to accelerate and steer by pointer position, click the item slot to use it.
- Canvas 2D, WebAudio-synthesised engine and effects, zero external assets — plays fully offline from `game/index.html`.

## Run it

```sh
node serve.ts   # then open http://localhost:8080
# or just open game/index.html in a desktop browser
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the judge dossier
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
