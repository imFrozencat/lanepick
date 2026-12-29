# Lanepick

Draft-Helfer für League of Legends. Lane und Gegner wählen, passende Konterpicks sehen: berechnet aus aktuellen Winrates und eurer eigenen Bilanz, dazu Items, Runen, eine Gruppenansicht und ein Konter-Quiz.

## Online stellen

Ihr braucht einen kostenlosen Cloudflare-Account und einen Riot-API-Key.

1. **Riot-API-Key holen:** Auf https://developer.riotgames.com anmelden. Der Key auf der Startseite gilt nur 24 Stunden und reicht zum Ausprobieren. Für den Dauerbetrieb dort "Register Product" und dann "Personal API Key" wählen. Er ist für kleine private Gruppen gedacht, nicht für öffentliche Seiten.
2. **Cloudflare verbinden:** Im Cloudflare-Dashboard unter "Workers & Pages" dieses GitHub-Repository importieren. Build-Befehl leer lassen, Deploy-Befehl `npx wrangler deploy`. Die Datenbank wird beim ersten Deploy angelegt.
3. **Zwei Geheimnisse eintragen:** Beim Worker unter "Settings", "Variables and Secrets" als Typ "Secret":
   - `RIOT_API_KEY`: der Key aus Schritt 1
   - `GROUP_CODE`: ein eigener Code mit mindestens 8 Zeichen. Nur wer ihn kennt, sieht eure Daten.
4. **Seite öffnen,** Code eingeben, Riot-ID verbinden. Unter "Gruppe" gibt es den Einladungslink für die anderen.

## Gut zu wissen

- **Verbinden heißt Riot-ID eingeben.** Ein echter Riot-Login (RSO) ist nur mit einem von Riot geprüften Production-Key möglich. Die Seite liest nur öffentliche Spieldaten und fragt nie nach einem Passwort.
- **Tempo:** Ein Personal Key erlaubt etwa 100 Anfragen in 2 Minuten. 300 Spiele laden dauert deshalb rund 6 Minuten. Die Seite wartet von selbst und macht später weiter, wenn man sie schließt.
- **Key-Wechsel:** Neuen Key bei `RIOT_API_KEY` eintragen, fertig. Verbundene Accounts bleiben.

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

Für `npm run dev` die Datei `.dev.vars.example` als `.dev.vars` kopieren und ausfüllen.
