Ein Anbieter ändert einen Satz in seiner Datenschutzerklärung. Die Seite antwortet weiter mit 200, bei Ihnen läuft kein Deployment, und kein Werkzeug in Ihrem Stack liest den Text. Genau dafür gibt es eine Überwachung von Nutzungsbedingungen: Sie hält eine saubere Kopie der Seite, vergleicht beim nächsten Lauf die Wörter und liefert zurück, was erschienen oder verschwunden ist. Das Nützliche ist nicht der Diff. Nützlich ist zu wissen, welcher Satz sich bewegt hat und welche Art von Risiko er berührt.

## Was sich in einer Policy-Seite tatsächlich ändert

Der größte Teil einer Policy ändert sich nie. Die Teile, die sich ändern, fallen in vier Gruppen, und jede bricht ein Versprechen, das Sie bereits gegeben haben.

- **Ein neuer Subunternehmer.** Ein Name erscheint in einer Liste, oder ein Satz nennt einen neuen Empfänger. Artikel 28 der [DSGVO](https://eur-lex.europa.eu/eli/reg/2016/679/oj) macht den Verantwortlichen für die Genehmigung jedes Auftragsverarbeiters zuständig. Ein neuer Name ist also eine neue Entscheidung mit Papierweg.
- **Eine Aufbewahrungsklausel.** Eine feste Frist wird unbestimmt, oder umgekehrt. Die Löschzusage in Ihrer eigenen Datenschutzerklärung stimmt danach womöglich nicht mehr.
- **Eine Streitklausel.** Schiedsverfahren ersetzt den Gerichtsstand, ein Verzicht kommt hinzu, oder das anwendbare Recht ändert sich. Wenige Wörter bewegen sich, die rechtliche Wirkung nicht.
- **Eine Preisklausel.** Verlängerung, Mengenüberschreitung, Kündigungsfrist oder eine automatische Erhöhung. Die Beschaffung liest jetzt eine Zahl, die es im letzten Quartal nicht gab.

Nichts davon braucht einen Ausfall, einen Fehler oder ein Ticket. Das ist das ganze Problem: Aus Sicht des Anbieters ist die Änderung korrekt, und Ihre Antwort an einen Kunden ist ab diesem Tag falsch.

## Warum ein Diff des rohen HTML nichts zeigt

Ein Diff auf Markup scheitert auf drei Arten. Es schlägt bei Rauschen an, es ertrinkt in Vorlagenarbeit, und es kann Gewicht nicht erkennen.

Zuerst das Rauschen: ein CSRF-Token, eine Session-ID, ein Hash im Asset-Namen, verschobener Leerraum und die Zeile „Zuletzt aktualisiert“. Allein das Datum garantiert bei jeder Veröffentlichung einen Diff, und eine wöchentliche Meldung „geändert“ ohne den Satz landet in einem Filterordner.

Dann die Vorlagenarbeit. Ein Redesign schreibt tausende Zeilen um und ändert keine Pflicht, und ein Absatz, der zwischen Abschnitten wandert, ist im Markup eine Löschung plus eine Einfügung.

Und zuletzt das Gewicht. Markup weiß nicht, dass „wir teilen Daten mit Dienstleistern“ und „wir teilen Daten mit unseren Werbepartnern“ zwei verschiedene Zusagen sind. Beides ist je eine Zeile. Die Person, die das Risiko trägt, liest also eine Wand geänderter Zeilen, schließt den Tab und verlässt sich weiter auf die Fassung, die sie im Kopf hat.

## Warum ein Screenshot-Archiv schnell altert

Ein Screenshot ist ein Beleg für Layout, nicht für Text. Daraus folgen drei Probleme.

Er ist nicht durchsuchbar. Wenn die Rechtsabteilung im sechsten Monat fragt, was die Aufbewahrungsklausel sagte, haben Sie dreißig Bilder und keinen Index.

Er unterscheidet sich aus Gründen, die keine Rolle spielen: ein Cookie-Banner, eine spät geladene Schrift, ein anderer Viewport, eine Aktionsleiste. Zwei Bilder zu vergleichen ist Handarbeit, und die Hand vergleicht die falsche Stelle.

Und er lässt sich nicht zitieren. Was Sie im Streitfall brauchen, ist die Klausel und der Tag, an dem Sie sie gelesen haben. Eine abgetippte Klausel ist eine neue Fassung mit neuen Fehlern.

Behalten Sie Screenshots, wenn Ihr Prozess einen visuellen Beleg verlangt. Nehmen Sie sie nicht als Vergleich.

## Was eine gute Prüfung vergleicht

Eine Prüfung, die ein Jahr lang gelesen wird, macht fünf Dinge in dieser Reihenfolge.

1. **Die Seite auf Text reduzieren.** Navigation, Skripte, Kopf, Fuß und Cookie-Banner entfernen. Was bleibt, ist das Dokument.
2. **Entfernen, was sich immer bewegt.** Datumsangaben, Versionsangaben wie „Version 2.1“ und eine einfache Liste von Wendungen, die Sie selbst ergänzen, etwa „Gültig ab“.
3. **Sätze vergleichen, nicht Zeilen.** Ein Absatz, der wandert, behält seine Identität. Ein Menü, das neu sortiert ist, ist gar keine Änderung.
4. **Nur melden, was eine Schwelle überschreitet.** Jeder ganze hinzugekommene oder entfernte Satz zählt, und kleinere Änderungen zählen, sobald sich der bereinigte Text um mindestens 80 Zeichen verschiebt.
5. **Die Art des Risikos benennen.** Ein Satz ist der Beleg, ein Etikett ist der Weg. Subunternehmer gehen an die Beschaffung, Schiedsklauseln an die Rechtsabteilung, Aufbewahrung an die Person, die Sicherheitsfragebögen beantwortet.

Halten Sie die Zahlen neben dem Text fest: Zeichen des bereinigten Textes, der Anteil der bewegten Seite, hinzugekommene und entfernte Wörter und Sätze. Eine Änderung von zwölf Wörtern und ein umgeschriebener Abschnitt sind verschiedene Probleme, und die Zahlen trennen sie, bevor jemand die Seite öffnet.

## Ein Rhythmus und eine ehrliche Grenze

Wöchentlich ist für die meisten Rechtsseiten das richtige Intervall. Ein Anbieter, der oft veröffentlicht, oder eine Subunternehmerliste, die sich während einer Finanzierungsrunde bewegt, rechtfertigt einen täglichen Lauf.

Ein ruhiger Lauf kostet trotzdem etwas, weil die Seite abgerufen und verglichen wurde. Bei 0,002 USD pro Dokument sind sechs Dokumente wöchentlich etwa 26 Prüfungen im Monat, also ungefähr 0,05 USD. Ein fehlgeschlagener Abruf kostet nichts und lässt die letzte gute Kopie stehen.

Die Grenze ist wichtig: Verglichen wird HTML. Eine Policy, die nur als PDF existiert, hinter einem Login liegt oder ihren Text im Browser aufbaut, kommt dünn oder gar nicht zurück. Die Druckansicht funktioniert meist.

## So prüfen Sie es mit dem Policy Change Monitor

Der [Policy Change Monitor](https://actorlanding.codered-engine.workers.dev/de/policy-change-watch) macht diese fünf Schritte und schreibt eine Zeile pro Seite. Er kostet 0,002 USD pro geprüftem Dokument, ohne Abo.

1. Geben Sie öffentliche Seiten an: eine Datenschutzerklärung, AGB, einen Auftragsverarbeitungsvertrag, eine Subunternehmerliste.
2. Führen Sie einen Lauf aus. Er speichert die Vergleichsbasis und meldet `changed: false`, weil es noch nichts zu vergleichen gibt.
3. Ergänzen Sie in `ignorePatterns` die Wendungen, die nur Rauschen erzeugen, zum Beispiel die Datumsbeschriftung Ihres Anbieters.
4. Legen Sie einen wöchentlichen Zeitplan an. Lesen Sie zuerst `changed`, dann `categories`, dann die Sätze.
5. Fügen Sie den hinzugekommenen oder entfernten Satz in das Ticket beim Anbieter ein, bevor Sie die Frage formulieren.

Dies ist eine echte Zeile aus einem Basis-Lauf auf `https://stripe.com/privacy` am 10. Dezember 2026, Run-ID `3rGwPGWVBkyBOzpKn`:

```json
{
  "url": "https://stripe.com/privacy",
  "label": "Stripe privacy policy",
  "statusCode": 200,
  "ok": true,
  "baseline": true,
  "changed": false,
  "chars": 96249,
  "changeRatio": 0,
  "wordsAdded": 0,
  "wordsRemoved": 0,
  "sentencesAdded": 0,
  "sentencesRemoved": 0,
  "categories": [],
  "addedSentences": [],
  "removedSentences": [],
  "checkedAt": "2026-12-10T07:37:14.156Z",
  "error": null
}
```

`chars` ist der bereinigte Text, den der Lauf tatsächlich gelesen hat: in diesem Dokument etwa 96.000 Zeichen. Deshalb kann eine Person nicht mithalten, und deshalb ist das Datum nicht das Signal. Der nächste Lauf vergleicht gegen diese gespeicherte Kopie, und nur eine echte Satzänderung füllt `addedSentences` oder `removedSentences`. Das Feld `categories` ist eine Lesehilfe, kein Rechtsgutachten; der Satz selbst ist der Beleg.

Diese Seite gibt es auch [auf Englisch](/terms-of-service-change-monitor/). Betreibt der Anbieter zusätzlich eine Statusseite, lesen Sie deren JSON statt eines Screenshots: [Statusseite eines Anbieters aus Code lesen](/statuspage-api/). Die andere Hälfte steht in [SEO-Regressionen erkennen](/de/seo-regression-erkennen/), und was sich an einer Website sonst still ändert, in [Sitemap prüfen](/de/sitemap-pruefen/).

## FAQ

### Zeigt der erste Lauf, was sich geändert hat?

Nein. Er speichert eine Vergleichsbasis und meldet `baseline: true` mit leerem Diff, weil es keine frühere Kopie gibt. Der zweite Lauf ist der erste, der eine Änderung melden kann. Starten Sie den Zeitplan daher eine Woche, bevor Sie die Antwort brauchen.

### Ist eine Policy-Überwachung eine rechtliche Prüfung?

Nein. Sie zitiert den Satz, der sich bewegt hat, und benennt das Feld, das ist der Anfang für die prüfende Person. Ob eine Klausel akzeptabel ist, entscheidet die Rechtsabteilung.

### Liest es eine Policy, die nur als PDF vorliegt?

Nein. Es liest HTML und wertet keine PDF-Dateien aus. Nehmen Sie die HTML- oder Druckfassung desselben Dokuments; eine Policy, deren Text im Browser entsteht, liefert ebenfalls wenig Inhalt, weil kein JavaScript läuft.
