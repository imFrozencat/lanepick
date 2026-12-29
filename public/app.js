import { LANES, mergeMeta, rank, estimate, matchup, versus, summary, tally } from "./score.js";
import { adapt, ownItems } from "./items.js";
import { gameplan, focus } from "./plan.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const nf = (x, d = 0) => Number(x).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (x, d = 1) => nf(x, d) + " %";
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
const S = { lane: "MIDDLE", enemy: 84, pool: {}, log: [], session: "", key: "", riotId: "", keyType: "temp", keyAt: 0, mine: null, platform: "euw1", me: null, best: 0, onlyMine: false, notes: {}, ...saved,
  pick: null, allies: [], foes: [], bans: [], show: 12, games: [], group: null, sync: null, msg: "", quiz: null, streak: 0 };
const save = () => {
  const { lane, enemy, pool, log, session, key, riotId, keyType, keyAt, mine, platform, me, best, onlyMine, notes } = S;
  try { localStorage.setItem(KEY, JSON.stringify({ lane, enemy, pool, log, session, key, riotId, keyType, keyAt, mine, platform, me, best, onlyMine, notes })); } catch { /* privater Modus */ }
};
let champs = {}, items = {}, kits = {}, base = {}, lanes = {}, config = { live: false };
const name = (id) => champs[id]?.name || "Unbekannt";
const games = () => (config.live ? S.games : S.log);
const pool = () => S.pool[S.lane] || [];

const get = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(path); return r.json(); };
async function api(path, body) {
  const r = await fetch("api" + path, { method: body ? "POST" : "GET", headers: { "X-Session": S.session, ...(body && { "X-Riot-Key": S.key }) }, body: body && JSON.stringify(body) });
  const data = await r.json().catch(() => ({ message: "Der Server antwortet nicht richtig." }));
  if (!r.ok) throw Object.assign(new Error(data.message), data);
  return data;
}

// ---------- Draft ----------
const picks = () => rank({ lanes, lane: S.lane, enemy: S.enemy, games: games(), pool: pool(), blocked: [...S.bans, ...S.foes], allies: S.allies, champs, onlyMine: S.onlyMine });
function drawDraft() {
  $("lanes").innerHTML = LANES.map(([id, n]) => `<button data-lane="${id}" aria-pressed="${id === S.lane}">${n}</button>`).join("");
  $("onlymine").checked = S.onlyMine;
  const list = picks(), sel = list.find((x) => x.champ === S.pick) || list[0];
  drawStage(sel);
  drawSlots();
  $("listtitle").textContent = S.enemy ? `Beste Picks gegen ${name(S.enemy)}` : `Stärkste Picks auf ${laneName[S.lane]}`;
  $("ranking").innerHTML = list.slice(0, S.show).map((x) => `<li><button data-choose="${x.champ}" aria-pressed="${x === sel}">
      ${icon(x.champ)}<b>${esc(name(x.champ))}</b><small>${rowText(x)}</small>
      <strong class="num ${tone(x.wr - 50)}">${pct(x.wr)}</strong></button></li>`).join("")
    || `<li class="note">${S.onlyMine ? "Auf dieser Lane kennt die Seite noch keine Champions von dir. Stell deinen Pool zusammen oder verbinde deinen Account." : "Für diese Lane fehlen noch Daten."}</li>`;
  $("more").hidden = list.length <= S.show;
  drawDetail(sel);
}
const rowText = (x) => {
  const online = S.enemy ? (x.meta.raw == null ? "online kaum gespielt" : `online ${pct(x.meta.raw)}`) : `online ${pct(x.meta.wr)}`;
  const own = x.direct.n && S.enemy ? `du ${x.direct.w}:${x.direct.n - x.direct.w} im Matchup` : x.onChamp.n ? `du ${x.onChamp.w}:${x.onChamp.n - x.onChamp.w} insgesamt` : pool().includes(x.champ) ? "in deinem Pool" : "";
  return online + (own ? ` · ${own}` : "");
};
const art = (id) => !champs[id] ? "" : sheets ? (() => { const n = place("c", id) % 30; return `<svg viewBox="${(n % 6) * 640} ${Math.floor(n / 6) * 360} 640 360" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><image href="img/s${Math.floor(place("c", id) / 30)}.webp" width="3840" height="1800"/></svg>`; })() : `<img src="img/s/${Number(id)}.webp" alt="">`;

function drawStage(sel) {
  $("you").innerHTML = sel ? `${art(sel.champ)}<div><div class="big num">${pct(sel.wr)}</div><h1>${esc(name(sel.champ))}</h1>
    <p>${games().length ? "geschätzte Winrate für dich" : "geschätzte Winrate in diesem Matchup"}</p></div>` : `<div><h1>Kein Pick übrig</h1></div>`;
  const v = S.enemy ? versus(games(), S.lane, S.enemy) : null;
  $("foe").innerHTML = S.enemy ? `${art(S.enemy)}<div>
    ${v.n ? `<div class="big num">${v.w}:${v.n - v.w}</div>` : ""}<h1>${esc(name(S.enemy))}</h1>
    <p>${v.n ? `deine Bilanz gegen ${esc(name(S.enemy))}${config.live ? `, im Schnitt ${v.csd >= 0 ? "+" : "−"}${Math.abs(v.csd)} CS` : ""}` : `noch kein eigenes Spiel dagegen auf ${laneName[S.lane]}`}</p>
    <button data-pick="enemy">Gegner wechseln</button></div>` : `<div><h1>Noch kein Gegner</h1><p>Die Liste zeigt die stärksten Picks der Lane.</p><button data-pick="enemy">Gegner wählen</button></div>`;
}

function drawSlots() {
  const row = (label, key, max, cls = "") => `<div><span>${label}</span>${S[key].map((id) =>
    `<button class="slot ${cls}" data-drop="${key}" data-id="${id}" aria-label="${esc(name(id))} entfernen" title="${esc(name(id))} entfernen">${icon(id)}</button>`).join("")}
    ${S[key].length < max ? `<button class="slot add" data-pick="${key}" aria-label="${label}: Champion hinzufügen">+</button>` : ""}</div>`;
  $("slots").innerHTML = row("Dein Team", "allies", 4) + row("Gegnerteam", "foes", 4) + row("Gebannt", "bans", 10, "ban")
    + (S.enemy || S.allies.length || S.foes.length || S.bans.length ? `<button class="ghost" data-act="reset">Neuer Draft</button>` : "");
}

const itemLi = (id, extra = "") => items[id] ? `<li>${icon(id, "i")}<span>${esc(items[id].name)}${extra}</span></li>` : "";

function drawDetail(x) {
  if (!x) return void ($("detail").innerHTML = "<h2>Kein Pick ausgewählt</h2>");
  const n = esc(name(x.champ)), foe = S.enemy ? esc(name(S.enemy)) : "";
  const part = (label, v) => { const w = Math.min(50, Math.abs(v) * 5); return `<div><span>${label}</span><i style="--l:${v < 0 ? 50 - w : 50}%;--w:${w}%;--k:var(--${v < 0 ? "down" : "up"})"></i><span class="num ${tone(v)}">${plus(v)}</span></div>`; };
  const p = x.parts;
  const parts = [part(S.enemy ? "Matchup online" : "Stärke online", p.meta),
    x.onChamp.n ? part(`Du mit ${n}`, p.form) : "", x.direct.n && S.enemy ? part(`Du gegen ${foe}`, p.vs) : "",
    p.practice < -0.05 ? part("Wenig Übung", p.practice) : "", x.fit.points ? part("Passt ins Team", p.team) : ""].join("");
  const build = lanes[S.lane]?.[x.champ]?.build;
  const team = [S.enemy, ...S.foes].map((id) => champs[id]).filter(Boolean);
  const changes = adapt(champs[x.champ], champs[S.enemy], team, items, build);
  const mine = ownItems(games().filter((g) => g.champ === x.champ && g.lane === S.lane), items);
  const sure = S.enemy ? (x.meta.n >= 800 ? "" : x.meta.n >= 150 ? "Mittlere Datenlage" : "Dünne Datenlage, eher eine Tendenz") : "";
  $("detail").innerHTML = `<h2>Warum ${n}${foe ? ` gegen ${foe}` : ""}?</h2>
    <div class="parts">${parts}</div>
    <p class="soft">Prozentpunkte gegenüber einem ausgeglichenen Matchup. ${S.enemy ? `${nf(x.meta.n)} Spiele online` : `${nf(x.meta.n)} Spiele online auf dieser Lane`}${sure ? `. ${sure}` : ""}.${x.fit.notes.length ? " " + esc(x.fit.notes.map((t) => t[0].toUpperCase() + t.slice(1)).join(". ")) + "." : ""}</p>
    ${build ? `<h3>Standard-Build</h3><ul class="items">${[...(build.start || []), build.boots, ...(build.core || []), ...(build.more || [])].filter(Boolean).filter((id, i, a) => a.indexOf(id) === i).map((id) => itemLi(id)).join("")}</ul>
      ${build.runes?.length ? `<p><b>Runen:</b> ${build.runes.map(esc).join(", ")}</p>` : ""}${build.skills ? `<p><b>Skills:</b> ${esc(build.skills)}</p>` : ""}` : ""}
    <p><a href="#spielplan">So spielst du dieses Matchup</a></p>
    <div id="advice"></div>
    ${changes.length ? `<h3>${foe ? `Gegen ${foe} anpassen` : "Gegen dieses Team anpassen"}</h3><ul class="adapt">${changes.map((c) => `<li>${icon(c.id, "i")}<span><b>${esc(items[c.id].name)}</b> ${esc(c.text)}<small>${esc(c.why)}</small></span></li>`).join("")}</ul>` : ""}
    ${mine.length ? `<h3>Das baust du auf ${n}</h3><ul class="items">${mine.map((r) => itemLi(r.id, `<br><span class="soft num">${r.w} von ${r.n} gewonnen</span>`)).join("")}</ul>` : ""}
    ${!config.live && S.enemy ? `<h3>Ergebnis eintragen</h3><p class="soft">${n} gegen ${foe} gespielt? Das Ergebnis fließt sofort in die Schätzung ein und bleibt in diesem Browser gespeichert.</p>
      <div class="row"><button class="main" data-log="1">Gewonnen</button><button data-log="0">Verloren</button>${S.log.length ? `<button class="ghost" data-act="undo">Letztes zurücknehmen</button>` : ""}</div>` : ""}`;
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
  box.innerHTML = `<h3>Meistgespielt in diesem Matchup</h3>${a.style ? `<p><b>${esc(a.style)}.</b></p>` : ""}
    <ul class="items">${[a.boots, ...a.core].map((id) => itemLi(id)).join("")}</ul>
    ${a.runes.length ? `<p><b>Runen:</b> ${a.runes.map(esc).join(", ")}</p>` : ""}${a.tip ? `<p lang="en">${esc(a.tip)} <span class="soft">(OP.GG)</span></p>` : ""}`;
}

// ---------- Champion-Auswahl ----------
let target = "enemy";
const TITLES = { me: "Dein Champion", enemy: "Gegner auf deiner Lane", allies: "Pick in deinem Team", foes: "Pick im Gegnerteam", bans: "Gebannte Champions", pool: "Dein Champion-Pool" };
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
  const share = (id) => lanes[S.lane]?.[id]?.n || 0;
  const on = target === "pool" ? pool() : target === "enemy" ? [S.enemy] : target === "me" ? [S.pick] : S[target];
  const total = Object.values(lanes[S.lane] || {}).reduce((s, c) => s + c.n, 0);
  const list = Object.keys(champs).map(Number).filter((id) => norm(champs[id].name).includes(q));
  // Beim Lane-Gegner stehen die üblichen Champions der Lane vorn, sonst alphabetisch.
  const common = (id) => ["enemy", "me", "pool"].includes(target) && share(id) > total * 0.004;
  list.sort((a, b) => common(b) - common(a) || champs[a].name.localeCompare(champs[b].name, "de"));
  $("grid").innerHTML = list.map((id) => `<button data-champ="${id}" aria-pressed="${on.includes(id)}">${icon(id)}${esc(name(id))}</button>`).join("") || "<p>Kein Champion mit diesem Namen.</p>";
}
function choose(id) {
  const toggle = (a) => (a.includes(id) ? a.filter((x) => x !== id) : [...a, id]);
  if (target === "enemy") { S.enemy = id; if (view() === "draft") S.pick = null; $("picker").close(); }
  else if (target === "me") { S.pick = id; $("picker").close(); }
  else if (target === "pool") { S.pool = { ...S.pool, [S.lane]: toggle(pool()) }; drawGrid(); }
  else if (target === "bans") { S.bans = toggle(S.bans).slice(0, 10); drawGrid(); }
  else { S[target] = toggle(S[target]).slice(0, 4); $("picker").close(); }
  save(); draw();
}

// ---------- Spielplan ----------
function drawPlan() {
  const v = $("v-spielplan"), id = S.pick ?? picks()[0]?.champ, foe = champs[S.enemy], me = champs[id];
  const tabs = `<div class="lanes" role="group" aria-label="Deine Lane">${LANES.map(([l, n]) => `<button data-lane="${l}" aria-pressed="${l === S.lane}">${n}</button>`).join("")}</div>`;
  const side = (cls, c, cid, pick, text) => `<div class="side ${cls}">${art(cid)}<div><p>${text}</p><h1>${esc(c?.name || "Noch offen")}</h1><button data-pick="${pick}">${c ? "Wechseln" : "Wählen"}</button></div></div>`;
  const head = `${tabs}<section class="versus">${side("you", me, id, "me", `Du auf ${laneName[S.lane]}`)}${side("foe", foe, S.enemy, "enemy", "Gegen")}</section>`;
  if (!me || !foe || id === S.enemy) return void (v.innerHTML = `${head}<div class="page"><p class="note">Wähl zwei verschiedene Champions, dann entsteht hier dein Spielplan.</p></div>`);
  const m = matchup(lanes, S.lane, id, S.enemy), my = lanes[S.lane][id], their = lanes[S.lane][S.enemy];
  const p = gameplan({ lane: S.lane, me, foe, wr: m.wr, my, their, kits: { me: kits[id], foe: kits[S.enemy] }, items });
  const tips = (title, list) => (list?.length ? `<h3>${title}</h3><ul class="tips">${list.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : "");
  const w = (x) => Math.max(2, Math.min(100, (x - 40) * 5));
  const line = (x, k) => (x == null ? "<i></i><span class=\"soft\">fehlt</span>" : `<i style="--w:${w(x)}%;--k:${k}"></i><span class="num">${pct(x)}</span>`);
  const note = `${S.lane}:${id}:${S.enemy}`;
  v.innerHTML = `${head}<div class="plan"><section>
      <h2>${p.lead}</h2><p>${pct(m.wr)} erwartete Winrate${m.n ? ` aus ${nf(m.n)} Spielen online` : ", geschätzt aus der Stärke beider Champions"}. ${p.time}</p>
      <ol class="steps">${p.steps.map(([t, h, list]) => `<li><time>${t}</time><div><h3>${h}</h3>${list.map((x) => `<p>${esc(x)}</p>`).join("")}</div></li>`).join("")}</ol>
      <p class="soft">Zeiten für Normal und Ranked in Season 2026. Item-Zeitpunkte sind grobe Schätzungen.</p></section>
    <section><h2>Deine Ziele</h2><ol class="goals">${p.goals.map((g) => `<li>${esc(g)}</li>`).join("")}</ol>
      <h3>Wer wann stark ist</h3><p class="soft">Winrate nach Spieldauer in Minuten, oben ${esc(me.name)}, unten ${esc(foe.name)}. Die Balken beginnen bei 40 %.</p>
      <ol class="curve">${p.curve.map((c) => `<li><span>${c.label}</span><div>${line(c.me, "var(--up)")}${line(c.foe, "var(--down)")}</div></li>`).join("")}</ol>
      <div id="plantip"></div>
      ${tips(`Gegen ${esc(foe.name)}`, kits[S.enemy]?.foe)}${tips(`Mit ${esc(me.name)}`, kits[id]?.me)}
      <h3>Abklingzeiten von ${esc(foe.name)}</h3><ul class="tips">${(kits[S.enemy]?.s || []).map(([n, cd], i) => `<li><b>${"QWER"[i]}</b> ${esc(n)}: ${esc(cd)} s</li>`).join("")}</ul>
      <h3><label for="note">Deine Notizen zu diesem Matchup</label></h3><textarea id="note" data-key="${note}" placeholder="Was hat funktioniert, was nicht?">${esc(S.notes[note])}</textarea><p class="soft">Bleiben in diesem Browser gespeichert.</p></section></div>`;
  planTip(id);
}
async function planTip(champ) {
  const box = $("plantip"), a = await advice(champ);
  if (a?.tip && box?.isConnected) box.innerHTML = `<h3>Tipp von OP.GG</h3><p lang="en">${esc(a.tip)}</p>`;
}
document.addEventListener("input", (e) => { if (e.target.id === "note") { S.notes[e.target.dataset.key] = e.target.value; save(); } });

// ---------- Bilanz ----------
const wrBar = (r, label, img) => `<li>${img ?? ""}<span>${label}</span><i style="--w:${r.wr}%;--k:var(--${r.wr >= 50 ? "up" : "down"})"></i><span class="num">${pct(r.wr, 0)} <span class="soft">${r.w}:${r.n - r.w}</span></span></li>`;
const champBar = (r) => wrBar(r, esc(name(r.id)), icon(r.id));
const msg = () => (S.msg ? `<p class="note bad" role="alert">${esc(S.msg)}</p>` : "");
const me = () => S.group?.find((p) => p.id === S.me);

const loginForm = (t) => `<form class="formbox" id="login"><h2>${t}</h2><div class="wide"><label for="riotid">Riot-ID<input id="riotid" type="text" value="${esc(S.riotId)}" placeholder="Name#EUW" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
  <label for="platform">Region<select id="platform">${(config.platforms || ["euw1"]).map((p) => `<option value="${esc(p)}" ${p === S.platform ? "selected" : ""}>${esc(p.replace(/\d$/, "").toUpperCase())}</option>`).join("")}</select></label></div>
  <fieldset><legend>Welchen API-Key hast du?</legend>${[["temp", "Temporär", "24 Stunden, sofort"], ["perm", "Dauerhaft", "einmal beantragen"]].map(([v, n, t]) => `<label for="kt-${v}"><input type="radio" name="keytype" id="kt-${v}" value="${v}" ${S.keyType === v ? "checked" : ""}><span>${n}<small>${t}</small></span></label>`).join("")}</fieldset>
  <label for="key">Dein Riot-API-Key<input id="key" type="password" placeholder="RGAPI-..." autocomplete="off" required></label>
  <div class="hint temp"><b>So bekommst du ihn sofort</b><ol><li>Auf <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> mit deinem Riot-Account anmelden.</li><li>Auf der Startseite „Regenerate API Key“ drücken und den Key kopieren.</li></ol>Er gilt 24 Stunden. Danach trägst du einen neuen ein, deine Spiele bleiben gespeichert.</div>
  <div class="hint perm"><b>So beantragst du ihn einmalig</b><ol><li>Auf <a href="https://developer.riotgames.com" target="_blank" rel="noopener">developer.riotgames.com</a> anmelden und „Register Product“ öffnen.</li><li>„Personal API Key“ wählen und kurz beschreiben, wofür du ihn brauchst.</li><li>Auf die Freigabe von Riot warten und den Key hier eintragen.</li></ol>Er läuft nicht täglich ab. Bis er da ist, nimm den temporären.</div>
  <p>Key und Anmeldung merkt sich nur dieses Gerät. Der Server nutzt den Key zum Laden deiner Spiele und speichert ihn nicht. Dein Riot-Passwort brauchst du nie.</p><button class="main">Anmelden</button></form>`;

function drawBilanz() {
  const v = $("v-bilanz"), p = me();
  if (config.live && !p) {
    v.innerHTML = `<h1>Deine Bilanz</h1><p>Melde dich einmal an. Danach kennt die Seite deine Winrates je Lane, Champion und Gegner.</p>${msg()}${S.session && !S.msg ? "<p>Wird geladen.</p>" : loginForm("Anmelden")}`;
    return;
  }
  const all = games(), work = focus(all), rows = all.filter((g) => g.lane === S.lane), t = tally(rows);
  const head = p ? `<h1>${esc(p.name)}<span class="soft">#${esc(p.tag)}</span></h1><p class="soft">${p.tier ? `${esc(p.tier[0] + p.tier.slice(1).toLowerCase())} ${esc(p.division)}, ${p.lp} LP` : "Ohne Rang"}, ${nf(all.length)} Spiele ausgewertet</p>`
    : `<h1>Deine Bilanz</h1><p>Diese Vorschau kann keine Riot-Accounts verbinden. Trag Ergebnisse im Draft von Hand ein, sie bleiben in diesem Browser. Das automatische Laden läuft in der Version auf eurem eigenen Server.</p>`;
  const sync = S.sync ? `<div class="note" role="status">${S.sync.wait ? `Riot bremst kurz, weiter in ${S.sync.wait} s.` : "Spiele werden geladen."} ${nf(S.sync.done)} von ${nf(S.sync.total)}<progress max="${S.sync.total || 1}" value="${S.sync.done}"></progress></div>` : "";
  const byEnemy = summary(rows, "enemy").filter((r) => r.n >= 3);
  const hard = byEnemy.filter((r) => r.wr < 50).sort((a, b) => a.wr - b.wr || b.n - a.n).slice(0, 6), easy = byEnemy.filter((r) => r.wr >= 50).sort((a, b) => b.wr - a.wr || b.n - a.n).slice(0, 6);
  v.innerHTML = `${head}${msg()}${S.badKey ? loginForm("API-Key eintragen") : ""}${sync}
    ${p?.id === S.mine && S.keyType === "temp" && !S.badKey ? `<p class="soft">Dein temporärer API-Key gilt höchstens bis ${new Date(S.keyAt + 864e5).toLocaleString("de-DE", { weekday: "long", hour: "2-digit", minute: "2-digit" })}. <button class="ghost" data-act="newkey">Key wechseln</button></p>` : ""}
    ${p && p.id !== S.mine ? `<div class="row"><button class="main" data-use="${esc(S.mine)}">Zurück zu meinem Account</button></div>` : p ? `<div class="row"><button class="main" data-act="refresh" ${S.sync ? "disabled" : ""}>Neue Spiele laden</button><button data-act="older" ${S.sync ? "disabled" : ""}>Ältere Spiele laden</button><button class="ghost" data-act="logout">Abmelden</button></div>` : ""}
    ${work.length ? `<h3>Daran kannst du arbeiten</h3><ol class="goals">${work.map(([t, x]) => `<li>${esc(t)}<p style="font-weight:400">${esc(x)}</p></li>`).join("")}</ol>` : ""}
    ${all.length ? `<div class="two"><section><h3>Deine Lanes</h3><ol class="bars txt">${LANES.map(([id, n]) => [n, tally(all.filter((g) => g.lane === id))]).filter(([, r]) => r.n).map(([n, r]) => wrBar(r, n)).join("")}</ol></section>
      <section><h3>Lane im Detail</h3><div class="row">${LANES.map(([id, n]) => `<button data-lane="${id}" aria-pressed="${id === S.lane}" class="${id === S.lane ? "main" : ""}">${n}</button>`).join("")}</div>
      <p>${t.n ? `<b class="num">${pct(t.wr)}</b> aus ${nf(t.n)} Spielen auf ${laneName[S.lane]}` : `Noch keine Spiele auf ${laneName[S.lane]}`}</p></section></div>
      ${t.n ? `<h3>Deine Champions auf ${laneName[S.lane]}</h3><ol class="bars">${summary(rows, "champ").slice(0, 12).map(champBar).join("")}</ol>` : ""}
      ${byEnemy.length ? `<div class="two"><section><h3>Dagegen verlierst du</h3><ol class="bars">${hard.map(champBar).join("")}</ol></section><section><h3>Dagegen gewinnst du</h3><ol class="bars">${easy.map(champBar).join("")}</ol></section></div><p class="soft">Nur Gegner, gegen die du mindestens dreimal gespielt hast.</p>` : ""}`
      : `<p class="note">${p ? "Noch keine Spiele geladen." : "Noch keine Ergebnisse eingetragen."}</p>`}`;
}

async function runSync(older = false) {
  if (S.sync || !S.mine) return;
  const id = S.mine;
  S.msg = ""; S.sync = { done: 0, total: 0, wait: 0 }; draw();
  const pause = async (sec) => { for (let s = sec; s > 0; s--) { S.sync.wait = s; drawIf("bilanz"); await new Promise((r) => setTimeout(r, 1000)); } S.sync.wait = 0; };
  try {
    let scan;
    while (!scan) try { scan = await api("/scan", { older }); } catch (e) { if (e.error !== "wait") throw e; await pause(e.retryAfter); }
    if (older && scan.end) S.msg = "Riot liefert keine älteren Spiele mehr.";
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
}
const loadGames = async () => { const id = S.me; const r = id ? (await api("/games?player=" + encodeURIComponent(id))).games : []; if (id === S.me) S.games = r; };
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
  if (S.group?.find((x) => x.id === S.mine)?.todo > 0) runSync();
}

const forget = () => Object.assign(S, { session: "", key: "", mine: null, me: null, games: [], group: null, badKey: false });

// ---------- Gruppe ----------
const groupGames = new Map();
async function drawGruppe() {
  const v = $("v-gruppe");
  if (!config.live) {
    v.innerHTML = `<h1>Eure Gruppe</h1><p>Hier stehen später alle verbundenen Accounts mit ihren Lanes, besten Champions und Winrates. Dafür braucht die Seite ihren eigenen Server. Diese Vorschau hat keinen und zeigt deshalb nur Draft und Training.</p>`;
    return;
  }
  if (!S.session) { v.innerHTML = `<h1>Eure Gruppe</h1>${msg()}<p>Nach der Anmeldung siehst du hier alle, die sich auf dieser Seite angemeldet haben.</p>${loginForm("Anmelden")}`; return; }
  const list = S.group || [];
  v.innerHTML = `<h1>Eure Gruppe</h1>${msg()}<p>Wähl aus, für wen der Draft rechnen soll. Schick den anderen den Link, sie melden sich dort selbst an.</p>
    <div class="row"><button data-act="invite">Link kopieren</button><span id="invited" role="status"></span></div>
    <ol class="people">${list.map((p) => `<li><div><b>${esc(p.name)}</b><span class="soft">#${esc(p.tag)}</span></div><div>${p.tier ? `${esc(p.tier[0] + p.tier.slice(1).toLowerCase())} ${esc(p.division)}` : "Ohne Rang"}<br><span class="soft">${nf(p.games)} Spiele</span></div>
      <div class="mini" data-top="${esc(p.id)}"></div><div class="row"><button data-use="${esc(p.id)}" class="${p.id === S.me ? "main" : ""}">${p.id === S.me ? "Ausgewählt" : "Auswählen"}</button>${p.id === S.mine ? `<button class="ghost" data-remove="1">Meine Daten löschen</button>` : ""}</div></li>`).join("") || `<li>Noch ist niemand verbunden.</li>`}</ol>`;
  for (const p of list) {
    if (!groupGames.has(p.id + p.games)) groupGames.set(p.id + p.games, api("/games?player=" + encodeURIComponent(p.id)).then((r) => r.games).catch(() => []));
    const top = summary(await groupGames.get(p.id + p.games), "champ").slice(0, 5);
    const box = [...v.querySelectorAll("[data-top]")].find((e) => e.dataset.top === p.id);
    if (box) box.innerHTML = top.map((r) => `<span title="${esc(name(r.id))}: ${pct(r.wr, 0)} aus ${r.n} Spielen">${icon(r.id, "c", name(r.id))}<span class="num ${tone(r.wr - 50)}">${nf(r.wr)}%</span></span>`).join("");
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
  $("v-training").innerHTML = `<div class="lead"><div><h1>Konter-Training</h1><p>Welcher Pick hat online die beste Winrate gegen diesen Gegner?</p></div>
      <div><div class="big num">${S.streak}</div>in Folge, Rekord ${S.best}</div></div>
    <div class="row">${LANES.map(([id, n]) => `<button data-lane="${id}" aria-pressed="${id === S.lane}" class="${id === S.lane ? "main" : ""}">${n}</button>`).join("")}</div>
    ${q.empty ? `<p class="note">Für diese Lane reichen die Daten noch nicht für ein Quiz.</p>` : `<div class="quiz"><div class="side foe">${art(q.enemy)}<div><p>Der Gegner pickt</p><h2>${esc(name(q.enemy))}</h2></div></div>
      <div class="answers">${q.options.map((o) => `<button data-answer="${o.id}" ${done ? "disabled" : ""} class="${done && o.id === q.right ? "right" : done && o.id === q.answer ? "wrong" : ""}">${icon(o.id)}${esc(name(o.id))}${done ? `<span class="num">${pct(o.wr)}</span>` : ""}</button>`).join("")}
      <p role="status">${done ? (q.answer === q.right ? "Richtig." : `Besser wäre ${esc(name(q.right))}.`) + ` <button class="main" data-act="next">Nächster Gegner</button>` : ""}</p></div></div>`}`;
}

// ---------- Steuerung ----------
const VIEWS = { draft: drawDraft, spielplan: drawPlan, bilanz: drawBilanz, gruppe: drawGruppe, training: drawTraining };
const view = () => (VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : "draft");
const drawIf = (v) => view() === v && VIEWS[v]();
function draw() {
  const v = view();
  for (const k in VIEWS) $("v-" + k).hidden = k !== v;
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
  if (b.id === "more") { S.show += 15; return draw(); }
  if (d.champ) return choose(Number(d.champ));
  if (d.pick) return openPicker(d.pick);
  if (d.lane) Object.assign(S, { lane: d.lane, pick: null, show: 12, streak: view() === "training" ? 0 : S.streak });
  else if (d.choose) {
    S.pick = Number(d.choose); draw();
    if (matchMedia("(max-width:860px)").matches) $("detail").scrollIntoView({ block: "start" });
    return;
  }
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
  save(); draw();
});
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
addEventListener("hashchange", () => { S.msg = ""; draw(); scrollTo(0, 0); });
[champs, items, kits, base, config] = await Promise.all([get("data/champs.json"), get("data/items.json"), get("data/kits.json"), get("data/meta.json"),
  get("api/config").then((c) => (c.live ? c : { live: false })).catch(() => ({ live: false }))]);
lanes = mergeMeta(base, null);
$("source").innerHTML = `Winrates und Builds: <a href="https://op.gg">OP.GG</a>, Patch ${esc(base.patch)}, Stand ${esc(base.date)}.${config.live ? " Der Server frischt sie laufend auf." : ""}`;
draw();
if (config.live) { loadLive().then(draw, () => {}); if (S.session) enter(); }
