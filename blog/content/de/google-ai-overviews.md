Eine KI-Übersicht in der Google-Suche verlinkt Seiten aus dem Google-Index, und das sind nicht immer die ersten drei Treffer. In einer Auswertung von 600 Suchen aus September 2026 standen 45,7 Prozent der zitierten Seiten nicht unter den ersten zehn Ergebnissen. Erreichbarkeit, ein klarer erster Absatz und ein Platz im Index bringen mehr als jedes Sondermarkup.

## Was Google selbst dazu sagt

Google hat im Dezember 2026 einen eigenen Leitfaden zu den KI-Funktionen der Suche veröffentlicht. Die Kernaussage: Die Funktionen greifen auf dieselben Ranking- und Qualitätssysteme zu wie die normale Suche. Google beschreibt das Verfahren als Abruf aus dem eigenen Index mit anschließender Zusammenfassung, und die verlinkten Seiten sind die Belege für die Antwort.

Damit sind zwei Dinge gesagt. Erstens bleibt Suchmaschinenoptimierung die Grundlage, nicht ein alter Hut, den man gegen etwas Neues tauscht. Zweitens braucht es kein besonderes Markup: Google schreibt ausdrücklich, dass für die KI-Funktionen keine eigenen strukturierten Daten nötig sind. Wer eine `llms.txt` als Eintrittskarte verkauft, verkauft etwas anderes als das, was Google beschreibt.

## Warum Platz eins nicht reicht

Zwei Auswertungen zeigen, wie weit Zitat und Ranking auseinanderliegen. Babel42 hat im September 2026 für 600 Suchen jede zitierte Seite mit dem Ranking verglichen: Nur 8,8 Prozent der zitierten Seiten waren das erste Ergebnis, 45,7 Prozent standen nicht unter den ersten zehn. Surfer SEO hat im selben Monat 405.576 Suchen ausgewertet: 52 Prozent der zitierten Quellen standen in den Top 10, im Schnitt nannte eine Übersicht fünf Quellen, und 78 Prozent der Übersichten enthielten eine Liste.

Die Zahlen sagen nicht, dass das Ranking egal ist. Sie sagen, dass eine Übersicht aus mehreren Quellen gebaut wird und dass die Auswahl nach Passung läuft, nicht nach Position. Eine Seite auf Platz zwölf, die eine Frage in zwei Sätzen beantwortet, kann zitiert werden. Eine Seite auf Platz eins, die die Antwort erst nach drei Absätzen liefert, wird übersprungen.

## Drei Dinge, die eine Seite mitbringen muss

| Signal | Warum es zählt | Wie prüfen |
| --- | --- | --- |
| Indexierbarkeit | Ohne Indexplatz gibt es nichts zu zitieren | `site:`-Abfrage, Abrufstatus, `noindex` |
| Antwort am Anfang | Der Auszug wird aus dem oberen Teil gebaut | erster Absatz ohne Vorspann lesen |
| Klare Struktur | Überschriften, Listen und Tabellen lassen sich auswerten | Seite ohne CSS lesen |

Der erste Punkt ist der häufigste Ausfallgrund und der langweiligste. Eine Seite, die `noindex` trägt, per Firewall gesperrt ist oder deren Inhalt nur im Browser entsteht, taucht in keiner Übersicht auf, egal wie gut der Text ist. Der zweite Punkt entscheidet über die Auswahl: Wer die Frage im ersten Satz beantwortet, gibt dem System eine Passage, die es übernehmen kann, ohne den Rest zu deuten.

## Was nicht hilft

Drei Maßnahmen tauchen in jedem zweiten Ratgeber auf und ändern an der Auswahl nichts:

- **Eine `llms.txt` als Sichtbarkeitshebel.** Google wertet die Datei nicht aus, und die Anbieter der Assistenten nennen sie nicht in ihren Crawler-Dokumentationen. Sie kann als Beschreibung nützlich sein, aber sie erzeugt keinen Indexplatz.
- **FAQ-Markup für Sterne.** Google hat das Rich Result am 7. Mai 2026 abgeschaltet. Der Block bleibt gültig, eine Darstellung gibt es nicht mehr.
- **Keywords in Überschriften stopfen.** Die Übersicht wird aus Passagen gebaut, die eine Frage beantworten. Eine Überschrift mit drei Synonymen beantwortet nichts.

Was hilft, ist unspektakulär: eine Seite, die eine Frage vollständig beantwortet, ein Datum, das stimmt, ein Herausgeber, der erkennbar ist, und ein Text, der auch ohne JavaScript lesbar bleibt. Für alles andere fehlt der Beleg.

## Ein durchgearbeitetes Beispiel

Eine Preisliste erklärt vier Tarife, der erste Absatz beginnt mit der Geschichte des Unternehmens. In der Übersicht erscheint ein Wettbewerber, dessen Seite kürzer ist und deren erster Satz den Preis nennt.

Die Änderung ist klein: Die Seite beginnt mit einem Satz, der die Frage beantwortet („Der Tarif für fünf Arbeitsplätze kostet 49 Euro im Monat, der Einstieg 19 Euro.“), danach folgt die Tabelle mit den vier Tarifen, dann die Erklärung. Die Überschriften werden zu Fragen, die Navigation bleibt, wo sie ist. Ob die Seite danach in der Übersicht auftaucht, entscheidet Google; messbar ist nur, dass die Passage jetzt vorhanden ist und zitiert werden könnte.

## So prüfen Sie es mit dem Site Health Audit

1. Öffnen Sie den kostenlosen [Scan](https://tools.codered-engine.workers.dev/de/scan) und tragen Sie die URL der Seite ein, die zitiert werden soll.
2. Lesen Sie zuerst den Abrufstatus. Ein `403`, `429` oder eine Weiterleitungskette beendet das Thema, bevor der Text zählt.
3. Prüfen Sie danach, ob der Hauptinhalt im ausgelieferten HTML steht. Fehlt er, liegt es am Rendering und nicht am Text.
4. Lesen Sie die Seite ohne CSS. Wenn die Antwort nicht in den ersten zwei Absätzen steht, schreiben Sie sie dorthin.
5. Wiederholen Sie die Prüfung nach jedem Relaunch. Die drei häufigsten Fehler entstehen dabei.

Der Scan ist kostenlos. Wenn Sie alle elf Prüfungen in einem Bericht brauchen, mit Punktzahl und Reihenfolge, übernimmt das der [Site Health Audit](https://actorlanding.codered-engine.workers.dev/de/site-health-audit) für 0,01 USD pro Seite. Wie Sie den Weg dorthin prüfen, steht in [Website für KI-Agenten lesbar machen](/de/website-fuer-ki-agenten/), und wie Sie den Erfolg messen, in [KI-Sichtbarkeit messen](/de/ki-sichtbarkeit-messen/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Brauche ich spezielle strukturierte Daten für KI-Übersichten?

Nein. Google schreibt in seinem Leitfaden, dass die KI-Funktionen keine eigenen strukturierten Daten verlangen. Vorhandenes Markup wie `Article` hilft Google, Titel und Datum zu lesen, ist aber kein eigener Hebel.

### Reicht es, unter den ersten zehn zu stehen?

Nein, aber es hilft. In den zitierten Auswertungen stand etwa die Hälfte der Quellen in den Top 10, die andere Hälfte nicht. Entscheidend ist, ob die Seite eine Passage enthält, die die Frage direkt beantwortet.

### Zählt eine KI-Übersicht als Besucher?

Nur, wenn jemand den Link öffnet. Ein Zitat ohne Klick bringt keine Sitzung, und die Klickrate der organischen Treffer sinkt, wenn eine Übersicht darüber steht. Messen Sie deshalb beides getrennt: Zitate und Sitzungen.
