import { riot, RiotError, PLATFORMS, QUEUES, LANES, parseMatch, patchOf } from "./riot.js";
import { guide, readStats, readAdvice, standardBuild } from "./opgg.js";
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
  const key = (req.headers.get("X-Riot-Key") || "").trim();
  if (!/^RGAPI-[\w-]{4,80}$/.test(key)) throw new Fail(400, "key", "Der API-Key beginnt mit RGAPI-. Kopier ihn vollständig von developer.riotgames.com.");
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
    await refresh(env);
  },
};

function riotProblem(e) {
  if (e.status === 429) return [{ error: "wait", message: "Riot bremst gerade die Anfragen.", retryAfter: e.retryAfter || 10 }, 429];
  if (e.status === 401 || e.status === 403)
    return [{ error: "key", message: "Dein Riot-API-Key ist ungültig oder abgelaufen. Hol dir einen neuen und trag ihn hier ein." }, 502];
  if (e.status === 404) return [{ error: "notfound", message: "Diese Riot-ID gibt es nicht. Prüf Name, Tag und Region." }, 404];
  return [{ error: "riot", message: `Riot antwortet gerade nicht richtig (Fehler ${e.status}).` }, 502];
}

async function route(req, env, url) {
  const path = url.pathname.slice(4);
  if (path === "/config") return { live: true, platforms: Object.keys(PLATFORMS) };
  await init(env);
  if (req.method === "GET" && path === "/meta") return online(env);
  if (req.method === "POST" && path === "/login") return login(env, withKey(env, req), await req.json().catch(() => ({})));

  const me = await session(env, req);
  if (req.method === "GET" && path === "/group") return { players: await group(env) };
  if (req.method === "GET" && path === "/matchup") return matchup(env, url.searchParams);
  if (req.method === "GET" && path === "/timeline") return timeline(env, withKey(env, req), me, url.searchParams.get("match"));
  if (req.method === "GET" && path === "/games") return { games: await gamesOf(env, url.searchParams.get("player")) };
  if (req.method === "POST") {
    if (path === "/scan") return scan(env, withKey(env, req), me, await req.json().catch(() => ({})));
    if (path === "/sync") return sync(env, withKey(env, req), me);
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

async function login(env, api, { riotId, platform }) {
  const [name, tag, ...rest] = String(riotId || "").split("#").map((s) => s.trim());
  if (!name || !tag || rest.length || name.length > 32 || tag.length > 10)
    throw new Fail(400, "riotid", "Gib deine Riot-ID mit Tag ein, zum Beispiel Name#EUW.");
  if (!PLATFORMS[platform]) throw new Fail(400, "platform", "Diese Region kenne ich nicht.");
  const acc = await api.account(platform, name, tag);
  const [sum, leagues] = await Promise.all([
    api.summoner(platform, acc.puuid).catch((e) => {
      if (e.status === 404) throw new Fail(404, "region", "Den Account gibt es, aber nicht in dieser Region.");
      throw e;
    }),
    api.leagues(platform, acc.puuid),
  ]);
  const solo = leagues.find((l) => l.queueType === "RANKED_SOLO_5x5") || leagues.find((l) => l.queueType === "RANKED_FLEX_SR") || {};
  const id = `${platform}:${acc.gameName}#${acc.tagLine}`.toLowerCase();
  await env.DB.prepare(
    `INSERT INTO players (id, name, tag, platform, icon, level, tier, division, lp, wins, losses, updated)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)
     ON CONFLICT (id) DO UPDATE SET name=?2, tag=?3, icon=?5, level=?6, tier=?7, division=?8, lp=?9, wins=?10, losses=?11, updated=?12`)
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
  await env.DB.prepare(
    `INSERT OR IGNORE INTO todo (player, match) SELECT ?1, value FROM json_each(?2)
     WHERE value NOT IN (SELECT match FROM games WHERE player = ?1 AND extra IS NOT NULL) AND value NOT IN (SELECT match FROM skipped WHERE player = ?1)`)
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
  return { rows: results.map((r) => ({ ...r, data: JSON.parse(r.data) })) };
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
    const [d, build] = await Promise.all([guide(j.lane, champs[j.id].op, champs[foe.id].op, opt), standardBuild(j.lane, champs[j.id].op, opt)]);
    const s = readStats(d, j.lane);
    if (!s) throw new Error("keine Werte");
    await env.DB.prepare(save).bind(j.lane, j.id, Date.now(), patchOf(s.patch), JSON.stringify({ wr: s.wr, n: s.n, len: s.len, vs: s.vs, build })).run();
  } catch (e) {
    console.log("Auffrischen fehlgeschlagen:", j.lane, champs[j.id].op, e.message);
    // Hinten anstellen, damit ein kaputter Eintrag die anderen nicht aufhält.
    await env.DB.prepare("UPDATE online SET ts = ? WHERE lane = ? AND champ = ?").bind(Date.now(), j.lane, j.id).run();
  }
}

async function remove(env, me) {
  await env.DB.batch(["DELETE FROM games WHERE player = ?", "DELETE FROM todo WHERE player = ?", "DELETE FROM skipped WHERE player = ?", "DELETE FROM sessions WHERE player = ?", "DELETE FROM players WHERE id = ?"]
    .map((s) => env.DB.prepare(s).bind(me.player)));
  return { removed: me.player };
}
