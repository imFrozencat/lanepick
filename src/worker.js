import { riot, RiotError, PLATFORMS, QUEUES, LANES, parseMatch, patchOf } from "./riot.js";
import { guide, readStats, readAdvice, standardBuild } from "./opgg.js";
import champs from "../public/data/champs.json";

const BATCH = 6; // Spiele pro Anfrage: bleibt unter den Grenzen des Gratis-Plans
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, puuid TEXT, name TEXT, tag TEXT, platform TEXT, icon INTEGER,
     level INTEGER, tier TEXT, division TEXT, lp INTEGER, wins INTEGER, losses INTEGER, depth INTEGER DEFAULT 0, updated INTEGER)`,
  `CREATE INDEX IF NOT EXISTS players_puuid ON players (puuid)`,
  `CREATE TABLE IF NOT EXISTS games (player TEXT, match TEXT, ts INTEGER, patch TEXT, queue INTEGER, lane TEXT, champ INTEGER,
     enemy INTEGER, win INTEGER, k INTEGER, d INTEGER, a INTEGER, csd INTEGER, gd INTEGER, items TEXT, PRIMARY KEY (player, match)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS todo (player TEXT, match TEXT, PRIMARY KEY (player, match)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS skipped (player TEXT, match TEXT, PRIMARY KEY (player, match)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS online (lane TEXT, champ INTEGER, ts INTEGER, patch TEXT, data TEXT, PRIMARY KEY (lane, champ)) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS advice (key TEXT PRIMARY KEY, ts INTEGER, data TEXT) WITHOUT ROWID`,
];

let ready;
const init = (env) => (ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { ready = null; throw e; }));

class Fail extends Error {
  constructor(status, code, message, extra = {}) { super(message); Object.assign(this, { status, code, extra }); }
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function sameSecret(a, b) {
  const h = async (s) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    try {
      return json(await route(req, env, url));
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
    return [{ error: "key", message: "Der Riot-API-Key ist ungültig oder abgelaufen. Wer die Seite betreibt, muss ihn erneuern." }, 502];
  if (e.status === 404) return [{ error: "notfound", message: "Diese Riot-ID gibt es nicht. Prüf Name, Tag und Region." }, 404];
  return [{ error: "riot", message: `Riot antwortet gerade nicht richtig (Fehler ${e.status}).` }, 502];
}

async function route(req, env, url) {
  const path = url.pathname.slice(4);
  const configured = !!env.RIOT_API_KEY && (env.GROUP_CODE || "").length >= 8;
  if (path === "/config") return { live: true, configured, platform: env.DEFAULT_PLATFORM || "euw1", platforms: Object.keys(PLATFORMS) };
  if (!configured) throw new Fail(503, "setup", "RIOT_API_KEY und GROUP_CODE (mindestens 8 Zeichen) sind auf dem Server noch nicht gesetzt.");
  let code = "";
  try { code = decodeURIComponent(req.headers.get("X-Group-Code") || ""); } catch { /* falsch kodiert = falscher Code */ }
  if (!(await sameSecret(code, env.GROUP_CODE)))
    throw new Fail(401, "code", "Der Gruppencode stimmt nicht.");
  await init(env);

  if (req.method === "GET" && path === "/group") return { players: await group(env) };
  if (req.method === "GET" && path === "/meta") return online(env);
  if (req.method === "GET" && path === "/matchup") return matchup(env, url.searchParams);
  if (req.method === "GET" && path === "/games") return { games: await gamesOf(env, url.searchParams.get("player")) };
  if (req.method === "POST") {
    const body = await req.json().catch(() => ({}));
    if (path === "/connect") return connect(env, body);
    if (path === "/scan") return scan(env, body);
    if (path === "/sync") return sync(env, body);
    if (path === "/remove") return remove(env, body);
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

async function connect(env, { riotId, platform }) {
  const [name, tag, ...rest] = String(riotId || "").split("#").map((s) => s.trim());
  if (!name || !tag || rest.length || name.length > 32 || tag.length > 10)
    throw new Fail(400, "riotid", "Gib deine Riot-ID mit Tag ein, zum Beispiel Name#EUW.");
  if (!PLATFORMS[platform]) throw new Fail(400, "platform", "Diese Region kenne ich nicht.");
  const api = riot(env);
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
    `INSERT INTO players (id, puuid, name, tag, platform, icon, level, tier, division, lp, wins, losses, updated)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)
     ON CONFLICT (id) DO UPDATE SET puuid=?2, name=?3, tag=?4, icon=?6, level=?7, tier=?8, division=?9, lp=?10, wins=?11, losses=?12, updated=?13`)
    .bind(id, acc.puuid, acc.gameName, acc.tagLine, platform, sum.profileIconId ?? 0, sum.summonerLevel ?? 0,
      solo.tier ?? null, solo.rank ?? null, solo.leaguePoints ?? null, solo.wins ?? null, solo.losses ?? null, Date.now()).run();
  return { player: await env.DB.prepare(`SELECT ${PUBLIC} FROM players WHERE id = ?`).bind(id).first() };
}

// Riot verschlüsselt die Spieler-IDs je API-Key. Nach einem Key-Wechsel muss die ID neu geholt werden.
async function withPuuid(env, p, fn) {
  try { return await fn(p); } catch (e) {
    if (!(e instanceof RiotError) || e.status !== 400) throw e;
    const { puuid } = await riot(env).account(p.platform, p.name, p.tag);
    await env.DB.prepare("UPDATE players SET puuid = ? WHERE id = ?").bind(puuid, p.id).run();
    return fn({ ...p, puuid });
  }
}

// Liste der Spiele holen, die noch ausgewertet werden müssen. older = weiter in die Vergangenheit.
async function scan(env, { player, older }) {
  const p = await playerRow(env, player);
  const start = older ? (p.depth || 0) + 100 : 0;
  const lists = await withPuuid(env, p, (q) =>
    Promise.all(QUEUES.map((queue) => riot(env).matchIds(q.platform, q.puuid, { queue, start }))));
  const ids = [...new Set(lists.flat())];
  await env.DB.prepare(
    `INSERT OR IGNORE INTO todo (player, match) SELECT ?1, value FROM json_each(?2)
     WHERE value NOT IN (SELECT match FROM games WHERE player = ?1) AND value NOT IN (SELECT match FROM skipped WHERE player = ?1)`)
    .bind(p.id, JSON.stringify(ids)).run();
  if (older) await env.DB.prepare("UPDATE players SET depth = ? WHERE id = ?").bind(start, p.id).run();
  return { found: ids.length, left: await todoCount(env, p.id), end: ids.length === 0 };
}
const todoCount = async (env, id) => (await env.DB.prepare("SELECT COUNT(*) AS n FROM todo WHERE player = ?").bind(id).first()).n;

async function sync(env, { player }) {
  const p = await playerRow(env, player);
  const { results } = await env.DB.prepare(
    "SELECT match FROM todo WHERE player = ? ORDER BY LENGTH(match) DESC, match DESC LIMIT ?").bind(p.id, BATCH).all();
  const { stored, blocked } = await loadMatches(env, p.platform, results.map((r) => r.match), p.id);
  if (blocked && !stored) throw blocked;
  const left = await todoCount(env, p.id);
  return { stored, left, retryAfter: blocked?.status === 429 ? blocked.retryAfter || 10 : 0 };
}

// Lädt Spiele und speichert sie für alle verbundenen Mitspieler.
async function loadMatches(env, platform, ids, playerId) {
  const api = riot(env);
  const answers = await Promise.allSettled(ids.map((id) => api.match(platform, id)));
  let blocked = null;
  const done = [], parsed = [];
  answers.forEach((a, i) => {
    if (a.status === "fulfilled") {
      done.push(ids[i]);
      const m = parseMatch(a.value);
      if (m) parsed.push(m);
    } else if (a.reason instanceof RiotError && a.reason.status === 404) done.push(ids[i]);
    else blocked = a.reason;
  });
  if (blocked && !(blocked instanceof RiotError)) throw blocked;
  if (!done.length) return { stored: 0, blocked };

  const puuids = parsed.flatMap((m) => m.rows.map((r) => r.puuid));
  const known = new Map((await env.DB.prepare(
    "SELECT id, puuid FROM players WHERE puuid IN (SELECT value FROM json_each(?))").bind(JSON.stringify(puuids)).all())
    .results.map((r) => [r.puuid, r.id]));
  const games = [];
  for (const m of parsed) for (const r of m.rows) {
    if (known.has(r.puuid)) games.push([known.get(r.puuid), m.id, m.ts, m.patch, m.queue, r.lane, r.champ, r.enemy, r.win, r.k, r.d, r.a, r.csd, r.gd, r.items.join(",")]);
  }
  const mine = new Set(games.filter((g) => g[0] === playerId).map((g) => g[1]));
  const useless = done.filter((id) => !mine.has(id)).map((id) => [playerId, id]);
  const cols = (n) => Array.from({ length: n }, (_, i) => `json_extract(value, '$[${i}]')`).join(", ");
  const db = env.DB;
  const steps = [
    db.prepare(`INSERT OR REPLACE INTO games SELECT ${cols(15)} FROM json_each(?)`).bind(JSON.stringify(games)),
    db.prepare(`DELETE FROM todo WHERE EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value,'$[0]') = todo.player AND json_extract(j.value,'$[1]') = todo.match)`)
      .bind(JSON.stringify([...games.map((g) => [g[0], g[1]]), ...useless])),
  ];
  steps.push(db.prepare(`INSERT OR IGNORE INTO skipped SELECT ${cols(2)} FROM json_each(?)`).bind(JSON.stringify(useless)));
  await db.batch(steps);
  return { stored: done.length, blocked };
}

async function gamesOf(env, id) {
  const p = await playerRow(env, id);
  const { results } = await env.DB.prepare(
    "SELECT match, ts, patch, queue, lane, champ, enemy, win, k, d, a, csd, gd, items FROM games WHERE player = ? ORDER BY ts DESC").bind(p.id).all();
  return results.map((g) => ({ ...g, items: g.items ? g.items.split(",").map(Number) : [] }));
}

async function online(env) {
  const { results } = await env.DB.prepare("SELECT lane, champ, ts, patch, data FROM online").all();
  return { rows: results.map((r) => ({ ...r, data: JSON.parse(r.data) })) };
}

// Items, Runen und Tipp für genau ein Matchup, einen Tag lang gemerkt.
async function matchup(env, q) {
  const lane = q.get("lane"), me = champs[q.get("champ")], foe = champs[q.get("enemy")];
  if (!LANES.includes(lane) || !me || !foe) throw new Fail(400, "matchup", "Dieses Matchup kenne ich nicht.");
  const key = `${lane}:${me.op}:${foe.op}`;
  const old = await env.DB.prepare("SELECT ts, data FROM advice WHERE key = ?").bind(key).first();
  if (old && Date.now() - old.ts < 864e5) return JSON.parse(old.data);
  try {
    const data = readAdvice(await guide(lane, me.op, foe.op, { url: env.OPGG_URL }));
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

async function remove(env, { player }) {
  const p = await playerRow(env, player);
  await env.DB.batch(["DELETE FROM games WHERE player = ?", "DELETE FROM todo WHERE player = ?", "DELETE FROM skipped WHERE player = ?", "DELETE FROM players WHERE id = ?"]
    .map((s) => env.DB.prepare(s).bind(p.id)));
  return { removed: p.id };
}
