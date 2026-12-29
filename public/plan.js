// Spielplan für ein Matchup und Lernhinweise aus den eigenen Spielen.
// Zeiten gelten für Normal und Ranked in Season 2026, nicht für Swiftplay.
import { kind } from "./items.js";
import { tally } from "./score.js";
import { laneStats, laneResult } from "./laning.js";

const LENGTHS = ["unter 25", "25 bis 30", "30 bis 35", "35 bis 40", "über 40"], KEYS = "QWER";
export const curve = (me, foe) => LENGTHS.map((label, i) => ({ label, me: me?.len?.[i] ?? null, foe: foe?.len?.[i] ?? null }));

// Wer gewinnt was? Lane und Solo Kill kommen von OP.GG, sonst wird aus der frühen Winrate geschätzt.
export function stance(wr, me, foe, advice) {
  const early = (me?.len?.[0] ?? 50) - (foe?.len?.[0] ?? 50), late = (me?.len?.[4] ?? 50) - (foe?.len?.[4] ?? 50);
  const guess = early > 2 ? "me" : early < -2 ? "foe" : "even", lane = advice?.lane || guess;
  const lead = wr >= 51.5 ? "Du bist im Vorteil" : wr <= 48.5 ? "Du bist im Nachteil" : "Offenes Matchup";
  const time = early - late > 2 ? "Dein Fenster ist early: Hol dir in der Lane einen Lead und beende das Game, bevor es lang wird."
    : late - early > 2 ? "Du outscalest: Geh even aus der Lane und nimm lange Games an."
    : "Beide sind ähnlich schnell stark: Es entscheidet, wer die Lane sauberer spielt.";
  return { lead, time, early, late, lane, solo: advice?.solo || null, sure: Boolean(advice?.lane), mode: lane === "me" ? "push" : lane === "foe" ? "hold" : "even" };
}

const cd = (s) => Number(String(s?.[1]).split("/")[0]) || 0;
const label = (s, i) => `${KEYS[i]} (${s[0]})`;
// Der wichtigste Skill ohne R: Escape, CC oder Schutz mit dem längsten Cooldown.
export function keySpell(kit) {
  const list = (kit?.s || []).slice(0, 3).map((s, i) => ({ s, i, cd: cd(s) })).filter((x) => x.cd >= 8 && x.s[2]?.some((t) => ["Mobility", "CC", "Stealth", "Untargetable", "Shield", "Block"].includes(t)));
  const rank = (x) => x.cd + (x.s[2].includes("CC") ? 3 : 0) + (x.s[2].includes("Mobility") ? 3 : 0);
  const x = list.sort((a, b) => rank(b) - rank(a))[0];
  return x ? { key: KEYS[x.i], name: x.s[0], cd: x.cd, tags: x.s[2] } : null;
}
const firsts = (order) => (order ? [...order.slice(0, 3)].join(" > ") : "");

// Wie spielt sich deine Klasse gegen die des Gegners?
function duel(me, foe) {
  const k = kind(foe), out = [];
  if (me.range - foe.range >= 100) out.push(`Du hast mehr Range (${me.range} gegen ${foe.range}). Auto-Attack jedes Mal, wenn er für einen Last Hit nach vorn muss, dann sofort wieder raus.`);
  else if (foe.range - me.range >= 100) out.push(`Er hat mehr Range (${foe.range} gegen ${me.range}). Gib lieber ein paar CS auf, als HP zu verlieren, und lass die Wave zu dir kommen.`);
  else out.push("Eure Range ist ähnlich. Es zählt, wer seine Skills zuerst sauber trifft.");
  if (k === "assassin" || foe.tags[0] === "Assassin") out.push("Gegen Assassins zählt deine HP: Unter etwa 60 % reicht oft eine volle Combo. Dann lieber Recall.");
  else if (k === "mage") out.push("Weich Skillshots seitlich aus und steh nicht hinter sterbenden Minions, da zielen Mages hin.");
  else if (k === "tank") out.push("Einen Tank killst du selten solo. Hol dir CS und Plates und hilf früher auf der Map.");
  else if (k === "fighter") out.push("Keine Extended Trades. Kurz rein, wieder raus, bevor der Fighter seinen vollen Schaden bringt.");
  else if (k === "adc") out.push("ADCs sind ohne Peel verwundbar. Achte darauf, wann Support oder Escape fehlen.");
  if (foe.heal) out.push("Er heilt sich hoch, kleiner Poke verpufft. Plan einen echten All-in und kauf früh Anti-Heal.");
  return out;
}

const WAVE = {
  push: ["Push die ersten zwei Waves schnell, dann hast du zuerst Level 2 und damit den ersten starken Trade.", "Crash die Cannon Wave (Wave 3) in seinen Tower. Danach Ward setzen, roamen oder Recall.", "Bist du klar vorn: Freeze kurz vor deinem Tower. Er muss sich dann weit nach vorn wagen."],
  even: ["Match seinen Push, damit er nicht allein Level 2 bekommt.", "Bau einen Slow Push über zwei bis drei Waves auf und crash mit der Cannon Wave. Das ist dein sauberster Recall.", "Trade nur, wenn deine Wave größer ist. Sonst machen seine Minions mehr Schaden als er."],
  hold: ["Lass ihn pushen und last hitte unter Tower. Drei verlorene CS sind besser als ein Tod.", "Halte die Wave vor deinem Tower (Freeze), indem du drei bis vier Caster Minions mehr stehen lässt.", "Recall, wenn er gerade gecrasht hat. Dann bounct die Wave zu dir zurück und du verlierst kaum CS."],
};
const PHASE = {
  push: { a: "Sei zuerst an der Wave. Mit Level 2 vor ihm darfst du direkt rein.", b: "Halte Druck, aber erst nach dem Ward. Wer vorn steht, wird gegankt.", w: "Overextend ohne Vision ist der häufigste Weg, eine gewonnene Lane zu verlieren." },
  hold: { a: "Nimm nur sichere CS. Ohne Tod aus Level 1 bis 3 zu kommen ist schon ein Erfolg.", b: "Lass ihn pushen und ping deinen Jungler, sobald er weit vorn steht.", w: "Nimm keine Trades, nur weil er dich trifft. Er gewinnt sie im Moment." },
  even: { a: "Trade nur, wenn er gerade für einen Last Hit stehen bleibt.", b: "Zähl Cooldowns: Verfehlt er seinen wichtigsten Skill, bist du dran.", w: "Der erste Fehler entscheidet. Kein All-in ohne Flash oder Ignite-Vorteil." },
};
const ROAM = {
  TOP: ["Teleport zuerst für die Lane sparen, ab 5:00 für Dragon-Fights unten.", "Nach einem Crash kannst du mit dem Jungler Scuttle oder Grubs spielen.", "Ab dem ersten Tower: Splitpush auf der Seite, auf der gerade kein Objective spawnt."],
  JUNGLE: ["Gank Lanes, die zu dir gepusht sind oder Hard CC haben. Eine Wave unter dem Enemy Tower ist kein Gank wert.", "Nach jedem gelungenen Gank etwas mitnehmen: Plates, Scuttle, Dragon oder ein Camp.", "Hinten? Tausch Seiten: Ist er bei Dragon, nimm Grubs oder seine Camps oben."],
  MIDDLE: ["Roam nur nach einem Crash. Sonst verlierst du eine Wave und Plates.", "Folge jedem Move deines Junglers in den River, wenn du Prio hast. Ohne Prio pingen statt laufen.", "Verschwindet er, sofort beide Seiten pingen und seine Wave crashen."],
  BOTTOM: ["Spielt um Wave-Prio vor jedem Dragon: 60 Sekunden vorher pushen, dann Vision.", "Nach dem ersten Tower mit dem Support auf Mid swappen. Dort farmst du sicherer.", "Geht der Enemy Support roamen, ist das euer 2v1-Fenster."],
  UTILITY: ["Roam Mid, wenn deine Wave gecrasht ist oder dein ADC recallt. Nie, wenn er allein unter Tower steht.", "Vor Dragon und Grubs 60 Sekunden früher Vision holen, nie allein.", "Matcht der Enemy Support jeden Roam? Dann bleib und spiel das 2v1, sobald er weg ist."],
};
export const CS10 = { TOP: 70, JUNGLE: 60, MIDDLE: 75, BOTTOM: 75 };
const GOALS = {
  TOP: [`${CS10.TOP} CS bei Minute 10`, "Höchstens ein Tod vor Minute 10", "Ein guter Teleport für Dragon oder Grubs"],
  JUNGLE: ["Full Clear bis etwa 3:00 bis 3:15", `${CS10.JUNGLE} CS bei Minute 10`, "45 Sekunden vor Dragon und Grubs in der Nähe sein"],
  MIDDLE: [`${CS10.MIDDLE} CS bei Minute 10`, "Höchstens ein Tod vor Minute 10", "Nach jedem Crash: Ward, Roam oder Recall"],
  BOTTOM: [`${CS10.BOTTOM} CS bei Minute 10`, "Höchstens ein Tod vor Minute 10", "In Teamfights immer das nächste sichere Target hitten"],
  UTILITY: ["Trinket nie auf zwei Ladungen liegen lassen", "Bei jedem Recall ein Control Ward", "45 Sekunden vor jedem Dragon Vision legen"],
};
const FIGHT = {
  adc: "Bleib hinter deiner Frontline und hit, was in Range ist. Nicht für den Carry nach vorn laufen.", mage: "Bleib hinter der Frontline und nutz deine Range. Nie allein in dunkle Gebiete facechecken.",
  assassin: "Warte, bis der wichtigste CC des Gegners down ist, dann von der Seite auf ADC oder Mage.", support: "Peel für den stärksten Mitspieler und heb deinen CC für den auf, der ihn diven will.",
  tank: "Du startest den Fight. Engage erst, wenn dein Team in Range zum Followen ist.", fighter: "Komm nach dem ersten Engage dazu oder zwing mit Splitpush zwei Gegner auf deine Seite.",
};

export function gameplan({ lane, me, foe, wr, my, their, kits, items, advice, record }) {
  const s = stance(wr, my, their, advice), p = PHASE[s.mode], jungle = lane === "JUNGLE", sup = lane === "UTILITY", duo = sup || lane === "BOTTOM";
  const ult = kits.foe?.s?.[3], mine = kits.me?.s?.[3], theirKey = keySpell(kits.foe), myKey = keySpell(kits.me), core = (my?.build?.core || []).map((id) => items[id]).filter(Boolean);
  // Grobe Schätzung: rund 330 Gold pro Minute, Supports deutlich weniger.
  const at = (gold) => Math.round(1 + gold / (sup ? 210 : jungle ? 310 : 330));
  const one = core[0]?.gold, two = one && core[1] ? one + core[1].gold : 0, d = duel(me, foe);
  const window = theirKey ? `Track sein ${theirKey.key} (${theirKey.name}, ${theirKey.tags.join(", ")}). Ist es down, hast du auf Rank 1 rund ${Math.round(theirKey.cd)} Sekunden Zeit für deinen Trade.` : "Er hat keinen Skill mit langem Cooldown, der ihn rettet. Such den Trade, sobald er etwas für die Wave benutzt.";
  const save = myKey ? `Benutz dein ${myKey.key} (${myKey.name}) nicht für die Wave. Es ist ${myKey.tags.includes("Mobility") ? "dein Escape" : myKey.tags.includes("CC") ? "dein CC gegen Gank und All-in" : "dein Schutz"} und braucht ${Math.round(myKey.cd)} Sekunden.` : "Heb Flash für den ersten Gank auf.";
  const verdict = s.lane === "me" ? `Die Lane gehört eher dir${s.solo === "me" ? ", auch im 1v1" : s.solo === "foe" ? ", im 1v1 ist er aber gefährlicher" : ""}. Spiel um Wave-Prio und nimm Trades aktiv.`
    : s.lane === "foe" ? `Die Lane gehört eher ${foe.name}${s.solo === "me" ? ", im 1v1 hast du aber Chancen" : s.solo === "foe" ? ", auch im 1v1" : ""}. Spiel safe, bis dein Spike kommt.`
    : `Die Lane ist even${s.solo === "me" ? ", im 1v1 bist du stärker" : s.solo === "foe" ? `, im 1v1 ist ${foe.name} stärker` : ""}. Saubere Trades und bessere Waves entscheiden.`;
  const phases = [
    { time: "0:30 bis 3:00", title: jungle ? "First Clear" : "Level 1 bis 3", do: jungle
      ? ["Plan deinen Weg so, dass du bei der Lane endest, die am leichtesten zu ganken ist.", s.mode === "hold" ? "Start auf der Seite, auf der er nicht invaden kann, und ward deinen Buff-Eingang." : "Wenn deine Laner Prio haben, contest den zweiten Buff oder den Scuttle um 2:55."]
      : [p.a, ...d.slice(0, 1), `Level 2 kommt ${duo ? "mit dem dritten Melee Minion der zweiten Wave (insgesamt 9)" : "mit dem ersten Melee Minion der zweiten Wave (insgesamt 7)"}. Wer es zuerst hat, gewinnt den Trade.`],
      watch: jungle ? ["Ein verlorener Fight im First Clear kostet dich Tempo bis Level 6."] : [...d.slice(1, 2), ...(my?.build?.order && their?.build?.order ? [`Seine ersten Skills sind meist ${firsts(their.build.order)}, deine ${firsts(my.build.order)}.`] : [])] },
    { time: "3:00 bis 5:00", title: jungle ? "Erste Ganks" : "Level 4 und 5, erster Gank", do: jungle
      ? ["Gank nur Lanes, in denen der Gegner overextendet. Sonst weiter clearen.", "Dragon lebt ab 5:00. Komm mit Level 5 oder 6 in die Nähe."] : ["Leg spätestens um 2:45 deinen Ward. Um 3:00 ist der Full Clear fertig und der erste Gank möglich.", p.b],
      watch: jungle ? [window] : [save, p.w] },
    { time: "ca. 5:30 bis 8:00", title: "Level 6 und erster Dragon", do: [
      mine ? `Dein R (${mine[0]}) hat ${mine[1].split("/")[0]} Sekunden Cooldown auf Rank 1. ${s.mode === "hold" ? "Nutz es zum Turnen, wenn er dich all-innt." : "Such damit den ersten echten All-in."}` : "Such mit R den ersten echten All-in.",
      "Push deine Wave vor dem Dragon, dann bist du zuerst im River."],
      watch: [ult ? `Sein R (${ult[0]}, ${ult[1].split("/")[0]} s). ${s.mode === "push" ? "Bait es raus und geh danach rein." : "Bleib außer Range, bis es gezogen ist. Danach hast du dein Fenster."}` : "Rechne ab jetzt mit seinem R.", ...d.slice(2)] },
    { time: "8:00 bis 14:45", title: "Void Grubs, Plates, erstes Item", do: [
      "Void Grubs spawnen um 8:00 im oberen River. " + (duo ? "Als Botlane könnt ihr dafür Dragon tauschen." : "Hol dir vorher Prio."),
      one ? `${core[0].name} (${one} Gold) hast du etwa bei Minute ${at(one)}. Das ist dein erster Item Spike, such danach den Fight.` : "Dein erstes großes Item kommt etwa bei Minute 10."],
      watch: [s.early < -2 ? "Er hat early mehr Power. Kein 50/50-Fight vor deinem ersten Item." : "Verschenk den Lead nicht mit einem Tower Dive ohne Wave.", "Plates geben auch bei halben Pushes Gold. Lauf nach einem Kill erst zur Wave, nicht zum nächsten Fight."] },
  ];
  const later = [
    { time: "15:00 bis 20:00", title: "Herald und Rotationen", do: [
      "Herald ist von 15:00 bis 19:45 da. Öffne damit den ersten Tower oder eine zweite Lane.",
      ...(two && at(two) < 25 ? [`Zwei Items (dazu ${core[1].name}) hast du etwa bei Minute ${at(two)}.`] : []),
      s.late - s.early > 2 ? "Tauscht Tower und erzwingt nichts. Ihr outscalet." : s.early - s.late > 2 ? "Macht aus dem Lead jetzt Tower und Dragons, er wird sonst kleiner." : "Spielt gemeinsam um den nächsten Dragon."], watch: ["Nicht zu fünft ARAMen, während zwei Sidelanes in eure Tower laufen."] },
    { time: "ab 20:00", title: "Baron und Closing", do: ["Baron lebt ab 20:00. Startet ihn nur mit mehr Spielern oder klarer Vision.", FIGHT[kind(me)], "Nach jedem gewonnenen Fight ein Objective: Baron, Dragon, Inhibitor oder Tower."], watch: ["Ein Death Timer über 30 Sekunden kostet meist ein Objective. Kein Solo-Facecheck.", foe.front ? `${foe.name} ist Frontline. Hit das nächste Target, statt an ihm vorbeizulaufen.` : `Weißt du nicht, wo ${foe.name} ist, rechne mit einem Flank.`] },
  ];
  const keys = [verdict, window, s.time];
  if (record?.n >= 3 && record.lost !== record.won) keys.push(record.lost > record.won ? `Du hast diese Lane bisher in ${record.lost} von ${record.n} Games verloren. Spiel die ersten fünf Minuten bewusst ruhiger.` : `Du hast diese Lane in ${record.won} von ${record.n} Games gewonnen. Mach es wie bisher.`);
  return { ...s, verdict, keys, phases, later, waves: WAVE[s.mode], roam: ROAM[lane], goals: GOALS[lane], fight: FIGHT[kind(me)], theirKey, myKey, curve: curve(my, their),
    meters: [["Lane", { me: 1, even: 0, foe: -1 }[s.lane] * 0.7, s.sure ? "OP.GG" : "geschätzt"], ...(s.solo ? [["Solo Kill", { me: 1, even: 0, foe: -1 }[s.solo] * 0.7, "OP.GG"]] : []),
      ["Early Game", s.early / 8, "Winrate unter 25 Min."], ["Late Game", s.late / 8, "Winrate über 40 Min."], ["Matchup gesamt", (wr - 50) / 6, "Winrate"]].map(([n, v, src]) => [n, Math.max(-1, Math.min(1, v)), src]) };
}

// Was fällt in den eigenen Spielen auf? Nur Aussagen mit genug Spielen dahinter, das Wichtigste zuerst.
export function focus(games, tl = {}) {
  const out = [], avg = (r, f) => r.reduce((s, g) => s + (g[f] || 0), 0) / r.length;
  const full = games.filter((g) => g.k != null);
  if (full.length < 15) return out;
  const win = full.filter((g) => g.win), loss = full.filter((g) => !g.win), n1 = (x) => x.toLocaleString("de-DE", { maximumFractionDigits: 1 });
  if (win.length && loss.length && avg(loss, "d") - avg(win, "d") >= 1.5)
    out.push(["Weniger sterben", `In Losses stirbst du ${n1(avg(loss, "d"))}-mal, in Wins ${n1(avg(win, "d"))}-mal. Spiel nach dem zweiten Tod bewusst safe.`]);
  const st = laneStats(full, tl);
  if (st.deaths >= 8 && st.ganked / st.deaths >= 0.45)
    out.push(["Ganks früher sehen", `Bei ${st.ganked} von ${st.deaths} frühen Toden war der Enemy Jungler dabei. Der Tab „Enemy Jungle“ im Spielplan zeigt dir die gefährlichen Minuten.`]);
  const farm = full.filter((g) => g.lane !== "UTILITY" && g.csd != null);
  if (farm.length >= 15 && avg(farm, "csd") <= -8)
    out.push(["Mehr CS", `Du liegst im Schnitt ${Math.round(-avg(farm, "csd"))} CS hinter deinem Gegner. Zehn Minuten im Practice Tool vor dem ersten Game helfen am schnellsten.`]);
  const laned = full.map((g) => [g, laneResult(g, tl)]).filter(([, r]) => r != null), ahead = laned.filter(([, r]) => r > 0).map(([g]) => g), behind = laned.filter(([, r]) => r < 0).map(([g]) => g);
  if (ahead.length >= 10 && tally(ahead).wr < 58) out.push(["Leads besser nutzen", `Gewinnst du die Lane, gewinnst du nur ${Math.round(tally(ahead).wr)} % der Games. Nimm nach dem Lead Tower und Objectives statt weiterer Kills.`]);
  if (laned.length >= 15 && behind.length / laned.length > 0.55) out.push(["Lane stabilisieren", `Du verlierst ${behind.length} von ${laned.length} Lanes. Schau vor dem Game im Spielplan auf die Wave-Tipps und spiel Level 1 bis 3 ruhiger.`]);
  if (st.pinks != null && st.details >= 15 && st.pinks < 1) out.push(["Mehr Control Wards", `Du setzt im Schnitt ${n1(st.pinks)} Control Wards pro Game. Nimm dir einen pro Recall vor, 75 Gold sind billiger als ein Tod.`]);
  const side = (id) => tally(full.filter((g) => g.x?.s === id)), blue = side(100), red = side(200);
  if (blue.n >= 15 && red.n >= 15 && Math.abs(blue.wr - red.wr) >= 12) out.push([`Schwächer auf der ${blue.wr < red.wr ? "Blue" : "Red"} Side`, `Blue Side ${Math.round(blue.wr)} %, Red Side ${Math.round(red.wr)} %. Achte dort besonders auf Kamera und Ward-Plätze.`]);
  const recent = full.slice(0, 50), kinds = new Set(recent.map((g) => g.champ));
  if (recent.length >= 30 && kinds.size > recent.length / 3)
    out.push(["Kleinerer Champion-Pool", `In den letzten ${recent.length} Games hast du ${kinds.size} verschiedene Champions gespielt. Mit drei bis fünf lernst du Matchups viel schneller.`]);
  // Weiterspielen direkt nach einer Niederlage: nächstes Spiel innerhalb von zwei Stunden.
  const line = [...full].sort((a, b) => a.ts - b.ts), after = line.filter((g, i) => i && !line[i - 1].win && g.ts - line[i - 1].ts < 72e5);
  const t = tally(after), all = tally(full);
  if (t.n >= 12 && t.wr < all.wr - 5) out.push(["Pause nach Losses", `Direkt nach einem Loss gewinnst du ${Math.round(t.wr)} %, insgesamt ${Math.round(all.wr)} %. Eine kurze Pause lohnt sich.`]);
  return out;
}

// Botlane als 2 gegen 2. Winrates kommen von OP.GG, die Tipps richten sich nach der Art des Supports.
const SUPPORT = { engage: [12, 89, 111, 53, 412, 526, 497, 555, 32, 57, 80, 164, 78, 35, 60], peel: [201, 44, 223, 98, 3], enchanter: [16, 37, 40, 43, 117, 267, 350, 902, 147, 26, 888, 432, 235], poke: [63, 99, 101, 143, 161, 142, 910, 50, 25, 518, 22, 7, 517] };
export const supportType = (id) => Object.keys(SUPPORT).find((k) => SUPPORT[k].includes(Number(id))) || null;
const VERSUS = {
  peel: "Enemy Support schützt seinen ADC: Lange All-ins verpuffen. Kurze Trades und Druck auf die Wave bringen mehr.",
  enchanter: "Enemy Support heilt oder shieldet: Poke allein reicht nicht. Sucht früh, am besten mit Level 2 oder 3, den All-in, bevor er skaliert.",
  poke: "Enemy Support pokt: Bewegt euch seitlich, gebt lieber einzelne CS auf und engagt, wenn seine Skills down sind. Er ist meist sehr squishy.",
};
// Hooks bleiben an Minions hängen. Leona, Rell, Rakan oder Alistar kommen trotzdem durch, da hilft nur Abstand.
const HOOKS = [53, 111, 412, 555, 32, 60];
const versusSup = (id) => (supportType(id) !== "engage" ? VERSUS[supportType(id)] : HOOKS.includes(Number(id)) ? "Enemy Support will euch fangen: Bleibt hinter euren Minions, steht nie beide in einer Linie und tradet, sobald der Skill verfehlt."
  : "Enemy Support will auf euch drauf: Minions halten das nicht auf. Haltet Abstand, bis der Engage benutzt ist, und tradet dann.");
// Dieselbe Lane, zwei Aufgaben: was du als ADC und was du als Support tust.
const ROLE = {
  engage: { BOTTOM: (s) => `${s} engagt: Bleib so nah, dass du sofort folgen kannst, und halt deine HP hoch. Level 2 ist euer bester Moment.`, UTILITY: (s, a) => `Du engagst: Geh erst rein, wenn ${a} in Range ist und eure Wave nicht kleiner ist. Level 2 ist euer bester Moment.` },
  peel: { BOTTOM: (s) => `${s} beschützt dich: Lass den Gegner reinkommen, bleib dahinter und dreht den Fight dann um.`, UTILITY: (s, a) => `Du peelst: Heb deinen CC für den auf, der auf ${a} geht, statt selbst nach vorn zu laufen.` },
  enchanter: { BOTTOM: (s) => `${s} stärkt dich: Trade kurz, solange Shield, Heal oder Buff bereit ist. Even aus der Lane reicht, danach skaliert ihr.`, UTILITY: (s, a) => `Du stärkst ${a}: Setz Shield, Heal oder Buff zu Beginn eines Trades ein, nicht erst am Ende. Even aus der Lane reicht, danach skaliert ihr.` },
  poke: { BOTTOM: (s) => `${s} pokt: Last hitte ruhig weiter und haltet die Wave in der Mitte. Sind die Gegner unter etwa 60 % HP, geht ihr zusammen rein.`, UTILITY: (s, a) => `Du pokst: Triff sie, wenn sie für einen Last Hit nach vorn müssen. Teil dir dein Mana ein und geh mit ${a} rein, sobald sie unter etwa 60 % HP sind.` },
};
const TOGETHER = {
  engage: "Euer Support engagt: Der ADC muss sofort folgen können, also vorher Wave und HP prüfen. Level 2 ist euer bester Moment.",
  peel: "Euer Support peelt: Lasst den Gegner reinkommen und dreht den Fight dann um.",
  enchanter: "Euer Support stärkt den ADC: Geht even aus der Lane, kurze Trades mit Shield oder Heal, danach skaliert ihr.",
  poke: "Euer Support pokt: Haltet die Wave in der Mitte oder leicht vorn und nehmt HP raus, bevor ihr all-innt.",
};
export function duoPlan({ lane, me, mate, foe, foe2, champs, kits, pair, enemyPair }) {
  const sup = lane === "UTILITY" ? me : mate, foeSup = lane === "UTILITY" ? foe : foe2, tips = [], facts = [];
  const line = (who, x, a, b) => { if (a && b) facts.push(x.n ? `${who}: ${champs[a].name} und ${champs[b].name} gewinnen zusammen ${x.raw.toLocaleString("de-DE")}\u00a0% aus ${x.n.toLocaleString("de-DE")} Games (OP.GG).` : `${who}: Für ${champs[a].name} und ${champs[b].name} zusammen gibt es zu wenig Daten.`); };
  line("Euer Duo", pair, me, mate); line("Enemy Duo", enemyPair, foe, foe2);
  if (supportType(foeSup)) tips.push(versusSup(foeSup));
  if (supportType(sup)) tips.push(TOGETHER[supportType(sup)]);
  for (const id of [foe, foe2]) { const k = id && keySpell(kits[id]); if (k) tips.push(`${champs[id].name}: Trackt ${k.key} (${k.name}), auf Rank 1 rund ${Math.round(k.cd)} Sekunden Cooldown.`); }
  const open = [!mate && (lane === "UTILITY" ? "dein ADC" : "dein Support"), !foe2 && (lane === "UTILITY" ? "der Enemy ADC" : "der Enemy Support")].filter(Boolean);
  return { facts, tips, open };
}

// Coach-Karten: was du wann tust und warum. Auf der Botlane zählen immer beide Duos, sonst du gegen deinen Gegner.
const HIT = (foe, foe2, champs, kits) => {
  const [a, b] = [champs[foe], champs[foe2]], tank = a.front ? a : b.front ? b : null, soft = tank === a ? b : a;
  const k = tank && keySpell(kits[tank === a ? foe : foe2]);
  return tank ? `${tank.name} hält viel aus. Euer Ziel ist ${soft.name}${k ? `, sobald ${tank.name} ${k.key} weg ist` : ""}.` : "Beide sind squishy. Hittet gemeinsam den, der zuerst zu weit vorn steht, statt euch aufzuteilen.";
};
// Wer ist wann stark, zu viert gerechnet: über 0 heißt, euer Duo ist im Vergleich eher in kurzen Games stark. null, wenn Werte fehlen.
export const duoPace = (len) => { const ok = len?.length === 4 && len.every((l) => l?.[0] != null && l?.[4] != null), d = (i) => (len[0][i] + len[1][i] - len[2][i] - len[3][i]) / 2; return ok ? d(0) - d(4) : null; };
export function coach({ lane, me, mate, foe, foe2, jgl, champs, kits, plan, len, record }) {
  const C = (id) => champs[id], out = [], duo = lane === "BOTTOM" || lane === "UTILITY", full = duo && mate && foe2, sec = (k) => Math.round(k.cd), key = (id) => id && keySpell(kits[id]);
  const gank = jgl ? `${C(jgl).name} kann ab etwa 3:00 bei euch sein.` : "Ab etwa 3:00 ist der erste Gank möglich.";
  if (lane === "JUNGLE") {
    out.push(["First Clear", plan.phases[0].do[1]], ["Dein Fenster", plan.phases[1].watch[0]], ["Ganks", plan.phases[1].do[0]], ["So gewinnst du", plan.time]);
  } else if (duo) {
    const sup = lane === "UTILITY" ? me : mate, foeSup = lane === "UTILITY" ? foe : foe2, mine = supportType(sup), his = supportType(foeSup);
    const adc = lane === "UTILITY" ? C(mate)?.name || "dein ADC" : C(me).name, both = mine === "engage" && his === "engage", start = both ? [`${C(sup).name} und ${C(foeSup).name} wollen beide engagen. Wer zuerst Level 2 ist, bestimmt den Fight: Das kommt mit dem dritten Melee Minion der zweiten Wave, also pusht bis dahin mit. Vorher ${HOOKS.includes(Number(foeSup)) ? "bleibt ihr hinter euren Minions" : `haltet ihr Abstand zu ${C(foeSup).name}`}.`] : [mine && ROLE[mine][lane](C(sup).name, adc), his && versusSup(foeSup).replace(/^Enemy Support/, C(foeSup).name)].filter(Boolean);
    out.push(["Level 1 bis 3 im 2v2", start.join(" ") || plan.verdict]);
    const keys = [foe, foe2].map((id) => [id, key(id)]).filter(([, k]) => k);
    if (keys.length) out.push(["Euer Trade-Fenster", `Trackt ${keys.map(([id, k]) => `${C(id).name} ${k.key} (${k.name}, rund ${sec(k)} s)`).join(" und ")}. ${keys.length > 1 ? "Ist einer davon down, tradet kurz. Sind beide down, könnt ihr all-in gehen." : `Ist es weg, hat ${C(keys[0][0]).name} nichts mehr, um euch zu stoppen oder zu entkommen. Dann geht ihr rein.`}`]);
    else out.push(["Euer Trade-Fenster", `${[foe, foe2].filter(Boolean).map((id) => C(id).name).join(" und ")} ${foe2 ? "haben" : "hat"} vor Level 6 keinen Skill mit langem Cooldown, der rettet oder euch festhält. Tradet, sobald ein Skill für die Wave draufgeht.`]);
    if (foe2) out.push(["Wen ihr hittet", HIT(foe, foe2, champs, kits)]);
    const own = [me, mate].map((id) => [id, key(id)]).filter(([, k]) => k);
    out.push(["Gank-Gefahr", `${gank} Wardet bis 2:45 den River oder den Tri-Brush.${own.length ? ` Hebt ${own.map(([id, k]) => `${C(id).name} ${k.key} (${k.name})`).join(" und ")} dafür auf.` : ""}`]);
    const pace = full ? duoPace(len) : null;
    if (pace != null) {
      out.push(["So gewinnt ihr", pace > 2 ? "Euer Duo ist in kurzen Games stärker als das andere. Holt euch früh Plates und Dragons und zieht das Game nicht in die Länge."
        : pace < -2 ? "Euer Duo ist in langen Games stärker als das andere. Even aus der Lane zu gehen ist schon ein Erfolg, nehmt keine 50/50-Fights." : "Beide Duos sind ähnlich schnell stark. Saubere Waves und der erste Dragon entscheiden."]);
    } else { const d = plan.early - plan.late, [a, b] = [C(me).name, C(foe).name];
      out.push(["So gewinnt ihr", d > 2 ? `${a} ist früher stark als ${b}. Holt euch in der Lane einen Lead und spielt auf ein kurzes Game.` : d < -2 ? `${a} ist später stärker als ${b}. Geht even aus der Lane und nehmt lange Games an.` : `${a} und ${b} sind ähnlich schnell stark. Es entscheidet, wer die Lane sauberer spielt.`]); }
  } else {
    out.push(["Level 1 bis 3", `${plan.phases[0].do[0]} ${plan.phases[0].do[1]}`], ["Dein Trade-Fenster", plan.keys[1]],
      ["Gank-Gefahr", `${gank.replace("bei euch", "bei dir")} Ward bis 2:45. ${plan.phases[1].watch[0]}`], ["So gewinnst du", plan.time]);
  }
  if (record?.n >= 3 && record.lost !== record.won) out.push(["Deine Erfahrung", record.lost > record.won ? `Du hast diese Lane bisher in ${record.lost} von ${record.n} Games verloren. Spiel die ersten fünf Minuten bewusst ruhiger.` : `Du hast diese Lane in ${record.won} von ${record.n} Games gewonnen. Mach es wie bisher.`]);
  return out;
}
