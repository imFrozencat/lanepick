// Baut public/data/aram.json: ARAM-Winrates, Builds und Augments je Champion von OP.GG. Aufruf über npm run data.
import { readFile, writeFile } from "node:fs/promises";
import { opgg, decode, aramStats } from "../src/opgg.js";
const root = new URL("../public/data/", import.meta.url).pathname;
const champs = JSON.parse(await readFile(root + "champs.json")), items = JSON.parse(await readFile(root + "items.json"));
// Beschreibungen enthalten Formatierung und leere Platzhalter für Werte, die erst im Spiel feststehen.
const plain = (s) => s.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").replace(/\?-mal/g, "mehrmals").replace(/„\?“/g, "der Fähigkeit").replace(/\?-/g, "").replace(/(^|\s)\?(?=[\s!.,)]|$)/g, "").replace(/\s+([.,!)])/g, "$1").replace(/\s+/g, " ").trim();
const augs = {}, out = {}, queue = Object.keys(champs).map(Number);
async function load(id) {
  const [{ list, row }, e] = await Promise.all([aramStats(id, champs[id].op), opgg("lol_list_aram_augments", { champion_id: id, lang: "en_US", desired_output_fields: ["data.augments[].{id,name}"] })]);
  // Englischer Name, deutscher Client-Name, deutsche Beschreibung
  const english = new Map(decode(e).data.augments.map((x) => [x.id, x.name]));
  for (const x of list) augs[x.id] = [english.get(x.id) || x.name, x.name, plain(x.desc)];
  out[id] = { ...row, items: row.items.filter((i) => items[i]).slice(0, 7) };
}
await Promise.all(Array.from({ length: 10 }, async () => { while (queue.length) { const id = queue.shift();
  for (let turn = 0; turn < 3; turn++) try { await load(id); break; } catch (e) { if (turn === 2) console.log("übersprungen:", champs[id].name, e.message); else await new Promise((r) => setTimeout(r, 1500)); } } }));
const date = new Date().toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });
await writeFile(root + "aram.json", JSON.stringify({ date, augs, champs: out }).replace(/("\d+":[[{])/g, "\n$1") + "\n");
console.log("ARAM:", Object.keys(out).length, "Champions,", Object.keys(augs).length, "Augments");
