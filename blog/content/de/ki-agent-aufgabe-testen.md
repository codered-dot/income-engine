Ein Agent kann eine Aufgabe auf Ihrer Website abschließen, wenn er die Aufgabe findet, ein echtes Formular ausfüllt, es an einen antwortenden Endpunkt schickt und das Ergebnis lesen kann. Eine Seite lesen und eine Seite benutzen sind zwei verschiedene Aufgaben, und die meisten Websites bestehen die erste und scheitern an der zweiten. Den äußeren Teil können Sie in fünf Minuten mit einem Formular, einem Abruf und ohne Spezialwerkzeug testen.

## Lesen ist nicht Handeln

Ein Crawler, der Text von einer Seite holt, ist fertig, sobald der Text im HTML steht. Ein Agent, der eine Demo buchen, eine Frage senden oder eine Testphase starten will, muss weitermachen: das Bedienelement finden, Werte eintragen, die Anfrage senden und die Antwort deuten.

Diese Kette bricht an gewöhnlichen Stellen. Ein Formular ohne `action` braucht JavaScript zum Absenden. Ein Eingabefeld ohne `<label for>` gibt dem Agenten nichts, woran er einen Wert hängen kann. Ein Absende-Knopf als `div` mit Klick-Handler existiert für einen Parser nicht. Ein Captcha ohne Alternative beendet die Aufgabe im letzten Schritt.

## Die fünf Teile einer Aufgabe

Ein Agent braucht alle fünf, in dieser Reihenfolge:

1. **Eine benannte Aufgabe.** Eine Überschrift oder ein Link, der sagt, worum es geht: Kontakt, Preise, Dokumentation, Registrierung.
2. **Ein Formular mit Labels und echter action.** `action` und `method` am `<form>` und je ein `<label for>` oder `aria-label` pro Feld.
3. **Einen Endpunkt, der antwortet.** Die action-Adresse nimmt die Anfrage an und liefert eine Seite oder JSON, die der Agent lesen kann, keinen `404` und keine Prüfseite.
4. **Einen nächsten Schritt.** Eine Bestätigung, eine Referenznummer oder eine klare Fehlermeldung. Schweigen ist eine gescheiterte Aufgabe, auch wenn die Anfrage den Server erreicht hat.
5. **Keine Prüfung ohne Ausweichweg.** Ein Captcha oder eine Bot-Prüfung ist erlaubt, braucht aber einen dokumentierten Weg für Clients, die sie nicht lösen können.

Fehlt einer der fünf Teile, bleibt der Agent dort stehen. Eine Punktzahl aus einem Lesbarkeitstest sagt nicht, welcher Teil fehlt.

## Eine Aufgabe in fünf Minuten testen

Nehmen Sie die Aufgabe, die ein Kunde erledigen würde, nicht die Startseite im Allgemeinen. Dann gehen Sie diese Schritte durch:

1. **Finden Sie die Aufgabe ohne Suchfeld.** Öffnen Sie die Startseite mit abgeschaltetem JavaScript und suchen Sie einen Link namens Kontakt, Preise, Dokumentation oder Registrieren. Finden Sie ihn nicht, findet ihn ein Agent auch nicht.
2. **Lesen Sie das form-Element.** Suchen Sie im Quelltext `<form>` und notieren Sie `action` und `method`. Keine `action` bedeutet: Das Absenden läuft über ein Skript.
3. **Prüfen Sie die Labels.** Jedes Feld braucht ein `<label for="id">` oder ein `aria-label`. Ein Platzhaltertext ist kein Label, er verschwindet, sobald ein Wert im Feld steht.
4. **Prüfen Sie den Endpunkt.** Senden Sie eine Anfrage an die action-Adresse und lesen Sie den Status. Ein `404` oder `405` ist ein hartes Ende; ein `400` mit lesbarer Meldung ist oft ein funktionierender Endpunkt.
5. **Suchen Sie die Prüfung.** Suchen Sie auf der Seite nach `captcha`, `turnstile`, `hcaptcha` oder `recaptcha`. Finden Sie eine, suchen Sie einen Ausweichweg oder einen dokumentierten API-Pfad.
6. **Senden Sie einmal von Hand.** Schicken Sie eine echte Testnachricht an sich selbst und lesen Sie, was zurückkommt. Diese Antwort muss ein Agent deuten.

Diese sechs Schritte dauern kürzer als das zweite Lesen dieses Abschnitts. Notieren Sie die Antworten; ein zweiter Lauf im nächsten Monat vergleicht dann Gleiches mit Gleichem.

## Die Zahlen vom Dezember 2026 und was sie nicht beweisen

Der Dezember-Index 2026 hat 167 bewertete Domains von 300 gelisteten Domains erfasst. Der Median lag bei 49 von 100 Punkten, und 131 der 167 Seiten erhielten die Note F.

Keine dieser 11 Prüfungen sendet ein Formular ab. Der Index liest die Seite: Crawler-Zugriff, Extraktion, strukturierte Daten, semantisches HTML und ähnliche Signale. Er kann sagen, dass eine Seite schwer zu parsen ist; er kann nicht sagen, dass das Kontaktformular funktioniert. Deshalb kann eine Seite im Mittelfeld des Index stehen und trotzdem an der einen Aufgabe scheitern, für die ein Kunde gekommen ist.

Die gemessenen Zahlen beschreiben eine feste Momentaufnahme von Startseiten. Sie sind keine Aussage über Formulare und keine Vorhersage für Ihre Website. Nehmen Sie sie als Grund, die Aufgabe selbst zu testen, nicht als Ergebnis über Aufgaben.

## Was die Maschinenprüfung nicht kann

Der Aufgaben-Checker liest die Startseite und bewertet, was dort sichtbar ist. Folgendes kann er nicht, und keine Prüfung von außen kann es:

- Ein echtes Formular mit echten Daten absenden.
- Eine Anmeldung, eine Bezahlschranke oder ein Captcha passieren.
- Beurteilen, ob die Bestätigung brauchbar ist.
- Einer Aufgabe folgen, die auf einer anderen Seite beginnt.
- Beweisen, dass die Geschäftslogik hinter dem Endpunkt stimmt.

Der Checker findet also die strukturellen Hindernisse, und ein Mensch bestätigt die Aufgabe. Diese Aufteilung ist die ehrliche: Ein grünes Ergebnis heißt „nichts Offensichtliches hält einen Agenten auf“, nicht „die Aufgabe funktioniert“.

## So prüfen Sie es mit dem KI-Agenten-Aufgaben-Checker

Der [KI-Agenten-Aufgaben-Checker](https://freetools.codered-engine.workers.dev/tools/ai-agent-task-checker) liest die Startseite auf die Teile einer Aufgabe. Tragen Sie eine Domain ein und lesen Sie das Ergebnis in dieser Reihenfolge:

1. **Formulare, Labels und die action-Adresse.** Ein Formular ohne action oder ein Feld ohne Label ist der erste Punkt zum Beheben.
2. **Captcha- oder Bot-Prüfskripte.** Eine Prüfung ohne Ausweichweg beendet die Aufgabe für einen maschinellen Client.
3. **Benannte Aktionslinks.** Kontakt, Preise, Dokumentation und Registrierung sollten einfache Links sein, nicht nur Menüpunkte aus einem Skript.
4. **potentialAction und SearchAction.** Markup, das eine Handlung nennt, sollte auf einen Endpunkt zeigen, den die Website wirklich betreibt.
5. **llms.txt und ein JSON-Einstieg.** Beides hilft einem Client, die richtige Seite zu finden; ein funktionierendes Formular ersetzt es nicht.

Prüfen Sie die Aufgabe nach der Korrektur von Hand mit abgeschaltetem JavaScript. Braucht das Formular zum Absenden weiterhin einen Browser, kann ein Agent ohne Browser sie noch immer nicht abschließen.

Der [Bericht vom Dezember 2026](https://blog.codered-engine.workers.dev/de/stand-der-ki-lesbarkeit-dezember-2026) druckt die Zahlen oben mit ihrem Datum und nennt die Prüfungen, die der Index ausführt. Für die Zugriffsseite lesen Sie [Kann ChatGPT meine Website lesen](/de/kann-chatgpt-website-lesen/). Für das Markup, mit dem ein Agent die Website versteht, lesen Sie [warum Sitemap und Schema für Agenten wertlos sind](/de/sitemap-schema-agenten/). Der [Vergleich mit einem Wettbewerber](https://freetools.codered-engine.workers.dev/tools/competitor-ai-compare) führt fünf kostenlose Prüfungen auf zwei Domains aus, wenn Sie sehen wollen, wo ein anderer vorne liegt. Alle deutschen Anleitungen stehen auf [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## Häufige Fragen

### Kann ein KI-Agent jedes Kontaktformular ausfüllen?

Nur wenn das Formular beschriftete Felder, eine echte `action` und ein Absenden ohne Skript hat und keine Prüfung die Anfrage blockiert. Viele Kontaktformulare bestehen aus drei Skript-Tags und einem `div`-Knopf; ein Parser kann sie nicht bedienen.

### Macht ein Captcha meine Website für Agenten unbrauchbar?

Es macht das Formular für einen Agenten unbrauchbar, der es nicht lösen kann. Behalten Sie das Captcha, wenn Sie es brauchen, und fügen Sie einen Ausweichweg hinzu: eine einfache E-Mail-Adresse, einen dokumentierten API-Endpunkt oder eine Formularvariante für bekannte Clients. Ohne Ausweichweg endet die Aufgabe an der Prüfung.

### Ist eine JSON-API für Agenten-Aufgaben besser als ein Formular?

Für einen maschinellen Client ja: Ein dokumentierter Endpunkt mit lesbarem Fehlertext ist leichter zu nutzen als ein Formular für Browser. Für Menschen bleibt ein Formular die richtige Wahl. Die praktische Antwort ist oft beides, mit derselben Prüfung im Formular und im Endpunkt.

### Kann eine Seite gut bewertet sein und trotzdem an einer Aufgabe scheitern?

Ja. Der Index und der Aufgaben-Checker lesen Signale auf einer Seite; keiner sendet ein Formular ab. Eine Seite kann jede Lesbarkeitsprüfung bestehen und trotzdem einen Absende-Knopf haben, der nur im Browser funktioniert.
