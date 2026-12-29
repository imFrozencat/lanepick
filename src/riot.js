// Zugriff auf die Riot-API und Umwandlung der Spieldaten.

export const PLATFORMS = {
  euw1: "europe", eun1: "europe", tr1: "europe", ru: "europe", me1: "europe",
  na1: "americas", br1: "americas", la1: "americas", la2: "americas",
  kr: "asia", jp1: "asia",
  oc1: "sea", sg2: "sea", tw2: "sea", vn2: "sea",
};
export const LANES = ["TOP", "JUNGLE", "MIDDLE", "BOTTOM", "UTILITY"];
// Ranked Solo, Ranked Flex, Normal Draft, Swiftplay/Quickplay, Clash
export const QUEUES = [420, 440, 400, 480, 490, 700];

export class RiotError extends Error {
  constructor(status, retryAfter = 0) {
    super("Riot API " + status);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export function riot(env, fetcher = fetch) {
  const call = async (host, path, raw = false) => {
    const base = env.RIOT_BASE || `https://${host}.api.riotgames.com`;
    // Kurze Aussetzer bei Riot (5xx, Verbindungsabbruch) werden zweimal wiederholt.
    for (let turn = 0; ; turn++) {
      const r = await fetcher(base + path, { headers: { "X-Riot-Token": env.RIOT_API_KEY } }).catch(() => null);
      if (r?.ok) return raw ? r.body : r.json();
      const wait = Number(r?.headers.get("Retry-After")) || 0;
      await r?.body?.cancel();
      if (turn < 2 && (!r || r.status >= 500)) { await new Promise((ok) => setTimeout(ok, 300 * (turn + 1))); continue; }
      throw new RiotError(r?.status || 503, wait);
    }
  };
  const enc = encodeURIComponent;
  const region = (p) => PLATFORMS[p];
  return {
    // account-v1 läuft nicht auf dem SEA-Cluster
    account: (p, name, tag) =>
      call(region(p) === "sea" ? "asia" : region(p), `/riot/account/v1/accounts/by-riot-id/${enc(name)}/${enc(tag)}`),
    // Auf welchem Server spielt der Account? Damit ist eine falsch gewählte Region kein Problem.
    home: (p, puuid) => call(region(p) === "sea" ? "asia" : region(p), `/riot/account/v1/region/by-game/lol/by-puuid/${enc(puuid)}`),
    live: (p, puuid) => call(p, `/lol/spectator/v5/active-games/by-summoner/${enc(puuid)}`),
    summoner: (p, puuid) => call(p, `/lol/summoner/v4/summoners/by-puuid/${enc(puuid)}`),
    leagues: (p, puuid) => call(p, `/lol/league/v4/entries/by-puuid/${enc(puuid)}`),
    matchIds: (p, puuid, { queue, start = 0, count = 100 }) =>
      call(region(p), `/lol/match/v5/matches/by-puuid/${enc(puuid)}/ids?queue=${queue}&start=${start}&count=${count}`),
    match: (p, id) => call(region(p), `/lol/match/v5/matches/${enc(id)}`),
    // Unverarbeitet durchreichen: Ein Zeitverlauf ist groß, ausgewertet wird er im Browser.
    timeline: (p, id) => call(region(p), `/lol/match/v5/matches/${enc(id)}/timeline`, true),
  };
}

// "16.24.735.1" (Client) entspricht Patch 26.24
export function patchOf(version) {
  const [major, minor] = String(version || "").split(".").map(Number);
  if (!Number.isInteger(major) || !Number.isInteger(minor)) return "";
  return `${major >= 15 && major < 25 ? major + 10 : major}.${String(minor).padStart(2, "0")}`;
}

// Ein Spiel -> eine Zeile je Spieler mit direktem Lane-Gegner. null = nicht wertbar (Remake, andere Karte).
export function parseMatch(m) {
  const i = m?.info;
  if (!i || !QUEUES.includes(i.queueId) || !Array.isArray(i.participants)) return null;
  if (i.gameDuration < 300 || i.participants.some((p) => p.gameEndedInEarlySurrender)) return null;
  const cs = (p) => (p.totalMinionsKilled || 0) + (p.neutralMinionsKilled || 0);
  const rows = [], round = (x) => (Number.isFinite(x) ? Math.round(x * 100) / 100 : undefined);
  // Laning, Sicht und Kampf aus Riots "challenges". s = Seite, me/foe/jg = Spielernummern im Zeitverlauf.
  // Auf der Botlane gehören Partner und zweiter Gegner dazu: mt und f2 = [Spielernummer, Champion]. jc = Champion des Enemy Junglers.
  const duo = { BOTTOM: "UTILITY", UTILITY: "BOTTOM" }, second = (team, lane) => { const l = i.participants.filter((q) => q.teamId === team && q.teamPosition === duo[lane]); return l.length === 1 ? [l[0].participantId, l[0].championId] : null; };
  const extra = (p, e) => {
    const c = p.challenges || {}, jg = i.participants.find((q) => q.teamId !== p.teamId && q.teamPosition === "JUNGLE");
    return { s: p.teamId, l: Math.round(i.gameDuration / 60), lp: round(c.laningPhaseGoldExpAdvantage), el: round(c.earlyLaningPhaseGoldExpAdvantage),
      c10: Number.isFinite(c.laneMinionsFirst10Minutes) ? Math.round(c.laneMinionsFirst10Minutes + (c.jungleCsBefore10Minutes || 0)) : undefined, sk: c.soloKills, pl: c.turretPlatesTaken,
      kp: round(c.killParticipation), dm: round(c.teamDamagePercentage), v: round(c.visionScorePerMinute), cw: c.controlWardsPlaced ?? p.visionWardsBoughtInGame,
      me: p.participantId, foe: e.participantId, jg: jg?.participantId, jc: jg?.championId, ...(duo[p.teamPosition] && { mt: second(p.teamId, p.teamPosition), f2: second(e.teamId, p.teamPosition) }) };
  };
  for (const p of i.participants) {
    if (!LANES.includes(p.teamPosition)) continue;
    const foes = i.participants.filter((q) => q.teamId !== p.teamId && q.teamPosition === p.teamPosition);
    if (foes.length !== 1) continue;
    const e = foes[0];
    rows.push({
      puuid: p.puuid, lane: p.teamPosition, champ: p.championId, enemy: e.championId, win: p.win ? 1 : 0,
      k: p.kills | 0, d: p.deaths | 0, a: p.assists | 0,
      csd: cs(p) - cs(e), gd: (p.goldEarned | 0) - (e.goldEarned | 0),
      items: [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].filter(Boolean),
      extra: extra(p, e),
    });
  }
  return { id: m.metadata.matchId, ts: i.gameStartTimestamp || i.gameCreation, patch: patchOf(i.gameVersion), queue: i.queueId, rows };
}
