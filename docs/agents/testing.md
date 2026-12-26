# Testing

Recorded for the compost skills.

Convention: vitest, one suite in `test/rules.test.ts` grouped by `describe` blocks (map, province
actions, battle, channelers rest, defense, captives, diplomacy and the Pattern, turn order,
simulation). Rules and AI are pure
functions over a `GameState` from `newGame(faction, seed)`; the seeded RNG lives in the state, so
tests are deterministic. The UI (`src/ui.ts`) has no unit tests: check it in the browser.

## Gates

| Gate | Command |
|---|---|
| Tests | `npm test` |
| Types | `npm run typecheck` |
| Build | `npm run build` |

Verify command: `npm run verify` runs all three.

CI: `.github/workflows/ci.yml` runs verify, smoke and a 12-seed balance report on every PR to
`main` and every push to `main`. Verify and smoke gate; the balance report is printed to the run's
summary and never fails the build.

## Run

Smoke: `npm run smoke` builds, opens `dist/index.html` in Chromium at phone width (390x844),
starts a game as Andor and waits for the player's first turn, then loads a save whose nation has
fallen and starts a new game from the end screen. Needs Playwright installed globally
(`npm i -g playwright`).

## Balance

After a rule change, run the AI-vs-AI simulation over about 12 seeds and compare winners and
season counts with `main`: the Shadow should not steamroll.

## Feature map

| Feature | How a user reaches it | What they see |
|---|---|---|
| New game | start screen, pick a nation | the map, the turn feed cycling |
| Province orders | tap own province on its turn | MARCH, RECRUIT, DEVELOP, FORTIFY, FEAST, ENVOYS, PASS |
| Battle | MARCH onto an enemy neighbor | battle window with stance buttons |
| Defense | an AI army marches on a province of yours | defense window: FIGHT, LET CAPTAINS DECIDE, FALL BACK, YIELD |
| Captives | win a battle against a province whose lords cannot fall back | captive window: RECRUIT, RANSOM, RELEASE, EXILE; capital panel lists HELD lords |
| Envoys | ENVOYS on the capital's turn | truce offers, SWAY A LORD (chance per enemy lord, 50 gold), White Tower petition |
| End of the game | a nation wins, or yours loses its last province | the ending window with NEW GAME; after OK, a bar that reopens it |
| Season report | end of every season | report window with the season's chronicle, and PAY / REFUSE for your lords held for ransom |
