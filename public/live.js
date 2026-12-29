// Live-Daten aus Champ Select und laufendem Game in den Draft übersetzen.
const ROLES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
export const PARTNER = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" };

// Rollen des Gegnerteams sind in der Champ Select unbekannt. Gewählt wird die Verteilung, die nach gespielten Lanes am wahrscheinlichsten ist.
export function guessRoles(team, lanes) {
  const known = {}, open = [];
  for (const p of team.slice(0, 5)) if (p.c) ROLES.includes(p.l) && !known[p.l] ? (known[p.l] = p.c) : open.push(p);
  const share = (p, r) => { const n = lanes[r]?.[p.c]?.n || 0, all = ROLES.reduce((s, x) => s + (lanes[x]?.[p.c]?.n || 0), 0); return Math.log((n + 1) / (all + 5)) + (p.smite ? (r === "JUNGLE" ? 6 : -6) : 0); };
  let best = { s: -Infinity, map: {} };
  const walk = (i, map, s) => {
    if (i === open.length) { if (s > best.s) best = { s, map: { ...map } }; return; }
    for (const r of ROLES) if (!known[r] && !map[r]) { map[r] = open[i].c; walk(i + 1, map, s + share(open[i], r)); delete map[r]; }
  };
  walk(0, {}, 0);
  return { ...best.map, ...known };
}

export function fromLive(d, lanes, lane) {
  const role = ROLES.includes(d.me?.l) ? d.me.l : null;
  const mine = role || Object.entries(guessRoles([d.me || {}, ...d.allies], lanes)).find(([, c]) => c === d.me?.c)?.[0] || lane;
  const foe = guessRoles(d.foes, lanes), ally = guessRoles([{ ...d.me, l: mine }, ...d.allies], lanes), p = PARTNER[mine];
  // Custom Games mit weniger als fünf Gegnern, zum Beispiel 1v1: Wer da ist, ist dein Gegner, auch wenn er sonst woanders spielt.
  const few = d.foes.length < 5 ? d.foes.map((x) => x.c).filter(Boolean) : [];
  const enemy = foe[mine] || few.find((c) => c !== (p && few.length > 1 ? foe[p] : 0)) || null, foe2 = (p && foe[p] !== enemy && foe[p]) || null, mate = (p && ally[p]) || null;
  return { lane: mine, pick: d.me?.c || null, enemy, foe2, mate, jgl: (foe.JUNGLE !== enemy || mine === "JUNGLE") && foe.JUNGLE || null, bans: d.bans || [],
    allies: d.allies.map((x) => x.c).filter((c) => c && c !== mate), foes: d.foes.map((x) => x.c).filter((c) => c && c !== enemy && c !== foe2) };
}
