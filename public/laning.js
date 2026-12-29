// Laning Phase und Jungle-Bewegung aus den eigenen Spielen. Der Zeitverlauf kommt direkt von Riot und wird im Browser ausgewertet.
const MAP = 14870, NEAR = 3500, LANING = 14;

// Position -> Zone aus Sicht von "meine Base unten links". Rote Seite wird so gespiegelt, dass Top oben bleibt.
export function zone(x, y, red) {
  let X = x / MAP, Y = y / MAP;
  if (red) [X, Y] = [1 - Y, 1 - X];
  const side = Y - X, depth = X + Y - 1;
  if (depth > 0.62) return "B";
  if (depth < -0.62) return "b";
  if (side > 0 && (X < 0.13 || Y > 0.87)) return "T";
  if (side < 0 && (Y < 0.13 || X > 0.87)) return "U";
  if (Math.abs(side) < 0.1) return "M";
  if (Math.abs(depth) < 0.12) return side > 0 ? "R" : "r";
  return depth > 0 ? (side > 0 ? "E" : "e") : side > 0 ? "O" : "o";
}
export const ZONES = {
  E: "Enemy Jungle, Topside", e: "Enemy Jungle, Botside", R: "River oben", r: "River unten", M: "Mid Lane", T: "Top Lane", U: "Bot Lane",
  O: "dein Jungle, Topside", o: "dein Jungle, Botside", B: "Base", b: "deine Base",
};
export const TOPSIDE = "ERTO", BOTSIDE = "erUo";

// Ändert sich, was hier herauskommt, steigt die Version und die Seite liest ihre Zeitverläufe einmal neu ein.
export const timelineVersion = (x) => (x?.mt ? 3 : 2);
// Ein normaler Ward hält nur 90 bis 120 Sekunden. Gegen den ersten Gank um 3:00 zählt also einer ab 1:30, ein Control Ward immer.
export const wardOnTime = (t) => (t?.w ? t.w.find(([s, , control]) => s <= 180 && (control || s >= 90)) || false : null);
// Ein Zeitverlauf -> das Wenige, was für Laning und Jungle zählt.
export function readTimeline(t, x) {
  const frames = t?.info?.frames;
  if (!frames?.length || !x?.me || !x.foe) return null;
  const at = (m, id) => frames[m]?.participantFrames?.[id], cs = (p) => (p.minionsKilled || 0) + (p.jungleMinionsKilled || 0);
  const diff = (m, f) => { const a = at(m, x.me), b = at(m, x.foe); return a && b ? Math.round(f(a) - f(b)) : null; };
  let z = "";
  const near = [];
  for (let m = 1; m <= LANING; m++) {
    const j = x.jg && at(m, x.jg)?.position, me = at(m, x.me)?.position;
    z += j ? zone(j.x, j.y, x.s === 200) : "-";
    if (j && me && x.jg !== x.foe && Math.hypot(j.x - me.x, j.y - me.y) < NEAR) near.push(m);
  }
  const deaths = [], ganked = [], solo = [0, 0], events = frames.flatMap((f) => f.events || []);
  for (const e of events) {
    if (e.type !== "CHAMPION_KILL" || e.timestamp > LANING * 6e4) continue;
    const m = Math.floor(e.timestamp / 6e4), help = e.assistingParticipantIds || [];
    if (e.victimId === x.me) {
      deaths.push(m);
      if (x.jg !== x.foe && (e.killerId === x.jg || help.includes(x.jg))) ganked.push(m);
      if (e.killerId === x.foe && !help.length) solo[1]++;
    } else if (e.victimId === x.foe && e.killerId === x.me && !help.length) solo[0]++;
  }
  // Für den Plan-Vergleich. mt und f2 sind Partner und zweiter Gegner auf der Botlane, v sagt, ob sie schon dabei waren.
  const mt = x.mt?.[0], f2 = x.f2?.[0], sec = (e) => Math.round(e.timestamp / 1000), kills = events.filter((e) => e.type === "CHAMPION_KILL" && e.timestamp <= LANING * 6e4), by = (e, id) => id && (e.killerId === id || (e.assistingParticipantIds || []).includes(id));
  const level = events.some((e) => e.type === "LEVEL_UP") ? [x.me, x.foe, mt, f2].map((id) => { const e = id && events.find((e) => e.type === "LEVEL_UP" && e.participantId === id && e.level === 2); return e ? sec(e) : null; }) : null;
  const placed = events.filter((e) => e.type === "WARD_PLACED" && /WARD|TRINKET/.test(e.wardType)), dragon = events.find((e) => e.type === "ELITE_MONSTER_KILL" && e.monsterType === "DRAGON"), four = [x.me, mt, x.foe, f2].map((id) => id && at(14, id)?.totalGold);
  const plan = { v: timelineVersion(x), lv: level, w: placed.length ? placed.filter((e) => e.timestamp <= 24e4 && [x.me, mt].includes(e.creatorId)).map((e) => [sec(e), e.creatorId === x.me ? 0 : 1, e.wardType === "CONTROL_WARD" ? 1 : 0]) : null,
    fd: [x.me, mt].map((id) => kills.filter((e) => id && e.victimId === id && e.timestamp <= 21e4).map(sec)), gm: x.jg && x.jg !== x.foe ? kills.filter((e) => mt && e.victimId === mt && by(e, x.jg)).map((e) => Math.floor(e.timestamp / 6e4)) : [],
    hit: [x.foe, f2].map((id) => kills.filter((e) => id && e.victimId === id && (by(e, x.me) || by(e, mt))).length), d14: four.every(Boolean) ? four[0] + four[1] - four[2] - four[3] : null,
    td: kills.filter((e) => e.timestamp <= 6e5 && by(e, x.me)).length, dr: dragon ? [sec(dragon), dragon.killerTeamId === x.s ? 1 : 0] : null };
  return { ...plan, g10: diff(10, (p) => p.totalGold), c10: diff(10, cs), x10: diff(10, (p) => p.xp), g14: diff(14, (p) => p.totalGold), cs10: at(10, x.me) ? cs(at(10, x.me)) : null, z, near, deaths, ganked, solo };
}

// Von +300 bis −300 Gold bei Minute 14 ist die Lane even. Ohne Zeitverlauf ist der Goldstand unbekannt (null) und die Lane zählt nicht mit:
// Riots eigene Wertung kennt kein even und würde knappe Lanes als verloren führen.
export const laneResult = (g, tl) => {
  const d = tl?.[g.match]?.g14 ?? tl?.[g.match]?.g10;
  return d == null ? null : d > 300 ? 1 : d < -300 ? -1 : 0;
};

const mean = (a) => { const v = a.filter((x) => x != null && Number.isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
export function laneStats(games, tl = {}) {
  const res = games.map((g) => laneResult(g, tl)).filter((r) => r != null), t = games.map((g) => tl[g.match]).filter(Boolean), x = games.map((g) => g.x).filter(Boolean);
  const won = res.filter((r) => r > 0).length, lost = res.filter((r) => r < 0).length;
  return {
    n: res.length, won, lost, even: res.length - won - lost, timelines: t.length, details: x.length,
    g10: mean(t.map((r) => r.g10)), c10: mean(t.map((r) => r.c10)), g14: mean(t.map((r) => r.g14)), cs10: mean([...t.map((r) => r.cs10), ...games.filter((g) => !tl[g.match]).map((g) => g.x?.c10)]),
    early: mean(t.map((r) => r.deaths.length)), ganked: t.reduce((s, r) => s + r.ganked.length, 0), deaths: t.reduce((s, r) => s + r.deaths.length, 0), soloW: t.reduce((s, r) => s + r.solo[0], 0), soloL: t.reduce((s, r) => s + r.solo[1], 0),
    solo: mean(x.map((r) => r.sk)), kp: mean(x.map((r) => r.kp)), dmg: mean(x.map((r) => r.dm)), vision: mean(x.map((r) => r.v)), pinks: mean(x.map((r) => r.cw)), plates: mean(x.map((r) => r.pl)),
  };
}

// Wo stand der gegnerische Jungler in den eigenen Spielen? Je Minute der Anteil pro Zone.
export function jungleHeat(games, tl) {
  const rows = games.map((g) => tl[g.match]).filter((r) => r?.z);
  const minutes = Array.from({ length: LANING }, (_, i) => {
    const seen = rows.map((r) => r.z[i]).filter((c) => c && c !== "-"), by = {};
    for (const c of seen) by[c] = (by[c] || 0) + 1;
    return { n: seen.length, zones: Object.fromEntries(Object.entries(by).map(([c, n]) => [c, n / seen.length])), near: rows.length ? rows.filter((r) => r.near.includes(i + 1)).length / rows.length : 0 };
  });
  const start = rows.map((r) => [...r.z.slice(0, 2)].find((c) => "Ee".includes(c))).filter(Boolean);
  const ganks = rows.flatMap((r) => r.ganked), by = {};
  for (const m of ganks) by[m] = (by[m] || 0) + 1;
  return { n: rows.length, minutes, start: { n: start.length, top: start.filter((c) => c === "E").length }, ganks, deaths: rows.reduce((s, r) => s + r.deaths.length, 0), worst: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([m]) => Number(m)).sort((a, b) => a - b) };
}
