import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { guessRoles, fromLive } from "../public/live.js";
import { mergeMeta, duo, teamNeeds, rank, LANES } from "../public/score.js";
import { duoPlan } from "../public/plan.js";
import { answer, noteList } from "../public/notes.js";
import { gameplan } from "../public/plan.js";
import { makeQuestion, KINDS } from "../public/quiz.js";
const load = async (f) => JSON.parse(await readFile(new URL(`../public/data/${f}.json`, import.meta.url)));
const [champs, items, kits, meta, arena, aram, icons] = await Promise.all(["champs", "items", "kits", "meta", "arena", "aram", "icons"].map(load)), lanes = mergeMeta(meta);

test("Rollen werden nach üblicher Lane verteilt, bekannte Rollen und Smite gehen vor", () => {
  const t = [{ c: 412 }, { c: 222 }, { c: 64 }, { c: 103 }, { c: 266 }];
  assert.deepEqual(guessRoles(t, lanes), { TOP: 266, JUNGLE: 64, MIDDLE: 103, BOTTOM: 222, UTILITY: 412 });
  assert.equal(guessRoles([{ c: 103, l: "BOTTOM" }], lanes).BOTTOM, 103);
  assert.equal(guessRoles([{ c: 266, smite: 1 }, { c: 103 }], lanes).JUNGLE, 266);
  assert.deepEqual(guessRoles([{ c: 0 }], lanes), {});
});
test("Champ Select füllt Lane, Gegner, Partner und Bans", () => {
  const d = fromLive({ me: { c: 222, l: "BOTTOM" }, allies: [{ c: 412, l: "UTILITY" }, { c: 0, l: "TOP" }], foes: [{ c: 51 }, { c: 89 }, { c: 0 }, { c: 0 }, { c: 0 }], bans: [1] }, lanes, "TOP");
  assert.deepEqual(d, { lane: "BOTTOM", pick: 222, enemy: 51, foe2: 89, mate: 412, jgl: null, bans: [1], allies: [], foes: [] });
  const half = fromLive({ me: { c: 0, l: "BOTTOM" }, allies: [], foes: [{ c: 89 }, { c: 0 }, { c: 0 }, { c: 0 }, { c: 0 }], bans: [] }, lanes, "TOP");
  assert.deepEqual([half.enemy, half.foe2, half.mate], [null, 89, null]);
});
test("Duo zählt nur mit Partner und bleibt begrenzt", () => {
  assert.equal(duo(lanes, "BOTTOM", 222, null).points, 0);
  const pair = (adc, sup) => ({ ...lanes, BOTTOM: { ...lanes.BOTTOM, 222: { ...lanes.BOTTOM[222], duo: adc } }, UTILITY: { ...lanes.UTILITY, 412: { ...lanes.UTILITY[412], duo: sup } } });
  assert.deepEqual([duo(pair({ 412: [53, 2000] }, {}), "BOTTOM", 222, 412).n, duo(pair({}, {}), "BOTTOM", 222, 412).n], [2000, 0]);
  assert.equal(duo(pair({}, { 222: [53, 1500] }), "BOTTOM", 222, 412).n, 1500, "fehlt das Paar beim ADC, zählen die Daten des Supports");
  for (const a in lanes.BOTTOM) for (const b in lanes.UTILITY) assert.ok(Math.abs(duo(lanes, "BOTTOM", a, b).points) <= 4);
  assert.ok(!rank({ lanes, lane: "BOTTOM", enemy: 51, mate: 412, allies: [412], champs }).some((x) => !Number.isFinite(x.wr)));
});
test("2v2-Plan auch mit nur einem bekannten Champion", () => {
  const p = (o) => duoPlan({ lane: "BOTTOM", me: 222, foe: 51, champs, kits, pair: duo(lanes, "BOTTOM", 222, o.mate), enemyPair: duo(lanes, "BOTTOM", 51, o.foe2), ...o });
  assert.equal(p({ mate: null, foe2: null }).open.length, 2);
  assert.deepEqual([p({ mate: 412, foe2: 89 }).facts.length, p({ mate: 412, foe2: 89 }).open.length], [2, 0]);
});
test("Teambedarf erkennt fehlende Frontline und Schadensart", () => {
  const n = Object.fromEntries(teamNeeds([222, 238, 64], champs, kits).map((x) => [x.key, x.ok]));
  assert.deepEqual([n.ap, n.ad, n.front], [false, true, false]);
  assert.equal(teamNeeds([222, 412], champs, kits).find((x) => x.key === "ap").ok, false, "Thresh ist keine Schadensquelle");
  assert.deepEqual(teamNeeds([222], champs, kits), []);
});
test("Jede Quizfrage hat genau eine richtige Antwort und erklärt alle", () => {
  for (const [lane] of LANES) for (const [k] of KINDS) for (let i = 0; i < 40; i++) {
    const q = makeQuestion({ lanes, lane, champs, kits, items }, k), keys = q.options.map((o) => o.key);
    if (k) assert.equal(q.kind, k, lane);
    assert.ok(keys.length >= 3 && new Set(keys).size === keys.length && keys.includes(q.right));
    assert.ok(q.options.every((o) => o.why.length > 20) && !/undefined|NaN|null/.test(JSON.stringify([q.text, q.options])), JSON.stringify(q));
  }
});
test("Zu jedem Augment, Item und jeder Rune gibt es ein Symbol", async () => {
  const { existsSync } = await import("node:fs"), has = (d, id) => existsSync(new URL(`../public/img/${d}/${id}.webp`, import.meta.url)), miss = new Set();
  for (const d of [arena, aram]) for (const id in d.augs) if (!has("a", id)) miss.add("a" + id);
  for (const c of Object.values(arena.champs)) for (const i of [...c.items, ...c.special]) if (!items[i] || !has("i", i)) miss.add("i" + i);
  for (const l of Object.values(meta.lanes)) for (const c of Object.values(l)) { for (const r of c.build.runes) if (!has("r", icons[r])) miss.add("r" + r); for (const i of [...c.build.core, ...c.build.more, ...c.build.start]) if (items[i] && !has("i", i)) miss.add("i" + i); }
  for (const c of Object.values(aram.champs)) for (const r of c.runes) if (!has("r", icons[r])) miss.add("r" + r);
  assert.deepEqual([...miss], []);
  assert.ok(!/winrate|"wr"/i.test(JSON.stringify(arena.champs)), "Riot erlaubt keine Winrates für Augments und Arena-Items");
});

test("Notizen: Frage erkannt, Tipp passt, für jeden Champion ohne Lücken", () => {
  const ctx = (a, b, lane = "MIDDLE") => ({ me: champs[a], foe: champs[b], meKit: kits[a], foeKit: kits[b], lane, items, plan: gameplan({ lane, me: champs[a], foe: champs[b], wr: 50, my: lanes[lane][a], their: lanes[lane][b], kits: { me: kits[a], foe: kits[b] }, items }) });
  const t = (s, a = 103, b = 84) => answer(s, ctx(a, b)).tips;
  assert.match(t("Was mache ich gegen ihr W?")[0].join(), /Twilight Shroud/);
  assert.match(t("Sterbe immer Level 6")[0].join(), /Perfect Execution/);
  assert.match(t("wie nutze ich mein E?")[0].join(), /Ahri E/);
  assert.match(t("zu viel heal, welches Item?")[0].join(), items[3165] ? /Morellonomicon/ : /Anti-Heal/);
  assert.equal(answer("blabla", ctx(103, 84)).known, false);
  assert.ok(!t("Er engagt eine Wave").some(([h]) => /Gegen Akali/.test(h)), "Buchstaben in Wörtern sind keine Skills");
  const all = "q w e r ult heal tanky gank level 6 level 2 burst poke wave roam hook item mana ward late teamfight trade sterbe".split(" ");
  for (const id in champs) for (const w of [...all, "level 6", "mein q", "mein ult"]) assert.ok(!/undefined|NaN|null/.test(JSON.stringify(answer(w, ctx(103, id)))), `${w} ${id}`);
  assert.deepEqual([noteList("alt").length, noteList("").length, noteList(undefined).length, noteList([{ t: "a" }]).length], [1, 0, 0, 1]);
});

test("Der Helfer fasst keinen Prozess und keinen Speicher an und liest nur", async () => {
  const code = (await readFile(new URL("../public/helper.txt", import.meta.url), "utf8")).split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.doesNotMatch(code, /Get-Process|Win32_|CimInstance|WmiObject|Diagnostics\.Process|DllImport|Start-Process|ReadProcess|OpenProcess|SendKeys|RunAs/i);
  assert.deepEqual([...new Set(code.match(/-Method \w+/g))], ["-Method Post"], "schreiben nur an Lanepick");
  assert.equal(code.match(/-Method Post/g).length, 1);
  assert.deepEqual([...new Set(code.match(/\/(lol-|liveclientdata)[\w\/-]+/g))].sort(), ["/liveclientdata/activeplayername", "/liveclientdata/gamestats", "/liveclientdata/playerlist", "/lol-champ-select/v1/session", "/lol-gameflow/v1/gameflow-phase", "/lol-gameflow/v1/session", "/lol-lobby/v2/lobby"]);
});

test("Custom Games: 1v1 ohne Rollen findet immer den Gegner", () => {
  const one = (c, e) => fromLive({ phase: "game", me: { c, l: "" }, allies: [], foes: [{ c: e, l: "" }], bans: [] }, lanes, "MIDDLE");
  for (const [c, e] of [[103, 84], [103, 412], [222, 89], [266, 64], [64, 254]]) { const d = one(c, e); assert.equal(d.enemy, e, `${c} ${e}`); assert.deepEqual([d.foe2, d.foes], [null, []]); }
  const duo = fromLive({ phase: "game", me: { c: 222, l: "" }, allies: [{ c: 412, l: "" }], foes: [{ c: 89, l: "" }, { c: 51, l: "" }], bans: [] }, lanes, "TOP");
  assert.deepEqual([duo.lane, duo.mate, duo.enemy, duo.foe2], ["BOTTOM", 412, 51, 89]);
  assert.equal(fromLive({ phase: "select", me: { c: 103, l: "" }, allies: [], foes: [], bans: [] }, lanes, "TOP").enemy, null);
});
