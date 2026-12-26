# Westlands Aflame

A Wheel of Time fan game: turn-based territory strategy across the Westlands. Pick a nation, give each province one order per season, march armies with named lords, bring channelers to battle, and court the White Tower while Trollocs pour out of the Blight.

Personal, non-commercial fan project. The Wheel of Time belongs to the estate of Robert Jordan. The mechanics are inspired by the 16-bit province-strategy games of the early 90s; the map, rules, names and look here are original to this project.

## Play

```sh
npm install
npm run build      # writes dist/index.html, a single self-contained file
open dist/index.html
```

`npm run dev` rebuilds on every change to `src/`. Refresh the page to pick it up.

## Develop

```sh
npm test           # rules, battles, diplomacy, plus a 60-season AI-vs-AI soak test
npm run typecheck
```

Code map:

| File | What it owns |
| --- | --- |
| `src/setting.ts` | The setting: who and what plays each role in the rules, and every word of this world the player reads |
| `src/data.ts` | The map (provinces, adjacency), nations and lords, `newGame()` |
| `src/looks.ts` | Nation colors and one portrait recipe per lord |
| `src/rules.ts` | All game rules as pure functions over `GameState`: actions, diplomacy, battle, seasons |
| `src/ai.ts` | How the AI plays one province's turn |
| `src/turns.ts` | The season's turn order: `next()` says what happens or what the game waits for |
| `src/voronoi.ts` | Generates the province shapes from their center points |
| `src/ui.ts` | Rendering (SVG map + panels) and input |

See [docs/design.md](docs/design.md) for the core loop and what comes next.
