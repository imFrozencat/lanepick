// Bewertung der Picks. Läuft im Browser und in den Tests.
// Alle Winrates sind Prozentwerte. Kleine Stichproben werden zur Erwartung hin geglättet:
// 3 Siege aus 3 Spielen sind kein 100-%-Pick.

export const LANES = [["TOP", "Top"], ["JUNGLE", "Jungle"], ["MIDDLE", "Mid"], ["BOTTOM", "Bot"], ["UTILITY", "Support"]];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (wins, n, prior, k) => (100 * wins + prior * k) / (n + k);

export function tally(rows) {
  const n = rows.length, w = rows.reduce((s, g) => s + g.win, 0);
  return { n, w, wr: n ? (100 * w) / n : null };
}

// Mitgelieferte Statistik; frischere Zeilen vom Server ersetzen sie.
// prev = [Patch, Winrate, Games] aus dem Patch davor, sobald es einen Vergleich gibt.
export function mergeMeta(base, live) {
  const lanes = {}, fresh = {}, patch = {};
  for (const r of live?.rows || []) ((fresh[r.lane] ??= {})[r.champ] = r.data), (patch[r.lane + r.champ] = r.patch);
  const before = (lane, id) => { const h = live?.prev?.[lane + id], b = base?.lanes?.[lane]?.[id], now = patch[lane + id]; return h && h[0] < now ? h : b && now && base.patch < now ? [base.patch, b.wr, b.n] : undefined; };
  for (const [lane] of LANES) {
    lanes[lane] = {};
    for (const [id, c] of Object.entries({ ...base?.lanes?.[lane], ...fresh[lane] })) {
      const vs = {};
      for (const [e, [wr, n]] of Object.entries(c.vs || {})) vs[e] = { n, w: (wr * n) / 100 };
      lanes[lane][id] = { n: c.n, w: (c.wr * c.n) / 100, vs, build: { ...base?.lanes?.[lane]?.[id]?.build, ...c.build }, len: c.len, prev: before(lane, id), duo: c.duo || base?.lanes?.[lane]?.[id]?.duo };
    }
  }
  return lanes;
}

export const laneWr = (lanes, lane, champ) => {
  const c = lanes[lane]?.[champ];
  return smooth(c?.w || 0, c?.n || 0, 50, 200);
};

export function matchup(lanes, lane, champ, enemy) {
  const own = laneWr(lanes, lane, champ);
  if (!enemy) return { wr: own, n: lanes[lane]?.[champ]?.n || 0, raw: null };
  const v = lanes[lane]?.[champ]?.vs[enemy] || { n: 0, w: 0 };
  const expected = clamp(50 + (own - 50) - (laneWr(lanes, lane, enemy) - 50), 40, 60);
  return { wr: smooth(v.w, v.n, expected, 150), n: v.n, raw: v.n ? (100 * v.w) / v.n : null };
}

export function teamFit(c, allies) {
  if (!c || allies.length < 2) return { points: 0, notes: [] };
  const notes = [];
  let points = 0;
  const ap = allies.filter((a) => a.dmg === "AP").length, ad = allies.filter((a) => a.dmg === "AD").length;
  if (c.dmg === "AP" && ad >= 2 && ap === 0) { points += 1; notes.push("bringt den fehlenden magischen Schaden"); }
  if (c.dmg === "AD" && ap >= 2 && ad === 0) { points += 1; notes.push("bringt den fehlenden physischen Schaden"); }
  if (c.dmg === "AD" && ad >= 3 && ap === 0) { points -= 1; notes.push("euer Team hätte fast nur physischen Schaden"); }
  if (c.dmg === "AP" && ap >= 3 && ad === 0) { points -= 1; notes.push("euer Team hätte fast nur magischen Schaden"); }
  if (c.front && !allies.some((a) => a.front)) { points += 1; notes.push("gibt euch eine Frontline"); }
  return { points, notes };
}

// Wie gut passen ADC und Support zusammen? Echte Winrate des Duos gegen das, was beide einzeln erwarten lassen.
const PARTNER = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" };
export function duo(lanes, lane, champ, mate) {
  const other = PARTNER[lane];
  if (!other || !mate) return { points: 0, n: 0, raw: null };
  const [raw, n] = lanes[lane]?.[champ]?.duo?.[mate] || lanes[other]?.[mate]?.duo?.[champ] || [null, 0];
  const expected = 50 + (laneWr(lanes, lane, champ) - 50) + (laneWr(lanes, other, mate) - 50);
  return { points: n ? clamp(smooth((raw * n) / 100, n, expected, 500) - expected, -4, 4) : 0, n, raw };
}

// Was hat das Team schon, was fehlt? Einschätzung nach Champion-Kit, erst ab zwei bekannten Champions.
export function teamNeeds(ids, champs, kits) {
  const t = ids.filter((id) => champs[id]), has = (id, tag) => kits[id]?.s.some((s) => s[2]?.includes(tag));
  if (t.length < 2) return [];
  const is = { ap: (id) => champs[id].dmg === "AP" && !champs[id].front && champs[id].tags[0] !== "Support", ad: (id) => champs[id].dmg === "AD", front: (id) => Boolean(champs[id].front), cc: (id) => has(id, "CC"),
    engage: (id) => has(id, "CC") && (champs[id].front || champs[id].tags.includes("Tank") || (has(id, "Mobility") && !champs[id].rng)), peel: (id) => champs[id].tags[0] === "Support" && (has(id, "Shield") || has(id, "Heal")) };
  return [["ap", "Magic Damage", 1], ["ad", "Physical Damage", 1], ["front", "Frontline", 1], ["engage", "Engage", 1], ["cc", "CC", 2], ["peel", "Heal oder Shield", 1]]
    .map(([key, label, min]) => ({ key, label, ok: t.filter(is[key]).length >= min, by: t.filter(is[key]), fits: is[key], soft: key === "peel" }));
}

// Ergebnis: geschätzte Winrate für dich in diesem Matchup, mit den Einzelteilen zum Nachvollziehen.
export function estimate({ lanes, lane, champ, enemy, games = [], pool = [], allies = [], champs, mate = null }) {
  const pair = duo(lanes, lane, champ, mate);
  const meta = matchup(lanes, lane, champ, enemy);
  const laneGames = games.filter((g) => g.lane === lane);
  const onChamp = tally(laneGames.filter((g) => g.champ === champ));
  const direct = tally(laneGames.filter((g) => g.champ === champ && g.enemy === enemy));
  // Spiele in genau diesem Matchup zählen nur dort, sonst gingen dieselben Siege doppelt ein.
  const rest = { n: onChamp.n - direct.n, w: onChamp.w - direct.w };
  const form = clamp(smooth(rest.w, rest.n, 50, 40) - 50, -8, 8);
  const vs = clamp(smooth(direct.w, direct.n, 50 + form, 50) - (50 + form), -8, 8);
  // Ungewohnte Champions kosten erfahrungsgemäß Prozente. Greift nur, wenn wir etwas über dich wissen.
  const known = games.length > 0 || pool.length > 0;
  const practice = !known || pool.includes(champ) ? 0 : -4 * Math.exp(-onChamp.n / 6);
  const fit = teamFit(champs?.[champ], allies.map((a) => champs?.[a]).filter(Boolean));
  const wr = clamp(meta.wr + form + vs + practice + fit.points + pair.points, 25, 75);
  return {
    champ, wr, meta, onChamp, direct, fit, pair,
    parts: { meta: meta.wr - 50, form, vs, practice, team: fit.points, duo: pair.points },
    sure: enemy ? meta.n + direct.n * 30 : meta.n,
  };
}

export function rank({ lanes, lane, enemy, games = [], pool = [], blocked = [], allies = [], champs, mate = null, onlyMine = false, minShare = 0.004 }) {
  const table = lanes[lane] || {};
  const total = Object.values(table).reduce((s, c) => s + c.n, 0);
  const played = new Set(games.filter((g) => g.lane === lane).map((g) => g.champ));
  const mine = new Set([...played, ...pool]);
  const ids = new Set([...mine, ...(onlyMine ? [] : Object.keys(table).map(Number).filter((id) => table[id].n >= total * minShare))]);
  const no = new Set([...blocked, enemy, ...allies]);
  return [...ids].filter((id) => !no.has(id) && champs[id])
    .map((champ) => estimate({ lanes, lane, champ, enemy, games, pool, allies, champs, mate }))
    .sort((a, b) => b.wr - a.wr);
}

// Wie läuft es gegen diesen Gegner insgesamt, egal mit welchem Champion?
export function versus(games, lane, enemy) {
  const rows = games.filter((g) => g.lane === lane && g.enemy === enemy);
  const avg = (f) => (rows.length ? Math.round(rows.reduce((s, g) => s + (g[f] || 0), 0) / rows.length) : 0);
  return { ...tally(rows), csd: avg("csd"), gd: avg("gd"), rows };
}

export function summary(rows, key) {
  const by = new Map();
  for (const g of rows) by.has(g[key]) ? by.get(g[key]).push(g) : by.set(g[key], [g]);
  return [...by].map(([id, r]) => ({ id, rows: r, ...tally(r) })).sort((a, b) => b.n - a.n);
}
