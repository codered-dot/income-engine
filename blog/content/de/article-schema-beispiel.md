Ein `Article`-Block beschreibt eine redaktionelle Seite: wer sie geschrieben hat, wann sie erschien, worum es geht und welches Bild sie vertritt. Pflichtfelder hat der Typ nicht, und genau deshalb scheitern viele Blöcke an denselben drei Stellen: am Datum, am Herausgeber und an der Adresse. Ein vollständiger Block mit acht Feldern deckt alles ab, was Google und andere Systeme aus der Seite lesen.

## Was aus dem Block gelesen wird

Google beschreibt den Nutzen von Article-Markup in seiner Dokumentation zu strukturierten Daten: bessere Titel, Bilder und Datumsangaben in den Suchergebnissen. Mehr sagt Google nicht zu, und das ist wichtig für die Erwartung. Der Block sortiert keine Rankings, er liefert Angaben, die sonst aus dem HTML geraten werden müssten.

Für KI-Systeme zählt vor allem die Zeit. Eine Seite, die eine Preisangabe, eine Öffnungszeit oder eine Regel erklärt, ist nur brauchbar, wenn das Datum der letzten Änderung stimmt. Ein `dateModified`, das bei jedem Deployment hochgezählt wird, zerstört genau diese Angabe. Die Auswertung einer einzelnen Seite ist damit auch eine Prüfung der Redaktion, nicht nur des Markups.

## Der vollständige Block

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "BlogPosting",
  "@id": "https://beispiel.de/preise-2027/#article",
  "headline": "Was eine Badrenovierung 2027 kostet",
  "description": "Preisrahmen je Badezimmergröße, was die Positionen enthalten und welche Posten häufig fehlen.",
  "datePublished": "2026-11-04T09:00:00+01:00",
  "dateModified": "2026-12-02T11:30:00+01:00",
  "inLanguage": "de",
  "author": { "@type": "Organization", "name": "Beispiel GmbH", "url": "https://beispiel.de/" },
  "publisher": { "@type": "Organization", "name": "Beispiel GmbH", "url": "https://beispiel.de/" },
  "image": "https://beispiel.de/bilder/bad-2027.jpg",
  "mainEntityOfPage": { "@type": "WebPage", "@id": "https://beispiel.de/preise-2027/" },
  "articleSection": "Preise"
}
</script>
```

`BlogPosting` ist eine Unterart von `Article` und trifft Blogbeiträge genauer. Google empfiehlt, den genauesten passenden Typ zu wählen: `NewsArticle` für Nachrichten, `Article` für alles andere Redaktionelle.

## Feld für Feld

| Feld | Nötig | Inhalt | Häufiger Fehler |
| --- | --- | --- | --- |
| `headline` | empfohlen | Überschrift der Seite, unter 110 Zeichen | weicht von der H1 ab |
| `datePublished` | empfohlen | erster Erscheinungszeitpunkt mit Zeitzone | Datum des Relaunches statt des Originals |
| `dateModified` | empfohlen | letzte inhaltliche Änderung | bei jedem Deployment neu gesetzt |
| `author` | empfohlen | Person oder Organisation | Name ohne `@type` |
| `publisher` | empfohlen | Herausgeber mit Name und URL | leerer String |
| `image` | empfohlen | absolute URL, mindestens 1200 Pixel breit | relativer Pfad |
| `mainEntityOfPage` | empfohlen | kanonische Adresse der Seite | Adresse mit Parameter |
| `articleSection` | optional | Rubrik, wie sie auf der Seite steht | erfundene Rubrik |

Eine Auswertung von schema.biz im November 2026 fand auf den geprüften Seiten mit Article-Markup in 45,8 Prozent der Fälle mindestens eine fehlende empfohlene Eigenschaft. Das ist kein Randproblem, sondern der Normalfall: Der Block wurde einmal eingebaut und danach nie wieder gegen die Seite gehalten.

## Die zwei Datumsangaben

`datePublished` und `dateModified` sind keine Metadaten für Suchmaschinen, sondern Aussagen über die Seite. Ein `dateModified`, das nur den letzten Deploy abbildet, sagt einem System, dass sich der Inhalt geändert hat, obwohl nur das Theme aktualisiert wurde. Die Folge ist nicht direkt eine Abstrafung, aber die Angabe ist wertlos, und sie widerspricht dem sichtbaren Datum auf der Seite.

ISO 8601 mit Zeitzone ist das Format, das Parser erwarten: `2026-12-02T11:30:00+01:00`. Ein Datum ohne Uhrzeit wird von vielen Werkzeugen akzeptiert, ist aber ungenauer als nötig. Ein Datum in der Zukunft ist ein Fehler, den Prüfungen melden.

## Ein durchgearbeitetes Beispiel

Ein häufiger Fall beim Umzug einer Website: Der Import setzt `datePublished` auf das Umzugsdatum, weil das alte Feld im Quellsystem fehlte. Auf allen Beiträgen steht damit dasselbe Erscheinungsdatum, und die ältesten Texte wirken neuer als sie sind.

Die Reparatur: Das Originaldatum stand noch im sichtbaren Text und in der Sitemap-Historie. Es wurde in das Feld `datePublished` zurückgetragen, `dateModified` blieb auf dem Datum der letzten inhaltlichen Änderung, und für die Zukunft setzt das CMS das Feld nur noch, wenn ein Redakteur den Text speichert. Die Prüfung danach ist ein Vergleich der beiden Daten im Block mit den Daten unter der Überschrift.

## So prüfen Sie es mit dem JSON-LD-Generator

1. Öffnen Sie den [JSON-LD-Generator](https://tools.codered-engine.workers.dev/de/json-ld-generator). Er ist kostenlos und braucht kein Konto.
2. Wählen Sie `Article` oder `BlogPosting` und tragen Sie die Felder aus der Tabelle ein. Nehmen Sie die Werte aus der Seite, nicht aus dem Kopf.
3. Kopieren Sie den Block in die Vorlage der Seite, damit alle Beiträge ihn bekommen.
4. Prüfen Sie eine ältere Seite und eine neue. Weichen die Daten vom sichtbaren Text ab, liegt der Fehler im CMS und nicht im Markup.
5. Wiederholen Sie die Prüfung nach jedem Import und nach jedem Theme-Wechsel.

Für eine Prüfung der ausgelieferten Seite, inklusive fehlender Felder und falscher Datumsformate, gibt es den kostenlosen [JSON-LD-Checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker). Für eine Punktzahl über die ganze Website liest [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) strukturierte Daten als eine seiner 11 Prüfungen, für 30 USD pro 1.000 Seiten. Wie `Article`, `FAQPage` und `BreadcrumbList` zusammenspielen, steht in [Strukturierte Daten mit JSON-LD](/de/strukturierte-daten-json-ld/). Ein fertiges Beispiel für den zweiten Typ steht in [FAQPage-Schema als JSON-LD](/de/faq-schema-beispiel/). Und wenn ein Prüfwerkzeug einen Fehler meldet, dessen Text Sie nicht einordnen können, hilft [JSON-LD-Fehler lesen und beheben](/de/json-ld-fehler/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Ist Article-Markup Pflicht für Rich Results?

Google nennt für Article keine Pflichtfelder, nur empfohlene. Ohne die empfohlenen Angaben ist der Block aber so unvollständig, dass Google ihn kaum für die Darstellung nutzen kann. Füllen Sie mindestens Überschrift, beide Daten, Autor, Herausgeber und Bild aus.

### Zählt der Block als Beweis für die Autorschaft?

Nein. Er wiederholt, was auf der Seite steht. Fehlt eine Autorenzeile im sichtbaren Text, bleibt die Angabe im Markup eine Behauptung ohne Entsprechung, und Google verlangt, dass ausgezeichnete Angaben sichtbar sind.

### Was gehört in `publisher` bei einem Einzelunternehmen?

Dieselbe Organisation wie im Impressum, mit Name und URL der Website. Ein Personenname gehört in `author`, nicht in `publisher`. Beide Felder dürfen auf dieselbe Organisation zeigen.
