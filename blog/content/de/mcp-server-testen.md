Ein MCP-Server ist dann brauchbar, wenn ein fremder Client ohne Vorwissen eine Verbindung aufbauen, die Werkzeugliste lesen und ein Werkzeug aufrufen kann. Der Test prüft deshalb nicht die interne Logik, sondern die Schnittstelle: Transport, Handshake, Beschreibungen und Fehlerfälle. Die meisten Ausfälle entstehen an einer dieser vier Stellen, nicht im Werkzeug selbst.

## Transport und Erreichbarkeit

Das Model Context Protocol nutzt JSON-RPC 2.0. Für entfernte Server ist Streamable HTTP der übliche Transport. Ein Client sendet `POST` an den MCP-Endpunkt, zum Beispiel `https://example.com/mcp`, mit `Content-Type: application/json` und einem Body, der eine JSON-RPC-Anfrage enthält.

Prüfen Sie zuerst die Grundlagen:

- **URL und Methode.** Der Endpunkt antwortet auf `POST`. Ein `GET` darf eine kurze Beschreibung oder `405` liefern, aber kein HTML-Formular.
- **Antworttyp.** `application/json` oder `text/event-stream`. Alles andere bricht viele Clients.
- **Authentifizierung.** Wenn der Server einen Token verlangt, muss er das mit `401` und einem `WWW-Authenticate`-Header sagen, nicht mit einer HTML-Anmeldeseite.
- **TLS und Header.** Gültiges Zertifikat, kein Mixed Content, keine Challenge-Seite davor.

Ein Minimaltest mit `curl` zeigt, ob der Endpunkt überhaupt JSON-RPC spricht:

```bash
curl -sS -X POST https://example.com/mcp \
  -H "content-type: application/json" \
  -H "accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

Antwortet der Server mit einem JSON-Objekt, das `jsonrpc`, `id` und `result` enthält, ist der Transport in Ordnung. Kommt eine HTML-Seite oder ein leerer Body, liegt der Fehler vor der Protokollebene.

Zwei Details werden oft übersehen. Erstens die Sitzung: Vergibt der Server in der Antwort einen `Mcp-Session-Id`-Header, muss jede weitere Anfrage diesen Wert im Header `Mcp-Session-Id` senden. Ohne ihn antwortet ein korrekter Server mit `400`, und der Client bricht ab. Zweitens CORS: Ein Client, der im Browser läuft, sendet zuerst eine `OPTIONS`-Anfrage. Erlaubt der Server diese nicht, funktioniert der Endpunkt nur aus Node oder aus einer Desktop-Anwendung.

## initialize: Version und Fähigkeiten

Der Handshake ist der wichtigste Schritt. Der Client nennt eine Protokollversion und seine Fähigkeiten, der Server antwortet mit seiner Version, seinen Fähigkeiten und seinem Namen.

Prüfen Sie die Antwort auf vier Dinge:

1. **`protocolVersion`.** Der Server gibt eine Version zurück, die er wirklich unterstützt. Weicht sie ab, muss der Client entscheiden, ob er weitermacht.
2. **`capabilities`.** Der Server nennt nur, was er anbietet, etwa `tools`. Ein leerer Wert ist erlaubt, ein fehlender ist ein Fehler.
3. **`serverInfo`.** Name und Version sind gesetzt. Beides hilft bei der Fehlersuche in Logs.
4. **Session-Verhalten.** Wenn der Server eine `Mcp-Session-Id` vergibt, muss er sie in späteren Anfragen akzeptieren. Ein Server, der die Sitzung vergisst, bricht nach dem ersten Aufruf ab.

Danach sendet der Client eine Benachrichtigung `notifications/initialized`. Der Server antwortet darauf nicht. Ein Server, der hier mit einem Fehler antwortet, hat die Protokollregeln nicht umgesetzt.

## tools/list: Namen, Beschreibungen, inputSchema

Der Aufruf `tools/list` liefert die Werkzeuge. Für jeden Eintrag gilt:

- **`name`** ist eindeutig, stabil und ohne Leerzeichen. Clients speichern den Namen und rufen ihn später auf. Eine Umbenennung ist eine brechende Änderung.
- **`description`** sagt, was das Werkzeug tut und wann es zu benutzen ist. Ein Modell wählt das Werkzeug nach dieser Beschreibung, nicht nach dem Namen allein.
- **`inputSchema`** ist ein gültiges JSON Schema mit `type`, `properties` und `required`. Fehlt das Schema, kann der Client die Argumente nicht prüfen.
- **`annotations`** sind optional, aber nützlich: `readOnlyHint` und `destructiveHint` helfen bei der Entscheidung, ob ein Aufruf eine Bestätigung braucht.

Ein häufiger Fehler ist ein Schema, das alles als String erwartet, obwohl das Werkzeug Zahlen oder boolesche Werte braucht. Der Client sendet dann `` `true` `` statt `true`, und der Server lehnt ab. Prüfen Sie jedes Pflichtfeld mit einem echten Wert.

Ein zweiter Fehler: Werkzeuge, die nur in der Dokumentation beschrieben sind, aber nicht in `tools/list` erscheinen. Ein Client kann sie nicht erfinden.

## Ein echter Aufruf und die Fehlerfälle

Lesen reicht nicht. Rufen Sie mindestens ein Werkzeug mit realen Argumenten auf und prüfen Sie das Ergebnisformat. Achten Sie darauf, dass der Aufruf `name` und `arguments` getrennt sendet und nicht eine flache Mischung aus beidem. Ein Werkzeug liefert `content` als Liste von Teilen, üblicherweise Text. Ein `isError: true` im Ergebnis ist ein fachlicher Fehler, kein Protokollfehler; der Client muss ihn anzeigen können.

Testen Sie danach die unangenehmen Fälle:

- **Unbekanntes Werkzeug.** `tools/call` mit einem falschen Namen muss einen JSON-RPC-Fehler mit Code `-32602` liefern, keine leere Antwort.
- **Fehlendes Pflichtfeld.** Der Server erklärt, welches Feld fehlt, statt mit `500` abzubrechen.
- **Ungültiges JSON.** Der Server antwortet mit einem Fehlerobjekt, nicht mit einem Stacktrace in HTML.
- **Zeitüberschreitung.** Ein langsames Werkzeug sollte innerhalb einer definierten Grenze antworten. Ein Client wartet nicht unbegrenzt.
- **Große Antwort.** Eine Antwort mit mehreren Megabyte wird abgeschnitten oder abgelehnt. Definieren Sie eine Grenze und halten Sie sie ein.

Wenn diese Fälle sauber beantwortet werden, ist der Server für einen fremden Client benutzbar. Alles andere ist Optimierung.

## So prüfen Sie es mit dem MCP-Checker

1. Öffnen Sie den kostenlosen [MCP-Checker](https://tools.codered-engine.workers.dev/de/mcp-checker).
2. Geben Sie die Endpunkt-URL ein, etwa `https://example.com/mcp`, und starten Sie die Prüfung.
3. Lesen Sie zuerst das Ergebnis des Handshakes: Version, Fähigkeiten und Server-Name.
4. Prüfen Sie die Werkzeugliste. Fehlt ein Werkzeug, das Ihre Dokumentation nennt, ist die Liste unvollständig.
5. Prüfen Sie ein `inputSchema` auf Pflichtfelder und Typen.
6. Wiederholen Sie die Prüfung nach jeder Änderung am Server.

Der Checker ersetzt keinen Aufruf mit echten Daten. Er zeigt aber schnell, ob ein Client den Server überhaupt erreicht und versteht. Wie die Prüfung in eine Pipeline passt, steht in [Agent Readiness einer Website prüfen](/de/agent-readiness-pruefen/). Wenn Sie dieselben Prüfungen lieber per HTTP aus einem Skript auslösen, hilft [Audit-API nutzen: Schlüssel, Aufruf, Auswertung](/de/audit-api-nutzen/).

## FAQ

### Muss ein MCP-Server OAuth unterstützen?

Nein. Für einen öffentlichen Server ohne persönliche Daten reicht ein Bearer-Token oder gar keine Authentifizierung. Sobald ein Werkzeug im Namen eines Nutzers handelt, brauchen Sie eine echte Autorisierung mit kurzlebigen Tokens.

### Welche Protokollversion soll der Server angeben?

Die neuere Version, die er wirklich umsetzt. Der Client sendet seine Version im `initialize`-Aufruf; der Server antwortet mit der Version, die er unterstützt. Weicht sie ab, muss der Client entscheiden, ob er weitermacht. Eine erfundene Version führt später zu schwer auffindbaren Fehlern.

### Wie viele Werkzeuge sollte ein Server anbieten?

So wenige wie möglich und so viele wie nötig. Jedes Werkzeug kostet Kontext und erhöht die Gefahr, dass ein Client das falsche wählt. Fassen Sie ähnliche Aktionen zusammen, statt für jede Variante ein eigenes Werkzeug anzulegen.
