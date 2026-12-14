Agent Readiness beschreibt, wie gut eine Website für KI-Crawler und Agenten funktioniert: erreichbar, lesbar und eindeutig. Die Prüfung ist keine Geschmacksfrage. Vier Bereiche entscheiden, ob eine Seite in einer Antwort zitiert oder übergangen wird: Zugang, Inhalt, Signale und Wiederholbarkeit. Wer sie einzeln prüft, findet die Ursache statt nur einer Punktzahl.

## Zuerst der Zugang, nicht der Inhalt

Viele Teams beginnen mit dem Text und übersehen, dass der Crawler nie ankommt. Prüfen Sie deshalb zuerst, ob die Seite überhaupt ausgeliefert wird.

- **robots.txt.** Erlauben die Regeln den Bot? Ein `Disallow: /` für `GPTBot` oder `ClaudeBot` wirkt, auch wenn niemand es bewusst entschieden hat. Viele Frameworks und Hosting-Panels setzen solche Regeln als Vorlage.
- **Statuscode.** Die Startseite muss `200` liefern. `403`, `429` und eine Challenge-Seite sind für einen Agenten dasselbe wie eine leere Seite.
- **Weiterleitungen.** Eine Kette aus zwei oder drei `301`-Sprünge ist kein Problem, eine Schleife oder eine Weiterleitung auf eine Anmeldung schon.
- **Bot-Schutz.** Firewall-Regeln, die „verdächtige“ Clients blocken, treffen oft genau die User-Agents, die Sie erreichen wollen. Prüfen Sie die Regel, nicht nur die Absicht.

Ein Test mit dem User-Agent des Bots zeigt die Wahrheit schneller als jede Vermutung:

```bash
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" \
  -A "GPTBot/1.0" https://example.com/
```

Antwortet die Seite mit `200` und `text/html`, ist der erste Schritt bestanden. Antwortet sie mit `403`, liegt das Problem vor dem Inhalt.

## Inhalt: was ein Parser behalten kann

Ein Agent liest kein Layout. Er liest HTML und den Text, der darin steht. Drei Dinge zählen:

1. **Der Text steht im ausgelieferten HTML.** Inhalte, die erst per JavaScript nachgeladen werden, fehlen in vielen Abrufen. Wer eine Single-Page-App betreibt, braucht serverseitiges Rendering oder zumindest einen vorgerenderten Zustand.
2. **Die Struktur ist echt.** Eine `h1`, danach `h2` für Abschnitte, Listen als `ul` oder `ol`, Links als `a href`. Ein `div` mit großer Schrift ist keine Überschrift.
3. **Die Antwort steht oben.** Der erste Absatz sollte die Frage des Seitentitels in zwei bis vier Sätzen beantworten. Das hilft Menschen und macht die Seite für eine Zusammenfassung auswertbar.

Prüfen Sie die gerenderte Seite, nicht die Quelldateien. Ein Blick in den HTML-Code reicht: Steht der Haupttext zwischen `<body>` und `</body>`, ohne dass ein Skript ihn einsetzt? Fehlt der Text dort, fehlt er auch für den Agenten.

Ein zweiter Test betrifft das Verhältnis von Text zu Markup. Wenn eine Seite zu 90 Prozent aus `div`-Elementen und Klassen besteht und der sichtbare Text nur ein Bruchteil davon ist, wird die Auswertung teuer und ungenau. Ein sauberes Dokument mit Absätzen, Listen und wenigen Containern ist für einen Parser deutlich einfacher. Auch `noscript`-Hinweise helfen nicht: Ein Agent führt kein JavaScript aus, um den eigentlichen Inhalt zu finden.

## Signale: Titel, kanonische URL, strukturierte Daten

Wenn der Inhalt lesbar ist, braucht der Agent Orientierung. Vier Signale decken fast alles ab:

- **Titel und Beschreibung.** Der `<title>` benennt die Seite konkret, die Meta-Beschreibung fasst sie in einem Satz zusammen. Beide müssen zum sichtbaren Inhalt passen.
- **Kanonische URL.** Ein selbstreferenzielles `<link rel="canonical">` verhindert, dass Varianten mit Parametern als eigene Seiten behandelt werden.
- **Sprache und Datum.** `<html lang="de">` und ein sichtbares Datum helfen bei der Einordnung. Ein `dateModified` in strukturierten Daten sollte dazu passen.
- **JSON-LD.** `Article`, `BreadcrumbList` und `Organization` geben typisierte Fakten. Der Test ist einfach: Jeder Wert im JSON-LD muss auf der Seite sichtbar sein. Ein erfundener Autor oder ein Preis, der nicht im Text steht, ist ein Fehler, kein Bonus.

Ergänzend gehört eine `llms.txt` dazu, wenn Sie einem Client die wichtigsten Seiten in Kurzform nennen wollen. Was dort hineingehört, steht im Artikel [llms.txt erstellen](/de/llms-txt-erstellen/).

Die Sitemap gehört zum selben Bild. Sie sollte nur kanonische URLs enthalten, die mit `200` antworten, und ein `lastmod`, das dem tatsächlichen Änderungsdatum entspricht. Eine Sitemap mit Weiterleitungen und Fehlerseiten ist ein Signal, dass die Seite nicht gepflegt wird.

## Vertrauen: Übertragung und Header

Agenten sind vorsichtig. Eine Seite über HTTP, ein abgelaufenes Zertifikat oder ein fehlender HSTS-Header sind Warnsignale, die eine Nutzung unwahrscheinlich machen. Prüfen Sie:

- HTTPS auf allen Hosts, auch auf `www` und auf alten Subdomains.
- `Strict-Transport-Security` mit einer Laufzeit, die Sie wirklich wollen.
- Eine Content-Security-Policy, die nicht alle Skripte erlaubt.
- Keine gemischten Inhalte: Ein Bild oder Skript über `http://` hebt den Schutz auf.

Das ist kein Ranking-Trick. Es ist die Frage, ob ein automatisierter Client die Antwort für vertrauenswürdig halten kann. Details stehen in [KI-Crawler in robots.txt: erlauben oder sperren](/de/ki-crawler-robots-txt/).

## Wiederholbar prüfen statt einmal messen

Eine einzelne Prüfung sagt wenig. Nützlich wird sie als Vergleich: gleiche Seite, gleiche Prüfungen, neuer Lauf nach jeder Änderung.

1. **Baseline festhalten.** Prüfen Sie drei bis fünf wichtige Seiten und speichern Sie das Ergebnis als JSON.
2. **Punkte sortieren.** Ein Bericht mit elf Prüfungen und einer Summe von 0 bis 100 zeigt, wo die meisten Punkte fehlen. Beginnen Sie beim größten Verlust, nicht beim kleinsten Detail.
3. **Eine Änderung pro Lauf.** Wer gleichzeitig Template, Header und robots.txt ändert, weiß danach nicht, was gewirkt hat.
4. **Erneut prüfen.** Nach dem Deploy, dann monatlich. Ein neuer Build kann eine Regel überschreiben, ohne dass es jemand merkt.

Wenn die Prüfung als Teil der Pipeline läuft, bleibt der Zustand sichtbar. Ein Grenzwert im CI, etwa „unter 80 Punkten schlägt der Build fehl“, verhindert den langsamen Rückfall.

Speichern Sie die Ergebnisse mit Datum und URL. Ein Vergleich zweier Läufe zeigt, ob eine Änderung gewirkt hat oder nur der Zufall war. Ohne diese Historie beginnt jede Diskussion bei null, und niemand kann sagen, ob die Seite besser oder schlechter geworden ist.

## So prüfen Sie es mit AgentReady Audit

1. Öffnen Sie die Seite [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit).
2. Geben Sie eine öffentliche URL ein, am besten die Startseite und eine wichtige Unterseite.
3. Starten Sie die Prüfung und lesen Sie zuerst die Summe, dann die Liste der fehlgeschlagenen Prüfungen.
4. Nehmen Sie sich die zwei Einträge mit den meisten verlorenen Punkten vor.
5. Prüfen Sie nach der Korrektur erneut und vergleichen Sie die Werte.

Der Bericht nennt zu jeder fehlgeschlagenen Prüfung eine kurze Ursache. Diese Ursache ist der Ansatzpunkt, nicht die Punktzahl.

## FAQ

### Reicht eine hohe Punktzahl für gute Sichtbarkeit bei KI-Systemen?

Nein. Die Punktzahl zeigt technische Lesbarkeit. Ob eine Seite zitiert wird, hängt auch von Inhalt, Aktualität und Wettbewerb ab. Eine hohe Punktzahl ist die Voraussetzung, nicht das Ergebnis.

### Muss ich jede Seite einzeln prüfen?

Nein. Prüfen Sie ein Muster pro Seitentyp: Startseite, Artikelseite, Produktseite, Kontaktseite. Ein Template-Fehler betrifft alle Seiten dieses Typs. Die Einzelprüfung lohnt sich nur bei Seiten mit eigener Logik.

### Wie oft sollte die Prüfung laufen?

Nach jeder Änderung an Template, Headern oder robots.txt und zusätzlich einmal im Monat. Ein fester Rhythmus findet Rückfälle, die kein Test im Repository abdeckt.
