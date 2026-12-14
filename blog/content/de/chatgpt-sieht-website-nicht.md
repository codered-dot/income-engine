ChatGPT sieht eine Website meist dann nicht, wenn der Abruf scheitert, der Text nur per JavaScript entsteht oder die Seite zwar lesbar, aber nicht belegbar ist. Diese drei Ursachen lassen sich in dieser Reihenfolge prüfen, und die erste Prüfung dauert eine Minute.

## Drei Ebenen, auf denen die Sichtbarkeit verloren geht

Ein Assistent antwortet nicht mit einem Link, sondern mit einem Satz. Damit Ihre Seite in diesem Satz vorkommt, müssen drei Dinge zusammenpassen: Der Bot muss die Seite abrufen dürfen, er muss den Inhalt ohne Umwege lesen können, und er muss eine Aussage finden, die er mit Quelle wiedergeben kann.

OpenAI dokumentiert drei Crawler mit unterschiedlichen Aufgaben. `GPTBot` sammelt Inhalte für das Training, `OAI-SearchBot` baut den Index für die Suche in ChatGPT auf, und `ChatGPT-User` ruft eine Seite ab, wenn ein Nutzer ausdrücklich danach fragt. Eine Sperre für einen dieser Agenten wirkt sich also anders aus als eine Sperre für die anderen. Wer alle drei in `robots.txt` ausschließt, darf sich nicht wundern, wenn die Seite in Antworten nicht auftaucht.

## Ebene 1: Der Abruf scheitert

Der häufigste Grund ist keine Suchmaschinenoptimierung, sondern eine Regel oder eine Firewall. Prüfen Sie der Reihe nach:

- **`robots.txt`.** Ein `Disallow: /` in der Gruppe `User-agent: *` gilt auch für Bots, die nicht ausdrücklich genannt sind. Ein `Disallow` in der Gruppe `GPTBot` trifft nur diesen einen Agenten.
- **Bot-Schutz am Rand.** Cloudflare, ein WAF oder eine Regel gegen „verdächtige“ Clients liefert einem Bot schnell `403` oder eine Challenge-Seite. Der Browser des Besuchers sieht davon nichts.
- **Weiterleitungen und Fehler.** Eine Kette aus drei `301`, ein `500` auf der kanonischen URL oder ein Zertifikatsfehler beendet den Abruf, bevor Inhalt entsteht.
- **Ratenlimit.** Ein kurzer Burst von Anfragen wird gedrosselt, und der Bot bekommt `429`. Das sieht wie ein Zugriffsverbot aus, ist aber eine Lastbremse.

Der Test ist ein einziger Aufruf mit dem User-Agent des Bots:

```bash
curl -sSI -A "OAI-SearchBot/1.0" https://example.com/seite | head -n 12
```

Steht dort `200` und ein `content-type: text/html`, ist der Abruf in Ordnung. Steht dort `403`, `429` oder `503`, liegt das Problem vor dem Inhalt.

## Ebene 2: Die Seite ist da, aber nicht lesbar

Ein `200` beweist nur, dass HTML ankommt. Es beweist nicht, dass der Text darin steht. Zwei Fälle sind häufig:

**Die Seite rendert im Browser.** Ein Shop oder ein Dashboard liefert ein leeres Grundgerüst aus, und der Text entsteht erst durch ein Skript. Ein Crawler, der kein JavaScript ausführt, sieht dann eine Navigation und ein `div` ohne Inhalt. Prüfen Sie das mit einem Abruf ohne Browser:

```bash
curl -s -A "OAI-SearchBot/1.0" https://example.com/seite | grep -c "Ihr Suchbegriff"
```

Zählt der Befehl `0`, steht der Text nicht im ausgelieferten HTML. Die Lösung ist Server-Rendering, statische Generierung oder eine Vorlage, die den Kerninhalt bereits im ersten HTML enthält.

**Die Seite versteckt den Text.** Eine Cookie-Zustimmung, die den Inhalt erst nach einem Klick zeigt, ein Accordion mit leerem Markup oder eine Preisliste als Bild sind für einen Parser nicht vorhanden. Prüfen Sie, ob Überschriften, Absätze, Listen und Tabellen im HTML stehen und ob der Hauptinhalt ohne Interaktion sichtbar ist.

Ein dritter Fall: Der Inhalt ist da, aber hundert Menüpunkte stehen davor. Ein Modell findet den relevanten Satz dann schwer. Ordnen Sie den Hauptinhalt vorn ein, und halten Sie die Navigation kurz.

## Ebene 3: Gelesen, aber nicht zitiert

Wenn der Abruf klappt und der Text lesbar ist, bleibt die Auswahl. Ein Assistent zitiert eine Seite, wenn er eine konkrete Aussage belegen kann. Drei Dinge helfen dabei mehr als jede Keyword-Liste:

- **Eine Antwort im ersten Absatz.** Wer die Frage in zwei Sätzen beantwortet, gibt dem Modell eine Passage, die es übernehmen kann.
- **Belege in der Seite.** Ein Datum, ein Name der Organisation, ein Verweis auf eine Norm oder eine Spezifikation. Ohne solche Angaben bleibt die Aussage eine Behauptung.
- **Eindeutige Adressen.** Eine Seite, die unter drei URLs mit unterschiedlichem Inhalt erreichbar ist, liefert drei Versionen derselben Aussage. Ein canonical und eine Sprache pro URL lösen das.

Strukturierte Daten helfen an dieser Stelle, weil sie dieselben Fakten maschinenlesbar wiederholen. Ein `Article`-Block mit Datum und Herausgeber und eine `Organization` mit Name und URL sind der kleinste sinnvolle Satz. Wichtig ist, dass die Werte im JSON-LD zu dem passen, was auf der Seite steht. Ein Datum, das nur im Markup steht, ist kein Beleg.

## Symptom, Ursache, Prüfung

| Symptom | Übliche Ursache | Wie prüfen |
| --- | --- | --- |
| Seite fehlt in jeder Antwort | `robots.txt` sperrt alle Bots | `curl` der Datei, Gruppe `*` lesen |
| Bot bekommt `403` oder `429` | Firewall, WAF oder Ratenlimit | Abruf mit Bot-User-Agent |
| Seite antwortet `200`, Text fehlt | Rendering im Browser | `curl` plus `grep` auf einen Satz |
| Zitat nennt eine alte Fassung | mehrere URLs, kein canonical | `link rel="canonical"` vergleichen |
| Zitat ohne Datum und Herausgeber | keine Belege im Text oder JSON-LD | `Article`-Block und sichtbares Datum |
| Nur Teile der Seite erscheinen | Text in Bildern oder Akkordeons | HTML auf Überschriften und Absätze prüfen |

In den meisten Fällen liegt der Fehler in der ersten oder zweiten Zeile.

## Ein durchgearbeitetes Beispiel

Eine Produktseite liefert im Browser alles korrekt. Der Abruf mit `OAI-SearchBot/1.0` ergibt `403`, weil eine WAF-Regel alle Clients ohne Browserkennung blockiert. Nach einer Ausnahme für den dokumentierten Bot kommt `200`, aber der Text fehlt: Die Seite besteht aus einem Gerüst, das per Skript gefüllt wird.

Die Reparatur hat drei Schritte: Die WAF erlaubt den Bot und protokolliert die Anfragen. Der Server rendert Produkttext, Preise und Beschreibung direkt in das HTML; das Skript verbessert nur die Darstellung. Die Seite bekommt einen `Article`-Block mit denselben Werten und ein sichtbares Datum. Danach findet der `grep` den Produktnamen, und die Seite ist zitierbar.

## So prüfen Sie es mit dem Agent-Readiness-Checker

1. Öffnen Sie den [Agent-Readiness-Checker](https://tools.codered-engine.workers.dev/de/agent-readiness).
2. Tragen Sie die URL einer Seite ein, die in Antworten fehlt. Nehmen Sie nicht die Startseite, sondern die Seite mit der eigentlichen Aussage.
3. Lesen Sie das Ergebnis von oben nach unten. Blockierte Abrufe und fehlender Text stehen vor den Feinschliff-Themen.
4. Beheben Sie zuerst alles, was den Abruf verhindert, und prüfen Sie danach erneut. Ein zweiter Lauf zeigt, ob der Fix gewirkt hat.
5. Wiederholen Sie die Prüfung für eine zweite Seite aus demselben Template. Ein Fehler im Template betrifft alle Seiten.

Der Checker arbeitet ohne Konto und ohne Schlüssel. Wenn Sie alle elf Prüfungen in einem Bericht brauchen, mit Punktzahl und Reihenfolge der Korrekturen, übernimmt das der [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) für 0,03 USD pro Website.

Wer nach dem Abruf weitermacht, findet die Details in [Website für KI-Agenten lesbar machen](/de/website-fuer-ki-agenten/). Und wenn Sie überlegen, ob eine zusätzliche Datei hilft, lesen Sie [Brauche ich eine llms.txt?](/de/llms-txt-brauche-ich/). Einen Überblick über alle Prüfungen und Werkzeuge gibt [die Übersicht zur KI-Lesbarkeit](/ai-readiness/). Den Mechanismus im Ganzen erklärt [warum ChatGPT meine Website nicht lesen kann](/de/warum-kann-chatgpt-meine-website-nicht-lesen/).

## FAQ

### Wird meine Seite sofort zitiert, wenn der Abruf wieder erlaubt ist?

Nein. Der Bot muss die Seite erneut crawlen, und die Antworten werden aus einem Index gebaut, der nicht in Echtzeit aktualisiert wird. Rechnen Sie mit Tagen, nicht mit Minuten, und prüfen Sie den Abruf im Server-Log, statt auf eine sofortige Antwort zu warten.

### Reicht es, GPTBot in robots.txt zu erlauben?

Das hängt davon ab, welchen Crawler Sie meinen. `GPTBot` betrifft das Training, `OAI-SearchBot` den Suchindex und `ChatGPT-User` den Abruf auf ausdrückliche Anfrage. Erlauben Sie den Agenten, dessen Funktion Sie wollen, und prüfen Sie danach, ob die Firewall nicht doch blockiert.

### Hilft eine llms.txt gegen fehlende Zitate?

Nur indirekt. Die Datei nennt einem Client die wichtigsten Seiten, sie ändert aber nichts an einer Sperre, an fehlendem HTML oder an einer unklaren Aussage. Beheben Sie zuerst Abruf und Lesbarkeit, dann ist die Datei eine sinnvolle Ergänzung.
