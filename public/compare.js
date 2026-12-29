// Plan-Vergleich nach dem Game: Was stand im Spielplan, was ist passiert? Gewertet wird nur, was Riots Zeitverlauf wirklich hergibt.
import { gameplan, duoPace, supportType, CS10 } from "./plan.js";
import { matchup } from "./score.js";
import { wardOnTime } from "./laning.js";
import { BUY } from "./augs.js";
const PARTNER = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" };
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, and = (l) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} und ${l.at(-1)}` : l[0] || "");
const gold = (x) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${Math.abs(Math.round(x)).toLocaleString("de-DE")} Gold`, times = (n) => (n === 1 ? "einmal" : `${n}-mal`);
// Wie wichtig ein verpasster Punkt fürs nächste Game ist, und welches Wochenziel dazu passt.
const WEIGHT = { gank: 6, clear: 5, lead: 5, ward: 4, level: 3, target: 3, ganks: 3, farm: 3, dragon: 2, vision: 2, build: 1 };
export const GOAL_OF = { gank: "early", clear: "early", ward: "ward", farm: "cs", vision: "wards", lead: "lane", ganks: "kp" };

// state: 1 eingehalten, 0 knapp oder anders, -1 verpasst. mode: Lane-Einschätzung, die du vor dem Game gesehen hast.
export function planCheck({ g, t, lanes, champs, kits, items, mode }) {
  const me = champs[g.champ], foe = champs[g.enemy], x = g.x || {};
  if (!t?.v || !me || !foe || !kits[g.champ] || !kits[g.enemy]) return null;
  const other = PARTNER[g.lane], jungle = g.lane === "JUNGLE", mateId = other ? x.mt?.[1] : null, foe2Id = other ? x.f2?.[1] : null, mate = champs[mateId], foe2 = champs[foe2Id], duo = Boolean(mate && foe2);
  const row = (l, c) => lanes[l]?.[c], my = row(g.lane, g.champ), their = row(g.lane, g.enemy), jungler = champs[x.jc]?.name || "der Enemy Jungler", foes = duo ? `${foe.name} und ${foe2.name}` : foe.name;
  const p = gameplan({ lane: g.lane, me, foe, wr: matchup(lanes, g.lane, g.champ, g.enemy).wr, my, their, kits: { me: kits[g.champ], foe: kits[g.enemy] }, items, advice: null, record: null }), how = mode || p.mode;
  const rows = [], put = (key, state, title, plan, real, tip) => rows.push({ key, state, title, plan, real, tip });
  const early = t.fd.flatMap((l, i) => l.filter((s) => jungle || s < 180).map((s) => [s, i])).sort((a, b) => a[0] - b[0]), died = (l) => and(l.map(([s, i]) => `${i ? mate?.name || "Partner" : "du"} bei ${clock(s)}`));

  // Level 1 bis 3
  const sup = g.lane === "UTILITY" ? g.champ : mateId, foeSup = g.lane === "UTILITY" ? g.enemy : foe2Id, clash = duo && supportType(sup) === "engage" && supportType(foeSup) === "engage";
  if (jungle) put("clear", early.length ? -1 : 1, "First Clear", "Kein verlorener Fight bis zum ersten Gank", early.length ? `Gestorben: ${died(early)}` : "Kein Tod vor 3:30", "Weich einem Invade aus und tausch die Seite, statt ihn allein zu fighten.");
  else if (how === "hold" && !clash) put("level", early.length ? -1 : 1, "Level 1 bis 3", `Sicher spielen, die Lane gehört erst mal ${foes}`, early.length ? `Gestorben: ${died(early)}` : "Kein Tod vor 3:00", "Gib lieber drei CS auf als dein Leben. Lass die Wave zu dir kommen.");
  else if (t.lv) {
    const first = (l) => Math.min(...l.map((i) => t.lv[i]).filter((s) => s != null)), a = first(duo ? [0, 2] : [0]), b = first(duo ? [1, 3] : [1]), d = a - b;
    if (Number.isFinite(d)) put("level", d <= (how === "even" && !clash ? 3 : 0) ? 1 : d <= (how === "even" && !clash ? 8 : 5) ? 0 : -1, "Level 2", how === "even" && !clash ? "Mindestens gleichzeitig Level 2" : `Zuerst Level 2, dann ${duo ? "gemeinsam reingehen" : "den Trade nehmen"}`, Math.abs(d) <= 3 ? `Gleichzeitig mit ${foes}, bei ${clock(a)}` : `Bei ${clock(a)}, ${Math.abs(d)} Sekunden ${d < 0 ? "vor" : "nach"} ${foes}`, duo ? "Hittet ab der ersten Wave beide die Minions, nicht nur Last Hits." : "Hitte ab der ersten Wave die Minions, nicht nur Last Hits.");
  }
  // Erster Gank
  if (!jungle && t.w) {
    const w = wardOnTime(t), soon = t.w.filter(([s]) => s < 90).at(-1), late = t.w.find(([s]) => s > 180), by = (e) => (duo ? ` von ${e[1] ? mate.name : "dir"}` : "");
    put("ward", w ? 1 : late && late[0] <= 200 ? 0 : -1, "Ward vor dem ersten Gank", "Ward bis 2:45, um 3:00 kann der Jungler da sein", w ? `Ward bei ${clock(w[0])}${by(w)}` : late ? `Erster passender Ward erst bei ${clock(late[0])}${by(late)}` : soon ? `Nur ein Ward bei ${clock(soon[0])}${by(soon)}, der war um 3:00 schon weg` : "Kein Ward vor 4:00", duo ? "Sprecht vor dem Game ab, wer von euch um 2:30 den Ward setzt." : "Bei 2:30 kurz raus aus der Lane, warden, dann weiter farmen.");
  }
  if (!jungle && x.jg) {
    const n = t.ganked.length + t.gm.length, min = [...new Set([...t.ganked, ...t.gm])].sort((a, b) => a - b), who = !t.gm.length || !t.ganked.length ? (t.gm.length ? ` von ${mate?.name || "deinem Partner"}` : "") : " auf eurer Seite";
    put("gank", n ? (n === 1 ? 0 : -1) : 1, "Ganks", `Nicht von ${jungler} erwischen lassen`, n ? `${n === 1 ? "Ein Tod" : `${n} Tode`}${who} mit ${jungler} dabei, Minute ${and(min)}` : "Kein Tod durch einen Gank bis Minute 14", p.myKey ? `Heb ${p.myKey.key} (${p.myKey.name}) auf, solange du ${jungler} nicht siehst.` : `Steh nur vorn, wenn du ${jungler} gerade siehst.`);
  }
  if (jungle) put("ganks", t.td >= 2 ? 1 : t.td ? 0 : -1, "Früher Einfluss", "Nach dem Clear Lanes helfen, die zu dir gepusht sind", t.td ? `Bis Minute 10 an ${t.td} ${t.td === 1 ? "Kill" : "Kills"} beteiligt` : "Bis Minute 10 an keinem Kill beteiligt", "Plan schon beim letzten Camp, welche Lane du als Nächstes besuchst.");
  // Ziel auf der Botlane: nur, wenn genau einer von beiden viel aushält und jemand gestorben ist
  if (duo && Boolean(foe.front) !== Boolean(foe2.front) && t.hit[0] + t.hit[1]) {
    const [soft, tank] = foe.front ? [1, 0] : [0, 1], n = [foe, foe2];
    put("target", t.hit[soft] >= t.hit[tank] ? 1 : t.hit[tank] - t.hit[soft] === 1 ? 0 : -1, "Richtiges Ziel", `${n[soft].name} hitten, nicht ${n[tank].name}`, `Bis Minute 14 habt ihr ${and([soft, tank].filter((i) => t.hit[i]).map((i) => `${n[i].name} ${times(t.hit[i])}`))} gekillt`, `Wartet, bis ${n[tank].name} den Engage benutzt hat, und geht dann zusammen auf ${n[soft].name}.`);
  }
  if (CS10[g.lane] && t.cs10 != null) put("farm", t.cs10 >= CS10[g.lane] ? 1 : t.cs10 >= CS10[g.lane] * 0.85 ? 0 : -1, "Farm", `${CS10[g.lane]} CS bei Minute 10`, `${t.cs10} CS bei Minute 10${t.c10 == null ? "" : `, ${foe.name} hatte ${t.cs10 - t.c10}`}`, jungle ? "Kein Camp stehen lassen, bevor du auf eine Lane gehst." : "Erst den Last Hit, dann der Trade.");
  if (g.lane === "UTILITY" && x.cw != null && x.l) { const want = Math.max(2, Math.round(x.l / 10)); put("vision", x.cw >= want ? 1 : x.cw >= want / 2 ? 0 : -1, "Vision", "Bei jedem Recall ein Control Ward", `${x.cw} ${x.cw === 1 ? "Control Ward" : "Control Wards"} in ${x.l} Minuten`, "Kauf den Control Ward zuerst, dann erst das Item."); }
  // Win Condition
  const pace = (duo ? duoPace([my, row(other, mateId), their, row(other, foe2Id)].map((r) => r?.len)) : null) ?? p.early - p.late, m14 = t.g14 != null, lead = duo && t.d14 != null ? t.d14 / 2 : t.g14 ?? t.g10;
  const real = lead == null ? "" : `${gold(lead)} ${duo && t.d14 != null ? "pro Kopf gegen das andere Duo" : `gegen ${foe.name}`} bei Minute ${m14 ? 14 : 10}`, [you, are] = duo ? ["euer Duo", "ihr"] : [me.name, "du"];
  if (lead != null && pace > 2) put("lead", lead > 300 ? 1 : lead >= -300 ? 0 : -1, "Win Condition", `Früh einen Lead holen, ${you} ist früh stärker`, real, "Nutz dein starkes Fenster vor dem ersten Item für Trades und Plates.");
  else if (lead != null && pace < -2) put("lead", lead >= -300 ? 1 : lead >= -800 ? 0 : -1, "Win Condition", `${jungle ? `Even mit ${foe.name} bleiben` : "Even aus der Lane"}, ${you} wird später stärker`, real, `Even reicht. Jeder Fight, den ${are} nicht ${duo ? "nehmt" : "nimmst"}, hilft.`);
  else if (lead != null && !jungle) put("lead", lead >= -300 ? 1 : lead >= -800 ? 0 : -1, "Win Condition", "Beide sind ähnlich früh stark, also mindestens even bleiben", real, "Recall nach jedem Crash, dann verlierst du kaum CS.");
  if ((jungle || duo) && t.dr) put("dragon", t.dr[1] ? 1 : -1, "Erster Dragon", "Vor dem ersten Dragon Prio und Vision holen", `${t.dr[1] ? "Euer Team" : "Das Enemy Team"} bei ${clock(t.dr[0])}`, "45 Sekunden vorher Wave pushen und im River warden.");
  // Anders bauen kann richtig sein, deshalb zählt das nie als verpasst.
  const base = (l) => [...new Set((l || []).map((i) => BUY[i] || i))], core = base(my?.build?.core).filter((i) => items[i]?.gold >= 1000), own = base(g.items), had = core.filter((i) => own.includes(i)), names = (l) => and(l.map((i) => items[i].name));
  if (core.length && x.l >= 20) put("build", had.length >= Math.min(2, core.length) ? 1 : 0, "Build", names(core), had.length ? `${names(had)} gebaut` : "Du hast etwas anderes gebaut", "Abweichen ist gut, wenn es einen Grund im Enemy Team hat.");
  const miss = rows.filter((r) => r.state < 1 && r.key !== "build").sort((a, b) => a.state - b.state || WEIGHT[b.key] - WEIGHT[a.key])[0] || null;
  const points = rows.filter((r) => r.key !== "build");
  return { rows, ok: points.filter((r) => r.state === 1).length, n: points.length, miss, duo: !other || duo };
}

// Was fehlt über die letzten Games am häufigsten? Erst ab fünf Games und nur, wenn es wirklich auffällt.
export function planTrend(checks) {
  const by = {};
  for (const c of checks.filter(Boolean)) for (const r of c.rows) if (r.key !== "build") { const e = (by[r.key] ??= { key: r.key, title: r.title, tip: r.tip, n: 0, miss: 0 }); e.n++; e.miss += r.state < 0; }
  return Object.values(by).filter((e) => e.n >= 5 && e.miss / e.n >= 0.4).sort((a, b) => b.miss / b.n - a.miss / a.n || WEIGHT[b.key] - WEIGHT[a.key])[0] || null;
}
