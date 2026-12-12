# makefun-maze-game-20261212

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/milesafield/makefun-maze-game-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/milesafield/makefun-maze-game-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Maze** — a night-time maze escape game for the desktop browser. You carry a lantern whose light shrinks as its oil burns: find every golden key, slip past red guards who patrol and chase on sight, refill your lantern at teal oil flasks, and escape through the glowing EXIT door. Five procedurally generated mazes grow larger, darker and better guarded, then endless scaling takes over. The explored-area map fills in as you go, every run is timed, stepped and scored, and all sound is synthesised with WebAudio — no assets, no network, pure static files.

Play with **WASD / arrow keys**, or **click** a corridor to pathfind there. `P` pauses, `R` restarts the level, `M` mutes.

## Run it

```sh
# Play in a browser (any static server works; the game is fully offline):
python3 -m http.server 8080 --directory game
# then open http://localhost:8080

# Or produce the make.fun hand-in (game/, screenshots/, dossier.json):
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Source layout: `game/src/maze.js` (procedural generation + BFS pathfinding), `game/src/game.js` (rules, guard AI, input), `game/src/render.js` (canvas scene, lantern glow, minimap), `game/src/audio.js` (WebAudio synthesis), `main.ts` (hand-in program).

---

<sub>Entered on [make.fun](https://make.fun/?ref=01yssyge&utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
