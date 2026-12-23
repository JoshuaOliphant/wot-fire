# Genre reference: Gemfire's mechanics as a feature target

This is a design reference, not a spec to clone. Westlands Aflame borrows the *genre* (Koei-style seasonal province strategy with a tactical battle layer) and stays an original Wheel of Time design. Nothing here is a request to reuse Gemfire's names, characters, map, art, music, screens, or numbers verbatim. Where a Gemfire number is quoted, it is there to show the *shape* of a mechanic (ratios, cadence, trade-offs), and our own tuning should come from our AI-vs-AI sim.

Researched 2026-12-04 against `main` at `6b356a0`.

## Sources

| Key | Source | Notes |
| --- | --- | --- |
| **[T]** | TIDQ (John Robertson), [Gemfire FAQ/Strategy Guide v2.1](https://www.neoseeker.com/gemfire/faqs/138013-b.html), 2004-2006 | SNES. Most thorough: formulas, stat caps, events, capture rules. Primary source. |
| **[H]** | Greg Hartman (admtanaka), [Gemfire Strategy Guide v1.01](https://gamefaqs.gamespot.com/snes/588352-gemfire/faqs/31840), 2004 (mirror on [Neoseeker](https://www.neoseeker.com/gemfire/faqs/84478-a.html)) | SNES. Stat caps, which commands end the turn, battle AI notes. |
| **[N]** | arnpoly, [Take on the NES Library #88: Gemfire](https://takeontheneslibrary.com/finished/88-gemfire/), 2018 | NES playthrough written with the manual at hand. Turn order, defender's 5-day win, retreat/surrender flow. |
| **[W]** | [Wikipedia: Gemfire](https://en.wikipedia.org/wiki/Gemfire) | Platforms, one-action-per-territory-per-month, win conditions, reception. |

I could not reach a full text of the original instruction manual (the [Scribd copy](https://www.scribd.com/document/426205431/Gemfire-manual) is behind a login). Anything the fan guides disagree on is called out.

**Confidence tags**

- **C** confirmed: stated by a source, cited inline.
- **C1** single source only, or sources disagree (noted).
- **I** inferred: my reading or genre knowledge, not stated by a source. Treat as a guess.

**Status tags** (what Westlands Aflame does today)

- **DONE**: we have an equivalent.
- **PARTIAL**: something similar but thinner, or different in a way that matters.
- **MISSING**: nothing yet.
- **SKIP?**: probably not worth copying; my recommendation, open to argument.

---

## 1. Map and provinces

| Mechanic | Gemfire | Conf. | Westlands Aflame today | Status |
| --- | --- | --- | --- | --- |
| Fixed map of numbered provinces | 30 provinces on one island, same board in every scenario [N][W]. | C | 19 provinces (incl. 2 Blight) on a pixel raster map (`src/data.ts`). | DONE (smaller; design.md already plans Borderlands, Arad Doman, Tarabon, Altara) |
| Adjacency drives everything | Attack, Move Troops, Sabotage, Plunder all need a bordering province [T][W]. | C | `neighbors()` gates march/transfer. | DONE |
| Unclaimed provinces | Several scenarios start with empty provinces; you claim one with Move Troops, no battle [T]. | C | `neutral` provinces exist but you must fight their garrison. | PARTIAL |
| Home province | One per family; Ally and Change Lord only work from Home. Home can move by moving the ruler [T][N]. | C | Capital per nation; envoys only from capital; capital relocates automatically if lost (`checkElimination`). Player cannot choose to move it. | PARTIAL |
| Per-province treasury | Gold, food and troops are stored **per province**, capped at 999 each [T][H]. | C | Gold is one **national** pool (`Faction.gold`). Troops per province, cap 250. | PARTIAL (big design choice, see §11) |
| Remote rule | A province with no lord is run by the ruler from Home at **half** the lord bonus [T]. | C | Heroes add only battle value; governance has no lord at all. | MISSING |

## 2. Turn and calendar structure

| Mechanic | Gemfire | Conf. | Westlands Aflame today | Status |
| --- | --- | --- | --- | --- |
| Monthly turns | One action per province per in-game **month**, starting January Year 1 [N][W]. | C | One action per province per **season**. | PARTIAL (deliberate: seasons keep the game short; keep it) |
| Random province order | Every province gets one turn a month in **random order**; families interleave [N]. | C | Shuffled `turnQueue` each season, interleaved, with live feed (`src/turns.ts`). | DONE |
| Free actions vs turn-ending actions | View, Change Lord, Entrust, Trade and Transport do **not** end the turn; Attack, Recruit, Move, Hire, Develop, Give Food, diplomacy, Search do [T][H][N]. Sources disagree on Transport ([N] says free, [T] lists it with the domestic commands without saying) and on Search ([T] says it ends the turn, [N] says the info commands are free but Search costs 5 gold). | C1 | Every order ends the province's turn. | MISSING |
| Harvest month | Gold and food taxes land once a year in **September** [T][H]. | C | Income every season, Autumn x2, Winter x0.5. | PARTIAL (ours is smoother; fine) |
| Quarterly upkeep | Hired 5th units are paid every three months [T][N]. | C | Winter troop upkeep only. | PARTIAL |
| Seasonal disasters | Fixed-month regional disasters (see §8) [T]. | C | None. | MISSING |
| Aging | Characters age; stats rise yearly until 60, decline after, death around 75 [T]. Games take 7-10 in-game years [T]. | C1 | No ages. | SKIP? (our games last ~15-25 seasons; aging would rarely fire) |
| Entrust | Hand a province to the AI so it stops asking for orders; cancel any time [T][H][N]. | C | Not available. | MISSING (cheap, good for phone play late game) |

## 3. Province commands

Gemfire groups 16 commands into four menus of four [N]. Grouped below by intent.

### Military

| Command | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Attack | Pick troops, **food to carry**, and a 5th unit. Deployment cost is about `troops/8 + 10` gold [T] ("roughly 22 gold per 100" [H]). Ruler/vassal leading the attack moves into the conquered province [T]. | C | March: pick troops and one lord; no cost, no food. Lord moves in on a win. | PARTIAL |
| Recruit | 2 gold per soldier, any amount, up to 999 [T][H]. [H] says no side effects. | C | Fixed 30g for ~25 men scaled by loyalty, costs 3 loyalty. | DONE (our loyalty cost is a nice original twist) |
| Move Troops | Move troops **plus gold, food and hired 5th units** to a bordering owned province; also claims empty provinces [T][N]. | C | `transfer` moves troops and one lord. | PARTIAL |
| Hire / dismiss mercenary | Hire a 5th unit from a per-province offer list; upkeep each quarter equals the hiring price; unpaid units desert [T][N]. | C | None. | MISSING |

### Domestic

| Command | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Develop (two tracks) | 10 gold raises **Cultivation** (food yield) or **Protection** (disaster resistance) by 2-5, scaled by the lord's Domestic stat. Caps 200 [T][H]. Steady development also makes good events more likely [T][H]. | C | Develop (+1 wealth, +5 loyalty) and Fortify (+1 walls, max 3) are separate orders. No lord-stat scaling. | PARTIAL |
| Trade | Buy or sell food at a rate that changes month to month (roughly 2:1, 1:1, 1:2). Does not end the turn. Called "the most easily abused command" [T][N]. | C | No food, no market. | MISSING |
| Give Food | Spend 20/50/80/100 food to raise loyalty; gain scales with the lord's Charm (up to ~3x a lordless province) [T]. | C | Feast: 20 gold, +20 loyalty, no stat scaling. | PARTIAL |
| Transport | Send or receive gold and food between **any** two owned provinces, even disconnected ones [T][N]. | C | Not needed while gold is national. | SKIP? unless we go per-province (§11) |

### Diplomatic

| Command | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Ally | Non-aggression pact, Home only, one ally at a time; success tracks relative strength/Fame; AI breaks pacts at will; the tyrant family never allies [T][N]. | C | Truce: capital only, one year, optional gold gift, strength ratio check; the Shadow never parleys. | DONE (ours expires instead of being broken; consider AI betrayal) |
| Defection | Persuade an enemy vassal to switch sides. If they govern a province, the province, gold and troops come too. Depends mostly on the target's stats plus your Fame; heirs are hardest [T][N]. | C | ENVOYS can SWAY any enemy lord at the capital's order for 50 gold. Chance 35% shifted by relative strength (our Fame stand-in) and down 3% per war point, 5 to 60%. The lord comes alone; governors don't bring land yet (that needs lords who govern: section 11 item 3, build order item 4). Rulers, ta'veren, Shadow lords and the lords of a truce partner can't be swayed. | PARTIAL (#9) |
| Surrender demand | Ask a whole family to submit; almost only works at the very end [T][N]. | C | None. | MISSING (low priority, nice endgame time-saver) |
| Sabotage | Hit a neighbor: lose 1/5 of troops, loyalty or protection. Success mainly depends on the target lord's **low** Domestic [T]. [N] says it also damages the target's reputation. | C | None. | MISSING |
| Plunder | Steal 1/5 of a neighbor's gold **and** food; repeatable once it works [T][N]. | C | None. | MISSING |

### Information and court

| Command | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| View | Inspect any province, any lord, a family's land list, your own 5th units. Free [T][N]. | C | Province panel and lord picker. No rival roster view. | PARTIAL |
| Change Lord | From Home, appoint/replace/swap governors; ousted lords return to the unassigned pool [T][N]. | C | Lords sit in provinces but do not govern. | MISSING |
| Search | Pay ~5 gold to scout a foreign province's 5th unit; sometimes finds a stat-boosting item (+25 to +40 to one stat) [T][H][N]. | C | None. | MISSING (good WoT hook: angreal, ter'angreal, old texts) |
| Advisor | Pick an advisor at start who gives (bad) hints; purely flavor [T][H]. | C | None. | SKIP? (or a Moiraine/Thom-style hint line) |

## 4. Economy

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Two currencies | **Gold** buys troops, development, mercenaries, deployment. **Food** feeds armies in battle, raises loyalty, pays ransoms, trades for gold [T][H]. | C | Gold only. | MISSING (design.md #3) |
| Food yield | Annual food = f(Cultivation, Loyalty). Zero loyalty means no food [T]. | C | n/a | MISSING |
| Gold yield | Annual gold tax = f(Loyalty) [T]; [H] says "economy and loyalty". | C | `wealth * (0.5 + loyalty/200) * season mult`. | DONE |
| Loyalty | 0-100 [H]. Drops to **zero** on conquest; slowly decays; raised by Give Food and good events [T]. | C | 0-100; conquest sets 40; drifts toward 60; feast/develop raise it. | DONE (gentler than Gemfire; ours is fine) |
| Protection | Reduces frequency and severity of bad events; falls in war [T][H]. [N] claims it also helps defense in battle; [T] could not confirm any battle effect. | C1 | Walls (0-3) cut attacker damage. No disaster resistance. | PARTIAL |
| War damages land | Battles lower Cultivation and Protection in the province [T][H]. | C | Conquest drops walls by 1. | PARTIAL |
| Caps | 999 gold/food/troops per province; 200 Cultivation/Protection; 100 loyalty [T][H]. | C | 250 troops, wealth 15, walls 3. | DONE (our own scale) |

## 5. Lords, vassals and stats

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Three personal stats | **Charm** (Give Food, maybe diplomacy), **Domestic** (Develop yield, resist Sabotage/Plunder), **Military** (battle damage dealt and taken) [T]. [N] also ties Charm to alliances and recruiting. | C | `war` (battle) and `power` (Weave). | PARTIAL |
| Ruler-only Fame | Grows with conquests and battle wins, falls with losses; makes Ally, Defection and Surrender more likely [T]. [N] ties it to secret missions too. | C | `strength()` stands in for it in truces. | PARTIAL |
| Stat growth | Only through good events, Search items, and age; releasing a captive lowers their Military [T]. | C | Static. | MISSING |
| Heirs and succession | Blood relatives are heirs. If the ruler is banished or dies, an heir takes over; with no heirs the family **dissolves**, its governors become new independent families, remote provinces go unclaimed, and its gems pass to whoever banished the ruler [T]. | C | Losing all provinces kills a nation; heroes go neutral. No succession. | MISSING |

## 6. Summoned champions ("5th units")

Gemfire's signature system: each army is four regular units plus one optional **fifth unit** [T][N][W].

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Gem guardians | Six collectible wizards plus one stronger dragon held by the tyrant. Strength 110-160, move 2-3, four range shapes [T]. Owning one lets any of your provinces field it [T]. | C | Channelers Weave once per battle (power*4+8 burst). | PARTIAL (deliberately re-themed; see §12) |
| Cooldown | A guardian rests **3 months** after a battle, **5** if it lost [T][H][N]. Core strategy: strike a rival right after it spent its guardian [T][H]. | C | A lord who Wove sits out the next full season (two if their side lost); the card shows RESTING and the AI strikes provinces whose channeler rests. | DONE (#6) |
| Attrition | Guardians lose a flat ~10% strength per attack, never die, and flee when low [T][H][N]. | C | Single burst. | PARTIAL |
| Capture by conquest | Eliminating a family transfers its guardians to you; the win condition doubles as "collect them all" [T][N]. | C | Captured lords may be recruited (#7); a fallen nation's captives stay captive and are easier to win. | PARTIAL |
| Hired mercenaries | ~16 types; cost 20-60 gold, strength 100-180, some fly over fences/rivers/trees, some ranged. Bound to one province, moved with Move Troops, quarterly upkeep, desert if unpaid; human mercenaries sometimes desert anyway; some monsters **rampage** and wreck the province [T][H]. Hired units also eat battle food [T]. | C | None. | MISSING (WoT: Ogier stonemasons, Aiel septs, Whitecloak free companies, Tinker caravans as non-combat) |
| Free event champion | A strong one-battle unit that volunteers after steady development; no upkeep, never deserts, gone after one fight [T][H]. | C | Ta'veren arrive from the Two Rivers each spring. | PARTIAL (ours are permanent heroes) |

## 7. Battle

### Flow

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Defender's choice | When attacked: **Fight, Retreat, or Surrender** before the battle [T][N]. Retreat moves the lord and troops to a neighbor or Home, may get the lord captured [T][N]. | C | When an AI army marches on the player, the turn stops: FIGHT (player picks the defender's stance each round), LET CAPTAINS DECIDE, FALL BACK (nine tenths of the garrison and every lord to a neighbor of yours) or YIELD. | DONE (#4, #5) |
| Tactical map | 10x8 grid; attacker starts left, defender right; layout depends on the region [T][N]. | C | Abstract 6-round stance duel. | MISSING (biggest gap; also biggest build) |
| Four regular units | Troops split evenly into **1 cavalry, 2 infantry, 1 archer**; remainder to cavalry [T][H][N]. | C | One troop number per side. | MISSING (design.md #4) |
| Movement and range | Cavalry move 3, others 2. Melee hits adjacent; archers hit exactly 2 squares away in a line, over obstacles, and take no counter-damage [T][H]. | C | n/a | MISSING |
| Facing | Units face the way they moved. **Front < flank < rear** for damage dealt, and the reverse for counter-damage taken. Diagonal attacks resolve to the horizontal facing [T][N]. | C | n/a | MISSING |
| Fences | Infantry build fences that block non-fliers; anyone can try to break them; success scales with unit size [T][H]. [T] says only knights build; [N] says archers and infantry. | C1 | Walls as a flat damage modifier. | PARTIAL |
| Flag | Each side has a base square; the defender's is behind walls or fences. Stepping on the enemy flag wins instantly [T][N][W]. | C | n/a | MISSING |
| Days and food | Each side gets 4 turns per day (dawn, noon, dusk, night). Food per day = `(troops + hired 5th)/10 + 1` [T]. Running out of food loses [T][W]. | C | 6 rounds max. | PARTIAL |
| Defender time win | Defender wins by holding out **5 days** [N]. [H] notes AI battles rarely pass 5 days. | C1 | Defender wins after 6 rounds. | DONE (same idea) |
| Victory conditions | Destroy all units, take the flag, starve them, or they retreat [T][N][W]. | C | Destroy or rout, or time out. | PARTIAL |
| Mid-battle retreat | Retreat any time; little saved by doing it late [T]. | C | Retreat stance. | DONE |
| Commander stat | Military stat strongly scales damage dealt and taken; a big gap can make frontal attacks backfire [T]. | C | `war` scales damage by 6% per point. | DONE |
| Auto battle | Optional AI control of your battle; guides call it terrible [T][H]. | C | AI resolves every non-player battle. | DONE |
| Terrain effects | Battlefields vary by region with trees and rivers that block non-fliers [T]. Specific movement costs or defense bonuses per terrain are **not documented** in any source I found. | C1 / I | None. | MISSING |

### After the battle: captives

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Capture chance | The losing commander may be captured; near-certain if they had nowhere to retreat; always when a family's last province falls [T]. | C | A defending lord with nowhere to fall back is taken captive to the victor's capital (the Shadow exiles instead). | DONE (#7) |
| Ransom | For a vassal, the loser's family is offered ransom in gold or (pricier) food; paid ransom goes to the winning province [T][H][N]. | C | Each season the captive's nation is offered them for 40 + 10 x war gold: an AI nation pays when it holds the price plus 50, the player gets PAY / REFUSE in the season report; four unpaid seasons and the lord goes home (exile if their nation fell). | DONE (#8) |
| Recruit / Release / Banish | If unpaid (or a ruler): **Recruit** (much likelier than Defection; recruiting a ruler takes their whole family), **Release** (lowers their Military), **Banish** (gone forever, triggers succession) [T][H][N]. | C | The player picks RECRUIT (chance shown, falls with war, rises once their nation has fallen), RANSOM, RELEASE (war -1) or EXILE; AI captors try to recruit once, else hold for ransom. | DONE (#7) |

## 8. Events

Good events become more frequent when you Develop and Give Food regularly; Protection reduces bad ones [T][H]. Events that hit the "lord" of a remotely ruled province hit the ruler instead, which guides exploit to max out the ruler [T][H].

| Event shape | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Small resource windfalls/losses | +/- gold, food or troops in one province [T][H]. | C | None. | MISSING |
| Stat blessings | A lord gains Domestic+Military or Charm [T][H]. | C | None. | MISSING |
| Land blessings/curses | +/- Cultivation, Loyalty or Protection [T][H]. | C | None. | MISSING |
| Mercenary rampage | A hired monster wrecks loyalty, cultivation and protection [T]. | C | None. | MISSING (needs §6 first) |
| Volunteer champion | See §6 [T]. | C | Ta'veren spawn. | PARTIAL |
| Regional disasters on a fixed calendar | Snow hits the north in December, floods the east in June, fire the west in September, earthquake the southwest in March; all damage the slow stats [T]. | C | None. | MISSING (WoT: Blight winter, Dragonmount quakes, Erinin floods, a Dark One's drought) |
| Plague | Can hit any province every quarter; lowers troops and loyalty [T][H][N]. | C | None. | MISSING |
| Provincial revolt | **Not documented** for Gemfire in any source here. Low loyalty cuts taxes and food instead [T]. | C (absence) | Provinces under 15 loyalty break away. | DONE (ours goes beyond the reference; keep) |
| Scripted story events | Only the scenario intros and the ending; no mid-game story beats found [T][N]. | C1 | None; design.md lists Stone falls, False Dragon, Seanchan. | MISSING (original content, our call) |

## 9. Scenarios, setup and modes

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Multiple scenarios | Four scenarios on one map, each a later point in the same war; the tyrant shrinks and the rebels grow from one to the next [T][H][N][W]. | C | One start (998 NE). | MISSING (WoT: 998 NE, Tear falls 999, Seanchan landing, Last Battle approach) |
| Pick a faction | Four playable families per scenario, 16 combinations; difficulty comes from the start, not a setting [T]. | C | Pick any of five nations; Shadow not playable. | DONE |
| Unplayable antagonist | The tyrant family is never playable [T]. | C | Shadow not playable. | DONE |
| Hot-seat multiplayer | Two (or more) humans; a quitting human can hand off to the AI and the game keeps going as a demo [T][N][W]. Exact player count not confirmed here. | C1 | Single player. | MISSING (low priority on phone) |
| Watch the AI play | Quit and let the computer finish the game [T][N]. | C | AI-vs-AI exists in tests only. | PARTIAL |
| Save/load | Two in-game save slots [T]. | C | One autosave in localStorage, resumes mid-season. | DONE |

## 10. Victory, defeat and AI

| Mechanic | Gemfire | Conf. | Ours | Status |
| --- | --- | --- | --- | --- |
| Win | Rule all 30 provinces (and so hold every gem) [N][W][T]. | C | Hold all five national capitals or 14 of 19 provinces. | DONE (a softer target suits shorter sessions) |
| Lose | Your family dissolves: ruler banished or dead with no heirs [T]. | C | Lose every province. | PARTIAL |
| Strategic AI | Weak overall [T][H]; allies are broken on a whim [T]; rarely uses Sabotage [T]; almost never banishes captives [T]; spends its guardian, leaving a window [T][H]. | C | Attack-the-softest-neighbor, push to front, feast/fortify/recruit/develop; grace period of two seasons; Tower petitions. | DONE (ours is arguably better) |
| Battle AI | Charges your flag regardless of exposure [H]; retreats when about to be wiped out, but not if its own flag is threatened; turtles when outnumbered or when it can starve you [T]. | C | Stance picker: weave if possible, retreat at half strength, charge at 1.3x. | DONE for the abstract model |

---

## 11. Biggest structural differences

1. **Province-level vs national economy.** Gemfire keeps gold and food *in each province* and spends a lot of player attention moving it around (Move Troops, Transport). We pool gold nationally. Pooling is better for a phone game and I would keep it, but it means Plunder/Sabotage/Transport need re-shaping (target the nation's purse or a province's stores) rather than a literal port. **I**
2. **Months vs seasons.** Gemfire's monthly cadence plus 3-month guardian cooldown and quarterly upkeep line up. If we add champion cooldowns, express them in seasons (rest 1 season after a battle, 2 if beaten). **I**
3. **Lords govern.** In Gemfire a lord's Domestic and Charm stats are the main reason to care who sits where. Our heroes only fight. Giving lords a governing stat is the hinge for Develop scaling, Change Lord, Defection and Sabotage resistance all at once. **I**
4. **Tactical battle layer.** Half of Gemfire's play time is the 10x8 grid. Our stance duel is the right cost for now; a grid is a whole project and should be its own thread with a throwaway prototype first. **I**

## 12. WoT re-theme notes (original, not from Gemfire)

These are our own mappings so the borrowed mechanics stay WoT-flavored:

- **Collectible guardians → bonded channelers and artifacts.** Weave, with a rest after drawing so deeply (#6). Fatigue per use would map onto saidar/saidin limits too.
- **Hired 5th units → hired companies.** Aiel septs (no fences stop them? or fast), Ogier (fortify bonus), Seanchan damane (late scenario), Whitecloak free companies, Band-style mercenaries. Trollocs are the Shadow's.
- **Search items → angreal and ter'angreal**, rare, boosting Power or War.
- **Regional disasters → the Dark One's touch**: endless summer drought, Blight winters in the Borderlands, Erinin floods.
- **Ransom → Tower/Whitecloak politics**: a captured Aes Sedai can't be held by Amadicia without consequences.

## 13. Suggested build order (by value per effort)

1. ~~Player chooses to **Fight / Retreat / Surrender** when attacked~~ (done: #4, #5).
2. ~~**Champion cooldown** across battles~~ (done: #6).
3. **Captives: Ransom / Recruit / Release / Exile** (captives and ransom done: #7, #8) plus **Defection** from the capital (design.md #2; lord-only sway done: #9).
4. **Lord governing stat** + **Change Lord**; Develop and Feast scale with it.
5. **Food** as a second resource with a harvest, a market, and army rations (design.md #3).
6. **Events**: seasonal regional disasters, plague, small windfalls; good-event odds rise with development.
7. **Hired companies** with upkeep and desertion.
8. **Plunder / Sabotage** against neighbors.
9. **Entrust** and free actions (view, reassign) that don't end the turn.
10. **Scenarios** (later start dates).
11. **Tactical grid battles** with unit types, facing, fences and a flag: separate thread, prototype first.
