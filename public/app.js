import { LANES, mergeMeta, rank, duo, teamNeeds, matchup, versus, summary, tally } from "./score.js";
import { adapt, ownItems } from "./items.js";
import { gameplan, focus, duoPlan, keySpell, coach } from "./plan.js";
import { readTimeline, timelineVersion, laneStats, laneResult, jungleHeat, ZONES } from "./laning.js";
import { route, phaseAt, tracking } from "./jungle.js";
import { review, bans, GOALS, progress, suggestGoal, together, botDuos, patchCheck } from "./coach.js";
import { planCheck, planTrend, GOAL_OF } from "./compare.js";
import { rate, word, buildFor } from "./augs.js";
import { answer, noteList } from "./notes.js";
import { makeQuestion, KINDS } from "./quiz.js";
import { fromLive, PARTNER } from "./live.js";
import { RAMMUS, MIN_GAMES, LOOK, autoLook, resolve, foeColor } from "./look.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nf = (x, d = 0) => Number(x).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x, d = 1) => nf(x, d) + " %";
const sgn = (x) => (Math.round(x) > 0 ? "+" : Math.round(x) < 0 ? "−" : "±") + nf(Math.abs(Math.round(x)));
const plus = (x) => (x >= 0.05 ? "+" : x <= -0.05 ? "−" : "±") + nf(Math.abs(x), 1);
const tone = (x) => (x > 0.05 ? "up" : x < -0.05 ? "down" : "soft");
const laneName = Object.fromEntries(LANES);
// Die Vorschau lädt Bilder aus wenigen Sammelbildern (scripts/build-preview.mjs), die App einzeln.
const sheets = document.documentElement.hasAttribute("data-sheets");
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const place = (dir, id) => (dir === "a" || dir === "r" ? icons.order[dir] : Object.keys(dir === "i" ? items : champs)).indexOf(String(id));
const icon = (id, dir = "c", alt = "") => { const rows = dir === "a" ? 25 : 20;
  return sheets ? `<img src="${BLANK}" alt="${esc(alt)}" style="background:url(img/${dir}.webp) ${((place(dir, id) % 20) / 19) * 100}% ${(Math.floor(place(dir, id) / 20) / (rows - 1)) * 100}%/2000% ${rows * 100}%">` : `<img src="img/${dir}/${Number(id)}.webp" alt="${esc(alt)}" loading="lazy">`; };
// Runes und Summoner Spells mit Symbol; ids oder englische Namen.
const runeList = (label, list) => (list?.length ? `<h3 class="h4">${label}</h3><ul class="items">${list.map((x) => { const id = typeof x === "number" ? x : icons[x], n = typeof x === "number" ? SUMS[x] || x : x; return `<li>${id ? icon(id, "r") : ""}<span>${esc(n)}</span></li>`; }).join("")}</ul>` : "");

// ---------- Zustand ----------
const KEY = "lanepick";
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const S = { lane: "MIDDLE", enemy: 84, pool: {}, log: [], session: "", key: "", riotId: "", keyType: "temp", keyAt: 0, mine: null, platform: "euw1", me: null, best: 0, onlyMine: false, notes: {}, auto: null, tl: {}, liveOn: true, helper: false, goal: "", seen: "", foesSeen: {}, picksSeen: {}, augs: {}, plans: [], ...saved, look: { ...LOOK, ...saved.look },
  pick: null, allies: [], foes: [], bans: [], aram: null, aug: null, draftNote: "", dtab: "picks", mate: null, foe2: null, quizKind: "", live: null, liveKey: "", tryKey: "", tab: "lane", jgl: null, afoes: [], augAll: false, link: null, inGame: false, start: "", minute: 3, tlJob: null, show: 6, games: [], group: null, sync: null, msg: "", quiz: null, streak: 0 };
const save = () => {
  const { lane, enemy, pool, log, session, key, riotId, keyType, keyAt, mine, platform, me, best, onlyMine, notes, look, auto, tl, liveOn, helper, goal, seen, foesSeen, picksSeen, augs, plans } = S;
  try { localStorage.setItem(KEY, JSON.stringify({ lane, enemy, pool, log, session, key, riotId, keyType, keyAt, mine, platform, me, best, onlyMine, notes, look, auto, tl, liveOn, helper, goal, seen, foesSeen, picksSeen, augs, plans })); } catch { /* privater Modus */ }
};
let patch = null, champs = {}, icons = {}, items = {}, kits = {}, base = {}, lanes = {}, config = { live: false };
const name = (id) => champs[id]?.name || "Unbekannt";
const games = () => (config.live ? S.games : S.log);
const pool = () => S.pool[S.lane] || [];

const get = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
async function api(path, body, key = Boolean(body)) {
  const opt = { method: body ? "POST" : "GET", headers: { "X-Session": S.session, ...(key && { "X-Riot-Key": key === true ? S.key : key }) }, body: body && JSON.stringify(body) };
  let r = await fetch("api" + path, opt).catch(() => null);
  // Kurze Aussetzer beim Lesen fallen niemandem auf, wenn die Seite es gleich noch einmal versucht.
  if (!body && (!r || r.status === 500)) { await new Promise((ok) => setTimeout(ok, 900)); r = await fetch("api" + path, opt).catch(() => null); }
  if (!r) throw new Error("Keine Verbindung. Prüf dein Internet und versuch es noch einmal.");
  const data = await r.json().catch(() => ({ message: "Der Server antwortet nicht richtig." }));
  if (!r.ok) throw Object.assign(new Error(data.message), data);
  return data;
}

// ---------- Aussehen ----------
let shown = null;
function applyLook() {
  const login = view() === "anmeldung", { bg, tone: t } = login ? { bg: RAMMUS, tone: RAMMUS } : resolve(S.look, S.auto);
  const root = document.documentElement.style, [acc, l, r] = (champs[t] || champs[RAMMUS]).pal;
  root.setProperty("--acc", acc); root.setProperty("--foe", foeColor(acc)); root.setProperty("--l", l); root.setProperty("--r", r);
  root.setProperty("--blur", (login ? 0 : S.look.blur) + "px");
  document.body.classList.toggle("login", login);
  if (shown === bg) return;
  shown = bg;
  backdrop(bg).then((pic) => {
    if (shown !== bg) return;
    const old = [...$("bg").children], next = document.createElement("div");
    next.append(pic);
    $("bg").append(next);
    setTimeout(() => old.forEach((e) => e.remove()), 900);
  });
}
// Das volle Splash-Art in Originalgröße kommt vom Riot-CDN. Fehlt es, springt das eigene, kleinere Bild ein.
async function backdrop(id) {
  const own = () => document.createRange().createContextualFragment(art(id));
  if (sheets) return own();
  const pic = new Image();
  pic.alt = "";
  pic.src = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${champs[id].dd}_0.jpg`;
  const late = new Promise((_, no) => setTimeout(no, 5000));
  return Promise.race([pic.decode(), late]).then(() => pic, own);
}
const updateAuto = () => { if (!config.live) S.auto = autoLook(S.log); else if (S.me && S.me === S.mine) S.auto = autoLook(S.games); };
const LANE_ICON = { TOP: "M4 4h16l-5 5H9v6l-5 5z", JUNGLE: "M12 21c-1-7-4-11-8-14 5 1 7 4 8 7 1-3 3-6 8-7-4 3-7 7-8 14z", MIDDLE: "M17 4h3v3L7 20H4v-3z", BOTTOM: "M20 20H4l5-5h6V9l5-5z", UTILITY: "M12 21V9M4 6h5l3 3 3-3h5l-4 5h-3M12 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6" };
const svg = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${d}"/></svg>`;
function top(title, sub = "", act = "") { $("title").textContent = title; document.title = `${title} | Lanepick`; $("sub").innerHTML = sub; $("topact").innerHTML = act; }
function drawFrame() {
  $("lanes").innerHTML = LANES.map(([id, n]) => `<button data-lane="${id}" aria-label="${n}" title="${n}" aria-pressed="${id === S.lane}">${svg(LANE_ICON[id])}<span>${n}</span></button>`).join("");
  const mine = S.group?.find((p) => p.id === S.mine)?.name || (S.session && S.riotId.split("#")[0]) || "Aussehen";
  $("account").innerHTML = `${icon(resolve(S.look, S.auto).tone)}<span>${esc(mine)}</span>${svg("M4 7h9M19 7h1M4 17h1M11 17h9M19 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0M11 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0")}`;
  const on = config.live && S.session && S.liveOn, l = S.live;
  $("livepill").hidden = !on || view() === "live" || (!l && !S.helper && view() !== "draft");
  $("livepill").className = l ? "on" : "";
  const newest = S.me === S.mine && S.mine ? S.games[0]?.match : "", back = on && !l && S.seen && newest && newest !== S.seen;
  $("livepill").href = back ? "#bilanz" : l ? "#live" : "#einstellungen"; if (back) { $("livepill").hidden = false; $("livepill").className = "on"; }
  $("livepill").textContent = back ? "Rückblick ansehen" : l?.phase === "select" ? "Live: Champ Select" : l?.phase === "game" ? "Live: im Game" : S.helper ? (S.link ? (S.link.old ? "Helfer veraltet" : "Live: bereit") : "Helfer aus") : "Live einrichten";
  $("account").setAttribute("aria-label", mine === "Aussehen" ? "Einstellungen" : `Einstellungen von ${mine}`);
}

// ---------- Draft ----------
const mate = () => (PARTNER[S.lane] ? S.mate : null), foe2 = () => (PARTNER[S.lane] ? S.foe2 : null), team = (...a) => a.flat().filter(Boolean);
const picks = () => rank({ lanes, lane: S.lane, enemy: S.enemy, games: games(), pool: pool(), blocked: team(S.bans, S.foes, foe2()), allies: team(S.allies, mate()), mate: mate(), champs, onlyMine: S.onlyMine });
function drawDraft() {
  $("onlymine").checked = S.onlyMine;
  const list = picks(), sel = list.find((x) => x.champ === S.pick) || list[0], other = me() && S.me !== S.mine;
  top(S.enemy ? `Beste Picks gegen ${name(S.enemy)}` : `Stärkste Picks auf ${laneName[S.lane]}`, `Geschätzte Winrate ${other ? `für ${esc(me().name)} ` : games().length ? "für dich " : ""}auf ${laneName[S.lane]}`);
  drawFoe();
  drawSlots();
  $("ranking").innerHTML = list.slice(0, S.show).map((x) => `<li><button class="pick" data-choose="${x.champ}" aria-pressed="${x === sel}">${art(x.champ)}
      <span><b>${esc(name(x.champ))}</b><strong class="num ${x.wr < 50 ? "low" : ""}">${pct(x.wr)}</strong></span><small>${rowText(x)}</small><i class="chip" data-chip="${x.champ}" hidden></i></button></li>`).join("")
    || `<li class="note">${S.onlyMine ? "Auf dieser Lane kennt die Seite noch keine Champions von dir. Stell deinen Pool zusammen oder verbinde deinen Account." : "Für diese Lane fehlen noch Daten."}</li>`;
  $("more").hidden = list.length <= S.show;
  if (S.enemy) remember("foesSeen", S.enemy);
  if (S.pick) remember("picksSeen", S.pick);
  const inTeam = team(S.allies, mate(), foe2(), S.foes).length, count = { bans: S.bans.length, team: inTeam };
  $("dtabs").innerHTML = [["picks", "Picks"], ["bans", "Bans"], ["team", "Team"], ["build", "Build"]].map(([k, n]) => `<button data-dtab="${k}" aria-pressed="${S.dtab === k}">${n}${count[k] ? ` <small>${count[k]}</small>` : ""}</button>`).join("");
  document.querySelectorAll("[data-panel]").forEach((e) => (e.hidden = e.dataset.panel !== S.dtab));
  $("mine").innerHTML = sel ? `${art(sel.champ)}<div><small>${sel.champ === S.pick ? "Dein Pick" : "Bester Pick für dich"}</small><h2>${esc(name(sel.champ))}</h2><small><span class="big num">${pct(sel.wr)}</span> geschätzt</small><button data-pick="me">Pick wechseln</button>${S.enemy ? `<a class="button main" href="#spielplan">Zum Spielplan</a>` : ""}</div>` : `<div><h2>Noch kein Pick</h2><button class="main" data-pick="me">Champion wählen</button></div>`;
  const near = [...new Set([...(S.picksSeen[S.lane] || []), ...list.slice(0, 8).map((x) => x.champ)])].filter((id) => list.some((x) => x.champ === id)).slice(0, 10), order = list.filter((x) => near.includes(x.champ));
  $("flip").innerHTML = order.map((x) => `<button data-choose="${x.champ}" aria-pressed="${x === sel}">${icon(x.champ)}<span>${esc(name(x.champ))}<small class="num">${pct(x.wr)}</small></span></button>`).join("");
  drawDetail(sel);
  drawNeeds(sel, list);
  drawBans();
  chips(list.slice(0, S.show).map((x) => x.champ));
}
// Die letzten Gegner und Picks je Lane, zum schnellen Hin- und Herwechseln.
function remember(key, id) {
  const l = S[key][S.lane] || [];
  if (l.includes(id)) return;
  S[key] = { ...S[key], [S.lane]: [id, ...l].slice(0, 6) }; save();
}
function drawBans() {
  const list = bans({ lanes, lane: S.lane, games: games(), pool: pool(), pick: S.pick, blocked: team(S.bans, S.allies, S.foes, S.enemy, mate(), foe2(), S.pick) }), own = games().some((g) => g.lane === S.lane);
  $("bans").hidden = !list.length;
  $("bans").innerHTML = list.length ? `<h2>Das würde ich bannen</h2><ol class="banlist">${list.map((b) => `<li>${icon(b.id)}<div><b>${esc(name(b.id))}</b><small>Du gewinnst geschätzt ${pct(b.wr)} dagegen${b.vs.n ? `, selbst ${b.vs.w}:${b.vs.n - b.vs.w}` : ""}. ${pct(b.share)} aller Picks auf ${laneName[S.lane]}.</small></div><button data-ban="${b.id}" aria-label="${esc(name(b.id))} ist gebannt">Ist gebannt</button></li>`).join("")}</ol><p class="soft">${S.pick ? `Gerechnet für ${esc(name(S.pick))}.` : own ? "Gerechnet für deine meistgespielten Champions auf dieser Lane." : pool().length ? "Gerechnet für deinen Champion-Pool." : "Ohne eigene Games zählen die stärksten Champions der Lane."} Harte Matchups, die oft gepickt werden, stehen oben.</p>` : "";
}
// Was hat das Team, was fehlt, und welche deiner Picks bringen es mit?
function drawNeeds(sel, list) {
  const ids = team(S.allies, mate(), sel?.champ), needs = teamNeeds(ids, champs, kits), gap = needs.filter((x) => !x.ok), without = teamNeeds(team(S.allies, mate()), champs, kits).filter((x) => !x.ok);
  const names = (l) => l.map((id) => name(id)).join(", ");
  const tip = without.map((x) => [x, list.filter((p) => x.fits(p.champ)).slice(0, 3).map((p) => p.champ)]).filter(([, l]) => l.length).slice(0, 3);
  $("needs").innerHTML = needs.length ? `<h2>Euer Team</h2><ul class="needs">${needs.map((x) => `<li class="${x.ok ? "ok" : x.soft ? "maybe" : "gap"}"><b>${x.label}</b><small>${x.ok ? esc(names(x.by)) : x.by.length ? `nur ${esc(names(x.by))}` : x.soft ? "wäre ein Bonus" : "fehlt"}</small></li>`).join("")}</ul>
    ${tip.length ? `<h3>Das würde passen</h3><div class="suggest">${tip.map(([x, l]) => `<div><small>${x.label}</small>${l.map((id) => `<button data-choose="${id}">${icon(id)}${esc(name(id))}</button>`).join("")}</div>`).join("")}</div>` : gap.length ? "" : `<p>Alles Wichtige ist da.</p>`}
    <p class="soft">Einschätzung nach den Champion-Kits, mit ${esc(name(sel?.champ))} als deinem Pick.</p>` : `<h2>Euer Team</h2><p class="soft">Trag deine Mitspieler ein, dann steht hier, was dem Team fehlt und welche Picks es mitbringen.</p>`;
}
// Wer gewinnt die Lane? Kommt je Matchup von OP.GG, der Server merkt sich die Antwort einen Tag.
const LANE_WORD = { me: "Lane für dich", even: "Lane even", foe: "Lane für Gegner" };
async function chips(ids) {
  const enemy = S.enemy, lane = S.lane;
  await Promise.all(ids.map(async (id) => {
    const a = await advice(id), el = document.querySelector(`[data-chip="${id}"]`);
    if (!a?.lane || !el || S.enemy !== enemy || S.lane !== lane) return;
    el.className = `chip ${a.lane}`; el.textContent = LANE_WORD[a.lane]; el.hidden = false;
  }));
}
// Seltene Picks spielen oft nur Spezialisten, ihre Winrate wirkt dann besser, als sie für dich wäre. Das gehört dazugesagt.
const shareOf = (id) => (100 * (lanes[S.lane]?.[id]?.n || 0)) / (Object.values(lanes[S.lane] || {}).reduce((s, c) => s + c.n, 0) || 1);
const isRare = (x) => !x.onChamp.n && !pool().includes(x.champ) && shareOf(x.champ) < 1;
const rowText = (x) => x.direct.n && S.enemy ? `du ${x.direct.w}:${x.direct.n - x.direct.w} im Matchup` : x.onChamp.n ? `du ${x.onChamp.w}:${x.onChamp.n - x.onChamp.w} insgesamt` : pool().includes(x.champ) ? "in deinem Pool"
  : S.enemy && x.meta.raw == null ? "online kaum gespielt" : `online ${pct(S.enemy ? x.meta.raw : x.meta.wr)}${isRare(x) ? `, nur ${pct(shareOf(x.champ))} der Picks` : ""}`;
const art = (id) => !champs[id] ? "" : sheets ? (() => { const n = place("c", id) % 30; return `<svg viewBox="${(n % 6) * 640} ${Math.floor(n / 6) * 360} 640 360" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><image href="img/s${Math.floor(place("c", id) / 30)}.webp" width="3840" height="1800"/></svg>`; })() : `<img src="img/s/${Number(id)}.webp" alt="">`;

function drawFoe() {
  const v = S.enemy ? versus(games(), S.lane, S.enemy) : null;
  $("foe").innerHTML = S.enemy ? `${art(S.enemy)}<div><small>Dein Gegner</small><h2>${esc(name(S.enemy))}</h2>
    <small>${v.n ? `Deine Bilanz: <span class="big num">${v.w}:${v.n - v.w}</span>${config.live ? `, im Schnitt ${v.csd >= 0 ? "+" : "−"}${Math.abs(v.csd)} CS` : ""}` : `noch kein eigenes Spiel dagegen auf ${laneName[S.lane]}`}</small>
    <button data-pick="enemy">Gegner wechseln</button></div>` : `<div><h2>Noch kein Gegner</h2><small>Die Liste zeigt die stärksten Picks der Lane.</small><button class="main" data-pick="enemy">Gegner wählen</button></div>`;
}

function drawSlots() {
  const row = (label, key, max, cls = "") => `<div><span>${label}</span>${S[key].map((id) =>
    `<button class="slot ${cls}" data-drop="${key}" data-id="${id}" aria-label="${esc(name(id))} entfernen" title="${esc(name(id))} entfernen">${icon(id)}</button>`).join("")}
    ${S[key].length < max ? `<button class="slot add" data-pick="${key}" aria-label="${label}: Champion hinzufügen">+</button>` : ""}</div>`;
  const other = PARTNER[S.lane], one = (key, label) => `<div class="partner"><span>${label}</span><button class="${S[key] ? "" : "add"}" data-pick="${key}">${S[key] ? `${icon(S[key])}${esc(name(S[key]))}` : "Wählen"}</button>${S[key] ? `<button data-clear="${key}" aria-label="${label} entfernen">Entfernen</button>` : ""}</div>`;
  const what = other === "UTILITY" ? "Support" : "ADC";
  const past = (S.foesSeen[S.lane] || []).filter((id) => id !== S.enemy);
  $("foeslots").innerHTML = (other ? one("foe2", `Enemy ${what}`) : "") + (past.length ? `<div><span>Zuletzt angesehene Gegner</span>${past.map((id) => `<button class="slot" data-foe="${id}" aria-label="Gegen ${esc(name(id))}" title="Gegen ${esc(name(id))}">${icon(id)}</button>`).join("")}</div>` : "");
  $("slots").innerHTML = (other ? one("mate", `Dein ${what}`) : "") + (S.enemy || mate() || foe2() || S.allies.length || S.foes.length || S.bans.length ? `<button data-act="reset">Neuer Draft</button>` : "");
  $("banslots").innerHTML = row("Schon gebannt", "bans", 10, "ban");
  $("teamslots").innerHTML = row(other ? "Rest deines Teams" : "Dein Team", "allies", other ? 3 : 4) + row(other ? "Rest vom Enemy Team" : "Enemy Team", "foes", other ? 3 : 4);
}

const itemLi = (id, extra = "") => items[id] ? `<li>${icon(id, "i")}<span>${esc(items[id].name)}${extra}</span></li>` : "";

function drawDetail(x) {
  if (!x) return void ($("detail").innerHTML = "<h2>Kein Pick ausgewählt</h2>");
  const n = esc(name(x.champ)), foe = S.enemy ? esc(name(S.enemy)) : "";
  const part = (label, v) => { const w = Math.min(50, Math.abs(v) * 5); return `<div><span>${label}</span><i style="--s:${v < 0 ? 50 - w : 50}%;--w:${w}%;--k:var(--${v < 0 ? "down" : "up"})"></i><span class="num ${tone(v)}">${plus(v)}</span></div>`; };
  const p = x.parts;
  const parts = [part(S.enemy ? "Matchup online" : "Stärke online", p.meta),
    x.onChamp.n ? part(`Du mit ${n}`, p.form) : "", x.direct.n && S.enemy ? part(`Du gegen ${foe}`, p.vs) : "",
    p.practice < -0.05 ? part("Wenig Übung", p.practice) : "", x.fit.points ? part("Passt ins Team", p.team) : "", x.pair.n ? part(`Mit ${esc(name(mate()))}`, p.duo) : ""].join("");
  const build = lanes[S.lane]?.[x.champ]?.build;
  const changes = changesFor(x.champ);
  const lg = laneStats(games().filter((g) => g.lane === S.lane && g.champ === x.champ), S.tl);
  const mine = ownItems(games().filter((g) => g.champ === x.champ && g.lane === S.lane), items);
  const sure = S.enemy ? (x.meta.n >= 800 ? "" : x.meta.n >= 150 ? "Mittlere Datenlage" : "Dünne Datenlage, eher eine Tendenz") : "";
  $("detail").innerHTML = `<h2>Warum ${n}${foe ? ` gegen ${foe}` : ""}?</h2>
    <div class="parts">${parts}</div>
    <p class="soft">Prozentpunkte gegenüber einem ausgeglichenen Matchup. ${S.enemy ? `${nf(x.meta.n)} Games online` : `${nf(x.meta.n)} Games online auf dieser Lane`}${sure ? `. ${sure}` : ""}.${x.fit.notes.length ? " " + esc(x.fit.notes.map((t) => t[0].toUpperCase() + t.slice(1)).join(". ")) + "." : ""}</p>
    ${mate() ? `<p>${x.pair.n ? `<b>${n} und ${esc(name(mate()))}</b> gewinnen zusammen ${pct(x.pair.raw)} aus ${nf(x.pair.n)} Games (OP.GG).` : `Für ${n} und ${esc(name(mate()))} zusammen gibt es online zu wenig Daten.`}</p>` : ""}
    ${build ? `<h3>Standard-Build</h3><ul class="items">${[...(build.start || []), build.boots, ...(build.core || []), ...(build.more || [])].filter(Boolean).filter((id, i, a) => a.indexOf(id) === i).map((id) => itemLi(id)).join("")}</ul>
      ${runeList("Runes", build.runes)}${build.skills ? `<p><b>Skill Max:</b> ${esc(build.skills)}</p>` : ""}` : ""}
    ${lg.n >= 2 ? `<p><b>Deine Lane mit ${n}:</b> ${lg.won} gewonnen, ${lg.lost} verloren${lg.g10 != null ? `, ${sgn(lg.g10)} Gold und ${sgn(lg.c10)} CS bei Minute 10` : ""}</p>` : ""}
    <p><a class="button main" href="#spielplan">Spielplan für dieses Matchup</a></p>
    <div id="advice"></div>
    ${changes.length ? `<h3>${foe ? `Gegen ${foe} anpassen` : "Gegen dieses Team anpassen"}</h3><ul class="adapt">${changes.map((c) => `<li>${icon(c.id, "i")}<span><b>${esc(items[c.id].name)}</b> ${esc(c.text)}<small>${esc(c.why)}</small></span></li>`).join("")}</ul>` : ""}
    ${mine.length ? `<h3>Das baust du auf ${n}</h3><ul class="items">${mine.map((r) => itemLi(r.id, `<br><span class="soft num">${r.w} von ${r.n} gewonnen</span>`)).join("")}</ul>` : ""}
    ${!config.live && S.enemy ? `<h3>Ergebnis eintragen</h3><p class="soft">${n} gegen ${foe} gespielt? Das Ergebnis fließt sofort in die Schätzung ein und bleibt in diesem Browser gespeichert.</p>
      <div class="row"><button class="main" data-log="1">Gewonnen</button><button data-log="0">Verloren</button>${S.log.length ? `<button data-act="undo">Letztes zurücknehmen</button>` : ""}</div>` : ""}`;
  loadAdvice(x.champ);
}

// Items, Runen und Tipp speziell für das Matchup kommen live vom Server.
const adviceCache = new Map();
async function advice(champ) {
  const lane = S.lane, enemy = S.enemy, key = [lane, champ, enemy].join();
  if (!config.live || !S.session || !enemy) return null;
  if (!adviceCache.has(key)) adviceCache.set(key, api(`/matchup?lane=${lane}&champ=${champ}&enemy=${enemy}`).catch(() => (adviceCache.delete(key), null)));
  return adviceCache.get(key);
}
async function loadAdvice(champ) {
  const box = $("advice"), a = await advice(champ);
  if (!a || !box?.isConnected) return;
  box.innerHTML = `<h3>Build in diesem Matchup</h3>${a.lane ? `<p><b>${LANE_WORD[a.lane]}</b>${a.solo ? `, Solo Kill ${a.solo === "even" ? "even" : a.solo === "me" ? "für dich" : "für den Gegner"}` : ""}. ${esc(a.style)}.</p>` : ""}
    <ul class="items">${[a.boots, ...a.core].map((id) => itemLi(id)).join("")}</ul>
    ${runeList("Runes", a.runes)}${a.tip ? `<p lang="en">${esc(a.tip)} <span class="soft">(OP.GG)</span></p>` : ""}`;
}

// ---------- Champion-Auswahl ----------
let target = "enemy";
const TITLES = { me: "Dein Champion", enemy: "Gegner auf deiner Lane", allies: "Pick in deinem Team", foes: "Pick im Enemy Team", bans: "Gebannte Champions", pool: "Dein Champion-Pool", jgl: "Enemy Jungler", bg: "Hintergrund wählen", tone: "Farbtöne wählen", aram: "Dein Champion", mate: "Dein Partner auf der Botlane", foe2: "Zweiter Gegner auf der Botlane", afoes: "Gegner in diesem Game" };
function openPicker(t) {
  target = t;
  $("pickertitle").textContent = t === "pool" ? `${TITLES.pool} auf ${laneName[S.lane]}` : TITLES[t];
  $("search").value = "";
  drawGrid();
  $("picker").showModal();
  $("search").focus();
}
function drawGrid() {
  const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
  const q = norm($("search").value);
  const at = target === "jgl" ? "JUNGLE" : ["mate", "foe2"].includes(target) ? PARTNER[S.lane] : S.lane, share = (id) => lanes[at]?.[id]?.n || 0;
  const on = target === "pool" ? pool() : target === "enemy" ? [S.enemy] : target === "me" ? [S.pick] : ["jgl", "mate", "foe2"].includes(target) ? [S[target]] : target === "aram" ? [S.aram] : target === "bg" ? [S.look.bc] : target === "tone" ? [S.look.fc] : S[target];
  const total = Object.values(lanes[at] || {}).reduce((s, c) => s + c.n, 0);
  const list = Object.keys(champs).map(Number).filter((id) => norm(champs[id].name).includes(q));
  // Beim Lane-Gegner stehen die üblichen Champions der Lane vorn, sonst alphabetisch.
  const common = (id) => ["enemy", "me", "pool", "jgl", "mate", "foe2"].includes(target) && share(id) > total * 0.004;
  list.sort((a, b) => common(b) - common(a) || champs[a].name.localeCompare(champs[b].name, "de"));
  $("grid").innerHTML = list.map((id) => `<button data-champ="${id}" aria-pressed="${on.includes(id)}">${icon(id)}${esc(name(id))}</button>`).join("") || "<p>Kein Champion mit diesem Namen.</p>";
}
function choose(id) {
  const toggle = (a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]);
  $("search").value = ""; // bei mehreren hintereinander sofort den nächsten Namen tippen
  if (target === "enemy") { S.enemy = id; if (view() === "draft") S.pick = null; $("picker").close(); }
  else if (target === "me") { S.pick = id; $("picker").close(); }
  else if (target === "mate" || target === "foe2") { S[target] = id; $("picker").close(); }
  else if (target === "jgl") { S.jgl = id; $("picker").close(); }
  else if (target === "aram") { S.aram = id; S.aug = null; $("picker").close(); }
  else if (target === "bg") { Object.assign(S.look, { b: "own", bc: id }); $("picker").close(); }
  else if (target === "tone") { Object.assign(S.look, { f: "own", fc: id }); $("picker").close(); }
  else if (target === "pool") { S.pool = { ...S.pool, [S.lane]: toggle(pool()) }; drawGrid(); }
  else if (target === "afoes") { S.afoes = toggle(S.afoes).slice(0, 5); drawGrid(); }
  else if (target === "bans") { S.bans = toggle(S.bans).slice(0, 10); drawGrid(); }
  else { S[target] = toggle(S[target]).slice(0, 4); $("picker").close(); }
  save(); draw();
}

// ---------- Spielplan ----------
const TABS = [["lane", "Lane"], ["jungle", "Enemy Jungle"], ["late", "Mid & Late"], ["kit", "Skills & Build"]];
const SUMS = { 1: "Cleanse", 3: "Exhaust", 4: "Flash", 6: "Ghost", 7: "Heal", 11: "Smite", 12: "Teleport", 14: "Ignite", 21: "Barrier" };
let planAdvice = { key: "", data: null };
// Du links, Gegner rechts. Auf der Botlane stehen beide Partner gleich mit dabei.
function versusHead(id, mid) {
  const other = PARTNER[S.lane], w = other === "UTILITY" ? "Support" : "ADC", chip = (key, text) => (other ? `<button class="mate" data-pick="${key}">${S[key] ? icon(S[key]) : ""}<span><small>${text}</small>${S[key] ? esc(name(S[key])) : "Wählen"}</span></button>` : "");
  const side = (cid, pick, text, mateKey, mateText) => `<div class="vside ${pick === "enemy" ? "is-foe" : "is-me"}">${art(cid)}<div><small>${text}</small><b>${esc(champs[cid]?.name || "Noch offen")}</b><button data-pick="${pick}">${champs[cid] ? "Wechseln" : "Wählen"}</button>${chip(mateKey, mateText)}</div></div>`;
  return `<section class="versus">${side(id, "me", `Du, ${laneName[S.lane]}`, "mate", `Dein ${w}`)}<div class="mid">${mid}</div>${side(S.enemy, "enemy", "Gegner", "foe2", `Enemy ${w}`)}</section>`;
}

// ---------- Live: eine Seite mit genau dem, was gerade zählt ----------
const linkState = () => !S.helper ? `<p class="state"><i></i><span><b>Champ Select: noch nicht eingerichtet.</b> Laufende Games erkennt die Seite trotzdem.</span></p>`
  : !S.link ? `<p class="state"><i></i><span><b>Der Helfer läuft gerade nicht.</b> Öffne <b>lanepick-live.cmd</b>, dann ist die Champ Select live dabei.</span></p>`
  : S.link.old ? `<p class="state warn"><i></i><span><b>Dein Helfer ist veraltet.</b> Lade ihn neu herunter, sonst fehlen zum Beispiel Custom Games.</span></p>`
  : `<p class="state on"><i></i><span><b>Alles bereit.</b> Der Helfer ist verbunden. Starte deine Queue, der Rest passiert hier von selbst.</span></p>`;
function drawLive() {
  const v = $("v-live"), l = S.live;
  if (!l) return drawHome(v);
  const id = S.pick ?? picks()[0]?.champ, me = champs[id], foe = champs[S.enemy], game = l.phase === "game", stage = game ? 3 : !S.pick ? (l.foes.some((f) => f.c) ? 1 : 0) : 2;
  const steps = `<ol class="steps">${["Bannen", "Picken", "Vorbereiten", "Spielen"].map((t, i) => `<li ${i === stage ? 'aria-current="step"' : ""} class="${i < stage ? "done" : ""}">${t}</li>`).join("")}</ol>`;
  if (l.mode === "other" || !me) { top("Live"); v.innerHTML = `<p class="note">Für diesen Modus hat Lanepick keine Empfehlungen.</p>`; return; }
  const d = foe && id !== S.enemy ? planData(id) : null, my = lanes[S.lane]?.[id], b = d?.a?.core?.length ? { ...my?.build, ...Object.fromEntries(Object.entries(d.a).filter(([, x]) => (Array.isArray(x) ? x.length : x))) } : my?.build;
  top(stage === 0 ? "Wen bannst du?" : stage === 1 ? "Wen pickst du?" : foe ? `${me.name} gegen ${foe.name}` : `${me.name} auf ${laneName[S.lane]}`,
    stage < 2 ? `Auf ${laneName[S.lane]}, füllt sich live aus der Champ Select` : d ? `${d.p.lead}. ${pct(d.m.wr)} erwartete Winrate${d.m.n ? ` aus ${nf(d.m.n)} Games` : ", geschätzt"}` : "Der Gegner fehlt noch. Sobald er zu sehen ist, geht es hier weiter.");
  const banned = team(S.bans, S.allies, S.foes, S.enemy, mate(), foe2());
  // Was du selbst picken sollst, steht nicht gleichzeitig als Ban da.
  const pickList = stage < 2 ? picks().slice(0, 6) : [], banList = stage === 0 ? bans({ lanes, lane: S.lane, games: games(), pool: pool(), pick: null, blocked: [...banned, ...pickList.map((x) => x.champ)] }).slice(0, 3) : [];
  const change = stage >= 2 ? changesFor(id).slice(0, 3) : [], notes = foe ? noteList(S.notes[`${S.lane}:${id}:${S.enemy}`]).slice(0, 2) : [];
  const row = (t, ids) => (ids?.filter(Boolean).length ? `<div><small>${t}</small><ul class="items">${ids.filter(Boolean).map((x) => itemLi(x)).join("")}</ul></div>` : "");
  v.innerHTML = `${steps}
    ${banList.length ? `<section class="box"><h2>Ban-Vorschläge</h2><ol class="banlist">${banList.map((x) => `<li>${icon(x.id)}<div><b>${esc(name(x.id))}</b><small>Du gewinnst geschätzt ${pct(x.wr)} dagegen, ${pct(x.share)} aller Picks auf ${laneName[S.lane]}</small></div></li>`).join("")}</ol></section>` : ""}
    ${pickList.length ? `<h2>${S.enemy ? `Deine besten Picks gegen ${esc(foe.name)}` : "Deine besten Picks"}</h2><ol class="cards">${pickList.map((x) => `<li><button class="pick" data-choose="${x.champ}">${art(x.champ)}<span><b>${esc(name(x.champ))}</b><strong class="num ${x.wr < 50 ? "low" : ""}">${pct(x.wr)}</strong></span><small>${rowText(x)}</small></button></li>`).join("")}</ol>${pickList.some(isRare) ? `<p class="soft">Selten gepickte Champions spielen oft nur Spezialisten. Ohne Übung liegst du eher unter dieser Winrate.</p>` : ""}` : ""}
    ${stage >= 2 ? `${versusHead(id, d ? `<strong class="big num">${pct(d.m.wr)}</strong><small>${d.vs.n ? `Du ${d.vs.w}:${d.vs.n - d.vs.w}` : "erwartet"}</small>` : "<b>VS</b>")}
      ${d ? `<section class="box hot"><h2>Dein Plan</h2>${duoFacts(id).map((x) => `<p class="soft">${esc(x)}</p>`).join("")}${coachCards(coachFor(id, d.p, d.rec))}${focusBox()}${notes.length ? `<h3>Deine Notizen</h3>${notes.map((x) => `<p class="quote">${esc(x.t)}</p>`).join("")}` : ""}</section>` : ""}
      <div class="grid2"><section class="box"><h2>Items</h2><div class="build">${row("Start", b?.start)}${row("Core", b?.core)}${row("Boots", [b?.boots])}</div>${b?.skills ? `<p><b>Skill Max:</b> ${esc(b.skills)}</p>` : ""}</section>
        <section class="box">${game || !b?.runes?.length ? "" : `<h2>Vor dem Start einstellen</h2>${runeList("Runes", b.runes)}${runeList("Summoner Spells", b.sums)}`}${change.length ? `<h2>Gegen diese Gegner</h2><ul class="adapt">${change.map((c) => `<li>${icon(c.id, "i")}<span><b>${esc(items[c.id].name)}</b> ${esc(c.text)}<small>${esc(c.why)}</small></span></li>`).join("")}</ul>` : game ? `<h2>Gegen diese Gegner</h2><p>Der übliche Build passt hier ohne Änderung.</p>` : ""}</section></div>
      ${foe ? `<p><a class="button" href="#spielplan">Ganzen Spielplan öffnen</a></p>` : ""}` : ""}`;
}
// Gerade kein Game: Status, letzter Rückblick und Wochenziel
function drawHome(v) {
  const all = S.me === S.mine ? games() : [];
  top("Bereit für das nächste Game?", "Startet deine Champ Select oder dein Game, wechselt diese Seite von selbst.");
  v.innerHTML = `<section class="box" id="linkbox">${config.live ? `${S.session ? linkState() : `<p class="state"><i></i><span><b>Noch nicht angemeldet.</b> Mit deiner Riot-ID erkennt die Seite deine Games.</span></p>`}` : `<p class="state"><i></i><span><b>Das ist die Vorschau.</b> Live geht es nur in der Online-Version mit Anmeldung.</span></p>`}
      <div class="row">${config.live && !S.session ? `<a class="button main" href="#anmeldung">Anmelden</a>` : ""}${config.live && S.session && (!S.link || S.link.old) ? `<a class="button main" href="#einstellungen">${S.helper ? "Zum Helfer" : "Helfer einrichten"}</a>` : ""}<a class="button" href="#draft">Draft öffnen</a><a class="button" href="#spielplan">Spielplan ansehen</a></div></section>
    ${all.length ? `<div class="grid2 coach">${reviewBox(all, S.tl)}${goalBox(all, S.tl)}</div>` : ""}`;
}
// Alles, was Spielplan und Live über das aktuelle Matchup wissen müssen
function planData(id) {
  const foe = champs[S.enemy], me = champs[id], m = matchup(lanes, S.lane, id, S.enemy), my = lanes[S.lane][id], their = lanes[S.lane][S.enemy];
  const key = [S.lane, id, S.enemy].join(), a = planAdvice.key === key ? planAdvice.data : null;
  const own = games().filter((g) => g.lane === S.lane && g.enemy === S.enemy), rec = laneStats(own, S.tl), vs = tally(own);
  if (planAdvice.key !== key) advice(id).then((data) => { planAdvice = { key, data }; notePlan(); if (data && !document.activeElement?.matches("#note")) { drawIf("spielplan"); drawIf("live"); } });
  return { m, my, their, a, rec, vs, p: gameplan({ lane: S.lane, me, foe, wr: m.wr, my, their, kits: { me: kits[id], foe: kits[S.enemy] }, items, advice: a, record: rec }) };
}
// Merkt sich, welche Einschätzung du im Game gesehen hast. Daran misst sich danach der Plan-Vergleich.
function notePlan() {
  if (S.live?.phase !== "game" || S.live.mode !== "rift" || !champs[S.pick] || !champs[S.enemy] || S.pick === S.enemy) return;
  const x = { t: Date.now(), l: S.lane, c: S.pick, e: S.enemy, m: planData(S.pick).p.mode }, same = (p) => p.l === x.l && p.c === x.c && p.e === x.e && x.t - p.t < 54e5;
  // t = zuerst gesehen, u = zuletzt gesehen. So passt der Eintrag auch zu einem Rematch direkt danach.
  S.plans = [{ ...x, t: S.plans.find(same)?.t || x.t, u: x.t }, ...S.plans.filter((p) => !same(p))].slice(0, 20);
  save();
}
const planFor = (g) => S.plans.find((p) => p.l === g.lane && p.c === g.champ && p.e === g.enemy && p.u > g.ts - 9e5 && p.t < g.ts + (g.x?.l || 60) * 6e4);
const checkOf = (g, tl) => planCheck({ g, t: tl[g.match], lanes, champs, kits, items, mode: planFor(g)?.m });
// Was auf dieser Lane zuletzt am häufigsten vom Plan abwich
const trendOf = (all, tl, lane) => planTrend(all.filter((g) => g.lane === lane && tl[g.match]?.v).sort((a, b) => b.ts - a.ts).slice(0, 10).map((g) => checkOf(g, tl)));
function focusBox() {
  const f = S.me === S.mine && config.live ? trendOf(games(), S.tl, S.lane) : null;
  return f ? `<div class="nextgoal"><span><b>Dein Fokus: ${esc(f.title)}.</b> Das hast du in ${f.miss} von ${f.n} Games verpasst. ${esc(f.tip)}</span></div>` : "";
}
function drawPlan() {
  const v = $("v-spielplan"), id = S.pick ?? picks()[0]?.champ, foe = champs[S.enemy], me = champs[id];
  const my = lanes[S.lane][id];
  const head = (mid) => versusHead(id, mid);
  if (me && !foe) return drawHalfPlan(v, id, me, my, head);
  if (!me || !foe || id === S.enemy) { top("Spielplan"); return void (v.innerHTML = head("<b>VS</b>") + `<p class="note">Wähl zwei verschiedene Champions, dann entsteht hier dein Spielplan.</p>`); }
  const { m, their, a, rec, vs, p } = planData(id);
  top(`${me.name} gegen ${foe.name}`, `${p.lead}. ${pct(m.wr)} erwartete Winrate${m.n ? ` aus ${nf(m.n)} Games online` : ", geschätzt aus der Stärke beider Champions"}`);
  const meter = ([n, x, src]) => `<li><span>${n}<small>${src}</small></span><i style="--p:${50 - x * 50}%"></i><span class="who ${x > 0.12 ? "up" : x < -0.12 ? "down" : "soft"}">${x > 0.12 ? "Du" : x < -0.12 ? esc(foe.name) : "Even"}</span></li>`;
  const rich = (x) => (my?.build?.core || []).filter((i) => items[i]).reduce((t, i) => t.replace(esc(items[i].name), `<span class="ref">${icon(i, "i")}${esc(items[i].name)}</span>`), esc(x));
  const list = (l, cls) => `<ul class="${cls}">${l.map((x) => `<li>${rich(x)}</li>`).join("")}</ul>`;
  const phases = (ps) => `<ol class="phases">${ps.map((x) => `<li><header><time>${x.time}</time><h3>${esc(x.title)}</h3></header><div>${list(x.do, "do")}${list(x.watch, "watch")}</div></li>`).join("")}</ol>`;
  const box = (t, l, cls = "") => (l?.length ? `<section class="box ${cls}"><h3>${t}</h3>${list(l, "tips")}</section>` : "");
  const note = `${S.lane}:${id}:${S.enemy}`;
  const body = {
    lane: () => `${duoBox(id, true)}${phases(p.phases)}<div class="grid3">${box("Wave Management", p.waves)}${box("Deine Ziele", p.goals)}${box(`Gegen ${esc(foe.name)}`, kits[S.enemy]?.foe)}</div>
      ${S.lane === "UTILITY" || S.lane === "BOTTOM" ? `<p class="soft">Die Lane-Wertung vergleicht dich mit deinem direkten Gegenüber. In der Botlane entscheidet das Duo mit.</p>` : ""}`,
    jungle: () => drawJungle(),
    late: () => `${phases(p.later)}<div class="grid3">${box("Roams und Map", p.roam)}<section class="box"><h3>Teamfights</h3><p>${esc(p.fight)}</p></section>${box(`Mit ${esc(me.name)}`, kits[id]?.me)}</div>
      <section class="box"><h3>Winrate nach Spieldauer</h3><p class="soft">In Minuten, farbig ${esc(me.name)}, weiß ${esc(foe.name)}. Die Balken beginnen bei 40 %.</p><ol class="curve">${p.curve.map((c) => `<li><span>${c.label}</span><div>${curveLine(c.me, "var(--acc)")}${curveLine(c.foe, "rgba(255,255,255,.6)")}</div></li>`).join("")}</ol></section>`,
    kit: () => `<div class="grid2">${spells(foe, kits[S.enemy], p.theirKey, their?.build?.order, "Diesen Skill tracken")}${spells(me, kits[id], p.myKey, my?.build?.order, "Diesen Skill aufheben")}</div>${buildBox(me, a?.core?.length ? { ...a, more: a.more || [] } : my?.build, Boolean(a?.core?.length))}`,
  };
  v.innerHTML = `${head(`<strong class="big num">${pct(m.wr)}</strong><small>${vs.n ? `Du ${vs.w}:${vs.n - vs.w} gegen ${esc(foe.name)}` : "Noch kein eigenes Game"}</small>`)}
    <div class="intro"><section class="box"><h2>Wer gewinnt was?</h2><ol class="meters">${p.meters.map(meter).join("")}</ol></section>
      <section class="box hot"><h2>Darauf kommt es an</h2>${coachCards(coachFor(id, p, rec))}${a?.tip ? `<p lang="en"><b>OP.GG:</b> ${esc(a.tip)}</p>` : ""}</section></div>
    <div class="tabs" role="group" aria-label="Teil des Spielplans">${TABS.map(([k, n]) => `<button data-tab="${k}" aria-pressed="${S.tab === k}">${n}</button>`).join("")}</div>
    <div class="tabbody">${body[S.tab]()}</div>
    <section class="box" id="notes"><h2>Deine Notizen gegen ${esc(foe.name)}</h2>
      <form id="noteform"><label for="note">Was lief schlecht, was willst du wissen?</label><textarea id="note" rows="2" maxlength="400" data-key="${note}" placeholder="Zum Beispiel: Ich sterbe immer Level 6. Was mache ich gegen sein W?">${esc(S.draftNote)}</textarea><button class="main">Speichern und Tipp zeigen</button></form>
      <ol class="notes">${noteList(S.notes[note]).map((x, i) => { const a2 = answer(x.t, { me, foe, meKit: kits[id], foeKit: kits[S.enemy], lane: S.lane, items, plan: p }); return `<li><div><p class="quote">${esc(x.t)}</p><button data-unnote="${i}" data-key="${note}" aria-label="Notiz löschen: ${esc(x.t.slice(0, 40))}">Löschen</button></div>${a2.tips.map(([h, t]) => `<h4>${esc(h)}</h4><p>${rich(t)}</p>`).join("")}</li>`; }).join("")}</ol>
      <p class="soft">Notizen bleiben in diesem Browser. Die Tipps kommen aus Skill-Daten und Faustregeln der Seite, nicht von einer KI. Zeiten gelten für Normal und Ranked in Season 2026, Item-Zeitpunkte sind Schätzungen.</p></section>`;
}
const coachFor = (id, plan, record) => { const o = PARTNER[S.lane], row = (l, c) => lanes[l]?.[c]?.len;
  return coach({ lane: S.lane, me: id, mate: mate(), foe: S.enemy, foe2: foe2(), jgl: S.jgl, champs, kits, plan, record, len: o ? [row(S.lane, id), row(o, S.mate), row(S.lane, S.enemy), row(o, S.foe2)] : [] }); };
const coachCards = (l) => `<ol class="cards2">${l.map(([t, x]) => `<li><b>${esc(t)}</b><p>${esc(x)}</p></li>`).join("")}</ol>`;
// Auf der Botlane kommt der meiste Schaden vom Enemy ADC, auch wenn du Support spielst.
const threat = () => champs[S.lane === "UTILITY" && foe2() ? foe2() : S.enemy];
const changesFor = (id) => adapt(champs[id], threat(), team(S.enemy, foe2(), S.foes).map((c) => champs[c]).filter(Boolean), items, lanes[S.lane]?.[id]?.build, champs[S.lane === "UTILITY" ? S.enemy : foe2()]);
// Noch kein Gegner bekannt, zum Beispiel mitten in der Champ Select: Alles zeigen, was schon feststeht.
function drawHalfPlan(v, id, me, my, head) {
  const likely = Object.entries(lanes[S.lane]).filter(([c]) => Number(c) !== id && !team(S.bans, S.allies, mate(), foe2()).includes(Number(c))).sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([c]) => ({ id: Number(c), ...matchup(lanes, S.lane, id, Number(c)) }));
  top(`Spielplan für ${me.name}`, S.live?.phase === "select" ? "Der Gegner fehlt noch. Sobald er zu sehen ist, füllt sich der Rest von selbst." : "Wähl deinen Gegner, dann kommt der Rest dazu.");
  v.innerHTML = `${head("<b>VS</b>")}<div class="tabbody">${duoBox(id)}<section class="box"><h3>Diese Gegner kommen am häufigsten</h3><div class="likely">${likely.map((x) => `<button data-foe="${x.id}">${icon(x.id)}<span>${esc(name(x.id))}<small class="num ${tone(x.wr - 50)}">${pct(x.wr)} für dich</small></span></button>`).join("")}</div></section>
    <div class="grid2">${spells(me, kits[id], keySpell(kits[id]), my?.build?.order, "Diesen Skill aufheben")}${kits[id]?.me?.length ? `<section class="box"><h3>Mit ${esc(me.name)}</h3><ul class="tips">${kits[id].me.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}</div>${buildBox(me, my?.build, false)}</div>`;
}
const duoOf = (id) => duoPlan({ lane: S.lane, me: id, mate: S.mate, foe: S.enemy, foe2: S.foe2, champs, kits, pair: duo(lanes, S.lane, id, S.mate), enemyPair: duo(lanes, S.lane, S.enemy, S.foe2) });
const duoFacts = (id) => (PARTNER[S.lane] ? duoOf(id).facts : []);
// short: Im Spielplan stehen Partner und Tipps schon oben, da reichen die Winrates beider Duos.
function duoBox(id, short = false) {
  const other = PARTNER[S.lane];
  if (!other) return "";
  const d = duoOf(id);
  const slot = (c, key, text) => `<button class="slotline ${key === "foe2" ? "is-foe" : ""}" data-pick="${key}">${c ? icon(c) : ""}<span><small>${text}</small>${c ? esc(name(c)) : "Wählen"}</span></button>`, w = other === "UTILITY" ? "Support" : "ADC";
  return `<section class="box hot"><h3>2v2 auf der Botlane</h3>${short ? "" : `<div class="row">${slot(S.mate, "mate", `Dein ${w}`)}${slot(S.foe2, "foe2", `Enemy ${w}`)}</div>`}
    ${d.facts.map((x) => `<p>${esc(x)}</p>`).join("")}${short ? "" : `<ul class="tips">${d.tips.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`}${d.open.length ? `<p class="soft">Noch offen: ${esc(d.open.join(" und "))}. Bis dahin zählt nur, was schon feststeht.</p>` : ""}</section>`;
}
const curveLine = (x, k) => (x == null ? "<i></i><span class=\"soft\">fehlt</span>" : `<i style="--w:${Math.max(2, Math.min(100, (x - 40) * 5))}%;--k:${k}"></i><span class="num">${pct(x)}</span>`);
function spells(c, kit, key, order, hint) {
  return `<section class="box"><h3>${esc(c.name)}</h3>${order ? `<p class="order" aria-label="Skill-Reihenfolge ${[...order].join(", ")}">${[...order].slice(0, 11).map((k, i) => `<span class="${k === "R" ? "r" : ""}"><small>${i + 1}</small>${esc(k)}</span>`).join("")}</p>` : ""}
    <ul class="spells">${(kit?.s || []).map(([n, cd, tags], i) => `<li class="${key?.key === "QWER"[i] ? "key" : ""}"><b class="k">${"QWER"[i]}</b><span><b>${esc(n)}</b><small>${tags.map(esc).join(", ") || "Damage"}${key?.key === "QWER"[i] ? `. ${hint}` : ""}</small></span><span class="num">${esc(cd)} s</span></li>`).join("")}</ul></section>`;
}
function buildBox(me, b, live) {
  if (!b) return "";
  const row = (t, ids) => (ids?.filter(Boolean).length ? `<div><small>${t}</small><ul class="items">${ids.filter(Boolean).map((x) => itemLi(x)).join("")}</ul></div>` : "");
  return `<section class="box"><h3>${live ? "Build in genau diesem Matchup" : `Standard-Build für ${esc(me.name)}`}</h3><div class="build">${row("Start", b.start)}${row("Core", b.core)}${row("Boots", [b.boots])}${row("Danach", b.more)}</div>
    ${runeList("Runes", b.runes)}${runeList("Summoner Spells", b.sums)}${b.skills ? `<p><b>Skill Max:</b> ${esc(b.skills)}</p>` : ""}</section>`;
}

// ---------- Enemy Jungle ----------
const SPOT = { T: [13, 17], E: [48, 21], R: [31, 34], M: [50, 50], O: [21, 48], r: [69, 66], e: [79, 52], U: [85, 86], o: [52, 79], B: [88, 12], b: [12, 88] };
function drawJungle() {
  const jid = S.lane === "JUNGLE" ? S.enemy : S.jgl, j = champs[jid], mine = S.me === S.mine;
  const heat = jungleHeat(games().filter((g) => S.tl[g.match]), S.tl), lane = jungleHeat(games().filter((g) => g.lane === S.lane && S.tl[g.match]), S.tl);
  const tr = tracking(S.lane, S.start, j, kits[jid], lanes.JUNGLE?.[jid]), first = S.start || "bot", now = phaseAt(first, S.minute), real = S.start === "own" && heat.n >= 5;
  const zones = real ? heat.minutes[S.minute - 1].zones : (S.start === "own" ? {} : now.zones);
  const max = Math.max(0.01, ...Object.values(zones));
  const spots = Object.entries(zones).filter(([z]) => SPOT[z]).map(([z, x]) => `<circle cx="${SPOT[z][0]}" cy="${SPOT[z][1]}" r="${5 + 7 * (x / max)}" fill="#ff5d4a" fill-opacity="${0.25 + 0.6 * (x / max)}"/>${real ? `<text x="${SPOT[z][0]}" y="${SPOT[z][1] + 1.6}">${Math.round(x * 100)}%</text>` : ""}`).join("");
  const text = Object.entries(zones).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([z, x]) => ZONES[z] + (real ? ` ${Math.round(x * 100)} %` : "")).join(", ");
  const starts = [["bot", "Start Botside"], ["top", "Start Topside"], ["own", "Aus deinen Games"]];
  const job = S.tlJob ? `<p class="soft" role="status">Deine Games werden ausgewertet: ${S.tlJob.done} von ${S.tlJob.total}.</p>` : "";
  const danger = lane.n >= 5 ? `<h4>Wann war er bei dir?</h4><ol class="danger">${lane.minutes.map((x, i) => `<li style="--h:${Math.round(x.near * 100)}%" title="Minute ${i + 1}: in ${Math.round(x.near * 100)} % deiner Games in deiner Nähe"><i></i><span>${i + 1}</span></li>`).join("")}</ol><p class="soft">Anteil deiner ${lane.n} Games auf ${laneName[S.lane]}, in denen er in der Minute in deiner Nähe stand.</p>` : "";
  return `<div class="jungle"><section class="box"><h3>Wo ist er wahrscheinlich?</h3>
      <div class="seg3" role="group" aria-label="Grundlage">${starts.map(([k, n]) => `<button data-start="${k}" aria-pressed="${(S.start || "bot") === k}">${n}</button>`).join("")}</div>
      <svg class="map" viewBox="0 0 100 100" role="img" aria-label="Karte, Minute ${S.minute}: ${esc(text) || "keine Daten"}"><rect width="100" height="100" rx="6" fill="#14231f"/><path d="M8 8 92 92" stroke="#2f6f86" stroke-width="9" stroke-linecap="round"/>
        <g fill="none" stroke="#c9b98a" stroke-opacity=".55" stroke-width="3.4" stroke-linejoin="round"><path d="M12 88V12H88"/><path d="M12 88H88V12"/><path d="M12 88 88 12"/></g>
        <rect x="4" y="82" width="14" height="14" rx="3" fill="#3f8fd8"/><rect x="82" y="4" width="14" height="14" rx="3" fill="#d8503f"/>${spots}<g class="tag"><text x="11" y="90.6">Du</text><text x="89" y="12.6">Enemy</text><text x="32" y="27">Grubs</text><text x="69" y="76">Dragon</text></g></svg>
      <label class="slide" for="minute"><span id="minlabel">Minute ${S.minute}</span><input id="minute" type="range" min="1" max="14" value="${S.minute}"></label>
      <p><b>${S.start === "own" ? (real ? "In deinen Games" : "Noch zu wenig Daten") : now.title}</b><br>${S.start === "own" ? (real ? `${text}. Grundlage sind ${heat.n} Games.` : mine && config.live ? "Dafür braucht die Seite mindestens fünf ausgewertete Games von dir." : "Das geht nur mit deinem eigenen, angemeldeten Account.") : esc(now.text)}</p>${job}
      <p class="soft">Die Karte zeigt deine Base immer unten links. Die Wege folgen den Camp-Zeiten, ein Jungler kann jederzeit abweichen.</p></section>
    <div class="stack">${S.lane === "JUNGLE" ? "" : `<section class="box row between"><div class="who">${j ? icon(jid) : ""}<span><small>Enemy Jungler</small><b>${j ? esc(j.name) : "Noch nicht gewählt"}</b></span></div><button data-pick="jgl">${j ? "Wechseln" : "Wählen"}</button></section>`}
      ${tr.champ.length ? `<section class="box hot"><h3>${esc(j.name)}</h3><ul class="tips">${tr.champ.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
      ${lane.n >= 5 ? `<section class="box hot"><h3>Deine Games</h3><p>${lane.ganks.length ? `Bei ${lane.ganks.length} von ${lane.deaths} Toden vor Minute 15 war er beteiligt, am häufigsten um Minute ${lane.worst.join(" und ")}.` : "Er war an keinem deiner frühen Tode beteiligt."}${heat.start.n >= 5 ? ` Gestartet ist er in ${heat.start.top} von ${heat.start.n} Games auf der Topside.` : ""}</p>${danger}</section>` : ""}
      <section class="box"><h3>So erkennst du seinen Weg</h3><ul class="tips">${tr.read.map((x) => `<li>${x}</li>`).join("")}</ul></section>
      <section class="box"><h3>Wards auf ${laneName[S.lane]}</h3><p>Er kommt über ${tr.ganks}. ${tr.safe}</p><ul class="tips">${tr.wards.map((x) => `<li>${x}</li>`).join("")}</ul></section></div></div>
    <section class="box"><h3>Sein Weg nach Minuten</h3><ol class="path">${route(first === "own" ? "bot" : first).map((x) => `<li class="${S.start !== "own" && S.minute >= x.from && S.minute < x.to ? "on" : ""}"><time>${x.from}:00</time><b>${x.title}</b><span>${x.text}</span></li>`).join("")}</ol></section>`;
}
document.addEventListener("input", (e) => {
  if (e.target.id !== "minute") return;
  S.minute = Number(e.target.value);
  document.querySelector(".tabbody").innerHTML = drawJungle();
  $("minute").focus();
});

// Zeitverläufe der neuesten eigenen Games nachladen, nacheinander und nur einmal je Game.
const TL_MAX = 40;
async function loadTimelines() {
  if (S.tlJob || S.sync || !S.key || S.me !== S.mine) return;
  const id = S.mine, wanted = S.games.filter((g) => g.x?.me && g.x.foe).slice(0, TL_MAX), open = wanted.filter((g) => { const t = S.tl[g.match]; return t === undefined || (t && t.v !== timelineVersion(g.x)); });
  const keep = new Set(wanted.map((g) => g.match));
  S.tl = Object.fromEntries(Object.entries(S.tl).filter(([k]) => keep.has(k)));
  if (!open.length) return;
  S.tlJob = { done: wanted.length - open.length, total: wanted.length };
  for (const g of open) {
    try { S.tl[g.match] = readTimeline(await api("/timeline?match=" + encodeURIComponent(g.match), null, true), g.x); }
    catch (e) {
      if (e.error === "wait") { await new Promise((ok) => setTimeout(ok, (e.retryAfter || 10) * 1000)); open.push(g); if (S.mine !== id) break; continue; }
      if (["key", "session"].includes(e.error) || !e.error) break;
      S.tl[g.match] = null;
    }
    if (S.mine !== id) break;
    S.tlJob.done++;
    if (g === S.games[0]) drawIf("live");
    if (S.tlJob.done % 5 === 0) { save(); if (S.tab === "jungle") drawIf("spielplan"); }
  }
  S.tlJob = null;
  save(); if (!document.activeElement?.matches("input,textarea")) { drawIf("bilanz"); drawIf("spielplan"); drawIf("live"); }
}
document.addEventListener("input", (e) => { if (e.target.id === "note") S.draftNote = e.target.value; });
function addNote(form) {
  const f = form.querySelector("#note"), t = f.value.trim();
  if (!t) return f.focus();
  S.notes = { ...S.notes, [f.dataset.key]: [{ t, ts: Date.now() }, ...noteList(S.notes[f.dataset.key])].slice(0, 30) };
  S.draftNote = ""; save(); f.blur(); draw(); $("note").focus({ preventScroll: true });
}

// ---------- Bilanz ----------
const wrBar = (r, label, img) => `<li>${img ?? ""}<span>${label}</span><i style="--w:${r.wr}%;--k:var(--${r.wr >= 50 ? "up" : "down"})"></i><span class="num">${pct(r.wr, 0)} <span class="soft">${r.w}:${r.n - r.w}</span></span></li>`;
const champBar = (r) => wrBar(r, esc(name(r.id)), icon(r.id));
const msg = () => (S.msg ? `<p class="note bad" role="alert">${esc(S.msg)}</p>` : "");
const me = () => S.group?.find((p) => p.id === S.me);

const loginForm = (t, tag = "h2") => `<form class="formbox" id="login"><${tag}>${t}</${tag}>${msg()}<div class="wide"><label for="riotid">Riot-ID<input id="riotid" type="text" value="${esc(S.riotId)}" placeholder="Name#EUW" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
  <label for="platform">Region<select id="platform">${(config.platforms || ["euw1"]).map((p) => `<option value="${esc(p)}" ${p === S.platform ? "selected" : ""}>${esc(p.replace(/\d$/, "").toUpperCase())}</option>`).join("")}</select></label></div>
  <fieldset><legend>Welchen API-Key hast du?</legend><div class="seg">${[["temp", "Temporär", "24 Stunden"], ["perm", "Dauerhaft", "einmal beantragen"]].map(([v, n, t]) => `<label for="kt-${v}"><input type="radio" name="keytype" id="kt-${v}" value="${v}" ${S.keyType === v ? "checked" : ""}>${n}<small>${t}</small></label>`).join("")}</div></fieldset>
  <label for="key">Dein Riot-API-Key<input id="key" type="password" value="${esc(S.tryKey)}" placeholder="RGAPI-..." autocomplete="off" required></label>
  <details class="hint temp"><summary>So bekommst du ihn sofort</summary><ol><li>Auf <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> mit deinem Riot-Account anmelden.</li><li>Auf der Startseite „Regenerate API Key“ drücken und den Key kopieren.</li></ol>Er gilt 24 Stunden. Danach trägst du einen neuen ein, deine Games bleiben gespeichert.</details>
  <details class="hint perm"><summary>So beantragst du ihn einmalig</summary><ol><li>Auf <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> anmelden und „Register Product“ öffnen.</li><li>„Personal API Key“ wählen und kurz beschreiben, wofür du ihn brauchst.</li><li>Auf die Freigabe von Riot warten und den Key hier eintragen.</li></ol>Er läuft nicht täglich ab. Bis er da ist, nimm den temporären.</details>
  <button class="main">Anmelden</button><p>Key und Anmeldung merkt sich nur dieses Gerät. Der Server lädt damit deine Games und speichert den Key nicht. Dein Riot-Passwort brauchst du nie.</p>${tag === "h1" ? `<p><a href="#draft">Ohne Anmeldung umsehen</a></p>` : ""}</form>`;
const drawLogin = () => { document.title = "Anmelden | Lanepick"; $("v-anmeldung").innerHTML = loginForm("Lanepick", "h1"); };

function drawBilanz() {
  const v = $("v-bilanz"), p = me();
  if (config.live && !p) { top("Deine Bilanz"); v.innerHTML = `<div class="main-col">${S.msg ? loginForm("Anmelden") : "<p>Wird geladen.</p>"}</div>`; return; }
  const all = games(), rows = all.filter((g) => g.lane === S.lane), t = tally(rows), own = !p || p.id === S.mine, tl = own ? S.tl : {}, work = focus(all, tl).slice(0, 5), st = laneStats(rows, tl);
  top(p && !own ? `Bilanz von ${p.name}` : "Deine Bilanz", p ? `${p.tier ? `${esc(p.tier[0] + p.tier.slice(1).toLowerCase())} ${esc(p.division)}, ${p.lp} LP` : "Ohne Rang"}, ${nf(all.length)} Games ausgewertet` : "");
  const sync = S.sync && !S.sync.quiet ? `<div class="note" role="status">${S.sync.wait ? `Riot bremst kurz, weiter in ${S.sync.wait} s.` : "Games werden geladen."} ${nf(S.sync.done)} von ${nf(S.sync.total)}<progress max="${S.sync.total || 1}" value="${S.sync.done}"></progress></div>` : "";
  const byEnemy = summary(rows, "enemy").filter((r) => r.n >= 3);
  const hard = byEnemy.filter((r) => r.wr < 50).sort((a, b) => a.wr - b.wr || b.n - a.n).slice(0, 6), easy = byEnemy.filter((r) => r.wr >= 50).sort((a, b) => b.wr - a.wr || b.n - a.n).slice(0, 6);
  const top2 = autoLook(all), sum = Object.fromEntries(summary(all, "champ").map((r) => [r.id, r]));
  const hero = (id, label, sets) => (sum[id] ? `<div>${art(id)}<div>${label}${own && sets ? `, ${sets}` : ""}<b>${esc(name(id))}</b>${nf(sum[id].n)} Games, ${pct(sum[id].wr, 0)}</div></div>` : "");
  const list = (h, r) => (r.length ? `<section><h3>${h}</h3><ol class="bars">${r.map(champBar).join("")}</ol></section>` : "");
  v.innerHTML = `<aside aria-label="Überblick"><div>${t.n ? `<div class="big num">${pct(t.wr, 0)}</div><p class="soft">aus ${nf(t.n)} Games auf ${laneName[S.lane]}</p>` : `<p>Noch keine Games auf ${laneName[S.lane]}</p>`}</div>
      ${p && !own ? `<button class="main" data-use="${esc(S.mine)}">Zurück zu meinem Account</button>` : p ? `<button class="main" data-act="refresh" ${S.sync ? "disabled" : ""}>Neue Games laden</button><button data-act="older" ${S.sync ? "disabled" : ""}>Ältere Games laden</button>` : ""}
      ${work.length ? `<h2 class="h3">Daran kannst du arbeiten</h2><ol class="goals">${work.map(([t, x]) => `<li>${esc(t)}<p>${esc(x)}</p></li>`).join("")}</ol>` : ""}
      ${p && own && S.keyType === "temp" && !S.badKey ? `<p class="soft">Dein temporärer API-Key gilt höchstens bis ${new Date(S.keyAt + 864e5).toLocaleString("de-DE", { weekday: "long", hour: "2-digit", minute: "2-digit" })}.</p><button data-act="newkey">Key wechseln</button>` : ""}
      ${p && own ? `<button data-act="logout">Abmelden</button>` : ""}</aside>
    <div class="main-col">${S.badKey ? loginForm("API-Key eintragen") : msg()}${sync}
      ${p ? "" : `<p class="note">Diese Vorschau kann keine Riot-Accounts verbinden. Trag Ergebnisse im Draft von Hand ein, sie bleiben in diesem Browser. Das automatische Laden läuft in der Version auf eurem eigenen Server.</p>`}
      ${own ? `<div class="grid2 coach">${reviewBox(all, tl)}${goalBox(all, tl)}</div>` : ""}
      ${all.length ? `<div class="heroes">${hero(top2.tone, "Meistgespielt", S.look.f === "auto" && "gibt die Farben vor")}${hero(top2.bg, "Beste Winrate", S.look.b === "auto" && "gibt den Hintergrund vor")}</div>
        ${t.n ? list(`Deine Champions auf ${laneName[S.lane]}`, summary(rows, "champ").slice(0, 12)) : ""}
        ${profile(st, rows, tl)}
        ${byEnemy.length ? `<div class="two">${list("Dagegen verlierst du", hard)}${list("Dagegen gewinnst du", easy)}</div><p class="soft">Nur Gegner, gegen die du mindestens dreimal gespielt hast.</p>` : ""}
        ${patchBox(rows)}
        <h3>Deine Lanes</h3><ol class="bars txt">${LANES.map(([id, n]) => [n, tally(all.filter((g) => g.lane === id))]).filter(([, r]) => r.n).map(([n, r]) => wrBar(r, n)).join("")}</ol>`
      : `<p class="note">${p ? "Noch keine Games geladen." : "Noch keine Ergebnisse eingetragen."}</p>`}</div>`;
}

// ---------- Rückblick, Wochenziel, Patch-Check ----------
function reviewBox(all, tl) {
  const last = [...all].sort((a, b) => b.ts - a.ts).filter((g) => g.k != null).slice(0, 5), g = last.find((x) => x.match === S.review) || last[0];
  if (!g) return "";
  if (S.seen !== last[0].match) { S.seen = last[0].match; save(); drawFrame(); }
  const c = checkOf(g, tl), has = (k) => c?.rows.some((x) => x.key === k), twice = (x) => (x.goal === "lane" && has("lead")) || (x.goal === "cs" && has("farm")) || (x.goal === "wards" && has("vision"));
  const r = review(g, tl), good = r.good.filter((x) => !twice(x)), bad = r.bad.filter((x) => !twice(x)), next = GOAL_OF[c?.miss?.key] || r.next, tip = c?.miss && GOAL_OF[c.miss.key] ? c.miss.tip : GOALS[next][2], ul = (h, l, cls) => (l.length ? `<div><h3 class="h4">${h}</h3><ul class="${cls}">${l.map((x) => `<li>${esc(x.text)}</li>`).join("")}</ul></div>` : "");
  return `<section class="box review"><h2>Rückblick</h2><div class="lastgames" role="group" aria-label="Game auswählen">${last.map((x) => `<button data-review="${esc(x.match)}" aria-pressed="${x === g}" class="${x.win ? "won" : "lost"}" aria-label="${esc(name(x.champ))} gegen ${esc(name(x.enemy))}, ${x.win ? "Win" : "Loss"}">${icon(x.champ)}<span>${x.win ? "Win" : "Loss"}</span></button>`).join("")}</div>
    <p><b>${[g.champ, g.x?.mt?.[1]].filter(Boolean).map((i) => esc(name(i))).join(" und ")} gegen ${[g.enemy, g.x?.f2?.[1]].filter(Boolean).map((i) => esc(name(i))).join(" und ")}</b> auf ${laneName[g.lane]}, ${g.k}/${g.d}/${g.a}, ${new Date(g.ts).toLocaleDateString("de-DE", { day: "numeric", month: "long" })}</p>
    ${c ? planBox(c, g) : ""}<div class="grid2">${ul(c ? "Lief sonst gut" : "Lief gut", good, "why yes")}${ul(c ? "Hat dich sonst gekostet" : "Hat dich gekostet", bad, "why")}</div>${!c && !r.good.length && !r.bad.length ? "<p>Ein ausgeglichenes Game ohne große Ausreißer.</p>" : ""}${r.story ? `<p>${r.story}</p>` : ""}
    <div class="nextgoal"><span><b>Ziel fürs nächste Game:</b> ${GOALS[next][0]}. ${esc(tip)}</span>${S.goal === next ? "" : `<button data-goal="${next}">Als Wochenziel nehmen</button>`}</div>${tl[g.match] ? "" : `<p class="soft">Für dieses Game liegt noch kein Zeitverlauf vor. Plan-Vergleich, frühe Tode und Gold bei Minute 14 fehlen deshalb.</p>`}</section>`;
}
function planBox(c, g) {
  const word = (x) => (x.state > 0 ? "Geschafft" : x.key === "build" ? "Anders" : x.state < 0 ? "Verpasst" : "Knapp"), seen = planFor(g), done = c.rows.filter((x) => x.state > 0), open = c.rows.filter((x) => x.state < 1).sort((a, b) => (a.key === "build") - (b.key === "build") || a.state - b.state);
  const list = (rows) => `<ol>${rows.map((x) => `<li class="${x.state > 0 ? "ok" : x.state < 0 ? "miss" : "near"}"><span class="planmark">${word(x)}</span><div><b>${esc(x.title)}</b><p><span class="soft">Plan:</span> ${esc(x.plan)}</p><p><span class="soft">Im Game:</span> ${esc(x.real)}</p>${x.state < 0 ? `<p class="tip">Nächstes Mal: ${esc(x.tip)}</p>` : ""}</div></li>`).join("")}</ol>`;
  return `<section class="plancheck"><h3>Plan-Vergleich <span class="soft">${c.ok} von ${c.n} Punkten geschafft</span></h3>${open.length ? list(open) : ""}
    ${done.length ? `<details><summary><span class="up">Geschafft:</span> ${done.map((x) => esc(x.title)).join(", ")}</summary>${list(done)}</details>` : ""}
    <p class="soft">${seen ? "Verglichen mit dem Plan, den du im Game gesehen hast." : "Lanepick war in diesem Game nicht offen, der Plan ist nachgerechnet."}${c.duo ? "" : " Partner oder zweiter Gegner fehlen in den Daten, deshalb zählt nur dein direktes Matchup."} Wo ein Ward stand und ob du in einem Cooldown-Fenster getradet hast, verrät Riot nicht. Das fließt nicht ein.</p></section>`;
}
function goalBox(all, tl) {
  if (!all.some((g) => g.k != null)) return "";
  const tip = suggestGoal(all, tl), key = GOALS[S.goal] ? S.goal : tip, p = progress(key, all, tl, Date.now());
  return `<section class="box"><h2>Dein Wochenziel</h2><p><b>${GOALS[key][0]}</b>, in ${p.wanted} Games diese Woche. ${GOALS[key][2]}</p>
    <div class="goalbar" role="progressbar" aria-label="Wochenziel" aria-valuemin="0" aria-valuemax="${p.wanted}" aria-valuenow="${Math.min(p.done, p.wanted)}">${Array.from({ length: p.wanted }, (_, i) => `<i class="${i < p.done ? "on" : ""}"></i>`).join("")}</div>
    <p>${p.reached ? "Geschafft, stark. " : ""}${p.week.length ? `${p.done} von ${p.week.length} Games diese Woche haben es erfüllt.` : "Diese Woche noch kein Game."}${p.last ? ` Letzte Woche waren es ${pct(p.last.rate, 0)}.` : ""}</p>
    <details><summary>Anderes Ziel wählen</summary><div class="chipsrow">${Object.entries(GOALS).map(([k, [n]]) => `<button data-goal="${k}" aria-pressed="${k === key}">${n}${k === tip ? " (Vorschlag)" : ""}</button>`).join("")}</div></details></section>`;
}
function patchBox(rows) {
  const mine = [...new Set([...summary(rows, "champ").slice(0, 6).map((r) => r.id), ...pool()])].slice(0, 8);
  if (!patch || !mine.length) return "";
  const list = patchCheck(mine, { lanes, lane: S.lane, patch }), cmp = list.some((x) => x.diff != null), ch = list.filter((x) => x.list.length), rest = list.filter((x) => !x.list.length);
  const wr = (x) => (x.now == null ? "" : `<span class="num">${pct(x.now)}</span>${x.diff == null ? "" : ` <span class="num ${tone(x.diff)}">${plus(x.diff)} seit ${esc(x.old.patch)}</span>`}`);
  return `<section class="box"><h2>Patch-Check ${esc(patch.to)}</h2>${ch.length ? `<ul class="patchlist">${ch.map((x) => `<li>${icon(x.id)}<div><b>${esc(name(x.id))}</b> <span class="tag ${x.dir === "Buff" ? "up" : x.dir === "Nerf" ? "down" : ""}">${x.dir}</span> ${wr(x)}<ul>${x.list.map(([t, d]) => `<li class="${d > 0 ? "up" : d < 0 ? "down" : ""}">${esc(t)}</li>`).join("")}</ul></div></li>`).join("")}</ul>` : `<p>Keiner deiner Champions auf ${laneName[S.lane]} wurde seit ${esc(patch.from)} geändert.</p>`}
    ${rest.length ? `<p class="unchanged">${ch.length ? "Ohne Änderung: " : ""}${rest.map((x) => `<span>${icon(x.id)}${esc(name(x.id))} ${wr(x)}</span>`).join("")}</p>` : ""}
    <p class="soft">Werte aus den Spieldateien, kleine Änderungen können fehlen. Maßgeblich sind <a href="https://www.leagueoflegends.com/en-gb/news/game-updates/league-of-legends-patch-${esc(patch.to.replace(".", "-"))}-notes/" target="_blank" rel="noopener">Riots Patch Notes</a>.${cmp ? "" : " Der Vergleich der Winrates startet mit dem nächsten Patch."}</p></section>`;
}

// Laning und Spielweise in Zahlen, nur was wirklich vorliegt.
function profile(st, rows, tl) {
  const tile = (v, l, s = "") => (v == null ? "" : `<li><b class="num">${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ""}</li>`), side = (id) => tally(rows.filter((g) => g.x?.s === id)), blue = side(100), red = side(200), has = (x, f) => (x == null ? null : f(x));
  if (!st.n && !st.details) return "";
  const res = (r) => tally(rows.filter((g) => laneResult(g, tl) === r));
  return `<h3>Deine Laning Phase auf ${laneName[S.lane]}</h3>
    ${st.n ? `<div class="wld" role="img" aria-label="${st.won} Lanes gewonnen, ${st.even} even, ${st.lost} verloren"><i style="flex:${st.won}" class="w">${st.won || ""}</i><i style="flex:${st.even}">${st.even || ""}</i><i style="flex:${st.lost}" class="l">${st.lost || ""}</i></div>
    <p class="soft">${st.won} gewonnen, ${st.even} even, ${st.lost} verloren.${res(1).n ? ` Nach gewonnener Lane holst du ${pct(res(1).wr, 0)} der Games,` : ""}${res(-1).n ? ` nach verlorener ${pct(res(-1).wr, 0)}.` : ""} Von +300 bis −300 Gold bei Minute 14 zählt eine Lane als even. Gewertet werden Games mit geladenem Zeitverlauf, das sind bis zu ${TL_MAX}.</p>` : ""}
    <ul class="tiles">${tile(has(st.g10, sgn), "Gold bei Min. 10", "gegen deinen Gegner")}${tile(has(st.c10, sgn), "CS bei Min. 10", "gegen deinen Gegner")}${tile(has(st.cs10, (x) => nf(x)), "CS nach 10 Min.")}${tile(st.timelines ? `${st.soloW}:${st.soloL}` : null, "Solo Kills vor Min. 15", "für dich : gegen dich")}${tile(has(st.early, (x) => nf(x, 1)), "Tode vor Min. 15", st.deaths ? `${st.ganked} von ${st.deaths} durch Ganks` : "")}
      ${tile(has(st.kp, (x) => pct(x * 100, 0)), "Kill Participation")}${tile(has(st.dmg, (x) => pct(x * 100, 0)), "Anteil am Teamschaden")}${tile(has(st.vision, (x) => nf(x, 1)), "Vision Score pro Min.")}${tile(has(st.pinks, (x) => nf(x, 1)), "Control Wards pro Game")}${tile(blue.n && red.n ? `${nf(blue.wr)} / ${nf(red.wr)} %` : null, "Blue / Red Side")}</ul>
    ${S.tlJob ? `<p class="soft" role="status">Zeitverläufe werden ausgewertet: ${S.tlJob.done} von ${S.tlJob.total}.</p>` : ""}`;
}

async function runSync(older = false, quiet = false) {
  if (S.sync || !S.mine || !S.key) return;
  const id = S.mine;
  S.sync = { done: 0, total: 0, wait: 0, quiet };
  if (!quiet) { S.msg = ""; draw(); }
  const pause = async (sec) => { for (let s = sec; s > 0; s--) { S.sync.wait = s; drawIf("bilanz"); await new Promise((r) => setTimeout(r, 1000)); } S.sync.wait = 0; };
  try {
    let scan;
    while (!scan) try { scan = await api("/scan", { older }); } catch (e) { if (e.error !== "wait") throw e; await pause(e.retryAfter); }
    if (older && scan.end) S.msg = "Riot liefert keine älteren Games mehr.";
    S.sync.total = scan.left; if (scan.left) S.sync.quiet = false;
    let left = scan.left, turn = 0;
    while (left > 0 && S.mine === id) {
      try {
        const r = await api("/sync", {});
        left = r.left; S.sync.total = Math.max(S.sync.total, left); S.sync.done = S.sync.total - left;
        if (++turn % 3 === 0) await loadGames();
        drawIf("bilanz");
        if (r.retryAfter && left) await pause(r.retryAfter);
      } catch (e) { if (e.error !== "wait") throw e; await pause(e.retryAfter); }
    }
  } catch (e) { if (!quiet || ["key", "session"].includes(e.error)) { S.msg = e.message; S.badKey = e.error === "key"; if (e.error === "session") { S.tryKey = S.key; S.session = ""; } } }
  const before = JSON.stringify([S.games.length, S.group]);
  S.sync = null;
  await Promise.all([loadGames(), loadGroup()]).catch(() => {});
  if (!quiet || before !== JSON.stringify([S.games.length, S.group])) redraw();
  loadTimelines();
}
const loadGames = async () => { const id = S.me; const r = id ? (await api("/games?player=" + encodeURIComponent(id))).games : []; if (id === S.me) { S.games = r; updateAuto(); applyLook(); } };
const loadGroup = async () => { S.group = (await api("/group")).players; };
const loadLive = async () => { const live = await api("/meta"); lanes = mergeMeta(base, live); };

async function enter() {
  try {
    await loadGroup();
    if (!me()) S.me = S.mine;
    await loadGames();
    S.msg = "";
  } catch (e) { S.msg = e.message; if (e.error === "session") S.session = ""; }
  save(); draw();
  if (S.session) runSync(false, S.games.length > 0);
}

// Aktualisieren, ohne jemandem beim Tippen oder in der Auswahl dazwischenzufunken.
const redraw = () => { const a = document.activeElement; if (a?.id === "augq" && !a.value) { draw(); $("augq")?.focus({ preventScroll: true }); } else if (!document.activeElement?.matches("input:not([type=checkbox]),textarea,select") && !$("picker").open) draw(); else later = true; };
let later = false;
addEventListener("focusout", () => setTimeout(() => { if (later && !$("picker").open) { later = false; redraw(); } }, 50));

// ---------- Live ----------
let timer = 0, lastGame = 0, lastSync = Date.now(), lastMeta = Date.now(), build = null;
async function tick() {
  clearTimeout(timer);
  if (!config.live || document.hidden) return;
  const now = Date.now();
  if (S.session) {
    if (S.liveOn) try {
      let live = null, ended = false;
      if (S.helper) { const x = await api("/live"), was = JSON.stringify(S.link); live = x.live; S.link = x.helper || null; ended = live?.phase === "none"; if (was !== JSON.stringify(S.link)) { drawFrame(); drawIf("live"); const box = $("linkstate"); if (box) box.innerHTML = linkState(); } }
      // Läuft der Helfer, weiß er es zuerst. Sonst alle 10 Sekunden bei Riot nachsehen, im Game reichen 30: weit unter Riots Limit von 100 Anfragen in 2 Minuten.
      const every = S.live?.from === "riot" || live ? 3e4 : 1e4;
      if ((!live || live.phase === "none") && S.key && !S.badKey) {
        if (now - lastGame >= every - 500) { lastGame = now; live = (await api("/game", null, true)).live; if (live) live.from = "riot"; else if (S.live?.from === "riot") ended = true; } else if (S.live?.from === "riot") live = S.live;
      }
      takeLive(live && live.phase !== "none" ? live : null, ended);
    } catch (e) { if (e.error === "wait") lastGame = now + (e.retryAfter || 10) * 1000; if (e.error === "key") { S.badKey = true; S.msg = e.message; } }
    // Neue Games, Gruppe und Winrates alle fünf Minuten, damit offene Seiten bei allen gleich sind.
    if (now - lastSync > 3e5 && !S.badKey) { lastSync = now; runSync(false, true); }
  }
  if (now - lastMeta > 3e5) { lastMeta = now; loadLive().then(redraw, () => {}); checkBuild(); }
  clearTimeout(timer);
  timer = setTimeout(tick, S.live?.phase === "select" ? 2000 : S.helper ? 3000 : 10000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (lastGame < Date.now() - 3000) lastGame = 0; tick(); } });
addEventListener("focus", () => { if (config.live && lastGame < Date.now() - 3000) { lastGame = 0; tick(); } });
function takeLive(live, ended = false) {
  // Erst wenn das Game wirklich vorbei ist, sind die Augments hinfällig. Ein kurzer Aussetzer vom Helfer zählt nicht.
  if (ended && S.inGame) { S.inGame = false; S.augs = {}; S.afoes = []; save(); }
  if (live) S.inGame = live.phase === "game";
  const was = S.live, key = JSON.stringify(live);
  if (key === S.liveKey) return;
  S.live = live; S.liveKey = key;
  // Kurz nach dem Game stehen die Daten bei Riot, dann gleich den Rückblick holen.
  if (!live && was?.phase === "game") lastSync = Date.now() - 3e5 + 6e4;
  if (live) {
    const fresh = !was || was.phase !== live.phase || was.mode !== live.mode;
    if (live.mode === "aram" || live.mode === "arena") {
      if (live.me.c) S.aram = live.me.c;
      // In Arena stehen je nach Quelle alle Teams auf einer Seite, dann zählen alle außer dir.
      const seen = live.mode === "arena" && live.allies.length > 1 ? [...live.allies, ...live.foes] : live.foes;
      S.afoes = [...new Set(seen.map((x) => x.c).filter(Boolean))].slice(0, 15);
      if (fresh) location.hash = "#" + live.mode;
    } else if (live.mode === "rift") {
      // Eigene Klicks bleiben stehen, bis sich dein Pick im Client wirklich ändert. Der Pick vom letzten Game verschwindet.
      const d = fromLive(live, lanes, S.lane), before = was?.me?.c || null;
      Object.assign(S, { lane: d.lane, mate: d.mate, foe2: d.foe2, allies: d.allies, foes: d.foes, bans: d.bans, pick: d.pick !== before || fresh ? d.pick : S.pick, enemy: d.enemy, jgl: d.jgl });
      // Erst bannen, dann picken: Der Draft springt mit, sobald der erste Gegner zu sehen ist.
      const seen = live.foes.some((f) => f.c);
      if (live.phase === "select" && (fresh || seen !== Boolean(was?.foes?.some((f) => f.c)))) S.dtab = seen ? "picks" : "bans";
      if (fresh && (live.phase === "select" || was?.phase !== "game")) location.hash = "#live";
    }
  }
  if (live) notePlan();
  // Neues Game, neue Augments
  if (live?.phase === "select" && was?.phase !== "select") S.augs = {};
  save();
  redraw();
}
// Nach einem Update der Seite: im Hintergrund neu laden wäre störend, deshalb ein Hinweis.
async function checkBuild() {
  const tag = await fetch("app.js", { method: "HEAD", cache: "no-cache" }).then((r) => r.headers.get("ETag"), () => null);
  if (!tag) return;
  build ??= tag;
  $("update").hidden = build === tag;
}

const forget = () => Object.assign(S, { live: null, liveKey: "", helper: false, tryKey: "", session: "", key: "", mine: null, me: null, games: [], group: null, badKey: false, auto: null, tl: {} });

// ---------- Gruppe ----------
const groupGames = new Map();
async function drawGruppe() {
  const v = $("v-gruppe");
  if (!config.live) {
    top("Eure Gruppe");
    v.innerHTML = `<p>Hier stehen später alle verbundenen Accounts mit ihren besten Champions und Winrates. Dafür braucht die Seite ihren eigenen Server. Diese Vorschau hat keinen.</p>`;
    return;
  }
  const list = S.group || [];
  top("Eure Gruppe", "Der Draft rechnet für die ausgewählte Person.", `<span id="invited" role="status"></span><button class="main" data-act="invite">Link kopieren</button>`);
  v.innerHTML = `${msg()}<ol class="people">${list.map((p) => `<li data-top="${esc(p.id)}"><div class="cover"></div><div class="person"><div><h2>${esc(p.name)}</h2><strong class="num"></strong></div><span class="soft">${p.tier ? `${esc(p.tier[0] + p.tier.slice(1).toLowerCase())} ${esc(p.division)}` : "Ohne Rang"}, ${nf(p.games)} Games</span>
      <div class="mini"></div><button data-use="${esc(p.id)}" class="${p.id === S.me ? "main" : ""}">${p.id === S.me ? "Ausgewählt" : "Auswählen"}</button>${p.id === S.mine ? `<button data-remove="1">Meine Daten löschen</button>` : ""}</div></li>`).join("") || `<li>Noch ist niemand verbunden.</li>`}</ol><section id="duos" class="box" hidden></section>`;
  for (const p of list) {
    if (!groupGames.has(p.id + p.games)) groupGames.set(p.id + p.games, api("/games?player=" + encodeURIComponent(p.id)).then((r) => r.games).catch(() => []));
    const own = await groupGames.get(p.id + p.games), best = summary(own, "champ").slice(0, 3);
    const box = [...v.querySelectorAll("[data-top]")].find((e) => e.dataset.top === p.id);
    if (!box || !own.length) continue;
    box.querySelector(".cover").innerHTML = art(best[0].id);
    box.querySelector("strong").textContent = pct(tally(own).wr, 0);
    box.querySelector(".mini").innerHTML = best.map((r) => `<span title="${esc(name(r.id))}: ${pct(r.wr, 0)} aus ${r.n} Games">${icon(r.id, "c", name(r.id))}</span>`).join("");
  }
  const mine = list.find((p) => p.id === S.mine), box = $("duos");
  if (!mine || list.length < 2 || !box) return;
  const mg = await groupGames.get(mine.id + mine.games), parts = [];
  for (const p of list.filter((x) => x !== mine)) {
    const g = await groupGames.get(p.id + p.games), t = together(mg, g), bot = botDuos(lanes, mg, g), pair = (c) => `${icon(c.a)}${icon(c.b)}<span><b>${esc(name(c.a))} und ${esc(name(c.b))}</b><small>du ${laneName[c.la]}, ${esc(p.name)} ${laneName[c.lb]}`;
    if (!t.all.n && !bot.length) continue;
    parts.push([t.all.n, `<div><h3>Mit ${esc(p.name)}</h3>${t.all.n ? `<p>${pct(t.all.wr, 0)} aus ${nf(t.all.n)} gemeinsamen Games.${t.all.n < 10 ? " Das sind noch wenige, also mit Vorsicht lesen." : ""}</p><ol class="duolist">${t.combos.slice(0, 4).map((c) => `<li>${pair(c)}, ${c.n < 5 ? "noch wenige Games" : `${c.w}:${c.n - c.w}`}</small></span><strong class="num">${c.n < 5 ? `${c.w}:${c.n - c.w}` : pct(c.wr, 0)}</strong></li>`).join("")}</ol>` : "<p>Noch keine gemeinsamen Games geladen.</p>"}
      ${bot.length ? `<h4>Idee für die Botlane</h4><ol class="duolist">${bot.map((c) => `<li>${pair(c)}</small></span><strong class="num">${pct(c.raw)}</strong></li>`).join("")}</ol><p class="soft">Champions, die ihr beide spielt. Winrate des Duos bei OP.GG.</p>` : ""}</div>`]);
  }
  if ($("duos") !== box) return;
  box.hidden = false;
  box.innerHTML = `<h2>Duo-Finder</h2>${parts.length ? `<div class="grid2">${parts.sort((a, b) => b[0] - a[0]).map((x) => x[1]).join("")}</div>` : "<p>Sobald ihr zusammen gespielt habt und beide angemeldet sind, steht hier, mit welchen Champions ihr am besten gewinnt.</p>"}`;
}

// ---------- Training ----------
function drawTraining() {
  if (!S.quiz || S.quiz.lane !== S.lane || S.quiz.want !== S.quizKind) S.quiz = makeQuestion({ lanes, lane: S.lane, champs, kits, items }, S.quizKind);
  const q = S.quiz, done = q.answer != null, ok = q.answer === q.right, get = (k) => q.options.find((o) => o.key === k);
  top(q.title, `Training auf ${laneName[S.lane]}`);
  const face = (o) => (o.champ ? art(o.champ) : o.item ? icon(o.item, "i") : ""), label = (o) => esc(o.champ ? name(o.champ) : o.item ? items[o.item].name : o.label);
  // Du links, der Gegner rechts. Bei Pick-Fragen steht links, was du gewählt hast.
  const mine = q.me || (done && q.kind === "pick" ? q.answer : null);
  $("v-training").classList.toggle("duel", Boolean(q.enemy));
  $("v-training").innerHTML = `<aside aria-label="Dein Stand">${mine ? `<div class="foe is-me">${art(mine)}<div><small>${q.me ? "Du spielst" : "Dein Pick"}</small><h2>${esc(name(mine))}</h2></div></div>` : ""}
      <div class="count"><div><b class="num">${S.streak}</b><span class="soft">in Folge</span></div><div><b class="num">${S.best}</b><span class="soft">Rekord</span></div></div></aside>
    <div class="main-col"><div class="tabs" role="group" aria-label="Art der Fragen">${KINDS.map(([k, n]) => `<button data-kind="${k}" aria-pressed="${S.quizKind === k}">${n}</button>`).join("")}</div>
      <p class="ask">${esc(q.text)}</p>
      <div class="answers ${q.options[0].champ ? "" : q.options[0].item ? "withitem" : "words"}">${q.options.map((o) => `<button data-answer="${esc(o.key)}" ${done ? "disabled" : ""} class="pick ${done && o.key === q.right ? "right" : done && o.key === q.answer ? "wrong" : ""}">${face(o)}<span><b>${label(o)}</b>${done && o.value ? `<strong class="num">${pct(o.value)}</strong>` : ""}</span></button>`).join("")}</div>
      <div role="status">${done ? `<div class="verdict"><span class="${ok ? "up" : "down"}">${ok ? "Richtig." : `Leider falsch. Richtig ist: ${label(get(q.right))}.`}</span><button class="main" data-act="next">Nächste Frage</button></div>
        <section class="box"><h3>Warum?</h3><ul class="why">${[get(q.right), ...q.options.filter((o) => o.key !== q.right).sort((a, b) => (b.key === q.answer) - (a.key === q.answer))].map((o) => `<li class="${o.key === q.right ? "yes" : "no"}"><b>${label(o)}${o.key === q.answer && !ok ? " (deine Antwort)" : ""}</b><span>${esc(o.why)}</span></li>`).join("")}</ul><p class="soft">${esc(q.source)}</p></section>` : ""}</div></div>${q.enemy ? `<aside><div class="foe is-foe">${art(q.enemy)}<div><small>Dein Gegner</small><h2>${esc(name(q.enemy))}</h2></div></div></aside>` : ""}`;
}

// ---------- ARAM und Arena ----------
const fun = { aram: null, arena: null };
let augTags = null;
// Genommene und gerade angebotene Augments, je Modus und Champion.
const augState = (mode) => (S.augs[mode]?.c === S.aram && Date.now() - S.augs[mode].at < 108e5 ? S.augs[mode] : { c: S.aram, own: [], offer: [] });
const setAugs = (mode, change) => { S.augs = { ...S.augs, [mode]: { ...augState(mode), ...change, at: Date.now() } }; save(); };
const rated = (mode, id) => rate(id, { champ: S.aram, own: augState(mode).own, tags: augTags, scored: mode === "aram", score: mode === "aram" ? fun.aram.champs[S.aram].aug.find((a) => a[0] === id)?.[1] ?? null : null });
let augQuery = "";
const plainText = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
const RARITY = ["Silver", "Gold", "Prismatic"];
// Neuere ARAM-Werte vom Server über den mitgelieferten Stand legen. Fehlt der Server, gilt der mitgelieferte.
let aramAt = 0;
async function freshAram() {
  if (!config.live || !fun.aram || Date.now() - aramAt < 18e5) return;
  aramAt = Date.now();
  const r = await api("/aram").catch(() => null), d = fun.aram;
  for (const [id, c] of Object.entries(r?.champs || {})) if (d.champs[id]) d.champs[id] = { ...c, items: c.items.filter((i) => items[i]).slice(0, 7), aug: c.aug.filter(([a]) => d.augs[a]) };
  if (r?.ts) d.date = new Date(r.ts).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
}
async function drawFun(mode) {
  const v = $("v-" + mode), arena = mode === "arena";
  $("v-" + (arena ? "aram" : "arena")).innerHTML = "";
  top(arena ? "Arena" : "ARAM: Mayhem", "Augments und Items, zählt nicht in deine Bilanz");
  if (!fun[mode]) {
    v.innerHTML = `<div class="main-col"><p>Wird geladen.</p></div>`;
    try { [fun[mode], augTags] = await Promise.all([get(`data/${mode}.json`), augTags || get("data/augs.json")]); if (mode === "aram") await freshAram(); } catch { v.innerHTML = `<div class="main-col"><p class="note">Die Daten ließen sich nicht laden. Lade die Seite neu.</p></div>`; return; }
    if (view() !== mode) return;
  }
  const data = fun[mode], all = arena ? [] : Object.entries(data.champs).map(([id, c]) => ({ id: Number(id), ...c })).sort((a, b) => b.wr - a.wr || a.rank - b.rank);
  // Ohne Auswahl steht der eigene Lieblings-Champion vorn.
  S.aram ??= S.augs[mode]?.c;
  if (!data.champs[S.aram]) S.aram = S.auto?.tone && data.champs[S.auto.tone] ? S.auto.tone : all[0]?.id ?? 84;
  const c = data.champs[S.aram], n = esc(name(S.aram));
  $("topact").innerHTML = `<div class="tabs" role="group" aria-label="Modus">${[["aram", "ARAM"], ["arena", "Arena"]].map(([k, t]) => `<button data-go="${k}" aria-pressed="${k === mode}">${t}</button>`).join("")}</div>`;
  v.innerHTML = `<aside aria-label="Dein Champion"><div class="foe is-me">${art(S.aram)}<div><small>Du spielst</small><h2>${n}</h2>${arena ? "" : `<small>${pct(c.wr, 0)} Winrate in ARAM, Platz ${c.rank}</small>`}<button data-pick="aram">Champion wechseln</button></div></div>
      ${arena ? "" : `<h2 class="h3">Stark in ARAM</h2><ol class="thumbs">${all.slice(0, 8).map((x) => `<li><button class="t" data-aram="${x.id}" aria-label="${esc(name(x.id))}, ${pct(x.wr, 0)}" title="${esc(name(x.id))}, ${pct(x.wr, 0)}" aria-pressed="${x.id === S.aram}">${art(x.id)}</button></li>`).join("")}</ol>`}</aside>
    <div class="main-col"><section class="box" id="augbox"><h2>Welches Augment nehme ich?</h2>
        <label for="augq" class="find">Tipp die drei Karten ein, die dir das Spiel zeigt<input id="augq" type="search" value="${esc(augQuery)}" placeholder="Zum Beispiel inf edge, dann Enter" autocomplete="off" enterkeyhint="done"></label>
        <div id="augsug" aria-live="polite"></div><div id="myaugs" aria-live="polite"></div></section>
      <section id="augbuild" class="box"></section><section id="augs" aria-live="polite"></section>
      ${arena ? `<div class="grid2"><section class="box"><h3>Runde für Runde</h3><ul class="tips"><li>Nimm zuerst Augments, die zu deinem Hauptschaden passen, danach Überleben oder Mobility.</li><li>Zwei Augments mit derselben Idee sind meist stärker als zwei gute, die nichts miteinander zu tun haben.</li><li>Rerolle, wenn keines der drei Augments zu deinem Kit passt.</li></ul></section><section class="box"><h3>Im 2v2</h3><ul class="tips"><li>Fokussiert zusammen ein Ziel. Ein früher Kill entscheidet die meisten Runden.</li><li>Heb deinen wichtigsten Cooldown auf, bis der Gegner seinen Escape benutzt hat.</li><li>Achte auf den Feuerring: Wer in der Mitte steht, bestimmt das Ende der Runde.</li></ul></section></div>
      <p class="soft">1 bis 100 ist unsere Einschätzung nach Champion-Kit, Beschreibung und deinen bisherigen Augments, 100 ist perfekt. Es sind keine Winrates: Riot erlaubt keine Winrates für Augments und Arena-Items. „X“ steht für Werte, die vom Level abhängen. Daten von Community Dragon, Stand ${esc(data.date)}.</p>`
      : `${runeList(`Runes für ${n} in ARAM`, c.runes)}${c.skills ? `<p><b>Skill Max:</b> ${esc(c.skills)}</p>` : ""}
      <p class="soft">1 bis 100 ist unsere Einschätzung, 100 ist perfekt. Sie ist keine Winrate, sondern verbindet die Wertung von OP.GG (Stand ${esc(data.date)}) mit deinem Kit und deinen bisherigen Augments. Augments mit „nur Kit“ kennt OP.GG hier nicht, die können auch besser sein. Die ARAM-Winrate und der Build gelten für ARAM allgemein.</p>`}</div>`;
  drawAugs();
}
const und = (l) => l.length > 1 ? `${l.slice(0, -1).join(", ")} und ${l.at(-1)}` : l[0] || "";
const augWhy = (r, data) => [r.ok.length ? `Passt zu ${und(r.ok.slice(0, 3))}` : r.known && r.score >= 70 ? "Bei OP.GG für diesen Champion hoch bewertet" : "", r.with.length ? `stark mit ${und(r.with.slice(0, 2).map(([o]) => data.augs[o]?.[0]))}` : "", r.safe ? "gibt dir Schutz, der noch fehlt" : "", r.miss.length ? `braucht aber ${und(r.miss.slice(0, 2))}` : ""].filter(Boolean).map((x, i) => esc(i ? x : x[0].toUpperCase() + x.slice(1))).join(", ");
const mark = (s) => `<strong class="mark ${s >= 70 ? "hi" : s >= 40 ? "" : "lo"}"><b class="num">${s}</b><small>${word(s)}</small></strong>`;
function drawMyAugs(mode, data) {
  const st = augState(mode), offer = st.offer.filter((id) => data.augs[id]).map((id) => rated(mode, id)).sort((a, b) => b.score - a.score), own = st.own.filter((id) => data.augs[id]), nm = (id) => esc(data.augs[id][0]);
  $("augsug").innerHTML = augQuery ? `<div class="sug">${augHits(mode).slice(0, 6).map((r, i) => `<button data-augoffer="${r.id}" class="${i ? "" : "first"}">${icon(r.id, "a")}<span>${nm(r.id)}<small>${esc(data.augs[r.id][1])}</small></span><b class="num">${r.score}</b></button>`).join("") || "<p>Kein Augment gefunden. Es klappt auf Deutsch und Englisch.</p>"}</div>` : "";
  const top1 = (r) => r.score === offer[0].score && offer.length > 1 && r.score >= 45, tie = offer.filter(top1).length > 1;
  $("myaugs").innerHTML = `${offer.length ? `<ol class="offer">${offer.map((r, i) => `<li class="${top1(r) ? "best" : ""}">${icon(r.id, "a")}<div><b>${nm(r.id)}</b>${top1(r) ? ` <span class="tag up">${tie ? "Gleich gut" : "Passt am besten"}</span>` : ""}<small>${augWhy(r, data) || "Allgemein nützlich, ohne besondere Verbindung zu deinem Kit"}</small></div>${mark(r.score)}<button class="${top1(r) ? "main" : ""}" data-augtake="${r.id}">Genommen</button><button data-augdrop="${r.id}" aria-label="${nm(r.id)} nicht mehr angeboten">Weg</button></li>`).join("")}</ol>${offer.length > 1 && offer[0].score < 45 ? "<p>Keins davon passt richtig. Hast du einen Reroll, nutz ihn.</p>" : ""}` : ""}
    ${own.length ? `<h3>Deine Augments</h3><ul class="own">${own.map((id) => `<li>${icon(id, "a")}<span>${nm(id)}</span><button data-augdrop="${id}" aria-label="${nm(id)} entfernen">Entfernen</button></li>`).join("")}</ul>` : ""}
    ${own.length || offer.length ? `<button data-act="augreset">Neues Game, Augments leeren</button>` : ""}`;
}
// Build, der sich mit jedem genommenen Augment neu sortiert
function drawAugBuild(mode, data) {
  const c = data.champs[S.aram], own = augState(mode).own.filter((id) => data.augs[id]), arena = mode === "arena", n = esc(name(S.aram));
  const from = (bit) => Object.keys(augTags.items).filter((id) => items[id] && (bit === 4 ? augTags.items[id][2] === 4 : augTags.items[id][2] < 4 && augTags.items[id][2] & bit)).map(Number);
  const boots = arena ? null : c.items.find((id) => augTags.boots.includes(id)) || null, set = { champ: S.aram, own, tags: augTags, foes: S.afoes.map((id) => champs[id]).filter(Boolean) };
  const b = buildFor({ ...set, base: c.items, pool: from(arena ? 2 : 1), boots }), special = arena ? buildFor({ ...set, base: c.special, pool: from(4), size: 4 }) : null;
  const why = (r) => { const by = new Map(), vs = r.why.filter(([o]) => !o).map(([, t]) => t); for (const [o, t] of r.why) if (o) by.set(t, [...(by.get(t) || []), data.augs[o][0]]);
    return [...vs, ...[...by].slice(0, 2).map(([t, l]) => (t.startsWith("verstärkt") ? `${und(l)} ${t}` : `${t} mit ${und(l)}`))].slice(0, 3).map((x) => esc(x[0].toUpperCase() + x.slice(1))).join(". "); };
  const li = (kit) => (r) => `<li class="${r.usual || kit ? "" : "new"}">${icon(r.id, "i")}<div><b>${esc(items[r.id].name)}</b>${r.usual || kit || !(own.length || S.afoes.length) ? "" : ` <span class="tag up">Neu</span>`}<small>${why(r) || (r.usual && !kit ? "Üblich auf diesem Champion" : "Passt zum Kit")}</small></div>${mark(r.score)}</li>`;
  const list = (x, kit) => `<ol class="abuild">${x.items.map(li(kit)).join("")}</ol>`;
  const slots = `<div class="slots foesrow"><div><span>${arena ? "Gegner in der Lobby" : "Gegner"}</span>${S.afoes.map((id) => `<button class="slot" data-drop="afoes" data-id="${id}" aria-label="${esc(name(id))} entfernen" title="${esc(name(id))} entfernen">${icon(id)}</button>`).join("")}${S.afoes.length < 5 ? `<button class="slot add" data-pick="afoes" aria-label="Gegner hinzufügen">+</button>` : ""}</div></div>`;
  $("augbuild").innerHTML = `<h2>Was baue ich?</h2><p class="soft">${own.length || S.afoes.length ? `Abgestimmt auf ${und([own.length ? "deine Augments" : "", S.afoes.length ? "die Gegner" : ""].filter(Boolean))}, das Wichtigste zuerst.` : `Üblicher Build für ${n}. Augments und Gegner passen ihn an.`}</p>${slots}
    ${boots ? `<ul class="items">${itemLi(boots)}</ul>` : ""}${list(b)}${b.dropped.length ? `<div class="out"><small>Dafür nicht mehr dabei</small><ul class="items">${b.dropped.map((x) => itemLi(x)).join("")}</ul></div>` : ""}
    ${special ? `<h3>Prismatic Items</h3>${list(special, true)}` : ""}`;
}
function drawAugs() {
  const mode = view(), data = fun[mode];
  if (!data || !augTags || !$("augs")) return;
  drawMyAugs(mode, data);
  drawAugBuild(mode, data);
  const arena = mode === "arena", st = augState(mode), n = esc(name(S.aram)), per = S.augAll ? 12 : 3;
  const li = (r) => { const id = r.id, open = !arena && S.aug === id, a = data.augs[id];
    const best = open ? Object.entries(data.champs).map(([c, y]) => [Number(c), y.aug.find((z) => z[0] === id)?.[1]]).filter((y) => y[1] != null).sort((y, z) => z[1] - y[1]).slice(0, 8) : [];
    const inner = `${icon(id, "a")}<span><b>${esc(a[0])}</b><small class="de">${RARITY[a[3]]}${a[1] !== a[0] ? `, ${esc(a[1])}` : ""}${!arena && !r.known ? ", nur Kit" : ""}</small><small>${esc(a[2])}</small><small class="fits">${augWhy(r, data)}</small></span>${mark(r.score)}`;
    return `<li class="r${a[3]}"><div class="aug">${inner}</div><div class="augbtns"><button data-augoffer="${id}" ${st.offer.includes(id) ? "disabled" : ""}>Angeboten</button><button data-augtake="${id}">Habe ich</button>${arena || !r.known ? "" : `<button data-aug="${id}" aria-expanded="${open}">Wer noch?</button>`}</div>
      ${open ? `<div class="with"><small>Am besten mit</small>${best.map(([c]) => `<button data-aram="${c}" title="${esc(name(c))}">${icon(c)}<span>${esc(name(c))}</span></button>`).join("")}</div>` : ""}</li>`; };
  const list = augHits(mode, ""), ol = (l) => `<ol class="augs">${l.map(li).join("")}</ol>`;
  $("augs").innerHTML = `<h2>${st.own.length ? "Darauf kannst du jetzt hoffen" : `Beste Augments für ${n}`}</h2>${[2, 1, 0].map((r) => [r, list.filter((x) => data.augs[x.id][3] === r)]).filter(([, l]) => l.length).map(([r, l]) => `<h3>${RARITY[r]}</h3>${ol(l.slice(0, per))}`).join("")}<button data-act="augall" aria-expanded="${S.augAll}">${S.augAll ? "Weniger anzeigen" : "Mehr anzeigen"}</button>`;
}
// Alle noch offenen Augments mit Wertung. Die Suche nimmt Wortteile in beliebiger Reihenfolge, deutsch und englisch, und verzeiht Tippfehler.
const pairs = (t) => new Set([...t].slice(1).map((c, i) => t[i] + c));
function augHits(mode, query = augQuery) {
  const data = fun[mode], own = augState(mode).own, parts = query.split(/\s+/).map(plainText).filter(Boolean), q = parts.join(""), all = Object.keys(data.augs).map(Number).filter((id) => !own.includes(id));
  const rank = (id) => { const [en, de, text] = data.augs[id].slice(0, 3).map(plainText), every = (t) => parts.every((p) => t.includes(p)); return !q ? 1 : en.startsWith(q) || de.startsWith(q) ? 4 : en.includes(q) || de.includes(q) ? 3 : every(en) || every(de) ? 2 : every(text) ? 1 : 0; };
  let hits = all.map((id) => [id, rank(id)]).filter(([, h]) => h);
  if (q.length > 3 && !hits.some(([, h]) => h > 1)) {
    // Jedes getippte Wort gegen das ähnlichste Wort im Namen, damit auch lange Namen gefunden werden.
    const near = (x, y) => { const a = pairs(x), b = pairs(y); return (2 * [...a].filter((c) => b.has(c)).length) / (a.size + b.size || 1); };
    const like = (t) => { const w = t.split(/[\s:'-]+/).map(plainText).filter(Boolean); return Math.max(near(q, plainText(t)), parts.reduce((sum, p) => sum + Math.max(0, ...w.map((x) => near(p, x))), 0) / parts.length); };
    hits = [...all.map((id) => [id, 1 + Math.max(like(data.augs[id][0]), like(data.augs[id][1]))]).filter(([, h]) => h > 1.55), ...hits.filter(([, h]) => h <= 1)];
  }
  return [...new Map(hits.sort((x, y) => x[1] - y[1])).entries()].map(([id, hit]) => ({ ...rated(mode, id), hit })).sort((a, b) => b.hit - a.hit || b.score - a.score);
}
const offerAug = (mode, id) => { const o = augState(mode).offer; if (!o.includes(id)) setAugs(mode, { offer: [...o, id].slice(-3) }); augQuery = ""; if ($("augq")) $("augq").value = ""; drawAugs(); };
document.addEventListener("input", (e) => { if (e.target.id === "augq") { augQuery = e.target.value; drawMyAugs(view(), fun[view()]); } });
document.addEventListener("keydown", (e) => { if (e.target.id !== "augq" || e.key !== "Enter" || !fun[view()]) return; e.preventDefault(); const hit = augQuery && augHits(view())[0]; if (hit) offerAug(view(), hit.id); });

// ---------- Einstellungen ----------
// Als App: Der Browser installiert die Seite selbst, ohne eigenes Programm auf dem PC. Damit gibt es auch für Vanguard nichts Neues.
let installer = null;
const asApp = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installer = e; drawIf("einstellungen"); });
addEventListener("appinstalled", () => { installer = null; drawIf("einstellungen"); });
if (!sheets && "serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
const appBox = () => sheets ? "" : `<section class="box" id="appbox"><h2>Lanepick als App</h2>${asApp() ? "<p>Du nutzt Lanepick gerade als App.</p>" : `<p>Eigenes Fenster und eigenes Symbol, auf dem PC und auf dem Handy. Die App ist dieselbe Seite und aktualisiert sich von selbst.</p>
    ${installer ? `<button class="main" data-act="install">App installieren</button>` : `<ul class="tips"><li><b>PC mit Chrome oder Edge:</b> Klick rechts in der Adresszeile auf das Installieren-Symbol.</li><li><b>Android:</b> Öffne das Browser-Menü und wähl „App installieren“ oder „Zum Startbildschirm“.</li><li><b>iPhone und iPad:</b> Tipp in Safari auf Teilen und dann auf „Zum Home-Bildschirm“.</li></ul>`}`}</section>`;
function drawSettings() {
  const L = S.look, own = summary(games(), "champ").map((r) => r.id);
  const opt = (g, v, n, t) => `<button data-look="${g}" data-v="${v}" aria-pressed="${L[g] === v}">${n}<small>${t}</small></button>`;
  const thumbs = (g, pick) => { const on = L[g] === "own" ? L[g + "c"] : null;
    return `<div class="thumbs">${[...new Set([RAMMUS, ...(on ? [on] : []), ...own, 711, 103, 84, 238, 412, 222, 54])].filter((id) => champs[id]).slice(0, 8).map((id) => `<button class="t" data-look="${g}" data-v="own" data-c="${id}" aria-label="${esc(name(id))}" title="${esc(name(id))}" aria-pressed="${id === on}">${art(id)}</button>`).join("")}<button data-pick="${pick}">Alle Champions</button></div>`; };
  top("Einstellungen", "Alles ändert sich sofort und bleibt auf diesem Gerät gespeichert.", `<button data-act="look">Zurück auf Standard</button>`);
  const live = config.live && S.session ? `<section class="box" id="livebox"><h2>Live-Daten</h2><p>Lanepick erkennt laufende Games von selbst, sobald sie laden. Für die Champ Select braucht es zusätzlich einen kleinen Helfer auf deinem Windows-PC, weil Riot sie nur im League Client zeigt. Custom Games erkennt ebenfalls nur der Helfer.</p>
    <div id="linkstate">${linkState()}</div>
    <label class="check"><input type="checkbox" id="liveon" ${S.liveOn ? "checked" : ""}><span>Draft automatisch ausfüllen</span></label>
    <ol class="numbers"><li>Helfer herunterladen und die Datei <b>lanepick-live.cmd</b> doppelklicken.</li><li>Windows oder der Browser warnt vor der unbekannten Datei. Du kannst sie vorher im Editor ansehen, sie enthält nur lesbaren Text.</li><li>Fenster offen lassen, solange du spielst.</li></ol>
    <div class="row"><button class="main" data-act="helper">${S.helper ? "Helfer neu herunterladen" : "Helfer herunterladen"}</button><span id="helpermsg" role="status"></span></div>
    <p class="soft">Er liest nur Champions, Rollen, Bans und Modus und schickt sie an deinen Account hier. Namen und Passwörter bleiben auf dem PC. Die Datei ist persönlich, gib sie nicht weiter. Ein neuer Download macht die alte ungültig.</p>
    <details><summary>Helfer beim Hochfahren automatisch starten</summary><p>Drück Windows+R, tipp <b>shell:startup</b> und Enter. Leg die Datei in den Ordner, der sich öffnet. Dann läuft der Helfer nach jedem Start mit und wartet auf deine Champ Select. Willst du das nicht mehr, lösch sie dort wieder.</p></details>
    <details><summary>Passt das zu Vanguard?</summary><p>Der Helfer liest keinen Spielspeicher, greift auf keinen Spielprozess zu, legt kein Overlay über das Spiel und klickt nichts. Er fragt nur die lokalen Schnittstellen ab, die League selbst anbietet. Solche Programme sollen laut <a href="https://www.riotgames.com/en/DevRel/vanguard-faq" target="_blank" rel="noopener">Riot</a> mit Vanguard weiter laufen, eine Garantie oder Freigabeliste gibt es aber nicht. Riot verlangt außerdem, dass solche Produkte im <a href="https://developer.riotgames.com/" target="_blank" rel="noopener">Developer Portal</a> registriert sind. Willst du ganz sichergehen, lass den Helfer weg: Laufende Games erkennt die Seite auch ohne ihn über Riots offizielle API, ganz ohne Programm auf dem PC.</p></details></section>` : "";
  $("v-einstellungen").innerHTML = `${live}${appBox()}<h2>Hintergrund</h2><div class="opts">${opt("b", "auto", "Automatisch", "Champion mit deiner besten Winrate")}${opt("b", "rammus", "Rammus", "Der Standard")}${opt("b", "own", "Eigener Champion", L.b === "own" ? esc(name(L.bc)) : "Wähl unten aus")}</div>${thumbs("b", "bg")}
    <h2 style="margin-top:26px">Farbtöne</h2><div class="opts">${opt("f", "auto", "Automatisch", "Dein meistgespielter Champion")}${opt("f", "bg", "Wie der Hintergrund", "Farben passen zum Bild")}${opt("f", "own", "Eigene Farben", L.f === "own" ? esc(name(L.fc)) : "Wähl unten aus")}</div>${thumbs("f", "tone")}
    <label class="slide" for="blur">Hintergrund weichzeichnen<input id="blur" type="range" min="0" max="20" value="${L.blur}"></label>
    <p class="soft">Automatisch zeigt Rammus, solange keine Games geladen sind. Die beste Winrate zählt ab ${MIN_GAMES} Games mit einem Champion.</p>`;
}
document.addEventListener("change", (e) => { if (e.target.id === "liveon") { S.liveOn = e.target.checked; save(); drawFrame(); tick(); } });
document.addEventListener("input", (e) => { if (e.target.id === "blur") { S.look.blur = Number(e.target.value); save(); applyLook(); } });

// ---------- Steuerung ----------
const VIEWS = { live: drawLive, draft: drawDraft, spielplan: drawPlan, bilanz: drawBilanz, gruppe: drawGruppe, training: drawTraining, aram: () => drawFun("aram"), arena: () => drawFun("arena"), einstellungen: drawSettings, anmeldung: drawLogin };
// Ohne Anmeldung ist die Anmeldung die Startseite, Draft, Spielplan und Training gehen auch so.
const view = () => {
  const h = location.hash.slice(1), out = config.live && !S.session;
  if (out && (!VIEWS[h] || ["bilanz", "gruppe"].includes(h))) return "anmeldung";
  // In ARAM und Arena ist die Augment-Seite die Live-Seite.
  if (h === "live" && ["aram", "arena"].includes(S.live?.mode)) return S.live.mode;
  return VIEWS[h] && (h !== "anmeldung" || out) ? h : config.live && S.session ? "live" : "draft";
};
const drawIf = (v) => view() === v && VIEWS[v]();
function draw() {
  const v = view();
  if (!config.live) updateAuto();
  applyLook();
  $("app").hidden = v === "anmeldung";
  for (const k in VIEWS) $("v-" + k).hidden = k !== v;
  document.body.classList.toggle("nolane", ["live", "aram", "arena", "einstellungen"].includes(v) && !(v === "live" && S.live));
  drawFrame();
  document.querySelectorAll("nav a").forEach((a) => (a.hash === "#" + v || (v === "arena" && a.hash === "#aram") ? (a.setAttribute("aria-current", "page"), a.parentElement.scrollTo({ left: a.offsetLeft - a.parentElement.clientWidth / 2 + a.offsetWidth / 2 })) : a.removeAttribute("aria-current")));
  VIEWS[v]();
}
const ACTIONS = {
  reset: () => Object.assign(S, { enemy: null, mate: null, foe2: null, jgl: null, allies: [], foes: [], bans: [], pick: null }),
  undo: () => { S.log = S.log.slice(1); },
  refresh: () => void runSync(), older: () => void runSync(true),
  newkey: () => { S.badKey = true; },
  logout: async () => { await api("/logout", {}).catch(() => {}); forget(); },
  next: () => { S.quiz = null; },
  augreset: () => { setAugs(view(), { own: [], offer: [] }); S.afoes = []; },
  augall: () => { S.augAll = !S.augAll; },
  helper: async () => {
    try {
      const [{ code }, text] = await Promise.all([api("/live/code", {}), fetch("helper.txt").then((x) => x.text())]);
      const a = Object.assign(document.createElement("a"), { download: "lanepick-live.cmd", href: URL.createObjectURL(new Blob([text.replace("__SITE__", location.origin).replace("__CODE__", code).replace(/\r?\n/g, "\r\n")], { type: "application/octet-stream" })) });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      S.helper = true; save(); $("helpermsg").textContent = "Heruntergeladen. Jetzt die Datei doppelklicken."; tick();
    } catch (e) { $("helpermsg").textContent = e.message; }
    return false;
  },
  install: async () => { await installer?.prompt(); installer = null; },
  look: () => { S.look = { ...LOOK, b: "rammus", f: "bg" }; },
  invite: async () => {
    const link = location.origin + location.pathname;
    try { await navigator.clipboard.writeText(link); $("invited").textContent = "Kopiert."; } catch { $("invited").textContent = link; }
    return false;
  },
};
let armed = null;
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (b.id === "reload") return location.reload();
  if (b.id === "pickerclose") return $("picker").close();
  if (b.id === "more") { S.show += 12; return draw(); }
  if (d.champ) return choose(Number(d.champ));
  if (d.pick) return openPicker(d.pick);
  if (d.lane) Object.assign(S, { lane: d.lane, ...(d.lane !== S.lane && { mate: null, foe2: null }), pick: null, show: 6, streak: view() === "training" ? 0 : S.streak });
  else if (d.choose) {
    S.pick = Number(d.choose); draw();
    refocus(b); return;
  }
  else if (d.augoffer) { offerAug(view(), Number(d.augoffer)); $("augq").focus({ preventScroll: true }); return; }
  else if (d.augtake) { const id = Number(d.augtake), st = augState(view()); setAugs(view(), { own: [...st.own.filter((x) => x !== id), id].slice(-8), offer: st.offer.includes(id) ? [] : st.offer }); augQuery = ""; $("augq").value = ""; drawAugs(); return; }
  else if (d.augdrop) { const id = Number(d.augdrop), st = augState(view()); setAugs(view(), { own: st.own.filter((x) => x !== id), offer: st.offer.filter((x) => x !== id) }); drawAugs(); return; }
  else if (d.aug) { S.aug = S.aug === Number(d.aug) ? null : Number(d.aug); return drawAugs(); }
  else if (d.aram) { S.aram = Number(d.aram); augQuery = ""; draw(); $("title").scrollIntoView({ block: "center" }); return; }
  else if (d.go) { location.hash = "#" + d.go; return; }
  else if (d.kind != null) { S.quizKind = d.kind; draw(); refocus(b); return; }
  else if (d.ban) S.bans = [...new Set([...S.bans, Number(d.ban)])].slice(0, 10);
  else if (d.goal) S.goal = d.goal;
  else if (d.review) { S.review = d.review; draw(); refocus(b); return; }
  else if (d.clear) S[d.clear] = null;
  else if (d.unnote) {
    const left = noteList(S.notes[d.key]).filter((_, i) => i !== Number(d.unnote));
    S.notes = { ...S.notes, [d.key]: left }; if (!left.length) delete S.notes[d.key];
    save(); draw(); $("note").focus({ preventScroll: true }); return;
  }
  else if (d.dtab) { S.dtab = d.dtab; draw(); refocus(b); return; }
  else if (d.foe) { S.enemy = Number(d.foe); S.foes = S.foes.filter((x) => x !== S.enemy); S.show = 6; }
  else if (d.tab) { S.tab = d.tab; draw(); refocus(b); return; }
  else if (d.start) { S.start = d.start; draw(); refocus(b); return; }
  else if (d.look) Object.assign(S.look, { [d.look]: d.v }, d.c && { [d.look + "c"]: Number(d.c) });
  else if (d.drop) S[d.drop] = S[d.drop].filter((x) => x !== Number(d.id));
  else if (d.log) S.log = [{ ts: Date.now(), lane: S.lane, champ: S.pick ?? currentPick(), enemy: S.enemy, win: Number(d.log), items: [] }, ...S.log];
  else if (d.answer) {
    S.quiz.answer = S.quiz.options.find((o) => String(o.key) === d.answer).key;
    S.streak = S.quiz.answer === S.quiz.right ? S.streak + 1 : 0;
    S.best = Math.max(S.best, S.streak);
  }
  else if (d.use) { S.me = d.use; S.games = []; save(); draw(); await loadGames().catch((x) => (S.msg = x.message)); }
  else if (d.remove) {
    if (armed !== d.remove) { armed = d.remove; b.textContent = "Wirklich löschen?"; return; }
    armed = null;
    try { await api("/remove", {}); forget(); } catch (x) { S.msg = x.message; }
  }
  else if (d.act) { if ((await ACTIONS[d.act]()) === false) return; }
  else return;
  save(); draw(); refocus(b);
});
// Nach dem Neuzeichnen steht der Fokus wieder auf demselben Knopf, wichtig für Tastatur und Screenreader.
function refocus(b) {
  if (b.isConnected || document.activeElement !== document.body) return;
  const sel = [...b.attributes].filter((x) => x.name.startsWith("data-")).map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join("");
  if (sel) document.querySelector("button" + sel)?.focus({ preventScroll: true });
}
// Ein eingetragenes Ergebnis gehört zum angezeigten Pick, auch wenn er nur automatisch oben steht.
const currentPick = () => Number(document.querySelector('#ranking [aria-pressed="true"]')?.dataset.choose);
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (e.target.id === "noteform") return addNote(e.target);
  const button = e.target.querySelector("button");
  if (e.target.id !== "login") return;
  const riotId = $("riotid").value.trim(), platform = $("platform").value, keyType = $("kt-perm").checked ? "perm" : "temp", key = $("key").value.match(/RGAPI-[\w-]+/)?.[0] || $("key").value.trim();
  // Der alte Key bleibt gültig, bis die neue Anmeldung wirklich geklappt hat. Eingaben gehen bei einem Fehler nicht verloren.
  Object.assign(S, { riotId, platform, keyType, tryKey: key });
  button.disabled = true; button.textContent = "Wird angemeldet";
  try {
    const { session, player } = await api("/login", { riotId, platform }, key);
    if (player.id !== S.mine) Object.assign(S, { tl: {}, auto: null, live: null, liveKey: "", helper: false });
    Object.assign(S, { session, key, keyAt: Date.now(), tryKey: "", mine: player.id, me: player.id, platform: player.platform, riotId: `${player.name}#${player.tag}`, games: [], msg: "", badKey: false });
    save(); location.hash = "#bilanz"; await enter(); tick();
  } catch (x) { S.msg = x.message; draw(); }
});
$("search").addEventListener("input", drawGrid);
// Escape leert in manchen Browsern erst nur das Feld. Hier schließt es immer gleich die Auswahl.
$("search").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); $("picker").close(); } else if (e.key === "Enter") { const b = $("grid").querySelector("button"); if (b && $("search").value) choose(Number(b.dataset.champ)); } });
$("picker").addEventListener("click", (e) => { if (e.target === $("picker")) $("picker").close(); });
$("onlymine").addEventListener("change", (e) => { S.onlyMine = e.target.checked; S.pick = null; save(); draw(); });
addEventListener("hashchange", () => { S.msg = ""; draw(); scrollTo(0, 0); $("title").focus({ preventScroll: true }); });
try {
  [champs, items, kits, base, icons, patch, config] = await Promise.all([get("data/champs.json"), get("data/items.json"), get("data/kits.json"), get("data/meta.json"), get("data/icons.json"), get("data/patch.json").catch(() => null),
    get("api/config").then((c) => (c.live ? c : { live: false })).catch(() => ({ live: false }))]);
} catch (e) {
  $("boot").innerHTML = `<p>Die Seite konnte nicht geladen werden. Prüf deine Verbindung.</p><button class="main" id="again">Noch einmal versuchen</button>`;
  $("again").addEventListener("click", () => location.reload());
  throw e;
}
$("boot").remove();
lanes = mergeMeta(base, null);
$("source").innerHTML = `Winrates und Builds: <a href="https://op.gg">OP.GG</a>, Patch ${esc(base.patch)}, Stand ${esc(base.date)}.${config.live ? " Der Server frischt sie laufend auf." : ""}`;
draw();
if (config.live) { loadLive().then(draw, () => {}); if (S.session) enter(); checkBuild(); tick(); }
