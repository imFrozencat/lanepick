// Hintergrund und Farbtöne: automatisch nach eigenen Spielen oder fest gewählt. Rammus ist der Standard.
import { summary } from "./score.js";
export const RAMMUS = 33, MIN_GAMES = 10;
export const LOOK = { b: "auto", bc: RAMMUS, f: "auto", fc: RAMMUS, blur: 6 };
// Beste Winrate zählt erst ab MIN_GAMES Spielen, sonst bestimmt ein einzelner Sieg das Bild.
export function autoLook(games) {
  const all = summary(games, "champ"), most = [...all].sort((a, b) => b.n - a.n)[0];
  const best = all.filter((r) => r.n >= MIN_GAMES).sort((a, b) => b.w / b.n - a.w / a.n || b.n - a.n)[0];
  return { bg: best?.id ?? null, tone: most?.id ?? null };
}
export function resolve(look, auto) {
  const bg = look.b === "own" ? look.bc : look.b === "rammus" ? RAMMUS : auto?.bg ?? RAMMUS;
  return { bg, tone: look.f === "own" ? look.fc : look.f === "bg" ? bg : auto?.tone ?? RAMMUS };
}

// Der Gegner ist rot. Ist deine eigene Farbe selbst rötlich, bekommt er das Gegenstück Blau, damit man beide nie verwechselt.
export function foeColor(acc) {
  const [r, g, b] = acc.match(/[\da-f]{2}/gi).map((x) => parseInt(x, 16)), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const hue = !d ? 180 : max === r ? (((g - b) / d) * 60 + 360) % 360 : max === g ? ((b - r) / d) * 60 + 120 : ((r - g) / d) * 60 + 240;
  return d > 40 && (hue < 25 || hue > 335) ? "#58c7ff" : "#ff5a5f";
}
