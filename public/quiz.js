// Quizfragen: Picks und Items aus den vorhandenen Daten, Situationen nach Faustregeln.
// Jede Frage: { kind, title, text, enemy?, options: [{ key, champ|item|label, value?, why }], right, source }
import { matchup, laneWr } from "./score.js";
import { kind, RULES } from "./items.js";
import { keySpell } from "./plan.js";

export const KINDS = [["", "Gemischt"], ["pick", "Picks"], ["item", "Items"], ["skill", "Skills"], ["case", "Was wäre, wenn"]];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const nf = (x, d = 1) => x.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
const common = ({ lanes, lane, champs }, n) => { const t = lanes[lane] || {}; return Object.keys(t).map(Number).filter((id) => champs[id]).sort((a, b) => t[b].n - t[a].n).slice(0, n); };

function reasons(id, enemy, { champs, kits, lanes, lane }) {
  const a = champs[id], b = champs[enemy], x = lanes[lane][id], y = lanes[lane][enemy], out = [];
  if (a.range - b.range >= 100) out.push(`mehr Range (${a.range} gegen ${b.range})`);
  if (b.range - a.range >= 100) out.push(`weniger Range (${a.range} gegen ${b.range})`);
  if (x?.len?.[0] - y?.len?.[0] > 2) out.push("early die bessere Winrate"); else if (y?.len?.[0] - x?.len?.[0] > 2) out.push("early die schlechtere Winrate");
  if (x?.len?.[4] - y?.len?.[4] > 2) out.push("late die bessere Winrate"); else if (y?.len?.[4] - x?.len?.[4] > 2) out.push("late die schlechtere Winrate");
  const k = keySpell(kits[id]);
  if (k) out.push(`${k.key} (${k.name}) bringt ${k.tags.join(" und ")}`);
  return out.slice(0, 3);
}

const MAKE = {
  pick(ctx) {
    const { lanes, lane, champs } = ctx, ids = common(ctx, 35);
    for (let i = 0; i < 60; i++) {
      const enemy = pick(ids), opts = ids.filter((id) => id !== enemy && (lanes[lane][id].vs[enemy]?.n || 0) >= 200).map((id) => ({ id, ...matchup(lanes, lane, id, enemy) })).sort((a, b) => b.wr - a.wr);
      const best = pick(opts.slice(0, 4)), rest = opts.filter((o) => best && o.wr < best.wr - 1.5);
      if (!best || rest.length < 3) continue;
      const line = (o) => `${champs[o.id].name} gewinnt ${nf(o.wr)}\u00a0% gegen ${champs[enemy].name} (${nf(o.n, 0)} Games)${o.wr < 49.5 ? ", verliert das Matchup also eher" : o.wr > 50.5 ? "" : ", das ist praktisch even"}. Im Vergleich: ${reasons(o.id, enemy, ctx).join(", ") || "kein klarer Unterschied im Kit"}.`;
      return { kind: "pick", title: "Welcher Pick gewinnt am häufigsten?", text: `Der Gegner pickt ${champs[enemy].name}.`, enemy, right: best.id, source: "Winrates von OP.GG, der Kit-Vergleich ist eine Einschätzung.",
        options: shuffle([best, ...shuffle(rest).slice(0, 3)]).map((o) => ({ key: o.id, champ: o.id, value: o.wr, why: line(o) })) };
    }
    return null;
  },
  item(ctx) {
    const { champs, items } = ctx, ids = common(ctx, 30);
    const ASK = { heal: ["viel Heal", (c) => c.heal], front: ["viel HP und Resistenzen", (c) => c.front && !c.heal], AP: ["Magic Damage", (c) => c.dmg === "AP" && !c.heal && !c.front], AD: ["Physical Damage", (c) => c.dmg === "AD" && !c.heal && !c.front] };
    for (let i = 0; i < 60; i++) {
      const me = pick(ids), k = kind(champs[me]), need = pick(Object.keys(ASK)), [label, fits] = ASK[need], enemy = pick(ids.filter((id) => id !== me && fits(champs[id])) || []);
      if (!enemy) continue;
      const helps = new Set(Object.values(RULES[need]).flat().map(([id]) => id)), good = (RULES[need][k] || []).filter(([id]) => items[id]);
      const wrong = new Map(Object.entries(RULES).filter(([n]) => n !== need).flatMap(([n, r]) => (r[k] || []).map(([id, t]) => [id, [t, ASK[n][0]]])).filter(([id]) => items[id] && !helps.has(id)));
      if (!good.length || wrong.size < 2) continue;
      const [id, text] = pick(good);
      return { kind: "item", title: "Welches Item hilft hier?", text: `Du spielst ${champs[me].name}, ${champs[enemy].name} bringt ${label} mit.`, me, enemy, right: id, source: "Item-Wirkung im aktuellen Patch, vereinfacht zusammengefasst.",
        options: shuffle([[id, `${items[id].name} passt: ${text}. Genau das brauchst du gegen ${label}.`], ...shuffle([...wrong]).slice(0, 3).map(([w, [t, n]]) => [w, `${items[w].name}: ${t}. Das hilft eher gegen ${n}, nicht gegen ${label}.`])]).map(([key, why]) => ({ key, item: key, why })) };
    }
    return null;
  },
  skill(ctx) {
    const { champs, kits } = ctx, ids = shuffle(common(ctx, 35));
    for (const enemy of ids) {
      const s = kits[enemy]?.s || [], k = keySpell(kits[enemy]);
      if (!k || s.length < 4) continue;
      const i = "QWER".indexOf(k.key), real = Math.round(k.cd), others = shuffle([0.4, 0.6, 1.5, 2].map((f) => Math.max(2, Math.round(real * f)))).filter((x, n, a) => Math.abs(x - real) >= 3 && a.indexOf(x) === n).slice(0, 3);
      if (others.length < 3) continue;
      const late = Number(String(s[i][1]).split("/").at(-1)), base = `${k.key} (${k.name}) hat ${real} Sekunden auf Rank 1${late && late < k.cd ? ` und ${nf(late, late % 1 ? 1 : 0)} auf Max Rank` : ""}, ohne Ability Haste.`;
      return { kind: "skill", title: "Wie lang ist der Cooldown?", text: `${champs[enemy].name} hat gerade ${k.key} (${k.name}) benutzt, Rank 1. Wie viel Zeit hast du?`, enemy, right: String(real), source: "Cooldowns aus Riots Data Dragon.",
        options: [real, ...others].sort((a, b) => a - b).map((x) => ({ key: String(x), label: `${x} Sekunden`, why: x === real ? `${base} So lange fehlt ${k.tags.join(" und ")}, das ist dein Fenster.` : x > real ? `Zu lang. Wer sich darauf verlässt, tradet noch, wenn der Skill längst wieder da ist. ${base}` : `Zu kurz, du verschenkst einen Teil deines Fensters. ${base}` })) };
    }
    return null;
  },
  case(ctx) {
    const [lanes, text, options] = pick(CASES.filter(([l]) => !l || l.includes(ctx.lane)));
    return { kind: "case", title: "Was wäre, wenn?", text, right: "0", source: "Faustregel. Im echten Game entscheidet immer die Lage auf der Map.", options: shuffle(options.map(([label, why], i) => ({ key: String(i), label, why }))) };
  },
};

// Erste Antwort ist jeweils richtig.
const CASES = [
  [["TOP", "MIDDLE"], "Der Enemy Jungler startet Botside und macht einen Full Clear. Wann ist die Topside zum ersten Mal in Gefahr?", [["Um 3:00 bis 3:30", "Sein Clear endet nach rund 3:00 auf der Topside, dann liegt der erste Gank direkt auf dem Weg."], ["Schon um 1:30", "Da ist er noch bei seinen ersten Camps auf der Botside. Nur ein Level-2-Cheese wäre so früh."], ["Erst nach 6:00", "Zu spät. Bis dahin kann er schon zweimal oben gewesen sein."]]],
  [["BOTTOM", "UTILITY"], "Der Enemy Jungler startet Topside und macht einen Full Clear. Wann müsst ihr Bot aufpassen?", [["Um 3:00 bis 3:30", "Sein Clear endet auf der Botside. Der Ward sollte bis 2:45 liegen."], ["Um 1:30", "Da cleart er noch oben. Euer größtes Risiko ist dann das Level-2-All-in des Gegners."], ["Gar nicht vor dem ersten Dragon", "Ein Dragon ist kein Startsignal. Der erste Gank kommt oft schon um 3:00."]]],
  [["TOP", "MIDDLE", "BOTTOM", "UTILITY"], "Du hast deinen Gegner gekillt, eine große Wave von dir steht vor seinem Tower. Was zuerst?", [["Wave in den Tower crashen, dann Recall", "Er verliert die CS unter Tower, du nimmst Plates mit und kaufst in Ruhe ein."], ["Sofort Recall", "Die Wave bleibt stehen und er kann sie einsammeln oder freezen. Du verschenkst einen Teil des Leads."], ["In seinen Jungle laufen", "Ohne Vision und mit wenig HP riskierst du den Shutdown, während die Wave nichts bringt."]]],
  [["TOP", "MIDDLE", "BOTTOM"], "Du liegst zwei Kills hinten und die Wave steht vor deinem Tower. Was ist am sichersten?", [["Freezen, sichere CS nehmen", "Er muss weit nach vorn und ist gankbar, du holst CS ohne Risiko."], ["Schnell pushen", "Dann stehst du mit weniger HP und Items weit vorn, genau das will er."], ["Sofort all-innen, um aufzuholen", "Mit weniger Gold und Level verlierst du den Fight meistens und der Rückstand wächst."]]],
  [null, "Der Dragon spawnt in einer Minute. Was ist jetzt am wichtigsten?", [["Wave pushen, dann Vision holen", "Wer Prio hat, ist zuerst im River und entscheidet, wo gekämpft wird."], ["Direkt am Dragon warten", "Du verlierst eine Wave und stehst dort ohne Vision."], ["Noch schnell Recall und lange einkaufen", "Rund 60 Sekunden reichen dafür oft nicht. Der Recall gehört früher in den Plan."]]],
  [null, "Der Enemy Jungler zeigt sich gerade ganz oben, du bist unten. Was nutzt du?", [["Jetzt Druck unten machen: Trade, Plates oder Dragon", "Er braucht rund 20 bis 30 Sekunden bis zu dir, so lange seid ihr sicherer als sonst."], ["Zurückziehen", "Er ist weit weg, du verschenkst dein bestes Fenster."], ["Allein nach oben laufen", "Du kommst zu spät und verlierst unten CS und Tower."]]],
  [["MIDDLE"], "Dein Gegner verschwindet mit Wave-Prio von der Mid Lane. Was tust du zuerst?", [["Beide Seiten pingen und die Wave crashen", "Dein Team ist gewarnt, und sein Roam kostet ihn CS und Plates."], ["Ihm sofort durch den River folgen", "Er hat Vorsprung und oft einen Jungler dabei. Du läufst leicht in ein 2v1."], ["Nichts, das ist sein Problem", "Ohne Ping stirbt eine Sidelane und sein Roam lohnt sich."]]],
  [["UTILITY"], "Dein ADC macht Recall, die Wave ist gecrasht. Was bringt am meisten?", [["Mid roamen oder River-Vision legen", "Unten verpasst du nichts, und auf der Map machst du aus freier Zeit einen Vorteil."], ["Allein in der Lane bleiben", "Im 1v2 wirst du schnell gedivt und holst dort nichts."], ["CS nehmen, bis er zurück ist", "Nach dem Crash ist kaum etwas da, und das Gold braucht der ADC."]]],
  [["BOTTOM", "UTILITY"], "Enemy Support hat gerade seinen Hook verfehlt. Was jetzt?", [["Sofort kurz oder voll traden", "Hooks haben früh lange Cooldowns. Ohne Hook fehlt dem Gegner der Engage."], ["Weit zurückgehen", "Gerade ist die Gefahr am kleinsten, du verschenkst das Fenster."], ["Auf den nächsten Hook warten", "Dann gibst du ihm eine zweite Chance, ohne etwas dafür zu bekommen."]]],
  [["JUNGLE"], "Du siehst den Enemy Jungler beim Gank auf der Topside. Was ist der beste Tausch?", [["Dragon oder seine Camps auf der Botside", "Er ist weit weg. Du bekommst sicher etwas zurück, egal wie der Gank ausgeht."], ["Hinterherlaufen und kontern", "Du kommst fast immer zu spät an und hast dann beides verloren."], ["Weiter wie geplant clearen", "Okay, aber du lässt ein freies Objective oder Camp liegen."]]],
  [["JUNGLE"], "Drei Lanes sind gepusht: eine zu deinem Tower, zwei zum Gegner. Welche gankst du?", [["Die Lane, deren Wave bei deinem Tower steht", "Der Gegner steht weit vorn und hat den längsten Weg zurück."], ["Die Lane mit dem meisten Rückstand", "Steht die Wave unter seinem Tower, gankst du in einen Tower Dive."], ["Immer die Bot Lane", "Zwei Ziele helfen nur, wenn sie auch weit vorn stehen."]]],
  [null, "Ihr habt einen Teamfight 3 zu 0 gewonnen, es ist Minute 24. Was zuerst?", [["Baron oder das nächste Objective", "Death Timer sind die Zeit, in der ihr Objectives fast umsonst bekommt."], ["Den letzten Gegnern hinterherlaufen", "Das kostet Zeit und HP, während die Death Timer ablaufen."], ["Alle Recall", "Sicher, aber ihr verschenkt das Objective, für das ihr gekämpft habt."]]],
  [["TOP", "MIDDLE", "BOTTOM"], "Du hast 1.250 Gold, die Wave läuft auf dich zu und der Gegner hat gerade Recall gemacht. Was tust du?", [["Wave schnell in seinen Tower pushen, dann Recall", "Beide kommen etwa gleich zurück, aber er hat CS verloren und du nicht."], ["Sofort Recall", "Deine Wave stirbt an deinem Tower, dir fehlen die CS."], ["In der Lane bleiben und weiter farmen", "Er kommt mit neuen Items zurück und du stehst mit altem Gold da."]]],
];

export function makeQuestion(ctx, want = "") {
  const order = want ? [want] : shuffle(["pick", "pick", "item", "skill", "case"]);
  for (const k of order) { const q = MAKE[k](ctx); if (q) return { ...q, want, lane: ctx.lane, answer: null }; }
  return { ...MAKE.case(ctx), want, lane: ctx.lane, answer: null };
}
export const allCases = CASES;
