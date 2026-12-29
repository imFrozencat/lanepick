// Bewertet Augments von 1 bis 100: Wie gut passt es zu diesem Champion und zu dem, was du schon genommen hast?
// Das ist eine Einschätzung und keine Winrate. Grundlage: Wirkung und Champion-Kit, in ARAM zusätzlich die Wertung von OP.GG.
const MISS = { AP: 26, AD: 26, Crit: 26, "Auto-Attacks": 18, Dashes: 16, CC: 10, Tankiness: 8, Melee: 34, Range: 34 };
const SAFE = ["Tankiness", "Heal", "Shields", "Dashes"];
const PAIRS = [["AP", "Burn"], ["Skills", "kurzer R-Cooldown"], ["Crit", "Auto-Attacks"], ["Heal", "Shields"], ["Tankiness", "Heal"], ["Slows", "Burn"], ["AP", "Skills"], ["AD", "Auto-Attacks"]];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export function rate(id, { champ, own = [], tags, score = null, scored = false }) {
  const t = tags.augs[id] || [], fit = tags.champs[champ] || [], ok = t.filter((x) => fit.includes(x)), miss = t.filter((x) => !fit.includes(x) && MISS[x]);
  // Kit: Der erste Treffer zählt am meisten. Reines AP oder AD ist dabei weniger besonders als ein Treffer auf einen Skill-Effekt.
  const kit = clamp(46 + ok.reduce((s, x, i) => s + (["AP", "AD", "Skills"].includes(x) ? 13 : 18) * [1, 0.75, 0.5, 0.35][Math.min(i, 3)], 0) - miss.reduce((s, x) => s + MISS[x], 0), 5, 90);
  // Gibt es für den Modus Wertungen, aber nicht für dieses Augment, bleibt die Schätzung vorsichtig.
  const known = score != null, base = known ? clamp(15 + ((score - 40) * 80) / 57, 5, 98) * 0.85 + kit * 0.15 : Math.min(kit, scored ? 66 : 90);
  const with_ = [];
  let plus = 0;
  for (const o of own.filter((x) => x !== id)) {
    const ot = (tags.augs[o] || []).filter((x) => fit.includes(x)), same = ok.filter((x) => ot.includes(x)), pair = PAIRS.filter(([a, b]) => (ok.includes(a) && !ot.includes(a) && ot.includes(b)) || (ok.includes(b) && !ot.includes(b) && ot.includes(a)));
    if (!same.length && !pair.length) continue;
    plus += Math.min(8, same.length * 4 + pair.length * 3);
    with_.push([o, same[0] || pair[0].find((x) => ok.includes(x))]);
  }
  plus = Math.min(plus, 16);
  // Zwei Augments ohne jede Form von Überleben: Dann ist Schutz mehr wert als noch mehr Schaden.
  const bare = own.length >= 2 && !own.some((o) => (tags.augs[o] || []).some((x) => SAFE.includes(x))), safe = bare && t.some((x) => SAFE.includes(x)) && !miss.length;
  if (safe) plus += 7;
  return { id, score: clamp(Math.round(base + plus * (miss.length ? 0.4 : 1)), 1, 100), ok, miss, with: with_, safe, known };
}
export const word = (s) => (s >= 85 ? "Perfekt" : s >= 70 ? "Sehr gut" : s >= 55 ? "Gut" : s >= 40 ? "Geht" : "Eher nicht");

// ---------- Item-Build passend zu den Augments ----------
const WEIGHT = { Burn: 12, Crit: 11, "Auto-Attacks": 10, Slows: 9, Heal: 9, Aktiv: 12, Shields: 7, Tankiness: 7, Skills: 6, Mana: 5, AP: 4, AD: 4 };
// Augments, deren Wirkung direkt an einem Item-Wert hängt, auch wenn der sonst nicht zum Champion gehört.
const WANTS = { 2: ["Aktiv"], 1002: ["Aktiv"], 3059: ["Mana"], 3063: ["Tankiness"] };
// OP.GG nennt teils die fertig gestapelte Form. Kaufen kann man nur das Item davor.
export const BUY = { 3121: 3119, 3040: 3003, 3042: 3004 };
const NEEDS = ["AP", "AD", "Crit", "Auto-Attacks"];

// Was die Gegner nötig machen. Anti-Heal und Pen braucht man nur einmal, deshalb bekommt es nur das jeweils beste Item.
function versus(rows, foes, fit, tags) {
  if (!foes.length) return;
  const need = foes.length > 2 ? 2 : 1, heal = foes.filter((f) => f.heal), front = foes.filter((f) => f.front), names = (l) => l.slice(0, 2).map((f) => f.name).join(" und "), ap = foes.filter((f) => f.dmg === "AP").length / foes.length;
  const give = (r, n, text) => { r.score = clamp(r.score + n, 1, 100); if (text) r.why.unshift([null, text]); };
  const ok = rows.filter((r) => r.score > 20), best = (th) => ok.filter((r) => tags.items[r.id][0].includes(th)).sort((a, b) => b.score - a.score)[0];
  const pen = front.length >= need && best("Pen"), anti = heal.length >= need && best("Anti-Heal");
  // Mortal Reminder und Lord Dominik's schließen sich aus. Gegen Heal muss das mit Anti-Heal gewinnen, auch wenn das andere üblicher ist.
  if (anti) give(anti, Math.max(26, ...rows.filter((r) => r !== anti && r.group && r.group === anti.group).map((r) => r.score + 1 - anti.score)), `Anti-Heal gegen ${names(heal)}`);
  if (pen && pen !== anti) give(pen, 10, `Pen gegen ${names(front)}`);
  if (foes.length < 2) return;
  const side = ap >= 0.6 ? ["MR", "Armor", "Magic Damage"] : ap <= 0.4 ? ["Armor", "MR", "Physical Damage"] : null;
  if (side) for (const r of ok) { const th = tags.items[r.id][0], a = th.includes(side[0]), b = th.includes(side[1]);
    if (a && !b) give(r, fit.includes("Tankiness") ? 12 : 6, `gegen viel ${side[2]}`); else if (b && !a && fit.includes("Tankiness")) give(r, -10); }
}

// base: üblicher Build in Kaufreihenfolge. pool: erlaubte Item-IDs. boots bleibt immer drin.
export function buildFor({ champ, own = [], base, pool, tags, boots = null, size = 6, foes = [] }) {
  const fit = tags.champs[champ] || [], usual = [...new Set(base.map((x) => BUY[x] || x))].filter((x) => x !== boots && tags.items[x]);
  const rows = [...new Set([...usual, ...pool])].filter((x) => x !== boots).map((id) => {
    const [th = [], group = ""] = tags.items[id] || [], at = usual.indexOf(id), why = [];
    let s = at >= 0 ? 80 - at * 5 : 48, named = false;
    if (at < 0) {
      if (NEEDS.some((t) => th.includes(t) && !fit.includes(t)) || (th.includes("Partner") && !fit.includes("Support für den Partner"))) s = 0;
      else if (!th.includes("AP") && !th.includes("AD") && !fit.includes("Tankiness") && !th.includes("Partner")) s -= 12;
      else if (fit.includes("Tankiness") && !th.includes("Tankiness")) s -= 8;
    }
    let plus = 0;
    for (const o of own) {
      if (tags.named[o]?.includes(id)) { named = true; why.unshift([o, "verstärkt genau dieses Item"]); continue; }
      const hit = th.filter((t) => WANTS[o] ? WANTS[o].includes(t) : fit.includes(t) && tags.augs[o]?.includes(t)).sort((a, b) => WEIGHT[b] - WEIGHT[a]);
      if (!hit.length || !s) continue;
      plus += Math.min(16, WEIGHT[hit[0]] + hit.slice(1).reduce((n, t) => n + WEIGHT[t] * 0.4, 0));
      why.push([o, hit[0]]);
    }
    // Ein Item, das ein Augment ausdrücklich nennt, kommt zuerst. Nur bei falscher Schadensart lohnt es sich nicht.
    const wrong = ["AP", "AD"].some((t) => th.includes(t) && !fit.includes(t));
    if (named) s = wrong ? 40 : 100;
    return { id, group, score: clamp(Math.round(s + Math.min(plus, 34) * (named ? 0.1 : 1)), 1, 100), why, usual: at >= 0, named: named && !wrong };
  });
  versus(rows, foes, fit, tags);
  rows.sort((a, b) => Number(b.named) - Number(a.named) || b.score - a.score || Number(b.usual) - Number(a.usual));
  const out = [], groups = new Set();
  for (const r of rows) {
    if (out.length >= size - (boots ? 1 : 0)) break;
    if (r.group && groups.has(r.group)) continue;
    if (r.group) groups.add(r.group);
    out.push(r);
  }
  return { items: out, dropped: usual.slice(0, size - (boots ? 1 : 0)).filter((x) => !out.some((r) => r.id === x)) };
}
