// Item-Empfehlung: Standard-Build des Champions plus Anpassung an den Gegner.
// Die IDs werden gegen items.json geprüft; was es im aktuellen Patch nicht gibt, fällt raus.

export function kind(c) {
  const t = c.tags || [];
  if (t[0] === "Marksman") return "adc";
  if (t[0] === "Tank" || (c.front && !t.includes("Fighter"))) return "tank";
  if (t[0] === "Support") return "support";
  if (c.dmg === "AP") return "mage";
  return t[0] === "Assassin" ? "assassin" : "fighter";
}

const SHOES = { AP: [3111, "weniger magischer Schaden und kürzere Kontrolle"], AD: [3047, "dämpfen Autoattacks und geben Rüstung"] };
const RULES = {
  AP: {
    mage: [[3102, "Zauberschild blockt den Einstieg"], [3157, "Stasis lässt den Burst ins Leere laufen"]],
    adc: [[3156, "Schild gegen magischen Burst"], [3091, "Magieresistenz und Zähigkeit"]],
    assassin: [[3156, "Schild gegen magischen Burst"], [3814, "Zauberschild blockt den Einstieg"]],
    fighter: [[3156, "Schild gegen magischen Burst"], [3065, "Magieresistenz und stärkere Heilung"], [4401, "Magieresistenz gegen Dauerschaden"]],
    tank: [[2504, "Schild gegen magischen Schaden"], [4401, "Magieresistenz gegen Dauerschaden"]],
    support: [[3190, "Schild fürs ganze Team"], [3222, "löst Kontrolle vom Mitspieler"]],
  },
  AD: {
    mage: [[3157, "Rüstung und Stasis gegen den All-in"]],
    adc: [[3026, "Rüstung und zweites Leben"]],
    assassin: [[6333, "verzögert eingehenden Schaden"], [3026, "Rüstung und zweites Leben"]],
    fighter: [[6333, "verzögert eingehenden Schaden"], [3053, "Schild im All-in"], [3143, "gegen Autoattacks und kritische Treffer"]],
    tank: [[3143, "gegen Autoattacks und kritische Treffer"], [3110, "senkt das Angriffstempo"], [3075, "wirft Schaden zurück"]],
    support: [[3190, "Schild fürs ganze Team"], [3110, "senkt das Angriffstempo"]],
  },
  heal: {
    mage: [[3165, "Antiheilung"]], adc: [[3033, "Antiheilung und Durchdringung"]], assassin: [[6609, "Antiheilung"], [3033, "Antiheilung"]],
    fighter: [[6609, "Antiheilung"]], tank: [[3075, "Antiheilung"]], support: [[3165, "Antiheilung"], [3916, "Antiheilung, günstig"]],
  },
  front: {
    mage: [[6653, "Prozentschaden gegen viel Leben"], [3135, "ignoriert Magieresistenz"]], adc: [[3036, "ignoriert Rüstung"], [3153, "Schaden nach aktuellem Leben"]],
    assassin: [[6694, "ignoriert Rüstung"]], fighter: [[3071, "baut Rüstung ab"], [3153, "Schaden nach aktuellem Leben"]],
    tank: [[3068, "Dauerschaden im Nahkampf"]], support: [],
  },
};

export function adapt(me, enemy, team, items, build) {
  const k = kind(me), out = [], seen = new Set((build?.core || []).flat());
  const add = (list, why, max = 2) => {
    for (const [id, text] of list) {
      if (!max || !items[id] || seen.has(id)) continue;
      seen.add(id); max--; out.push({ id, text, why });
    }
  };
  if (enemy) {
    const side = enemy.dmg === "AP" ? "AP" : "AD";
    if (k !== "support" || side === "AP") add([SHOES[side]], enemy.name, 1);
    if (enemy.heal) add(RULES.heal[k], enemy.name + " heilt viel", 1);
    if (enemy.front) add(RULES.front[k], enemy.name + " ist zäh", 1);
    add(RULES[side][k], enemy.name + (side === "AP" ? " macht magischen Schaden" : " macht physischen Schaden"));
  }
  const rest = team.filter((c) => c !== enemy);
  const heal = rest.filter((c) => c.heal), front = rest.filter((c) => c.front);
  if (heal.length) add(RULES.heal[k], heal.map((c) => c.name).join(", ") + " im Gegnerteam", 1);
  if (front.length >= 2) add(RULES.front[k], "mehrere zähe Gegner", 1);
  return out;
}

// Was hast du in gewonnenen Spielen mit diesem Champion gebaut?
export function ownItems(rows, items, limit = 6) {
  const by = new Map();
  for (const g of rows) for (const id of new Set(g.items || [])) {
    if (!items[id]?.full) continue;
    const r = by.get(id) || { id, n: 0, w: 0 };
    r.n++; r.w += g.win;
    by.set(id, r);
  }
  return [...by.values()].filter((r) => r.n >= 2).sort((a, b) => b.n - a.n).slice(0, limit);
}
