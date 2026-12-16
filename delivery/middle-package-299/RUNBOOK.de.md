# Runbook — Mittleres Paket, 299 €, 3 Tage

Ziel: aus einer zahlenden oder bestätigten eingehenden Anfrage in Stunden statt Tagen eine fertige Übergabe machen. Eine öffentliche Website, bis zu 10 Seiten. Die 3-Tage-Frist beginnt, sobald die vereinbarten Eingaben vorliegen. Eine Korrekturrunde ist enthalten.

## 0. Vor der Annahme

- Die Anfrage kommt vom Kunden. Dieses Runbook nicht für Kaltakquise oder Produktverkauf nutzen.
- Genaue Passung prüfen: KI-Readiness-/GEO-Audit einer öffentlichen Website, bis zu 10 Seiten, gewünscht sind ausgewerteter Bericht, `llms.txt`, `robots.txt`-Zeilen, geordnete Korrekturliste, wichtigste Korrekturen und Nachprüfung.
- Absagen oder neu kalkulieren bei Garantien für Rankings, Traffic oder KI-Zitate, Textänderungen, Theme-Umstellung, Linkaufbau, bezahlten Anzeigen, WordPress-Sanierung, WCAG, privaten/nur angemeldet erreichbaren Seiten oder mehr als 10 Seiten ohne Zusatzpaket.
- Preis **299 €** für das Mittlere Paket, **3 Tage**, eine öffentliche Website, bis zu 10 Seiten, eine Korrekturrunde. Zusatzleistungen nur vorher schriftlich vereinbart: Schema/JSON-LD +149 € (1 Tag), weitere Seiten +90 € pro Block bis 25 Seiten (1 Tag), Eilzuschlag +50 € (gleicher Tag, wenn machbar).
- Schriftliche Freigabe im Plattform-Chat oder per E-Mail-Antwort einholen. Kein Geld für Tools oder Anzeigen ausgeben.

## 1. Aufnahme und Eingaben

Eingaben in einer Nachricht erfragen (siehe `REPLIES.de.md`):

1. Website-URL.
2. Seitenliste (höchstens 10 URLs) oder Sitemap-URL.
3. Wer Änderungen veröffentlicht: Kunde, Entwickler oder schriftlich vereinbarter Zugang/Textbausteine.
4. Welche KI-Crawler oder Dateien dem Kunden wichtig sind, falls es eine Präferenz gibt.
5. Termin oder interne Prüfrunde.

Die Lieferfrist beginnt erst, wenn diese Eingaben vorliegen. Ist die Website nicht erreichbar, stoppen und sagen; die Frist beginnt, sobald die Seiten erreichbar sind.

## 2. Öffentlichen Schnappschuss aufnehmen

Arbeitsordner außerhalb des gespeicherten Beispielbereichs im öffentlichen Repo anlegen, z. B. `work/acme-2026-12-16/`. Dateien genau so speichern, wie sie ausgeliefert werden. HTML vor der Messung nicht bearbeiten.

```bash
mkdir -p work/acme-2026-12-16/pages
BASE="https://acme.example"
curl -sSL "$BASE/" -o work/acme-2026-12-16/pages/home.html
curl -sSL "$BASE/about/" -o work/acme-2026-12-16/pages/about.html
curl -sSL "$BASE/services/" -o work/acme-2026-12-16/pages/services.html
curl -sSL "$BASE/robots.txt" -o work/acme-2026-12-16/robots.txt
curl -sSL "$BASE/sitemap.xml" -o work/acme-2026-12-16/sitemap.xml
curl -sSL "$BASE/llms.txt" -o work/acme-2026-12-16/llms.txt
curl -sSI "$BASE/" | sed -n '1,40p' > work/acme-2026-12-16/headers-home.txt
curl -sSI -H "Accept: text/markdown" "$BASE/" | sed -n '1,40p' > work/acme-2026-12-16/headers-md.txt
```

- `robots.txt` und `sitemap.xml` so speichern, wie sie ausgeliefert werden; ein 404 ist ein echter Befund.
- Höchstens 10 HTML-Seiten speichern. URL und H1/Titel jeder Seite festhalten.
- Keine Cookies, Tokens, privaten URLs oder Seiten hinter einem Login speichern.
- Prüfen, was `Accept: text/markdown` zurückgegeben hat, bevor `markdownNegotiation` gesetzt wird: `true` nur bei Inhaltstyp `text/markdown` (oder tatsächlich geliefertem Markdown).

## 3. `input.json` anlegen

Die Form von `delivery/middle-package-299/sample-netlify/input.json` übernehmen:

- `auditDate`: `YYYY-MM-DD`.
- `business.name`, optional `business.contact`.
- `site.url`, `site.robots`, `site.sitemap`, optional `site.llms` (relative Pfade zu den gespeicherten Dateien).
- `site.markdownNegotiation`: `true` oder `false` laut aufgezeichneter Antwort.
- `site.headers`: kleingeschriebene Antwort-Header einer repräsentativen HTML-Seite aus `headers-home.txt`.
- `pages`: Liste aus `{ "url", "html", "title" }`, höchstens 10 Einträge; `html` ist der relative Pfad zur gespeicherten Seite.

## 4. Liefer-Runner starten

```bash
node delivery/middle-package-299/run.mjs work/acme-2026-12-16/input.json work/acme-2026-12-16/out
```

Node 20 oder neuer; kein npm install. Der Runner ruft `delivery/audit/audit.mjs` auf und schreibt:

1. `report.pdf`
2. `report.md`
3. `report.json`
4. `llms.txt`
5. `robots-lines.txt`
6. `fix-checklist.md`
7. `handover.en.md`
8. `handover.de.md`

Ein Validierungsfehler beendet mit Fehlercode und Begründung. Eingabe oder Schnappschuss korrigieren; den Fehler nicht verdecken.

## 5. Qualitätsprüfung vor der Lieferung

Diese Prüfungen im Ausgabeordner ausführen:

```bash
node -e "const r=require('./work/acme-2026-12-16/out/report.json'); console.log({score:r.score,grade:r.grade,max:r.maxScore,lost:r.pointsLost,checks:r.checks.length,pages:r.pagesMeasured.length,fixes:r.fixOrder.length})"
grep -c '/Type /Page' work/acme-2026-12-16/out/report.pdf
sed -n '1,80p' work/acme-2026-12-16/out/llms.txt
cat work/acme-2026-12-16/out/robots-lines.txt
```

Jeden Punkt prüfen:

- `checks.length` ist 11 und `maxScore` ist 100.
- `score` entspricht der Summe der Prüfpunkte; `pointsLost` entspricht `100 - score`; Note passt zum Ergebnis.
- `pagesMeasured.length` liegt bei 1 bis 10; URL und Titel passen zum Schnappschuss.
- Jede Prüfung hat Belegtext; keine Platzhalter oder erfundenen Werte.
- `report.pdf` ist vorhanden und öffnet sich; die Seitenzahl passt zur Übergabe.
- `report.md` und `report.json` zeigen dasselbe Ergebnis, dieselben Korrekturen und Seiten wie das PDF.
- `llms.txt` hat eine H1, eine `>`-Zusammenfassung, mindestens zwei Links und nur öffentliche gemessene Seiten; der Sitemap-Link passt zur echten Sitemap-URL in `robots.txt`/Schnappschuss.
- `robots-lines.txt` entspricht dem echten robots-Stand: entweder die genauen fehlenden Blöcke oder der klare Hinweis, dass alle vier Crawler bereits erlaubt sind und die vorhandene Sitemap-Zeile bleibt.
- `fix-checklist.md` listet dieselben Punkte in derselben Reihenfolge wie `report.json.fixOrder`.
- `handover.en.md` und `handover.de.md` zeigen die richtige Website, Datum, Ergebnis, Seitenzahl, Preis (299 €) und Lieferzeit (3 Tage).
- Keine privaten Daten, Kunden-Geheimnisse oder rohen Scrapes in den Dateien, die gesendet werden.

Beispiel einmal neu erzeugen, wenn der Runner geändert wurde:

```bash
node delivery/middle-package-299/run.mjs delivery/middle-package-299/sample-netlify/input.json delivery/middle-package-299/sample-netlify/out
```

## 6. Wichtigste Korrekturen und Nachprüfung (Mittleres Paket)

Das Mittlere Paket enthält die wichtigsten Korrekturen aus dem Audit und eine Nachprüfung der geänderten Seiten. Zuerst eine Vergleichskopie sichern:

```bash
cp work/acme-2026-12-16/out/report.json work/acme-2026-12-16/report-before.json
```

- Fertige Dateien liefern: `llms.txt` (unter `/llms.txt` veröffentlichen), `robots-lines.txt` und die genauen Korrekturbeschreibungen in `fix-checklist.md`.
- Für Korrekturen in öffentlichen Dateien, die sicher geliefert werden können (llms.txt, robots-Zeilen, HTML-Link-Tags, Antwort-Header-Bausteine), die genaue einfügbare Änderung vorbereiten. Keine Textänderungen, kein Theme, keine Copy umschreiben. Ein bezahltes Zusatzpaket (Schema/JSON-LD, weitere Seiten, Eilzuschlag) nicht kostenlos erledigen.
- Liegt die Änderung im CMS, Hosting-Panel oder Server des Kunden, die genauen Einfügewerte liefern und um Veröffentlichung bitten, sofern kein schriftlich vereinbarter Zugang besteht.
- Sobald der Kunde die geänderten URLs sendet, einen neuen Schnappschuss der geänderten Seiten und nach Möglichkeit aller Seiten aufnehmen. `run.mjs` erneut in `work/acme-2026-12-16/out-recheck` laufen lassen.
- `report-before.json`, `out-recheck/report.json` und `fix-checklist.md` vergleichen. Vorher-/Nachher-Wert, verbesserte Prüfungen und offene Punkte festhalten.
- Eine Korrekturrunde ist enthalten. Wünscht der Kunde mehr als vereinbart, ein separates Zusatzpaket anbieten oder absagen.

## 7. Liefern und abschließen

- Die Übergabenachricht aus `REPLIES.en.md` oder `REPLIES.de.md` als Antwort im selben Plattform-Chat oder E-Mail-Verlauf senden.
- Die sieben Lieferdateien anhängen (`report.pdf`, `report.md`, `report.json`, `llms.txt`, `robots-lines.txt`, `fix-checklist.md` und die Übergabe in der Sprache des Kunden). Niemals Rankings, Traffic oder KI-Zitate versprechen.
- Klar sagen: `llms.txt` veröffentlichen, `robots-lines.txt` übernehmen, falls dort eine Änderung steht, die Checkliste abarbeiten, dann die geänderten URLs für die enthaltene Nachprüfung senden.
- Nach der Nachprüfung den aktualisierten Bericht mit Vorher-/Nachher-Wert senden und offene Punkte nennen. Höflich abschließen; kein Druck.
- Arbeitsordner und Belege für die eigenen Unterlagen behalten. Rohe Scrapes oder private Daten eines echten Kunden nicht ins öffentliche Repo aufnehmen, außer der Kunde erlaubt es ausdrücklich.
- Möchte der Kunde mehr, die nächste Paketstufe oder ein Zusatzpaket neutral nennen; nicht vor der Lieferung des bezahlten Umfangs nachfassen.

## Zielzeit

- Aufnahme und Schnappschuss: 20–30 Minuten.
- Lauf und Qualitätsprüfung: 10 Minuten.
- Übergabe und Paket der wichtigsten Korrekturen: 60–90 Minuten.
- Lieferung: am selben Tag, sobald die Eingaben vorliegen, deutlich innerhalb der 3-Tage-Frist.
