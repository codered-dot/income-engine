Eine Seite fällt selten in einem Schritt aus der Suche. Sie verliert eine Zeile im Kopf, antwortet weiter mit 200 und wird nicht mehr indexiert. Fünf Änderungen verursachen den größten Teil davon, und jede ist im HTML sichtbar, bevor sie im Traffic-Bericht sichtbar wird. Eine Überwachung auf SEO-Regressionen liest dieses HTML nach Zeitplan und vergleicht es mit der letzten guten Kopie.

## Die fünf Änderungen, die eine Seite aus dem Index nehmen

| Änderung | Was die Seite zeigt | Warum es Geld kostet |
| --- | --- | --- |
| Canonical verschoben oder entfernt | Ein `rel=canonical` auf einen Staging-Host, eine Variante oder nichts | Signale sammeln sich auf einer URL, die Sie nicht kontrollieren |
| `noindex` ergänzt | Eine neue Anweisung im robots-Meta-Tag | Die Seite bleibt live und verlässt den Index |
| Titel überschrieben | Jede Seite zeigt denselben Firmennamen | Das Ergebnis bleibt, der Klick nicht |
| hreflang defekt | Verweise auf eine URL mit 404 oder auf den falschen Markt | Die falsche Seite geht an die falsche Sprache |
| Statuscode geändert | Aus 200 wird 301, 302, 404 oder 410 | Inhalt wandert, das Signal bleibt an der alten URL |

Vier davon entfernen oder schwächen eine Seite im Index. Der defekte hreflang nicht, ein Werkzeug, das ihn als kritisch meldet, liegt also falsch: Er schickt Suchende eines Marktes auf die falsche Seite, was wie ein Ranking-Problem aussieht und ein Routing-Problem ist.

Der Titel ist die zweite Ausnahme. Ein Titel, den die Vorlage ersetzt, entfernt nichts aus dem Index, nur den Grund zum Klicken.

## Warum Sie es spät erfahren

Jede Überwachung, die Sie schon haben, meldet etwas anderes. Eine Verfügbarkeitsprüfung sieht 200 und nennt die Seite gesund: recht beim Server, nicht bei der Seite. Ein Crawl-Bericht läuft wöchentlich oder monatlich, ein `noindex`, das vier Tage stand, ist darin unsichtbar. Search Console und vergleichbare Dienste laufen nach: Der Bericht kommt nach dem Crawl, der Crawl nach der Änderung, die Traffic-Kurve nach der Impressions-Kurve.

Der nützliche Moment für einen Vergleich ist also die Minute nach dem Deployment, nicht die Woche nach dem Einbruch. Dieser Vergleich braucht den vorherigen Kopf der Seite, aufbewahrt an einer Stelle, die Sie kontrollieren.

## Was Sie Feld für Feld vergleichen

Der Kopf ist klein und enthält jedes Signal, das über die Indexierung entscheidet. Lesen Sie ihn aus der Antwort des Servers, ohne Browser: `title` und Meta-Description, das robots-Meta-Tag als Liste von Anweisungen, `rel=canonical` als absolute URL, die erste `h1`, jeden `hreflang`-Verweis, das `lang`-Attribut, jeden JSON-LD-Block mit dem Ergebnis der Auswertung, Open-Graph-Titel und -Bild sowie die endgültige URL und den Statuscode nach Weiterleitungen.

Eine Seite, die nicht lädt, ist keine Regression. Ein 403, ein Timeout oder ein 500 wird eine Fehlerzeile, und die gespeicherte Kopie bleibt, wie sie war.

Der Vergleich muss in eine Richtung arbeiten. Nach einem Redesign wird ein Titel meist besser und ein überflüssiges `noindex` verschwindet. Melden Sie das als Änderung, lernt der Leser, den Bericht zu ignorieren. Ein Verlust ist eine Regression, ein Zugewinn fällt heraus.

Die Schwere sollte der Indexierung folgen, nicht dem Geschmack:

- **Kritisch:** ein `noindex` ist erschienen, der Titel ist verschwunden, ein JSON-LD-Block wird nicht mehr ausgewertet, oder der Canonical zeigt auf einen anderen Host.
- **Warnung:** der Titel hat sich geändert, die `h1` ist verschwunden, die Meta-Description ist verschwunden, oder ein `hreflang`-Satz wurde entfernt.

Ein Canonical, der innerhalb desselben Hosts wandert, ist bewusst nur eine Warnung: `/preise/` auf `/preise` ist eine Korrektur, `staging.example.com` nicht.

## Jede Änderung nach Zeitplan erkennen

1. Pro URL einen Datensatz speichern: die Felder oben und das Datum.
2. Dieselben Seiten täglich lesen, wenn sie sich ändern, sonst wöchentlich.
3. Den neuen Datensatz mit dem gespeicherten vergleichen und nur Verluste melden.
4. Kritische Einträge an die Person weiterleiten, die das Deployment zurückrollen kann, Warnungen in eine Wochenliste.
5. `maxPages` klein halten. Fünfzig Seiten sind ein Lauf, ein ganzes Sitemap ist ein Bericht, den niemand zweimal öffnet.

Geben Sie jeder Prüfung einen eigenen Schalter: Ein Verlag, der Titel jede Woche umschreibt, schaltet die Titelprüfung ab und lässt die `noindex`-Prüfung an. Lesen Sie außerdem die endgültige URL nach Weiterleitungen, denn eine Kampagnenseite, die plötzlich auf eine Länderauswahl weiterleitet, ist ein Inhaltswechsel ohne Fehler.

## Was die erste Stunde kostet

Die erste Stunde nach einem schlechten Deployment ist die billigste Stunde zum Reparieren. Die Änderung liegt in einem Commit, eine Person erinnert sich an den Grund, und ein Rückrollen ist ein Deployment, das vorher schon funktioniert hat.

Nach einem Tag existiert der alte Kopf nur noch in einem Cache und in der Erinnerung. Nach einem Crawl muss eine Seite, die den Index verlassen hat, erneut gecrawlt und indexiert werden, und das ist nicht sofort. Der Klickverlust dazwischen steht in keinem Log.

Die Prüfung selbst ist klein. Bei 0,003 USD pro geprüfter Seite kosten fünfzig Seiten 0,15 USD pro Lauf, etwa 4,50 USD für einen täglichen Lauf über einen Monat. Eine Seite kostet drei Zehntel Cent, ein fehlgeschlagener Abruf nichts.

Was wir Ihnen nicht geben können, ist der Wert einer Stunde verlorenen organischen Traffics für Ihre Seite. Diese Zahl steht in Ihrer eigenen Auswertung, und jede Zahl von außen wäre eine Vermutung im Gewand eines Vergleichswerts. Die Überwachung bepreist den Verlust nicht, sie verkürzt das Zeitfenster.

## So prüfen Sie es mit dem SEO Regression Monitor

Der [SEO Regression Monitor](https://actorlanding.codered-engine.workers.dev/de/seo-regression-watch) führt diesen Vergleich für eine Liste von Seiten aus. Er kostet 0,003 USD pro geprüfter Seite, ohne Abo.

1. Listen Sie die Seiten, die Geld verdienen: die Produktseite, die Preisseite, die Landingpages der letzten Kampagne.
2. Führen Sie einen Lauf für die Vergleichsbasis aus. Er meldet `baseline: true` und keine Regressionen.
3. Planen Sie einen täglichen Lauf hinter einer Deployment-Pipeline, wöchentlich für die übrigen Seiten.
4. Lesen Sie zuerst `criticalCount`. Das Feld `regressions` ist mit kritischen Einträgen zuerst sortiert, eine Meldung kann also den ersten Eintrag zitieren.
5. Rollen Sie zurück und lassen Sie erneut laufen. Die Vergleichsbasis bleibt die letzte gute Kopie, der Fix erscheint also sauber.

Dies ist eine echte Zeile aus einem Lauf auf `https://apify.com/` am 10. Dezember 2026, Run-ID `iciIcg7aFOIYiuKDG`. Der Kopf entsprach der gespeicherten Kopie, es gab also nichts zu melden:

```json
{
  "url": "https://apify.com/",
  "finalUrl": "https://apify.com/",
  "statusCode": 200,
  "ok": true,
  "baseline": false,
  "regressionsCount": 0,
  "criticalCount": 0,
  "warningCount": 0,
  "regressions": [],
  "title": "Apify: Marketplace of ready-to-run tools for AI",
  "titleLength": 47,
  "canonical": "https://apify.com",
  "noindex": false,
  "nofollow": false,
  "h1Count": 1,
  "jsonLdTypes": ["Organization", "SoftwareApplication", "WebSite"],
  "jsonLdValid": true,
  "hreflangCount": 0,
  "lang": "en",
  "checkedAt": "2026-12-10T07:37:24.547Z",
  "error": null
}
```

Eine Regressionszeile hat dieselbe Form und einen anderen Inhalt: einen Eintrag pro verlorenem Feld, mit Typ, Schwere, Wert vorher und Wert nachher. Eine Zeile genügt zum Zurückrollen, und ein Skript filtert nach Schwere, ohne Englisch auszuwerten.

Diese Seite gibt es auch [auf Englisch](/seo-regression-monitor/). Für die breitere Sicht auf dieselben Seiten lesen Sie [KI-Sichtbarkeit messen](/de/ki-sichtbarkeit-messen/). Ist eine Anbieterseite das Problem, steht die andere Hälfte in [AGB und Datenschutzerklärung überwachen](/de/agb-aenderungen-ueberwachen/).

## FAQ

### Ersetzt das Search Console?

Nein. Search Console berichtet, was eine Suchmaschine getan hat, mit Verzögerung. Diese Prüfung berichtet, was Ihr Server heute ausgeliefert hat. Nutzen Sie beides: eines für den Index, eines für die Ursache.

### Worin unterscheidet es sich von einer Verfügbarkeitsprüfung?

Eine Verfügbarkeitsprüfung prüft, ob die Seite antwortet. Diese Prüfung liest den Kopf und vergleicht ihn mit der letzten guten Kopie. Eine Seite kann monatelang 200 antworten, während ihr Canonical auf einen Staging-Host zeigt.

### Findet es ein Problem auf einer Seite, die ich nicht gelistet habe?

Nein. Die Liste ist ausdrücklich, und ein Lauf endet bei `maxPages`. Das ist Absicht: Ein Bericht über die zwanzig Seiten, die Geld verdienen, wird gelesen, ein Bericht über achthundert Sitemap-URLs nicht.
