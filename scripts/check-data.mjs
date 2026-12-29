// Vergleicht frisch gebaute Daten mit dem letzten Commit, bevor sie online gehen: node scripts/check-data.mjs
// Beendet sich mit Fehler, wenn etwas fehlt oder unplausibel ist. Dann bleibt der alte Stand online.
import { execFileSync } from "node:child_process";
import { access, appendFile, readFile } from "node:fs/promises";
const root = new URL("../", import.meta.url).pathname, data = root + "public/data/", files = ["champs", "items", "kits", "meta", "icons", "aram", "arena", "augs", "patch"];
const read = async (f) => JSON.parse(await readFile(`${data}${f}.json`)), last = (f) => { try { return JSON.parse(execFileSync("git", ["show", `HEAD:public/data/${f}.json`], { cwd: root, maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] })); } catch { return null; } };
const now = Object.fromEntries(await Promise.all(files.map(async (f) => [f, await read(f)]))), old = Object.fromEntries(files.map((f) => [f, last(f) || now[f]]));

// before und after: { champs, items, kits, meta, aram, arena, augs, patch }
export function check(before, after) {
  const bad = [], size = (o) => Object.keys(o || {}).length, name = (id) => after.champs[id]?.name || before.champs[id]?.name || id;
  const keeps = (what, a, b, share) => { if (size(b) < size(a) * share) bad.push(`${what}: nur ${size(b)} statt ${size(a)}`); };
  const order = (p) => String(p).split(".").reduce((s, x) => s * 1000 + Number(x), 0), forward = (what, a, b) => { if (!/^\d+\.\d+$/.test(b) || order(b) < order(a)) bad.push(`${what}: Patch ${b || "fehlt"} nach ${a}`); };
  for (const id in before.champs) if (!after.champs[id]) bad.push(`Champion fehlt: ${name(id)}`);
  for (const [id, c] of Object.entries(after.champs)) if (!c.name || !c.op || !(c.range > 0) || !["AP", "AD"].includes(c.dmg) || c.pal?.length !== 3 || after.kits[id]?.s?.length !== 4) bad.push(`Champion unvollständig: ${name(id)}`);
  for (const lane in before.meta.lanes) {
    const l = Object.entries(after.meta.lanes[lane] || {}), n = l.reduce((s, [, c]) => s + c.n, 0), wr = l.reduce((s, [, c]) => s + c.wr * c.n, 0) / n;
    keeps(lane, before.meta.lanes[lane], after.meta.lanes[lane], 0.8);
    // Über alle Champions einer Lane liegt die Winrate immer bei rund 50 %.
    if (!(wr > 48 && wr < 52)) bad.push(`${lane}: Winrate im Schnitt ${wr}`);
    for (const [id, c] of l) if (!(c.wr > 35 && c.wr < 65) || !(c.n > 0) || !c.build?.core?.length || !c.build?.runes?.length || c.build.core.some((i) => !after.items[i])) bad.push(`${lane}, ${name(id)}: Werte oder Build unplausibel`);
  }
  keeps("Items", before.items, after.items, 0.7); keeps("ARAM", before.aram.champs, after.aram.champs, 0.95); keeps("ARAM-Augments", before.aram.augs, after.aram.augs, 0.8);
  keeps("Arena", before.arena.champs, after.arena.champs, 1); keeps("Arena-Augments", before.arena.augs, after.arena.augs, 0.8); keeps("Item-Themen", before.augs.items, after.augs.items, 0.7);
  for (const [id, c] of Object.entries(after.aram.champs)) if (!(c.wr > 30 && c.wr < 70) || !c.aug.length || !c.items.length) bad.push(`ARAM, ${name(id)}: Werte unplausibel`);
  forward("Winrates", before.meta.patch, after.meta.patch); forward("Patch-Änderungen", before.patch.to, after.patch.to);
  return bad;
}
const names = (a, b, get) => Object.keys(b).filter((id) => !a[id]).map((id) => get(b[id]));
export function news(before, after) {
  const out = [];
  for (const [what, a, b, get] of [["Champions", before.champs, after.champs, (c) => c.name], ["Items", before.items, after.items, (i) => i.name], ["ARAM-Augments", before.aram.augs, after.aram.augs, (x) => x[0]], ["Arena-Augments", before.arena.augs, after.arena.augs, (x) => x[0]]]) {
    const plus = names(a, b, get), minus = names(b, a, get);
    if (plus.length) out.push(`${what} neu: ${plus.join(", ")}`);
    if (minus.length) out.push(`${what} entfernt: ${minus.join(", ")}`);
  }
  // Heal, Tankiness und Support-Art sind von Hand gepflegt (build-data.mjs, plan.js, kit-tags.mjs).
  if (names(before.champs, after.champs, (c) => c).length) out.push("Bitte die von Hand gepflegten Listen für neue Champions prüfen.");
  return out;
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const bad = check(old, now), want = [...Object.keys(now.champs).flatMap((id) => [`c/${id}`, `s/${id}`]), ...Object.values(now.meta.lanes).flatMap((l) => Object.values(l).flatMap((c) => [...c.build.start, c.build.boots, ...c.build.core, ...c.build.more].filter(Boolean).map((i) => `i/${i}`))), ...Object.keys({ ...now.aram.augs, ...now.arena.augs }).map((id) => `a/${id}`), ...Object.values(now.icons).map((id) => `r/${id}`)];
  const missing = (await Promise.all([...new Set(want)].map((f) => access(`${root}public/img/${f}.webp`).then(() => null, () => f)))).filter(Boolean);
  if (missing.length > 10) bad.push(`${missing.length} Bilder fehlen: ${missing.slice(0, 10).join(", ")}`);
  const title = `Daten: Patch ${now.patch.to}, Stand ${now.meta.date}`, text = [title, "", ...news(old, now).map((x) => `- ${x}`), ...missing.slice(0, 10).map((x) => `- Bild fehlt: ${x}`), ...bad.map((x) => `- FEHLER: ${x}`)].join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, text + "\n");
  if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `title=${title}\n`);
  if (bad.length) process.exit(1);
}
