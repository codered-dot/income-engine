# Das erhält der Kunde — Mittleres Paket, 299 €, 3 Tage

Eine öffentliche Website, bis zu 10 Seiten. Lieferung 3 Tage nach Freigabe der vereinbarten Eingaben. Eine Korrekturrunde ist enthalten.

> Schnappschuss-Audit gespeicherter öffentlicher Dateien. Keine Garantie für Rankings, Traffic oder KI-Zitate.

## Paketinhalt, Datei für Datei

### 1. `handover.de.md` (und `handover.en.md`)

Das Übergabeschreiben zur Lieferung. Es nennt Website, Schnappschussdatum, Ergebnis und Note, listet die gemessenen Seiten, fasst die wichtigsten Korrekturen zusammen, beschreibt die nächsten Schritte und wiederholt die Grenzen des Umfangs. Eine Fassung auf Deutsch, eine auf Englisch.

### 2. `report.pdf`

Der Bericht für den Kunden. Er wird automatisch in dieser Reihenfolge gesetzt: Titel und Ergebnisfeld, alle Prüfungen mit Belegen, geordnete Korrekturliste, Grenzen. Im Beispiel ergibt das ein **zweiseitiges A4-PDF**. Bei größeren Websites können es mehr Seiten werden; das PDF paginiert automatisch.

### 3. `report.md`

Derselbe Bericht als Markdown. Zum Einfügen in Tickets, CMS-Notizen oder Projektdokumente. Ergebnis, Prüfungen, Belege, Korrekturliste, gemessene Seiten und Grenzen sind identisch mit dem PDF.

### 4. `report.json`

Maschinenlesbare Ergebnisse für Entwickler oder die spätere Nachprüfung. Enthält Firmenname und Website, Auditdatum, Erstellzeit, `pagesMeasured`, `score`, `grade`, `maxScore`, `pointsLost`, die elf `checks` mit Teil, Titel, Punktzahl, Status, Beleg und Korrektur, die geordnete `fixOrder`, die `limits` und die Methodenzeile.

### 5. `llms.txt`

Eine fertige Textdatei für die gemessenen Seiten, bereit zur Veröffentlichung unter `/llms.txt`. Sie enthält:

- eine H1 mit dem Seitennamen;
- eine einzeilige Zusammenfassung als Blockquote;
- einen Abschnitt `## Pages` mit einem verlinkten Eintrag pro gemessener Seite;
- einen `## Sitemap`-Link, wenn der Schnappschuss eine Sitemap enthält;
- einen kurzen Hinweis, dass llms.txt eine Konvention ist und keine Zitate garantiert.

Vor der Veröffentlichung mit dem Kunden prüfen; die Datei wird aus dem gespeicherten Schnappschuss erzeugt und enthält keine privaten Seiten.

### 6. `robots-lines.txt`

Genaue `robots.txt`-Zeilen für die vier geprüften KI-Crawler (`GPTBot`, `ClaudeBot`, `PerplexityBot`, `Google-Extended`) und die `Sitemap:`-Zeile. Erlaubt der Schnappschuss bereits alle vier Crawler und enthält eine Sitemap-Zeile, steht das in der Datei und der Kunde behält die vorhandene Zeile: keine Änderung nötig. Ist ein Crawler blockiert oder nicht ausdrücklich erlaubt, enthält die Datei die genauen `User-agent`- und `Allow: /`-Zeilen zum Ergänzen.

### 7. `fix-checklist.md`

Die geordnete Prioritätenliste für das Mittlere Paket. Jeder Punkt zeigt Prüftitel, Punkteverlust, genaue Änderung, Ort und Nachprüfung. Dazu kommen Ankreuzfelder für die Veröffentlichung und ein Nachprüfungsprotokoll (geänderte URLs erhalten, neuer Schnappschuss gespeichert, Vorher-/Nachher-Wert). Das Mittlere Paket enthält die wichtigsten Korrekturen aus dem Audit und eine Nachprüfung der geänderten Seiten.

### Nicht als Kundendateien geliefert

Der gespeicherte Schnappschuss (`input.json`, `pages/`, `robots.txt`, `sitemap.xml`, vorhandene `llms.txt`, gespeicherte Header-Dateien) bleibt als Beleg im Arbeitsordner. Der Kunde erhält die sieben Lieferdateien oben. Rohe Scrapes werden nur auf Wunsch gesendet.

## Beispiel einer echt geprüften Website — Seite für Seite

Das gespeicherte Beispiel ist ein echter öffentlicher Schnappschuss von `https://www.netlify.com/`, aufgenommen am **2026-12-16** für dieses Kit. Es ist kein zahlender Kunde, und es wurde nichts auf Netlify hochgeladen. Die Dateien liegen in `sample-netlify/out/`.

| Gemessene Seite | URL | Titel im gespeicherten Schnappschuss |
| --- | --- | --- |
| Startseite | `https://www.netlify.com/` | Where apps come to life \| Netlify |
| Über uns | `https://www.netlify.com/about/` | About Netlify |
| Preise | `https://www.netlify.com/pricing/` | Pricing and Plans \| Netlify |

### Ergebnis des Beispiels

- **Ergebnis:** 90/100 (Note A), Punkteverlust: 10.
- **Gemessene Seiten:** 3 öffentliche Seiten.
- **Prüfungen:** 9 bestanden, 1 teilweise, 1 fehlgeschlagen von 11 Prüfungen mit zusammen 100 Punkten.
- **Teilweise:** Maschinenschnittstellen verlinkt, 5/10 — OpenAPI-Link fehlt; RSS-/Atom-Feed vorhanden.
- **Fehlgeschlagen:** grundlegende Browser-Sicherheitsheader, 0/5 — keiner der vier geprüften Header wurde aufgezeichnet. Die Belege stehen in `sample-netlify/headers-home.txt` und `sample-netlify/headers-md.txt`; HSTS und Permissions-Policy wurden aufgezeichnet, das Audit prüft aber Content-Security-Policy, X-Content-Type-Options: nosniff, Referrer-Policy und X-Frame-Options.
- **Geordnete Korrekturliste:** (1) Maschinenschnittstellen verlinken (-5 Punkte); (2) die vier Browser-Sicherheitsheader senden (-5 Punkte).
- **`llms.txt`:** Die Live-Website hat bereits eine `llms.txt` mit 27 Links und besteht mit 10/10. Die Datei in `sample-netlify/out/llms.txt` ist eine vorgeschlagene Beispieldatei für drei Seiten und kein Ersatz zum Hochladen.
- **`robots-lines.txt`:** Alle vier gemessenen KI-Crawler sind in der Live-robots.txt bereits erlaubt; die vorhandene Sitemap-Zeile zeigt auf `https://www.netlify.com/sitemap-index.xml`.
- **`report.pdf`:** 2 Seiten.

### Seite 1 des Pakets: Bericht

Das PDF beginnt mit Titel, Website-URL, Schnappschussdatum und Ergebnisfeld (`90 / 100`, `Note A`), danach folgen Methodenzeile und die Prüfungstabelle mit Belegen.

### Seite 2 des Pakets: Befunde und nächste Schritte

Es folgen die übrigen Prüfungen, die geordnete Korrekturliste und die Grenzen. Der Kunde kann die beiden Korrekturen der Reihe nach umsetzen und die geänderten URLs für die enthaltene Nachprüfung senden.

### Die nächsten Schritte für den Kunden

1. `llms.txt` unter `/llms.txt` veröffentlichen und die Zeilen aus `robots-lines.txt` übernehmen, falls dort eine Änderung steht.
2. `fix-checklist.md` der Reihe nach abarbeiten oder – falls schriftlich vereinbart – Zugang geben.
3. Die geänderten URLs für die enthaltene Nachprüfung senden.
4. Den aktualisierten Bericht mit Vorher-/Nachher-Wert erhalten.

Nicht enthalten: Textänderungen, Theme-Umstellung, Linkaufbau, bezahlte Anzeigen, bezahlte Tools, private oder nur angemeldet erreichbare Seiten sowie Garantien für Rankings, Traffic oder KI-Zitate. Eine öffentliche Website, bis zu 10 Seiten. Lieferung: 3 Tage nach Freigabe der vereinbarten Eingaben.
