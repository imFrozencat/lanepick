// Nachgebaute Riot-API für Tests und lokale Entwicklung: node test/mock-riot.mjs [port]
import http from "node:http";

const POOL = { TOP: [266, 122, 86, 54, 114], JUNGLE: [64, 254, 60, 121, 11], MIDDLE: [103, 84, 238, 61, 1, 112], BOTTOM: [222, 51, 202, 81, 145], UTILITY: [412, 89, 117, 16, 111] };
const LANES = Object.keys(POOL);
const rnd = (seed) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

export function match(n) {
  const r = rnd(n * 7919), pick = (a) => a[Math.floor(r() * a.length)];
  const blueWins = r() < 0.5;
  const participants = [];
  for (const lane of LANES) {
    const a = pick(POOL[lane]), b = pick(POOL[lane].filter((x) => x !== a));
    for (const [side, champ] of [[100, a], [200, b]]) {
      const me = side === 100 && lane === "MIDDLE";
      participants.push({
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

export function mock({ limitAfter = Infinity } = {}) {
  const state = { calls: 0, matchCalls: 0, limitAfter, keyChanged: false };
  const server = http.createServer((q, s) => {
    const u = new URL(q.url, "http://x"), p = decodeURIComponent(u.pathname);
    const send = (code, body, h = {}) => { s.writeHead(code, { "Content-Type": "application/json", ...h }); s.end(JSON.stringify(body)); };
    if (p === "/mcp") {
      state.opgg = (state.opgg || 0) + 1;
      let raw = ""; q.on("data", (c) => (raw += c)).on("end", () => {
        const { name, arguments: a } = JSON.parse(raw).params;
        const item = (ids) => [{ ids, play: 10 }];
        const text = name === "lol_get_champion_analysis" ? 'class X: data\nclass Data: core_items,boots\nclass Items: ids,play\n\nX(Data(Items([3118,4645],10),Items([3020],9)))'
          : JSON.stringify({ data: { summary: { positions: [{ name: a.position.toUpperCase(), stats: { win_rate: 0.52, play: 5000 } }] }, trends: { win: [{ version: "16.24" }] }, counters: [{ champion_id: 84, play: 1000, win: 550 }],
            core_items: item([3118, 3157]), boots: item([3111]), recommended_play_style: "defensive" } });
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
    if (p.includes("/summoners/by-puuid/")) return send(200, { profileIconId: 29, summonerLevel: 240 });
    if (p.includes("/entries/by-puuid/")) return send(200, [{ queueType: "RANKED_SOLO_5x5", tier: "GOLD", rank: "II", leaguePoints: 48, wins: 61, losses: 55 }]);
    if (p.endsWith("/ids")) {
      if (p.includes("PUUID-ALT")) return send(400, {});
      const start = Number(u.searchParams.get("start")), count = Number(u.searchParams.get("count"));
      if (u.searchParams.get("queue") !== "420" || start >= 60) return send(200, []);
      const top = p.includes("/L") ? 5000 + Number(p.match(/\/L(\d)/)[1]) * 100 : 1060;
      return send(200, Array.from({ length: Math.min(count, 60) }, (_, i) => "EUW1_" + (top - i)));
    }
    if ((m = p.match(/matches\/EUW1_(\d+)$/))) { state.matchCalls++; return send(200, match(Number(m[1]))); }
    send(404, {});
  });
  return new Promise((ok) => server.listen(state.port || 0, "127.0.0.1", () => ok({ url: `http://127.0.0.1:${server.address().port}`, state, close: () => server.close() })));
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const m = await mock();
  console.log(m.url);
}
