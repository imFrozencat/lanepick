import test from "node:test";
import assert from "node:assert/strict";
import { autoLook, resolve, LOOK, RAMMUS } from "../public/look.js";
const g = (champ, w, n) => Array.from({ length: n }, (_, i) => ({ champ, win: i < w ? 1 : 0, lane: "MIDDLE", enemy: 1, items: [] }));
test("ohne Spiele ist alles Rammus", () => assert.deepEqual(resolve(LOOK, autoLook([])), { bg: RAMMUS, tone: RAMMUS }));
test("Farben vom meistgespielten, Hintergrund von der besten Winrate ab zehn Spielen", () =>
  assert.deepEqual(resolve(LOOK, autoLook([...g(711, 12, 20), ...g(103, 8, 11), ...g(84, 3, 3)])), { bg: 103, tone: 711 }));
test("eigene Wahl geht vor", () => {
  const auto = autoLook(g(711, 12, 20));
  assert.deepEqual(resolve({ ...LOOK, b: "own", bc: 84, f: "bg" }, auto), { bg: 84, tone: 84 });
  assert.deepEqual(resolve({ ...LOOK, b: "rammus" }, auto), { bg: RAMMUS, tone: 711 });
});
