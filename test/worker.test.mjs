// Startet den echten Worker samt lokaler D1-Datenbank gegen die nachgebaute Riot-API.
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { unstable_startWorker } from "wrangler";
import { mock } from "./mock-riot.mjs";

let riot, worker, url;
const start = (vars) => unstable_startWorker({
  config: "wrangler.jsonc",
  bindings: Object.fromEntries(Object.entries({ RIOT_API_KEY: "RGAPI-test", GROUP_CODE: "geheim-Föhn-1", RIOT_BASE: riot.url, OPGG_URL: riot.url + '/mcp', ...vars }).map(([k, value]) => [k, { type: "plain_text", value }])),
  dev: { persist: false, server: { port: 0 }, inspector: false, testScheduled: true, logLevel: "error", watch: false },
});
before(async () => { riot = await mock(); worker = await start(); await worker.ready; url = await worker.url; });
after(async () => { await worker?.dispose(); riot.close(); });

const api = async (path, body, code = "geheim-Föhn-1") => {
  const r = await fetch(new URL("/api" + path, url), { method: body ? "POST" : "GET", headers: { "X-Group-Code": encodeURIComponent(code) }, body: body && JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
const syncAll = async (player) => { let r; do r = (await api("/sync", { player })).body; while (r.left > 0 && r.stored); return r; };

test("ohne richtigen Gruppencode gibt es nichts", async () => {
  assert.equal((await api("/group", null, "falsch")).status, 401);
  assert.equal((await api("/config", null, "")).body.configured, true);
});

test("Account verbinden, Spiele laden, Bilanz lesen", async () => {
  assert.equal((await api("/connect", { riotId: "Kevin", platform: "euw1" })).status, 400);
  assert.equal((await api("/connect", { riotId: "Niemand#123", platform: "euw1" })).status, 404);
  const { body } = await api("/connect", { riotId: " kevin#euw ", platform: "euw1" });
  assert.equal(body.player.id, "euw1:kevin#euw");
  assert.equal(body.player.tier, "GOLD");
  assert.equal(body.player.puuid, undefined);
  assert.equal((await api("/connect", { riotId: "Mara#EUW", platform: "euw1" })).status, 200);

  const scan = (await api("/scan", { player: body.player.id })).body;
  assert.equal(scan.left, 60);
  assert.equal((await syncAll(body.player.id)).left, 0);
  const games = (await api("/games?player=" + encodeURIComponent(body.player.id))).body.games;
  assert.equal(games.length, 58); // 60 minus zwei Remakes
  assert.ok(games.every((g) => g.lane === "MIDDLE" && g.champ !== g.enemy && g.items.length === 3 && g.patch === "26.24"));

  const again = (await api("/scan", { player: body.player.id })).body;
  assert.equal(again.left, 0, "bereits ausgewertete Spiele werden nicht erneut geladen");
  const group = (await api("/group")).body.players;
  assert.deepEqual(group.map((p) => [p.name, p.games]), [["Kevin", 58], ["Mara", 58]]);
});

test("Riots Tempolimit wird weitergereicht, nichts geht verloren", async () => {
  await api("/remove", { player: "euw1:mara#euw" });
  await api("/connect", { riotId: "Mara#EUW", platform: "euw1" });
  await api("/scan", { player: "euw1:mara#euw" });
  riot.state.limitAfter = riot.state.calls + 2;
  const part = await api("/sync", { player: "euw1:mara#euw" });
  assert.equal(part.body.stored, 2);
  assert.equal(part.body.retryAfter, 7);
  const none = await api("/sync", { player: "euw1:mara#euw" });
  assert.equal(none.status, 429);
  assert.equal(none.body.retryAfter, 7);
  riot.state.limitAfter = Infinity;
  assert.equal((await syncAll("euw1:mara#euw")).left, 0);
});

test("ältere Spiele laden meldet das Ende", async () => {
  assert.equal((await api("/scan", { player: "euw1:mara#euw", older: true })).body.end, true);
});

test("der regelmäßige Lauf holt frische Winrates, Matchup-Rat wird gemerkt", async () => {
  await fetch(new URL("/cdn-cgi/handler/scheduled", url));
  const { rows } = (await api("/meta")).body;
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].patch, rows[0].data.vs[84], rows[0].data.build.core], ["26.24", [55, 1000], [3118, 4645]]);
  const q = "/matchup?lane=MIDDLE&champ=103&enemy=84";
  assert.equal((await api(q)).body.style, "Defensiv spielen");
  const calls = riot.state.opgg;
  await api(q);
  assert.equal(riot.state.opgg, calls);
  assert.equal((await api("/matchup?lane=X&champ=1&enemy=2")).status, 400);
});

test("Account entfernen löscht seine Spiele", async () => {
  await api("/remove", { player: "euw1:mara#euw" });
  assert.equal((await api("/games?player=euw1%3Amara%23euw")).status, 404);
  assert.equal((await api("/group")).body.players.length, 1);
});
