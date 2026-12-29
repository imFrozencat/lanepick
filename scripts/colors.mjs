// Leitet aus jedem Champion-Bild drei Farbtöne ab: Akzent, linke und rechte Glasfarbe. Aufruf über npm run data.
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
const root = new URL("../public/", import.meta.url).pathname;
// Von Hand abgestimmt, siehe Entwurf.
const FIXED = { 711: ["#8ff0e0", "#126068", "#962274"], 238: ["#ffb3a6", "#4a141c", "#781c22"], 222: ["#ffb0dc", "#1e5496", "#a8246e"], 33: ["#ffd98a", "#2c4a28", "#7a4c1a"],
  103: ["#a9c6ff", "#1a348c", "#821830"], 84: ["#a8e6b8", "#1e4832", "#6e243a"], 412: ["#8af0c0", "#0a5446", "#14323c"], 54: ["#ffc09a", "#60321e", "#462832"] };
const hex = (h, s, l) => "#" + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); }).join("");
const gap = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
async function tones(file) {
  const px = await sharp(file).resize(64, 36, { fit: "fill" }).removeAlpha().raw().toBuffer(), bins = Array(24).fill(0);
  let sat = 0;
  for (let i = 0; i < px.length; i += 3) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]].map((v) => v / 255), hi = Math.max(r, g, b), c = hi - Math.min(r, g, b);
    if (c < 0.06) continue;
    const h = 60 * (hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4);
    bins[Math.floor(h / 15) % 24] += c; sat += c;
  }
  const top = (ok) => bins.map((v, i) => [v + (bins[(i + 1) % 24] + bins[(i + 23) % 24]) / 2, i * 15 + 7]).filter(([, h]) => ok(h)).sort((a, b) => b[0] - a[0])[0];
  const one = top(() => true)[1], [v, far] = top((h) => gap(h, one) >= 45);
  const two = v > sat * 0.06 ? far : (one + 35) % 360, s = Math.min(0.6, 0.25 + sat / (px.length / 3) * 2);
  return [hex(one, 0.85, 0.8), hex(one, s, 0.22), hex(two, s, 0.27)];
}
const champs = JSON.parse(await readFile(root + "data/champs.json"));
await Promise.all(Object.keys(champs).map(async (id) => { champs[id].pal = FIXED[id] || await tones(`${root}img/s/${id}.webp`).catch(() => FIXED[33]); }));
await writeFile(root + "data/champs.json", "{\n" + Object.entries(champs).map(([k, v]) => `"${k}":${JSON.stringify(v)}`).join(",\n") + "\n}\n");
console.log("Farben für", Object.keys(champs).length, "Champions");
