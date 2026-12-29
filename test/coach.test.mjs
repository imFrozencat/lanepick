import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { review, GOALS, progress, suggestGoal, monday, bans, together, botDuos, patchCheck } from "../public/coach.js";
import { mergeMeta, LANES } from "../public/score.js";
const load = async (f) => JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)));
const [meta, patch, champs] = await Promise.all(["meta", "patch", "champs"].map(load)), lanes = mergeMeta(meta);
test("Gegnerfarbe ist rot und bei rötlicher eigener Farbe das Gegenstück", async () => {
  const { foeColor } = await import("../public/look.js");
  assert.equal(foeColor("#a8e6b0"), "#ff5a5f"); assert.equal(foeColor("#ff8a80"), "#58c7ff");
  for (const c of Object.values(champs)) assert.match(foeColor(c.pal[0]), /^#[\da-f]{6}$/, c.name);
});
const g = (o = {}) => ({ match: "m1", ts: 0, lane: "MIDDLE", champ: 103, enemy: 84, win: 1, k: 5, d: 2, a: 5, csd: 0, x: { s: 100, kp: 0.5, cw: 2 }, ...o });
const t = (o = {}) => ({ g10: 0, g14: 0, c10: 0, deaths: [], ganked: [], solo: [0, 0], ...o });

test("Rückblick nennt Gründe und ein passendes Ziel", () => {
  const r = review(g({ win: 0, d: 9 }), { m1: t({ g14: -900, c10: -20, deaths: [3, 5, 9], ganked: [3], solo: [0, 2] }) });
  assert.equal(r.bad.length, 4); assert.ok(GOALS[r.next]); assert.match(JSON.stringify(r.bad), /900 Gold/);
  assert.match(review(g({ win: 0 }), { m1: t({ g14: 800 }) }).story, /Game verloren/);
  assert.ok(GOALS[review(g({ x: null, d: null }), {}).next], "auch ohne Details");
});
test("Wochenziel zählt ab Montag und lässt Games ohne Daten aus", () => {
  const now = new Date(2026, 11, 30, 12).getTime(), m = monday(now);
  assert.equal(new Date(m).getDay(), 1); assert.equal(new Date(monday(new Date(2026, 11, 27, 23).getTime())).getDate(), 21);
  const p = progress("deaths", [g({ ts: m + 1, d: 5 }), g({ ts: m + 2, d: 6 }), g({ ts: m - 1, d: 1 }), g({ ts: m + 3, d: null })], {}, now);
  assert.deepEqual([p.week, p.done, p.last], [[true, false], 1, { n: 1, rate: 100 }]);
  assert.deepEqual(progress("early", [g({ ts: m + 1 }), g({ match: "b", ts: m + 2 })], { m1: t({ deaths: [4, 9, 12] }) }, now).week, [false]);
  assert.equal(suggestGoal(Array.from({ length: 8 }, (_, i) => g({ ts: i, x: { cw: 0, kp: 0.9 } })), {}), "wards");
});
test("Bannempfehlung: eigene Losses zählen, Gebanntes und eigene Picks fehlen", () => {
  for (const [lane] of LANES) { const b = bans({ lanes, lane, games: [] }); assert.ok(b.length >= 3 && b.every((x) => x.wr < 50 && x.share >= 0.4), lane); }
  const games = Array.from({ length: 12 }, () => g({ win: 0, enemy: 238 }));
  const b = bans({ lanes, lane: "MIDDLE", games, pick: 103 });
  assert.equal(b[0].id, 238); assert.ok(!b.some((x) => x.id === 103));
  assert.ok(!bans({ lanes, lane: "MIDDLE", games, blocked: [238] }).some((x) => x.id === 238));
});
test("Duo-Finder zählt nur gemeinsame Games auf derselben Seite", () => {
  const a = [g({ match: "1" }), g({ match: "2", win: 0 }), g({ match: "3" })], b = [g({ match: "1", champ: 64 }), g({ match: "2", champ: 64, win: 1, x: { s: 200 } }), g({ match: "9" })];
  const r = together(a, b); assert.deepEqual([r.all.n, r.combos[0].a, r.combos[0].b], [1, 103, 64]);
  const adc = Array(4).fill(g({ lane: "BOTTOM", champ: 222 })), sup = Array(4).fill(g({ lane: "UTILITY", champ: 412 }));
  assert.deepEqual(botDuos(lanes, adc, sup).map((x) => [x.a, x.b, x.la]), [[222, 412, "BOTTOM"]]); assert.equal(botDuos(lanes, sup, adc)[0].la, "UTILITY");
});
test("Patch-Check vergleicht Winrates erst mit einem älteren Patch", () => {
  const rows = (p) => ({ rows: [{ lane: "MIDDLE", champ: 103, patch: p, data: { wr: 53, n: 9000, vs: {} } }] }), one = (l) => patchCheck([103], { lanes: l, lane: "MIDDLE", patch })[0];
  assert.equal(one(mergeMeta(meta, rows(meta.patch))).diff, null);
  assert.equal(one(mergeMeta(meta, rows("98.01"))).old.patch, meta.patch);
  assert.ok(Math.abs(one(mergeMeta(meta, { ...rows("98.02"), prev: { MIDDLE103: ["98.01", 50, 8000] } })).diff - 3) < 1e-9);
  for (const [id, l] of Object.entries(patch.champs)) { assert.ok(champs[id] && l.length); for (const [x, d] of l) assert.ok(/ → /.test(x) && !/NaN|undefined|#/.test(x) && Math.abs(d) <= 1, x); }
});
test("Lane von +300 bis -300 Gold ist even, ohne Goldstand zählt sie nicht", async () => {
  const { laneResult, laneStats } = await import("../public/laning.js"), at = (d) => laneResult(g(), { m1: t({ g14: d }) });
  assert.deepEqual([301, 300, 0, -300, -301].map(at), [1, 0, 0, 0, -1]);
  assert.equal(laneResult(g({ x: { lp: 0 } }), {}), null);
  const s = laneStats([g(), g({ match: "m2", x: { lp: 0 } })], { m1: t({ g14: -250 }) });
  assert.deepEqual([s.n, s.won, s.even, s.lost], [1, 0, 1, 0]);
  assert.ok(!review(g(), { m1: t({ g14: -300 }) }).bad.some((b) => /Lane/.test(b.text)));
});

test("Augment-Wertung bleibt zwischen 1 und 100 und wächst mit passenden Augments", async () => {
  const { rate } = await import("../public/augs.js"), tags = await load("augs"), arena = await load("arena"), aram = await load("aram");
  const all = (c, data, own = []) => Object.keys(data.augs).map(Number).map((id) => rate(id, { champ: c, own, tags, score: data === aram ? aram.champs[c].aug.find((a) => a[0] === id)?.[1] ?? null : null }));
  for (const c of Object.keys(arena.champs)) for (const r of [...all(c, arena), ...(aram.champs[c] ? all(c, aram) : [])]) assert.ok(Number.isInteger(r.score) && r.score >= 1 && r.score <= 100, `${c} ${r.id}`);
  const ap = Object.keys(arena.augs).map(Number).filter((id) => tags.augs[id].includes("AP") && tags.augs[id].includes("Burn")), one = (id, own) => rate(id, { champ: 63, own, tags });
  assert.ok(ap.length >= 2); assert.ok(one(ap[0], [ap[1]]).score > one(ap[0], []).score); assert.equal(one(ap[0], [ap[1]]).with[0][0], ap[1]);
  const crit = Object.keys(arena.augs).map(Number).find((id) => tags.augs[id].includes("Crit")); assert.ok(one(crit, []).score < 40, "Crit passt nicht zu Brand");
  assert.ok(new Set(all(103, arena).map((r) => r.score)).size > 12, "Wertungen unterscheiden sich");
});

test("Item-Build passt sich den Augments an", async () => {
  const { buildFor } = await import("../public/augs.js"), tags = await load("augs"), aram = await load("aram"), arena = await load("arena"), items = await load("items");
  const pool = (bit) => Object.keys(tags.items).filter((i) => tags.items[i][2] < 4 && tags.items[i][2] & bit).map(Number), P = { 1: pool(1), 2: pool(2) };
  const go = (c, own, bit = 1) => { const base = (bit === 1 ? aram : arena).champs[c].items; return buildFor({ champ: c, own, base, pool: P[bit], tags, boots: bit === 1 ? base.find((i) => tags.boots.includes(i)) : null }); };
  assert.ok(P[1].length > 60 && P[2].length > 60);
  for (const ids of Object.values(tags.named)) assert.ok(ids.length && ids.every((i) => items[i]));
  for (const c of Object.keys(aram.champs)) for (const [data, bit] of [[aram, 1], [arena, 2]]) {
    const own = Object.keys(data.augs).map(Number).filter((id) => tags.augs[id].some((t) => tags.champs[c].includes(t))).slice(0, 4), b = go(c, own, bit), g = b.items.map((r) => r.group).filter(Boolean);
    assert.ok(b.items.length >= 5, `${c} ${bit}`); assert.equal(new Set(g).size, g.length); assert.ok(b.items.every((r) => tags.items[r.id] && items[r.id] && r.score >= 1 && r.score <= 100));
  }
  assert.deepEqual(go(103, []).dropped, [], "ohne Augments bleibt der übliche Build");
  // Riot streicht mit einem Patch auch mal Items und Augments. Geprüft wird nur, was es gerade gibt.
  if (aram.augs[1336] && items[3031]) {
    assert.equal(go(222, [1336]).items[0].id, 3031, "Upgrade Infinity Edge will Infinity Edge");
    assert.ok(!go(103, [1336]).items.some((r) => r.id === 3031), "aber nicht auf Ahri");
  }
  const burn = Object.keys(aram.augs).map(Number).filter((id) => tags.augs[id].includes("Burn")).slice(0, 2);
  assert.ok(go(103, burn).items.some((r) => tags.items[r.id][0].includes("Burn")), "Burn-Augments holen ein Burn-Item");
});

test("Coach-Karten: Botlane rechnet immer mit allen vier, sonst mit dir und deinem Gegner", async () => {
  const { gameplan, coach } = await import("../public/plan.js"), [kits, items] = await Promise.all(["kits", "items"].map(load));
  const row = (l, c) => lanes[l]?.[c], go = (lane, me, foe, mate = null, foe2 = null, jgl = null) => { const o = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" }[lane];
    const plan = gameplan({ lane, me: champs[me], foe: champs[foe], wr: 50, my: row(lane, me), their: row(lane, foe), kits: { me: kits[me], foe: kits[foe] }, items, advice: null, record: null });
    return coach({ lane, me, mate, foe, foe2, jgl, champs, kits, plan, len: o ? [row(lane, me)?.len, row(o, mate)?.len, row(lane, foe)?.len, row(o, foe2)?.len] : [] }); };
  const text = (l) => l.map((x) => x.join(": ")).join("\n");
  for (const [lane, me, foe, mate, foe2] of [["BOTTOM", 222, 51, 412, 89], ["UTILITY", 412, 89, 222, 51]]) { const t = text(go(lane, me, foe, mate, foe2, 64)); for (const id of [222, 412, 51, 89, 64]) assert.ok(t.includes(champs[id].name), `${lane}: ${champs[id].name} fehlt`); }
  assert.match(text(go("BOTTOM", 222, 51)), /Caitlyn/);
  for (const [lane] of LANES) { const ids = Object.keys(lanes[lane]).map(Number), other = Object.keys(lanes[lane === "BOTTOM" ? "UTILITY" : "BOTTOM"]).map(Number), duo = ["BOTTOM", "UTILITY"].includes(lane);
    ids.forEach((me, i) => { const foe = ids[(i + 1) % ids.length], l = duo ? go(lane, me, foe, other[i % other.length], other[(i + 3) % other.length]) : go(lane, me, foe);
      assert.ok(l.length >= 4, `${lane} ${me}`); assert.ok(l.every(([h, x]) => h && x.length > 20 && !/undefined|null|NaN/.test(x)), `${lane} ${me}: ${text(l)}`); }); }
});

test("Item-Build reagiert auf Gegner: ein Anti-Heal, Verteidigung passend zum Schaden", async () => {
  const { buildFor } = await import("../public/augs.js"), tags = await load("augs"), aram = await load("aram"), items = await load("items"), pool = (b) => Object.keys(tags.items).filter((i) => tags.items[i][2] < 4 && tags.items[i][2] & b).map(Number);
  const go = (c, ids) => buildFor({ champ: c, base: aram.champs[c].items, pool: pool(1), tags, boots: aram.champs[c].items.find((i) => tags.boots.includes(i)), foes: ids.map((i) => champs[i]) }).items;
  const has = (l, t) => l.filter((r) => tags.items[r.id][0].includes(t)).length, healers = Object.keys(champs).map(Number).filter((i) => champs[i].heal).slice(0, 5);
  const sold = (...t) => pool(1).some((i) => t.every((x) => tags.items[i][0].includes(x)));
  for (const [c, kind] of [[103, "AP"], [222, "Crit"]]) { const n = has(go(c, healers), "Anti-Heal"); assert.ok(n === 1 || (n === 0 && !sold("Anti-Heal", kind)), `${champs[c].name}: ${n} Anti-Heal`); }
  const ap = Object.keys(champs).map(Number).filter((i) => champs[i].dmg === "AP" && !champs[i].heal && !champs[i].front).slice(0, 5), ad = Object.keys(champs).map(Number).filter((i) => champs[i].dmg === "AD" && !champs[i].heal && !champs[i].front).slice(0, 5);
  const tanks = Object.keys(aram.champs).map(Number).filter((c) => tags.champs[c].includes("Tankiness") && tags.champs[c].includes("Melee")), all = (foes, t) => tanks.reduce((n, c) => n + has(go(c, foes), t), 0);
  assert.ok(tanks.length > 20); assert.ok(all(ap, "MR") > all(ad, "MR"), "gegen Magic Damage mehr MR"); assert.ok(all(ad, "Armor") > all(ap, "Armor"), "gegen Physical Damage mehr Armor");
  // Mortal Reminder gegen Heal, auch wenn Lord Dominik's im üblichen Build früher kommt
  if (items[3033] && items[3036]) { const r = buildFor({ champ: 222, base: [3036], pool: pool(1), tags, foes: healers.map((i) => champs[i]) }).items.map((x) => x.id); assert.ok(r.includes(3033) && !r.includes(3036)); }
  assert.deepEqual(go(103, []).map((r) => r.id), go(103, [51]).map((r) => r.id), "ein einzelner Gegner wirft den Build nicht um");
});

test("Items auf der Botlane: der Enemy Support zählt mit, ein ADC behält seine Boots", async () => {
  const { adapt } = await import("../public/items.js"), items = await load("items"), go = (me, foe, partner) => adapt(champs[me], champs[foe], [champs[foe], champs[partner]], items, null, champs[partner]);
  assert.deepEqual(go(222, 51, 89).map((x) => x.id), [3026, 3139].filter((i) => items[i])); if (items[3139]) assert.match(go(222, 51, 89).at(-1).why, /Leona/);
  if (items[3222]) assert.ok(go(117, 51, 89).some((x) => x.id === 3222 && /Leona/.test(x.why)), "als Support schützt du deinen ADC");
  assert.ok(!go(222, 51, 117).some((x) => x.id === 3139), "gegen Lulu braucht es das nicht");
});
