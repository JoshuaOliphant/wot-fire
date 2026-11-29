import { endSeason } from './ai';
import { ADJ, FACTIONS, TERRAIN_SITES, newGame } from './data';
import {
  COSTS,
  aiStance,
  battleRound,
  canAct,
  canWeave,
  dateLabel,
  develop,
  feast,
  fortify,
  heroesAt,
  isBattle,
  isHostile,
  neighbors,
  ownerName,
  petitionTower,
  playerLost,
  proposeTruce,
  provincesOf,
  recruit,
  resolveBattle,
  season,
  startMarch,
  strength,
  truceLeft,
  type ActionResult,
} from './rules';
import type { BattleState, FactionId, GameState, Hero, Owner, Province, Stance } from './types';
import { roughPath, voronoi, type Pt } from './voronoi';

const SAVE_KEY = 'westlands-aflame-save-v1';
const W = 1000;
const H = 700;

let s: GameState | null = null;
let selected: string | null = null;
let marching = false;
let battle: BattleState | null = null;
let toast = '';
let centerOn: string | null = null;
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

const color = (o: Owner) => (o === 'neutral' ? '#8b8168' : FACTIONS[o].color);
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function heroChip(h: Hero): string {
  const traits = h.traits.length ? ` · ${h.traits.map(traitLabel).join(', ')}` : '';
  const power = h.power >= 5 ? `<span class="pw" title="Can channel">✦${h.power}</span>` : '';
  return `<li class="hero"><b>${esc(h.name)}</b> <span class="muted">${esc(h.title)}</span><br>
    <span class="stat">⚔${h.war}</span> ${power}<span class="muted">${traits}</span></li>`;
}

function traitLabel(t: Hero['traits'][number]): string {
  return {
    taveren: "ta'veren",
    fear: 'Myrddraal fear',
    questioner: 'Questioner',
    warder: 'Warder',
    blademaster: 'blademaster',
  }[t];
}

function flash(r: ActionResult | { ok: boolean; reason?: string }) {
  if (!r.ok && 'reason' in r && r.reason) toast = r.reason;
}

// ---------- map ----------

const provinceIds: string[] = [];
let cellPaths: Record<string, string> = {};
let terrainPaths: { d: string; kind: 'sea' | 'mountain' }[] = [];

function buildGeometry(state: GameState) {
  const provs = Object.values(state.provinces);
  provinceIds.splice(0, provinceIds.length, ...provs.map((p) => p.id));
  const sites: Pt[] = [...provs.map((p) => [p.x, p.y] as Pt), ...TERRAIN_SITES.map((t) => [t.x, t.y] as Pt)];
  const cells = voronoi(sites, W, H);
  cellPaths = {};
  provs.forEach((p, i) => (cellPaths[p.id] = roughPath(cells[i])));
  terrainPaths = TERRAIN_SITES.map((t, i) => ({ d: roughPath(cells[provs.length + i], 10), kind: t.kind }));
}

function mapSvg(state: GameState): string {
  const targets = new Set(marching && selected ? neighbors(selected) : []);
  const roads = Object.entries(ADJ)
    .flatMap(([a, ns]) => ns.filter((b) => a < b).map((b) => [state.provinces[a], state.provinces[b]] as const))
    .map(([a, b]) => `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="road"/>`)
    .join('');

  const terrain = terrainPaths
    .map((t) =>
      t.kind === 'mountain' ? `<path d="${t.d}" class="mountain"/>` : `<path d="${t.d}" class="sea-cell"/>`,
    )
    .join('');

  const cells = provinceIds
    .map((id) => {
      const p = state.provinces[id];
      const cls = ['prov'];
      if (id === selected) cls.push('selected');
      if (targets.has(id)) cls.push(p.owner === state.player ? 'target-friend' : 'target');
      if (p.owner === state.player && p.acted) cls.push('acted');
      return `<path d="${cellPaths[id]}" data-prov="${id}" class="${cls.join(' ')}" style="--fill:${color(p.owner)}"/>`;
    })
    .join('');

  const labels = provinceIds
    .map((id) => {
      const p = state.provinces[id];
      const heroes = heroesAt(state, id);
      const isCap = Object.values(state.factions).some((f) => f.alive && f.capital === id && f.id === p.owner);
      const pips = heroes
        .map(
          (h, i) =>
            `<circle cx="${p.x + 22 + i * 9}" cy="${p.y + 6}" r="3.6" class="${h.power >= 5 ? 'pip-ch' : 'pip'}"><title>${esc(h.name)}</title></circle>`,
        )
        .join('');
      const ready = p.owner === state.player && !p.acted && !state.winner ? `<circle cx="${p.x}" cy="${p.y + 6}" r="17" class="ready"/>` : '';
      return `<g class="label" pointer-events="none">
        <text x="${p.x}" y="${p.y - 16}" class="pname">${isCap ? '♛ ' : ''}${esc(p.name)}</text>
        ${ready}
        <circle cx="${p.x}" cy="${p.y + 6}" r="13" class="badge" style="--fill:${color(p.owner)}"/>
        <text x="${p.x}" y="${p.y + 10}" class="troops">${p.troops}</text>
        ${pips}
      </g>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" class="map" role="img" aria-label="Map of the Westlands">
    <defs>
      <pattern id="peaks" width="26" height="18" patternUnits="userSpaceOnUse">
        <rect width="26" height="18" fill="#7d725f"/>
        <path d="M2 16 L9 5 L16 16 M12 16 L18 8 L24 16" fill="none" stroke="#4d453a" stroke-width="1.4"/>
      </pattern>
      <filter id="shadow" x="-5%" y="-5%" width="110%" height="110%">
        <feDropShadow dx="0" dy="2" stdDeviation="3" flood-color="#000" flood-opacity=".35"/>
      </filter>
    </defs>
    <rect width="${W}" height="${H}" class="sea"/>
    <g filter="url(#shadow)">${terrain}${cells}</g>
    <g class="roads">${roads}</g>
    ${labels}
    <text x="40" y="420" class="sea-label" transform="rotate(-90 40 420)">Aryth Ocean</text>
    <text x="560" y="685" class="sea-label">Sea of Storms</text>
    <text x="955" y="330" class="sea-label" transform="rotate(90 955 330)">Spine of the World</text>
  </svg>`;
}

// ---------- side panel ----------

function provincePanel(state: GameState): string {
  if (!selected) {
    return `<div class="panel"><p class="muted">Select a province on the map. Each of your provinces can take one action per season.
      Provinces with a glowing ring are still waiting for orders. On a phone, drag the map to pan.</p></div>`;
  }
  const p = state.provinces[selected];
  const mine = p.owner === state.player;
  const heroes = heroesAt(state, p.id);
  const truce = p.owner !== 'neutral' && !mine ? truceLeft(state, state.player, p.owner) : 0;
  const actions = mine ? actionButtons(state, p) : '';
  return `<div class="panel">
    <h2 style="--fill:${color(p.owner)}"><span class="swatch"></span>${esc(p.name)}</h2>
    <p class="muted owner">${ownerName(state, p.owner)}${truce ? ` · truce ${truce} season${truce > 1 ? 's' : ''}` : ''}${p.acted && mine ? ' · orders given' : ''}</p>
    <dl class="stats">
      <div><dt>Soldiers</dt><dd>${p.troops}</dd></div>
      <div><dt>Wealth</dt><dd>${p.wealth}</dd></div>
      <div><dt>Walls</dt><dd>${'▮'.repeat(p.defense)}${'▯'.repeat(3 - p.defense)}</dd></div>
      <div><dt>Loyalty</dt><dd>${p.loyalty}</dd></div>
    </dl>
    ${heroes.length ? `<ul class="heroes">${heroes.map(heroChip).join('')}</ul>` : '<p class="muted nolords">No lords stationed here.</p>'}
    ${actions}
  </div>`;
}

function actionButtons(state: GameState, p: Province): string {
  if (marching) {
    return `<div class="actions"><p class="hint">Choose a neighboring province to march on (red) or reinforce (gold).</p>
      <button data-act="cancel">Cancel march</button></div>`;
  }
  const can = canAct(state, p.id, state.player);
  const gold = state.factions[state.player].gold;
  const btn = (act: string, label: string, cost: number, extra = '') =>
    `<button data-act="${act}" ${!can || gold < cost ? 'disabled' : ''} ${extra}>${label}${cost ? ` <small>${cost}g</small>` : ''}</button>`;
  const isCap = state.factions[state.player].capital === p.id;
  return `<div class="actions">
    ${btn('march', 'March', 0, p.troops < 1 && !heroesAt(state, p.id).length ? 'disabled' : '')}
    ${btn('recruit', 'Recruit', COSTS.recruit)}
    ${btn('develop', 'Develop', COSTS.develop)}
    ${btn('fortify', 'Fortify', COSTS.fortify)}
    ${btn('feast', 'Feast', COSTS.feast)}
    ${isCap ? btn('diplomacy', 'Envoys', 0) : ''}
  </div>`;
}

function header(state: GameState): string {
  const f = state.factions[state.player];
  const waiting = provincesOf(state, state.player).filter((p) => !p.acted).length;
  return `<header class="top">
    <div><span class="swatch" style="--fill:${f.color}"></span><b>${f.name}</b></div>
    <div class="date">${dateLabel(state)}</div>
    <div class="gold">${f.gold} <small>gold</small></div>
    <div class="muted">${provincesOf(state, state.player).length} provinces · ${strength(state, state.player)} soldiers</div>
    <button class="end" data-act="end" ${state.winner || playerLost(state) ? 'disabled' : ''}>End ${season(state)}${waiting ? ` <small>(${waiting} idle)</small>` : ''}</button>
  </header>`;
}

function logPanel(state: GameState): string {
  return `<div class="log"><h3>Chronicle</h3><ol>${state.log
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
  const def = friendly ? '' : `<p>Defenders: <b>${b.troops}</b> soldiers, walls ${b.defense}/3${heroesAt(state, to).length ? `, led by ${heroesAt(state, to).map((h) => esc(h.name)).join(', ')}` : ''}.</p>`;
  modal = `<div class="modal"><h2>${friendly ? 'Reinforce' : 'March on'} ${esc(b.name)}</h2>
    ${def}
    <label>Soldiers to send: <b id="sendv">${a.troops}</b>
      <input type="range" id="send" min="0" max="${a.troops}" value="${a.troops}"></label>
    <label>Commander:
      <select id="hero"><option value="">None</option>${heroes
        .map((h, i) => `<option value="${h.id}" ${i === 0 ? 'selected' : ''}>${esc(h.name)} (⚔${h.war}${h.power >= 5 ? ` ✦${h.power}` : ''})</option>`)
        .join('')}</select></label>
    <div class="row"><button data-act="close">Cancel</button>
    <button class="primary" data-act="confirm-march" data-from="${from}" data-to="${to}">${friendly ? 'Move' : 'Attack'}</button></div></div>`;
}

function diplomacyModal(state: GameState) {
  const rivals = (Object.keys(state.factions) as FactionId[]).filter((f) => f !== state.player && state.factions[f].alive);
  const tv = state.provinces.tarValon.owner;
  const towerLeft = ['moiraine', 'lan', 'verin'].filter((id) => state.heroes[id].owner === 'neutral' && !state.heroes[id].location).length;
  modal = `<div class="modal"><h2>Envoys from ${esc(state.factions[state.player].name)}</h2>
    <p class="muted">Sending envoys uses your capital's action this season.</p>
    <table class="dip">${rivals
      .map((f) => {
        const t = truceLeft(state, state.player, f);
        const fac = state.factions[f];
        const status = f === 'shadow' ? 'Never' : t ? `Truce, ${t} left` : 'At war';
        return `<tr><td><span class="swatch" style="--fill:${fac.color}"></span>${fac.name}</td><td class="muted">${strength(state, f)} soldiers</td><td>${status}</td>
        <td>${f === 'shadow' || t ? '' : `<button data-act="truce" data-f="${f}" data-gift="0">Ask</button><button data-act="truce" data-f="${f}" data-gift="60">Ask + 60g</button>`}</td></tr>`;
      })
      .join('')}</table>
    <h3>The White Tower</h3>
    <p class="muted">${tv === 'neutral' ? `For ${COSTS.petition} gold, the Amyrlin may send an Aes Sedai (or her Warder) to your court.` : tv === state.player ? 'You hold Tar Valon. The Tower sends aid freely.' : 'Tar Valon is held by another power.'} ${towerLeft} left.</p>
    <div class="row"><button data-act="close">Close</button><button class="primary" data-act="tower" ${towerLeft ? '' : 'disabled'}>Petition the Tower</button></div></div>`;
}

function battleModal(state: GameState, b: BattleState) {
  const side = (a: BattleState['attacker'], label: string) => {
    const h = a.heroId ? state.heroes[a.heroId] : null;
    return `<div class="side" style="--fill:${color(a.owner)}"><div class="muted">${label}</div><h3>${ownerName(state, a.owner)}</h3>
      <div class="big">${a.troops}</div><div class="muted">${h ? `${esc(h.name)} ⚔${h.war}${h.power >= 5 ? ` ✦${h.power}` : ''}` : 'no commander'}${a.defense ? ` · walls ${a.defense}` : ''}</div></div>`;
  };
  const playerSide = b.attacker.owner === state.player ? 'attacker' : 'defender';
  const me = b[playerSide];
  const them = playerSide === 'attacker' ? b.defender : b.attacker;
  const controls = b.over
    ? `<p class="result">${
        b.result === 'attacker'
          ? b.attacker.owner === state.player
            ? `Victory. ${esc(state.provinces[b.to].name)} is yours.`
            : 'Defeat.'
          : b.result === 'retreat'
            ? 'You fall back to regroup.'
            : 'The attack is broken.'
      }</p><div class="row"><button class="primary" data-act="battle-done">Continue</button></div>`
    : `<div class="row stances">
        <button data-act="stance" data-s="charge" title="Hit hard, take more losses">Charge</button>
        <button data-act="stance" data-s="hold" title="Brace. Take fewer losses">Hold</button>
        <button data-act="stance" data-s="weave" ${canWeave(state, me, them) ? '' : 'disabled'} title="Your channeler unleashes the One Power, once per battle">Weave</button>
        <button data-act="stance" data-s="retreat">Retreat</button></div>`;
  modal = `<div class="modal battle"><h2>Battle for ${esc(state.provinces[b.to].name)}</h2>
    <p class="muted">Round ${b.round} of ${b.maxRounds}</p>
    <div class="sides">${side(b.attacker, 'Attacker')}<div class="vs">vs</div>${side(b.defender, 'Defender')}</div>
    <ol class="blog">${b.lines
      .slice(-6)
      .map((l) => `<li>${esc(l)}</li>`)
      .join('')}</ol>
    ${controls}</div>`;
}

function reportModal(state: GameState, lines: string[], battles: BattleState[]) {
  const mine = battles.filter((b) => b.defender.owner === state.player || b.attacker.owner === state.player);
  const over = state.winner
    ? `<p class="result">${state.winner === state.player ? 'The Westlands kneel to you. The Wheel has woven your name into legend.' : `${esc(state.factions[state.winner].name)} has united the Westlands.`}</p>`
    : playerLost(state)
      ? `<p class="result">Your nation has fallen. The Wheel turns on without you.</p>`
      : '';
  modal = `<div class="modal"><h2>${dateLabel(state)}</h2>
    ${over}
    ${mine.length ? `<p><b>${mine.length}</b> battle${mine.length > 1 ? 's' : ''} touched your lands while you planned.</p>` : ''}
    <ol class="blog">${lines.map((l) => `<li>${esc(l)}</li>`).join('') || '<li>A quiet season.</li>'}</ol>
    <div class="row">${over ? '<button data-act="new">New game</button>' : ''}<button class="primary" data-act="close">To the map</button></div></div>`;
}

function startScreen() {
  const saved = loadSave();
  const cards = (Object.keys(FACTIONS) as FactionId[])
    .map((f) => {
      const fac = FACTIONS[f];
      return `<button class="card" data-act="start" data-f="${f}" style="--fill:${fac.color}">
        <span class="swatch"></span><b>${fac.name}</b><p>${esc(fac.blurb)}</p></button>`;
    })
    .join('');
  root.innerHTML = `<div class="start">
    <h1>Westlands Aflame</h1>
    <p class="sub">A Wheel of Time fan game of seasons, sieges and the One Power</p>
    ${saved ? `<button class="primary" data-act="continue">Continue ${esc(FACTIONS[saved.player].name)}, ${dateLabel(saved)}</button>` : ''}
    <h3>Choose your nation</h3>
    <div class="cards">${cards}</div>
    <p class="fine">Non-commercial fan project. The Wheel of Time belongs to the estate of Robert Jordan.</p>
  </div>`;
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
      <div class="map-wrap">${mapSvg(s)}</div>
      <aside>${provincePanel(s)}${logPanel(s)}</aside>
    </main>
    ${toast ? `<div class="toast" data-act="toast">${esc(toast)}</div>` : ''}
    ${modal ? `<div class="overlay">${modal}</div>` : ''}
  </div>`;
  toast = '';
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

// ---------- events ----------

function onClick(e: MouseEvent) {
  const el = e.target as HTMLElement;
  const prov = el.closest<SVGElement>('[data-prov]')?.dataset.prov;
  const actEl = el.closest<HTMLElement>('[data-act]');
  const act = actEl?.dataset.act;

  if (!s) {
    if (act === 'start') {
      s = newGame(actEl!.dataset.f as FactionId);
      buildGeometry(s);
      selected = s.factions[s.player].capital;
      centerOn = selected;
      save();
    } else if (act === 'continue') {
      s = loadSave();
      if (s) {
        buildGeometry(s);
        selected = s.factions[s.player].capital;
        centerOn = selected;
      }
    }
    return render();
  }
  const st = s;

  if (prov && !modal) {
    if (marching && selected && neighbors(selected).includes(prov)) {
      const target = st.provinces[prov];
      if (target.owner !== st.player && !isHostile(st, st.player, target.owner)) {
        toast = `You have a truce with ${ownerName(st, target.owner)}.`;
      } else {
        marchModal(st, selected, prov);
      }
    } else {
      marching = false;
      selected = prov;
    }
    return render();
  }

  switch (act) {
    case 'recruit':
      flash(recruit(st, selected!));
      break;
    case 'develop':
      flash(develop(st, selected!));
      break;
    case 'fortify':
      flash(fortify(st, selected!));
      break;
    case 'feast':
      flash(feast(st, selected!));
      break;
    case 'march':
      marching = true;
      break;
    case 'cancel':
      marching = false;
      break;
    case 'diplomacy':
      diplomacyModal(st);
      break;
    case 'truce': {
      const r = proposeTruce(st, st.player, actEl!.dataset.f as FactionId, Number(actEl!.dataset.gift));
      flash(r);
      if (r.ok) toast = r.accepted ? `${st.factions[actEl!.dataset.f as FactionId].name} accepts a truce.` : 'Your envoy is turned away.';
      modal = '';
      break;
    }
    case 'tower': {
      const r = petitionTower(st, st.player);
      flash(r);
      if (r.ok && r.heroId) toast = `${st.heroes[r.heroId].name} arrives at your court.`;
      modal = '';
      break;
    }
    case 'confirm-march': {
      const troops = Number(root.querySelector<HTMLInputElement>('#send')!.value);
      const hero = root.querySelector<HTMLSelectElement>('#hero')!.value || null;
      const res = startMarch(st, actEl!.dataset.from!, actEl!.dataset.to!, troops, hero);
      marching = false;
      modal = '';
      if (isBattle(res)) {
        battle = res;
        battleModal(st, res);
      } else {
        flash(res);
        if (res.ok) selected = actEl!.dataset.to!;
      }
      break;
    }
    case 'stance': {
      if (!battle) break;
      const mine = actEl!.dataset.s as Stance;
      battleRound(st, battle, mine, aiStance(st, battle, 'defender'));
      battleModal(st, battle);
      break;
    }
    case 'battle-done':
      if (battle) {
        resolveBattle(st, battle);
        if (battle.result === 'attacker') selected = battle.to;
        battle = null;
      }
      modal = '';
      if (st.winner) reportModal(st, [], []);
      break;
    case 'end': {
      const before = st.log.length;
      const battles = endSeason(st);
      marching = false;
      reportModal(st, st.log.slice(before), battles);
      break;
    }
    case 'close':
      modal = '';
      break;
    case 'new':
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
  if (!battle) save(); // never persist a half-fought battle
  render();
}

export function mount(el: HTMLElement) {
  root = el;
  root.addEventListener('click', onClick);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !battle) {
      modal = '';
      marching = false;
      render();
    }
  });
  render();
}
