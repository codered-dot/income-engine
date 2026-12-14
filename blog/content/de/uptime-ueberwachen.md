Uptime-Überwachung ist nur nützlich, wenn sie den Zustand der Seite aus Sicht eines Nutzers misst. Ein Check, der nur den Statuscode 200 sieht, übersieht eine leere Seite, ein abgelaufenes Zertifikat oder eine Weiterleitung auf eine Fehlerseite. Gute Überwachung prüft Inhalt, Zeit, Zertifikat und Antwortzeit und meldet erst, wenn ein Fehler bleibt.

## Was ein Check wirklich prüfen soll

Ein guter Check beantwortet mehr als die Frage „antwortet der Server?“. Vier Ebenen gehören dazu:

1. **Statuscode.** `200` ist die Erwartung. `3xx` ist in Ordnung, wenn die Weiterleitung zum Ziel führt; eine Kette aus mehreren Sprüngen ist ein Hinweis auf ein Problem.
2. **Inhalt.** Die Antwort muss ein Merkmal enthalten, das nur die echte Seite hat, etwa einen Titel oder einen Abschnitt. So fällt eine Wartungsseite mit Status 200 auf.
3. **Transport.** Das TLS-Zertifikat ist gültig und läuft nicht in den nächsten Tagen ab. Eine Seite, die nur über HTTP erreichbar ist, gilt als Fehler.
4. **Zeit.** Die Antwortzeit wird gemessen. Ein Wert, der plötzlich dreimal so hoch ist, ist ein Warnsignal, auch wenn der Status stimmt.

Für eine Seite mit Anmeldung prüfen Sie die öffentliche Startseite, nicht das Dashboard. Ein Check, der eine Sitzung braucht, bricht bei der ersten Änderung und meldet dann dauerhaft einen Fehler, der keiner ist.

## Intervall und Standorte

Das Intervall bestimmt, wie schnell Sie einen Ausfall bemerken. Es bestimmt aber auch, wie viel Rauschen Sie erzeugen.

- **Eine Minute** ist sinnvoll für einen Dienst, bei dem jede Minute Ausfall Geld kostet. Für eine kleine Website ist es meist zu viel.
- **Fünf Minuten** ist ein guter Standard. Ein Ausfall wird schnell genug bemerkt, und einzelne Aussetzer fallen nicht sofort auf.
- **Fünfzehn Minuten oder mehr** reicht für Seiten, die selten kritisch sind, etwa eine Dokumentationsseite.

Prüfen Sie aus mehreren Regionen, wenn Ihre Nutzer verteilt sind. Ein Server kann in einem Netz erreichbar sein und in einem anderen nicht. Zwei Standorte sind ein guter Anfang; mehr lohnt sich erst, wenn Sie einen echten regionalen Ausfall gesehen haben.

Denken Sie an DNS. Ein Check, der nur die IP-Adresse aus dem Cache nutzt, sieht einen DNS-Fehler nicht. Der Monitor sollte den Hostnamen auflösen lassen, nicht eine feste Adresse verwenden. Achten Sie auch auf die TTL: Eine kurze TTL macht einen Wechsel schnell sichtbar, eine lange verzögert ihn.

Prüfen Sie die Weiterleitungskette mit. Eine Seite, die von `http://` über eine Zwischenadresse auf `https://` leitet, ist funktionsfähig, solange jeder Schritt erreichbar ist. Brücht ein Glied, sieht der Nutzer eine Fehlerseite, während der erste Check noch `301` meldet.

## Schwellen und Fehlalarme

Ein einzelner fehlgeschlagener Check ist kein Ausfall. Netzwerke haben Aussetzer, und ein Ziel kann für einige Sekunden nicht antworten. Deshalb arbeitet Überwachung mit Schwellen:

- **Zwei oder drei Fehler in Folge** gelten als Ausfall. Das filtert kurze Störungen.
- **Ein Timeout** sollte großzügig sein, etwa zehn Sekunden. Zu kurze Grenzen erzeugen Fehler bei langsamen, aber funktionierenden Seiten.
- **Wartungsfenster** verhindern Meldungen während geplanter Arbeiten. Ein Deploy, das zwei Minuten dauert, ist kein Vorfall.
- **Ein Fehler pro Ziel, nicht pro Region.** Wenn drei Standorte denselben Ausfall sehen, ist das eine Meldung, nicht drei.

Testen Sie die Überwachung selbst: Blockieren Sie die Seite absichtlich für eine Minute und prüfen Sie, ob die Meldung ankommt und ob sie den richtigen Grund nennt. Ein Monitor, der nie getestet wurde, ist eine Annahme.

## Was nach einem Fehler passiert

Eine Meldung ohne Handlung ist nur Lärm. Legen Sie vorher fest, was passiert:

1. **Prüfen.** Antwortet die Seite von einem anderen Netz aus? Ist das Zertifikat abgelaufen? Zeigt der Statuscode auf eine Fehlerseite?
2. **Eingrenzen.** Betrifft es eine Seite oder den ganzen Host? Funktioniert die API, aber nicht die Website?
3. **Beheben oder zurückrollen.** Der letzte Deploy ist der erste Verdacht.
4. **Informieren.** Eine Statusseite nennt den Zustand und die betroffenen Teile. Sie sollte auf einem anderen Host laufen als die Website, sonst ist sie im Ausfall nicht erreichbar.
5. **Nachbereiten.** Notieren Sie Ursache und Dauer. Beim nächsten Ausfall sparen diese Notizen Zeit.

Die Statusseite ist kein Marketing. Sie sagt, was gerade nicht funktioniert, und was unternommen wird. Eine Seite, die während eines Ausfalls „alles in Ordnung“ zeigt, zerstört Vertrauen schneller als der Ausfall selbst.

Für die laufende Übersicht hilft ein Verlauf über 24 Stunden und 30 Tage. Ein Tag zeigt den aktuellen Zustand, ein Monat zeigt Muster. Ein Ausfall jeden Dienstag um drei Uhr ist ein anderes Problem als ein zufälliger Fehler.

## Erreichbarkeit ist nicht alles

Eine Seite kann erreichbar sein und trotzdem für viele Menschen unbrauchbar. Prüfen Sie deshalb nicht nur den Status, sondern auch, ob der Hauptinhalt da ist und ob die Seite mit Tastatur und Screenreader funktioniert. Die Grundlagen stehen in [Barrierefreiheit: die Grundlagen, die zählen](/de/barrierefreiheit-grundlagen/).

Und prüfen Sie nicht nur die Startseite. Eine Sitemap kann auf URLs zeigen, die längst nicht mehr existieren. Wie Sie das systematisch finden, steht in [Sitemap prüfen: die Fehler, die man übersieht](/de/sitemap-pruefen/).

## So prüfen Sie es mit dem Website Uptime Monitor

1. Öffnen Sie die Seite [Website Uptime Monitor](https://actorlanding.codered-engine.workers.dev/de/website-uptime-monitor).
2. Tragen Sie die URL ein, die geprüft werden soll, am besten die Startseite.
3. Wählen Sie ein Intervall, das zum Dienst passt, und eine Schwelle von zwei oder drei Fehlern.
4. Legen Sie einen Inhaltstext fest, der in der Antwort vorkommen muss.
5. Starten Sie den ersten Lauf und prüfen Sie, ob der Status stimmt.
6. Wiederholen Sie den Lauf, nachdem Sie die Seite absichtlich gestört haben.

Der Monitor liefert Status, Antwortzeit und Verlauf. Die Entscheidung, was ein Ausfall ist, bleibt bei Ihnen.

## FAQ

### Warum meldet der Monitor einen Fehler, obwohl die Seite im Browser lädt?

Meist blockiert eine Firewall oder ein Bot-Schutz die IP-Adresse des Prüfdienstes. Ein zweiter Grund ist eine Cookie- oder Zustimmungsseite, die den erwarteten Inhalt ersetzt. Prüfen Sie die Server-Logs und erlauben Sie die Adresse des Monitors gezielt.

### Zählt eine langsame Antwort als Ausfall?

Nicht automatisch. Ein langsamer Ladevorgang ist ein eigenes Signal und kein Ausfall. Setzen Sie eine getrennte Warnschwelle für die Antwortzeit, damit die Verfügbarkeit sauber bleibt und die Warnung trotzdem kommt.

### Muss die Statusseite auf einem anderen Host laufen?

Ja, wenn sie auch während eines Ausfalls erreichbar sein soll. Ein statischer Host oder der DNS-Anbieter reicht dafür. Die Seite braucht nur den aktuellen Zustand, die betroffenen Teile und eine kurze Erklärung.
