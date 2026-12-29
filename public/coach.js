// Rückblick, Bannempfehlung, Wochenziel, Duo-Finder und Patch-Check. Reine Rechnungen, damit sie sich testen lassen.
import { tally, matchup, laneWr, duo } from "./score.js";
import { laneResult, wardOnTime } from "./laning.js";
const nf = (x, d = 0) => Number(x).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const sgn = (x) => (x > 0 ? "+" : x < 0 ? "−" : "±") + nf(Math.abs(Math.round(x)));
const smooth = (r, prior, k) => (100 * r.w + prior * k) / (r.n + k);

// ---------- Rückblick ----------
export function review(g, tl) {
  const t = tl?.[g.match], x = g.x || {}, lane = laneResult(g, tl), good = [], bad = [], sup = g.lane === "UTILITY";
  const put = (ok, w, text, goal) => (ok ? good : bad).push({ w, text, goal });
  if (t?.g14 != null || t?.g10 != null) { const [m, d] = t.g14 != null ? [14, t.g14] : [10, t.g10]; if (Math.abs(d) > 300) put(d > 0, 5, `Lane ${d > 0 ? "gewonnen" : "verloren"}: ${sgn(d)} Gold gegen deinen Gegner bei Minute ${m}.`, "lane"); else put(true, 2, `Lane even: ${sgn(d)} Gold gegen deinen Gegner bei Minute ${m}.`, "lane"); }
  const c = t?.c10;
  if (!sup && c != null && Math.abs(c) >= 8) put(c > 0, 3, `${sgn(c)} CS gegen deinen Gegner bei Minute 10.`, "cs");
  else if (!sup && c == null && g.csd != null && Math.abs(g.csd) >= 20) put(g.csd > 0, 2, `${sgn(g.csd)} CS gegen deinen Gegner am Ende.`, "cs");
  if (t) {
    const early = t.deaths.length;
    if (early >= 2) put(false, 5, `${early} Tode vor Minute 15${t.ganked.length ? `, ${t.ganked.length} davon mit dem Enemy Jungler (Minute ${t.ganked.join(", ")})` : ""}.`, "early");
    else if (!early) put(true, 3, "Kein Tod vor Minute 15.");
    if (t.solo[0] > t.solo[1]) put(true, 3, `Solo Kills auf der Lane ${t.solo[0]}:${t.solo[1]} für dich.`); else if (t.solo[1] > t.solo[0]) put(false, 4, `Solo Kills auf der Lane ${t.solo[0]}:${t.solo[1]} gegen dich.`, "early");
  }
  if (g.d >= 7) put(false, 4, `${g.d} Tode insgesamt.`, "deaths"); else if (g.d != null && g.d <= 3) put(true, 2, `Nur ${g.d} ${g.d === 1 ? "Tod" : "Tode"} im ganzen Game.`);
  if (x.kp != null) { if (x.kp >= 0.6) put(true, 2, `An ${nf(x.kp * 100)} % der Team-Kills beteiligt.`); else if (x.kp < 0.35) put(false, 2, `Nur an ${nf(x.kp * 100)} % der Team-Kills beteiligt.`, "kp"); }
  if (x.cw != null) { if (x.cw >= 3) put(true, 1, `${x.cw} Control Wards gesetzt.`); else if (x.cw < 1) put(false, 2, "Kein Control Ward gesetzt.", "wards"); }
  if (x.pl >= 2) put(true, 1, `${x.pl} Plates genommen.`);
  const rank = (l) => l.sort((a, b) => b.w - a.w).slice(0, 4);
  rank(good); rank(bad);
  const next = bad.find((b) => b.goal)?.goal || (x.cw != null && x.cw < 2 ? "wards" : "deaths");
  const story = lane > 0 && !g.win ? "Lane gewonnen, Game verloren: Hol nach der Laning Phase früher Tower und Objectives." : lane < 0 && g.win ? "Schwere Lane, trotzdem gewonnen: Ruhig bleiben hat sich gelohnt." : "";
  return { good: rank(good), bad: rank(bad), next, story };
}

// ---------- Wochenziel ----------
// ok liefert null, wenn die Daten für dieses Game fehlen.
export const GOALS = {
  early: ["Höchstens 1 Tod vor Minute 10", (g, t) => (t ? t.deaths.filter((m) => m < 10).length <= 1 : null), "Steh bei 3:00 bis 3:30 sicher und kämpf nicht ohne Wave."],
  deaths: ["Höchstens 5 Tode im Game", (g) => (g.d == null ? null : g.d <= 5), "Nach dem zweiten Tod bewusst safe spielen."],
  cs: ["Bei Minute 10 mindestens so viel CS wie dein Gegner", (g, t) => (t?.c10 == null ? null : t.c10 >= 0), "Zuerst Last Hits, dann Trades."],
  lane: ["Lane mindestens even", (g, t, tl) => { const r = laneResult(g, tl); return r == null ? null : r >= 0; }, "Schau vor dem Game im Spielplan auf Level 1 bis 3."],
  ward: ["Ward zwischen 1:30 und 3:00", (g, t) => { const w = g.lane === "JUNGLE" ? null : wardOnTime(t); return w == null ? null : Boolean(w); }, "Bei 2:30 kurz raus aus der Lane, warden, dann weiter farmen."],
  wards: ["Mindestens 2 Control Wards", (g) => (g.x?.cw == null ? null : g.x.cw >= 2), "Ein Control Ward bei jedem Recall."],
  kp: ["An der Hälfte der Kills beteiligt", (g) => (g.x?.kp == null ? null : g.x.kp >= 0.5), "Wave crashen, dann zum nächsten Objective."],
};
export const WANTED = 5;
export const monday = (now) => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); };
export function progress(key, games, tl, now) {
  const start = monday(now), before = monday(start - 1), test = GOALS[key][1];
  const run = (from, to) => games.filter((g) => g.ts >= from && g.ts < to).sort((a, b) => a.ts - b.ts).map((g) => test(g, tl[g.match], tl)).filter((x) => x != null);
  const week = run(start, Infinity), last = run(before, start), done = week.filter(Boolean).length;
  return { week, done, wanted: WANTED, reached: done >= WANTED, last: last.length ? { n: last.length, rate: (100 * last.filter(Boolean).length) / last.length } : null };
}
// Vorschlag: das Ziel, das in den letzten 20 Games am häufigsten verfehlt wurde.
export function suggestGoal(games, tl) {
  const recent = [...games].sort((a, b) => b.ts - a.ts).slice(0, 20);
  const rates = Object.keys(GOALS).map((k) => { const r = recent.map((g) => GOALS[k][1](g, tl[g.match], tl)).filter((x) => x != null); return { k, n: r.length, rate: r.filter(Boolean).length / r.length }; }).filter((r) => r.n >= 5);
  return rates.sort((a, b) => a.rate - b.rate)[0]?.k || "deaths";
}

// ---------- Bannempfehlung ----------
export function bans({ lanes, lane, games, pool = [], pick = null, blocked = [] }) {
  const own = games.filter((g) => g.lane === lane), count = {};
  for (const g of own) count[g.champ] = (count[g.champ] || 0) + 1;
  const mine = pick ? [[pick, 1]] : [...new Set([...Object.keys(count).map(Number).sort((a, b) => count[b] - count[a]).slice(0, 5), ...pool])].map((id) => [id, (count[id] || 0) + 1]);
  const field = lanes[lane] || {}, total = Object.values(field).reduce((s, c) => s + c.n, 0) || 1, weight = mine.reduce((s, [, n]) => s + n, 0);
  return Object.keys(field).map(Number).filter((id) => !blocked.includes(id) && !mine.some(([m]) => m === id && pick)).map((id) => {
    const online = weight ? mine.filter(([m]) => m !== id).reduce((s, [m, n]) => s + n * matchup(lanes, lane, m, id).wr, 0) / (mine.filter(([m]) => m !== id).reduce((s, [, n]) => s + n, 0) || 1) || 50 : 100 - laneWr(lanes, lane, id);
    const vs = tally(own.filter((g) => g.enemy === id && (!pick || g.champ === pick))), wr = smooth(vs, online, 12), share = (100 * field[id].n) / total;
    // Ein harter Counter, den niemand spielt, ist keinen Ban wert. Die Wurzel hält beides im Gleichgewicht.
    return { id, wr, online, vs, share, cost: (50 - wr) * Math.sqrt(share) };
  }).filter((b) => b.cost > 0 && b.share >= 0.4).sort((a, b) => b.cost - a.cost).slice(0, 5);
}

// ---------- Duo-Finder ----------
export function together(mine, theirs) {
  const other = new Map(theirs.map((g) => [g.match, g])), rows = [];
  for (const g of mine) { const o = other.get(g.match); if (o && g.x?.s && g.x.s === o.x?.s) rows.push({ win: g.win, a: g.champ, b: o.champ, la: g.lane, lb: o.lane }); }
  const by = {};
  for (const r of rows) (by[`${r.a}:${r.b}`] ??= []).push(r);
  const combos = Object.values(by).map((l) => ({ a: l[0].a, b: l[0].b, la: l[0].la, lb: l[0].lb, ...tally(l), score: smooth(tally(l), 50, 6) })).sort((x, y) => y.score - x.score || y.n - x.n);
  return { all: tally(rows), combos };
}
// Botlane-Vorschläge: Champions, die beide wirklich spielen, mit der echten Duo-Winrate von OP.GG.
export function botDuos(lanes, mine, theirs) {
  const top = (g, lane) => { const c = {}; for (const x of g) if (x.lane === lane) (c[x.champ] ??= []).push(x); return Object.entries(c).filter(([, l]) => l.length >= 3).sort((a, b) => b[1].length - a[1].length).slice(0, 6).map(([id, l]) => ({ id: Number(id), wr: smooth(tally(l), 50, 15) })); };
  const out = [];
  for (const [la, lb] of [["BOTTOM", "UTILITY"], ["UTILITY", "BOTTOM"]]) for (const a of top(mine, la)) for (const b of top(theirs, lb)) { const d = duo(lanes, la, a.id, b.id); if (d.n) out.push({ a: a.id, b: b.id, la, lb, raw: d.raw, n: d.n, score: a.wr + b.wr + d.points }); }
  return out.sort((x, y) => y.score - x.score).slice(0, 3);
}

// ---------- Patch-Check ----------
export function patchCheck(ids, { lanes, lane, patch }) {
  return ids.map((id) => {
    const c = lanes[lane]?.[id], list = patch?.champs?.[id] || [], sum = list.reduce((s, [, d]) => s + d, 0);
    const old = c?.prev && c.prev[2] >= 500 && c.n >= 500 ? { patch: c.prev[0], wr: c.prev[1] } : null, now = c?.n ? (100 * c.w) / c.n : null;
    return { id, list, dir: !list.length ? "" : list.every(([, d]) => d > 0) ? "Buff" : list.every(([, d]) => d < 0) ? "Nerf" : sum || list.length ? "Angepasst" : "", now, old, diff: old && now != null ? now - old.wr : null };
  });
}
