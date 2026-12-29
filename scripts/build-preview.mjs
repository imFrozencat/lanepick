// Statische Vorschau ohne Server: node scripts/build-preview.mjs <Zielordner>
import { cp, mkdir, readFile, writeFile, access, readdir } from "node:fs/promises";
import sharp from "sharp";
const root = new URL("../public/", import.meta.url).pathname, out = process.argv[2] + "/";
await mkdir(out + "img", { recursive: true });
for (const f of ["app.js", "score.js", "items.js", "plan.js", "laning.js", "jungle.js", "quiz.js", "notes.js", "augs.js", "coach.js", "compare.js", "live.js", "look.js", "icon.svg", "style.css", "data", "fonts"]) await cp(root + f, out + f, { recursive: true });
await writeFile(out + "index.html", (await readFile(root + "index.html", "utf8")).replace(/<link rel="(manifest|apple-touch-icon)".*\n/g, "").replace('<html lang="de">', '<html lang="de" data-sheets>'));
const keys = async (f) => Object.keys(JSON.parse(await readFile(`${root}data/${f}.json`)));
async function sheet(ids, dir, file, cols, rows, w, h) {
  const parts = [];
  for (const [n, id] of ids.entries()) {
    const src = `${root}img/${dir}/${id}.webp`;
    if (await access(src).then(() => 1, () => 0)) parts.push({ input: await sharp(src).resize(w, h, { fit: "cover" }).toBuffer(), left: (n % cols) * w, top: Math.floor(n / cols) * h });
  }
  await sharp({ create: { width: cols * w, height: rows * h, channels: 3, background: "#18141f" } }).composite(parts).webp({ quality: 76 }).toFile(out + "img/" + file);
}
// Reihenfolge der Symbole im Sammelbild für Augments (a) und Runes (r)
const order = Object.fromEntries(await Promise.all(["a", "r"].map(async (d) => [d, (await readdir(`${root}img/${d}`)).map((f) => f.split(".")[0])])));
await writeFile(out + "data/icons.json", JSON.stringify({ ...JSON.parse(await readFile(root + "data/icons.json")), order }));
const c = await keys("champs"), i = await keys("items");
if (Math.max(c.length, i.length, order.r.length) > 400 || order.a.length > 500) throw new Error("Sammelbild zu klein");
await Promise.all([sheet(c, "c", "c.webp", 20, 20, 96, 96), sheet(i, "i", "i.webp", 20, 20, 64, 64), sheet(order.a, "a", "a.webp", 20, 25, 80, 80), sheet(order.r, "r", "r.webp", 20, 20, 56, 56),
  ...Array.from({ length: Math.ceil(c.length / 30) }, (_, n) => sheet(c.slice(n * 30, n * 30 + 30), "s", `s${n}.webp`, 6, 5, 640, 360))]);
