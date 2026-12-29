import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { planCheck, planTrend, GOAL_OF } from "../public/compare.js";
import { readTimeline, wardOnTime, timelineVersion } from "../public/laning.js";
import { GOALS } from "../public/coach.js";
import { mergeMeta } from "../public/score.js";
import { parseMatch } from "../src/riot.js";
import { match, timeline } from "./mock-riot.mjs";
const load = async (f) => JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)));
const [champs, items, kits, meta] = await Promise.all(["champs", "items", "kits", "meta"].map(load));
const lanes = mergeMeta(meta), data = { champs, items, kits, lanes };

// Botlane: ich 4, Partner 5, Gegner 9 und 10, Enemy Jungler 7
const X = { s: 100, l: 30, cw: 1, me: 4, foe: 9, jg: 7, jc: 64, mt: [5, 412], f2: [10, 89] };
const frames = (gold, events) => ({ info: { frames: Array.from({ length: 20 }, (_, m) => ({ participantFrames: Object.fromEntries([4, 5, 9, 10, 7].map((p) => [p, { totalGold: 500 + m * (gold[p] || 300), xp: 1, minionsKilled: m * 7, position: { x: 7000, y: 7000 } }])), events: events.filter((e) => Math.floor(e.timestamp / 6e4) === m) })) } });
const lv = (p, s) => ({ type: "LEVEL_UP", timestamp: s * 1000, participantId: p, level: 2 }), kill = (s, killerId, victimId, ...assistingParticipantIds) => ({ type: "CHAMPION_KILL", timestamp: s * 1000, killerId, victimId, assistingParticipantIds });
const ward = (s, creatorId, wardType = "YELLOW_TRINKET") => ({ type: "WARD_PLACED", timestamp: s * 1000, creatorId, wardType });
const G = { match: "a", ts: 1, lane: "BOTTOM", champ: 222, enemy: 51, win: 1, k: 5, d: 2, a: 5, items: [], x: X };
const run = (events, { gold = {}, g = {}, mode = "even" } = {}) => { const x = { ...G, ...g }; return planCheck({ g: x, t: readTimeline(frames(gold, events), x.x), mode, ...data }); };
const by = (c, k) => c.rows.find((r) => r.key === k);

test("Ward zählt nur, wenn er um 3:00 noch stehen kann", () => {
  assert.deepEqual([wardOnTime({ w: [[40, 0, 0]] }), wardOnTime({ w: [[185, 0, 0]] }), wardOnTime({ w: null }), wardOnTime({})], [false, false, null, null]);
  assert.ok(wardOnTime({ w: [[40, 0, 0], [150, 1, 0]] }) && wardOnTime({ w: [[70, 0, 1]] }));
  assert.equal(by(run([ward(150, 5)]), "ward").state, 1);
  assert.match(by(run([ward(150, 5)]), "ward").real, /Thresh/);
  assert.equal(by(run([ward(40, 4)]), "ward").state, -1);
  assert.match(by(run([ward(40, 4)]), "ward").real, /schon weg/);
  assert.equal(by(run([ward(195, 4)]), "ward").state, 0);
  // Pilze und fehlende Ward-Daten sind keine Wertung
  assert.equal(by(run([ward(150, 4, "TEEMO_MUSHROOM")]), "ward"), undefined);
});
test("Botlane: Partner und zweiter Gegner zählen mit", () => {
  const events = [lv(4, 100), lv(5, 98), lv(9, 101), lv(10, 99), kill(200, 9, 5, 7), kill(300, 4, 10, 5), ward(150, 5)], c = run(events, { gold: { 4: 330, 5: 300, 9: 300, 10: 250 } });
  assert.equal(by(c, "level").state, 1);
  assert.match(by(c, "gank").real, /Thresh/);
  assert.equal(by(c, "gank").state, 0);
  assert.equal(by(c, "target").state, 0, "ein Kill auf den Tank ist noch kein Planbruch");
  assert.equal(by(run([...events, kill(400, 5, 10, 4)]), "target").state, -1);
  assert.match(by(c, "target").plan, /Caitlyn hitten, nicht Leona/);
  assert.match(by(c, "lead").real, /\+560 Gold pro Kopf/);
  assert.ok(c.duo && by(c, "farm") && !by(c, "vision"));
  // Ohne Partnerdaten bleibt nur das direkte Matchup übrig
  const alone = run(events, { g: { x: { ...X, mt: null, f2: null } } });
  assert.ok(!alone.duo && !by(alone, "target") && /gegen Caitlyn/.test(by(alone, "lead").real));
});
test("Level 2 misst sich an der Einschätzung vor dem Game", () => {
  const late = [lv(4, 104), lv(5, 104), lv(9, 101), lv(10, 101)], solo = { lane: "MIDDLE", champ: 103, enemy: 84, x: { ...X, mt: null, f2: null } };
  assert.equal(by(run(late, { g: solo }), "level").state, 1);
  assert.equal(by(run(late, { g: solo, mode: "push" }), "level").state, 0);
  assert.match(by(run(late, { g: solo, mode: "hold" }), "level").plan, /Sicher spielen/);
  assert.equal(by(run([kill(150, 9, 4)], { g: solo, mode: "hold" }), "level").state, -1);
  assert.equal(by(run([], { g: solo }), "level"), undefined, "ohne Level-Daten keine Wertung");
});
test("Even bleibt even: 300 Gold Rückstand ist nie verpasst", () => {
  for (const [diff, ok] of [[-21, true], [-90, false]]) assert.equal(by(run([], { gold: { 4: 300 + diff, 9: 300 }, g: { x: { ...X, mt: null, f2: null } } }), "lead").state >= 0, ok);
});
test("Jungle hat eigene Punkte und keinen Lane-Ward", () => {
  const c = run([kill(150, 9, 4), { type: "ELITE_MONSTER_KILL", timestamp: 4e5, monsterType: "DRAGON", killerTeamId: 100 }], { g: { lane: "JUNGLE", champ: 64, enemy: 254, x: { ...X, jg: 9, jc: 254, mt: undefined, f2: undefined } } });
  assert.deepEqual([by(c, "clear").state, by(c, "ganks").state, by(c, "dragon").state, by(c, "ward"), by(c, "gank"), by(c, "level")], [-1, -1, 1, undefined, undefined, undefined]);
});
test("Ohne neuen Zeitverlauf gibt es keinen Vergleich", () => {
  for (const t of [null, undefined, { g14: 200, deaths: [], ganked: [], solo: [0, 0] }]) assert.equal(planCheck({ g: G, t, ...data }), null);
  assert.notEqual(timelineVersion(X), timelineVersion({ me: 1 }), "nachgeladener Partner löst neues Einlesen aus");
});
test("Muster: erst ab fünf Games und nur, wenn es auffällt", () => {
  const miss = run([ward(40, 4)]), good = run([ward(150, 4)]);
  assert.equal(planTrend([miss, miss, miss, miss]), null);
  assert.ok(planTrend([miss, miss, miss, miss, miss]).miss === 5);
  assert.notEqual(planTrend([miss, good, good, good, good, null])?.key, "ward");
  for (const goal of Object.values(GOAL_OF)) assert.ok(GOALS[goal], goal);
});
test("Alle Lanes, viele Paarungen: vollständige Texte", () => {
  let n = 0;
  for (const lane of Object.keys(lanes)) {
    const ids = Object.keys(lanes[lane]).map(Number);
    for (let i = 0; i < 400; i++) {
      const pick = (k, l = lane) => { const a = Object.keys(lanes[l]).map(Number); return a[(i * k + k) % a.length]; }, champ = pick(7), enemy = pick(13);
      if (champ === enemy) continue;
      const m = parseMatch(match(i + 1, lane)), r = m?.rows.find((x) => x.puuid === "PUUID-KEVIN");
      if (!r) continue;
      const other = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" }[lane], x = { ...r.extra, jc: 64, ...(other && { mt: [r.extra.mt[0], pick(5, other)], f2: [r.extra.f2[0], pick(11, other)] }) };
      const g = { match: m.id, ts: 1, lane, champ, enemy, win: 1, k: 1, d: 1, a: 1, items: r.items, x }, c = planCheck({ g, t: readTimeline(timeline(i + 1), x), mode: ["push", "even", "hold", undefined][i % 4], ...data });
      assert.ok(c.rows.length >= 3, `${lane} ${champ} ${enemy}`);
      assert.ok(!/undefined|NaN|null|Infinity(?! Edge)|  /.test(JSON.stringify(c.rows.map((x) => [x.title, x.plan, x.real, x.tip]))), JSON.stringify(c.rows));
      assert.equal(new Set(c.rows.map((x) => x.key)).size, c.rows.length);
      n++;
    }
    assert.ok(ids.length > 20);
  }
  assert.ok(n > 1500, String(n));
});
test("Server: Partner und zweiter Gegner stehen nur bei Botlane-Games", () => {
  const rows = parseMatch(match(3)).rows, of = (l, s) => rows.find((r) => r.lane === l && r.extra.s === s), adc = of("BOTTOM", 100), sup = of("UTILITY", 100), red = of("BOTTOM", 200);
  assert.deepEqual([adc.extra.mt, adc.extra.f2], [[5, sup.champ], [10, sup.enemy]]);
  assert.deepEqual([sup.extra.mt, sup.extra.f2], [[4, adc.champ], [9, adc.enemy]]);
  assert.deepEqual([red.extra.mt, red.extra.f2], [[10, sup.enemy], [5, sup.champ]]);
  assert.ok(!("mt" in of("TOP", 100).extra) && of("TOP", 100).extra.jc === of("JUNGLE", 200).champ);
});
