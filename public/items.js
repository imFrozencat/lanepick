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

const SHOES = { AP: [3111, "weniger Magic Damage und kürzerer CC"], AD: [3047, "weniger Schaden durch Auto-Attacks, dazu Armor"] };
export const RULES = {
  AP: {
    mage: [[3102, "Spell Shield blockt den Engage"], [3157, "Stasis gegen den Burst"]],
    adc: [[3156, "Shield gegen Magic Burst"], [3091, "MR und Tenacity"]],
    assassin: [[3156, "Shield gegen Magic Burst"], [3814, "Spell Shield blockt den Engage"]],
    fighter: [[3156, "Shield gegen Magic Burst"], [3065, "MR und mehr Heal"], [4401, "MR gegen DPS"]],
    tank: [[2504, "Shield gegen Magic Damage"], [4401, "MR gegen DPS"]],
    support: [[3190, "Shield fürs ganze Team"], [3222, "cleanst CC vom Mitspieler"]],
  },
  AD: {
    mage: [[3157, "Armor und Stasis gegen den All-in"]],
    adc: [[3026, "Armor und zweites Leben, als eins deiner letzten Items"]],
    assassin: [[6333, "verzögert Schaden"], [3026, "Armor und zweites Leben"]],
    fighter: [[6333, "verzögert Schaden"], [3053, "Shield im All-in"], [3143, "gegen Auto-Attacks und Crit"]],
    tank: [[3143, "gegen Auto-Attacks und Crit"], [3110, "senkt Attack Speed"], [3075, "reflektiert Schaden"]],
    support: [[3190, "Shield fürs ganze Team"], [3110, "senkt Attack Speed"]],
  },
  heal: {
    mage: [[3165, "Anti-Heal"]], adc: [[3033, "Anti-Heal und Armor Pen"]], assassin: [[6609, "Anti-Heal"], [3033, "Anti-Heal"]],
    fighter: [[6609, "Anti-Heal"]], tank: [[3075, "Anti-Heal"]], support: [[3165, "Anti-Heal"], [3916, "Anti-Heal, günstig"]],
  },
  front: {
    mage: [[6653, "%-Schaden gegen viel HP"], [3135, "Magic Pen"]], adc: [[3036, "Armor Pen"], [3153, "%-Schaden auf aktuelle HP"]],
    assassin: [[6694, "Armor Pen"]], fighter: [[3071, "Armor Shred"], [3153, "%-Schaden auf aktuelle HP"]],
    tank: [[3068, "DPS im Nahkampf"]], support: [],
  },
};

// partner: der zweite Gegner auf der Botlane. Hält er fest, zählt das für deinen Build genauso wie der Schaden vom anderen.
export function adapt(me, enemy, team, items, build, partner = null) {
  const k = kind(me), out = [], seen = new Set((build?.core || []).flat());
  const add = (list, why, max = 2) => {
    for (const [id, text] of list) {
      if (!max || !items[id] || seen.has(id)) continue;
      seen.add(id); max--; out.push({ id, text, why });
    }
  };
  if (enemy) {
    const side = enemy.dmg === "AP" ? "AP" : "AD";
    // Ein ADC lebt von Attack Speed Boots, gegen einen anderen ADC lohnt der Tausch nicht.
    if (side === "AP" || (k !== "support" && k !== "adc")) add([SHOES[side]], enemy.name, 1);
    if (enemy.heal) add(RULES.heal[k], enemy.name + " hat viel Heal", 1);
    if (enemy.front) add(RULES.front[k], enemy.name + " ist tanky", 1);
    add(RULES[side][k], enemy.name + (side === "AP" ? " macht Magic Damage" : " macht Physical Damage"));
  }
  if (partner?.front) add({ adc: [[3139, "löst CC auf dir, außer Knock-ups"]], support: [[3222, "löst CC auf deinem ADC, außer Knock-ups"]] }[k] || [], partner.name + " hält euch fest", 1);
  const rest = team.filter((c) => c !== enemy);
  const heal = rest.filter((c) => c.heal), front = rest.filter((c) => c.front);
  if (heal.length) add(RULES.heal[k], heal.map((c) => c.name).join(", ") + " im Enemy Team", 1);
  if (front.length >= 2) add(RULES.front[k], "mehrere tanky Gegner", 1);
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
