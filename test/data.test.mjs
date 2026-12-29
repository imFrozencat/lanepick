import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { check, news } from "../scripts/check-data.mjs";
const now = Object.fromEntries(await Promise.all(["champs", "items", "kits", "meta", "icons", "aram", "arena", "augs", "patch"].map(async (f) => [f, JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)))])));
const change = (fn) => { const x = structuredClone(now); fn(x); return x; }, fails = (fn, re) => assert.match(check(now, change(fn)).join("\n"), re);

test("Die gespeicherten Daten sind plausibel", () => assert.deepEqual(check(now, now), []));

test("Kaputte Daten gehen nicht online", () => {
  fails((x) => { delete x.champs[103]; }, /Champion fehlt: Ahri/);
  fails((x) => { x.kits[103].s.pop(); }, /unvollständig: Ahri/);
  fails((x) => { for (const id of Object.keys(x.meta.lanes.TOP).slice(0, 30)) delete x.meta.lanes.TOP[id]; }, /TOP: nur/);
  fails((x) => { x.meta.lanes.MIDDLE = {}; }, /MIDDLE: nur 0/);
  fails((x) => { for (const c of Object.values(x.meta.lanes.BOTTOM)) c.wr += 4; }, /BOTTOM: Winrate im Schnitt/);
  fails((x) => { Object.values(x.meta.lanes.JUNGLE)[0].build.core = [999999]; }, /JUNGLE, .*unplausibel/);
  fails((x) => { x.meta.patch = "26.09"; }, /Winrates: Patch 26.09/);
  fails((x) => { x.meta.patch = ""; }, /Winrates: Patch fehlt/);
  fails((x) => { x.aram.champs = {}; }, /ARAM: nur 0/);
});

test("Ein neuer Patch mit neuem Champion und Item geht durch und wird genannt", () => {
  const next = change((x) => { x.champs[9001] = { ...x.champs[103], name: "Neuling" }; x.kits[9001] = x.kits[103]; x.arena.champs[9001] = x.arena.champs[103]; x.items[9002] = { name: "Neues Item", gold: 3000, full: 1 }; x.meta.patch = x.patch.to = "27.01"; });
  assert.deepEqual(check(now, next), []);
  assert.deepEqual(news(now, next), ["Champions neu: Neuling", "Items neu: Neues Item", "Bitte die von Hand gepflegten Listen für neue Champions prüfen."]);
});
