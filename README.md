# Lanepick

Draft-Helfer für League of Legends. Lane und Gegner wählen, passende Konterpicks sehen: berechnet aus aktuellen Winrates und eurer eigenen Bilanz, dazu Items, Runen, eine Gruppenansicht und ein Konter-Quiz.

## Online stellen

Einmalig nötig ist nur ein kostenloser Cloudflare-Account.

1. Im Cloudflare-Dashboard unter "Workers & Pages" dieses GitHub-Repository importieren.
2. Build-Befehl leer lassen, Deploy-Befehl `npx wrangler deploy`. Die Datenbank wird beim ersten Deploy angelegt.
3. Den Link verschicken. Jeder meldet sich dort mit Riot-ID und eigenem API-Key von https://developer.riotgames.com an.

## Gut zu wissen

- **Anmelden heißt Riot-ID und API-Key eingeben.** Beides bleibt im Browser des Geräts. Der Server nutzt den Key für die Abfrage und speichert ihn nicht. Er kann nicht prüfen, ob dir die Riot-ID gehört; das ginge nur mit einem echten Riot-Login (RSO) und Production-Key.
- **Wer sich anmeldet, sieht die Gruppe:** also Riot-ID, Rang und Bilanz aller Angemeldeten.
- **Tempo:** Ein Personal Key erlaubt etwa 100 Anfragen in 2 Minuten. 300 Spiele laden dauert deshalb rund 6 Minuten. Die Seite wartet von selbst und macht später weiter, wenn man sie schließt.
- **Zwei Arten von Keys:** Der temporäre ist sofort da und gilt 24 Stunden. Der dauerhafte („Personal API Key“) wird einmal über „Register Product“ bei Riot beantragt.
- **Abgelaufener Key:** Danach fragt die Seite nach einem neuen, die Spiele bleiben gespeichert.

## So rechnet die Seite

Geschätzte Winrate = Winrate im Matchup + deine Form mit dem Champion + deine Bilanz in genau diesem Matchup − Abzug für wenig Übung ± Team-Fit. Kleine Stichproben werden geglättet, damit drei Siege aus drei Spielen nicht alles andere schlagen. Der Code dazu steht in `public/score.js`.

Winrates und Builds kommen über die offizielle Schnittstelle von [OP.GG](https://github.com/opgginc/opgg-mcp). Der Server frischt alle fünf Minuten eine Champion-Lane auf, ein ganzer Durchgang dauert knapp einen Tag. Neue Champions und Bilder holt `npm run data`.

## Spielplan

Der Tab „Spielplan“ (`public/plan.js`) zeigt je Matchup Verhalten, Zeiten und Ziele. Die Objective-Zeiten stehen fest im Code und müssen bei einer neuen Season geprüft werden.

## Entwickeln

```bash
npm install
npm test
```
