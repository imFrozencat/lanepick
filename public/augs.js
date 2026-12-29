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
