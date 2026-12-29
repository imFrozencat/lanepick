// Baut public/data und public/img neu: npm run data
// Quellen: Data Dragon (Riot) für Champions, Items und Bilder; OP.GG für Winrates und Builds.
import { extraTags } from "./kit-tags.mjs";
import { mkdir, readFile, writeFile, access } from "node:fs/promises";
import sharp from "sharp";
import { opgg, guide, readStats, standardBuild, decode, POSITION } from "../src/opgg.js";
import { patchOf } from "../src/riot.js";

const root = new URL("../public/", import.meta.url).pathname;
const dd = "https://ddragon.leagueoflegends.com";
const get = async (u) => { for (let i = 0; ; i++) try { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; } catch (e) { if (i > 1) throw e; await new Promise((r) => setTimeout(r, 1500)); } };
const json = async (u) => (await get(u)).json();
const pool = async (list, size, fn) => { const q = [...list]; await Promise.all(Array.from({ length: size }, async () => { while (q.length) await fn(q.shift()); })); };
for (const d of ["data", "img/c", "img/s", "img/i"]) await mkdir(root + d, { recursive: true });

// Der bisherige Stand springt ein, wenn eine einzelne Abfrage scheitert.
const before = async (f) => JSON.parse(await readFile(`${root}data/${f}.json`).catch(() => "{}"));
const [oldMeta, oldItems] = await Promise.all([before("meta"), before("items")]);

// Schadensart kommt aus den gekauften Items. Diese Champions bauen vor allem Leben und Resistenzen, machen aber magischen Schaden:
const MAGIC_TANK = "Alistar Amumu Blitzcrank Braum Chogath Galio Leona Malphite Maokai Nautilus Nunu Ornn Rammus Rell Sejuani Shen Singed TahmKench Taric Thresh Zac".split(" ");
const HEAL = "Aatrox Belveth Briar Chogath DrMundo Fiddlesticks Fiora Gwen Illaoi Irelia Kayn MasterYi Maokai Milio Nami Nasus Nidalee Nilah Olaf RedKayn Renekton Samira Senna Seraphine Sona Soraka Swain Sylas Sett Taric Trundle Vladimir Viego Volibear Warwick Yorick Yuumi Zac Zaahen Kindred".split(" ");
const FRONT = "Aatrox Alistar Amumu Blitzcrank Braum Chogath Darius DrMundo Garen Gnar Gragas Galio Hecarim Illaoi JarvanIV KSante Leona Malphite Maokai Mordekaiser Nasus Nautilus Nunu Olaf Ornn Poppy Rammus Rell Sejuani Sett Shen Shyvana Singed Sion Skarner TahmKench Taric Trundle Udyr Urgot Volibear Warwick MonkeyKing XinZhao Yorick Zac Renekton".split(" ");

const [version] = await json(dd + "/api/versions.json");
const raw = (await json(`${dd}/cdn/${version}/data/de_DE/championFull.json`)).data;
// Skills, Items und Runen heißen in der Community englisch, die Tipps bleiben deutsch.
const en = (await json(`${dd}/cdn/${version}/data/en_US/championFull.json`)).data;
const rawItems = (await json(`${dd}/cdn/${version}/data/en_US/item.json`)).data;
console.log("Data Dragon", version, Object.keys(raw).length, "Champions");

const meta = JSON.parse(JSON.stringify(Object.fromEntries(Object.keys(POSITION).map((l) => [l, {}]))));
const upper = (s) => s.replace(/['.&]/g, "").trim().replace(/\s+/g, "_").toUpperCase();
const champs = {};
for (const c of Object.values(raw)) {
  const id = Number(c.key);
  champs[id] = { name: c.name, op: upper(c.name), dd: c.id, tags: c.tags, lanes: [], ...(c.stats.attackrange >= 300 && { rng: 1 }), range: c.stats.attackrange,
    dmg: MAGIC_TANK.includes(c.id) || c.info.magic > c.info.attack ? "AP" : "AD",
    ...(HEAL.includes(c.id) && { heal: 1 }), ...((FRONT.includes(c.id) || c.tags[0] === "Tank") && { front: 1 }) };
}
const byName = new Map(Object.entries(champs).map(([id, c]) => [c.op, Number(id)]));

const fields = Object.values(POSITION).map((p) => `data.positions.${p}[].{champion,play,role_rate}`);
const table = decode(await opgg("lol_list_lane_meta_champions", { position: "all", desired_output_fields: fields })).data.positions;
const jobs = [];
for (const [lane, pos] of Object.entries(POSITION)) {
  const rows = table[pos].map((r) => ({ name: r.champion, id: byName.get(upper(r.champion)), n: r.play })).sort((a, b) => b.n - a.n);
  for (const r of rows.filter((r) => !r.id)) console.log("kein Champion gefunden für", r.name);
  const ok = rows.filter((r) => r.id);
  console.log(lane, ok.length, "Champions");
  ok.forEach((r) => jobs.push({ lane, id: r.id, foe: ok.find((x) => x.id !== r.id).id }));
}
let done = 0, failed = 0, patch = "";
await pool(jobs, 6, async ({ lane, id, foe }) => {
  const last = oldMeta.lanes?.[lane]?.[id];
  for (let turn = 0; turn < 3; turn++) try {
    const [d, build] = await Promise.all([guide(lane, champs[id].op, champs[foe].op), standardBuild(lane, champs[id].op)]);
    const s = readStats(d, lane);
    if (!s) return console.log("ohne Werte:", lane, champs[id].name);
    patch ||= s.patch;
    delete s.patch;
    meta[lane][id] = { ...s, build, duo: last?.duo }; // Duos frischt build-duo.mjs danach auf
    champs[id].lanes.push(lane);
    if (++done % 50 === 0) console.log(done, "/", jobs.length);
    return;
  } catch (e) { if (turn === 2) {
    if (++failed > jobs.length * 0.1) throw new Error(`OP.GG antwortet nicht zuverlässig: schon ${failed} von ${jobs.length} Abfragen gescheitert. Nichts geändert.`);
    if (last) { meta[lane][id] = last; champs[id].lanes.push(lane); } console.log(last ? "alter Stand bleibt:" : "übersprungen:", lane, champs[id].op, e.message); } else await new Promise((r) => setTimeout(r, 1500)); }
});

for (const c of Object.values(champs)) c.lanes = Object.keys(POSITION).filter((l) => c.lanes.includes(l)); // feste Reihenfolge

const kinds = {};
for (const l of Object.values(meta)) for (const [id, c] of Object.entries(l)) for (const i of [...c.build.core, ...c.build.more]) {
  const t = rawItems[i]?.tags || [], k = (kinds[id] ??= { AP: 0, AD: 0 });
  if (t.includes("SpellDamage")) k.AP += c.n; else if (t.includes("Damage") || t.includes("CriticalStrike")) k.AD += c.n;
}
for (const [id, k] of Object.entries(kinds)) if (!MAGIC_TANK.includes(Object.values(raw).find((c) => c.key === id).id) && k.AP !== k.AD) champs[id].dmg = k.AP > k.AD ? "AP" : "AD";

const items = {};
for (const [id, i] of Object.entries(rawItems)) if (i.maps["11"] && Number(id) < 10000) items[id] = { name: i.name.replace(/<[^>]*>/g, ""), gold: i.gold.total, ...(!i.into?.length && i.gold.total >= 1000 && { full: 1 }) };
const need = new Set(Object.keys(items).filter((id) => items[id].full));
for (const l of Object.values(meta)) for (const c of Object.values(l)) [...c.build.start, c.build.boots, ...c.build.core, ...c.build.more].forEach((id) => id && need.add(String(id)));
for (const id of Object.keys(items)) if (rawItems[id].from || rawItems[id].gold.purchasable) need.add(id);

const today = new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
await writeFile(root + "data/champs.json", "{\n" + Object.entries(champs).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n") + "\n}\n");
// In den deutschen Tipps werden Skillnamen durch die Taste ersetzt: „Zwielicht-Schleier“ -> W.
const clean = (c, list) => list.map((t) => {
  t = t.replace(/<[^>]*>/g, "");
  const keys = [[c.passive.name, "Passive"], ...c.spells.map((s, i) => [s.name, "QWER"[i]])].sort((a, b) => b[0].length - a[0].length);
  for (const [n, k] of keys) t = t.replaceAll(`„${n}“`, k).replaceAll(`"${n}"`, k).replaceAll(n, k);
  return t.replace(/ultimativen? Fähigkeit/g, "R").replace(/Vasallenwelle/g, "Wave").replace(/Vasallen/g, "Minions").replace(/Abklingzeit(en)?/g, "Cooldown");
});
const TAGS = [["CC", /\b(stun|root|knock\w* (up|back|aside|away)|airborne|charm|fear|flee|taunt|suppress|sleep|polymorph|pull|immobiliz|snar|petrif|entangl|grab|toss)/i], ["Mobility", /\b(dash|leap|blink|jump|lunge|vault|teleport|flip)/i],
  ["Stealth", /\b(invisib|stealth|camouflag)/i], ["Untargetable", /\b(untargetable|invulnerab|unable to be selected)/i], ["Shield", /\bshield/i], ["Heal", /\b(heals?|healing|restor\w* health)\b/i], ["Slow", /\bslow/i]];
const kits = Object.values(raw).map((c) => `"${c.key}":${JSON.stringify({ me: clean(c, c.allytips), foe: clean(c, c.enemytips), p: en[c.id].passive.name,
  s: en[c.id].spells.map((s, i) => [s.name, s.cooldownBurn, extraTags(c.id, i, s.description, TAGS.filter(([, re]) => re.test(s.description)).map(([t]) => t))]) })}`);
await writeFile(root + "data/kits.json", "{\n" + kits.join(",\n") + "\n}\n");
await writeFile(root + "data/items.json", "{\n" + Object.entries(items).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n") + "\n}\n");
await writeFile(root + "data/meta.json", JSON.stringify({ patch: patchOf(patch), date: today, lanes: meta }).replace(/("\d+":\{"wr")/g, "\n$1") + "\n");

const save = async (url, file, make, again) => { try { if (again) throw 0; await access(file); } catch { await make(sharp(Buffer.from(await (await get(url)).arrayBuffer()))).toFile(file); } };
await pool(Object.values(raw), 8, async (c) => {
  await save(`${dd}/cdn/${version}/img/champion/${c.id}.png`, `${root}img/c/${c.key}.webp`, (s) => s.resize(112).webp({ quality: 78 }));
  await save(`${dd}/cdn/img/champion/centered/${c.id}_0.jpg`, `${root}img/s/${c.key}.webp`, (s) => s.resize(960).webp({ quality: 68 }))
    .catch(() => save(`${dd}/cdn/img/champion/splash/${c.id}_0.jpg`, `${root}img/s/${c.key}.webp`, (s) => s.resize(960).webp({ quality: 68 })))
    .catch((e) => console.log("kein Bild:", c.id, e.message));
});
await pool([...need].filter((id) => items[id]), 8, (id) => save(`${dd}/cdn/${version}/img/item/${id}.png`, `${root}img/i/${id}.webp`, (s) => s.webp({ quality: 80 }), oldItems[id] && oldItems[id].name !== items[id].name).catch((e) => console.log("kein Item-Bild:", id, e.message)));
console.log("fertig:", done, "Champion-Lanes, Patch", patchOf(patch));
