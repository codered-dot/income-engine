Eine `llms.txt` ist eine kurze Textdatei im Wurzelverzeichnis einer Website, die einem KI-Client die wichtigsten Seiten nennt und mit einem Satz einordnet. Sie ersetzt keine robots.txt und keine Sitemap. Sie ist in wenigen Minuten geschrieben und in wenigen Wochen veraltet, wenn niemand sie pflegt.

## Ort, Name und Auslieferung

Die Datei liegt unter `https://example.com/llms.txt`. Der Name ist fest, der Ort auch. Drei technische Punkte entscheiden, ob ein Client sie nutzen kann:

- **Antwort.** `200 OK`, direkt vom Host, ohne Anmeldung und ohne JavaScript.
- **Medientyp.** `text/plain; charset=utf-8`. Wird die Datei über die Seitenvorlage ausgeliefert, kommt oft `text/html` zurück. Manche Clients werten das als fehlende Datei.
- **Kodierung.** UTF-8 ohne Byte Order Mark. Ein BOM am Anfang macht aus der ersten Überschrift eine kaputte Zeile.

Legen Sie die Datei nicht hinter eine Weiterleitung und nicht in ein Unterverzeichnis. Ein `301` auf `/docs/llms.txt` funktioniert in manchen Clients, in anderen nicht. Die sichere Variante ist die direkte Auslieferung.

## Aufbau: Titel, Zusammenfassung, Abschnitte

Das Format ist bewusst einfach und besteht aus vier Teilen:

1. Eine `#`-Überschrift mit dem Namen des Projekts.
2. Ein Blockquote mit einem Satz dazu, was die Seite oder das Produkt ist.
3. Zwei bis fünf `##`-Abschnitte, jeweils mit einer Liste von Links.
4. Pro Eintrag: `- [Seitentitel](https://example.com/seite): ein Satz dazu, was die Seite liefert.

Der Linktext benennt die Seite. Der Satz nach dem Doppelpunkt sagt, was ein Leser dort bekommt, nicht wie gut die Seite ist. „API-Schlüssel erstellen und widerrufen“ ist brauchbar. „Die beste Dokumentation überhaupt“ ist Fülltext.

Halten Sie die Datei kurz. Zehn bis zwanzig Einträge reichen für die meisten Websites. Eine Liste mit jeder Blogadresse ist eine Sitemap und gehört nicht hierher.

Neben der `llms.txt` gibt es `llms-full.txt`. Diese Datei enthält zusätzlich den vollständigen Text der beschriebenen Seiten, damit ein Client ohne weitere Abrufe arbeiten kann. Für eine kleine Website mit wenigen Seiten ist das eine Option. Für die meisten Sites ist die kurze Variante die bessere Wahl, weil sie klein bleibt und sich leichter aktuell halten lässt.

## Ein Beispiel für eine Dokumentationsseite

Die erste Zeile ist die Überschrift `# Example Analytics`, danach folgt die Zusammenfassung als Blockquote. Der weitere Aufbau sieht so aus:

```text
> Datenschutzfreundliche Analyse für kleine Teams. Skript oder HTTP-API.

## Einstieg

- [Schnellstart](https://example.com/docs/start): Skript einbinden und das erste Ereignis senden.
- [HTTP-API](https://example.com/docs/api): Endpunkte, Nutzlast und Ratenlimits.
- [Selbst hosten](https://example.com/docs/self-host): Server mit Docker betreiben.

## Produkt

- [Preise](https://example.com/preise): Tarife, Grenzen und enthaltene Funktionen.
- [Status](https://example.com/status): aktueller Zustand des gehosteten Dienstes.

## Optional

- [Änderungen](https://example.com/changelog): datierte Änderungen, neueste zuerst.
```

Der Abschnitt „Optional“ ist Teil des Formats: Er sammelt Seiten, die nützlich, aber nicht zentral sind. Alles darüber ist der Kern, den ein Client zuerst lesen soll.

## Was nicht hineingehört

Fünf Dinge tauchen in fast jeder fehlerhaften Datei auf:

- **Die gesamte Sitemap.** Eine `llms.txt` ist eine Auswahl mit Kontext, keine vollständige URL-Liste.
- **Relative Links.** Sie mögen funktionieren, aber der Client muss sie gegen die richtige Basis auflösen. Absolute URLs sind eindeutig.
- **HTML.** Kein `<br>`, keine Tabellen, keine eingebetteten Skripte. Reines Markdown.
- **Entwürfe und interne Seiten.** Jede URL in der Datei ist öffentlich sichtbar und sollte auch öffentlich erreichbar sein.
- **Werbeaussagen.** Superlative kosten Platz und helfen keinem Parser. Eine sachliche Beschreibung ist die bessere Grundlage.

Ein weiterer häufiger Fehler: die Datei einmal erstellen und dann vergessen. Sobald eine Seite umzieht, zeigt die Datei ins Leere.

## Pflege, die hält

Die einzige verlässliche Methode ist die Generierung beim Deploy. Bauen Sie die Datei aus derselben Quelle wie die Sitemap, dann können beide nicht auseinanderlaufen.

1. **Quelle festlegen.** Eine Liste mit URL, Titel und einem Satz Beschreibung pro Eintrag, versioniert im Repository. Diese Liste ist die Wahrheit; die Textdatei entsteht daraus.
2. **Beim Build erzeugen.** Ein kleines Skript schreibt `llms.txt` in das Ausgabeverzeichnis.
3. **Links prüfen.** Der Build ruft jede URL auf und schlägt fehl, wenn eine nicht mit `200` antwortet.
4. **Kanonische URLs verwenden.** Wenn eine Seite weiterleitet, gehört das Ziel in die Datei.
5. **Nach dem Deploy testen.** Ein Abruf ohne Cookies zeigt, ob die Datei wirklich ausgeliefert wird.

Für die Prüfung von Hand reicht ein Abruf mit dem Kopf der Antwort:

```bash
curl -sSI https://example.com/llms.txt | head -n 5
curl -sS https://example.com/llms.txt | head -n 20
```

Steht dort `content-type: text/plain` und beginnt der Text mit `#`, ist die Auslieferung in Ordnung. Danach bleibt nur noch der Inhalt: Sind die Links aktuell, und fehlt eine wichtige Seite?

Prüfen Sie auch, was nach einem Deploy passiert. Viele Pipelines kopieren statische Dateien nur, wenn sie sich geändert haben. Wird die Datei im Build erzeugt, gehört sie in das Ausgabeverzeichnis und nicht in ein Verzeichnis, das von Hand gepflegt wird. Sonst zeigt die Online-Version irgendwann einen alten Stand, während das Repository längst weiter ist.

Wie sich die Datei von den Crawl-Regeln abgrenzt, steht in [KI-Crawler in robots.txt: erlauben oder sperren](/de/ki-crawler-robots-txt/). Und wenn Sie zuerst wissen wollen, ob die Seite überhaupt lesbar ist, beginnen Sie mit [Agent Readiness einer Website prüfen](/de/agent-readiness-pruefen/).

## So prüfen Sie es mit dem llms.txt-Generator

1. Öffnen Sie den [llms.txt-Generator](https://tools.codered-engine.workers.dev/de/llms-txt-generator).
2. Tragen Sie Projektnamen und den einen Satz zur Zusammenfassung ein.
3. Fügen Sie pro Abschnitt die Seiten mit absolutem Link, Titel und Beschreibung hinzu.
4. Erzeugen Sie die Datei und speichern Sie sie als `llms.txt` im Wurzelverzeichnis.
5. Rufen Sie die Live-URL ab und prüfen Sie den Medientyp.
6. Wiederholen Sie den Vorgang bei jeder neuen zentralen Seite, oder automatisieren Sie ihn im Build.

Der Generator liefert die Struktur. Die inhaltliche Auswahl bleibt Ihre Aufgabe: Er weiß nicht, welche Seiten für einen Agenten wichtig sind.

## FAQ

### Brauche ich eine llms.txt, wenn ich schon eine Sitemap habe?

Ja, wenn Sie einem Client die wichtigsten Seiten mit Kontext nennen wollen. Die Sitemap listet alle URLs für die Indexierung. Die `llms.txt` wählt aus und erklärt. Beide Dateien erfüllen unterschiedliche Aufgaben.

### Welche Dateigröße ist sinnvoll?

Es gibt keine harte Grenze. Halten Sie die Datei unter etwa 20 Kilobyte und unter 30 Einträgen. Alles darüber wird ungern gelesen und ist schwer aktuell zu halten.

### Wird die Datei gelesen, wenn robots.txt den Crawler sperrt?

Ein Crawler, der sich an robots.txt hält, wird die Datei in der Regel nicht abrufen, wenn die Regel ihn ausschließt. Die `llms.txt` hebt eine Sperre nicht auf. Prüfen Sie beide Dateien zusammen und entscheiden Sie bewusst, welcher Bot zugreifen darf.
