Strukturierte Daten mit JSON-LD geben einem Parser typisierte Fakten: Wer die Seite veröffentlicht, worum es geht, wann sie aktualisiert wurde und wie sie in der Navigation liegt. Das hilft Suchmaschinen und KI-Clients, weil diese Werte nicht aus Fließtext geraten werden müssen. Entscheidend ist, dass jeder Wert zur sichtbaren Seite passt.

## Warum JSON-LD statt Mikrodaten

Schema.org lässt drei Formate zu: JSON-LD, Mikrodaten und RDFa. Für die meisten Websites ist JSON-LD die beste Wahl:

- **Getrennt vom Markup.** Der Block steht in einem `<script type="application/ld+json">` und verändert das Layout nicht.
- **Leicht zu prüfen.** Ein JSON-Objekt lässt sich parsen, versionieren und in Tests vergleichen.
- **Leicht zu erzeugen.** Templates und CMS können den Block aus denselben Feldern bauen, die auch den sichtbaren Inhalt füllen.
- **Mehrere Typen möglich.** Ein `@graph` fasst Article, BreadcrumbList und Organization in einem Block zusammen.

Mikrodaten im HTML funktionieren ebenfalls, sind aber schwerer zu pflegen, weil Attribute über das ganze Dokument verteilt sind. Ein Tippfehler in einem `itemprop` fällt selten auf.

## Drei Blöcke, die fast jede Seite braucht

Für eine Inhaltsseite reichen meist drei Typen:

1. **`Article` oder `BlogPosting`.** Titel, Beschreibung, Autor, Herausgeber, `datePublished` und `dateModified`. Die beiden Datumsangaben sind Pflicht, wenn Sie wollen, dass ein Client die Aktualität einordnen kann.
2. **`BreadcrumbList`.** Die Position der Seite in der Navigation, mit `position`, `name` und `item`. Der letzte Eintrag ist die aktuelle Seite.
3. **`Organization` oder `WebSite`.** Wer hinter der Seite steht, mit Name, URL und Logo. Dieser Block gehört auf die Startseite und kann von dort referenziert werden.

Ein Minimalbeispiel für einen Artikel:

```json
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "Strukturierte Daten richtig einsetzen",
  "description": "Was JSON-LD leistet und worauf es ankommt.",
  "datePublished": "2026-12-02",
  "dateModified": "2026-12-02",
  "author": { "@type": "Organization", "name": "Example GmbH" },
  "mainEntityOfPage": "https://example.com/artikel/strukturierte-daten"
}
```

Der Block ist klein, aber vollständig genug für die meisten Fälle. Erfinden Sie keine Felder, nur weil sie im Schema stehen.

## Werte müssen zur sichtbaren Seite passen

Der häufigste Fehler ist nicht ein fehlendes Feld, sondern ein Wert, der nicht zur Seite gehört. Ein `author`, der nirgends genannt wird, ein Preis, der nur im JSON-LD steht, oder ein `dateModified`, das bei jedem Build auf das aktuelle Datum gesetzt wird: Alles davon ist ein Widerspruch.

Prüfen Sie deshalb jede Angabe gegen die Seite:

- Steht der Titel im JSON-LD genauso im `<h1>` oder im `<title>`?
- Ist die `description` eine Zusammenfassung des sichtbaren Texts?
- Entspricht `dateModified` dem Datum, das auf der Seite steht?
- Zeigt `mainEntityOfPage` auf die kanonische URL und nicht auf eine Variante mit Parametern?
- Hat das Logo eine echte Bilddatei, die erreichbar ist?

Ein Agent, der zwei widersprüchliche Angaben findet, kann nicht entscheiden, welche richtig ist. Im Zweifel ignoriert er beide.

Ein sauberer Weg ist ein `@graph` mit einer `@id` pro Objekt. Die Seite definiert dann einmal die Organisation und verweist aus dem Article darauf. Das vermeidet doppelte Blöcke und macht die Beziehungen eindeutig. Wichtig bleibt: Jede referenzierte `@id` muss im selben Dokument definiert sein oder auf eine erreichbare Seite zeigen.

## Typische Validierungsfehler

Diese Fehler sehen Sie in fast jedem ersten Bericht:

- **Ungültiges JSON.** Ein Komma zu viel, ein einfaches Anführungszeichen oder ein Zeilenumbruch im String. Der ganze Block wird verworfen.
- **Falscher Typ.** `datePublished` als `02.12.2026` statt als ISO-8601-Datum `2026-12-02`. Maschinen lesen kein deutsches Datumsformat zuverlässig.
- **URL als Objekt statt String.** `mainEntityOfPage` erwartet eine URL oder ein `WebPage`-Objekt, nicht eine Zahl oder ein Array.
- **Fehlende Pflichtfelder.** `headline` und `datePublished` fehlen, oder der Autor ist ein leerer String.
- **Doppelte Blöcke.** Zwei Article-Blöcke für dieselbe Seite, oft aus Template und Plugin. Der Parser sieht zwei Wahrheiten.
- **HTML im Wert.** `<b>` oder `<br>` in `description`. Das ist kein gültiger Text und bricht die Darstellung.

Ein Test mit einem Parser ist besser als eine Sichtprüfung. Der Block muss sich mit `JSON.parse` lesen lassen, und jeder Pflichtwert muss vorhanden sein. Prüfen Sie zusätzlich die Sprache: Ein englischer Titel in einem deutschen Dokument ist kein Fehler, aber ein `inLanguage`, das nicht zur Seite passt, schon.

## Pflege und Prüfung im Alltag

Strukturierte Daten veralten leise. Ein Redakteur ändert den Titel, das Template zieht aber weiter den alten Wert aus dem CMS. Deshalb gehört die Prüfung in den Build:

1. **Block im Template erzeugen.** Kein handgeschriebenes JSON im Content. Die Quelle sind die Felder, die auch die Seite rendert.
2. **Pflichtfelder testen.** Ein Test schlägt fehl, wenn `headline`, `datePublished` oder die kanonische URL fehlt.
3. **JSON parsen.** Ein Test, der `JSON.parse` aufruft, findet Syntaxfehler vor dem Deploy.
4. **Werte vergleichen.** Prüfen Sie, ob Titel und Datum im JSON-LD mit dem sichtbaren Inhalt übereinstimmen.
5. **Nach dem Deploy prüfen.** Ein Live-Test zeigt, was der Server wirklich ausliefert, inklusive Caching.

Wie strukturierte Daten mit den übrigen Signalen zusammenspielen, steht in [Agent Readiness einer Website prüfen](/de/agent-readiness-pruefen/). Wenn Sie die Prüfung automatisieren wollen, zeigt [Audit-API nutzen: Schlüssel, Aufruf, Auswertung](/de/audit-api-nutzen/), wie ein Skript denselben Block wiederholt testet.

## So prüfen Sie es mit dem JSON-LD-Checker

1. Öffnen Sie den kostenlosen [JSON-LD-Checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker).
2. Geben Sie die URL einer Seite mit JSON-LD ein.
3. Starten Sie die Prüfung und lesen Sie, welche Typen gefunden wurden.
4. Prüfen Sie jedes Pflichtfeld und jeden Datumswert gegen die sichtbare Seite.
5. Korrigieren Sie den Template-Code, nicht nur die eine Seite.
6. Wiederholen Sie die Prüfung für jeden Seitentyp: Startseite, Artikel, Produkt, Kontakt.

Der Checker zeigt Syntax und fehlende Felder. Die inhaltliche Frage, ob ein Wert stimmt, bleibt bei Ihnen.

## FAQ

### Brauche ich strukturierte Daten, wenn die Seite schon klaren Text hat?

Sie sind kein Ersatz für klaren Text, aber eine Ergänzung. Ein Parser kann typisierte Werte wie Datum und Autor schneller und sicherer lesen als aus Fließtext. Für Seiten ohne eigene Daten lohnt sich der Aufwand oft nicht.

### Welche Typen sollte eine kleine Website mindestens haben?

`Organization` auf der Startseite und `Article` auf jeder Inhaltsseite. Eine `BreadcrumbList` ist sinnvoll, sobald es eine sichtbare Navigation mit mehreren Ebenen gibt. Mehr ist nicht automatisch besser.

### Zählt JSON-LD für die Sichtbarkeit bei KI-Antworten?

Es gibt keine Garantie. Strukturierte Daten machen eine Seite leichter einzuordnen und erhöhen die Chance, dass ein Client die Angaben übernimmt. Sie ersetzen weder guten Inhalt noch Erreichbarkeit.
