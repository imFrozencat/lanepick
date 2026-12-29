// Antwortet auf eigene Notizen zum Matchup: Thema erkennen, Notiz ordnen, Tipp dagegen geben.
// Läuft komplett im Browser mit den Daten der Seite, es wird nichts verschickt.
import { kind, RULES } from "./items.js";
import { keySpell } from "./plan.js";

const sec = (s) => { const [a, b] = [String(s[1]).split("/")[0], String(s[1]).split("/").at(-1)]; return a === b ? `${a} Sekunden Cooldown` : `${a} Sekunden Cooldown auf Rank 1, ${b} auf Max Rank`; };
function spell(i, c, kit, mine) {
  const s = kit.s[i], key = "QWER"[i], tags = s[2] || [], who = `${c.name} ${key} (${s[0]}): ${sec(s)}.`;
  if (mine) return [`Dein ${key} richtig nutzen`, `${who} ${tags.includes("Mobility") ? "Heb es als Escape auf, solange du den Jungler nicht siehst." : tags.includes("CC") ? "Triff es, wenn der Gegner für einen Last Hit stehen bleibt. Danach kommt dein Trade." : tags.includes("Shield") ? "Zieh es genau dann, wenn sein Schaden kommt, nicht vorher." : "Trade damit, wenn sein wichtigster Skill down ist."}`];
  const how = tags.includes("CC") ? "Beweg dich seitlich und halte Minions oder Abstand zwischen euch. Geht es daneben, hast du bis zum Cooldown freie Bahn."
    : tags.includes("Stealth") || tags.includes("Untargetable") ? "Hau deinen Schaden nicht hinein. Geh kurz raus, warte es ab und trade direkt danach."
    : tags.includes("Mobility") ? "Benutzt er es für die Wave oder zum Poken, fehlt ihm der Escape. Genau dann reingehen oder den Jungler pingen."
    : tags.includes("Shield") || tags.includes("Heal") ? "Lock es mit einem kurzen Trade heraus und geh erst danach richtig rein."
    : "Merk dir die Range und tritt nur nach vorn, wenn es gerade auf Cooldown ist.";
  return [`Gegen ${c.name} ${key} spielen`, `${who} ${how}`];
}
const item = (need, { me, items }, text) => { const hit = (RULES[need][kind(me)] || []).filter(([id]) => items[id]); return hit.length ? `${text} Für dich passt ${hit.map(([id, t]) => `${items[id].name} (${t})`).join(" oder ")}.` : `${text} Lass das am besten jemanden im Team bauen, für ${me.name} gibt es kein gutes Item dafür.`; };

// [Muster, Titel, Tipp]. Die Reihenfolge entscheidet, was zuerst genannt wird.
const TOPICS = [
  [/heal|heilt|sustain|lifesteal|regener/i, "Zu viel Heal", (c) => item("heal", c, "Kauf Anti-Heal früh, nicht erst als drittes Item, und zieh Trades nicht unnötig in die Länge.")],
  [/tank|zu viel (hp|leben)|kein(en)? (schaden|damage)|unkillbar/i, "Gegner ist zu tanky", (c) => item("front", c, "Such keinen Solo Kill, nimm Plates und hilf auf der Map.")],
  [/gank|jungl|jgl|camp(t|en)|überrasch/i, "Ganks überleben", (c) => `Leg bis 2:45 deinen Ward, um 3:00 ist der erste Full Clear fertig. ${c.lane === "JUNGLE" ? "Track seinen Start und nimm Camps auf der Gegenseite." : "Steh auf der Seite, auf der dein Ward liegt, und push nur, wenn du den Jungler gesehen hast."} Mehr dazu im Tab „Enemy Jungle“.`],
  [/le?ve?l? ?6|lvl ?6|stufe ?6/i, "Level 6 überstehen", (c) => `Sein R (${c.foeKit.s[3][0]}) hat ${sec(c.foeKit.s[3])}. Schau eine Wave vorher auf seine XP. Ist er zuerst 6, bleib über 70 % HP und beim Tower, bis das R gezogen ist.`],
  [/(le?ve?l?|lvl|stufe) ?[1-4]\b|early|cheese|am anfang|first blood/i, "Frühe Level sauber spielen", () => "Steh am Anfang hinter deinen Caster Minions und gib den ersten Push auf, wenn er stärker ist. Level 2 kommt solo mit dem ersten Melee Minion der zweiten Wave, auf der Botlane mit dem dritten. Kurz davor einen Schritt zurück."],
  [/burst|one.?shot|all.?in|combo|sofort tot|100.?0|weggeplatzt/i, "All-in und Burst abfangen", (c) => `${(c.key ? `Sein wichtigster Skill ist ${c.key.key} (${c.key.name}). Ist er bereit, bleib auf Abstand. ` : "")}${item(c.foe.dmg === "AP" ? "AP" : "AD", c, "Ab etwa 60 % HP lieber Recall als noch ein Last Hit.")}`],
  [/poke|range|outrange|komm(e|t)? nicht ran|abstand/i, "Mit Range und Poke umgehen", (c) => c.me.range >= c.foe.range + 100 ? `Du hast mehr Range (${c.me.range} gegen ${c.foe.range}). Hit ihn bei jedem Last Hit und geh danach sofort zurück.` : `Range: du ${c.me.range}, er ${c.foe.range}. Lass die Wave zu dir kommen, gib einzelne CS auf und nimm Second Wind oder Doran's Shield mit, wenn dein Champion das nutzen kann. Geh rein, wenn sein Poke gerade auf Cooldown ist.`],
  [/\bcs\b|farm|last ?hit|wave|push|freez|tower|turm|minion/i, "Wave besser kontrollieren", () => "Hinten: Wave vor deinem Tower halten und nur sichere CS nehmen. Vorn: zwei Waves aufbauen, mit der Cannon Wave crashen, dann Ward oder Recall. Unter Tower brauchen Melee Minions zwei Tower-Hits und einen Auto-Attack, Caster einen Auto-Attack vor und einen nach dem Tower-Hit."],
  [/roam|verschwind|andere lanes?|mia\b|missing/i, "Roams beantworten", () => "Sofort pingen, dann seine Wave crashen. So kostet ihn jeder Roam CS und Plates. Folge nur, wenn du Vision hast und dein Jungler in der Nähe ist."],
  [/hook|engage|\bcc\b|stun|gefesselt|festgehalten/i, "CC und Engage vermeiden", (c) => { const cc = c.foeKit.s.map((s, i) => [s, "QWER"[i]]).filter(([s]) => s[2]?.includes("CC")); return `${cc.length ? `Achte bei ${c.foe.name} auf ${cc.map(([s, k]) => `${k} (${s[0]}, ${String(s[1]).split("/")[0]} s)`).join(" und ")}. ` : `${c.foe.name} hat laut Skill-Beschreibung kaum hartes CC, der Engage kommt also meist von jemand anderem. `}Minions zwischen euch halten, seitlich laufen und Flash dafür aufheben.`; }],
  [/\bitems?\b|bau(en|e|t)?\b|build|kaufen|r(ü|ue)stung|resist|\bmr\b/i, "Das richtige Item", (c) => item(c.foe.dmg === "AP" ? "AP" : "AD", c, `${c.foe.name} macht vor allem ${c.foe.dmg === "AP" ? "Magic" : "Physical"} Damage.`)],
  [/mana|\boom\b|energie/i, "Mit Ressourcen haushalten", () => "Last hitte früh mit Auto-Attacks und nutz Skills nur, wenn sie Minion und Gegner zugleich treffen. Plan den ersten Recall nach einem Crash, nicht erst mit leerer Mana."],
  [/ward|vision|sicht|facecheck/i, "Vision verbessern", () => "Trinket nie auf zwei Ladungen liegen lassen, bei jedem Recall ein Control Ward. Ward vor dem Push, nicht danach."],
  [/late|skal|scal|lange games?|outscale/i, "Late Game", (c) => c.plan.late > 1 ? "Du outscalest. Geh ruhig even aus der Lane und erzwing nichts." : c.plan.late < -1 ? `${c.foe.name} ist late stärker. Mach aus frühen Leads Tower und Dragons, bevor das Game lang wird.` : "Late seid ihr ähnlich stark. Es zählen Vision, Positionierung und wer das Objective zuerst vorbereitet."],
  [/team ?fight|tf\b|gruppe/i, "Teamfights", (c) => c.plan.fight],
  [/trade|tausch|duell|1v1|verlier/i, "Trades gewinnen", (c) => c.key ? `Trade, wenn ${c.key.key} (${c.key.name}) down ist, das sind auf Rank 1 rund ${Math.round(c.key.cd)} Sekunden. Vorher nur kurz antippen und raus.` : "Trade, wenn er gerade für einen Last Hit stehen bleibt und deine Wave größer ist."],
  [/sterb|gestorben|tod\b|tot\b|stirb/i, "Weniger sterben", (c) => `${c.key ? `Zähl ${c.key.key} (${c.key.name}) mit und bleib auf Abstand, solange es bereit ist. ` : ""}Nach dem zweiten Tod bewusst safe spielen: Wave vor dem Tower halten, kein Fight ohne Vision.`],
];

export function answer(text, ctx) {
  const c = { ...ctx, key: keySpell(ctx.foeKit) }, out = [], low = ` ${text.toLowerCase()} `;
  const add = (t) => { if (out.length < 3 && !out.some((o) => o[0] === t[0])) out.push(t); };
  const own = /\b(mein|meine|meinem|meinen|meiner|ich mit)\s+(q|w|e|r|ult\w*)\b/.exec(low);
  if (own) add(spell(Math.max(0, "qwer".indexOf(own[2][0] === "u" ? "r" : own[2])), c.me, c.meKit, true));
  const rest = own ? low.replace(own[0], " ") : low;
  c.foeKit.s.forEach((s, i) => { if (rest.includes(s[0].toLowerCase()) || new RegExp(`(^|[^a-zäöüß])${"qwer"[i]}(?=[^a-zäöüß]|$)`).test(rest) || (i === 3 && /\bult(i|imate)?\b/.test(rest))) add(spell(i, c.foe, c.foeKit)); });
  for (const [re, title, tip] of TOPICS) if (re.test(text)) add([title, tip(c)]);
  if (out.length) return { known: true, tips: out };
  return { known: false, tips: [[`Allgemein gegen ${c.foe.name}`, `Dazu erkenne ich kein Thema, deshalb das Wichtigste zum Matchup: ${c.plan.keys[1]} Schreib zum Beispiel „sein ${c.key?.key || "Q"}“, „Gank“, „Level 6“, „Wave“ oder „welches Item“, dann wird es genauer.`]] };
}

// Notizen von früher waren ein einziger Text.
export const noteList = (v) => (typeof v === "string" ? (v.trim() ? [{ t: v.trim(), ts: 0 }] : []) : Array.isArray(v) ? v : []);
