import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gameplan, stance, focus } from "../public/plan.js";
import { readTimeline, laneStats, jungleHeat, zone } from "../public/laning.js";
import { route, tracking } from "../public/jungle.js";
import { mergeMeta, matchup, LANES } from "../public/score.js";
const load = async (f) => JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)));

test("Spielplan ist für jedes Matchup vollständig", async () => {
  const [champs, items, kits, meta] = await Promise.all(["champs", "items", "kits", "meta"].map(load)), lanes = mergeMeta(meta);
  for (const [lane] of LANES) for (const a in lanes[lane]) for (const b in lanes[lane]) {
    if (a === b) continue;
    const p = gameplan({ lane, me: champs[a], foe: champs[b], wr: matchup(lanes, lane, +a, +b).wr, my: lanes[lane][a], their: lanes[lane][b], kits: { me: kits[a], foe: kits[b] }, items });
    assert.deepEqual([p.phases.length, p.later.length], [4, 2]);
    assert.ok(!/undefined|NaN|null/.test(JSON.stringify([p.phases, p.later, p.keys, p.meters])), `${lane} ${a} ${b}`);
  }
});
test("Haltung folgt Winrate und Spieldauer", () => {
  assert.equal(stance(55, { len: [54, 0, 0, 0, 49] }, { len: [49, 0, 0, 0, 52] }).mode, "push");
  assert.match(stance(47, { len: [47, 0, 0, 0, 54] }, { len: [52, 0, 0, 0, 49] }).time, /outscalest/);
});
test("Hinweise erst mit genug Spielen", () => {
  const g = (i, win) => ({ ts: i * 3e6, champ: i % 20, lane: "TOP", win, k: 3, d: win ? 3 : 8, csd: -15 });
  assert.deepEqual(focus([g(1, 0)]), []);
  assert.deepEqual(focus([...Array(40)].map((_, i) => g(i, i % 2))).map((x) => x[0]), ["Weniger sterben", "Mehr CS", "Kleinerer Champion-Pool"]);
});

test("Zonen: eigene Base liegt immer unten links", () => {
  assert.deepEqual([zone(700, 700), zone(14200, 14200), zone(7435, 7435), zone(1000, 9000), zone(9000, 1000)], ["b", "B", "M", "T", "U"]);
  assert.deepEqual([zone(14200, 14200, true), zone(700, 700, true), zone(9000, 14000, true), zone(14000, 9000, true)], ["b", "B", "T", "U"]);
  assert.deepEqual([zone(5000, 10400), zone(9900, 4400), zone(7000, 11200), zone(10900, 7000)], ["R", "r", "E", "e"]);
  // Dragon liegt für beide Seiten unten rechts
  assert.deepEqual([zone(9866, 4414, true), zone(5007, 10471, true)], ["r", "R"]);
});
test("Zeitverlauf: Gold, CS, Ganks und Solo Kills", () => {
  const f = (m) => ({ participantFrames: { 3: { totalGold: 500 + m * 400, xp: m * 500, minionsKilled: m * 8, position: { x: 7000, y: 7000 } }, 8: { totalGold: 500 + m * 370, xp: m * 500, minionsKilled: m * 7, position: { x: 8000, y: 8000 } }, 7: { position: m < 3 ? { x: 11000, y: 7200 } : { x: 7500, y: 8500 } } },
    events: m === 4 ? [{ type: "CHAMPION_KILL", timestamp: 241000, killerId: 8, victimId: 3, assistingParticipantIds: [7] }] : m === 7 ? [{ type: "CHAMPION_KILL", timestamp: 421000, killerId: 3, victimId: 8 }] : [] });
  const t = readTimeline({ info: { frames: Array.from({ length: 20 }, (_, m) => f(m)) } }, { s: 100, me: 3, foe: 8, jg: 7 });
  assert.deepEqual([t.g10, t.c10, t.g14, t.cs10, t.ganked, t.solo], [300, 10, 420, 80, [4], [1, 0]]);
  assert.ok(t.near.includes(5) && !t.near.includes(1));
  const g = [{ match: "a", x: { me: 3 } }], st = laneStats(g, { a: t }), h = jungleHeat(g, { a: t });
  assert.deepEqual([st.won, st.lost, st.ganked, h.start, h.worst], [1, 0, 1, { n: 1, top: 0 }, [4]]);
  assert.equal(readTimeline({}, { me: 1, foe: 2 }), null);
  // Kurzes Game ohne Minute 14 bricht nichts
  assert.equal(readTimeline({ info: { frames: [f(0), f(1)] } }, { s: 100, me: 3, foe: 8, jg: 7 }).g14, null);
});
test("Jungle-Weg deckt Minute 1 bis 14 ab", () => {
  for (const s of ["top", "bot"]) for (let m = 1; m <= 14; m++) assert.ok(route(s).some((p) => m >= p.from && m <= p.to));
  for (const [lane] of LANES) assert.ok(tracking(lane, "bot", null, null, null).wards.length >= 2);
});
