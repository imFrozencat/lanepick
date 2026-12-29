// Spielplan für ein Matchup und Lernhinweise aus den eigenen Spielen.
// Zeiten gelten für Normal und Ranked in Season 2026, nicht für Swiftplay.
import { kind } from "./items.js";
import { tally } from "./score.js";

const LENGTHS = ["unter 25", "25 bis 30", "30 bis 35", "35 bis 40", "über 40"];
export const curve = (me, foe) => LENGTHS.map((label, i) => ({ label, me: me?.len?.[i] ?? null, foe: foe?.len?.[i] ?? null }));

export function stance(wr, me, foe) {
  const early = (me?.len?.[0] ?? 50) - (foe?.len?.[0] ?? 50), late = (me?.len?.[4] ?? 50) - (foe?.len?.[4] ?? 50);
  const lead = wr >= 51.5 ? "Du bist im Vorteil" : wr <= 48.5 ? "Du bist im Nachteil" : "Offenes Matchup";
  const time = early - late > 2 ? "Dein Fenster ist früh: Such den Vorteil in der Lane und beende das Spiel, bevor es lang wird."
    : late - early > 2 ? "Die Zeit spielt für dich: Bleib in der Lane auf Augenhöhe und nimm lange Spiele an."
    : "Beide sind ähnlich schnell stark: Es entscheidet, wer die Lane sauberer spielt.";
  return { lead, time, early, late, mode: wr >= 51.5 ? "push" : wr <= 48.5 ? "hold" : "even" };
}

// Wie spielt sich deine Klasse gegen die des Gegners?
function duel(me, foe) {
  const k = kind(foe), out = [];
  if (me.rng && !foe.rng) out.push("Du hast die Reichweite. Triff den Gegner jedes Mal, wenn er für einen Vasallen nach vorn muss, und geh danach zurück.");
  if (!me.rng && foe.rng) out.push("Der Gegner hat die Reichweite. Gib lieber ein paar Vasallen auf, als Leben zu verlieren, und lass die Welle zu dir kommen.");
  if (k === "assassin" || (foe.tags[0] === "Assassin")) out.push("Gegen Assassinen zählt dein Leben: Unter etwa 60 % kann ein voller Combo reichen. Geh dann lieber zurück zur Basis.");
  else if (k === "mage") out.push("Weich den Fähigkeiten seitlich aus und steh nicht hinter deinen sterbenden Vasallen, dort zielen Magier hin.");
  else if (k === "tank") out.push("Einen Tank tötest du selten allein. Hol dir Vasallen und Turmplatten und hilf früher auf der Karte.");
  else if (k === "fighter") out.push("Vermeide lange Schlagabtausche. Kurz treffen und wieder raus, bevor der Kämpfer seinen vollen Schaden bringt.");
  else if (k === "adc") out.push("Schützen sind ohne Hilfe verwundbar. Achte darauf, wann Support oder Fluchtfähigkeit fehlen.");
  if (foe.heal) out.push("Der Gegner heilt sich hoch. Kleine Treffer verpuffen, plane einen entschlossenen Angriff und kauf früh Antiheilung.");
  return out;
}

const PHASE = {
  push: { a: "Sei zuerst an der Welle und hol dir Level 2 vor dem Gegner. In dem Moment darfst du angreifen.", b: "Halte Druck, aber setz vorher ein Ward. Wer vorn steht, wird gegankt." },
  hold: { a: "Nimm nur sichere Vasallen und halte die Welle vor deinem Turm. Ohne Tod aus Level 1 bis 3 zu kommen ist ein Erfolg.", b: "Lass den Gegner pushen und ruf deinen Jungler, wenn er weit vorn steht." },
  even: { a: "Triff nur, wenn der Gegner gerade einen Vasallen holt. Wer zuerst Level 2 hat, gewinnt den ersten Schlagabtausch.", b: "Achte auf Cooldowns: Verfehlt der Gegner seine wichtigste Fähigkeit, bist du dran." },
};
const GOALS = {
  TOP: ["70 Vasallen bei Minute 10", "Höchstens ein Tod bis Minute 10", "Teleport für einen Kampf um Drache oder Larven nutzen"],
  JUNGLE: ["Erster Durchgang fertig bis etwa 3:15", "60 Lagermonster bei Minute 10", "Zu Drache und Larven 45 Sekunden vorher da sein"],
  MIDDLE: ["75 Vasallen bei Minute 10", "Höchstens ein Tod bis Minute 10", "Nach jedem Push ein Ward oder eine Hilfe auf der Seite"],
  BOTTOM: ["75 Vasallen bei Minute 10", "Höchstens ein Tod bis Minute 10", "In Teamkämpfen immer das nächste Ziel treffen, das sicher erreichbar ist"],
  UTILITY: ["Ward-Item bei jedem Aufladen benutzen", "Bei jedem Basisbesuch ein Kontroll-Ward kaufen", "45 Sekunden vor jedem Drachen Sicht legen"],
};

export function gameplan({ lane, me, foe, wr, my, their, kits, items }) {
  const s = stance(wr, my, their), p = PHASE[s.mode], jungle = lane === "JUNGLE", sup = lane === "UTILITY";
  const ult = kits.foe?.s?.[3], core = (my?.build?.core || []).map((id) => items[id]).filter(Boolean);
  // Grobe Schätzung: rund 330 Gold pro Minute, Supports deutlich weniger.
  const at = (gold) => Math.round(1 + gold / (sup ? 210 : jungle ? 310 : 330));
  const one = core[0]?.gold, two = one && core[1] ? one + core[1].gold : 0;
  const steps = [
    ["0:30 bis 3:00", jungle ? "Erster Durchgang" : "Level 1 bis 3", jungle
      ? ["Plane deinen Weg so, dass du bei der Lane endest, die am leichtesten zu ganken ist.", s.mode === "hold" ? "Meide den gegnerischen Jungler am Anfang und stell ein Ward in deinen eigenen Jungle." : "Schau beim zweiten Buff, ob du ihn im direkten Kampf stören kannst."]
      : [p.a, ...duel(me, foe).slice(0, 1)]],
    ["3:00 bis 5:00", jungle ? "Erste Ganks" : "Level 4 und 5", jungle
      ? ["Gank nur Lanes, in denen der Gegner weit vorn steht. Sonst weiter Lager holen.", "Ab 5:00 ist der erste Drache da. Komm mit Level 5 oder 6 in die Nähe."] : [p.b, ...duel(me, foe).slice(1)]],
    ["ca. 5:30 bis 8:00", sup || lane === "BOTTOM" ? "Drache und Level 6" : "Level 6", [
      ult ? `${foe.name} hat jetzt „${ult[0]}“ (Abklingzeit ${ult[1].split("/")[0]} s auf Rang 1). ${s.mode === "push" ? "Zwing sie heraus und greif danach an." : "Bleib außer Reichweite, bis sie verbraucht ist. Danach hast du dein Fenster."}` : "Rechne ab jetzt mit der ultimativen Fähigkeit des Gegners.",
      "Der erste Drache ist seit 5:00 da. Push vorher deine Welle, dann bist du als Erster dort."]],
    ["8:00 bis 14:45", "Larven, Platten, erstes Item", [
      "Die Leerenlarven kommen um 8:00 auf der oberen Flussseite. " + (lane === "BOTTOM" || sup ? "Eure Bot-Lane kann dafür im Tausch den Drachen nehmen." : "Sorg vorher für Druck in deiner Lane."),
      one ? `${core[0].name} (${one} Gold) ist ungefähr bei Minute ${at(one)} fertig. Such davor keinen großen Kampf, danach schon.` : "Dein erstes großes Item ist ungefähr bei Minute 10 fertig."]],
    ["15:00 bis 20:00", "Herold und Rotationen", [
      "Der Herold ist von 15:00 bis 19:45 da. Mit ihm öffnet ihr den ersten Turm oder eine zweite Lane.",
      ...(two && at(two) < 25 ? [`Zwei Items (dazu ${core[1].name}) hast du ungefähr bei Minute ${at(two)}.`] : []), s.late - s.early > 2 ? "Verteilt euch und tauscht Türme. Ihr müsst jetzt nichts erzwingen." : s.early - s.late > 2 ? "Nutzt den frühen Vorsprung jetzt für Türme und Drachen." : "Spielt um den nächsten Drachen und kommt gemeinsam."]],
    ["ab 20:00", "Baron und Entscheidung", ["Baron ist ab 20:00 da. Fangt ihn nur an, wenn ihr mehr Spieler lebend habt oder die Sicht gehört euch.",
      kind(me) === "adc" || kind(me) === "mage" ? "Bleib hinter deiner Frontline und lauf nie allein in unbeleuchtete Gebiete." : kind(me) === "assassin" ? "Warte in Kämpfen, bis die wichtigste Kontrolle des Gegners benutzt ist, und geh dann auf den Schützen oder Magier." : kind(me) === "support" ? "Bleib bei dem Mitspieler, der am weitesten vorn ist, und halte deine Fähigkeiten für ihn bereit." : "Du gehst voran. Starte den Kampf erst, wenn dein Team dir folgen kann.",
      "Nach einem gewonnenen Kampf immer ein Ziel nehmen: Baron, Drache, Inhibitor oder Turm."]],
  ];
  return { ...s, steps, goals: GOALS[lane], curve: curve(my, their) };
}

// Was fällt in den eigenen Spielen auf? Nur Aussagen mit genug Spielen dahinter.
export function focus(games) {
  const out = [], avg = (r, f) => r.reduce((s, g) => s + (g[f] || 0), 0) / r.length;
  const full = games.filter((g) => g.k != null);
  if (full.length < 15) return out;
  const win = full.filter((g) => g.win), loss = full.filter((g) => !g.win), n1 = (x) => x.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  if (win.length && loss.length && avg(loss, "d") - avg(win, "d") >= 1.5)
    out.push(["Weniger sterben", `In Niederlagen stirbst du ${n1(avg(loss, "d"))}-mal, in Siegen ${n1(avg(win, "d"))}-mal. Geh nach dem zweiten Tod bewusst auf Nummer sicher.`]);
  const farm = full.filter((g) => g.lane !== "UTILITY" && g.csd != null);
  if (farm.length >= 15 && avg(farm, "csd") <= -8)
    out.push(["Mehr Vasallen", `Du liegst im Schnitt ${Math.round(-avg(farm, "csd"))} Vasallen hinter deinem Gegner. Zehn Minuten im Übungsmodus vor dem ersten Spiel helfen am schnellsten.`]);
  const recent = full.slice(0, 50), kinds = new Set(recent.map((g) => g.champ));
  if (recent.length >= 30 && kinds.size > recent.length / 3)
    out.push(["Weniger Champions", `In den letzten ${recent.length} Spielen hast du ${kinds.size} verschiedene Champions gespielt. Mit drei bis fünf lernst du Matchups viel schneller.`]);
  // Weiterspielen direkt nach einer Niederlage: nächstes Spiel innerhalb von zwei Stunden.
  const line = [...full].sort((a, b) => a.ts - b.ts), after = line.filter((g, i) => i && !line[i - 1].win && g.ts - line[i - 1].ts < 72e5);
  const t = tally(after), all = tally(full);
  if (t.n >= 12 && t.wr < all.wr - 5) out.push(["Pause nach Niederlagen", `Direkt nach einer Niederlage gewinnst du ${Math.round(t.wr)} %, insgesamt ${Math.round(all.wr)} %. Eine kurze Pause lohnt sich.`]);
  return out;
}
