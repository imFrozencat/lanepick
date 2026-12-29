import { LANES, mergeMeta, rank, estimate, matchup, versus, summary, tally } from "./score.js";
import { adapt, ownItems } from "./items.js";
import { gameplan, focus } from "./plan.js";
import { readTimeline, laneStats, laneResult, jungleHeat, ZONES } from "./laning.js";
import { route, phaseAt, tracking } from "./jungle.js";
import { RAMMUS, MIN_GAMES, LOOK, autoLook, resolve } from "./look.js";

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
const place = (dir, id) => Object.keys(dir === "i" ? items : champs).indexOf(String(id));
const icon = (id, dir = "c", alt = "") => sheets ? `<img src="${BLANK}" alt="${esc(alt)}" style="background:url(img/${dir}.webp) ${((place(dir, id) % 20) / 19) * 100}% ${(Math.floor(place(dir, id) / 20) / 19) * 100}%/2000% 2000%">` : `<img src="img/${dir}/${Number(id)}.webp" alt="${esc(alt)}" loading="lazy">`;

// ---------- Zustand ----------
const KEY = "lanepick";
const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const S = { lane: "MIDDLE", enemy: 84, pool: {}, log: [], session: "", key: "", riotId: "", keyType: "temp", keyAt: 0, mine: null, platform: "euw1", me: null, best: 0, onlyMine: false, notes: {}, auto: null, tl: {}, ...saved, look: { ...LOOK, ...saved.look },
  pick: null, allies: [], foes: [], bans: [], aram: null, aug: null, tab: "lane", jgl: null, start: "", minute: 3, tlJob: null, show: 6, games: [], group: null, sync: null, msg: "", quiz: null, streak: 0 };
const save = () => {
  const { lane, enemy, pool, log, session, key, riotId, keyType, keyAt, mine, platform, me, best, onlyMine, notes, look, auto, tl } = S;
  try { localStorage.setItem(KEY, JSON.stringify({ lane, enemy, pool, log, session, key, riotId, keyType, keyAt, mine, platform, me, best, onlyMine, notes, look, auto, tl })); } catch { /* privater Modus */ }
};
let champs = {}, items = {}, kits = {}, base = {}, lanes = {}, config = { live: false };
const name = (id) => champs[id]?.name || "Unbekannt";
const games = () => (config.live ? S.games : S.log);
const pool = () => S.pool[S.lane] || [];

const get = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
async function api(path, body, withKey = Boolean(body)) {
  const r = await fetch("api" + path, { method: body ? "POST" : "GET", headers: { "X-Session": S.session, ...(withKey && { "X-Riot-Key": S.key }) }, body: body && JSON.stringify(body) }).catch(() => { throw new Error("Keine Verbindung. Prüf dein Internet und versuch es noch einmal."); });
  const data = await r.json().catch(() => ({ message: "Der Server antwortet nicht richtig." }));
  if (!r.ok) throw Object.assign(new Error(data.message), data);
  return data;
}

// ---------- Aussehen ----------
let shown = null;
function applyLook() {
  const login = view() === "anmeldung", { bg, tone: t } = login ? { bg: RAMMUS, tone: RAMMUS } : resolve(S.look, S.auto);
  const root = document.documentElement.style, [acc, l, r] = (champs[t] || champs[RAMMUS]).pal;
  root.setProperty("--acc", acc); root.setProperty("--l", l); root.setProperty("--r", r);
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
  $("account").setAttribute("aria-label", mine === "Aussehen" ? "Einstellungen" : `Einstellungen von ${mine}`);
}

// ---------- Draft ----------
const picks = () => rank({ lanes, lane: S.lane, enemy: S.enemy, games: games(), pool: pool(), blocked: [...S.bans, ...S.foes], allies: S.allies, champs, onlyMine: S.onlyMine });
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
  drawDetail(sel);
  chips(list.slice(0, S.show).map((x) => x.champ));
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
const rowText = (x) => x.direct.n && S.enemy ? `du ${x.direct.w}:${x.direct.n - x.direct.w} im Matchup` : x.onChamp.n ? `du ${x.onChamp.w}:${x.onChamp.n - x.onChamp.w} insgesamt` : pool().includes(x.champ) ? "in deinem Pool"
  : S.enemy && x.meta.raw == null ? "online kaum gespielt" : `online ${pct(S.enemy ? x.meta.raw : x.meta.wr)}`;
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
  $("slots").innerHTML = row("Dein Team", "allies", 4) + row("Enemy Team", "foes", 4) + row("Gebannt", "bans", 10, "ban")
    + (S.enemy || S.allies.length || S.foes.length || S.bans.length ? `<button data-act="reset">Neuer Draft</button>` : "");
}

const itemLi = (id, extra = "") => items[id] ? `<li>${icon(id, "i")}<span>${esc(items[id].name)}${extra}</span></li>` : "";

function drawDetail(x) {
  if (!x) return void ($("detail").innerHTML = "<h2>Kein Pick ausgewählt</h2>");
  const n = esc(name(x.champ)), foe = S.enemy ? esc(name(S.enemy)) : "";
  const part = (label, v) => { const w = Math.min(50, Math.abs(v) * 5); return `<div><span>${label}</span><i style="--s:${v < 0 ? 50 - w : 50}%;--w:${w}%;--k:var(--${v < 0 ? "down" : "up"})"></i><span class="num ${tone(v)}">${plus(v)}</span></div>`; };
  const p = x.parts;
  const parts = [part(S.enemy ? "Matchup online" : "Stärke online", p.meta),
    x.onChamp.n ? part(`Du mit ${n}`, p.form) : "", x.direct.n && S.enemy ? part(`Du gegen ${foe}`, p.vs) : "",
    p.practice < -0.05 ? part("Wenig Übung", p.practice) : "", x.fit.points ? part("Passt ins Team", p.team) : ""].join("");
  const build = lanes[S.lane]?.[x.champ]?.build;
  const team = [S.enemy, ...S.foes].map((id) => champs[id]).filter(Boolean);
  const changes = adapt(champs[x.champ], champs[S.enemy], team, items, build);
  const lg = laneStats(games().filter((g) => g.lane === S.lane && g.champ === x.champ), S.tl);
  const mine = ownItems(games().filter((g) => g.champ === x.champ && g.lane === S.lane), items);
  const sure = S.enemy ? (x.meta.n >= 800 ? "" : x.meta.n >= 150 ? "Mittlere Datenlage" : "Dünne Datenlage, eher eine Tendenz") : "";
  $("detail").innerHTML = `<h2>Warum ${n}${foe ? ` gegen ${foe}` : ""}?</h2>
    <div class="parts">${parts}</div>
    <p class="soft">Prozentpunkte gegenüber einem ausgeglichenen Matchup. ${S.enemy ? `${nf(x.meta.n)} Games online` : `${nf(x.meta.n)} Games online auf dieser Lane`}${sure ? `. ${sure}` : ""}.${x.fit.notes.length ? " " + esc(x.fit.notes.map((t) => t[0].toUpperCase() + t.slice(1)).join(". ")) + "." : ""}</p>
    ${build ? `<h3>Standard-Build</h3><ul class="items">${[...(build.start || []), build.boots, ...(build.core || []), ...(build.more || [])].filter(Boolean).filter((id, i, a) => a.indexOf(id) === i).map((id) => itemLi(id)).join("")}</ul>
      ${build.runes?.length ? `<p><b>Runes:</b> ${build.runes.map(esc).join(", ")}</p>` : ""}${build.skills ? `<p><b>Skill Max:</b> ${esc(build.skills)}</p>` : ""}` : ""}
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
    ${a.runes.length ? `<p><b>Runes:</b> ${a.runes.map(esc).join(", ")}</p>` : ""}${a.tip ? `<p lang="en">${esc(a.tip)} <span class="soft">(OP.GG)</span></p>` : ""}`;
}

// ---------- Champion-Auswahl ----------
let target = "enemy";
const TITLES = { me: "Dein Champion", enemy: "Gegner auf deiner Lane", allies: "Pick in deinem Team", foes: "Pick im Enemy Team", bans: "Gebannte Champions", pool: "Dein Champion-Pool", jgl: "Enemy Jungler", bg: "Hintergrund wählen", tone: "Farbtöne wählen", aram: "Dein ARAM-Champion" };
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
  const at = target === "jgl" ? "JUNGLE" : S.lane, share = (id) => lanes[at]?.[id]?.n || 0;
  const on = target === "pool" ? pool() : target === "enemy" ? [S.enemy] : target === "me" ? [S.pick] : target === "jgl" ? [S.jgl] : target === "aram" ? [S.aram] : target === "bg" ? [S.look.bc] : target === "tone" ? [S.look.fc] : S[target];
  const total = Object.values(lanes[at] || {}).reduce((s, c) => s + c.n, 0);
  const list = Object.keys(champs).map(Number).filter((id) => norm(champs[id].name).includes(q));
  // Beim Lane-Gegner stehen die üblichen Champions der Lane vorn, sonst alphabetisch.
  const common = (id) => ["enemy", "me", "pool", "jgl"].includes(target) && share(id) > total * 0.004;
  list.sort((a, b) => common(b) - common(a) || champs[a].name.localeCompare(champs[b].name, "de"));
  $("grid").innerHTML = list.map((id) => `<button data-champ="${id}" aria-pressed="${on.includes(id)}">${icon(id)}${esc(name(id))}</button>`).join("") || "<p>Kein Champion mit diesem Namen.</p>";
}
function choose(id) {
  const toggle = (a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]);
  if (target === "enemy") { S.enemy = id; if (view() === "draft") S.pick = null; $("picker").close(); }
  else if (target === "me") { S.pick = id; $("picker").close(); }
  else if (target === "jgl") { S.jgl = id; $("picker").close(); }
  else if (target === "aram") { S.aram = id; S.aug = null; $("picker").close(); }
  else if (target === "bg") { Object.assign(S.look, { b: "own", bc: id }); $("picker").close(); }
  else if (target === "tone") { Object.assign(S.look, { f: "own", fc: id }); $("picker").close(); }
  else if (target === "pool") { S.pool = { ...S.pool, [S.lane]: toggle(pool()) }; drawGrid(); }
  else if (target === "bans") { S.bans = toggle(S.bans).slice(0, 10); drawGrid(); }
  else { S[target] = toggle(S[target]).slice(0, 4); $("picker").close(); }
  save(); draw();
}

// ---------- Spielplan ----------
const TABS = [["lane", "Lane"], ["jungle", "Enemy Jungle"], ["late", "Mid & Late"], ["kit", "Skills & Build"]];
const SUMS = { 1: "Cleanse", 3: "Exhaust", 4: "Flash", 6: "Ghost", 7: "Heal", 11: "Smite", 12: "Teleport", 14: "Ignite", 21: "Barrier" };
let planAdvice = { key: "", data: null };
function drawPlan() {
  const v = $("v-spielplan"), id = S.pick ?? picks()[0]?.champ, foe = champs[S.enemy], me = champs[id];
  const m = me && foe && id !== S.enemy ? matchup(lanes, S.lane, id, S.enemy) : null, my = lanes[S.lane][id], their = lanes[S.lane][S.enemy];
  const key = [S.lane, id, S.enemy].join(), a = planAdvice.key === key ? planAdvice.data : null;
  const side = (c, cid, pick, text) => `<div class="vside">${art(cid)}<div><small>${text}</small><b>${esc(c?.name || "Noch offen")}</b><button data-pick="${pick}">${c ? "Wechseln" : "Wählen"}</button></div></div>`;
  const head = (mid) => `<section class="versus">${side(me, id, "me", `Du, ${laneName[S.lane]}`)}<div class="mid">${mid}</div>${side(foe, S.enemy, "enemy", "Gegner")}</section>`;
  if (!m) { top("Spielplan"); return void (v.innerHTML = head("<b>VS</b>") + `<p class="note">Wähl zwei verschiedene Champions, dann entsteht hier dein Spielplan.</p>`); }
  const own = games().filter((g) => g.lane === S.lane && g.enemy === S.enemy), rec = laneStats(own, S.tl), vs = tally(own);
  const p = gameplan({ lane: S.lane, me, foe, wr: m.wr, my, their, kits: { me: kits[id], foe: kits[S.enemy] }, items, advice: a, record: rec });
  top(`${me.name} gegen ${foe.name}`, `${p.lead}. ${pct(m.wr)} erwartete Winrate${m.n ? ` aus ${nf(m.n)} Games online` : ", geschätzt aus der Stärke beider Champions"}`);
  const meter = ([n, x, src]) => `<li><span>${n}<small>${src}</small></span><i style="--p:${50 - x * 50}%"></i><span class="who ${x > 0.12 ? "up" : x < -0.12 ? "down" : "soft"}">${x > 0.12 ? "Du" : x < -0.12 ? esc(foe.name) : "Even"}</span></li>`;
  const list = (l, cls) => `<ul class="${cls}">${l.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  const phases = (ps) => `<ol class="phases">${ps.map((x) => `<li><header><time>${x.time}</time><h3>${esc(x.title)}</h3></header><div>${list(x.do, "do")}${list(x.watch, "watch")}</div></li>`).join("")}</ol>`;
  const box = (t, l, cls = "") => (l?.length ? `<section class="box ${cls}"><h3>${t}</h3>${list(l, "tips")}</section>` : "");
  const note = `${S.lane}:${id}:${S.enemy}`;
  const body = {
    lane: () => `${phases(p.phases)}<div class="grid3">${box("Wave Management", p.waves)}${box("Deine Ziele", p.goals)}${box(`Gegen ${esc(foe.name)}`, kits[S.enemy]?.foe)}</div>
      ${S.lane === "UTILITY" || S.lane === "BOTTOM" ? `<p class="soft">Die Lane-Wertung vergleicht dich mit deinem direkten Gegenüber. In der Botlane entscheidet das Duo mit.</p>` : ""}`,
    jungle: () => drawJungle(),
    late: () => `${phases(p.later)}<div class="grid3">${box("Roams und Map", p.roam)}<section class="box"><h3>Teamfights</h3><p>${esc(p.fight)}</p></section>${box(`Mit ${esc(me.name)}`, kits[id]?.me)}</div>
      <section class="box"><h3>Winrate nach Spieldauer</h3><p class="soft">In Minuten, farbig ${esc(me.name)}, weiß ${esc(foe.name)}. Die Balken beginnen bei 40 %.</p><ol class="curve">${p.curve.map((c) => `<li><span>${c.label}</span><div>${curveLine(c.me, "var(--acc)")}${curveLine(c.foe, "rgba(255,255,255,.6)")}</div></li>`).join("")}</ol></section>`,
    kit: () => `<div class="grid2">${spells(foe, kits[S.enemy], p.theirKey, their?.build?.order, "Diesen Skill tracken")}${spells(me, kits[id], p.myKey, my?.build?.order, "Diesen Skill aufheben")}</div>${buildBox(me, a?.core?.length ? { ...a, more: a.more || [] } : my?.build, Boolean(a?.core?.length))}`,
  };
  v.innerHTML = `${head(`<strong class="big num">${pct(m.wr)}</strong><small>${vs.n ? `Du ${vs.w}:${vs.n - vs.w} gegen ${esc(foe.name)}` : "Noch kein eigenes Game"}</small>`)}
    <div class="intro"><section class="box"><h2>Wer gewinnt was?</h2><ol class="meters">${p.meters.map(meter).join("")}</ol></section>
      <section class="box hot"><h2>Darauf kommt es an</h2><ol class="keys">${p.keys.map((k) => `<li>${esc(k)}</li>`).join("")}</ol>${a?.tip ? `<p lang="en"><b>OP.GG:</b> ${esc(a.tip)}</p>` : ""}</section></div>
    <div class="tabs" role="group" aria-label="Teil des Spielplans">${TABS.map(([k, n]) => `<button data-tab="${k}" aria-pressed="${S.tab === k}">${n}</button>`).join("")}</div>
    <div class="tabbody">${body[S.tab]()}</div>
    <section class="box"><h3><label for="note">Deine Notizen zu diesem Matchup</label></h3><textarea id="note" rows="3" data-key="${note}" placeholder="Was hat funktioniert, was nicht?">${esc(S.notes[note])}</textarea><p class="soft">Bleiben in diesem Browser gespeichert. Zeiten gelten für Normal und Ranked in Season 2026, Item-Zeitpunkte sind Schätzungen.</p></section>`;
  if (planAdvice.key !== key) advice(id).then((data) => { planAdvice = { key, data }; if (data && !document.activeElement?.matches("#note")) drawIf("spielplan"); });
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
    ${b.runes?.length ? `<p><b>Runes:</b> ${b.runes.map(esc).join(", ")}</p>` : ""}${b.sums?.length ? `<p><b>Summoner Spells:</b> ${b.sums.map((x) => esc(SUMS[x] || x)).join(", ")}</p>` : ""}${b.skills ? `<p><b>Skill Max:</b> ${esc(b.skills)}</p>` : ""}</section>`;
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
  const id = S.mine, wanted = S.games.filter((g) => g.x?.me && g.x.foe).slice(0, TL_MAX), open = wanted.filter((g) => S.tl[g.match] === undefined);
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
    if (S.tlJob.done % 5 === 0) { save(); if (S.tab === "jungle") drawIf("spielplan"); }
  }
  S.tlJob = null;
  save(); if (!document.activeElement?.matches("input,textarea")) { drawIf("bilanz"); drawIf("spielplan"); }
}
document.addEventListener("input", (e) => { if (e.target.id === "note") { S.notes[e.target.dataset.key] = e.target.value; save(); } });

// ---------- Bilanz ----------
const wrBar = (r, label, img) => `<li>${img ?? ""}<span>${label}</span><i style="--w:${r.wr}%;--k:var(--${r.wr >= 50 ? "up" : "down"})"></i><span class="num">${pct(r.wr, 0)} <span class="soft">${r.w}:${r.n - r.w}</span></span></li>`;
const champBar = (r) => wrBar(r, esc(name(r.id)), icon(r.id));
const msg = () => (S.msg ? `<p class="note bad" role="alert">${esc(S.msg)}</p>` : "");
const me = () => S.group?.find((p) => p.id === S.me);

const loginForm = (t, tag = "h2") => `<form class="formbox" id="login"><${tag}>${t}</${tag}>${msg()}<div class="wide"><label for="riotid">Riot-ID<input id="riotid" type="text" value="${esc(S.riotId)}" placeholder="Name#EUW" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
  <label for="platform">Region<select id="platform">${(config.platforms || ["euw1"]).map((p) => `<option value="${esc(p)}" ${p === S.platform ? "selected" : ""}>${esc(p.replace(/\d$/, "").toUpperCase())}</option>`).join("")}</select></label></div>
  <fieldset><legend>Welchen API-Key hast du?</legend><div class="seg">${[["temp", "Temporär", "24 Stunden"], ["perm", "Dauerhaft", "einmal beantragen"]].map(([v, n, t]) => `<label for="kt-${v}"><input type="radio" name="keytype" id="kt-${v}" value="${v}" ${S.keyType === v ? "checked" : ""}>${n}<small>${t}</small></label>`).join("")}</div></fieldset>
  <label for="key">Dein Riot-API-Key<input id="key" type="password" placeholder="RGAPI-..." autocomplete="off" required></label>
  <details class="hint temp"><summary>So bekommst du ihn sofort</summary><ol><li>Auf <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> mit deinem Riot-Account anmelden.</li><li>Auf der Startseite „Regenerate API Key“ drücken und den Key kopieren.</li></ol>Er gilt 24 Stunden. Danach trägst du einen neuen ein, deine Games bleiben gespeichert.</details>
  <details class="hint perm"><summary>So beantragst du ihn einmalig</summary><ol><li>Auf <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> anmelden und „Register Product“ öffnen.</li><li>„Personal API Key“ wählen und kurz beschreiben, wofür du ihn brauchst.</li><li>Auf die Freigabe von Riot warten und den Key hier eintragen.</li></ol>Er läuft nicht täglich ab. Bis er da ist, nimm den temporären.</details>
  <button class="main">Anmelden</button><p>Key und Anmeldung merkt sich nur dieses Gerät. Der Server lädt damit deine Games und speichert den Key nicht. Dein Riot-Passwort brauchst du nie.</p>${tag === "h1" ? `<p><a href="#draft">Ohne Anmeldung umsehen</a></p>` : ""}</form>`;
const drawLogin = () => { document.title = "Anmelden | Lanepick"; $("v-anmeldung").innerHTML = loginForm("Lanepick", "h1"); };

function drawBilanz() {
  const v = $("v-bilanz"), p = me();
  if (config.live && !p) { top("Deine Bilanz"); v.innerHTML = `<div class="main-col">${S.msg ? loginForm("Anmelden") : "<p>Wird geladen.</p>"}</div>`; return; }
  const all = games(), rows = all.filter((g) => g.lane === S.lane), t = tally(rows), own = !p || p.id === S.mine, tl = own ? S.tl : {}, work = focus(all, tl).slice(0, 5), st = laneStats(rows, tl);
  top(p && !own ? `Bilanz von ${p.name}` : "Deine Bilanz", p ? `${p.tier ? `${esc(p.tier[0] + p.tier.slice(1).toLowerCase())} ${esc(p.division)}, ${p.lp} LP` : "Ohne Rang"}, ${nf(all.length)} Games ausgewertet` : "");
  const sync = S.sync ? `<div class="note" role="status">${S.sync.wait ? `Riot bremst kurz, weiter in ${S.sync.wait} s.` : "Games werden geladen."} ${nf(S.sync.done)} von ${nf(S.sync.total)}<progress max="${S.sync.total || 1}" value="${S.sync.done}"></progress></div>` : "";
  const byEnemy = summary(rows, "enemy").filter((r) => r.n >= 3);
  const hard = byEnemy.filter((r) => r.wr < 50).sort((a, b) => a.wr - b.wr || b.n - a.n).slice(0, 6), easy = byEnemy.filter((r) => r.wr >= 50).sort((a, b) => b.wr - a.wr || b.n - a.n).slice(0, 6);
  const top2 = autoLook(all), sum = Object.fromEntries(summary(all, "champ").map((r) => [r.id, r]));
  const hero = (id, label, sets) => (sum[id] ? `<div>${art(id)}<div>${label}${own && sets ? `, ${sets}` : ""}<b>${esc(name(id))}</b>${nf(sum[id].n)} Games, ${pct(sum[id].wr, 0)}</div></div>` : "");
  const list = (h, r) => (r.length ? `<section><h3>${h}</h3><ol class="bars">${r.map(champBar).join("")}</ol></section>` : "");
  v.innerHTML = `<aside><div>${t.n ? `<div class="big num">${pct(t.wr, 0)}</div><p class="soft">aus ${nf(t.n)} Games auf ${laneName[S.lane]}</p>` : `<p>Noch keine Games auf ${laneName[S.lane]}</p>`}</div>
      ${p && !own ? `<button class="main" data-use="${esc(S.mine)}">Zurück zu meinem Account</button>` : p ? `<button class="main" data-act="refresh" ${S.sync ? "disabled" : ""}>Neue Games laden</button><button data-act="older" ${S.sync ? "disabled" : ""}>Ältere Games laden</button>` : ""}
      ${work.length ? `<h3>Daran kannst du arbeiten</h3><ol class="goals">${work.map(([t, x]) => `<li>${esc(t)}<p>${esc(x)}</p></li>`).join("")}</ol>` : ""}
      ${p && own && S.keyType === "temp" && !S.badKey ? `<p class="soft">Dein temporärer API-Key gilt höchstens bis ${new Date(S.keyAt + 864e5).toLocaleString("de-DE", { weekday: "long", hour: "2-digit", minute: "2-digit" })}.</p><button data-act="newkey">Key wechseln</button>` : ""}
      ${p && own ? `<button data-act="logout">Abmelden</button>` : ""}</aside>
    <div class="main-col">${S.badKey ? loginForm("API-Key eintragen") : msg()}${sync}
      ${p ? "" : `<p class="note">Diese Vorschau kann keine Riot-Accounts verbinden. Trag Ergebnisse im Draft von Hand ein, sie bleiben in diesem Browser. Das automatische Laden läuft in der Version auf eurem eigenen Server.</p>`}
      ${all.length ? `<div class="heroes">${hero(top2.tone, "Meistgespielt", S.look.f === "auto" && "gibt die Farben vor")}${hero(top2.bg, "Beste Winrate", S.look.b === "auto" && "gibt den Hintergrund vor")}</div>
        ${t.n ? list(`Deine Champions auf ${laneName[S.lane]}`, summary(rows, "champ").slice(0, 12)) : ""}
        ${profile(st, rows, tl)}
        ${byEnemy.length ? `<div class="two">${list("Dagegen verlierst du", hard)}${list("Dagegen gewinnst du", easy)}</div><p class="soft">Nur Gegner, gegen die du mindestens dreimal gespielt hast.</p>` : ""}
        <h3>Deine Lanes</h3><ol class="bars txt">${LANES.map(([id, n]) => [n, tally(all.filter((g) => g.lane === id))]).filter(([, r]) => r.n).map(([n, r]) => wrBar(r, n)).join("")}</ol>`
      : `<p class="note">${p ? "Noch keine Games geladen." : "Noch keine Ergebnisse eingetragen."}</p>`}</div>`;
}

// Laning und Spielweise in Zahlen, nur was wirklich vorliegt.
function profile(st, rows, tl) {
  const tile = (v, l, s = "") => (v == null ? "" : `<li><b class="num">${v}</b><span>${l}</span>${s ? `<small>${s}</small>` : ""}</li>`), side = (id) => tally(rows.filter((g) => g.x?.s === id)), blue = side(100), red = side(200), has = (x, f) => (x == null ? null : f(x));
  if (!st.n && !st.details) return "";
  const res = (r) => tally(rows.filter((g) => laneResult(g, tl) === r));
  return `<h3>Deine Laning Phase auf ${laneName[S.lane]}</h3>
    ${st.n ? `<div class="wld" role="img" aria-label="${st.won} Lanes gewonnen, ${st.even} even, ${st.lost} verloren"><i style="flex:${st.won}" class="w">${st.won || ""}</i><i style="flex:${st.even}">${st.even || ""}</i><i style="flex:${st.lost}" class="l">${st.lost || ""}</i></div>
    <p class="soft">${st.won} gewonnen, ${st.even} even, ${st.lost} verloren.${res(1).n ? ` Nach gewonnener Lane holst du ${pct(res(1).wr, 0)} der Games,` : ""}${res(-1).n ? ` nach verlorener ${pct(res(-1).wr, 0)}.` : ""} Eine Lane zählt als gewonnen ab 300 Gold Vorsprung bei Minute 14, ohne Zeitverlauf gilt Riots eigene Wertung.</p>` : ""}
    <ul class="tiles">${tile(has(st.g10, sgn), "Gold bei Min. 10", "gegen deinen Gegner")}${tile(has(st.c10, sgn), "CS bei Min. 10", "gegen deinen Gegner")}${tile(has(st.cs10, (x) => nf(x)), "CS nach 10 Min.")}${tile(st.timelines ? `${st.soloW}:${st.soloL}` : null, "Solo Kills vor Min. 15", "für dich : gegen dich")}${tile(has(st.early, (x) => nf(x, 1)), "Tode vor Min. 15", st.deaths ? `${st.ganked} von ${st.deaths} durch Ganks` : "")}
      ${tile(has(st.kp, (x) => pct(x * 100, 0)), "Kill Participation")}${tile(has(st.dmg, (x) => pct(x * 100, 0)), "Anteil am Teamschaden")}${tile(has(st.vision, (x) => nf(x, 1)), "Vision Score pro Min.")}${tile(has(st.pinks, (x) => nf(x, 1)), "Control Wards pro Game")}${tile(blue.n && red.n ? `${nf(blue.wr)} / ${nf(red.wr)} %` : null, "Blue / Red Side")}</ul>
    ${S.tlJob ? `<p class="soft" role="status">Zeitverläufe werden ausgewertet: ${S.tlJob.done} von ${S.tlJob.total}.</p>` : ""}`;
}

async function runSync(older = false) {
  if (S.sync || !S.mine) return;
  const id = S.mine;
  S.msg = ""; S.sync = { done: 0, total: 0, wait: 0 }; draw();
  const pause = async (sec) => { for (let s = sec; s > 0; s--) { S.sync.wait = s; drawIf("bilanz"); await new Promise((r) => setTimeout(r, 1000)); } S.sync.wait = 0; };
  try {
    let scan;
    while (!scan) try { scan = await api("/scan", { older }); } catch (e) { if (e.error !== "wait") throw e; await pause(e.retryAfter); }
    if (older && scan.end) S.msg = "Riot liefert keine älteren Games mehr.";
    S.sync.total = scan.left;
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
  } catch (e) { S.msg = e.message; S.badKey = e.error === "key"; if (e.error === "session") S.session = ""; }
  S.sync = null;
  await Promise.all([loadGames(), loadGroup()]).catch(() => {});
  draw();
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
  if (S.group?.find((x) => x.id === S.mine)?.todo > 0) runSync(); else loadTimelines();
}

const forget = () => Object.assign(S, { session: "", key: "", mine: null, me: null, games: [], group: null, badKey: false, auto: null, tl: {} });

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
      <div class="mini"></div><button data-use="${esc(p.id)}" class="${p.id === S.me ? "main" : ""}">${p.id === S.me ? "Ausgewählt" : "Auswählen"}</button>${p.id === S.mine ? `<button data-remove="1">Meine Daten löschen</button>` : ""}</div></li>`).join("") || `<li>Noch ist niemand verbunden.</li>`}</ol>`;
  for (const p of list) {
    if (!groupGames.has(p.id + p.games)) groupGames.set(p.id + p.games, api("/games?player=" + encodeURIComponent(p.id)).then((r) => r.games).catch(() => []));
    const own = await groupGames.get(p.id + p.games), best = summary(own, "champ").slice(0, 3);
    const box = [...v.querySelectorAll("[data-top]")].find((e) => e.dataset.top === p.id);
    if (!box || !own.length) continue;
    box.querySelector(".cover").innerHTML = art(best[0].id);
    box.querySelector("strong").textContent = pct(tally(own).wr, 0);
    box.querySelector(".mini").innerHTML = best.map((r) => `<span title="${esc(name(r.id))}: ${pct(r.wr, 0)} aus ${r.n} Games">${icon(r.id, "c", name(r.id))}</span>`).join("");
  }
}

// ---------- Training ----------
function newQuiz() {
  const table = lanes[S.lane] || {}, ids = Object.keys(table).map(Number).filter((id) => champs[id]).sort((a, b) => table[b].n - table[a].n).slice(0, 35);
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  for (let i = 0; i < 60; i++) {
    const enemy = pick(ids);
    const opts = ids.filter((id) => id !== enemy && (table[id].vs[enemy]?.n || 0) >= 200).map((id) => ({ id, ...matchup(lanes, S.lane, id, enemy) })).sort((a, b) => b.wr - a.wr);
    const best = pick(opts.slice(0, 4)), rest = opts.filter((o) => best && o.wr < best.wr - 1.5);
    if (!best || rest.length < 3) continue;
    const three = rest.sort(() => Math.random() - 0.5).slice(0, 3);
    return { enemy, right: best.id, options: [best, ...three].sort(() => Math.random() - 0.5), answer: null };
  }
  return null;
}
function drawTraining() {
  if (!S.quiz || S.quiz.lane !== S.lane) S.quiz = { ...(newQuiz() || { empty: true }), lane: S.lane };
  const q = S.quiz, done = q.answer != null;
  top("Welcher Pick gewinnt am häufigsten?", `Konter-Training auf ${laneName[S.lane]}`);
  $("v-training").innerHTML = q.empty ? `<div class="main-col"><p class="note">Für diese Lane reichen die Daten noch nicht für ein Quiz.</p></div>` : `<aside><div class="foe">${art(q.enemy)}<div><small>Der Gegner pickt</small><h2>${esc(name(q.enemy))}</h2></div></div>
      <div class="count"><div><b class="num">${S.streak}</b><span class="soft">in Folge</span></div><div><b class="num">${S.best}</b><span class="soft">Rekord</span></div></div></aside>
    <div class="main-col"><div class="answers">${q.options.map((o) => `<button data-answer="${o.id}" ${done ? "disabled" : ""} class="pick ${done && o.id === q.right ? "right" : done && o.id === q.answer ? "wrong" : ""}">${art(o.id)}<span><b>${esc(name(o.id))}</b>${done ? `<strong class="num">${pct(o.wr)}</strong>` : ""}</span></button>`).join("")}</div>
      <div class="verdict" role="status">${done ? `<span>${q.answer === q.right ? "Richtig." : `Besser wäre ${esc(name(q.right))}.`}</span><button class="main" data-act="next">Nächster Gegner</button>` : "Tippe auf deinen Pick."}</div></div>`;
}

// ---------- ARAM ----------
let aram = null, augQuery = "";
const plainText = (s) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
async function drawAram() {
  const v = $("v-aram");
  top("ARAM und Augments", "Eigene Empfehlungen für ARAM: Mayhem, getrennt von deiner Bilanz");
  if (!aram) {
    v.innerHTML = `<div class="main-col"><p>Wird geladen.</p></div>`;
    try { aram = await get("data/aram.json"); } catch { v.innerHTML = `<div class="main-col"><p class="note">Die ARAM-Daten ließen sich nicht laden. Lade die Seite neu.</p></div>`; return; }
  }
  const all = Object.entries(aram.champs).map(([id, c]) => ({ id: Number(id), ...c })).sort((a, b) => b.wr - a.wr || a.rank - b.rank);
  // Ohne Auswahl steht der eigene Lieblings-Champion vorn.
  S.aram ??= S.auto?.tone && aram.champs[S.auto.tone] ? S.auto.tone : all[0].id;
  const c = aram.champs[S.aram], n = esc(name(S.aram));
  v.innerHTML = `<aside><div class="foe">${art(S.aram)}<div><small>Du spielst</small><h2>${n}</h2><small>${pct(c.wr, 0)} Winrate in ARAM, Platz ${c.rank}</small><button data-pick="aram">Champion wechseln</button></div></div>
      <label for="augq" class="find">Augment suchen<input id="augq" type="search" value="${esc(augQuery)}" placeholder="Name oder Wirkung" autocomplete="off"></label>
      <p class="soft">Tipp auf ein Augment, um zu sehen, mit wem es am besten läuft.</p>
      <h3>Stark in ARAM</h3><ol class="thumbs">${all.slice(0, 8).map((x) => `<li><button class="t" data-aram="${x.id}" aria-label="${esc(name(x.id))}, ${pct(x.wr, 0)}" title="${esc(name(x.id))}, ${pct(x.wr, 0)}" aria-pressed="${x.id === S.aram}">${art(x.id)}</button></li>`).join("")}</ol></aside>
    <div class="main-col"><section id="augs" aria-live="polite"></section>
      <h3>Build für ${n} in ARAM</h3><ul class="items">${c.items.map((x) => itemLi(x)).join("")}</ul>
      ${c.runes.length ? `<p><b>Runes:</b> ${c.runes.map(esc).join(", ")}</p>` : ""}${c.skills ? `<p><b>Skill Max:</b> ${esc(c.skills)}</p>` : ""}
      <p class="soft">Die Wertung kommt von OP.GG, höher ist besser, Stand ${esc(aram.date)}. OP.GG gibt über diese Schnittstelle nur Augments ab Stufe 3 heraus. Fehlt ein Augment in der Liste, kann es trotzdem sehr gut sein. Die ARAM-Winrate und der Build gelten für ARAM allgemein.</p></div>`;
  drawAugs();
}
function drawAugs() {
  const q = plainText(augQuery), mine = aram.champs[S.aram].aug, hit = ([id]) => !q || plainText(aram.augs[id].join(" ")).includes(q);
  const li = ([id, score]) => { const open = S.aug === id;
    const best = open ? Object.entries(aram.champs).map(([c, x]) => [Number(c), x.aug.find((a) => a[0] === id)?.[1]]).filter((x) => x[1] != null).sort((a, b) => b[1] - a[1]).slice(0, 8) : [];
    return `<li><button data-aug="${id}" aria-expanded="${open}"><span><b>${esc(aram.augs[id][0])}</b>${aram.augs[id][1] !== aram.augs[id][0] ? `<small class="de">${esc(aram.augs[id][1])}</small>` : ""}<small>${esc(aram.augs[id][2])}</small></span><strong class="num">${score ?? ""}</strong></button>
      ${open ? `<div class="with"><small>Am besten mit</small>${best.map(([c, s]) => `<button data-aram="${c}" title="${esc(name(c))}">${icon(c)}<span>${esc(name(c))} <b class="num">${s}</b></span></button>`).join("")}</div>` : ""}</li>`; };
  const list = mine.filter(hit), rest = q ? Object.keys(aram.augs).map((id) => [Number(id)]).filter((a) => hit(a) && !mine.some((m) => m[0] === a[0])).slice(0, 12) : [];
  $("augs").innerHTML = `<h3>Beste Augments für ${esc(name(S.aram))}</h3>${list.length ? `<ol class="augs">${list.slice(0, q ? 30 : 12).map(li).join("")}</ol>` : `<p class="note">Kein passendes Augment mit Wertung für ${esc(name(S.aram))}.</p>`}
    ${rest.length ? `<h3>Ohne Wertung für ${esc(name(S.aram))}</h3><ol class="augs">${rest.map(li).join("")}</ol>` : ""}`;
}
document.addEventListener("input", (e) => { if (e.target.id === "augq") { augQuery = e.target.value; drawAugs(); } });

// ---------- Einstellungen ----------
function drawSettings() {
  const L = S.look, own = summary(games(), "champ").map((r) => r.id);
  const opt = (g, v, n, t) => `<button data-look="${g}" data-v="${v}" aria-pressed="${L[g] === v}">${n}<small>${t}</small></button>`;
  const thumbs = (g, pick) => { const on = L[g] === "own" ? L[g + "c"] : null;
    return `<div class="thumbs">${[...new Set([RAMMUS, ...(on ? [on] : []), ...own, 711, 103, 84, 238, 412, 222, 54])].filter((id) => champs[id]).slice(0, 8).map((id) => `<button class="t" data-look="${g}" data-v="own" data-c="${id}" aria-label="${esc(name(id))}" title="${esc(name(id))}" aria-pressed="${id === on}">${art(id)}</button>`).join("")}<button data-pick="${pick}">Alle Champions</button></div>`; };
  top("Einstellungen", "Alles ändert sich sofort und bleibt auf diesem Gerät gespeichert.", `<button data-act="look">Zurück auf Standard</button>`);
  $("v-einstellungen").innerHTML = `<h2>Hintergrund</h2><div class="opts">${opt("b", "auto", "Automatisch", "Champion mit deiner besten Winrate")}${opt("b", "rammus", "Rammus", "Der Standard")}${opt("b", "own", "Eigener Champion", L.b === "own" ? esc(name(L.bc)) : "Wähl unten aus")}</div>${thumbs("b", "bg")}
    <h2 style="margin-top:26px">Farbtöne</h2><div class="opts">${opt("f", "auto", "Automatisch", "Dein meistgespielter Champion")}${opt("f", "bg", "Wie der Hintergrund", "Farben passen zum Bild")}${opt("f", "own", "Eigene Farben", L.f === "own" ? esc(name(L.fc)) : "Wähl unten aus")}</div>${thumbs("f", "tone")}
    <label class="slide" for="blur">Hintergrund weichzeichnen<input id="blur" type="range" min="0" max="20" value="${L.blur}"></label>
    <p class="soft">Automatisch zeigt Rammus, solange keine Games geladen sind. Die beste Winrate zählt ab ${MIN_GAMES} Games mit einem Champion.</p>`;
}
document.addEventListener("input", (e) => { if (e.target.id === "blur") { S.look.blur = Number(e.target.value); save(); applyLook(); } });

// ---------- Steuerung ----------
const VIEWS = { draft: drawDraft, spielplan: drawPlan, bilanz: drawBilanz, gruppe: drawGruppe, training: drawTraining, aram: drawAram, einstellungen: drawSettings, anmeldung: drawLogin };
// Ohne Anmeldung ist die Anmeldung die Startseite, Draft, Spielplan und Training gehen auch so.
const view = () => {
  const h = location.hash.slice(1), out = config.live && !S.session;
  if (out && (!VIEWS[h] || ["bilanz", "gruppe"].includes(h))) return "anmeldung";
  return VIEWS[h] && (h !== "anmeldung" || out) ? h : "draft";
};
const drawIf = (v) => view() === v && VIEWS[v]();
function draw() {
  const v = view();
  if (!config.live) updateAuto();
  applyLook();
  $("app").hidden = v === "anmeldung";
  for (const k in VIEWS) $("v-" + k).hidden = k !== v;
  document.body.classList.toggle("nolane", v === "aram" || v === "einstellungen");
  drawFrame();
  document.querySelectorAll("nav a").forEach((a) => (a.hash === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  VIEWS[v]();
}
const ACTIONS = {
  reset: () => Object.assign(S, { enemy: null, allies: [], foes: [], bans: [], pick: null }),
  undo: () => { S.log = S.log.slice(1); },
  refresh: () => void runSync(), older: () => void runSync(true),
  newkey: () => { S.badKey = true; },
  logout: async () => { await api("/logout", {}).catch(() => {}); forget(); },
  next: () => { S.quiz = null; },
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
  if (b.id === "pickerclose") return $("picker").close();
  if (b.id === "more") { S.show += 12; return draw(); }
  if (d.champ) return choose(Number(d.champ));
  if (d.pick) return openPicker(d.pick);
  if (d.lane) Object.assign(S, { lane: d.lane, pick: null, show: 6, streak: view() === "training" ? 0 : S.streak });
  else if (d.choose) {
    S.pick = Number(d.choose); draw();
    if ($("detail").getBoundingClientRect().top > innerHeight * 0.75) $("detail").scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    return;
  }
  else if (d.aug) { S.aug = S.aug === Number(d.aug) ? null : Number(d.aug); return drawAugs(); }
  else if (d.aram) { S.aram = Number(d.aram); augQuery = ""; draw(); $("title").scrollIntoView({ block: "center" }); return; }
  else if (d.tab) { S.tab = d.tab; draw(); refocus(b); return; }
  else if (d.start) { S.start = d.start; draw(); refocus(b); return; }
  else if (d.look) Object.assign(S.look, { [d.look]: d.v }, d.c && { [d.look + "c"]: Number(d.c) });
  else if (d.drop) S[d.drop] = S[d.drop].filter((x) => x !== Number(d.id));
  else if (d.log) S.log = [{ ts: Date.now(), lane: S.lane, champ: S.pick ?? currentPick(), enemy: S.enemy, win: Number(d.log), items: [] }, ...S.log];
  else if (d.answer) {
    S.quiz.answer = Number(d.answer);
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
  const button = e.target.querySelector("button");
  if (e.target.id !== "login") return;
  const riotId = $("riotid").value.trim(), platform = $("platform").value;
  Object.assign(S, { riotId, platform, key: $("key").value.trim(), keyType: $("kt-perm").checked ? "perm" : "temp", keyAt: Date.now() });
  button.disabled = true; button.textContent = "Wird angemeldet";
  try {
    const { session, player } = await api("/login", { riotId, platform });
    Object.assign(S, { session, mine: player.id, me: player.id, games: [], msg: "", badKey: false });
    save(); await enter();
    location.hash = "#bilanz"; runSync();
  } catch (x) { S.msg = x.message; draw(); }
});
$("search").addEventListener("input", drawGrid);
$("search").addEventListener("keydown", (e) => { if (e.key === "Enter") { const b = $("grid").querySelector("button"); if (b && $("search").value) choose(Number(b.dataset.champ)); } });
$("picker").addEventListener("click", (e) => { if (e.target === $("picker")) $("picker").close(); });
$("onlymine").addEventListener("change", (e) => { S.onlyMine = e.target.checked; S.pick = null; save(); draw(); });
addEventListener("hashchange", () => { S.msg = ""; draw(); scrollTo(0, 0); $("title").focus({ preventScroll: true }); });
try {
  [champs, items, kits, base, config] = await Promise.all([get("data/champs.json"), get("data/items.json"), get("data/kits.json"), get("data/meta.json"),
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
if (config.live) { loadLive().then(draw, () => {}); if (S.session) enter(); }
