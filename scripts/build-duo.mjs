// Ergänzt data/meta.json um die Winrates von ADC und Support als Duo (OP.GG). Aufruf über npm run data.
import { readFile, writeFile } from "node:fs/promises";
import { duos } from "../src/opgg.js";
const root = new URL("../public/data/", import.meta.url).pathname, load = async (f) => JSON.parse(await readFile(root + f));
const [meta, champs] = await Promise.all([load("meta.json"), load("champs.json")]);
const jobs = ["BOTTOM", "UTILITY"].flatMap((lane) => Object.keys(meta.lanes[lane]).map((id) => [lane, id]));
const total = jobs.length;
let done = 0;
await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) { const [lane, id] = jobs.shift();
  for (let turn = 0; turn < 3; turn++) try { meta.lanes[lane][id].duo = await duos(lane, champs[id].op); done++; break; } catch (e) { if (turn === 2) console.log("Duo nicht aufgefrischt:", lane, champs[id].name, e.message); } } }));
if (done < total * 0.9) throw new Error(`OP.GG antwortet nicht zuverlässig: nur ${done} von ${total} Duos. Nichts geändert.`);
await writeFile(root + "meta.json", JSON.stringify(meta).replace(/("\d+":\{"wr")/g, "\n$1") + "\n");
console.log("Duos für", done, "Champions");
