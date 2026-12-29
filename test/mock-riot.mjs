// Nachgebaute Riot-API für Tests und lokale Entwicklung: node test/mock-riot.mjs [port]
import http from "node:http";

const POOL = { TOP: [266, 122, 86, 54, 114], JUNGLE: [64, 254, 60, 121, 11], MIDDLE: [103, 84, 238, 61, 1, 112], BOTTOM: [222, 51, 202, 81, 145], UTILITY: [412, 89, 117, 16, 111] };
const LANES = Object.keys(POOL);
const rnd = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

export function match(n, own = "MIDDLE") {
  const r = rnd(n * 7919), pick = (a) => a[Math.floor(r() * a.length)];
  const blueWins = r() < 0.5;
  const participants = [];
  for (const [n0, lane] of LANES.entries()) {
    const a = pick(POOL[lane]), b = pick(POOL[lane].filter((x) => x !== a));
    for (const [side, champ] of [[100, a], [200, b]]) {
      const me = side === 100 && lane === own;
      participants.push({ participantId: n0 + (side === 100 ? 1 : 6), challenges: { laningPhaseGoldExpAdvantage: Math.round(r()), laneMinionsFirst10Minutes: 60 + Math.floor(r() * 25), soloKills: Math.floor(r() * 3), killParticipation: r(), teamDamagePercentage: 0.2, visionScorePerMinute: 0.9, controlWardsPlaced: Math.floor(r() * 2) },
        puuid: me ? "PUUID-KEVIN" : side === 100 && lane === "TOP" ? "PUUID-MARA" : `P-${n}-${side}-${lane}`,
        teamId: side, teamPosition: lane, championId: champ, win: (side === 100) === blueWins,
        kills: Math.floor(r() * 12), deaths: Math.floor(r() * 9), assists: Math.floor(r() * 12),
        totalMinionsKilled: 120 + Math.floor(r() * 90), neutralMinionsKilled: 5, goldEarned: 9000 + Math.floor(r() * 5000),
        item0: 3157, item1: 3020, item2: 3089, item3: 0, item4: 0, item5: 0, gameEndedInEarlySurrender: false,
      });
    }
  }
  return {
    metadata: { matchId: "EUW1_" + n },
    info: { queueId: 420, gameVersion: "16.24.735.1", gameDuration: n % 25 === 0 ? 200 : 1800, gameStartTimestamp: 1765000000000 + n * 1e6, participants },
  };
}

export function timeline(n) {
  const r = rnd(n * 104729), frames = [], lead = (r() - 0.5) * 160;
  for (let i = 0; i <= 30; i++) {
    const at = i < 3 ? [11000, 7200] : i < 5 ? [6000, 9800] : [r() * 14000, r() * 14000], participantFrames = {};
    for (let p = 1; p <= 10; p++) participantFrames[p] = { totalGold: Math.round(500 + i * (380 + (p === 3 ? lead : 0))), xp: i * 450, minionsKilled: i * (p === 3 ? 7 : 6), jungleMinionsKilled: 0, position: p === 7 ? { x: at[0], y: at[1] } : { x: 7000, y: 7000 } };
    const more = [];
    if (i === 1 || i === 2) for (let p = 1; p <= 10; p++) if (i === 1 ? p < 9 && p !== 3 : p > 8 || p === 3) more.push({ type: "LEVEL_UP", timestamp: i * 6e4 - 5000 + p * 700, participantId: p, level: 2 });
    if (i === 3 && r() < 0.6) more.push({ type: "WARD_PLACED", timestamp: 150000 + Math.floor(r() * 50000), creatorId: r() < 0.5 ? 3 : 4, wardType: "YELLOW_TRINKET" });
    if (i === 6) more.push({ type: "WARD_PLACED", timestamp: 340000, creatorId: 9, wardType: "CONTROL_WARD" }, { type: "CHAMPION_KILL", timestamp: 345000, killerId: 4, victimId: 10, assistingParticipantIds: [5] });
    if (i === 7) more.push({ type: "ELITE_MONSTER_KILL", timestamp: 400000, monsterType: "DRAGON", killerId: 2, killerTeamId: r() < 0.5 ? 100 : 200 });
    frames.push({ participantFrames, events: i === 4 && r() < 0.5 ? [{ type: "CHAMPION_KILL", timestamp: 250000, killerId: 8, victimId: 3, assistingParticipantIds: r() < 0.7 ? [7] : [] }, ...more] : more });
  }
  return { info: { frames } };
}

export function mock({ limitAfter = Infinity, lane } = {}) {
  const state = { calls: 0, matchCalls: 0, limitAfter, keyChanged: false };
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname);
    const send = (code, body, h = {}) => { s.writeHead(code, { "Content-Type": "application/json", ...h }); s.end(JSON.stringify(body)); };
    if (p === "/mcp") {
      state.opgg = (state.opgg || 0) + 1;
      let raw = ""; q.on("data", (c) => (raw += c)).on("end", () => {
        const { name, arguments: a } = JSON.parse(raw).params;
        const item = (ids) => [{ ids, play: 10 }];
        const text = name === "lol_list_aram_augments" ? 'class X: data\nclass Data: augments\nclass Aug: id,name,performance,tier\n\nX(Data([Aug(1004,"Test",88.6,1),Aug(1026,"Selten",99,5)]))'
          : a.game_mode === "aram" ? 'class X: data\nclass Data: summary,core_items,boots\nclass Sum: average_stats\nclass St: play,rank,win_rate\nclass Items: ids,play\n\nX(Data(Sum(St(5000,3,0.531)),Items([3118,4645],10),Items([3020],9)))'
          : name === "lol_get_champion_analysis" ? 'class X: data\nclass Data: core_items,boots\nclass Items: ids,play\n\nX(Data(Items([3118,4645],10),Items([3020],9)))'
          : JSON.stringify({ data: { summary: { positions: [{ name: a.position.toUpperCase(), stats: { win_rate: 0.52, play: 5000 } }] }, trends: { win: [{ version: "16.24" }] }, counters: [{ champion_id: 84, play: 1000, win: 550 }],
            core_items: item([3118, 3157]), boots: item([3111]), recommended_play_style: "defensive", lane_advantage_champion: "Akali", lane_solo_kill_advantage_champion: "EVEN" } });
        send(200, { result: { content: [{ text }] } });
      });
      return;
    }
    state.calls++;
    if (q.headers["x-riot-token"] !== "RGAPI-test") return send(403, {});
    if (state.calls > state.limitAfter) return send(429, {}, { "Retry-After": "7" });
    let m;
    if ((m = p.match(/by-riot-id\/(.+)\/(.+)$/))) {
      const who = m[1].toLowerCase();
      if (who === "kevin") return send(200, { puuid: "PUUID-KEVIN", gameName: "Kevin", tagLine: "EUW" });
      if (who === "mara") return send(200, { puuid: "PUUID-MARA", gameName: "Mara", tagLine: "EUW" });
      return send(404, {});
    }
    if (p.includes("/region/by-game/lol/")) return send(200, { game: "lol", region: "euw1" });
    if (p.includes("/active-games/by-summoner/")) return state.game ? send(200, state.game) : send(404, {});
    if (p.includes("/summoners/by-puuid/")) return send(200, { profileIconId: 29, summonerLevel: 240 });
    if (p.includes("/entries/by-puuid/")) return send(200, [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 48, wins: 61, losses: 55 }]);
    if (p.endsWith("/ids")) {
      if (p.includes("PUUID-ALT")) return send(400, {});
      const start = Number(u.searchParams.get("start")), count = Number(u.searchParams.get("count"));
      if (u.searchParams.get("queue") !== "420" || start >= 60) return send(200, []);
      const top = p.includes("/L") ? 5000 + Number(p.match(/\/L(\d)/)[1]) * 100 : 1060;
      return send(200, Array.from({ length: Math.min(count, 60) }, (_, i) => "EUW1_" + (top - i)));
    }
    if ((m = p.match(/matches\/EUW1_(\d+)\/timeline$/))) return send(200, timeline(Number(m[1])));
    if ((m = p.match(/matches\/EUW1_(\d+)$/))) { state.matchCalls++; return send(200, match(Number(m[1]), lane)); }
    send(404, {});
  });
  return new Promise((ok) => server.listen(state.port || 0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${server.address().port}`, state, close: () => server.close() })));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const m = await mock();
  console.log(m.url);
}
