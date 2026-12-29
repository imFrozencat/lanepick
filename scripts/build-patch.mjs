// Baut data/patch.json: Was hat sich je Champion seit dem letzten Patch geändert? Aufruf über npm run data.
// Quellen: Data Dragon (Grundwerte) und die Spieldateien von Community Dragon (Skillwerte).
import { writeFile, readFile } from "node:fs/promises";
import { patchOf } from "../src/riot.js";

const root = new URL("../public/data/", import.meta.url).pathname, dd = "https://ddragon.leagueoflegends.com", cd = "https://raw.communitydragon.org";
const json = async (u) => { for (let i = 0; ; i++) try { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return await r.json(); } catch (e) { if (i > 2) throw e; } };
const champs = JSON.parse(await readFile(root + "champs.json"));
const versions = await json(dd + "/api/versions.json"), now = versions[0], short = (v) => v.split(".").slice(0, 2).join("."), old = versions.find((v) => short(v) !== short(now));
const [a, b] = await Promise.all([old, now].map(async (v) => (await json(`${dd}/cdn/${v}/data/en_US/championFull.json`)).data));

const STAT = { hp: "HP", hpperlevel: "HP pro Level", mp: "Mana", mpperlevel: "Mana pro Level", movespeed: "Movement Speed", armor: "Armor", armorperlevel: "Armor pro Level", spellblock: "Magic Resist", spellblockperlevel: "Magic Resist pro Level",
  attackrange: "Range", hpregen: "HP-Regeneration", hpregenperlevel: "HP-Regeneration pro Level", mpregen: "Mana-Regeneration", mpregenperlevel: "Mana-Regeneration pro Level", attackdamage: "Attack Damage", attackdamageperlevel: "Attack Damage pro Level", attackspeed: "Attack Speed", attackspeedperlevel: "Attack Speed pro Level" };
const num = (x) => String(Math.round(x * 1000) / 1000).replace(".", ","), list = (v) => (v.every((x) => x === v[0]) ? num(v[0]) : v.map(num).join("/"));
// Namen aus den Spieldateien lesbar machen: "QBaseDamage" -> "Base Damage". Nur Werte, die sich eindeutig lesen lassen.
const title = (n) => n.replace(/^(Q|W|E|R|P)(?=[A-Z])/, "").replace(/([a-z\d])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/_/g, " ").replace(/\bAo E\s?/g, "AoE ").replace(/\bA(P|D) Ratio Ratio/, "A$1 Ratio").trim();
const USEFUL = /damage|heal|shield|ratio|slow|stun|root|charm|duration|movespeed|movement|cooldown|attackspeed|resist|armor|range|cost/i, SKIP = /tooltip|vfx|anim|minion|monster|jungle|turret|tower|aram|cherry|arena|urf|swarm|doom|bot|dev|debug|cap$|missile|delay|window|leash|buffer|unused|display/i;
const flip = (n) => /cooldown|cost/i.test(n) && !/refund|reduc|restore/i.test(n), clear = (n) => !/self|windup|reduc|refund|taken|amp/i.test(n);

const GROW = [["damagePerLevelModifiable", "Attack Damage pro Level"], ["hpPerLevelModifiable", "HP pro Level"], ["armorPerLevelModifiable", "Armor pro Level"]];
function skills(bin) {
  const rec = Object.values(bin).find((x) => x?.__type === "CharacterRecord" && x.spellNames), out = {};
  if (!rec) return out;
  const dir = rec.spellNames.slice(0, 4).map((s) => s.split("/")[0].toLowerCase());
  for (const [path, x] of Object.entries(bin)) {
    const seg = path.toLowerCase().split("/"), i = dir.findIndex((d) => seg.includes(d));
    if (i < 0 || !x?.mSpell) continue;
    const n = i === 3 ? 3 : 5, key = "QWER"[i];
    for (const v of x.mSpell.DataValues || []) if (v.values && USEFUL.test(v.name) && !SKIP.test(v.name)) out[`${key}|${v.name}`] ??= v.values.slice(1, n + 1);
    // Skalierungen stehen als feste Faktoren in den Formeln.
    for (const [name, calc] of Object.entries(x.mSpell.mSpellCalculations || {})) if (/damage|heal|shield/i.test(name) && !SKIP.test(name))
      (calc.mFormulaParts || []).forEach((f, j) => { if (f.__type === "StatByCoefficientCalculationPart" && f.mCoefficient) { const st = f.mStat ? (f.mStat === 2 ? "AD" : "") : "AP"; if (st) out[`${key}|${name} ${st} Ratio#${j}`] ??= [f.mCoefficient]; } });
  }
  const deep = (v) => (typeof v === "number" ? v : v?.baseValue ?? v?.BaseValue);
  for (const [f, n] of GROW) if (deep(rec[f]) != null) out[`|${n}`] = [deep(rec[f])];
  return out;
}
const res = {}, add = (id, text, dir) => (res[id] ??= []).push([text, dir]), miss = [];
for (const c of Object.values(b)) {
  const id = Number(c.key), o = a[c.id];
  if (!champs[id] || !o) continue;
  for (const [k, n] of Object.entries(STAT)) if (o.stats[k] !== c.stats[k]) add(id, `${n}: ${num(o.stats[k])} → ${num(c.stats[k])}`, c.stats[k] > o.stats[k] ? 1 : -1);
  c.spells.forEach((s, i) => { for (const [f, n] of [["cooldown", "Cooldown"], ["cost", "Kosten"]]) { const x = o.spells[i]?.[f], y = s[f]; if (x && y && String(x) !== String(y)) { const d = y.reduce((t, v, j) => t + v - (x[j] ?? v), 0); add(id, `${"QWER"[i]} ${n}: ${list(x)} → ${list(y)}`, d < 0 ? 1 : d > 0 ? -1 : 0); } } });
}
const queue = Object.values(b).filter((c) => champs[Number(c.key)] && a[c.id]);
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let c; (c = queue.shift()); ) {
    const id = Number(c.key), n = c.id.toLowerCase();
    try {
      const [x, y] = (await Promise.all([old, now].map((v) => json(`${cd}/${short(v)}/game/data/characters/${n}/${n}.bin.json`)))).map(skills);
      if (!Object.keys(y).length) miss.push(c.id);
      for (const k in y) if (x[k] && x[k].length === y[k].length && x[k].some((v, i) => Math.abs(v - y[k][i]) > 1e-4)) {
        const [key, raw] = k.split("|"), d = y[k].reduce((t, v, i) => t + v - x[k][i], 0);
        if (/^cooldown$|^cost$/i.test(raw) || (!key && res[id]?.some(([t]) => t.startsWith(raw + ":")))) continue;
        // Abgeleitete Zeilen (Maximum, Evolve) wiederholen nur die eigentliche Änderung.
        if (/max|evolved|\bNL\b/i.test(title(raw)) && Object.keys(y).some((z) => z !== k && z.startsWith(key + "|") && !/max|evolved|NL$/i.test(z) && x[z] && String(x[z]) !== String(y[z]))) continue;
        add(id, `${key ? key + " " : ""}${title(raw.replace(/#\d+$/, ""))}: ${list(x[k])} → ${list(y[k])}`, !clear(raw) || !d ? 0 : (d > 0) !== flip(raw) ? 1 : -1);
      }
    } catch (e) { miss.push(c.id + " " + e.message.slice(0, 40)); }
  }
}));
if (miss.length > Object.keys(b).length * 0.2) throw new Error(`Community Dragon unvollständig: ${miss.length} Champions ohne Skilldaten. Nichts geändert.`);
const order = Object.fromEntries(Object.entries(res).map(([id, l]) => [id, l.slice(0, 12)]));
await writeFile(root + "patch.json", JSON.stringify({ from: patchOf(old), to: patchOf(now), champs: order }));
console.log(`Patch ${patchOf(old)} → ${patchOf(now)}: ${Object.keys(res).length} Champions geändert, ohne Skilldaten:`, miss.join(", ") || "keine");
