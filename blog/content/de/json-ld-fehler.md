Die meisten JSON-LD-Fehler sind keine Interpretationsfrage: Die Datei parst nicht, ein Feld hat den falschen Typ, oder eine Pflichtangabe fehlt. Prüfen Sie in dieser Reihenfolge, weil jeder Schritt den nächsten verdeckt. Ein Syntaxfehler macht alle Feldprüfungen wertlos, und ein falscher Typ verhindert, dass ein fehlendes Feld überhaupt auffällt.

## Drei Ebenen, drei Fragen

Ein Prüfwerkzeug beantwortet nicht eine Frage, sondern drei, und die Meldungen vermischen sie oft:

| Ebene | Frage | Typische Meldung |
| --- | --- | --- |
| Syntax | Ist der Block gültiges JSON? | unexpected token, unterminated string |
| Vokabular | Sind Typ und Eigenschaften bekannt? | unknown property, expected type |
| Eignung | Reichen die Angaben für eine Funktion? | missing recommended field |

Ein grüner Haken auf Ebene eins sagt nichts über Ebene drei. Genau daran scheitern die meisten Seiten: Der Block ist gültig, deshalb sieht niemand nach, ob er vollständig ist. Die drei Ebenen gehören deshalb in diese Reihenfolge, und jede Prüfung endet erst, wenn die vorherige grün ist. Wer mit der Eignung anfängt, repariert Felder in einer Datei, die ein Parser gar nicht liest.

## Syntaxfehler

JSON ist strenger als JavaScript. Ein Komma vor der schließenden Klammer, ein einfaches Anführungszeichen oder ein Zeilenumbruch mitten im String beendet den Block, und der Parser ignoriert ihn vollständig. Drei Ursachen kommen in der Praxis am häufigsten vor:

- **Ein Generator hat HTML maskiert.** Statt `"` steht `&quot;` in der Datei, weil der Block durch eine Template-Engine lief.
- **Zwei Blöcke wurden zusammengeführt.** Ein Editor hat zwei `<script>`-Blöcke in einen kopiert, mit zwei `@context`-Zeilen.
- **Ein Wert enthält ein Anführungszeichen.** Ein Zitat im `text`-Feld wird nicht escaped.

Die Prüfung ist ein einziger Aufruf, der die Blöcke aus der Seite zieht und parst. Werkzeuge, die das im Browser tun, gibt es mehrere; wichtig ist, dass sie die Blöcke aus dem ausgelieferten HTML lesen und nicht aus dem Editor.

## Vokabular und Typen

Ist der Block gültiges JSON, prüft die nächste Ebene, ob die Namen existieren. `Article` kennt `headline`, aber nicht `titel`. `Offer` kennt `price`, aber nicht `preis`. Ein deutscher Feldname ist der Klassiker, und er wird oft still ignoriert, weil manche Parser unbekannte Eigenschaften überspringen.

Drei Typfehler sind ebenso häufig:

- **Eine Liste, wo ein Objekt erwartet wird.** `author` darf ein Array sein, `acceptedAnswer` nicht.
- **Eine Zahl als String.** `price` als `"19,99"` ist kein Preis, sondern Text. Erwartet wird `"19.99"` mit Punkt und `priceCurrency`.
- **Eine relative Adresse.** `image` und `url` müssen absolute URLs sein, sonst kann ein Parser sie außerhalb der Seite nicht auflösen.

## Pflichtangaben und Eignung

Die dritte Ebene ist die einzige, bei der es um Wirkung geht. Google unterscheidet bei jedem Typ zwischen erforderlichen und empfohlenen Eigenschaften. Fehlt eine erforderliche, ist die Seite für die Funktion nicht geeignet; fehlt eine empfohlene, bleibt die Eignung bestehen, aber die Darstellung wird schlechter.

Für `Article` gibt es keine erforderlichen Felder, nur empfohlene. Für `Product` ist es anders, und dieser Unterschied erklärt, warum manche Seiten trotz gültigem Block kein Rich Result bekommen: Der Block beschreibt den richtigen Typ, aber ohne die Angaben, die Google für diesen Typ verlangt.

## Ein durchgearbeitetes Beispiel

Ein Shop meldet für ein Produkt einen Preis von `"1.299,00"` und die Verfügbarkeit als `"auf Lager"`. Der Block parst, die Typen stimmen, die Prüfung auf Ebene eins und zwei ist grün. Google kann den Preis trotzdem nicht lesen.

Die Reparatur sind zwei Zeilen:

```json
"offers": {
  "@type": "Offer",
  "price": "1299.00",
  "priceCurrency": "EUR",
  "availability": "https://schema.org/InStock"
}
```

Der Preis bekommt einen Punkt als Dezimaltrennzeichen und keine Tausendertrennung. Die Verfügbarkeit wird nicht als deutscher Text geschrieben, sondern als schema.org-Adresse aus der Liste der zulässigen Werte. Danach ist der Block nicht nur gültig, sondern lesbar.

## So prüfen Sie es mit dem JSON-LD-Checker

1. Bauen Sie den Block zuerst im [JSON-LD-Generator](https://tools.codered-engine.workers.dev/de/json-ld-generator). Er prüft die Struktur beim Tippen und zeigt, welche Felder für den gewählten Typ vorgesehen sind.
2. Öffnen Sie danach den [JSON-LD-Checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker) und tragen Sie die URL der Seite ein, nicht den Code aus dem Editor. Nur so prüfen Sie, was tatsächlich ausgeliefert wird.
3. Lesen Sie zuerst, ob der Block geparst wurde. Steht dort ein Syntaxfehler, beheben Sie nur diesen und prüfen erneut.
4. Gehen Sie danach die Felder durch. Notieren Sie sich jede Meldung mit ihrem Feldnamen; die Reihenfolge der Korrektur ist die Reihenfolge der Meldungen.
5. Prüfen Sie eine zweite Seite aus demselben Template. Ein Fehler in der Vorlage betrifft alle Seiten, und ein einzelner Fix behebt ihn dann überall.
6. Wiederholen Sie die Prüfung nach jedem Plugin- oder Theme-Update. Dort verschwinden Blöcke am häufigsten, und niemand merkt es, weil die Seite weiter aussieht wie vorher.

Der Checker ist kostenlos und braucht kein Konto. Für eine zweite Seite aus demselben Template öffnen Sie ihn einfach erneut; ein Fehler in der Vorlage betrifft alle Seiten dieses Templates. Für einen Lauf über die ganze Website bewertet [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) strukturierte Daten als eine seiner 11 Prüfungen, für 30 USD pro 1.000 Seiten. Wie ein vollständiger Block aussieht, steht in [Article-Schema als JSON-LD](/de/article-schema-beispiel/) und [FAQPage-Schema als JSON-LD](/de/faq-schema-beispiel/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Warum meldet Google keinen Fehler, obwohl der Block falsch ist?

Weil Google nur prüft, was für seine Funktionen nötig ist. Ein Feld, das Google nicht nutzt, darf fehlen oder falsch typisiert sein, ohne dass die Search Console etwas meldet. Für andere Systeme, die den Block lesen, ist es trotzdem ein Fehler.

### Zählt ein deutscher Feldname als Fehler?

Ja, auch wenn die Seite weiter funktioniert. schema.org-Eigenschaften sind englisch, ein deutscher Name ist eine unbekannte Eigenschaft. Manche Parser ignorieren sie, andere brechen die Prüfung ab.

### Muss ich das Markup nach einem Relaunch neu einbauen?

Prüfen Sie es. Beim Theme-Wechsel gehen häufig alle Blöcke verloren, die im Template standen. Ein Abruf der Seite mit einem Prüfwerkzeug zeigt in Sekunden, ob noch Markup ankommt.
