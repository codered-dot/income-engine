Der AI Readiness Index ist seit heute als JSON-API erreichbar: `https://data.codered-engine.workers.dev`. Ein Aufruf liefert Punktzahl, Note, Rang und alle 11 Prüfungen einer Domain. Der Schlüssel kommt aus einem einzigen POST, ohne E-Mail und ohne Anmeldeformular, und der kostenlose Zugang erlaubt 100 Aufrufe pro Tag. Dieser Text zeigt, was in den Daten steht, was eine echte Antwort enthält und drei Dinge, die ein Entwickler an einem Nachmittag damit bauen kann.

## Was im Index steht

Fangen Sie mit `/v1/meta` an. Die Route beantwortet die Frage, was überhaupt in den Daten liegt, ohne Parameter und ohne dass Sie eine zweite Dokumentation lesen müssen. Sie liefert `domain_count`, also die Größe des Index am heutigen Tag, neben den festen Werten `check_count: 11`, `total_points: 100`, `category_count: 9` und `method_version: "1.0.0"`.

Der Index enthält also mehrere hundert öffentliche Websites. Die Seiten, die der Crawler abrufen kann, erhalten eine Bewertung; bei allen anderen steht der Grund, warum es nicht ging. Jede bewertete Domain behält eine Zeile pro Tag, aus unserem täglichen Crawl. Jede Zeile hat eine Punktzahl bis 100, eine Note, einen Rang, eine Kategorie und einen Prüfzeitpunkt in UTC. Der Crawl startet täglich um 05:41 UTC; ein Datensatz, den Sie am Morgen lesen, beschreibt die Website von vor wenigen Stunden.

Die 11 Prüfungen und ihre Höchstpunkte: KI-Crawler-Zugriff 10, llms.txt 10, MCP-Endpunkt 6, Markdown-Aushandlung 8, XML-Sitemap 6, strukturierte Daten 12, semantisches HTML 12, Extrahierbarkeit der Inhalte 12, Antwortsignale 12, maschinenlesbare Schnittstellen 6, Ladezeit und Sicherheit 6. Zusammen sind das 100 Punkte. Jede Prüfung meldet einen Wert, ein Maximum und einen Status `pass`, `partial` oder `fail`. Das ist brauchbarer als die Summe: Die Summe sagt nicht, wo die fehlenden Punkte geblieben sind.

Die Menge ändert sich, wenn Websites dazukommen oder ausfallen; jede Zahl in einem Text wird dadurch alt. Lesen Sie `domain_count` aus `/v1/meta`. Das ist die Zahl des Tages, und ihr gilt das Vertrauen, auch gegenüber diesem Text.

## Was ein Aufruf zurückgibt

```
curl https://data.codered-engine.workers.dev/v1/domain/netlify.com \
  -H "Authorization: Bearer $CODERED_API_KEY"
```

Die Form der Antwort für `netlify.com`, gekürzt auf die Felder, die die Geschichte tragen. Werte, die ein Crawl ändern kann, sind Platzhalter; das Maximum jeder Prüfung ist fest.

```json
{
  "domain": "netlify.com",
  "category": "developer",
  "score": "<0-100>",
  "grade": "<Band>",
  "rank": "<Position>",
  "checked_at": "<Zeit des letzten Crawls>",
  "method_version": "1.0.0",
  "checks": [
    { "id": "robots-ai", "name": "AI crawler access", "score": "<0-10>", "max": 10, "status": "<pass|partial|fail>" },
    { "id": "llms-txt", "name": "llms.txt file", "score": "<0-10>", "max": 10, "status": "<pass|partial|fail>" },
    { "id": "mcp", "name": "MCP endpoint", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" },
    { "id": "markdown-negotiation", "name": "Markdown negotiation", "score": "<0-8>", "max": 8, "status": "<pass|partial|fail>" },
    { "id": "sitemap", "name": "XML sitemap", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" },
    { "id": "structured-data", "name": "Structured data", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "semantic-html", "name": "Semantic HTML", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "extractability", "name": "Content extractability", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "answer-signals", "name": "Answer signals", "score": "<0-12>", "max": 12, "status": "<pass|partial|fail>" },
    { "id": "machine-interfaces", "name": "Machine interfaces", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" },
    { "id": "performance-safety", "name": "Performance and safety", "score": "<0-6>", "max": 6, "status": "<pass|partial|fail>" }
  ]
}
```

Die Liste ist die interessante Hälfte. `sitemap` kann auf einer Seite vollständig ausfallen, die trotzdem in den hohen Achtzigern liegt, und `machine-interfaces` kann im selben Datensatz fast bei null stehen. Ein Dashboard, das nur die Note zeigt, verbirgt beides.

Zwei Kleinigkeiten sparen Arbeit. Schema und ein führendes `www.` werden entfernt, `https://www.netlify.com/` und `netlify.com` liefern also denselben Datensatz. Eine unbekannte Domain antwortet mit 404 und `{"error":{"code":"domain_not_found"}}`. Ein Aufrufer kann damit „nicht gemessen“ von „gemessen und schlecht“ unterscheiden, ohne ein zweites Mal zu fragen.

## Drei Dinge, die an einem Nachmittag fertig sind

### Ein Verzeichnis, das sich selbst sortiert

Holen Sie `/v1/scores` seitenweise, speichern Sie die Zeilen und geben Sie sie in Rangfolge aus. `limit` steht standardmäßig auf 25 und erlaubt bis zu 100, zwei Seiten decken also einen Index von einigen hundert Zeilen ab. Ein `limit` über 50 gilt als Sammelabruf, und der kostenlose Zugang erlaubt davon 20 pro Tag — genug für einen Aufbau pro Tag.

Mit `category` und `grade` schneiden Sie eine Branche heraus: `?category=developer` für eine Liste von Entwicklerwerkzeugen, `?grade=A` für eine Auswahl. Weil der Index täglich neu bewertet wird, sortiert sich die Seite selbst um, ohne dass Sie eine Zeile von Hand pflegen. Zwischenspeichern Sie das JSON für den Tag und bauen Sie die Seite einmal neu, kurz nach 05:41 UTC.

### Ein Alarm, wenn die Punktzahl eines Wettbewerbers fällt

Lesen Sie `/v1/domain/{name}` für eine kurze Liste von Domains, speichern Sie die Punktzahl und die Prüfungen von gestern und vergleichen Sie. Senden Sie eine Nachricht, wenn die Summe fällt, und legen Sie die Prüfungen bei, die gefallen sind. „78 auf 74“ ist nicht umsetzbar, „robots-ai von 10 auf 4“ schon.

Ein Hinweis aus den echten Daten: `/v1/meta` meldet heute `change_count: 0`, der Index liefert also noch keinen Änderungsverlauf, den Sie abonnieren könnten. Halten Sie den vorherigen Datensatz selbst; das erlaubt zusätzlich einen Vergleich, den die API nicht anbietet.

### Ein Agent, der eine Website prüft, bevor er sie ausliest

Bevor Ihr Agent ein Ziel abruft, fragen Sie den Datensatz ab. `robots-ai` steht für den Zugriff von KI-Crawlern, `extractability` dafür, ob der Inhalt ohne Browser lesbar bleibt, und `markdown-negotiation` dafür, ob der Server eine Markdown-Fassung anbietet. Ein Agent, der eine Domain mit `robots-ai` bei 0 überspringt, vermeidet die Sperre, in die er beim ersten Abruf gelaufen wäre.

Das ist ein GET, die Antwort ist JSON, und CORS ist für GET offen. Derselbe Code läuft im Browser-Tab und im Worker. Mehr braucht es nicht: eine Anfrage, eine Verzweigung, eine Logzeile.

## Kostenloser Zugang und die zwei bezahlten Pläne

`POST /v1/keys` antwortet mit `plan: "free"`, `limit_per_day: 100` und einem Schlüssel, der genau einmal angezeigt wird; gespeichert wird nur ein Hash. 100 Aufrufe pro Tag reichen für alle Beispiele oben bei einer kleinen Liste, und 20 Sammelabrufe pro Tag reichen für das Verzeichnis.

Pro kostet 19 Dollar im Monat und erlaubt 10.000 Aufrufe pro Tag. Team kostet 79 Dollar im Monat und erlaubt 100.000 Aufrufe pro Tag. Beide Pläne werden außerhalb der API abgerechnet und von uns am Schlüssel eingeschaltet, weil im Worker kein Zahlungsdienstleister läuft; es gibt keine Kasse, die Sie ausfüllen. Ist das Tageskontingent aufgebraucht, antwortet die API mit 429 und den Feldern `retry_after` und `resets_at`. Das Kontingent wird um 00:00 UTC zurückgesetzt, und jede Antwort trägt den Stand in den Headern, sodass ein Client langsamer werden kann, bevor er abgewiesen wird.

## So prüfen Sie es mit Codered Data API

Die [Dokumentationsseite](https://data.codered-engine.workers.dev/) listet jeden Endpunkt mit einem echten Beispiel, und das [OpenAPI-Dokument](https://data.codered-engine.workers.dev/openapi.json) liegt für Code-Generatoren bereit.

1. Schlüssel anlegen: `curl -X POST https://data.codered-engine.workers.dev/v1/keys -d '{}'`. Legen Sie ihn als `CODERED_API_KEY` ab.
2. `/v1/meta` einmal beim Start lesen. Hat sich `method_version` geändert, lesen Sie die Prüfliste neu, bevor Sie sie anzeigen.
3. Eine Domain mit `/v1/domain/{domain}` holen und das ganze Feld `checks` speichern, nicht nur die Summe.
4. Mit `/v1/scores?limit=100&offset=0` und `offset=100` durch die ganze Liste gehen.
5. Eine Zeile pro Domain und Tag speichern und mit der Zeile davor vergleichen. Dieser Vergleich ist der Alarm.

Für die Einzelseite gibt es den [kostenlosen Agent-Readiness-Check](https://tools.codered-engine.workers.dev/de/agent-readiness) ohne Schlüssel, und [die Index-Seite](https://aiindex.codered-engine.workers.dev/) zeigt die Rangfolge mit den Belegen hinter jeder Punktzahl. Der [Bericht zum Stand der KI-Lesbarkeit](/de/ai-readiness-report/) liest dieselben Daten und zeigt, wie der Index als Ganzes aussieht.

Neu beim Thema? [KI-Sichtbarkeit messen](/de/ki-sichtbarkeit-messen/) zeigt vier Messungen, die Sie selbst erheben können, und [die Audit-API](/de/audit-api-nutzen/) dasselbe Muster aus Schlüssel und Aufruf.

## Häufige Fragen

### Brauche ich einen Schlüssel für die Index-Seite?

Nein. Die Rangliste ist öffentlich und ohne Schlüssel lesbar. Der Schlüssel gilt für die JSON-API, in der jeder Aufruf auf ein Tageskontingent zählt.

### Wie aktuell ist ein Datensatz?

Der Crawl läuft einmal pro Tag, Start 05:41 UTC. Jeder Datensatz trägt `checked_at`; Sie entscheiden, ob eine Punktzahl zu alt ist.

### Was passiert bei einer Domain, die nicht im Index steht?

Sie erhalten 404 mit `domain_not_found`. Der Index ist eine feste Liste öffentlicher Websites, kein Scanner auf Abruf; für jede andere URL nehmen Sie den kostenlosen Check.
