// Balance check: AI plays every nation (the player's too) for up to 120 seasons over a set of
// seeds, then prints who won and when. Usage: node scripts/sim.mjs [seeds=12] [player=andor]
import { build } from 'esbuild';

const seeds = Number(process.argv[2] ?? 12);
const player = process.argv[3] ?? 'andor';
const res = await build({
  stdin: {
    contents: `
      import { newGame } from './src/data';
      import { step } from './scripts/autopilot';
      export function run(seed, player) {
        const s = newGame(player, seed);
        let i = 0;
        // the AI answers for the player's nation too
        while (i < 120 && !s.winner) if (step(s).kind === 'report') i++;
        // a win ends its season early, before that season's report
        const alive = Object.values(s.factions).filter((f) => f.alive).map((f) => f.id);
        return { seed, winner: s.winner ?? '-', seasons: s.winner ? i + 1 : i, alive: alive.join(',') };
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
