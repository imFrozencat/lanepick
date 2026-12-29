// OP.GG stellt seine Statistiken über eine offizielle Schnittstelle (MCP) bereit: https://github.com/opgginc/opgg-mcp
export const POSITION = { TOP: "top", JUNGLE: "jungle", MIDDLE: "mid", BOTTOM: "adc", UTILITY: "support" };
const URL_ = "https://mcp-api.op.gg/mcp";

export async function opgg(tool, args, { fetcher = fetch, url = URL_ } = {}) {
  const r = await fetcher(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "User-Agent": "lanepick/1.0" },
    signal: AbortSignal.timeout(15000), // sonst hängt eine Anfrage, wenn OP.GG nie antwortet
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`OP.GG ${r.status}`);
  const body = text.trimStart().startsWith("{") ? text : text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("");
  const answer = JSON.parse(body);
  const out = answer.result?.content?.[0]?.text;
  if (answer.error || answer.result?.isError || !out) throw new Error("OP.GG: " + (answer.error?.message || out || "leere Antwort").slice(0, 200));
  return out;
}

export const guide = async (lane, me, enemy, opt) => JSON.parse(await opgg("lol_get_lane_matchup_guide",
  { position: POSITION[lane], my_champion: me, opponent_champion: enemy, lang: "en_US" }, opt)).data;

// Manche Antworten kommen als kompakter Text: erst "class Name: feld,feld", dann Name(wert,wert). Hier wird daraus ein Objekt.
export function decode(text) {
  const shape = Object.fromEntries([...text.matchAll(/^class (\w+): (.+)$/gm)].map((m) => [m[1], m[2].trim().split(",")]));
  const body = text.slice(text.lastIndexOf("\n\n") + 2);
  const tokens = body.match(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:e[-+]?\d+)?|\w+|[()[\],]/gi) || [];
  let i = 0;
  const list = (end) => { const out = []; while (i < tokens.length && tokens[i] !== end) { if (tokens[i] === ",") i++; else out.push(value()); } i++; return out; };
  const value = () => {
    const t = tokens[i++];
    if (t === "[") return list("]");
    if (t[0] === '"') return JSON.parse(t);
    if (/^-?\d/.test(t)) return Number(t);
    if (tokens[i] !== "(") return { true: true, false: false }[t.toLowerCase()] ?? null;
    i++;
    const vals = list(")");
    return Object.fromEntries((shape[t] || []).map((k, n) => [k, vals[n]]));
  };
  return value();
}

// Der übliche Build über alle Spiele eines Champions auf einer Lane.
export async function standardBuild(lane, me, opt) {
  const item = "{ids[],play}";
  const { data: d } = decode(await opgg("lol_get_champion_analysis", { game_mode: "ranked", champion: me, position: POSITION[lane], lang: "en_US",
    desired_output_fields: [`data.starter_items.${item}`, `data.boots.${item}`, `data.core_items.${item}`, `data.fourth_items[].${item}`, `data.fifth_items[].${item}`,
      "data.runes.{primary_rune_names[],secondary_rune_names[]}", "data.skill_masteries.ids[]", "data.skills.order[]", "data.summoner_spells.ids_names[]"] }, opt));
  const core = uniq(d.core_items?.ids || []);
  return {
    start: uniq(d.starter_items?.ids || []), boots: d.boots?.ids?.[0] ?? null, core,
    more: uniq([...(d.fourth_items || []), ...(d.fifth_items || [])].map((x) => x.ids[0])).filter((id) => !core.includes(id)).slice(0, 4),
    runes: [...(d.runes?.primary_rune_names || []), ...(d.runes?.secondary_rune_names || [])],
    skills: (d.skill_masteries?.ids || []).join(", "), order: (d.skills?.order || []).join(""), sums: d.summoner_spells?.ids_names || [],
  };
}

const uniq = (a) => [...new Set(a)];
const best = (list) => [...(list || [])].sort((a, b) => b.play - a.play)[0];

// Winrate und komplette Matchup-Tabelle. win zählt aus Sicht des eigenen Champions.
export function readStats(d, lane) {
  const pos = d.summary.positions.find((p) => p.name.toLowerCase() === POSITION[lane]);
  if (!pos) return null;
  return {
    wr: +(pos.stats.win_rate * 100).toFixed(2), n: pos.stats.play, patch: d.trends?.win?.[0]?.version || "",
    len: [0, 25, 30, 35, 40].map((t) => { const g = (d.game_lengths || []).find((x) => x.game_length === t); return g ? +(g.rate * 100).toFixed(1) : null; }),
    vs: Object.fromEntries((d.counters || []).filter((c) => c.play >= 20).map((c) => [c.champion_id, [+((100 * c.win) / c.play).toFixed(1), c.play]])),
  };
}

// Items, Runen und Skill-Reihenfolge für genau ein Matchup, jeweils die meistgespielte Variante.
function readBuild(d) {
  const runes = best(d.runes), core = best(d.core_items), skill = best(d.skill_masteries);
  const ids = (x) => uniq(x?.ids || []);
  return {
    start: ids(best(d.starter_items)), boots: ids(best(d.boots))[0] ?? null, core: ids(core),
    more: uniq((d.last_items || []).map((x) => x.ids[0])).filter((id) => !ids(core).includes(id)).slice(0, 5),
    runes: runes ? [...runes.primary_rune_names, ...runes.secondary_rune_names] : [],
    skills: (skill?.ids || []).join(", "), order: (best(d.skills)?.order || []).join(""), sums: best(d.summoner_spells)?.ids_names || [], n: core?.play || 0,
  };
}

const STYLE = { defensive: "Defensiv spielen", aggressive: "Aggressiv spielen", offensive: "Aggressiv spielen", even: "Ausgeglichen spielen", balanced: "Ausgeglichen spielen", neutral: "Ausgeglichen spielen" };
// "Vex", "EVEN" oder leer -> me, foe, even oder null
const side = (v, me) => (!v ? null : /^even$/i.test(v) ? "even" : v.replace(/['.&]/g, "").trim().replace(/\s+/g, "_").toUpperCase() === me ? "me" : "foe");
export function readAdvice(d, me) {
  return { ...readBuild(d), tip: d.opponent_champion_tip || "", style: STYLE[String(d.recommended_play_style).toLowerCase()] || "",
    lane: side(d.lane_advantage_champion, me), solo: side(d.lane_solo_kill_advantage_champion, me) };
}

// Winrates mit den häufigsten Partnern auf der Botlane: { Partner-ID: [Winrate, Spiele] }
export async function duos(lane, me, opt) {
  const other = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" }[lane];
  if (!other) return undefined;
  const { synergies } = decode(await opgg("lol_get_champion_synergies", { champion: me, my_position: POSITION[lane], synergy_position: POSITION[other], lang: "en_US",
    desired_output_fields: ["data.synergies[].{synergy_champion_id,play,win}"] }, opt)).data;
  return Object.fromEntries((synergies || []).filter((s) => s.play >= 100).map((s) => [s.synergy_champion_id, [+((100 * s.win) / s.play).toFixed(1), s.play]]));
}

// ARAM-Werte eines Champions: Winrate, Build und Wertung der Augments. Augments der Stufe 5 haben kaum Spiele, die Wertungen dort sind Zufall.
export async function aramStats(id, op, opt) {
  const set = "{ids[],play,win}", [a, c] = await Promise.all([
    opgg("lol_list_aram_augments", { champion_id: id, lang: "de_DE", desired_output_fields: ["data.augments[].{desc,id,name,performance,popular,tier}"] }, opt),
    opgg("lol_get_champion_analysis", { champion: op, game_mode: "aram", position: "mid", lang: "en_US", desired_output_fields: ["data.summary.average_stats.{play,rank,win_rate}",
      `data.boots.${set}`, `data.core_items.${set}`, `data.fourth_items[].${set}`, `data.fifth_items[].${set}`, "data.runes.{primary_rune_names[],secondary_rune_names[]}", "data.skill_masteries.ids[]"] }, opt)]);
  const d = decode(c).data, s = d.summary?.average_stats, list = (decode(a).data.augments || []).filter((x) => x.name && x.tier < 5).sort((x, y) => y.performance - x.performance);
  if (!s?.play || !list.length) throw new Error("keine ARAM-Werte");
  return { list, row: { wr: +(s.win_rate * 100).toFixed(1), n: s.play, rank: s.rank, aug: list.map((x) => [x.id, Math.round(x.performance)]),
    items: uniq([...(d.core_items?.ids || []), d.boots?.ids?.[0], ...[...(d.fourth_items || []), ...(d.fifth_items || [])].map((x) => x.ids[0])]).filter(Boolean).slice(0, 9),
    runes: [...(d.runes?.primary_rune_names || []), ...(d.runes?.secondary_rune_names || [])], skills: (d.skill_masteries?.ids || []).join(", ") } };
}
