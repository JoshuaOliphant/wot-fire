// Balance check: AI plays every nation (the player's too) for up to 120 seasons over a set of
// seeds, then prints who won and when. Usage: node scripts/sim.mjs [seeds=12] [player=andor]
import { build } from 'esbuild';

const seeds = Number(process.argv[2] ?? 12);
const player = process.argv[3] ?? 'andor';
const res = await build({
  stdin: {
    contents: `
      import { newGame } from './src/data';
      import { aiProvinceTurn, finishSeason, nextActor } from './src/ai';
      import { captorDecides } from './src/rules';
      export function run(seed, player) {
        const s = newGame(player, seed);
        let i = 0;
        // the AI plays every province, the player's too, in the season's shuffled turn order
        for (; i < 120 && !s.winner; i++) {
          for (let id = nextActor(s); id && !s.winner; id = nextActor(s)) {
            aiProvinceTurn(s, id);
            // the player's captives wait for a UI choice; here they get the AI captor's choice
            if (s.pendingCaptives?.length) captorDecides(s, [...s.pendingCaptives]);
          }
          finishSeason(s);
        }
        const alive = Object.values(s.factions).filter((f) => f.alive).map((f) => f.id);
        return { seed, winner: s.winner ?? '-', seasons: i, alive: alive.join(',') };
      }`,
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});
const mod = await import('data:text/javascript;base64,' + Buffer.from(res.outputFiles[0].text).toString('base64'));
const rows = [];
for (let seed = 1; seed <= seeds; seed++) rows.push(mod.run(seed, player));
console.table(rows);
const wins = {};
for (const r of rows) wins[r.winner] = (wins[r.winner] ?? 0) + 1;
const avg = rows.reduce((n, r) => n + r.seasons, 0) / rows.length;
console.log('wins:', JSON.stringify(wins), 'avg seasons:', avg.toFixed(1));
