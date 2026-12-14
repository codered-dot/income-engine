robots.txt ist eine Datei im Wurzelverzeichnis, die Crawlern sagt, welche Pfade sie abrufen dürfen. Für KI-Crawler gilt dieselbe Datei wie für Suchmaschinen. Die Entscheidung ist deshalb eine Geschäftsentscheidung, keine technische: Wer erlauben will, formuliert eine klare Regel; wer sperren will, muss die Folgen kennen.

## Welche User-Agents wirklich zählen

KI-Anbieter verwenden mehrere User-Agents mit unterschiedlichen Aufgaben. Drei Gruppen sind zu unterscheiden:

- **Training.** Crawler, die Inhalte für das Training von Modellen sammeln. Ein Beispiel ist `GPTBot` von OpenAI. Eine Sperre hier verhindert die Nutzung für künftige Modelle, nicht die Nutzung durch den Assistenten, den ein Nutzer heute öffnet.
- **Suche und Zitate.** Crawler, die Inhalte für Antworten mit Quellenangabe abrufen. Dazu gehören `OAI-SearchBot` und `PerplexityBot`. Wer hier sperrt, verliert die Chance, in einer Antwort genannt zu werden.
- **Nutzeraktion.** Ein Abruf, den ein Mensch auslöst, etwa `ChatGPT-User`. Er ist eher ein Besuch als ein Crawl.

Dazu kommen `ClaudeBot` für Anthropic, `CCBot` für Common Crawl und `Bingbot`, der auch andere Dienste speist. `Google-Extended` ist kein Crawler, sondern ein Token, mit dem Sie die Nutzung für bestimmte Google-Funktionen steuern. Die Namen und Zuständigkeiten ändern sich; prüfen Sie die Dokumentation des Anbieters, bevor Sie eine Regel dauerhaft setzen.

Wichtig: Eine Sperre in robots.txt ist eine Bitte an den Crawler. Ein Anbieter, der sich nicht daran hält, wird durch die Datei nicht technisch blockiert. Wenn Sie wirklich blocken wollen, brauchen Sie eine Firewall-Regel oder eine Serverprüfung.

## Regeln richtig formulieren

Eine robots.txt besteht aus Gruppen. Jede Gruppe beginnt mit `User-agent`, danach folgen `Allow`- und `Disallow`-Zeilen. Die spezifischste Regel gewinnt: Ein `Allow` für einen langen Pfad schlägt ein `Disallow` für einen kurzen.

```text
User-agent: *
Allow: /

User-agent: GPTBot
Disallow: /

User-agent: OAI-SearchBot
Allow: /
Disallow: /intern/
```

Drei Regeln, die oft falsch gemacht werden:

1. **Kein Leerzeichen im Pfad.** `Disallow: / intern/` ist kein gültiger Pfad. Der Crawler liest ihn anders, als Sie denken.
2. **Wildcards sparsam.** `*` und `$` sind im Protokoll erlaubt, aber nicht jeder Crawler setzt sie gleich um. Ein klarer Pfad ist verlässlicher.
3. **Keine Kommentare als Regel.** Ein `#` beginnt einen Kommentar. Eine auskommentierte Regel wirkt nicht, auch wenn sie im Diff gut aussieht.

`Crawl-delay` ist kein Teil des Standards und wird von vielen Crawlern ignoriert. Die Laststeuerung erfolgt über Ratenlimits im Server, nicht über die Datei.

## Testen mit dem passenden User-Agent

Der Test beginnt mit der Datei selbst. Sie muss mit `200` und `text/plain` antworten, ohne Anmeldung und ohne JavaScript.

```bash
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" \
  https://example.com/robots.txt

curl -sS -A "GPTBot" https://example.com/robots.txt | head -n 20
```

Danach prüfen Sie, ob die Regel das tut, was Sie erwarten. Der Abruf mit dem User-Agent des Bots zeigt den Inhalt, den der Bot sieht:

```bash
curl -sS -o /dev/null -w "%{http_code}\n" \
  -A "GPTBot" https://example.com/wichtige-seite
```

Antwortet die Seite mit `200`, ist sie technisch erreichbar. Ob der Crawler sie wegen einer Regel nicht abruft, steht in der Datei, nicht im Statuscode. Beides zusammen ergibt das Bild.

Prüfen Sie auch die Gegenprobe: Eine Seite, die Sie sperren wollen, sollte in der Datei stehen. Eine Seite, die Sie erlauben wollen, sollte nicht versehentlich in einem gesperrten Verzeichnis liegen. Ein `Disallow: /` für alle Bots ist die häufigste Ursache für „die Seite wird nicht gefunden“.

## Änderungen beobachten

robots.txt ist eine kleine Datei mit großer Wirkung. Ein Deploy kann sie überschreiben, ein Plugin kann eine Regel hinzufügen, und niemand merkt es, bis die Zugriffe ausbleiben.

- **Im Repository versionieren.** Die Datei gehört zum Code, nicht in ein Webinterface.
- **Im Build prüfen.** Ein Test schlägt fehl, wenn die Datei fehlt, nicht `200` liefert oder eine erwartete Regel nicht enthält.
- **Nach dem Deploy vergleichen.** Speichern Sie den Inhalt und vergleichen Sie ihn mit dem letzten Stand. Jede Änderung sollte beabsichtigt sein.
- **Zugriffe in den Logs ansehen.** Ein plötzlicher Rückgang bei bekannten Crawlern ist ein Signal, auch ohne Fehlermeldung. Notieren Sie User-Agent und Statuscode. Ein Crawler, der nur `403` sieht, kommt an die Datei, aber nicht an die Seite.
- **Die Datei klein halten.** Eine lange Liste mit Ausnahmen ist schwer zu prüfen. Fassen Sie Pfade zusammen, statt jede Unterseite einzeln zu nennen.

Wenn Sie die Datei bewusst ändern, dokumentieren Sie das Datum und den Grund. Beim nächsten Audit ist die Frage „warum ist GPTBot gesperrt?“ sonst nicht zu beantworten.

Ein letzter Punkt zur Wirkung: Die Datei gilt pro Host und Protokoll. `https://example.com/robots.txt` und `https://www.example.com/robots.txt` sind zwei verschiedene Dateien. Wer nur eine Variante pflegt, überrascht Nutzer der anderen. Prüfen Sie beide Hosts und leiten Sie eine Variante dauerhaft auf die andere weiter. Die technische Prüfung der Seite selbst steht in [Agent Readiness einer Website prüfen](/de/agent-readiness-pruefen/).

Die zweite Datei im selben Themenfeld ist die `llms.txt`. Sie steuert nichts, sie beschreibt. Wie Sie sie sauber aufbauen, steht in [llms.txt erstellen: Format, Inhalt und Pflege](/de/llms-txt-erstellen/).

## So prüfen Sie es mit AgentReady Audit

1. Öffnen Sie die Seite [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit).
2. Tragen Sie die Startseite ein und starten Sie den ersten Lauf.
3. Prüfen Sie, ob die robots.txt erreichbar ist und welche Regeln erkannt werden.
4. Vergleichen Sie die Regeln mit Ihrer Absicht: erlauben, sperren oder pfadweise steuern.
5. Wiederholen Sie den Lauf nach jedem Deploy, der die Datei berührt, und vergleichen Sie die Punktzahl mit dem vorigen Lauf.
6. Behalten Sie beide Berichte, damit eine unbeabsichtigte Änderung als Differenz auffällt.

Der Lauf zeigt den Zustand zu einem Zeitpunkt. Die Entscheidung, welcher Bot zugreifen darf, bleibt bei Ihnen.

## FAQ

### Ist eine Sperre in robots.txt rechtlich bindend?

Nein. Die Datei ist eine technische Konvention, kein Vertrag. Crawler halten sich freiwillig daran. Wer Zugriffe sicher verhindern will, braucht eine Prüfung am Server oder in einer Firewall.

### Verliert eine gesperrte Seite ihre Suchergebnisse?

Nicht sofort. Eine Sperre verhindert neue Abrufe, entfernt aber keine bereits vorhandenen Einträge. Wenn eine Seite aus dem Index verschwinden soll, ist `noindex` das Mittel der Wahl, nicht eine Crawl-Sperre.

### Soll ich alle KI-Crawler erlauben?

Das hängt davon ab, was Sie wollen. Erlauben Sie Suche und Zitate, wenn Sie gefunden werden wollen. Eine Sperre beim Training ist eine eigene Entscheidung. Legen Sie die Regel bewusst fest und prüfen Sie sie nach jedem Deploy.
