import test from "node:test";
import assert from "node:assert/strict";
import { mergeMeta, matchup, estimate, rank, versus, teamFit } from "../public/score.js";

const base = { lanes: { MIDDLE: {
  84: { wr: 50, n: 20000, vs: { 103: [48, 2000], 1: [53, 2000] } },
  103: { wr: 52, n: 20000, vs: { 84: [52, 2000] } },
  1: { wr: 51, n: 20000, vs: { 84: [47, 2000] } },
  61: { wr: 50, n: 20000, vs: { 84: [90, 2] } },
} } };
const champs = { 84: { dmg: "AP" }, 103: { dmg: "AP" }, 1: { dmg: "AP" }, 61: { dmg: "AP" }, 238: { dmg: "AD" } };
const lanes = mergeMeta(base);
const g = (champ, enemy, win, lane = "MIDDLE") => ({ lane, champ, enemy, win, csd: 10, gd: 300 });

test("große Stichprobe bleibt fast unverändert, kleine wird geglättet", () => {
  assert.ok(Math.abs(matchup(lanes, "MIDDLE", 103, 84).wr - 52) < 0.2);
  assert.ok(matchup(lanes, "MIDDLE", 61, 84).wr < 51.5);
});

test("ohne eigene Daten entscheidet die Meta", () => {
  const r = rank({ lanes, lane: "MIDDLE", enemy: 84, champs });
  assert.deepEqual(r.map((x) => x.champ), [103, 61, 1]);
  assert.equal(r[0].parts.practice, 0);
});

test("eigene Bilanz kann die Reihenfolge drehen", () => {
  const games = [...Array(30)].map((_, i) => g(1, 84, i % 10 < 7 ? 1 : 0));
  const r = rank({ lanes, lane: "MIDDLE", enemy: 84, champs, games });
  assert.equal(r[0].champ, 1);
  assert.ok(r.find((x) => x.champ === 103).parts.practice < -3.5);
});

test("drei Siege aus drei Spielen kippen die Schätzung nicht", () => {
  const e = estimate({ lanes, lane: "MIDDLE", champ: 1, enemy: 84, champs, games: [g(1, 84, 1), g(1, 84, 1), g(1, 84, 1)] });
  assert.ok(e.wr < 51, String(e.wr));
});

test("Spiele auf anderen Lanes zählen nicht mit", () => {
  const e = estimate({ lanes, lane: "MIDDLE", champ: 1, enemy: 84, champs, games: [g(1, 84, 0, "UTILITY")] });
  assert.equal(e.onChamp.n, 0);
  assert.equal(versus([g(1, 84, 0, "UTILITY")], "MIDDLE", 84).n, 0);
});

test("gebannte, vergebene und gegnerische Champions fallen raus", () => {
  const r = rank({ lanes, lane: "MIDDLE", enemy: 84, champs, blocked: [103], allies: [1] });
  assert.deepEqual(r.map((x) => x.champ), [61]);
});

test("nur meine Champions", () => {
  assert.deepEqual(rank({ lanes, lane: "MIDDLE", enemy: 84, champs, onlyMine: true, pool: [238] }).map((x) => x.champ), [238]);
  assert.deepEqual(rank({ lanes, lane: "MIDDLE", enemy: 84, champs, onlyMine: true }), []);
});

test("frische Zeilen vom Server ersetzen die mitgelieferten", () => {
  const m = mergeMeta(base, { rows: [{ lane: "MIDDLE", champ: 61, data: { wr: 55, n: 9000, vs: { 84: [60, 1000] } } }] });
  assert.ok(matchup(m, "MIDDLE", 61, 84).wr > 57);
  assert.equal(m.MIDDLE[103].n, 20000);
});

test("Schadensmix im Team", () => {
  assert.equal(teamFit({ dmg: "AP" }, [{ dmg: "AD", front: true }, { dmg: "AD" }]).points, 1);
  assert.equal(teamFit({ dmg: "AD" }, [{ dmg: "AD", front: true }, { dmg: "AD" }, { dmg: "AD" }]).points, -1);
  assert.equal(teamFit({ dmg: "AD" }, []).points, 0);
});
