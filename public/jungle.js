// Typischer Weg des gegnerischen Junglers aus den Camp-Zeiten von Season 2026:
// Buffs, Wolves, Raptors 0:55, Gromp, Krugs 1:07, Scuttle 2:55, Full Clear rund 3:00. Buffs kommen nach 5:00 wieder, kleine Camps nach 2:15.
// first = Seite, auf der er startet ("top" oder "bot"). Zonen wie in laning.js.
export function route(first) {
  const a = first === "top" ? { jg: "E", rv: "R", lane: "T", n: "Topside" } : { jg: "e", rv: "r", lane: "U", n: "Botside" };
  const b = first === "top" ? { jg: "e", rv: "r", lane: "U", n: "Botside" } : { jg: "E", rv: "R", lane: "T", n: "Topside" };
  return [
    { from: 0, to: 2, title: `First Clear auf der ${a.n}`, zones: { [a.jg]: 1 }, text: `Er startet beim Buff auf der ${a.n}. Bis etwa 2:00 droht kaum Gefahr, außer bei einem Invade oder Cheese.` },
    { from: 2, to: 3, title: `Wechsel auf die ${b.n}`, zones: { [b.jg]: 1, M: 0.4 }, text: "Level 3 ist er nach dem dritten Camp. Frühe Ganker wie Jarvan oder Elise kommen jetzt direkt, oft Mid." },
    { from: 3, to: 4, title: `Erster Gank von der ${b.n}`, zones: { [b.rv]: 1, [b.lane]: 0.8, M: 0.7 }, text: `Full Clear fertig, Scuttle seit 2:55 da. Das ist das gefährlichste Fenster für ${b.lane === "T" ? "Top" : "Bot"} und Mid.` },
    { from: 4, to: 6, title: `Zurück auf die ${a.n}`, zones: { [a.jg]: 1, [a.rv]: 0.7, [a.lane]: 0.5 }, text: `Nach dem Recall stehen die kleinen Camps auf der ${a.n} wieder. Ab 5:00 lebt der erste Dragon.` },
    { from: 6, to: 8, title: "Zweiter Buff-Umlauf, Level 6", zones: { [b.jg]: 0.7, r: 0.8, M: 0.6 }, text: "Die Buffs kommen rund um 6:00 bis 8:00 wieder. Mit R werden Ganks deutlich stärker, Dragon ist offen." },
    { from: 8, to: 14, title: "Void Grubs und Dragon", zones: { R: 1, r: 0.7, M: 0.5, E: 0.4, e: 0.4 }, text: "Er spielt um Objectives. Die Lane neben dem nächsten Objective ist am meisten in Gefahr." },
  ];
}
export const phaseAt = (first, minute) => route(first).findLast((p) => minute >= p.from);

const WHERE = {
  TOP: { ganks: "River-Bush, Tri-Bush und später Lane-Gank hinter deinem Rücken", wards: ["Bis 2:45 River-Bush oder Tri-Bush warden, je nachdem auf welcher Seite du stehst.", "Beim Pushen tief in den Enemy Jungle Topside warden, dann siehst du ihn 10 Sekunden früher.", "Vor 8:00 einen Control Ward an den Grubs-Eingang."], safe: "Gefährlich ist es, wenn er auf der Botside gestartet ist. Dann endet sein Clear oben." },
  MIDDLE: { ganks: "beide River-Bushes und den Raptors-Eingang", wards: ["Um 2:40 die Seite warden, auf der sein Clear endet, und dich in der Lane auf die andere Seite stellen.", "Mit Wave-Prio den Raptors-Eingang warden: Damit deckst du seinen Weg auf beide Seiten auf.", "Control Ward in den River-Bush auf der Seite des nächsten Objectives."], safe: "Mid ist auf beiden Wegen dran. Steh immer auf der Seite, auf der dein Ward liegt." },
  BOTTOM: { ganks: "River-Bush, Tri-Bush und durch die Lane-Bushes", wards: ["Der Support wardet bis 2:45 den River-Bush, du hältst dein Trinket für den Tri-Bush.", "Beim Pushen den Dragon-Eingang warden.", "Siehst du ihn Topside, ist das euer Fenster für All-in, Plates oder Dragon."], safe: "Gefährlich ist es, wenn er auf der Topside gestartet ist. Dann endet sein Clear unten." },
  UTILITY: { ganks: "River-Bush, Tri-Bush und durch die Lane-Bushes", wards: ["Bis 2:45 den River-Bush warden, danach den Tri-Bush.", "Beim ersten Recall einen Control Ward für den Dragon-Eingang kaufen.", "Mit Lane-Prio in den Enemy Jungle Botside warden, aber nur wenn Mid mitlaufen kann."], safe: "Gefährlich ist es, wenn er auf der Topside gestartet ist. Dann endet sein Clear unten." },
  JUNGLE: { ganks: "deinen eigenen Buff auf der schwachen Seite", wards: ["Bei 0:55 deinen Buff-Eingang warden, wenn er ein starker Invader ist.", "Nach deinem Clear den Scuttle auf der Seite nehmen, wo deine Lane Prio hat.", "Tiefe Wards an seine Raptors oder Wolves zeigen dir jeden Seitenwechsel."], safe: "Siehst du ihn auf einer Seite, nimm Camps, Scuttle oder Objective auf der anderen." },
};
export function tracking(lane, first, jungler, kit, stats) {
  const w = WHERE[lane], out = [];
  if (jungler) {
    const early = stats?.len?.[0], late = stats?.len?.[4], cc = (kit?.s || []).map((s, i) => [s, "QWER"[i]]).filter(([s]) => s[2]?.includes("CC")).map(([, k]) => k);
    if (early != null && late != null) out.push(early - late > 2 ? `${jungler.name} ist früh stark. Rechne schon ab 2:15 mit Ganks und gib keine unnötige Lane-Position.` : late - early > 2 ? `${jungler.name} skaliert eher. Oft kommt erst nach dem Full Clear ein Gank, bis dahin farmt er.` : `${jungler.name} ist früh und spät ähnlich stark, er richtet sich nach der offensten Lane.`);
    if (cc.length) out.push(`Hard CC auf ${cc.join(" und ")}. Heb Flash oder deinen Escape genau dafür auf.`);
  }
  return { ...w, champ: out, read: ["Kommt Top oder Bot auffällig spät in die Lane, hat dort jemand geleasht: Auf der Seite ist er gestartet.", "Schau um 3:00 auf seinen CS im Scoreboard: Rund 24 heißt Full Clear, deutlich weniger heißt, er sucht einen frühen Gank.", "Taucht er auf der Map auf, hast du auf der anderen Seite rund 20 bis 30 Sekunden Ruhe. Genau dann traden oder pushen."] };
}
