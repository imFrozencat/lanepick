// Baut public/data/aram.json: ARAM-Winrates, Builds und Augments je Champion von OP.GG. Aufruf über npm run data.
import { readFile, writeFile } from "node:fs/promises";
import { opgg, decode } from "../src/opgg.js";
const root = new URL("../public/data/", import.meta.url).pathname;
const champs = JSON.parse(await readFile(root + "champs.json")), items = JSON.parse(await readFile(root + "items.json"));
// Beschreibungen enthalten Formatierung und leere Platzhalter für Werte, die erst im Spiel feststehen.
const plain = (s) => s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\?-mal/g, "mehrmals").replace(/„\?“/g, "der Fähigkeit").replace(/\?-/g, "").replace(/(^|\s)\?(?=[\s!.,)]|$)/g, "").replace(/\s+([.,!)])/g, "$1").replace(/\s+/g, " ").trim();
const augs = {}, out = {}, queue = Object.keys(champs).map(Number), set = "{ids[],play,win}";
async function load(id) {
  const [a, e, c] = await Promise.all([
    opgg("lol_list_aram_augments", { champion_id: id, lang: "de_DE", desired_output_fields: ["data.augments[].{desc,id,name,performance,popular,tier}"] }),
    opgg("lol_list_aram_augments", { champion_id: id, lang: "en_US", desired_output_fields: ["data.augments[].{id,name}"] }),
    opgg("lol_get_champion_analysis", { champion: champs[id].op, game_mode: "aram", position: "mid", lang: "en_US", desired_output_fields: ["data.summary.average_stats.{play,rank,win_rate}",
      `data.boots.${set}`, `data.core_items.${set}`, `data.fourth_items[].${set}`, `data.fifth_items[].${set}`, "data.runes.{primary_rune_names[],secondary_rune_names[]}", "data.skill_masteries.ids[]"] })]);
  const d = decode(c).data, s = d.summary.average_stats, core = [...new Set(d.core_items?.ids || [])];
  // Stufe 5 hat kaum Spiele, die Wertungen dort sind Zufall.
  const list = decode(a).data.augments.filter((x) => x.name && x.tier < 5).sort((x, y) => y.performance - x.performance);
  // Englischer Name, deutscher Client-Name, deutsche Beschreibung
  const english = new Map(decode(e).data.augments.map((x) => [x.id, x.name]));
  for (const x of list) augs[x.id] = [english.get(x.id) || x.name, x.name, plain(x.desc)];
  out[id] = { wr: +(s.win_rate * 100).toFixed(1), n: s.play, rank: s.rank, aug: list.map((x) => [x.id, Math.round(x.performance)]),
    items: [...new Set([...core, d.boots?.ids?.[0], ...[...(d.fourth_items || []), ...(d.fifth_items || [])].map((x) => x.ids[0])])].filter((i) => items[i]).slice(0, 7),
    runes: [...(d.runes?.primary_rune_names || []), ...(d.runes?.secondary_rune_names || [])], skills: (d.skill_masteries?.ids || []).join(", ") };
}
await Promise.all(Array.from({ length: 10 }, async () => { while (queue.length) { const id = queue.shift();
  for (let turn = 0; turn < 3; turn++) try { await load(id); break; } catch (e) { if (turn === 2) console.log("übersprungen:", champs[id].name, e.message); else await new Promise((r) => setTimeout(r, 1500)); } } }));
const date = new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
await writeFile(root + "aram.json", JSON.stringify({ date, augs, champs: out }).replace(/("\d+":[[{])/g, "\n$1") + "\n");
console.log("ARAM:", Object.keys(out).length, "Champions,", Object.keys(augs).length, "Augments");
