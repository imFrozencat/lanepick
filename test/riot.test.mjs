import test from "node:test";
import assert from "node:assert/strict";
import { parseMatch, patchOf } from "../src/riot.js";
import { match } from "./mock-riot.mjs";

test("Patchnummer wird in die offizielle Schreibweise übersetzt", () => {
  assert.equal(patchOf("16.24.735.1"), "26.24");
  assert.equal(patchOf("16.1.1"), "26.01");
  assert.equal(patchOf("14.23.1"), "14.23");
  assert.equal(patchOf(undefined), "");
});

test("Spiel ergibt zehn Zeilen mit dem direkten Gegner", () => {
  const m = parseMatch(match(1001));
  assert.equal(m.rows.length, 10);
  assert.equal(m.rows.reduce((s, r) => s + r.win, 0), 5);
  for (const r of m.rows) {
    const e = m.rows.find((q) => q !== r && q.lane === r.lane);
    assert.equal(r.enemy, e.champ);
    assert.equal(r.csd, -e.csd);
    assert.equal(r.gd, -e.gd);
  }
});

test("Remakes, fremde Modi und unklare Lanes zählen nicht", () => {
  assert.equal(parseMatch(match(1000)), null);
  // ARAM, ARAM: Mayhem, Arena, URF, Nexus Blitz, Bots, eigene Spiele
  for (const queue of [450, 2400, 1700, 1710, 900, 1900, 1300, 870, 0]) {
    const fun = match(1001); fun.info.queueId = queue;
    assert.equal(parseMatch(fun), null, `Queue ${queue}`);
  }
  const odd = match(1001); odd.info.participants[0].teamPosition = "";
  assert.equal(parseMatch(odd).rows.length, 8);
});
