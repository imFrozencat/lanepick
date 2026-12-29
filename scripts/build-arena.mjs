// Baut data/arena.json, data/icons.json und die Symbole für Augments, Runes und Summoner Spells. Aufruf über npm run data.
// Quellen: Community Dragon (Spieldateien) und Data Dragon. Riot untersagt Winrates für Augments und Arena-Items,
// deshalb steht hier nur, was zum Kit eines Champions passt.
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import sharp from "sharp";
const root = new URL("../public/", import.meta.url).pathname, load = async (f) => JSON.parse(await readFile(`${root}data/${f}.json`));
const cd = "https://raw.communitydragon.org/latest/", dd = "https://ddragon.leagueoflegends.com/cdn/";
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r; }, json = async (u) => (await get(u)).json();
const [version] = await json("https://ddragon.leagueoflegends.com/api/versions.json");
const [en, de, all, runes, spells, rawItems, champs, items, kits, meta, aram] = await Promise.all([json(cd + "cdragon/arena/en_us.json"), json(cd + "cdragon/arena/de_de.json"),
  json(cd + "plugins/rcp-be-lol-game-data/global/default/v1/cherry-augments.json"), json(`${dd}${version}/data/en_US/runesReforged.json`), json(`${dd}${version}/data/en_US/summoner.json`),
  json(`${dd}${version}/data/en_US/item.json`), load("champs"), load("items"), load("kits"), load("meta"), load("aram")]);
const RARITY = { kBronze: 0, kSilver: 0, kGold: 1, kPrismatic: 2 }, info = new Map(all.map((x) => [x.id, x]));

// Platzhalter wie @Wert*100@ füllen. Ändert sich der Wert je Level, steht das dabei.
const fill = (t, v) => t.replace(/@([\w:.]+)(?:\*(-?[\d.]+))?@/g, (_, k, m) => {
  const a = Object.entries(v).find(([n]) => n.toLowerCase() === k.toLowerCase())?.[1];
  return a && a[0] === a[1] && a[1] === a[2] ? String(Math.round(a[0] * (m || 1) * 100) / 100).replace(".", ",") : "X"; })
  .replace(/%i:[^%]*%/g, "").replace(/<rules>.*?<\/rules>/gs, "").replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\{\{.*?\}\}/g, "").replace(/\s+([.,!)])/g, "$1").replace(/\s+/g, " ").trim();
const deutsch = new Map(de.augments.map((x) => [x.id, x]));
const list = en.augments.filter((x) => x.rarity < 3 && x.name && x.desc);
const augs = Object.fromEntries(list.map((x) => { const d = deutsch.get(x.id) || x; return [x.id, [x.name, d.name, fill(d.desc, x.dataValues), x.rarity]]; }));

// Was ein Augment braucht. Jede Regel: Muster in der englischen Beschreibung, Bedingung am Champion, Begründung.
const RULES = [
  [/ability power|<scaleAP>|magic damage/i, (c) => c.ap, "AP", -3], [/attack damage|<scaleAD>|lethality|armor pen|physical damage/i, (c) => c.ad, "AD", -3],
  [/critical|crit\b/i, (c) => c.crit, "Crit", -3], [/on-hit|attack speed|<attackSpeed>/i, (c) => c.as, "Auto-Attacks", -2],
  [/ability haste|cast(ing)? (an |your )?abilit|abilities (deal|can)|your abilities/i, (c) => !c.crit, "Skills", 0], [/ultimate|\bR\b/, (c) => c.ult, "kurzer R-Cooldown", 0],
  [/heal(s|ing)?\b|omnivamp|life ?steal/i, (c) => c.heal, "Heal", 0], [/shield/i, (c) => c.shield, "Shields", 0],
  [/dash|blink|leap/i, (c) => c.dash, "Dashes", -2], [/immobili|stun|root|crowd control|knock/i, (c) => c.cc, "CC", -1], [/slow/i, (c) => c.slow, "Slows", 0],
  [/max(imum)? health|bonus health|armor and magic resist|<scaleHealth>|<scaleArmor>|<scaleMR>/i, (c) => c.tank, "Tankiness", -1], [/burn/i, (c) => c.dps && c.ap, "Burn", 0],
  [/melee/i, (c) => !c.rng, "Melee", -4], [/ranged/i, (c) => c.rng, "Range", -4], [/ally|allies/i, (c) => c.support, "Support für den Partner", 0], [/invisib|stealth/i, (c) => c.stealth, "Stealth", 0], [/mana\b/i, (c) => c.ap && !c.tank, "Mana", 0],
];
// ARAM-Augments liegen nur auf Deutsch vor, dafür dieselben Themen mit deutschen Mustern.
const GERMAN = [["AP", /Fähigkeitsstärke|magische[nr]? Schaden/i], ["AD", /Angriffsschaden|normale[nr]? Schaden|Tödlichkeit|Rüstungsdurchdringung/i], ["Crit", /kritisch/i], ["Auto-Attacks", /Angriffstempo|Treffereffekt|\bAngriffe?n?\b/i], ["Skills", /Fähigkeitstempo|Fähigkeiten|Fähigkeitsschaden|mit (der|einer) Fähigkeit/i],
  ["kurzer R-Cooldown", /ultimative/i], ["Heal", /\bheil(t|en|st|ung)|Heilung|Omnivampir|Lebensraub/i], ["Shields", /Schild/i], ["Dashes", /Sprint-|Sprung|springst|Blinzeln|Teleport/i], ["CC", /bewegungsunfähig|betäub|festhalten|hochgeschleudert|zurückgestoßen|Massenkontrolle|\bfesselt/i], ["Slows", /verlangsam/i],
  ["Tankiness", /maximale[sn]? Leben|zusätzliches Leben|Rüstung und Magieresistenz|Rüstung, Magieresistenz/i], ["Burn", /Verbrennung|verbrenn/i], ["Melee", /Nahkämpf/i], ["Range", /Fernkämpf/i], ["Support für den Partner", /Verbündete/i], ["Stealth", /Tarnung|unsichtbar|getarnt/i], ["Mana", /\bMana/i]];
const has = (kit, t) => kit.s.some((s) => s[2]?.includes(t));
const main = (id) => Object.entries(meta.lanes).map(([, l]) => l[id]).filter(Boolean).sort((a, b) => b.n - a.n)[0];
const tagsOf = (ids) => ids.flatMap((i) => rawItems.data[i]?.tags || []), count = (a, t) => a.filter((x) => x === t).length;
const byName = new Map(Object.entries(rawItems.data).filter(([, i]) => i.maps["30"] && i.gold.purchasable).map(([id, i]) => [i.name.replace(/<[^>]*>/g, ""), id]));
// Items, die es nur in Arena gibt, bekommen eine eigene Kennzeichnung (ar), damit sie auf der Kluft nie vorgeschlagen werden.
const special = Object.entries(rawItems.data).filter(([id, i]) => id.startsWith("44") && i.maps["30"] && i.gold.purchasable && i.gold.total >= 2500);
for (const id in items) if (items[id].ar) delete items[id];

const out = {}, need = new Set(), fits = {};
for (const [id, c] of Object.entries(champs)) {
  const kit = kits[id], b = main(id)?.build, tags = tagsOf([...(b?.core || []), ...(b?.more || [])]), cool = Number(String(kit.s[3]?.[1]).split("/")[0]);
  const p = { ap: c.dmg === "AP", ad: c.dmg === "AD", crit: count(tags, "CriticalStrike") >= 2, as: count(tags, "AttackSpeed") >= 2 || c.tags[0] === "Marksman", heal: c.heal || has(kit, "Heal"), shield: has(kit, "Shield"), dash: has(kit, "Mobility"), cc: has(kit, "CC"), slow: has(kit, "Slow"),
    tank: c.front || c.tags[0] === "Tank", dps: true, rng: c.rng, support: c.tags[0] === "Support", stealth: has(kit, "Stealth"), ult: cool > 0 && cool <= 100 };
  fits[id] = [...new Set(RULES.filter(([, ok]) => ok(p)).map(([, , label]) => label))];
  const scored = list.map((x) => {
    const text = `${x.name} ${x.desc} ${x.tooltip || ""}`, why = [];
    let s = x.rarity * 0.01;
    for (const [re, ok, label, miss] of RULES) if (re.test(text)) { if (ok(p)) { s += 2; why.push(label); } else s += miss; }
    return { id: x.id, s, why, r: x.rarity };
  }).filter((x) => x.s >= 2 && x.why.length);
  const aug = [0, 1, 2].flatMap((r) => scored.filter((x) => x.r === r).sort((a, b) => b.s - a.s).slice(0, 8)).map((x) => [x.id, x.why.slice(0, 3).join(", ")]);
  const usual = [...(b?.core || []), ...(b?.more || [])].filter((i) => items[i] && byName.has(items[i].name));
  const fit = special.map(([i, x]) => { const t = x.tags || []; let s = 0;
    s += t.includes("SpellDamage") ? (p.ap && !p.tank ? 3 : p.ap ? 0 : -4) : 0; s += t.includes("Damage") ? (p.ad && !p.tank ? 3 : p.ad ? 0 : -4) : 0; s += t.includes("CriticalStrike") ? (p.crit ? 3 : -4) : 0; s += t.includes("AttackSpeed") ? (p.as ? 2 : -2) : 0;
    s += t.some((k) => ["Armor", "SpellBlock", "MagicResist", "Health"].includes(k)) ? (p.tank ? 3 : -0.5) : 0; s += t.includes("AbilityHaste") && !p.crit ? 1 : 0; return [i, s]; }).filter(([, s]) => s >= 3).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([i]) => Number(i));
  fit.forEach((i) => need.add(i));
  out[id] = { aug, items: [...new Set(usual)], special: fit };
}
for (const i of need) items[i] = { name: rawItems.data[i].name.replace(/<[^>]*>/g, ""), gold: rawItems.data[i].gold.total, ar: 1 };
for (const [id, a] of Object.entries(aram.augs)) a[3] = RARITY[info.get(Number(id))?.rarity] ?? 0;

const tagged = Object.fromEntries(Object.entries(aram.augs).map(([id, a]) => [id, GERMAN.filter(([, re]) => re.test(`${a[1]} ${a[2]}`)).map(([l]) => l)]));
for (const x of list) tagged[x.id] = RULES.filter(([re]) => re.test(`${x.name} ${x.desc} ${x.tooltip || ""}`)).map(([, , l]) => l);
await writeFile(root + "data/augs.json", JSON.stringify({ augs: tagged, champs: fits }) + "\n");

const icons = {}, pics = [];
for (const st of runes) { icons[st.name] = st.id; pics.push([st.id, st.icon]); for (const r of st.slots.flatMap((s) => s.runes)) { icons[r.name] = r.id; pics.push([r.id, r.icon]); } }
const sums = Object.values(spells.data).filter((s) => s.modes.includes("CLASSIC") || s.modes.includes("ARAM"));
for (const s of sums) icons[s.name] ??= Number(s.key);

for (const d of ["img/a", "img/r", "img/i"]) await mkdir(root + d, { recursive: true });
const save = async (url, file, size) => { try { await access(file); } catch { try { await sharp(Buffer.from(await (await get(url)).arrayBuffer())).resize(size).webp({ quality: 80 }).toFile(file); } catch (e) { console.log("kein Bild:", file.split("/img/")[1], e.message); } } };
const asset = (p) => cd + "plugins/rcp-be-lol-game-data/global/default/" + p.toLowerCase().replace("/lol-game-data/assets/", "");
const jobs = [...new Set([...Object.keys(augs), ...Object.keys(aram.augs)])].map((id) => [info.get(Number(id)) ? asset(info.get(Number(id)).augmentLargeIconPath) : "", `a/${id}`, 96])
  .concat(pics.map(([id, p]) => [dd + "img/" + p, `r/${id}`, 72]), sums.map((s) => [`${dd}${version}/img/spell/${s.id}.png`, `r/${s.key}`, 64]), [...need].map((i) => [`${dd}${version}/img/item/${i}.png`, `i/${i}`, 64]));
const n = jobs.length;
await Promise.all(Array.from({ length: 12 }, async () => { while (jobs.length) { const [u, f, s] = jobs.shift(); await save(u, `${root}img/${f}.webp`, s); } }));

const date = new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }), lines = (o) => "{\n" + Object.entries(o).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n") + "\n}";
await writeFile(root + "data/arena.json", `{"date":"${date}","augs":${lines(augs)},"champs":${lines(out)}}\n`);
await writeFile(root + "data/items.json", lines(items) + "\n");
await writeFile(root + "data/icons.json", JSON.stringify(icons) + "\n");
await writeFile(root + "data/aram.json", JSON.stringify(aram).replace(/("\d+":[[{])/g, "\n$1") + "\n");
console.log("Arena:", list.length, "Augments,", n, "Symbole");
