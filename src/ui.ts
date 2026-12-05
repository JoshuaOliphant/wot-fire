import { aiProvinceTurn, attackText, finishSeason, nextActor, type TurnEvent } from './ai';
import { FACTIONS, newGame } from './data';
import { RAMPS, RW, SCALE, buildGrid, paintMap, portrait, soldier, type MapGrid } from './pixel';
import {
  COSTS,
  FALL_BACK_SHARE,
  canAct,
  canChannel,
  canWeave,
  captivesAt,
  dateLabel,
  defendWithCaptains,
  develop,
  exileCaptive,
  fallBack,
  fallBackGain,
  fallBackTargets,
  feast,
  finishDefense,
  fortify,
  heroesAt,
  holdForRansom,
  homeNation,
  isBattle,
  isResting,
  isHostile,
  neighbors,
  ownerName,
  petitionTower,
  payRansom,
  playRound,
  playerLost,
  proposeTruce,
  provincesOf,
  ransomPrice,
  recruit,
  recruitCaptive,
  recruitChance,
  refuseRansom,
  releaseCaptive,
  resolveBattle,
  season,
  seasonLabel,
  startMarch,
  strength,
  swayChance,
  swayLord,
  truceLeft,
  yieldProvince,
  type ActionResult,
} from './rules';
import { isMuted, play, toggleMute } from './sfx';
import type { BattleState, FactionId, GameState, Hero, Owner, Province, Side, Stance } from './types';

const SAVE_KEY = 'westlands-aflame-save-v1';
const W = 1000;
const H = 700;
const RULERS: Record<FactionId, string> = {
  andor: 'morgase',
  cairhien: 'galldrian',
  tear: 'sunamon',
  illian: 'brend',
  amadicia: 'niall',
  shadow: 'baalzamon',
};

let s: GameState | null = null;
let grid: MapGrid | null = null;
let selected: string | null = null;
let marching = false;
let battle: BattleState | null = null;
let battleFx = '';
let toast = '';
let centerOn: string | null = null;
/** Province whose turn it is right now. */
let actor: string | null = null;
/** What the last AI province did, shown in the feed window. */
let feed: TurnEvent | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let seasonStart = 0;
let hitsThisSeason = 0;
let fast = (() => {
  try {
    return localStorage.getItem('westlands-aflame-fast') === '1';
  } catch {
    return false;
  }
})();
let root: HTMLElement;

// ---------- persistence ----------

function save() {
  try {
    if (s) localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
}
function loadSave(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? (JSON.parse(raw) as GameState) : null;
  } catch {
    return null;
  }
}
function clearSave() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    /* ignore */
  }
}

// ---------- helpers ----------

const base = (o: Owner) => RAMPS[o][1];
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const crest = (o: Owner) => `<span class="crest" style="--c1:${RAMPS[o][0]};--c2:${RAMPS[o][1]};--c3:${RAMPS[o][2]}"></span>`;

function traitLabel(t: Hero['traits'][number]): string {
  return { taveren: "TA'VEREN", fear: 'FEAR', questioner: 'QUESTIONER', warder: 'WARDER', blademaster: 'BLADEMASTER' }[t];
}

/** "RESTING · WEAVES WINTER 998" for a channeler resting after a Weave, else ''. */
function restLabel(state: GameState, h: Hero): string {
  return isResting(state, h) ? `RESTING · WEAVES ${seasonLabel(h.restUntil!).toUpperCase()}` : '';
}

function heroCard(state: GameState, h: Hero): string {
  const rest = restLabel(state, h);
  return `<li class="hero">
    <img class="portrait" src="${portrait(h)}" alt="">
    <div><b>${esc(h.name)}</b><div class="muted">${esc(h.title)}</div>
    <div class="hstats"><span>WAR ${h.war}</span>${h.power >= 5 ? `<span class="pw">POWER ${h.power}</span>` : ''}${h.traits
      .map((t) => `<span class="trait">${traitLabel(t)}</span>`)
      .join('')}${rest ? `<span class="rest">${rest}</span>` : ''}</div></div></li>`;
}

function flash(r: ActionResult | { ok: boolean; reason?: string }) {
  if (!r.ok && 'reason' in r && r.reason) {
    toast = r.reason;
    play('error');
  } else {
    play('confirm');
  }
}

// ---------- map ----------

function mapSvg(state: GameState): string {
  const nbs = marching && actor ? neighbors(actor) : [];
  const raster = paintMap(state, grid!, {
    selected,
    enemyTargets: new Set([...nbs.filter((n) => state.provinces[n].owner !== state.player), ...(feed?.target && feed.kind === 'attack' ? [feed.target] : [])]),
    friendTargets: new Set(nbs.filter((n) => state.provinces[n].owner === state.player)),
    acted: new Set(provincesOf(state, state.player).filter((p) => p.acted).map((p) => p.id)),
  });

  const labels = Object.values(state.provinces)
    .map((p) => {
      const heroes = heroesAt(state, p.id);
      const isCap = Object.values(state.factions).some((f) => f.alive && f.capital === p.id && f.id === p.owner);
      const pips = heroes
        .map((h, i) => `<rect x="${p.x + 20 + i * 9}" y="${p.y + 2}" width="7" height="7" class="${canChannel(state, h) ? 'pip-ch' : 'pip'}"/>`)
        .join('');
      const ready = p.owner === state.player && !p.acted && !state.winner;
      const w = String(p.troops).length * 9 + 12;
      return `<g class="label">
        <text x="${p.x}" y="${p.y - 14}" class="pname">${esc(p.name.toUpperCase())}</text>
        ${isCap ? crown(p.x - (p.name.length * 9) / 2 - 15, p.y - 25) : ''}
        ${ready ? `<path d="M${p.x - 6} ${p.y - 36} h12 l-6 7 z" class="ready"/>` : ''}
        <rect x="${p.x - w / 2}" y="${p.y - 6}" width="${w}" height="18" class="badge" style="--fill:${base(p.owner)}"/>
        <text x="${p.x}" y="${p.y + 8}" class="troops">${p.troops}</text>
        ${pips}
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="map" role="img" aria-label="Map of the Westlands">
    <image href="${raster}" width="${W}" height="${H}" preserveAspectRatio="none" class="raster"/>
    ${labels}
    <text x="34" y="420" class="sea-label" transform="rotate(-90 34 420)">ARYTH OCEAN</text>
    <text x="560" y="684" class="sea-label">SEA OF STORMS</text>
    <text x="962" y="330" class="sea-label" transform="rotate(90 962 330)">SPINE OF THE WORLD</text>
  </svg>`;
}

/** A little pixel crown marking a capital. */
function crown(x: number, y: number): string {
  return `<path d="M${x} ${y + 3} h2 v2 h2 v-3 h2 v3 h2 v-2 h2 v-1 h2 v7 h-12 z" class="crown"/>`;
}

/** Map a click on the map to the province under it, using the same raster the player sees. */
function provinceAt(e: MouseEvent): string | null {
  const svg = root.querySelector<SVGSVGElement>('svg.map');
  if (!svg || !grid) return null;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
  const px = Math.floor(pt.x / SCALE);
  const py = Math.floor(pt.y / SCALE);
  if (px < 0 || py < 0 || px >= RW || py * SCALE >= H) return null;
  const site = grid.sites[grid.cell[py * RW + px]];
  return site.kind === 'province' ? site.id : null;
}

// ---------- side panel ----------

function provincePanel(state: GameState): string {
  if (!selected) {
    return `<div class="win panel"><p>Tap a province. Each of yours takes one order per season. A blinking arrow marks the ones still waiting. Drag to pan the map.</p></div>`;
  }
  const p = state.provinces[selected];
  const mine = p.owner === state.player;
  const heroes = heroesAt(state, p.id);
  const truce = p.owner !== 'neutral' && !mine ? truceLeft(state, state.player, p.owner) : 0;
  return `<div class="win panel">
    <h2>${crest(p.owner)}${esc(p.name)}</h2>
    <p class="muted owner">${ownerName(state, p.owner)}${truce ? ` · TRUCE ${truce}` : ''}${p.acted && mine ? ' · DONE' : ''}</p>
    ${mine ? actionButtons(state, p) : ''}
    <dl class="stats">
      <div><dt>MEN</dt><dd>${p.troops}</dd></div>
      <div><dt>GOLD</dt><dd>${p.wealth}</dd></div>
      <div><dt>WALL</dt><dd>${'■'.repeat(p.defense)}${'□'.repeat(3 - p.defense)}</dd></div>
      <div><dt>LOYAL</dt><dd>${p.loyalty}</dd></div>
    </dl>
    ${heroes.length ? `<ul class="heroes">${heroes.map((h) => heroCard(state, h)).join('')}</ul>` : '<p class="muted nolords">No lords here.</p>'}
    ${held(state, p.id)}
    ${mine && state.factions[state.player].capital === p.id ? ransomRows(state) : ''}
  </div>`;
}

/** "Held: Galldrian (Cairhien), ..." for the captives kept in a province. */
function held(state: GameState, provinceId: string): string {
  const cs = captivesAt(state, provinceId);
  if (!cs.length) return '';
  return `<p class="held"><span class="muted">HELD:</span> ${cs
    .map((h) => `${esc(h.name)} <span class="muted">(${h.owner === 'neutral' ? 'no nation' : esc(state.factions[h.owner].name)}${h.ransomSeasons !== undefined ? ', ransom' : ''})</span>`)
    .join(', ')}</p>`;
}

function actionButtons(state: GameState, p: Province): string {
  if (marching) {
    return `<div class="actions"><p class="hint">Choose a neighbor: red to attack, gold to move.</p>
      <button data-act="cancel">CANCEL</button></div>`;
  }
  if (p.id !== actor) {
    return p.acted
      ? '<p class="muted">This province has had its turn this season.</p>'
      : '<p class="muted">Waiting for its turn this season.</p>';
  }
  const can = canAct(state, p.id, state.player);
  const gold = state.factions[state.player].gold;
  const btn = (act: string, label: string, cost: number, effect: string, extra = '') =>
    `<button class="opt" data-act="${act}" ${!can || gold < cost ? 'disabled' : ''} ${extra}>${label}<small>${cost ? `<span class="coin sm"></span>${cost} · ` : ''}${effect}</small></button>`;
  const isCap = state.factions[state.player].capital === p.id;
  return `<div class="actions">
    ${btn('march', 'MARCH', 0, 'move or attack', p.troops < 1 && !heroesAt(state, p.id).length ? 'disabled' : '')}
    ${btn('recruit', 'RECRUIT', COSTS.recruit, '+25 men')}
    ${btn('develop', 'DEVELOP', COSTS.develop, '+1 income')}
    ${btn('fortify', 'FORTIFY', COSTS.fortify, '+1 wall')}
    ${btn('feast', 'FEAST', COSTS.feast, '+20 loyalty')}
    ${isCap ? btn('diplomacy', 'ENVOYS', 0, 'truce, sway, Tower') : ''}
    ${btn('pass', 'PASS', 0, 'do nothing')}
  </div>
  <p class="fine-print">Numbers next to the coin are the gold cost.</p>`;
}

function header(state: GameState): string {
  const f = state.factions[state.player];
  const left = state.turnQueue?.length ?? 0;
  return `<header class="win top">
    <div class="who">${crest(f.id)}<b>${f.name.toUpperCase()}</b></div>
    <div class="date">${season(state).toUpperCase()} ${state.year}</div>
    <div class="gold"><span class="coin"></span>${f.gold}</div>
    <div class="muted wide">${provincesOf(state, state.player).length} LANDS · ${strength(state, state.player)} MEN</div>
    <button class="icon" data-act="mute" aria-label="${isMuted() ? 'Turn sound on' : 'Turn sound off'}">${isMuted() ? '♪̸' : '♪'}</button>
    <button class="icon" data-act="speed" aria-label="${fast ? 'Normal speed' : 'Fast forward'}">${fast ? '\u25B6\u25B6' : '\u25B6'}</button>
    <div class="muted turns">${left} TURNS LEFT</div>
  </header>`;
}

function logPanel(state: GameState): string {
  return `<div class="win log"><h3>CHRONICLE</h3><ol>${state.log
    .slice(-14)
    .reverse()
    .map((l) => `<li>${esc(l)}</li>`)
    .join('')}</ol></div>`;
}

// ---------- modals ----------

let modal = '';

function marchModal(state: GameState, from: string, to: string) {
  const a = state.provinces[from];
  const b = state.provinces[to];
  const friendly = b.owner === state.player;
  const heroes = heroesAt(state, from);
  const defenders = heroesAt(state, to);
  const def = friendly
    ? ''
    : `<p>${crest(b.owner)}${ownerName(state, b.owner)} holds it with <b>${b.troops}</b> men behind walls ${b.defense}/3${defenders.length ? `, led by ${defenders.map((h) => esc(h.name)).join(', ')}` : ''}.</p>`;
  modal = `<div class="win modal"><h2>${friendly ? 'MOVE TO' : 'ATTACK'} ${esc(b.name.toUpperCase())}</h2>
    ${def}
    <label for="send">MEN TO SEND <b id="sendv">${a.troops}</b></label>
    <input type="range" id="send" min="0" max="${a.troops}" value="${a.troops}">
    <div class="label">COMMANDER</div>
    <div class="pick">
      <label class="pickopt"><input type="radio" name="hero" value="" ${heroes.length ? '' : 'checked'}><span>NONE</span></label>
      ${heroes
        .map(
          (h, i) =>
            `<label class="pickopt"><input type="radio" name="hero" value="${h.id}" ${i === 0 ? 'checked' : ''}><img class="portrait sm" src="${portrait(h)}" alt=""><span>${esc(h.name)}<small>WAR ${h.war}${h.power >= 5 ? ` · POWER ${h.power}` : ''}${isResting(state, h) ? ` · ${restLabel(state, h)}` : ''}</small></span></label>`,
        )
        .join('')}
    </div>
    <div class="row"><button data-act="close">BACK</button>
    <button class="primary" data-act="confirm-march" data-from="${from}" data-to="${to}">${friendly ? 'MOVE' : 'ATTACK'}</button></div></div>`;
}

function diplomacyModal(state: GameState) {
  const rivals = (Object.keys(state.factions) as FactionId[]).filter((f) => f !== state.player && state.factions[f].alive);
  const tv = state.provinces.tarValon.owner;
  const towerLeft = ['moiraine', 'lan', 'verin'].filter((id) => state.heroes[id].owner === 'neutral' && !state.heroes[id].location).length;
  modal = `<div class="win modal"><h2>ENVOYS</h2>
    <p class="muted">Sending envoys uses your capital's order this season.</p>
    <table class="dip">${rivals
      .map((f) => {
        const t = truceLeft(state, state.player, f);
        const fac = state.factions[f];
        const status = f === 'shadow' ? 'NEVER' : t ? `TRUCE ${t}` : 'WAR';
        return `<tr><td>${crest(f)}${fac.name}</td><td class="muted">${strength(state, f)}</td><td>${status}</td>
        <td>${f === 'shadow' || t ? '' : `<button data-act="truce" data-f="${f}" data-gift="0">ASK</button><button data-act="truce" data-f="${f}" data-gift="60">+60G</button>`}</td></tr>`;
      })
      .join('')}</table>
    ${swaySection(state)}
    <h3>THE WHITE TOWER</h3>
    <p class="muted">${tv === 'neutral' ? `For ${COSTS.petition} gold, the Amyrlin may send an Aes Sedai (or a Warder) to your court.` : tv === state.player ? 'You hold Tar Valon. The Tower sends aid freely.' : 'Tar Valon is held by another power.'} ${towerLeft} left.</p>
    <div class="row"><button data-act="close">BACK</button><button class="primary" data-act="tower" ${towerLeft ? '' : 'disabled'}>PETITION</button></div></div>`;
}

/** Enemy lords the player's envoys could win over, with the chance for each. */
function swaySection(state: GameState): string {
  const gold = state.factions[state.player].gold;
  const rows = Object.values(state.heroes)
    .map((h) => ({ h, chance: swayChance(state, state.player, h.id) }))
    .filter(({ chance }) => chance > 0)
    .sort((a, b) => b.chance - a.chance);
  if (!rows.length) return '';
  return `<h3>SWAY A LORD</h3>
    <p class="muted">For ${COSTS.sway} gold, envoys may win a lord to your court. They come alone; their land stays where it is.</p>
    <table class="dip">${rows
      .map(
        ({ h, chance }) => `<tr><td><img class="portrait sm" src="${portrait(h)}" alt=""></td>
        <td>${esc(h.name)}<div class="muted">${crest(h.owner)}${ownerName(state, h.owner)} · WAR ${h.war}</div></td>
        <td>${Math.round(chance * 100)}%</td>
        <td><button data-act="sway" data-id="${h.id}" ${gold < COSTS.sway ? 'disabled' : ''}>SWAY</button></td></tr>`,
      )
      .join('')}</table>`;
}

function army(owner: Owner, troops: number, facingLeft: boolean): string {
  const n = Math.min(30, Math.ceil(troops / 6));
  const src = soldier(owner, facingLeft);
  return Array.from({ length: n }, () => `<img src="${src}" alt="">`).join('');
}

function armySide(state: GameState, a: BattleState['attacker'], label: string, left: boolean): string {
  const h = a.heroId ? state.heroes[a.heroId] : null;
  return `<div class="side">
    <div class="who">${h ? `<img class="portrait sm" src="${portrait(h)}" alt="">` : ''}<div><div class="muted">${label}</div>${crest(a.owner)}${ownerName(state, a.owner)}<div class="muted">${h ? esc(h.name) : 'NO COMMANDER'}${a.defense ? ` · WALLS ${a.defense}` : ''}</div>${h && isResting(state, h) ? `<div class="rest">RESTING · ${seasonLabel(h.restUntil!).toUpperCase()}</div>` : ''}</div></div>
    <div class="big">${a.troops}</div>
    <div class="troop-grid ${left ? 'right' : ''}">${army(a.owner, a.troops, left)}</div>
  </div>`;
}

const playerSideOf = (state: GameState, b: BattleState): Side => (b.attacker.owner === state.player ? 'attacker' : 'defender');

/** Whether the player came out of a finished battle on top. */
const playerWon = (state: GameState, b: BattleState) => (b.result === 'attacker') === (playerSideOf(state, b) === 'attacker');

function battleResultText(state: GameState, b: BattleState): string {
  const name = esc(state.provinces[b.to].name.toUpperCase());
  if (playerSideOf(state, b) === 'attacker') {
    return b.result === 'attacker' ? `VICTORY! ${name} IS YOURS.` : b.result === 'retreat' ? 'YOU FALL BACK TO REGROUP.' : 'THE ATTACK IS BROKEN.';
  }
  return b.result === 'attacker' ? `DEFEAT. ${name} IS LOST.` : b.result === 'retreat' ? `THE ENEMY FALLS BACK. ${name} HOLDS.` : `VICTORY! ${name} HOLDS.`;
}

/** Whether the defense window is showing the list of provinces to fall back to. */
let pickingFallBack = false;

/** An AI army is at the gates of one of the player's provinces: how to meet it. */
function defenseModal(state: GameState, b: BattleState) {
  const to = state.provinces[b.to];
  const lords = heroesAt(state, to.id);
  const targets = fallBackTargets(state, to.id);
  const saved = Math.floor(to.troops * FALL_BACK_SHARE);
  const choices = pickingFallBack
    ? `<p>Fall back with up to <b>${saved}</b> men${lords.length ? ' and every lord' : ''} to:</p>
      <div class="choices">${targets
        .map((id) => `<button class="opt" data-act="fallback-to" data-to="${id}">${esc(state.provinces[id].name.toUpperCase())}<small>+${fallBackGain(state, to.id, id)} men (${state.provinces[id].troops} there)</small></button>`)
        .join('')}</div>
      <div class="row"><button data-act="fallback-cancel">BACK</button></div>`
    : `<div class="choices">
      <button class="opt" data-act="fight">FIGHT<small>command each round</small></button>
      <button class="opt" data-act="captains">LET CAPTAINS DECIDE<small>fight it out for you</small></button>
      <button class="opt" data-act="fallback" ${targets.length ? '' : 'disabled'}>FALL BACK<small>${targets.length ? `save ${saved} men, lose it` : 'no land of yours next to it'}</small></button>
      <button class="opt" data-act="yield">YIELD<small>disband, lords at risk</small></button>
    </div>`;
  modal = `<div class="win modal battle" data-defense><h2>${esc(ownerName(state, b.attacker.owner).toUpperCase())} MARCHES ON ${esc(to.name.toUpperCase())}</h2>
    <p class="muted">From ${esc(state.provinces[b.from].name)}. ${lords.length ? `Your lords here: ${lords.map((h) => esc(h.name)).join(', ')}.` : 'No lords defend it.'}</p>
    <div class="field">${armySide(state, b.attacker, 'ATTACKER', false)}${armySide(state, b.defender, 'YOUR GARRISON', true)}</div>
    ${choices}</div>`;
}

function battleModal(state: GameState, b: BattleState) {
  const playerSide = playerSideOf(state, b);
  const me = b[playerSide];
  const them = playerSide === 'attacker' ? b.defender : b.attacker;
  const myLord = me.heroId ? state.heroes[me.heroId] : null;
  const controls = b.over
    ? `<p class="result">${battleResultText(state, b)}</p><div class="row"><button class="primary" data-act="battle-done">CONTINUE</button></div>`
    : `<div class="stances">
        <button class="opt" data-act="stance" data-s="charge">CHARGE<small>hit hard</small></button>
        <button class="opt" data-act="stance" data-s="hold">HOLD<small>brace</small></button>
        ${
          myLord && isResting(state, myLord)
            ? `<button class="opt" disabled>RESTING<small>${seasonLabel(myLord.restUntil!).toUpperCase()}</small></button>`
            : `<button class="opt" data-act="stance" data-s="weave" ${canWeave(state, me, them) ? '' : 'disabled'}>WEAVE<small>once</small></button>`
        }
        <button class="opt" data-act="stance" data-s="retreat">RETREAT<small>${playerSide === 'attacker' ? 'go home' : 'abandon it'}</small></button></div>`;
  modal = `<div class="win modal battle"><h2>BATTLE OF ${esc(state.provinces[b.to].name.toUpperCase())}</h2>
    <p class="muted">ROUND ${b.round}/${b.maxRounds}</p>
    <div class="field ${battleFx}">${armySide(state, b.attacker, playerSide === 'attacker' ? 'YOU ATTACK' : 'ATTACKER', false)}${armySide(state, b.defender, playerSide === 'defender' ? 'YOU DEFEND' : 'DEFENDER', true)}</div>
    <ol class="blog">${b.lines
      .slice(-4)
      .map((l) => `<li>${esc(l)}</li>`)
      .join('')}</ol>
    ${controls}</div>`;
}

/** The player's army took a lord captive: decide their fate. */
function captiveModal(state: GameState, id: string) {
  const h = state.heroes[id];
  const home = homeNation(state, h);
  const nation = home ? `of ${esc(state.factions[home].name)}` : 'their nation has fallen';
  const chance = Math.round(recruitChance(state, id) * 100);
  const shadow = h.owner === 'shadow';
  const opt = (act: string, label: string, note: string, enabled = true) =>
    `<button class="opt" data-act="captive" data-do="${act}" data-id="${id}" ${enabled ? '' : 'disabled'}>${label}<small>${note}</small></button>`;
  modal = `<div class="win modal" data-captive><h2>A CAPTIVE</h2>
    <ul class="heroes">${heroCard(state, h)}</ul>
    <p>${esc(h.name)}, ${nation}, is in your hands at ${esc(state.provinces[h.location!].name)}.</p>
    <div class="choices">
      ${shadow ? '' : opt('recruit', 'RECRUIT', h.recruitTried ? 'refused you' : `${chance}% to swear fealty`, !h.recruitTried && chance > 0)}
      ${shadow ? '' : opt('ransom', 'RANSOM', 'hold until they pay')}
      ${shadow ? '' : opt('release', 'RELEASE', 'send home, war -1')}
      ${opt('exile', 'EXILE', 'gone for good')}
    </div></div>`;
}

/** The season report on screen, kept so paying a ransom can redraw it. */
let report: { lines: string[]; hits: number } | null = null;

/** Log lines added since `last` was the newest (the log is capped, so indexes shift). */
function logSince(state: GameState, last: string | undefined): string[] {
  const i = last === undefined ? -1 : state.log.lastIndexOf(last);
  return state.log.slice(i + 1);
}

/** PAY / REFUSE rows for the player's captive lords offered back this season. */
function ransomRows(state: GameState): string {
  const offers = state.ransomOffers ?? [];
  if (!offers.length) return '';
  const gold = state.factions[state.player].gold;
  return `<h3>RANSOM</h3><table class="dip">${offers
    .map((id) => {
      const h = state.heroes[id];
      const price = ransomPrice(h);
      return `<tr><td><img class="portrait sm" src="${portrait(h)}" alt=""></td><td>${esc(h.name)}<div class="muted">held by ${esc(ownerName(state, h.captiveOf!))}</div></td>
        <td><button data-act="ransom-pay" data-id="${id}" ${gold < price ? 'disabled' : ''}><span class="coin sm"></span>${price} PAY</button><button data-act="ransom-refuse" data-id="${id}">REFUSE</button></td></tr>`;
    })
    .join('')}</table>`;
}

function reportModal(state: GameState, lines: string[], hits: number) {
  report = { lines, hits };
  const over = state.winner
    ? `<p class="result">${state.winner === state.player ? 'THE WESTLANDS KNEEL TO YOU. THE WHEEL WEAVES YOUR NAME INTO LEGEND.' : `${esc(state.factions[state.winner].name.toUpperCase())} HAS UNITED THE WESTLANDS.`}</p>`
    : playerLost(state)
      ? `<p class="result">YOUR NATION HAS FALLEN. THE WHEEL TURNS ON WITHOUT YOU.</p>`
      : '';
  modal = `<div class="win modal" data-report><h2>${season(state).toUpperCase()}, ${state.year} NE</h2>
    ${over}
    ${hits ? `<p><b>${hits}</b> attack${hits > 1 ? 's' : ''} on your lands this season.</p>` : ''}
    <ol class="blog">${lines.map((l) => `<li>${esc(l)}</li>`).join('') || '<li>A quiet season.</li>'}</ol>
    ${over ? '' : ransomRows(state)}
    <div class="row">${over ? '<button data-act="new">NEW GAME</button>' : ''}<button class="primary" data-act="close">OK</button></div></div>`;
}

function startScreen() {
  const saved = loadSave();
  const dummy = newGame('andor', 1); // just for ruler portraits
  const cards = (Object.keys(FACTIONS) as FactionId[])
    .map((f) => {
      const fac = FACTIONS[f];
      return `<button class="win card" data-act="start" data-f="${f}">
        <img class="portrait" src="${portrait(dummy.heroes[RULERS[f]])}" alt="">
        <span><b>${crest(f)}${fac.name.toUpperCase()}</b><span class="muted">${esc(fac.blurb)}</span></span></button>`;
    })
    .join('');
  root.innerHTML = `<div class="start">
    <div class="title">
      <h1>WESTLANDS<br><span>AFLAME</span></h1>
      <p class="sub">A WHEEL OF TIME FAN GAME</p>
    </div>
    ${saved ? `<button class="primary blink-ready" data-act="continue">▶ CONTINUE ${esc(FACTIONS[saved.player].name.toUpperCase())}, ${dateLabel(saved).toUpperCase()}</button>` : ''}
    <h3>CHOOSE YOUR NATION</h3>
    <div class="cards">${cards}</div>
    <p class="fine">Non-commercial fan project. The Wheel of Time belongs to the estate of Robert Jordan.</p>
  </div>`;
}

function feedWindow(state: GameState): string {
  if (state.winner || playerLost(state)) return '';
  if (actor && state.provinces[actor].owner === state.player) {
    const p = state.provinces[actor];
    return `<div class="win feed mine" data-act="jump">${crest(p.owner)}<span><b class="blinkt">YOUR TURN</b> ${esc(p.name)}. Choose an order.</span></div>`;
  }
  if (!feed) return `<div class="win feed"><span class="muted">The Wheel turns...</span></div>`;
  const hitsMe = feed.battle && (feed.battle.defender.owner === state.player || feed.battle.attacker.owner === state.player);
  return `<div class="win feed ${hitsMe ? 'alarm' : ''}" data-act="speed">${crest(feed.owner)}<span><b>${esc(ownerName(state, feed.owner).toUpperCase())}</b> ${esc(feed.text)}</span></div>`;
}

// ---------- turn loop ----------

/** Advance the shuffled turn order until it reaches one of the player's provinces. */
function run() {
  clearTimeout(timer);
  if (!s || s.winner || playerLost(s) || battle || modal) return render();
  const st = s;
  const captive = st.pendingCaptives?.[0];
  if (captive) {
    selected = centerOn = st.heroes[captive].location;
    captiveModal(st, captive);
    return render();
  }
  if (st.pendingDefense) {
    // an attack on the player is waiting (also after a reload): nothing moves until it is answered
    const b = st.pendingDefense;
    selected = centerOn = b.to;
    if (b.round > 0) {
      battle = b; // a defense the player was already fighting resumes where it stood
      battleModal(st, b);
    } else defenseModal(st, b);
    play('march');
    return render();
  }
  const id = nextActor(st);
  if (!id) {
    // the season is over: income, spawns, the Pattern, then a fresh shuffle
    const hits = hitsThisSeason;
    finishSeason(st);
    reportModal(st, st.log.slice(seasonStart), hits);
    seasonStart = st.log.length;
    hitsThisSeason = 0;
    actor = null;
    feed = null;
    play(st.winner ? (st.winner === st.player ? 'victory' : 'defeat') : 'season');
    save();
    return render();
  }
  const p = st.provinces[id];
  if (p.owner === st.player) {
    st.turnQueue!.unshift(id); // keep it queued so a reload resumes on this turn
    actor = id;
    selected = id;
    centerOn = id;
    marching = false;
    feed = null;
    play('select');
    save();
    return render();
  }
  actor = id;
  const ev = aiProvinceTurn(st, id, { holdPlayerDefense: true });
  feed = ev;
  selected = id;
  centerOn = id;
  const hitsMe = ev.battle && (ev.battle.defender.owner === st.player);
  if (hitsMe) hitsThisSeason += 1;
  if (ev.pending) {
    save();
    render();
    timer = setTimeout(run, fast ? 300 : 1200); // let the feed show the march, then ask
    return;
  }
  if (ev.kind === 'attack') play(hitsMe ? 'march' : 'hit');
  save();
  render();
  const delay = fast ? 220 : hitsMe ? 2200 : ev.kind === 'attack' ? 1300 : ev.kind === 'rest' ? 450 : 750;
  timer = setTimeout(run, delay);
}

/** A defense was applied to the map: show how it went and hand control back to the turn order. */
function afterDefense(st: GameState, b: BattleState, delay: number) {
  pickingFallBack = false;
  // rebuilt rather than patched, since a reload clears the feed while the attack waits
  feed = { province: b.from, owner: b.attacker.owner, kind: 'attack', text: attackText(st, b), target: b.to, battle: b };
  selected = centerOn = b.to;
  modal = '';
  if (st.winner) reportModal(st, [], 0);
  actor = null;
  timer = setTimeout(run, delay);
}

/** The player's province finished its turn; hand control back to the turn order. */
function playerDone() {
  if (actor && s) {
    s.provinces[actor].acted = true;
    const q = s.turnQueue;
    if (q && q[0] === actor) q.shift();
  }
  actor = null;
  timer = setTimeout(run, 500);
}

// ---------- render ----------

function render() {
  if (!s) return startScreen();
  // innerHTML rebuilds the map, so carry the pan position across renders
  const prev = root.querySelector<HTMLElement>('.map-wrap');
  const scroll = prev ? [prev.scrollLeft, prev.scrollTop] : null;
  root.innerHTML = `<div class="game">
    ${header(s)}
    <main>
      <div class="map-col"><div class="map-wrap">${mapSvg(s)}</div>${feedWindow(s)}</div>
      <aside>${provincePanel(s)}${logPanel(s)}</aside>
    </main>
    ${toast ? `<div class="win toast" data-act="toast">${esc(toast)}</div>` : ''}
    ${modal ? `<div class="overlay">${modal}</div>` : ''}
  </div>`;
  toast = '';
  battleFx = '';
  const wrap = root.querySelector<HTMLElement>('.map-wrap')!;
  if (centerOn) {
    const p = s.provinces[centerOn];
    const scale = wrap.scrollWidth / W;
    wrap.scrollLeft = p.x * scale - wrap.clientWidth / 2;
    wrap.scrollTop = p.y * scale - wrap.clientHeight / 2;
    centerOn = null;
  } else if (scroll) {
    [wrap.scrollLeft, wrap.scrollTop] = scroll;
  }
  const range = root.querySelector<HTMLInputElement>('#send');
  range?.addEventListener('input', () => (root.querySelector('#sendv')!.textContent = range.value));
}

function begin(state: GameState) {
  s = state;
  grid = buildGrid(state);
  selected = state.factions[state.player].capital;
  centerOn = selected;
  seasonStart = state.log.length;
  hitsThisSeason = 0;
  actor = null;
  feed = null;
  timer = setTimeout(run, 600);
}

// ---------- events ----------

function onClick(e: MouseEvent) {
  const el = e.target as HTMLElement;
  const actEl = el.closest<HTMLElement>('[data-act]');
  const act = actEl?.dataset.act;

  if (!s) {
    if (act === 'start') {
      begin(newGame(actEl!.dataset.f as FactionId));
      play('victory');
      save();
    } else if (act === 'continue') {
      const loaded = loadSave();
      if (loaded) begin(loaded);
      play('confirm');
    }
    return render();
  }
  const st = s;

  const prov = !modal && el.closest('svg.map') ? provinceAt(e) : null;
  if (prov) {
    if (marching && actor && neighbors(actor).includes(prov)) {
      const target = st.provinces[prov];
      if (target.owner !== st.player && !isHostile(st, st.player, target.owner)) {
        toast = `You have a truce with ${ownerName(st, target.owner)}.`;
        play('error');
      } else {
        marchModal(st, actor, prov);
        play('select');
      }
    } else if (!marching) {
      selected = prov;
      play('select');
    }
    return render();
  }

  switch (act) {
    case 'recruit':
    case 'develop':
    case 'fortify':
    case 'feast': {
      if (!actor) break;
      const r = { recruit, develop, fortify, feast }[act](st, actor);
      flash(r);
      if (r.ok) playerDone();
      break;
    }
    case 'pass':
      if (!actor) break;
      play('select');
      playerDone();
      break;
    case 'jump':
      if (actor) {
        selected = actor;
        centerOn = actor;
      }
      break;
    case 'speed':
      fast = !fast;
      try {
        localStorage.setItem('westlands-aflame-fast', fast ? '1' : '0');
      } catch {
        /* ignore */
      }
      play('select');
      break;
    case 'march':
      marching = true;
      play('select');
      break;
    case 'cancel':
      marching = false;
      play('select');
      break;
    case 'mute':
      toggleMute();
      break;
    case 'diplomacy':
      diplomacyModal(st);
      play('select');
      break;
    case 'truce': {
      const r = proposeTruce(st, st.player, actEl!.dataset.f as FactionId, Number(actEl!.dataset.gift));
      flash(r);
      if (r.ok) toast = r.accepted ? `${st.factions[actEl!.dataset.f as FactionId].name} accepts a truce.` : 'Your envoy is turned away.';
      modal = '';
      if (r.ok) playerDone();
      break;
    }
    case 'sway': {
      const id = actEl!.dataset.id!;
      const r = swayLord(st, st.player, id);
      flash(r);
      if (r.ok) toast = r.joined ? `${st.heroes[id].name} rides to your court.` : `${st.heroes[id].name} refuses your envoys.`;
      modal = '';
      if (r.ok) playerDone();
      break;
    }
    case 'tower': {
      const r = petitionTower(st, st.player);
      flash(r);
      if (r.ok && r.heroId) toast = `${st.heroes[r.heroId].name} arrives at your court.`;
      modal = '';
      if (r.ok) playerDone();
      break;
    }
    case 'confirm-march': {
      const troops = Number(root.querySelector<HTMLInputElement>('#send')!.value);
      const hero = root.querySelector<HTMLInputElement>('input[name=hero]:checked')?.value || null;
      const res = startMarch(st, actEl!.dataset.from!, actEl!.dataset.to!, troops, hero);
      marching = false;
      modal = '';
      if (isBattle(res)) {
        battle = res;
        battleModal(st, res);
        play('march');
      } else {
        flash(res);
        if (res.ok) {
          selected = actEl!.dataset.to!;
          playerDone();
        }
      }
      break;
    }
    case 'stance': {
      if (!battle) break;
      const mine = actEl!.dataset.s as Stance;
      const usedBefore = battle.attacker.weaveUsed || battle.defender.weaveUsed;
      const lenBefore = battle.lines.length;
      playRound(st, battle, playerSideOf(st, battle), mine);
      const wove = battle.lines.slice(lenBefore).some((l) => l.includes('weaves'));
      battleFx = wove ? 'fx-weave' : 'fx-hit';
      play(wove || (!usedBefore && battle.attacker.weaveUsed) ? 'weave' : 'hit');
      if (battle.over) {
        const won = playerWon(st, battle);
        setTimeout(() => play(won ? 'victory' : 'defeat'), 450);
      }
      battleModal(st, battle);
      break;
    }
    case 'battle-done': {
      const defending = !!battle && playerSideOf(st, battle) === 'defender';
      if (battle && defending) {
        finishDefense(st, battle);
        afterDefense(st, battle, 500);
        battle = null;
        play('confirm');
        break;
      }
      if (battle) {
        resolveBattle(st, battle);
        if (battle.result === 'attacker') selected = battle.to;
        battle = null;
      }
      modal = '';
      if (st.winner) reportModal(st, [], 0);
      play('confirm');
      playerDone();
      break;
    }
    case 'fight':
      if (!st.pendingDefense) break;
      // fought on the saved pending defense itself, so a reload resumes the battle instead of replaying it
      battle = st.pendingDefense;
      battleModal(st, battle);
      play('march');
      break;
    case 'captive': {
      const id = actEl!.dataset.id!;
      const h = st.heroes[id];
      if (!h.captiveOf) break;
      const what = actEl!.dataset.do;
      if (what === 'recruit') {
        const joined = recruitCaptive(st, id);
        toast = joined ? `${h.name} swears fealty to you.` : `${h.name} refuses you.`;
        play(joined ? 'victory' : 'error');
      } else {
        if (what === 'ransom') holdForRansom(st, id);
        else if (what === 'release') releaseCaptive(st, id);
        else exileCaptive(st, id);
        play('confirm');
      }
      // a refused lord stays in the window to be ransomed, released or exiled
      if (h.captiveOf && h.recruitTried && st.pendingCaptives?.includes(id)) captiveModal(st, id);
      else {
        modal = '';
        timer = setTimeout(run, 300);
      }
      break;
    }
    case 'ransom-pay':
    case 'ransom-refuse': {
      const id = actEl!.dataset.id!;
      if (act === 'ransom-pay') {
        const last = st.log[st.log.length - 1];
        const r = payRansom(st, id);
        flash(r);
        if (r.ok) {
          toast = `${st.heroes[id].name} is home.`;
          if (report) report.lines = [...report.lines, ...logSince(st, last)];
          seasonStart = st.log.length; // already shown in this report
        }
      } else {
        refuseRansom(st, id);
        play('select');
      }
      if (report && modal.includes('data-report')) reportModal(st, report.lines, report.hits);
      break;
    }
    case 'fallback':
    case 'fallback-cancel':
      if (!st.pendingDefense) break;
      pickingFallBack = act === 'fallback' && fallBackTargets(st, st.pendingDefense.to).length > 0;
      defenseModal(st, st.pendingDefense);
      play('select');
      break;
    case 'fallback-to': {
      const b = st.pendingDefense;
      if (!b) break;
      const r = fallBack(st, b, actEl!.dataset.to!);
      flash(r);
      if (r.ok) {
        toast = `You fall back to ${st.provinces[actEl!.dataset.to!].name}.`;
        afterDefense(st, b, 900);
      }
      break;
    }
    case 'yield': {
      const b = st.pendingDefense;
      if (!b) break;
      if (!yieldProvince(st, b).ok) break;
      toast = `${st.provinces[b.to].name} opens its gates.`;
      play('defeat');
      afterDefense(st, b, 900);
      break;
    }
    case 'captains': {
      const pending = st.pendingDefense;
      if (!pending) break;
      const b = defendWithCaptains(st)!;
      toast = playerWon(st, b) ? `${st.provinces[b.to].name} holds.` : `${st.provinces[b.to].name} falls.`;
      play(playerWon(st, b) ? 'victory' : 'defeat');
      afterDefense(st, b, 900);
      break;
    }
    case 'close': {
      const wasReport = modal.includes('data-report');
      modal = '';
      play('select');
      if (wasReport) timer = setTimeout(run, 300);
      break;
    }
    case 'new':
      clearTimeout(timer);
      actor = null;
      feed = null;
      clearSave();
      s = null;
      modal = '';
      selected = null;
      break;
    case 'toast':
      break;
    default:
      return;
  }
  // never persist a half-fought attack of the player's; a defense is saved round by round
  if (!battle || battle === st.pendingDefense) save();
  render();
}

export function mount(el: HTMLElement) {
  root = el;
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !battle && !s?.pendingDefense && !s?.pendingCaptives?.length) {
      if (modal.includes('data-report')) timer = setTimeout(run, 300);
      modal = '';
      marching = false;
      render();
    }
  });
  render();
}
