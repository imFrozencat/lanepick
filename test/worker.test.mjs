// Startet den echten Worker samt lokaler D1-Datenbank gegen die nachgebaute Riot-API.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { unstable_startWorker } from "wrangler";
import { mock } from "./mock-riot.mjs";

let riot, worker, url;
const start = (vars) => unstable_startWorker({
  config: "wrangler.jsonc",
  bindings: Object.fromEntries(Object.entries({ RIOT_BASE: riot.url, OPGG_URL: riot.url + '/mcp', ...vars }).map(([k, value]) => [k, { type: "plain_text", value }])),
  dev: { persist: false, server: { port: 0 }, inspector: false, testScheduled: true, logLevel: "error", watch: false },
});
before(async () => { riot = await mock(); worker = await start(); await worker.ready; url = await worker.url; });
after(async () => { await worker?.dispose(); riot.close(); });

let token = "";
const api = async (path, body, { key = "RGAPI-test", session = token } = {}) => {
  const r = await fetch(new URL("/api" + path, url), { method: body ? "POST" : "GET", headers: { "X-Session": session, "X-Riot-Key": key }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const syncAll = async () => { let r; do r = (await api("/sync", {})).body; while (r.left > 0 && r.stored); return r; };
const login = async (riotId, opt) => { const r = await api("/login", { riotId, platform: "euw1" }, opt); if (r.body.session) token = r.body.session; return r; };

test("ohne Anmeldung keine Gruppendaten, falscher Key wird abgelehnt", async () => {
  assert.equal((await api("/group")).status, 401);
  assert.equal((await login("Kevin#EUW", { key: "quatsch" })).body.error, "key");
  assert.equal((await login("Kevin#EUW", { key: "RGAPI-abgelaufen" })).body.error, "key");
  assert.equal(token, "");
});

test("anmelden, Spiele laden, erneut anmelden", async () => {
  assert.equal((await login("Kevin")).status, 400);
  assert.equal((await login("Niemand#123")).status, 404);
  const { body } = await login(" kevin#euw ");
  assert.equal(body.player.id, "euw1:kevin#euw");
  assert.equal((await api("/scan", {})).body.left, 60);
  assert.equal((await syncAll()).left, 0);
  const games = async () => (await api("/games?player=euw1%3Akevin%23euw")).body.games;
  assert.equal((await games()).length, 58); // 60 minus zwei Remakes
  assert.ok((await games()).every((g) => g.lane === "MIDDLE" && g.champ !== g.enemy && g.patch === "26.24"));
  assert.ok((await games()).every((g) => g.x.me === 3 && g.x.foe === 8 && g.x.jg === 7 && Number.isFinite(g.x.lp)));
  const one = (await games())[0].match;
  assert.equal((await api("/timeline?match=" + one)).body.info.frames.length, 31);
  assert.equal((await api("/timeline?match=EUW1_1")).status, 404, "nur eigene Spiele");
  await login("Kevin#EUW");
  assert.equal((await api("/scan", {})).body.left, 0, "nichts wird doppelt geladen");
  assert.equal((await games()).length, 58);
  assert.ok(!JSON.stringify((await api("/group")).body).includes("PUUID"));
});

test("Riots Tempolimit und abgelaufener Key: nichts geht verloren", async () => {
  await login("Mara#EUW");
  await api("/scan", {});
  riot.state.limitAfter = riot.state.calls + 2;
  const part = await api("/sync", {});
  assert.deepEqual([part.body.stored, part.body.retryAfter], [2, 7]);
  assert.equal((await api("/sync", {})).status, 429);
  riot.state.limitAfter = Infinity;
  assert.equal((await api("/sync", {}, { key: "RGAPI-abgelaufen" })).body.error, "key");
  assert.equal((await syncAll()).left, 0);
  assert.equal((await api("/scan", { older: true })).body.end, true);
  assert.deepEqual((await api("/group")).body.players.map((p) => [p.name, p.games]), [["Kevin", 58], ["Mara", 58]]);
});

test("der regelmäßige Lauf holt frische Winrates, Matchup-Rat wird gemerkt", async () => {
  await fetch(new URL("/cdn-cgi/handler/scheduled", url));
  const fun = (await api("/aram")).body, [first] = Object.values(fun.champs);
  assert.deepEqual([first.wr, first.rank, first.aug, first.items], [53.1, 3, [[1004, 89]], [3118, 4645, 3020]], "ARAM läuft mit, Stufe 5 fliegt raus"); assert.ok(fun.ts > 0);
  const { rows } = (await api("/meta")).body;
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].patch, rows[0].data.vs[84], rows[0].data.build.core], ["26.24", [55, 1000], [3118, 4645]]);
  const q = "/matchup?lane=MIDDLE&champ=103&enemy=84";
  assert.equal((await api(q)).body.style, "Defensiv spielen");
  assert.deepEqual([(await api(q)).body.lane, (await api(q)).body.solo], ["foe", "even"]);
  const calls = riot.state.opgg;
  await api(q);
  assert.equal(riot.state.opgg, calls);
  assert.equal((await api("/matchup?lane=X&champ=1&enemy=2")).status, 400);
});

test("Riot-ID mit unsichtbaren Zeichen, falscher Region und Key mit Drumherum", async () => {
  const before = token;
  for (const id of ["\u2066Kevin\u2069 #\u2066EUW\u2069", "Kevin ＃ EUW", "Kevin-EUW"]) assert.equal((await login(id)).body.player?.id, "euw1:kevin#euw", id);
  assert.equal((await api("/login", { riotId: "Kevin#EUW", platform: "na1" })).body.player.platform, "euw1");
  assert.equal((await login("Kevin#EUW", { key: ' "RGAPI-test" ' })).status, 200);
  token = before;
});

test("Live: Helfer schreibt mit eigenem Code, gespeichert werden nur Champions und Rollen", async () => {
  const { code } = (await api("/live/code", {})).body;
  const push = (body, c = code, v = "2") => fetch(new URL("/api/live/push", url), { method: "POST", headers: { "X-Live": c, "X-Live-V": v }, body: JSON.stringify(body) });
  assert.equal((await api("/live")).body.live, null);
  assert.equal((await push({ phase: "select" }, "falsch")).status, 401);
  assert.equal((await push({ phase: "select" }, code, "")).status, 401, "alte Helfer sind gesperrt");
  assert.equal((await push({ phase: "quatsch" })).status, 400);
  assert.equal((await push({ phase: "select", mode: "CLASSIC", map: 11, me: { c: 103, l: "middle", name: "Geheim" }, allies: [{ n: "MonkeyKing", l: "TOP" }], foes: [{ c: 84, l: "" }, { c: 999999 }], bans: [1, 999999] })).status, 200);
  assert.deepEqual((await api("/live")).body.live, { phase: "select", mode: "rift", me: { c: 103, l: "MIDDLE" }, allies: [{ c: 62, l: "TOP" }], foes: [{ c: 84, l: "" }, { c: 0, l: "" }], bans: [1] });
  for (const [m, map, want] of [["", 11, "rift"], ["PRACTICETOOL", 11, "rift"], ["", 0, "rift"], ["", 12, "aram"], ["KIWI", 12, "aram"], ["CHERRY", 30, "arena"]]) {
    await push({ phase: "game", mode: m, map, me: { n: "Ahri", l: "NONE" }, allies: [], foes: [{ n: "Annie", l: "" }], bans: [] });
    const { live } = (await api("/live")).body; assert.deepEqual([live.mode, live.me.l, live.foes[0].c], [want, "", 1], `${m} ${map}`);
  }
  assert.deepEqual((await api("/live")).body.helper, { v: 2, old: true }, "alter Helfer wird erkannt");
  await push({ phase: "none" }, code, "3");
  assert.deepEqual((await api("/live")).body, { live: { phase: "none" }, helper: { v: 3, old: false } });
  const next = (await api("/live/code", {})).body.code;
  assert.equal((await push({ phase: "none" })).status, 401, "ein neuer Code macht den alten ungültig");
  assert.equal((await push({ phase: "none" }, next)).status, 200);
  assert.equal((await api("/game")).body.live, null);
  const p = (id, teamId, c, s = 4) => ({ puuid: id, teamId, championId: c, spell1Id: 4, spell2Id: s, riotId: "Geheim#1" });
  riot.state.game = { gameMode: "CLASSIC", mapId: 11, participants: [p("PUUID-MARA", 100, 266), p("PUUID-KEVIN", 100, 103), p("x", 200, 84), p("y", 200, 64, 11)], bannedChampions: [{ championId: -1 }] };
  const { live } = (await api("/game")).body;
  assert.ok(live.foes.some((f) => f.c === 64 && f.smite) && !JSON.stringify(live).includes("Geheim"));
  riot.state.game = null;
});

test("Daten löschen betrifft nur den eigenen Account, Abmelden beendet die Sitzung", async () => {
  const mara = token;
  await login("Kevin#EUW");
  await api("/remove", {}, { session: mara });
  assert.equal((await api("/group", null, { session: mara })).status, 401);
  assert.deepEqual((await api("/group")).body.players.map((p) => p.name), ["Kevin"]);
  await api("/logout", {});
  assert.equal((await api("/group")).status, 401);
});
