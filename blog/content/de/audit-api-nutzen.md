Die Audit-API prüft eine öffentliche Seite auf Agent Readiness und liefert das Ergebnis als JSON. Ein Schlüssel, ein `POST` und eine Antwort mit Punktzahl, fehlgeschlagenen Prüfungen und konkreten Korrekturen. Der Aufruf ist klein genug für ein Skript und stabil genug für eine Pipeline.

## Schlüssel holen und speichern

Der Schlüssel entsteht mit `POST /v1/keys`. Der Endpunkt braucht keine Authentifizierung, weil er den Schlüssel erst erzeugt. Es gibt zwei Wege:

- **Freier Schlüssel.** Sie senden eine E-Mail-Adresse im Feld `email`. Die Adresse wird nur als Hash gespeichert. Der freie Tarif erlaubt 50 Aufrufe pro Monat und 60 pro Minute.
- **Bezahlter Schlüssel.** Sie senden die ID eines Apify-Laufs des Actors `audit-api-gateway` im Feld `apify_run_id`. Der Schlüssel hat kein Monatslimit und 300 Aufrufe pro Minute.

Die Antwort enthält den Schlüssel im Feld `key`, außerdem `key_id`, `tier`, `monthly_quota` und `calls_remaining_this_month`. Der Klartextschlüssel wird nicht gespeichert und lässt sich nicht erneut anzeigen. Legen Sie ihn sofort in einem Secret Store ab, nie im Repository.

```bash
curl -sS -X POST https://audit-api.codered-engine.workers.dev/v1/keys \
  -H "content-type: application/json" \
  -d '{"apify_run_id":"IHR_RUN_ID"}'
```

Für den freien Schlüssel enthält der Body nur das Feld `email`. Danach senden Sie den Schlüssel bei jedem weiteren Aufruf als `Authorization: Bearer <key>`.

## Ein Audit in einem Aufruf

Der zentrale Endpunkt ist `POST /v1/audit`. Der Body braucht nur `url`; optional sind `max_fixes` (Standard 3, höchstens 10) und `include_evidence` (Standard `false`).

```bash
curl -sS -X POST https://audit-api.codered-engine.workers.dev/v1/audit \
  -H "authorization: Bearer $AUDIT_KEY" \
  -H "content-type: application/json" \
  -d '{"url":"https://example.com/","max_fixes":5}'
```

Die Antwort enthält:

- `url` – die endgültige URL nach Weiterleitungen.
- `score` – 0 bis 100, dazu `grade` und `max_score`.
- `summary` – etwa „7/11 checks pass“.
- `checks` – alle elf Prüfungen mit Punktzahl und Status (`pass`, `partial`, `fail`).
- `failed_checks` – die fehlgeschlagenen Prüfungen mit `points_lost` und optional `evidence`.
- `fixes` – konkrete Korrekturen, sortiert nach Punkten.

Zusätzlich nennt die Antwort in den Headern `X-Usage-Used`, `X-Quota-Left` und `X-RateLimit-Remaining`. Diese Werte sind für eine Pipeline oft wichtiger als der Body, weil sie den Verbrauch ohne zweiten Aufruf zeigen.

## Die Antwort in Arbeit übersetzen

Eine Punktzahl allein sagt nicht, was zu tun ist. Der Bericht ist so gebaut, dass Sie mit den verlorenen Punkten arbeiten können.

1. **Nach `points_lost` sortieren.** Die größten Verluste zuerst.
2. **`failed_checks` lesen.** Jeder Eintrag nennt eine kurze Ursache.
3. **`evidence` nur bei Bedarf.** Mit `include_evidence: true` enthält jede fehlgeschlagene Prüfung die Belegzeilen. Die Antwort wird größer; der Preis pro Aufruf bleibt ein Unit.
4. **Ein Fix pro Lauf.** Wer Template, Header und robots.txt gleichzeitig ändert, weiß nicht, was gewirkt hat.
5. **Erneut prüfen und vergleichen.** Speichern Sie beide Antworten und vergleichen Sie die Punktzahl pro Prüfung, nicht nur die Summe.

Ein `grade` von A+ bis F ist eine Orientierung. Ein mittlerer Grade mit einer stabilen Seite ist besser als ein perfekter Grade, der bei jeder Änderung bricht. Die Prüfung mit strukturierten Daten ist ein gutes Beispiel: Ein gültiger Block, der zur Seite passt, ist mehr wert als drei Blöcke mit erfundenen Feldern. Die Grundlagen stehen in [Strukturierte Daten mit JSON-LD richtig einsetzen](/de/strukturierte-daten-json-ld/).

## Weitere Endpunkte und Grenzen

Neben dem Audit bietet die API vier spezialisierte Endpunkte:

- `GET /health` – Zustand, Grenzen und Preise, ohne Authentifizierung.
- `GET /v1/usage` – Verbrauch, Restkontingent und Ratenlimit für den Schlüssel.
- `POST /v1/headers` – Sicherheitsheader, Cookies und TLS-Fakten einer Seite. Mit `check_http_redirect` prüfen Sie zusätzlich die Weiterleitung von `http://`.
- `POST /v1/mcp-check` – MCP-Erkennungsdatei oder Endpunkt. `mode` ist `auto`, `discovery` oder `endpoint`.
- `POST /v1/sitemap-diff` – zwei Sitemaps vergleichen, mit `site_a` als Basis und `site_b`.

Die Grenzen sind dokumentiert: höchstens 16.384 Byte Request-Body, 20 Sekunden Zeitlimit, höchstens 10 Korrekturen pro Antwort und 20.000 Sitemap-URLs pro Seite. Ein zu großer Body liefert `413`, ein ungültiges Feld `422`, ein fehlender oder falscher Schlüssel `401`, ein aufgebrauchtes Kontingent `402`.

Für MCP-Endpunkte lohnt ein separater Blick. Wie ein Handshake abläuft und welche Fehler ein Client nicht verzeiht, steht in [MCP-Server testen: Handshake, Tools, Fehlerfälle](/de/mcp-server-testen/).

## In Skripten und Pipelines

Drei Muster haben sich bewährt:

1. **Zuerst `/health`.** Prüfen Sie vor dem Lauf, ob der Dienst antwortet. Ein Fehlschlag dort ist kein Audit-Fehler.
2. **Fehler unterscheiden.** `401` und `422` sind Programmierfehler und werden nicht wiederholt. `429` und `5xx` sind vorübergehend; ein Retry mit Wartezeit ist sinnvoll.
3. **Ergebnis speichern.** Legen Sie die JSON-Antwort mit Datum und URL ab. Ein Vergleich über Wochen zeigt Trends, die ein einzelner Lauf nicht zeigt.

Loggen Sie den Schlüssel nicht und schreiben Sie ihn nicht in Fehlermeldungen. Ein `Authorization`-Header gehört in eine Umgebungsvariable, nicht in ein Skript im Repository. Wenn ein Schlüssel versehentlich veröffentlicht wurde, erzeugen Sie einen neuen und betrachten Sie den alten als verloren.

## So prüfen Sie es mit der AgentReady Audit API

1. Öffnen Sie die [AgentReady Audit API](https://audit-api.codered-engine.workers.dev/) und rufen Sie `/health` auf.
2. Erzeugen Sie einen Schlüssel mit `POST /v1/keys` und speichern Sie ihn sicher.
3. Rufen Sie `POST /v1/audit` mit einer Testseite und `max_fixes: 5` auf.
4. Lesen Sie die Header für Verbrauch und Ratenlimit.
5. Prüfen Sie die Antwort gegen die Felder `score`, `failed_checks` und `fixes`.
6. Rufen Sie `GET /v1/usage` auf und vergleichen Sie den Verbrauch.
7. Speichern Sie die Antwort als JSON und wiederholen Sie den Lauf nach einer Änderung.

Die API liefert die Fakten. Die Reihenfolge der Korrekturen und die Entscheidung, was Priorität hat, bleiben bei Ihnen.

## FAQ

### Was passiert, wenn das Monatskontingent aufgebraucht ist?

Der Aufruf antwortet mit `402`. `GET /v1/usage` zeigt Verbrauch, Rest und das Rücksetzdatum. Danach brauchen Sie entweder einen neuen Monat oder einen bezahlten Schlüssel über einen Apify-Lauf.

### Ist `include_evidence` einen eigenen Aufruf wert?

Nur wenn Sie die Belegzeilen brauchen. Ein Aufruf kostet ein Unit, unabhängig von `include_evidence`. Die Antwort wird größer und enthält mehr Details, was bei der Fehlersuche hilft, aber für einen schnellen Überblick nicht nötig ist.

### Kann ich eine lokale oder interne Seite prüfen?

Nein. Die API ruft die URL aus dem öffentlichen Netz ab. `localhost`, private IP-Adressen und Seiten hinter einer Anmeldung funktionieren nicht. Prüfen Sie in diesem Fall eine öffentliche Staging-URL.
