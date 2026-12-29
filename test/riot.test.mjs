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
  const aram = match(1001); aram.info.queueId = 450;
  assert.equal(parseMatch(aram), null);
  const odd = match(1001); odd.info.participants[0].teamPosition = "";
  assert.equal(parseMatch(odd).rows.length, 8);
});
