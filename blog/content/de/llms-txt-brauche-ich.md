Sie brauchen keine llms.txt, um gefunden zu werden: Die Datei ist ein Vorschlag, kein Standard, und kein Anbieter garantiert, dass sein Assistent sie liest. Sie lohnt sich, wenn Sie einem Client die wenigen Seiten nennen wollen, die wirklich zählen, und wenn Sie die Datei ohne Handarbeit pflegen können.

## Die kurze Antwort

Eine `llms.txt` ist eine Textdatei im Wurzelverzeichnis der Website. Sie enthält eine kurze Beschreibung des Angebots und eine Liste der wichtigsten Seiten mit je einem Satz. Sie ergänzt `robots.txt` und die Sitemap, ersetzt aber keine der beiden.

Für die Entscheidung hilft eine Trennung. `robots.txt` regelt den Zugriff, die Sitemap listet alle Adressen, und `llms.txt` trifft eine Auswahl. Wenn Ihre Seite schon lesbar ist und die Sitemap sauber ist, verlieren Sie nichts, wenn Sie die Datei weglassen. Wenn Sie einem Assistenten die richtige Einstiegsseite zeigen wollen, ist sie ein preiswerter Versuch.

Wichtig ist die Erwartung. Es gibt keine Zertifizierung und keine Zusage, dass ein Modell die Datei liest. Wer die Datei als Garantie für Sichtbarkeit verkauft, sagt nicht die Wahrheit.

## Wann Ihnen die Datei nichts bringt

Vier Fälle, in denen Sie die Zeit besser in den Abruf stecken:

- **Die Seite ist für Bots gesperrt.** Eine Datei, die auf Seiten verweist, die `robots.txt` oder eine Firewall blockiert, ändert nichts. Der Abruf scheitert weiterhin.
- **Der Inhalt steht nicht im HTML.** Eine Liste mit Links auf Seiten, die erst per JavaScript Text erzeugen, führt zu leeren Antworten.
- **Die Seite hat drei bis fünf wichtige Adressen.** Eine Auswahl aus fünf Seiten ist keine Auswahl mehr. Die Startseite und die Sitemap reichen.
- **Niemand pflegt die Datei.** Eine veraltete Liste zeigt auf umgezogene Seiten. Das ist schlechter als keine Datei, weil der Hinweis falsch ist.

Ein weiterer Fall kommt aus der Praxis: Die Datei wird erstellt, weil ein Werkzeug sie anbietet, und danach nie wieder angesehen. Der Aufwand entsteht, der Nutzen nicht.

## Wann sie Ihnen etwas bringt

Die Datei passt zu Websites mit vielen Seiten und klarer Struktur:

- **Dokumentation.** Ein Produkt mit Handbuch, API-Referenz und Änderungsprotokoll hat einen natürlichen Einstieg. Die Datei nennt Reihenfolge und Zweck der Seiten.
- **Ein Shop mit vielen Kategorien.** Die Datei zeigt, welche Kategorie die Produktlogik erklärt und welche Seite die Lieferbedingungen beschreibt.
- **Ein Blog mit einer klaren Serie.** Statt aller Beiträge nennt die Datei die drei Übersichten und die zwei Anleitungen, die den Rest erschließen.
- **Mehrere Sprachen.** Die Datei kann pro Sprache auf die passende Startseite zeigen, statt alle Varianten zu mischen.

In allen Fällen gilt: Die Auswahl ist die Arbeit, nicht das Dateiformat. Wer nicht sagen kann, welche fünf Seiten ein Fremder zuerst lesen soll, hat noch keine Auswahl.

## Website-Typ, Nutzen, Inhalt

| Website-Typ | Hilft die Datei? | Was hineingehört |
| --- | --- | --- |
| Dokumentation mit vielen Seiten | Ja, hoher Nutzen | Start, API-Referenz, Authentifizierung, Fehlercodes, Änderungen |
| Shop mit Kategorien | Ja, mittlerer Nutzen | Kategorieübersicht, Versand, Rückgabe, Größen- oder Kompatibilitätstabelle |
| Blog mit Serie | Ja, wenn die Serie stabil ist | Serienübersicht, bester Einstieg, zwei Anleitungen |
| Kleine Firmenseite mit fünf Seiten | Nein | Startseite, Leistungen, Kontakt reichen in der Sitemap |
| Einseitige Anwendung ohne Text im HTML | Nein, zuerst Rendering reparieren | nichts, solange der Abruf leer bleibt |
| Seite mit gesperrten Bereichen | Nein, zuerst Zugriff klären | nichts, was blockiert ist |

Die Tabelle beantwortet die Frage in einer Zeile. Prüfen Sie zuerst die Zeile, die zu Ihrer Website passt, und entscheiden Sie dann.

## Ein Beispiel für einen Handwerksbetrieb

Ein Betrieb mit acht Seiten braucht keine lange Datei. Ein sinnvoller Inhalt sieht so aus:

```text
# Beispiel Sanitär

> Sanitärbetrieb für Badmodernisierung und Reparaturen. Leistungen, Ablauf und Preise auf einer Seite.

## Leistungen

- [Leistungen](https://example.com/leistungen): Badmodernisierung, Reparatur, Wartung.
- [Ablauf einer Modernisierung](https://example.com/ablauf): Schritte, Dauer und was der Kunde vorbereitet.
- [Preise](https://example.com/preise): Preisrahmen und was den Preis bestimmt.

## Kontakt

- [Kontakt](https://example.com/kontakt): Anfrage, Servicegebiet, Erreichbarkeit.
```

Das sind vier Einträge. Die Datei nennt keine Öffnungszeiten, keine Referenzen und keine Bewertungen, weil diese Angaben auf den verlinkten Seiten stehen und dort gepflegt werden. Der erste Absatz sagt in einem Satz, was der Betrieb macht; der Rest ist eine geordnete Auswahl.

Was hier fehlt, ist Absicht: keine vollständige Liste aller Seiten, keine Wiederholung der Sitemap, keine Werbesprache. Ein Assistent, der diese Datei liest, kennt den Einstieg und kann die passende Seite öffnen.

## So pflegen Sie die Datei

Die Datei ist nur so gut wie ihre Pflege. Drei Regeln reichen:

1. **Eine Quelle.** Legen Sie die Liste der Einträge im Repository ab, mit URL, Titel und einem Satz. Erzeugen Sie die Datei daraus beim Build.
2. **Prüfung im Build.** Der Build ruft jede Adresse auf und bricht ab, wenn eine nicht mit `200` antwortet. So kann kein Eintrag ins Leere zeigen.
3. **Kurze Liste.** Halten Sie die Datei unter etwa zwanzig Einträgen. Jede neue Zeile muss eine Zeile ersetzen oder wirklich wichtig sein.

Kontrollieren Sie nach dem Deploy die Auslieferung. Ein Abruf mit `curl -sSI` zeigt den Status und den Medientyp. Erwartet wird `200` und `text/plain; charset=utf-8`. Kommt `text/html` zurück, liefert der Webserver die Datei über die Seitenvorlage aus, und manche Clients werten das als fehlende Datei.

## So prüfen Sie es mit dem llms.txt-Generator

1. Öffnen Sie den [llms.txt-Generator](https://tools.codered-engine.workers.dev/de/llms-txt-generator).
2. Tragen Sie den Projektnamen und einen Satz zur Zusammenfassung ein.
3. Fügen Sie die Einträge mit absolutem Link, Titel und Beschreibung hinzu. Beginnen Sie mit den drei wichtigsten Seiten.
4. Erzeugen Sie die Datei und speichern Sie sie als `llms.txt` im Wurzelverzeichnis.
5. Rufen Sie die Live-Adresse ab und prüfen Sie Status und Medientyp.
6. Aktualisieren Sie die Datei, wenn eine zentrale Seite umzieht. Besser: Erzeugen Sie sie im Build.

Der Generator liefert die Struktur, nicht die Auswahl. Wenn Sie danach alle Prüfungen in einem Bericht wollen, mit Punktzahl und einer Reihenfolge der Korrekturen, übernimmt das der [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) für 0,03 USD pro Website.

Die Frage, warum eine Seite in Antworten fehlt, behandelt [Warum ChatGPT meine Website nicht sieht](/de/chatgpt-sieht-website-nicht/). Die technischen Ebenen dahinter stehen in [Website für KI-Agenten lesbar machen](/de/website-fuer-ki-agenten/). Alle Artikel und Werkzeuge liegen in [der Übersicht zur KI-Lesbarkeit](/ai-readiness/).

## FAQ

### Ist llms.txt ein offizieller Standard?

Nein. Die Datei geht auf einen veröffentlichten Vorschlag zurück und wird von einzelnen Werkzeugen und Clients gelesen. Es gibt keine Instanz, die das Format verbindlich festlegt, und keinen Anbieter, der die Auswertung zusagt.

### Schadet eine llms.txt der Suchmaschinenoptimierung?

Nein. Die Datei liegt neben der Sitemap und ändert weder Indexierung noch Ranking. Gefährlich wird nur der umgekehrte Fall: Wenn die Datei Seiten nennt, die gesperrt sind, entsteht ein falscher Eindruck beim Client, und Sie suchen den Fehler an der falschen Stelle.

### Muss die Datei bei jeder Änderung neu geschrieben werden?

Nur wenn sich die Auswahl ändert. Neue Blogbeiträge gehören nicht automatisch hinein, weil die Datei keine vollständige Liste ist. Umgezogene zentrale Seiten müssen aktualisiert werden, sonst zeigt der Eintrag ins Leere.
