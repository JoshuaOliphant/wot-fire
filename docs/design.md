# Design note: the core loop

Goal for this slice: prove the loop is fun in about ten minutes of play. Everything else waits.

## One season

1. **Shuffle.** Every province that has a ruler goes into one turn order, shuffled fresh each season. Nations are interleaved, so a rival can strike before your neighbor gets to react.
2. **Turns.** The game walks the order one province at a time. The map follows along and a feed window says what each AI province did ("Galldrian leads 44 from Cairhien against Plains of Maredo, and takes it!"). Attacks on your lands sound a red alarm and stop the order until you answer: FIGHT the battle yourself, LET CAPTAINS DECIDE, FALL BACK to a neighbor you hold, or YIELD the province. The ▶ button fast-forwards.
3. **Your provinces.** When the order reaches one of yours, it stops and waits for one order:
   - **March**: send soldiers (and optionally one lord) to a neighbor. Your own province means reinforce; anyone else's means battle, resolved on the spot.
   - **Recruit** (30g): about 25 soldiers, scaled by loyalty. Costs a little loyalty.
   - **Develop** (40g): +1 wealth, +5 loyalty.
   - **Fortify** (50g): +1 walls, up to 3. Walls cut attacker damage 12% per level.
   - **Feast** (20g): +20 loyalty.
   - **Envoys** (capital only): propose a one-year truce, sway an enemy lord (not a ruler, not a truce partner's) for 50 gold, or petition the White Tower.
   - **Pass**: do nothing.
   A province captured earlier in the season loses its turn.
4. **The calendar turns.** Income (Autumn pays double, Winter half), winter upkeep, loyalty drift, revolts below 15 loyalty, Trolloc spawns in the Blight, and the ta'veren check. A season report lists what happened.

The turn order is saved, so reloading mid-season resumes on the same turn, and an unread season report or an unanswered attack comes back. `next()` in `src/turns.ts` decides what comes next for the UI, the sim and the tests alike.

Win by holding all five national capitals (Caemlyn, Cairhien, Tear, Illian, Amador) or 14 of the 19 provinces. Lose when you hold nothing.

## Battles

Up to 6 rounds. Each round both sides pick a stance:

| Stance | Deals | Takes | Notes |
| --- | --- | --- | --- |
| Charge | x1.35 | x1.15 | |
| Hold | x0.8 | x0.75 | |
| Weave | x0.8 + a burst of `power*4+8` | x0.9 | Lord with power 5+, once per battle, not while resting |
| Retreat | 0 | x0.5 | Attacker goes home; defender abandons the province |

Base damage is 16% of your soldiers, scaled by your commander's war rating and a luck roll. If the attacker has not broken the defenders by round 6, the attack fails.

## Where the Wheel of Time comes in

The genre usually has a handful of magic artifacts that let their holder summon monsters. Here the One Power and the Pattern fill that slot instead:

- **Channelers** (Elayne, Lord Brend, Ba'alzamon, Aes Sedai) can **Weave** once per battle for a big burst of damage. Weaving spends them: they rest the next full season (two if their side lost), still leading on their war rating, and rivals strike while they rest.
- **Questioners** (Asunawa) stop enemy channelers from weaving in any battle they are in.
- **Myrddraal** make the enemy fight at 85%.
- **The White Tower** sends Moiraine, then Lan, then Verin to whoever pays 100 gold, or for free if you hold Tar Valon. Amadicia and the Shadow cannot ask.
- **Ta'veren**: every spring from the second year, whoever holds the Two Rivers gains Perrin, then Mat, then Rand. Ta'veren get better luck rolls. Holding Emond's Field matters.
- **The Shadow** never parleys and never pays. The Blight breeds 12 Trollocs a season per Blight province (22 in winter); Trolloc bands far from the Blight dwindle 8% a season.

## Look and sound

An original 16-bit console style. Nothing is traced or copied from any existing game.

- The map is a 250x175 pixel raster painted from the province layout (smooth-noise borders, a three-shade palette per nation, dithered sea, stamped mountain peaks) and scaled up 4x with nearest-neighbor. Clicks are resolved against the same raster, so what you tap is what you see.
- Lords have 16x16 portraits drawn procedurally in `src/pixel.ts`. Channelers get a sparkle aura, the Myrddraal has no eyes, and Asunawa carries the crook.
- Menus are bevelled blue windows in a pixel font (Press Start 2P for labels, VT323 for text).
- Sound effects are square-wave and 1-bit noise generated with WebAudio (`src/sfx.ts`), with a mute toggle in the header.

## Balance receipts

AI-vs-AI over 12 seeds: every nation and the Shadow won at least once; games end in 13 to 97 seasons, and a few stalemate past 120. Before Trolloc spawning was limited to the Blight, the Shadow won 12 of 12 in about 11 seasons. The AI leaves the player alone for the first two seasons.

## Next, in rough order

1. ~~Let the player choose stances when the AI attacks them~~ (done in #4 and #5: FIGHT, LET CAPTAINS DECIDE, FALL BACK or YIELD).
2. ~~Lord loyalty and defection, plus capturing and recruiting enemy lords on purpose~~ (captives, ransom and envoys swaying lords done in #7, #8, #9; a governor bringing their land waits on lords who govern).
3. Separate food from gold, so winter and sieges bite.
4. Unit types (Trollocs, cavalry, archers, Aiel) with a simple rock-paper-scissors.
5. More of the map: the Borderlands, Arad Doman, Tarabon, Altara, and the Aiel coming over the Spine.
6. Events: the Stone falls, a False Dragon rises, the Seanchan land.
