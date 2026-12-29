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

Winrates und Builds kommen über die offizielle Schnittstelle von [OP.GG](https://github.com/opgginc/opgg-mcp). Der Server frischt alle fünf Minuten eine Champion-Lane auf, ein ganzer Durchgang dauert knapp einen Tag. Neue Champions, Items, Augments, Bilder und Patch-Änderungen holt `npm run data`.

Das läuft jeden Donnerstag früh von selbst (`.github/workflows/daten.yml`). Vor dem Speichern vergleicht `scripts/check-data.mjs` die neuen Daten mit den alten, danach laufen alle Tests. Schlägt etwas fehl, bleibt der alte Stand online und der Lauf ist unter „Actions“ rot. Von Hand starten: Actions, „Daten aktualisieren“, „Run workflow“. Heal, Tankiness und Support-Art neuer Champions sind von Hand gepflegt, der Bericht des Laufs erinnert daran.

## Spielplan

Der Tab „Spielplan“ (`public/plan.js`) zeigt je Matchup, wer die Lane gewinnt, dazu Phasen, Waves, Skills und Build. `public/jungle.js` enthält den typischen Weg des Enemy Junglers. `public/laning.js` wertet die Zeitverläufe der 40 neuesten eigenen Games im Browser aus: Gold und CS bei Minute 10 und 14, Ganks und Positionen des Junglers. Die Objective-Zeiten stehen fest im Code und müssen bei einer neuen Season geprüft werden.

## Live-Daten

Laufende Games erkennt die Seite alle 10 Sekunden über Riots Spectator-API. Die Champ Select zeigt Riot nur im League Client. Dafür gibt es unter Einstellungen `lanepick-live.cmd` für Windows (Quelltext: `public/helper.txt`). Der Helfer liest Champions, Rollen, Bans und Modus und schickt sie mit einem persönlichen Code an die Seite, keine Namen. Er greift auf keinen Spielprozess und keinen Speicher zu (Vanguard), ein Test wacht darüber. Riot verlangt, dass Produkte mit League-Client-API im Developer Portal registriert sind. Ein neuer Download macht den alten Code ungültig.

Offene Seiten holen alle fünf Minuten neue Games, Gruppe und Winrates.

Die Seite „Live“ (`drawLive` in `public/app.js`) zeigt genau das, was gerade zählt: bannen, picken, vorbereiten, spielen. Die Coach-Karten kommen aus `coach` in `public/plan.js`. Auf der Botlane rechnen sie immer mit beiden Duos, sonst mit dir und deinem Gegner. Welche Skills als Fluchtweg oder CC zählen, steht in `scripts/kit-tags.mjs`, geprüft an den Beschreibungen in Data Dragon.

Fällt der Helfer kurz aus, bleibt alles stehen. Die Seite sagt, ob er läuft und ob es eine neuere Version gibt (`HELPER` in `src/worker.js`, `X-Live-V` in `public/helper.txt`, beide zusammen erhöhen).

## Als App

Lanepick ist eine installierbare Web-App (`manifest.webmanifest`, `sw.js`). Der Browser installiert sie, es gibt kein eigenes Programm auf dem PC. Der Service Worker lädt immer zuerst aus dem Netz und speichert nie etwas von `/api/`.

## Notizen und Quiz

Tipps zu Notizen (`public/notes.js`) und Quizfragen (`public/quiz.js`) entstehen im Browser aus Skill-Daten, Winrates und Faustregeln, ohne KI. Einschätzungen sind auf der Seite als solche markiert.

## Coaching

`public/coach.js` rechnet Rückblick, Wochenziel, Bannempfehlung, Duo-Finder und Patch-Check im Browser aus. `scripts/build-patch.mjs` vergleicht dafür Grund- und Skillwerte der letzten beiden Patches. Der Server merkt sich die Winrates je Patch, deshalb gibt es den Winrate-Vergleich ab dem nächsten Patch.

`public/compare.js` vergleicht nach jedem Game den Plan mit Riots Zeitverlauf: Level 2, Ward vor dem ersten Gank, Ganks, Ziel im 2v2, Farm, Vision, Win Condition, erster Dragon und Build. Auf der Botlane zählen alle vier Spieler. Gewertet wird nur, was der Zeitverlauf belegt. Ward-Positionen und Cooldown-Fenster stehen dort nicht, also fehlen sie. War die Seite im Game offen, gilt die Einschätzung von dort (`plans` im Browser), sonst wird sie aus den aktuellen Daten nachgerechnet. Ändert sich, was `readTimeline` speichert, muss `timelineVersion` in `public/laning.js` steigen.

## Entwickeln

```bash
npm install
npm test
```

## Aussehen

Solange niemand angemeldet ist oder Spiele fehlen, zeigt die Seite Rammus. Danach kommen die Farbtöne vom meistgespielten Champion und der Hintergrund vom Champion mit der besten Winrate (ab 10 Spielen). In den Einstellungen oben rechts lässt sich beides fest wählen, die Wahl bleibt auf dem Gerät. Die Farben je Champion berechnet `scripts/colors.mjs` aus dem Bild, die Regeln stehen in `public/look.js`.

## Spaßmodi

Augments bewertet `public/augs.js` von 1 bis 100: Champion-Kit, bereits genommene Augments und in ARAM zusätzlich die Wertung von OP.GG. Das ist eine Einschätzung, keine Winrate. Riot stellt angebotene und genommene Augments nicht über eine dokumentierte Schnittstelle bereit, deshalb trägt man sie von Hand ein. Bildschirmtexte liest Lanepick bewusst nicht aus: Dafür gibt es von Riot keine Freigabe. Champion, Modus und Gegner kommen live. Die ARAM-Werte frischt der Server laufend auf (`refreshAram`, `/api/aram`).

Der Item-Build darunter (`buildFor`) sortiert sich nach jedem genommenen Augment neu: üblicher Build als Grundlage, dazu gemeinsame Themen von Item und Augment und Augments, die ein bestimmtes Item verstärken. Bekannte Gegner zählen mit: ein Anti-Heal gegen Heal, Pen gegen mehrere Tanks, Armor oder MR passend zu ihrem Schaden. Auch das ist eine Einschätzung ohne Winrates.

ARAM, Arena und Custom Games erkennt der Live-Helfer, Custom Games nur er. Sie zählen nicht in die Bilanz.

Arena-Empfehlungen (`scripts/build-arena.mjs`) beruhen auf Champion-Kit und Augment-Beschreibung von Community Dragon. Riot erlaubt keine Winrates für Augments und Arena-Items, deshalb zeigt die Seite dort keine.

Bilanz, Winrates und Picks zählen nur Spiele auf der Kluft: Ranked Solo und Flex, Normal, Schnelles Spiel und Clash (`QUEUES` in `src/riot.js`). ARAM, Arena, URF und andere Modi werden gar nicht geladen. Der Tab „ARAM“ hat eigene Empfehlungen aus `public/data/aram.json`, gebaut von `scripts/build-aram.mjs` und erneuert mit `npm run data`. OP.GG gibt dort nur Augments ab Stufe 3 heraus. Für Arena gibt es über diese Schnittstelle keine Augment-Daten.

Schrift: Inter Tight, SIL Open Font License, siehe `public/fonts/OFL.txt`.
