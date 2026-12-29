import { riot, RiotError, PLATFORMS, QUEUES, LANES, parseMatch, patchOf } from "./riot.js";
import { guide, readStats, readAdvice, standardBuild, duos, aramStats } from "./opgg.js";
import champs from "../public/data/champs.json";

const BATCH = 6; // Spiele pro Anfrage: bleibt unter den Grenzen des Gratis-Plans
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, name TEXT, tag TEXT, platform TEXT, icon INTEGER,
     level INTEGER, tier TEXT, division TEXT, lp INTEGER, wins INTEGER, losses INTEGER, depth INTEGER DEFAULT 0, updated INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, player TEXT, puuid TEXT, ts INTEGER) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS games (player TEXT, match TEXT, ts INTEGER, patch TEXT, queue INTEGER, lane TEXT, champ INTEGER,
     enemy INTEGER, win INTEGER, k INTEGER, d INTEGER, a INTEGER, csd INTEGER, gd INTEGER, items TEXT, extra TEXT, PRIMARY KEY (player, match)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS todo (player TEXT, match TEXT, PRIMARY KEY (player, match)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS skipped (player TEXT, match TEXT, PRIMARY KEY (player, match)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS online (lane TEXT, champ INTEGER, ts INTEGER, patch TEXT, data TEXT, PRIMARY KEY (lane, champ)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS history (lane TEXT, champ INTEGER, patch TEXT, wr REAL, n INTEGER, PRIMARY KEY (lane, champ, patch)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS helpers (code TEXT PRIMARY KEY, player TEXT) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS live (player TEXT PRIMARY KEY, ts INTEGER, data TEXT) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS aram (champ INTEGER PRIMARY KEY, ts INTEGER, data TEXT) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS advice (key TEXT PRIMARY KEY, ts INTEGER, data TEXT) WITHOUT ROWID`,
];

// Datenbanken von vor der Laning-Auswertung bekommen die Spalte nachträglich.
async function upgrade(env) {
  const { results } = await env.DB.prepare("SELECT name FROM pragma_table_info('games')").all();
  if (!results.some((c) => c.name === "extra")) await env.DB.prepare("ALTER TABLE games ADD COLUMN extra TEXT").run();
}
let ready;
const init = (env) => (ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).then(() => upgrade(env)).catch((e) => { ready = null; throw e; }));

class Fail extends Error {
  constructor(status, code, message, extra = {}) { super(message); Object.assign(this, { status, code, extra }); }
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

// Der Riot-Key kommt bei jeder Anfrage vom Gerät mit. Er wird weder gespeichert noch protokolliert.
function withKey(env, req) {
  const key = (req.headers.get("X-Riot-Key") || "").match(/RGAPI-[\w-]{4,80}/)?.[0];
  if (!key) throw new Fail(400, "key", "Der API-Key beginnt mit RGAPI-. Kopier ihn vollständig von developer.riotgames.com.");
  return riot({ RIOT_BASE: env.RIOT_BASE, RIOT_API_KEY: key });
}
async function session(env, req) {
  const s = await env.DB.prepare("SELECT s.token, s.player, s.puuid, p.platform, p.depth FROM sessions s JOIN players p ON p.id = s.player WHERE s.token = ?")
    .bind(await hash(req.headers.get("X-Session") || "")).first();
  if (!s) throw new Fail(401, "session", "Melde dich bitte neu an.");
  return s;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      const out = await route(req, env, url);
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof Fail) return json({ error: e.code, message: e.message, ...e.extra }, e.status);
      if (e instanceof RiotError) return json(...riotProblem(e));
      console.error(e);
      return json({ error: "server", message: "Auf dem Server ist etwas schiefgelaufen. Versuch es gleich noch einmal." }, 500);
    }
  },
  async scheduled(_event, env) {
    await init(env);
    await Promise.all([refresh(env), refreshAram(env)]);
    // Matchup-Tipps, die seit einem Monat niemand gebraucht hat, stammen aus einem alten Patch.
    await env.DB.prepare("DELETE FROM advice WHERE ts < ?").bind(Date.now() - 30 * 864e5).run();
  },
};

function riotProblem(e) {
  if (e.status === 429) return [{ error: "wait", message: "Riot bremst gerade die Anfragen.", retryAfter: e.retryAfter || 10 }, 429];
  if (e.status === 400) return [{ error: "session", message: "Deine Anmeldung passt nicht mehr zum API-Key. Melde dich bitte neu an." }, 401];
  if (e.status === 401 || e.status === 403)
    return [{ error: "key", message: "Riot nimmt den API-Key nicht an. Er ist abgelaufen oder unvollständig kopiert. Hol dir einen neuen und trag ihn hier ein. Ein ganz frischer Key braucht manchmal ein paar Minuten." }, 502];
  if (e.status === 404) return [{ error: "notfound", message: "Diese Riot-ID gibt es nicht. Prüf Name, Tag und Region." }, 404];
  return [{ error: "riot", message: `Riot antwortet gerade nicht richtig (Fehler ${e.status}).` }, 502];
}

async function route(req, env, url) {
  const path = url.pathname.slice(4);
  if (path === "/config") return { live: true, platforms: Object.keys(PLATFORMS) };
  await init(env);
  if (req.method === "GET" && path === "/meta") return online(env);
  if (req.method === "GET" && path === "/aram") return aram(env);
  if (req.method === "POST" && path === "/login") return login(env, withKey(env, req), await req.json().catch(() => ({})));

  if (req.method === "POST" && path === "/live/push") return push(env, req);

  const me = await session(env, req);
  if (req.method === "GET" && path === "/group") return { players: await group(env) };
  if (req.method === "GET" && path === "/matchup") return matchup(env, url.searchParams);
  if (req.method === "GET" && path === "/timeline") return timeline(env, withKey(env, req), me, url.searchParams.get("match"));
  if (req.method === "GET" && path === "/live") {
    const l = await env.DB.prepare("SELECT ts, data FROM live WHERE player = ?").bind(me.player).first(), fresh = l && Date.now() - l.ts < 9e4;
    // v ist die Version des Helfers. Daran erkennt die Seite, ob er läuft und ob es einen neueren gibt.
    const { v = 2, ...live } = fresh ? JSON.parse(l.data) : {};
    return { live: fresh ? live : null, helper: fresh ? { v, old: v < HELPER } : null };
  }
  if (req.method === "GET" && path === "/game") return { live: await running(withKey(env, req), me) };
  if (req.method === "GET" && path === "/games") return { games: await gamesOf(env, url.searchParams.get("player")) };
  if (req.method === "POST") {
    if (path === "/scan") return scan(env, withKey(env, req), me, await req.json().catch(() => ({})));
    if (path === "/sync") return sync(env, withKey(env, req), me);
    if (path === "/live/code") {
      const code = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
      await env.DB.batch([env.DB.prepare("DELETE FROM helpers WHERE player = ?").bind(me.player), env.DB.prepare("INSERT INTO helpers VALUES (?,?)").bind(await hash(code), me.player)]);
      return { code };
    }
    if (path === "/logout") { await env.DB.prepare("DELETE FROM sessions WHERE token = ?").bind(me.token).run(); return { ok: true }; }
    if (path === "/remove") return remove(env, me);
  }
  throw new Fail(404, "route", "Diese Adresse gibt es nicht.");
}

const PUBLIC = "id, name, tag, platform, icon, level, tier, division, lp, wins, losses, depth, updated";
const group = async (env) => (await env.DB.prepare(
  `SELECT ${PUBLIC}, (SELECT COUNT(*) FROM games g WHERE g.player = p.id) AS games,
     (SELECT COUNT(*) FROM todo t WHERE t.player = p.id) AS todo FROM players p ORDER BY name COLLATE NOCASE`).all()).results;

async function playerRow(env, id) {
  const p = await env.DB.prepare("SELECT * FROM players WHERE id = ?").bind(String(id || "")).first();
  if (!p) throw new Fail(404, "player", "Dieser Account ist nicht verbunden.");
  return p;
}

// ---------- Live ----------
const HELPER = 3; // aktuelle Version von public/helper.txt
const byDd = new Map(Object.entries(champs).map(([id, c]) => [c.dd.toLowerCase(), Number(id)]));
const MODE = (mode, map) => (/CHERRY/i.test(mode) || map === 30 ? "arena" : /ARAM|KIWI/i.test(mode) || map === 12 ? "aram" : map && map !== 11 ? "other" : "rift");
// Der Helfer auf dem PC meldet sich mit seinem eigenen Code. Der darf nur das hier, und gespeichert werden nur Champions und Rollen.
async function push(env, req) {
  const own = await env.DB.prepare("SELECT player FROM helpers WHERE code = ?").bind(await hash(req.headers.get("X-Live") || "")).first();
  // Version 1 suchte League über den laufenden Prozess. Das soll niemand mehr benutzen.
  if (!own || Number(req.headers.get("X-Live-V")) < 2) throw new Fail(401, "helper", "Dieser Helfer ist nicht mehr gültig.");
  const text = await req.text(), b = text.length < 8000 ? (() => { try { return JSON.parse(text); } catch { return null; } })() : null;
  if (!b || !["none", "select", "game"].includes(b.phase)) throw new Fail(400, "live", "Diese Daten kenne ich nicht.");
  const one = (p) => { const c = Number(p?.c) || byDd.get(String(p?.n || "").toLowerCase()) || 0, l = String(p?.l || "").toUpperCase(); return { c: champs[c] ? c : 0, l: LANES.includes(l) ? l : "" }; };
  const list = (a) => (Array.isArray(a) ? a.slice(0, 15).map(one) : []);
  const data = b.phase === "none" ? { phase: "none" } : { phase: b.phase, mode: MODE(String(b.mode || ""), Number(b.map)), me: one(b.me), allies: list(b.allies), foes: list(b.foes), bans: (Array.isArray(b.bans) ? b.bans : []).map(Number).filter((c) => champs[c]).slice(0, 10) };
  await env.DB.prepare("INSERT OR REPLACE INTO live VALUES (?,?,?)").bind(own.player, Date.now(), JSON.stringify({ ...data, v: Math.min(99, Number(req.headers.get("X-Live-V")) || 2) })).run();
  return { ok: true };
}
// Ohne Helfer: Riot meldet ein Game, sobald es lädt. Rollen fehlen dort, Smite verrät immerhin den Jungler.
async function running(api, me) {
  const g = await api.live(me.platform, me.puuid).catch((e) => { if (e.status === 404) return null; throw e; });
  const self = g?.participants?.find((p) => p.puuid === me.puuid);
  if (!self) return null;
  const one = (p) => ({ c: champs[p.championId] ? p.championId : 0, l: "", ...([p.spell1Id, p.spell2Id].includes(11) && { smite: 1 }) });
  return { phase: "game", mode: MODE(String(g.gameMode || ""), g.mapId), me: one(self), allies: g.participants.filter((p) => p !== self && p.teamId === self.teamId).map(one),
    foes: g.participants.filter((p) => p.teamId !== self.teamId).map(one), bans: (g.bannedChampions || []).map((b) => b.championId).filter((c) => champs[c]) };
}

// Riot-ID so annehmen, wie Leute sie einfügen: mit unsichtbaren Zeichen aus dem Client, Leerzeichen um das #, oder als Name-TAG aus einem Link.
export function readRiotId(text) {
  const s = String(text || "").normalize("NFC").replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g, "").replace(/\u00a0|\u3000/g, " ").replace(/＃/g, "#").trim();
  const parts = (s.includes("#") ? s.split("#") : s.match(/^(.+)-([^-\s]{2,5})$/)?.slice(1) || [s]).map((x) => x.trim().replace(/\s+/g, " "));
  return parts.length === 2 && parts[0] && parts[1] ? parts : null;
}

async function login(env, api, { riotId, platform }) {
  const [name, tag] = readRiotId(riotId) || [];
  if (!name || !tag || name.length > 32 || tag.length > 10)
    throw new Fail(400, "riotid", "Gib deine Riot-ID mit Tag ein, zum Beispiel Name#EUW.");
  if (!PLATFORMS[platform]) throw new Fail(400, "platform", "Diese Region kenne ich nicht.");
  const acc = await api.account(platform, name, tag);
  const home = await api.home(platform, acc.puuid).catch(() => null);
  if (PLATFORMS[home?.region?.toLowerCase()]) platform = home.region.toLowerCase();
  const [sum, leagues] = await Promise.all([
    api.summoner(platform, acc.puuid).catch((e) => {
      if (e.status === 404) throw new Fail(404, "region", "Den Account gibt es, aber nicht in dieser Region.");
      throw e;
    }),
    // Der Rang ist nur Beiwerk, daran soll keine Anmeldung scheitern.
    api.leagues(platform, acc.puuid).catch(() => null),
  ]);
  const known = leagues && Array.isArray(leagues), list = known ? leagues : [];
  const solo = list.find((l) => l.queueType === "RANKED_SOLO_5x5") || list.find((l) => l.queueType === "RANKED_FLEX_SR") || {};
  const id = `${platform}:${acc.gameName}#${acc.tagLine}`.toLowerCase();
  await env.DB.prepare(
    `INSERT INTO players (id, name, tag, platform, icon, level, tier, division, lp, wins, losses, updated)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
     ON CONFLICT (id) DO UPDATE SET name=?2, tag=?3, icon=?5, level=?6, ${known ? "tier=?7, division=?8, lp=?9, wins=?10, losses=?11," : ""} updated=?12`)
    .bind(id, acc.gameName, acc.tagLine, platform, sum.profileIconId ?? 0, sum.summonerLevel ?? 0,
      solo.tier ?? null, solo.rank ?? null, solo.leaguePoints ?? null, solo.wins ?? null, solo.losses ?? null, Date.now()).run();
  // Riot verschlüsselt Spieler-IDs je API-Key, deshalb gehört die puuid zur Anmeldung und nicht zum Account.
  const token = crypto.randomUUID() + crypto.randomUUID();
  await env.DB.batch([env.DB.prepare("INSERT INTO sessions VALUES (?,?,?,?)").bind(await hash(token), id, acc.puuid, Date.now()),
    env.DB.prepare("DELETE FROM sessions WHERE ts < ?").bind(Date.now() - 365 * 864e5)]);
  return { session: token, player: await env.DB.prepare(`SELECT ${PUBLIC} FROM players WHERE id = ?`).bind(id).first() };
}

// Liste der Spiele holen, die noch ausgewertet werden müssen. older = weiter in die Vergangenheit.
async function scan(env, api, me, { older }) {
  const start = older ? (me.depth || 0) + 100 : 0;
  const lists = await Promise.all(QUEUES.map((queue) => api.matchIds(me.platform, me.puuid, { queue, start })));
  const ids = [...new Set(lists.flat())];
  // Botlane-Games ohne gespeicherten Partner kommen noch einmal dran, aber nur unter den neuesten 40: Mehr wertet der Rückblick nicht aus.
  await env.DB.prepare(
    `INSERT OR IGNORE INTO todo (player, match) SELECT ?1, value FROM json_each(?2)
     WHERE value NOT IN (SELECT match FROM games WHERE player = ?1 AND extra IS NOT NULL
       AND match NOT IN (SELECT match FROM (SELECT match, lane, extra FROM games WHERE player = ?1 ORDER BY ts DESC LIMIT 40) WHERE lane IN ('BOTTOM', 'UTILITY') AND extra NOT LIKE '%"mt":%')) AND value NOT IN (SELECT match FROM skipped WHERE player = ?1)`)
    .bind(me.player, JSON.stringify(ids)).run();
  if (older) await env.DB.prepare("UPDATE players SET depth = ? WHERE id = ?").bind(start, me.player).run();
  return { found: ids.length, left: await todoCount(env, me.player), end: ids.length === 0 };
}
const todoCount = async (env, id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM todo WHERE player = ?").bind(id).first()).n;

async function sync(env, api, me) {
  const { results } = await env.DB.prepare(
    "SELECT match FROM todo WHERE player = ? ORDER BY LENGTH(match) DESC, match DESC LIMIT ?").bind(me.player, BATCH).all();
  const ids = results.map((r) => r.match);
  const answers = await Promise.allSettled(ids.map((id) => api.match(me.platform, id)));
  let blocked = null;
  const games = [], useless = [];
  answers.forEach((a, i) => {
    if (a.status === "rejected" && !(a.reason instanceof RiotError && a.reason.status === 404)) return void (blocked = a.reason);
    const m = a.status === "fulfilled" ? parseMatch(a.value) : null, r = m?.rows.find((x) => x.puuid === me.puuid);
    if (r) games.push([me.player, ids[i], m.ts, m.patch, m.queue, r.lane, r.champ, r.enemy, r.win, r.k, r.d, r.a, r.csd, r.gd, r.items.join(","), JSON.stringify(r.extra)]);
    else useless.push([me.player, ids[i]]);
  });
  const stored = games.length + useless.length;
  if (blocked && (!stored || !(blocked instanceof RiotError))) throw blocked;
  const cols = (n) => Array.from({ length: n }, (_, i) => `json_extract(value, '$[${i}]')`).join(", ");
  await env.DB.batch([
    env.DB.prepare(`INSERT OR REPLACE INTO games SELECT ${cols(16)} FROM json_each(?)`).bind(JSON.stringify(games)),
    env.DB.prepare(`INSERT OR IGNORE INTO skipped SELECT ${cols(2)} FROM json_each(?)`).bind(JSON.stringify(useless)),
    env.DB.prepare("DELETE FROM todo WHERE player = ? AND match IN (SELECT value FROM json_each(?))").bind(me.player, JSON.stringify([...games, ...useless].map((g) => g[1]))),
  ]);
  return { stored, left: await todoCount(env, me.player), retryAfter: blocked?.status === 429 ? blocked.retryAfter || 10 : 0 };
}

async function gamesOf(env, id) {
  const p = await playerRow(env, id);
  const { results } = await env.DB.prepare(
    "SELECT match, ts, patch, queue, lane, champ, enemy, win, k, d, a, csd, gd, items, extra FROM games WHERE player = ? ORDER BY ts DESC").bind(p.id).all();
  return results.map(({ extra, ...g }) => ({ ...g, items: g.items ? g.items.split(",").map(Number) : [], x: extra ? JSON.parse(extra) : null }));
}

async function online(env) {
  const { results } = await env.DB.prepare("SELECT lane, champ, ts, patch, data FROM online").all();
  // Letzter Stand aus einem älteren Patch, für den Patch-Check
  const old = (await env.DB.prepare("SELECT h.lane, h.champ, MAX(h.patch) AS patch, h.wr, h.n FROM history h JOIN online o ON o.lane = h.lane AND o.champ = h.champ WHERE h.patch < o.patch GROUP BY h.lane, h.champ").all()).results;
  // Die Werte liegen schon als JSON in der Datenbank. Aneinanderhängen statt auspacken und neu einpacken spart Rechenzeit.
  const rows = results.map(({ data, ...r }) => `${JSON.stringify(r).slice(0, -1)},"data":${data}}`).join(",");
  return raw(`{"rows":[${rows}],"prev":${JSON.stringify(Object.fromEntries(old.map((h) => [h.lane + h.champ, [h.patch, h.wr, h.n]])))}}`);
}
const raw = (text) => new Response(text, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// ARAM läuft genauso mit: alle 5 Minuten ein Champion, einmal rundum in gut 14 Stunden.
async function aram(env) {
  const { results } = await env.DB.prepare("SELECT champ, ts, data FROM aram WHERE data != ''").all();
  return raw(`{"ts":${Math.max(0, ...results.map((r) => r.ts))},"champs":{${results.map((r) => `"${r.champ}":${r.data}`).join(",")}}}`);
}
async function refreshAram(env) {
  const { results } = await env.DB.prepare("SELECT champ, ts FROM aram").all(), age = new Map(results.map((r) => [r.champ, r.ts]));
  const id = Object.keys(champs).map(Number).reduce((a, b) => ((age.get(b) || 0) < (age.get(a) || 0) ? b : a));
  let data = "";
  try { data = JSON.stringify((await aramStats(id, champs[id].op, { url: env.OPGG_URL })).row); } catch (e) { console.log("ARAM fehlgeschlagen:", champs[id].op, e.message); }
  // Klappt es nicht, bleibt der alte Stand und der Champion stellt sich hinten an.
  await env.DB.prepare("INSERT INTO aram VALUES (?1,?2,?3) ON CONFLICT (champ) DO UPDATE SET ts = ?2, data = CASE WHEN ?3 = '' THEN data ELSE ?3 END").bind(id, Date.now(), data).run();
}

// Zeitverlauf eines eigenen Spiels. Wird nur durchgereicht, nicht gespeichert.
async function timeline(env, api, me, match) {
  const own = await env.DB.prepare("SELECT 1 FROM games WHERE player = ? AND match = ?").bind(me.player, String(match || "")).first();
  if (!own) throw new Fail(404, "match", "Dieses Spiel gehört nicht zu deinem Account.");
  return new Response(await api.timeline(me.platform, match), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

// Items, Runen und Tipp für genau ein Matchup, einen Tag lang gemerkt.
async function matchup(env, q) {
  const lane = q.get("lane"), me = champs[q.get("champ")], foe = champs[q.get("enemy")];
  if (!LANES.includes(lane) || !me || !foe) throw new Fail(400, "matchup", "Dieses Matchup kenne ich nicht.");
  const key = `2:${lane}:${me.op}:${foe.op}`;
  const old = await env.DB.prepare("SELECT ts, data FROM advice WHERE key = ?").bind(key).first();
  if (old && Date.now() - old.ts < 864e5) return JSON.parse(old.data);
  try {
    const data = readAdvice(await guide(lane, me.op, foe.op, { url: env.OPGG_URL }), me.op);
    await env.DB.prepare("INSERT OR REPLACE INTO advice VALUES (?,?,?)").bind(key, Date.now(), JSON.stringify(data)).run();
    return data;
  } catch (e) {
    if (old) return JSON.parse(old.data);
    console.log(e.message);
    throw new Fail(502, "opgg", "OP.GG liefert für dieses Matchup gerade nichts.");
  }
}

// Alle 5 Minuten eine Champion-Lane auffrischen, die älteste zuerst. Ein Durchgang dauert knapp einen Tag.
async function refresh(env) {
  const { results } = await env.DB.prepare("SELECT lane, champ, ts FROM online").all();
  const age = new Map(results.map((r) => [r.lane + r.champ, r.ts]));
  const all = Object.entries(champs).flatMap(([id, c]) => c.lanes.map((lane) => ({ lane, id: Number(id), ts: age.get(lane + id) || 0 })));
  const j = all.reduce((a, b) => (b.ts < a.ts ? b : a));
  const foe = all.find((x) => x.lane === j.lane && x.id !== j.id);
  const opt = { url: env.OPGG_URL };
  const save = "INSERT INTO online VALUES (?1,?2,?3,?4,?5) ON CONFLICT (lane, champ) DO UPDATE SET ts = ?3, patch = ?4, data = ?5";
  try {
    const [d, build, duo] = await Promise.all([guide(j.lane, champs[j.id].op, champs[foe.id].op, opt), standardBuild(j.lane, champs[j.id].op, opt), duos(j.lane, champs[j.id].op, opt).catch(() => undefined)]);
    const s = readStats(d, j.lane);
    if (!s) throw new Error("keine Werte");
    await env.DB.prepare(save).bind(j.lane, j.id, Date.now(), patchOf(s.patch), JSON.stringify({ wr: s.wr, n: s.n, len: s.len, vs: s.vs, build, duo })).run();
    if (patchOf(s.patch)) await env.DB.prepare("INSERT OR REPLACE INTO history VALUES (?,?,?,?,?)").bind(j.lane, j.id, patchOf(s.patch), s.wr, s.n).run();
  } catch (e) {
    console.log("Auffrischen fehlgeschlagen:", j.lane, champs[j.id].op, e.message);
    // Hinten anstellen, damit ein kaputter Eintrag die anderen nicht aufhält.
    await env.DB.prepare("UPDATE online SET ts = ? WHERE lane = ? AND champ = ?").bind(Date.now(), j.lane, j.id).run();
  }
}

async function remove(env, me) {
  await env.DB.batch(["DELETE FROM games WHERE player = ?", "DELETE FROM todo WHERE player = ?", "DELETE FROM skipped WHERE player = ?", "DELETE FROM sessions WHERE player = ?", "DELETE FROM helpers WHERE player = ?", "DELETE FROM live WHERE player = ?", "DELETE FROM players WHERE id = ?"]
    .map((s) => env.DB.prepare(s).bind(me.player)));
  return { removed: me.player };
}
