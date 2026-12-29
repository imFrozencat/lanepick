import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { gameplan, stance, focus } from "../public/plan.js";
import { mergeMeta, matchup, LANES } from "../public/score.js";
const load = async (f) => JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)));

test("Spielplan ist für jedes Matchup vollständig", async () => {
  const [champs, items, kits, meta] = await Promise.all(["champs", "items", "kits", "meta"].map(load)), lanes = mergeMeta(meta);
  for (const [lane] of LANES) for (const a in lanes[lane]) for (const b in lanes[lane]) {
    if (a === b) continue;
    const p = gameplan({ lane, me: champs[a], foe: champs[b], wr: matchup(lanes, lane, +a, +b).wr, my: lanes[lane][a], their: lanes[lane][b], kits: { me: kits[a], foe: kits[b] }, items });
    assert.equal(p.steps.length, 6);
    assert.ok(!/undefined|NaN|null/.test(JSON.stringify([p.steps, p.lead, p.time])), `${lane} ${a} ${b}`);
  }
});
test("Haltung folgt Winrate und Spieldauer", () => {
  assert.equal(stance(55, { len: [54, 0, 0, 0, 49] }, { len: [49, 0, 0, 0, 52] }).mode, "push");
  assert.match(stance(47, { len: [47, 0, 0, 0, 54] }, { len: [52, 0, 0, 0, 49] }).time, /Zeit spielt für dich/);
});
test("Hinweise erst mit genug Spielen", () => {
  const g = (i, win) => ({ ts: i * 3e6, champ: i % 20, lane: "TOP", win, k: 3, d: win ? 3 : 8, csd: -15 });
  assert.deepEqual(focus([g(1, 0)]), []);
  assert.deepEqual(focus([...Array(40)].map((_, i) => g(i, i % 2))).map((x) => x[0]), ["Weniger sterben", "Mehr Vasallen", "Weniger Champions"]);
});
