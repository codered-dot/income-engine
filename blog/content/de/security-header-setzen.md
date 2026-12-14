Security-Header sind Anweisungen an den Browser, die bestimmte Angriffe verhindern oder begrenzen. Sie werden in der HTTP-Antwort gesetzt, nicht im HTML. Der sichere Weg ist eine Reihenfolge: zuerst beobachten, dann einfache Regeln erzwingen, dann die Content-Security-Policy schrittweise verschärfen. Wer alle Header gleichzeitig einschaltet, bricht die Seite und rollt alles zurück.

## Erst beobachten, dann erzwingen

Eine Content-Security-Policy kann Skripte, Styles und Bilder blockieren. Deshalb beginnt sie im Modus `Content-Security-Policy-Report-Only`. In diesem Modus blockiert der Browser nichts, sondern meldet Verstöße an eine konfigurierte Adresse.

Das Vorgehen:

1. Policy im Report-Only-Modus ausliefern.
2. Die Meldungen einige Tage sammeln, mindestens einen vollen Nutzungszyklus.
3. Die gemeldeten Quellen prüfen und in die Policy aufnehmen oder die Ursache beheben.
4. Erst danach auf den enforce-Modus umschalten.

Die übrigen Header haben dieses Problem nicht. `X-Content-Type-Options`, `Referrer-Policy` und `Permissions-Policy` sind risikoarm und können sofort gesetzt werden.

## Die Reihenfolge der einfachen Header

Beginnen Sie mit den Headern, die kaum etwas kaputt machen können:

- **`X-Content-Type-Options: nosniff`.** Verhindert, dass der Browser eine Datei als anderen Typ interpretiert. Ein Skript, das als Bild ausgeliefert wird, bleibt damit ein Bild.
- **`Referrer-Policy: strict-origin-when-cross-origin`.** Sendet bei fremden Zielen nur den Ursprung, nicht den vollen Pfad. Das ist ein guter Standard für fast jede Seite.
- **`Permissions-Policy`.** Schaltet Funktionen ab, die die Seite nicht braucht, etwa Kamera oder Standort. Eine leere oder sehr kurze Liste ist üblich.
- **Frame-Regeln.** `Content-Security-Policy: frame-ancestors 'none'` verhindert das Einbetten. Wer Einbettung erlauben will, nennt die erlaubten Ursprünge. `X-Frame-Options` bleibt als Fallback für ältere Clients, widerspricht aber nicht.

Prüfen Sie nach jedem Schritt, ob die Seite noch funktioniert. Ein Header, der ein Widget blockiert, wird sonst erst beim Nutzer bemerkt.

Cookies gehören zum selben Thema, auch wenn sie keine Header sind. Ein Sitzungscookie braucht `Secure`, damit es nur über HTTPS gesendet wird, `HttpOnly`, damit JavaScript es nicht lesen kann, und `SameSite`, um es bei fremden Seiten nicht mitzuschicken. Ein Cookie ohne diese Attribute ist ein offenes Fenster, auch wenn alle Header korrekt gesetzt sind.

## HSTS mit Bedacht

`Strict-Transport-Security` weist den Browser an, die Seite künftig nur über HTTPS zu laden. Die Wirkung ist langlebig: Ein Browser merkt sich die Regel für die angegebene Dauer.

- **Voraussetzung.** Die Seite muss über HTTPS erreichbar sein, und `http://` muss auf `https://` weiterleiten. Sonst sperren Sie Nutzer aus.
- **Startwert.** Beginnen Sie mit einer kurzen Laufzeit, etwa einem Tag, und erhöhen Sie sie, wenn alles funktioniert.
- **`includeSubDomains`.** Nur setzen, wenn wirklich jede Subdomain HTTPS spricht. Eine vergessene Subdomain wird sonst unerreichbar.
- **`preload`.** Das ist eine Aufnahme in eine Liste, die im Browser fest eingebaut ist. Die Rücknahme dauert lange. Setzen Sie es erst, wenn die Regel dauerhaft gilt.

Ein häufiger Fehler: HSTS auf der einen Subdomain setzen und auf einer anderen mit HTTP arbeiten. Der Browser wendet die Regel dann auch dort an.

Prüfen Sie vor dem Start außerdem die Kette der Weiterleitungen. `http://example.com` sollte direkt auf `https://example.com` zeigen, möglichst mit einem einzigen Sprung. Eine Kette über mehrere Hosts verzögert jede Anfrage und erschwert die Fehlersuche, wenn ein Glied ausfällt.

## CSP ohne Blockade einführen

Eine brauchbare erste Policy ist restriktiv, aber nicht leer:

```text
default-src 'self';
script-src 'self';
style-src 'self';
img-src 'self' data:;
font-src 'self';
connect-src 'self';
frame-ancestors 'none';
base-uri 'self';
form-action 'self';
```

Für Inline-Skripte gibt es zwei saubere Wege: einen Nonce pro Antwort oder einen Hash des Skriptinhalts. `'unsafe-inline'` hebt den Schutz praktisch auf und sollte nur eine Übergangslösung sein. Wenn ein Drittanbieter eingebunden werden muss, nennen Sie den genauen Ursprung, nicht `*`.

Beim Umstieg auf enforce hilft es, die Policy zuerst auf einer einzelnen Seite oder einem Pfad zu testen. Ein Rollback ist dann eine Zeile in der Konfiguration, nicht ein neuer Deploy der ganzen Anwendung.

Für die Meldungen im Report-Only-Modus brauchen Sie einen Endpunkt, der die Berichte annimmt. `report-uri` ist weit verbreitet, `report-to` ist der neuere Weg über die Reporting-API. Beide können parallel gesetzt werden. Ohne Endpunkt sammelt der Browser die Meldungen nur lokal, und Sie sehen keine Verstöße.

## Bewerten statt Perfektion jagen

Ein Header-Grade ist eine Orientierung, kein Ziel an sich. Wichtiger ist die Frage, ob die gesetzten Regeln zur Seite passen:

- Ist die Seite über HTTPS erreichbar, und leitet HTTP weiter?
- Blockiert die Policy wirklich fremde Skripte, oder erlaubt sie alles?
- Ist die Seite gegen Einbettung geschützt, wenn sie es sein soll?
- Sind Cookies mit `Secure`, `HttpOnly` und `SameSite` gesetzt?
- Erlaubt die Policy Dinge, die die Seite nie braucht, etwa `object-src` aus fremden Quellen?

Ein perfekter Grade mit einer Policy, die bei jeder Änderung bricht, ist schlechter als ein mittlerer Grade mit einer stabilen Regel. Dokumentieren Sie, warum eine Ausnahme existiert. Beim nächsten Audit spart das die Diskussion.

Wie Header und Barrierefreiheit zusammenhängen, ist kein Zufall: Beide verlangen, dass die Seite vorhersehbar funktioniert. Die Grundlagen stehen in [Barrierefreiheit: die Grundlagen, die zählen](/de/barrierefreiheit-grundlagen/). Und wenn nach dem Deploy eine Weiterleitung oder eine tote URL auffällt, hilft [Sitemap prüfen: die Fehler, die man übersieht](/de/sitemap-pruefen/).

## So prüfen Sie es mit dem Security-Headers-Builder

1. Öffnen Sie den [Security-Headers-Builder](https://tools.codered-engine.workers.dev/de/security-headers).
2. Wählen Sie die Header, die zu Ihrer Seite passen: CSP, HSTS, Frame-Regeln und Referrer-Policy.
3. Kopieren Sie die fertigen Werte in Ihre Server- oder CDN-Konfiguration.
4. Setzen Sie zuerst die risikoarmen Header und lesen Sie die Antwort mit `curl -I` nach.
5. Beginnen Sie die CSP im Report-Only-Modus und sammeln Sie Meldungen.
6. Wiederholen Sie die Prüfung nach dem Umschalten auf enforce.

Der Builder schreibt die Werte; ob sie ankommen, zeigt die Antwort des Servers. Wenn ein CDN oder Proxy Header entfernt, sehen Sie das dort und nicht in der Anwendungskonfiguration.

## FAQ

### Muss ich alle Header auf einmal setzen?

Nein. `nosniff`, `Referrer-Policy` und `Permissions-Policy` sind schnell gesetzt. HSTS und CSP brauchen eine Vorbereitung. Die Reihenfolge senkt das Risiko, eine Funktion zu blockieren.

### Warum fehlt ein Header, obwohl ich ihn in der Anwendung setze?

Meist entfernt ein Proxy, ein CDN oder eine Serverless-Plattform ihn. Prüfen Sie die Live-Antwort mit `curl -I`, nicht die Konfigurationsdatei. Der letzte Dienst in der Kette entscheidet, was beim Client ankommt.

### Ist HSTS ohne Preload sinnvoll?

Ja. Der Schutz gilt für jeden Browser, der die Seite einmal über HTTPS gesehen hat. Preload ist eine zusätzliche, schwer rückgängig zu machende Stufe und nur für Seiten gedacht, die dauerhaft ausschließlich HTTPS nutzen.
