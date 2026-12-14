Eine Website wird für KI-Agenten lesbar, wenn der Abruf erlaubt ist, der Inhalt ohne JavaScript im HTML steht und die Aussagen belegbar sind. Diese drei Ebenen bauen aufeinander auf; wer unten anfängt, verschwendet Arbeit.

## Drei Ebenen: Abruf, Auswertung, Vertrauen

Ein Agent ist kein Browser. Er ruft eine Adresse ab, liest die Antwort und entnimmt ihr Text, Struktur und Hinweise. Jede Ebene kann einzeln scheitern, und jede hat eine eigene Prüfung.

| Ebene | Was Agenten brauchen | Wie prüfen |
| --- | --- | --- |
| Abruf | `200`, erlaubter Bot, keine Challenge | `curl` mit Bot-User-Agent |
| Auswertung | Text im HTML, klare Überschriften, echte Links | HTML ohne Browser lesen |
| Vertrauen | Datum, Herausgeber, konsistente Angaben | sichtbare Fakten mit JSON-LD vergleichen |

Die Reihenfolge ist wichtig. Ein `Article`-Block hilft nichts, wenn der Bot `403` bekommt. Ein schneller Server hilft nichts, wenn der Text nur im Browser entsteht.

## Ebene 1: Abruf erlauben

Prüfen Sie zuerst, was ein Bot überhaupt zu sehen bekommt. Ein Aufruf mit dem User-Agent des Agenten zeigt Status und Kopfzeilen:

```bash
curl -sSI -A "OAI-SearchBot/1.0" https://example.com/preise | head -n 12
curl -sSI -A "ClaudeBot/1.0" https://example.com/preise | head -n 12
```

Antwortet der Server mit `200`, ist der Weg frei. Bei `403`, `429` oder `503` liegt das Problem vor dem Inhalt. Typische Ursachen sind eine Regel in `robots.txt`, eine WAF-Regel gegen Clients ohne Browserkennung und ein Ratenlimit, das bei mehreren Anfragen greift.

Prüfen Sie die Datei am Wurzelverzeichnis, nicht eine Kopie im Repository. Ein `Disallow: /` in der Gruppe `*` gilt für alle Bots, auch für die, die nicht ausdrücklich genannt sind. Wenn Sie bestimmte Agenten erlauben und andere sperren wollen, brauchen Sie je Agent eine eigene Gruppe mit `Allow` oder `Disallow`. Ein Kommentar in der Datei ist keine Regel.

Prüfen Sie auch die Kette der Weiterleitungen. Eine Seite, die über drei `301` erreichbar ist, kostet den Bot drei Anfragen und liefert am Ende vielleicht eine andere Adresse als die im canonical. Rufen Sie die endgültige URL auf und tragen Sie diese in Sitemap und Links ein.

## Ebene 2: Auswertbaren Inhalt liefern

Der zweite Test ist ein Abruf ohne Browser. Der Befehl sucht einen Satz, der auf der Seite sichtbar sein muss:

```bash
curl -s -A "OAI-SearchBot/1.0" https://example.com/preise | grep -o "Grundpreis[^<]*" | head -n 3
```

Bleibt die Ausgabe leer, steht der Text nicht im ausgelieferten HTML. Dann nützt die schönste Seite im Browser nichts. Die Ursachen sind meist dieselben:

- **Client-Rendering.** Ein Framework liefert ein leeres Gerüst, und ein Skript füllt es. Server-Rendering, statische Generierung oder eine Vorlage mit Kerninhalt lösen das.
- **Text in Bildern.** Eine Preisliste als Grafik ist für einen Parser nicht vorhanden. Schreiben Sie die Werte als Tabelle in HTML und behalten Sie das Bild als Ergänzung.
- **Inhalt hinter Interaktion.** Ein Akkordeon, das seinen Text erst beim Klick einfügt, liefert dem Bot nichts. Der Text gehört ins Markup, das Auf- und Zuklappen ist reine Darstellung.
- **Ein Wust aus Navigation.** Wenn der Hauptinhalt nach hundert Menüpunkten beginnt, wird die Auswertung unzuverlässig. Ein `<main>`-Element mit klarer Reihenfolge hilft Mensch und Maschine.

Für die Struktur reichen wenige Elemente: eine `h1` pro Seite, `h2` für Abschnitte, Absätze statt Textblöcke in `div`, Listen für Aufzählungen und echte `a`-Elemente für Verweise. Ein Link, der per JavaScript eine Funktion auslöst, ist kein Link. Ein Agent, der die Seite auswertet, kann ihm nicht folgen.

## Ebene 3: Vertrauen schaffen

Lesbar ist nicht dasselbe wie zitierbar. Ein Agent übernimmt eine Aussage, wenn er sie belegen kann. Drei Angaben tragen dazu bei:

1. **Ein Datum.** Wann wurde die Seite zuletzt geprüft? Ein sichtbares Datum und ein passendes `dateModified` im `Article`-Block sagen, wie aktuell die Aussage ist.
2. **Ein Herausgeber.** Ein Name, eine Organisation, eine Adresse der Website. Ein `Organization`-Block mit denselben Werten macht die Angabe maschinenlesbar.
3. **Eine Quelle für Fakten.** Eine Norm, eine Spezifikation, ein Herstellerdokument. „Laut RFC 9116 gehört security.txt in das Wurzelverzeichnis“ ist belegbar; „die beste Lösung auf dem Markt“ nicht.

Wichtig ist die Übereinstimmung. Ein Preis im JSON-LD, der nicht auf der Seite steht, ist ein Fehler und kein Beleg. Eine Beschreibung, die andere Zahlen nennt als die Tabelle, verwirrt jeden Leser, auch den maschinellen. Prüfen Sie deshalb nach jeder Änderung beide Seiten: das sichtbare HTML und das Markup.

## Ein Beispiel: eine Preisseite vorher und nachher

Eine Agentur veröffentlicht drei Pakete. Die Seite zeigt die Preise als Grafik, die Pakete als Reiter und die Leistungen als Fließtext ohne Überschriften. Der Abruf mit `curl` liefert eine Navigation und ein leeres `div`.

Die Reparatur beginnt beim Rendering. Der Server liefert die Pakete als Tabelle aus:

```html
<main>
  <h1>Preise für Website-Audits</h1>
  <p>Stand: 10. Dezember 2026</p>
  <table>
    <thead><tr><th>Paket</th><th>Umfang</th><th>Preis</th></tr></thead>
    <tbody>
      <tr><td>Basis</td><td>Eine Seite, elf Prüfungen</td><td>49 EUR</td></tr>
      <tr><td>Team</td><td>Bis zu 25 Seiten, Bericht</td><td>190 EUR</td></tr>
      <tr><td>Laufend</td><td>Monatliche Prüfung</td><td>79 EUR pro Monat</td></tr>
    </tbody>
  </table>
</main>
```

Danach bekommt die Seite einen `Service`- oder `Product`-Block mit denselben Preisen, ein sichtbares Datum und einen Link auf die Seite mit dem Ablauf. Der `curl`-Test findet die Paketnamen, der Preis steht im HTML, und die Aussage lässt sich belegen. Die Grafik bleibt als Bild erhalten, ist aber nicht mehr die einzige Quelle.

## Was Sie nicht brauchen

Drei Dinge tauchen in Gesprächen über Agenten immer wieder auf und sind selten nötig:

- **Eine eigene Agenten-API.** Wenn die Seite lesbar ist, reicht sie als Quelle. Eine API ist sinnvoll, wenn ein Agent Aktionen ausführen soll, nicht für Text.
- **Eine Liste mit jedem KI-Crawler.** Erlauben oder sperren Sie die Agenten, deren Verhalten Sie kennen. Eine Liste mit fünfzig Namen, die niemand pflegt, ist keine Policy.
- **Ein neues Template.** Meist genügen `main`, Überschriften, echte Links, eine Tabelle und ein JSON-LD-Block im vorhandenen Layout.

## So prüfen Sie es mit dem Agent-Readiness-Checker

1. Öffnen Sie den [Agent-Readiness-Checker](https://tools.codered-engine.workers.dev/de/agent-readiness).
2. Tragen Sie eine URL ein, die für Ihr Angebot wichtig ist: Preise, Leistungen, ein Produkt.
3. Beginnen Sie mit den Befunden zum Abruf. Was blockiert wird, zählt vor allem anderen.
4. Prüfen Sie danach den Text: Stehen die zentralen Sätze im HTML, und gibt es Überschriften?
5. Wiederholen Sie den Lauf nach jeder Korrektur. Ein Vergleich zweier Läufe zeigt, ob der Fix gewirkt hat.

Der Checker braucht kein Konto. Wenn Sie alle elf Prüfungen in einem Bericht wollen, mit Punktzahl und einer nach Aufwand sortierten Liste der Korrekturen, übernimmt das der [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) für 0,03 USD pro Website.

Wenn eine Seite trotz allem in Antworten fehlt, prüfen Sie zuerst [Warum ChatGPT meine Website nicht sieht](/de/chatgpt-sieht-website-nicht/). Ob eine zusätzliche Datei dabei hilft, steht in [Brauche ich eine llms.txt?](/de/llms-txt-brauche-ich/). Und [die Übersicht zur KI-Lesbarkeit](/ai-readiness/) sammelt alle Artikel und Werkzeuge zu diesem Thema.

## FAQ

### Reicht eine schnelle Seite für gute Agenten-Lesbarkeit?

Nein. Ladezeit ist nur eine Voraussetzung. Entscheidend sind der erlaubte Abruf, Text im HTML und belegbare Angaben. Eine Seite kann in Millisekunden antworten und trotzdem für einen Agenten leer sein, weil der Inhalt erst im Browser entsteht.

### Muss ich meine Seite für jeden KI-Crawler einzeln freigeben?

Nein. Ein `Allow: /` für alle Bots deckt die meisten Fälle ab. Einzelne Gruppen brauchen Sie nur, wenn Sie bestimmte Agenten anders behandeln wollen als den Rest, etwa Training sperren und Suche erlauben.

### Ändert sich durch die Arbeit am Ranking bei Google?

Das ist nicht das Ziel und nicht die Zusage. Viele Maßnahmen helfen beiden: klare Überschriften, Text im HTML, echte Links, konsistente strukturierte Daten. Ein Ranking-Effekt lässt sich daraus aber nicht ableiten, und niemand sollte ihn versprechen.
