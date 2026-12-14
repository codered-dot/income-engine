Ein FAQPage-Block ist ein einzelnes `<script type="application/ld+json">` mit einer Liste aus Frage und Antwort. Google zeigt dafür seit dem 7. Mai 2026 keine aufklappbaren Snippets mehr, das Markup bleibt aber gültig und sagt Maschinen, welche Textstelle welche Frage beantwortet. Einbauen lohnt es sich, wenn der FAQ-Abschnitt ohnehin auf der Seite steht – nicht als Taktik für Sterne in der Suche.

## Was das Markup 2026 noch leistet

Google hat das Rich Result für FAQ am 7. Mai 2026 abgeschaltet, die zugehörige Dokumentation im Juni 2026 entfernt und den Typ aus dem Test für Rich-Suchergebnisse genommen. Was bleibt, ist die Aussage aus Googles Richtlinien: Strukturierte Daten, die Google nicht für eine Funktion nutzt, verursachen keine Probleme. Man verliert also nichts, wenn der Block schon da ist.

Der Nutzen liegt an einer anderen Stelle. `FAQPage` ist weiter ein Typ der schema.org-Vokabeln, und Google zählt ihn zu den am häufigsten verwendeten Typen. Ein Parser, der eine Seite für eine Antwort zusammenfasst, findet damit Frage und Antwort als Paar, statt sie aus Überschriften und Absätzen zu raten. Ob ein Assistent das nutzt, sagt kein Anbieter zu. Dass die Paare eindeutig sind, ist trotzdem ein Vorteil gegenüber einer Seite, auf der Fragen nur als fett gesetzte Zeilen vorkommen.

## Das vollständige Beispiel

Der Block gehört in den `<head>` oder ans Ende des `<body>`. Er beschreibt genau die Fragen, die auf der Seite sichtbar sind:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": "https://beispiel.de/preise/#faq",
  "mainEntity": [
    {
      "@type": "Question",
      "name": "Was kostet eine Badrenovierung?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "Für ein Bad mit sechs Quadratmetern rechnen wir mit 9.000 bis 14.000 Euro, abhängig von Leitungen und Fliesen."
      }
    },
    {
      "@type": "Question",
      "name": "Wie lange dauert die Renovierung?",
      "acceptedAnswer": {
        "@type": "Answer",
        "text": "In der Regel drei bis vier Wochen. Bei einer reinen Fliesenerneuerung sind es sieben bis zehn Werktage."
      }
    }
  ]
}
</script>
```

Drei Dinge sind daran wichtig. `mainEntity` ist eine Liste, auch bei einer einzigen Frage. Jede Frage hat genau ein `acceptedAnswer`-Objekt, keine Liste. Und `@id` macht den Block adressierbar, damit ein zweiter Block auf derselben Seite ihn referenzieren kann, statt eine zweite FAQPage zu erzeugen.

## Die vier Regeln, an denen Prüfungen scheitern

1. **Der Text muss auf der Seite stehen.** Google verlangt, dass die ausgezeichneten Angaben für Besucher sichtbar sind. Eine Frage im Markup, die im HTML fehlt, ist ein Regelverstoß, kein Trick.
2. **FAQPage oder QAPage, nicht beides.** `FAQPage` beschreibt eine Seite, auf der der Betreiber Fragen und Antworten geschrieben hat. Hat eine Frage mehrere Antworten von Nutzern, ist es `QAPage`.
3. **Eine FAQPage pro Seite.** Zwei Blöcke mit demselben Typ erzeugen zwei Entitäten für dieselbe Adresse. Legen Sie einen Block an und hängen Sie weitere Fragen in `mainEntity`.
4. **Die Feldnamen sind englisch.** `frage`, `antwort` oder `hauptteil` sind keine schema.org-Eigenschaften. Ein Prüfwerkzeug meldet sie als unbekannt, manche Parser ignorieren sie still.

## Ein Beispiel mit vier typischen Fehlern

Die Meldungen der Prüfwerkzeuge klingen technisch, die Ursachen sind es selten:

| Fehler | Meldung | Korrektur |
| --- | --- | --- |
| `acceptedAnswer` als Liste | erwarteter Typ `Answer` | ein Objekt statt eines Arrays |
| Frage fehlt im sichtbaren Text | Markup ohne Entsprechung | Abschnitt anlegen oder Frage entfernen |
| Zwei FAQPage-Blöcke | doppelte Entität | einen Block, weitere Fragen in `mainEntity` |
| Deutsches Feld `frage` | unbekannte Eigenschaft | englische schema.org-Namen verwenden |

Der zweite Fall ist der häufigste und der einzige, der Folgen hat. Alles andere ist ein Fehler in der Datei, den ein Parser reparieren oder ignorieren kann. Eine Frage, die nur im Markup existiert, beschreibt eine Seite, die es nicht gibt.

## Ein durchgearbeitetes Beispiel

Eine Beratungsseite hat einen FAQ-Abschnitt mit sechs Fragen, der Block enthält aber nur vier. Zwei Fragen wurden beim Relaunch aus dem Text gestrichen und im JSON-LD vergessen. Die Prüfung meldet keinen Syntaxfehler, weil der Block gültig ist. Erst der Abgleich von Hand zeigt die Lücke.

Die Reparatur ist eine Entscheidung pro Frage: Zurück in den Text oder aus dem Markup entfernen. Danach prüfen Sie die Seite mit einem Werkzeug, das den sichtbaren Text mit dem Markup vergleicht, und tragen `@id` mit der kanonischen Adresse nach. Beim nächsten Relaunch gehört der Block in dieselbe Vorlage wie der Text, damit beide nicht wieder auseinanderlaufen.

## So prüfen Sie es mit dem JSON-LD-Checker

1. Öffnen Sie den kostenlosen [JSON-LD-Generator](https://tools.codered-engine.workers.dev/de/json-ld-generator) und bauen Sie den Block aus Ihren Fragen. Er prüft die Struktur schon beim Tippen.
2. Kopieren Sie das Ergebnis in Ihre Vorlage, nicht in eine einzelne Seite. Ein Block pro Template deckt alle Seiten ab, die dieses Template nutzen.
3. Prüfen Sie eine Seite mit dem kostenlosen [JSON-LD-Checker](https://freetools.codered-engine.workers.dev/tools/json-ld-checker). Er liest den Block, wie ein Parser ihn liest, und meldet fehlende Felder und falsche Typen.
4. Vergleichen Sie die Zahl der Fragen im Markup mit der Zahl auf der Seite. Weichen sie ab, entscheiden Sie pro Frage, wo sie fehlt.
5. Wiederholen Sie die Prüfung nach jedem Theme-Update. Genau dabei gehen solche Blöcke verloren.

Beide Werkzeuge sind kostenlos und brauchen kein Konto. Für den Grundaufbau genügt der Generator. Soll die Prüfung in einem größeren Lauf stecken, bewertet [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) strukturierte Daten als eine seiner 11 Prüfungen, für 30 USD pro 1.000 Seiten. Wie `Article` und `FAQPage` zusammenspielen, steht in [Strukturierte Daten mit JSON-LD](/de/strukturierte-daten-json-ld/), und was die Meldungen im Einzelnen bedeuten, in [JSON-LD-Fehler lesen und beheben](/de/json-ld-fehler/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Bringt FAQPage noch Sterne oder aufklappbare Fragen?

Nein. Google hat das Rich Result am 7. Mai 2026 abgeschaltet. Das Markup bleibt gültig, erzeugt aber keine Darstellung in der Suche, und Google hat keine Funktion angekündigt, die es wieder einführt.

### Soll ich das Markup dann entfernen?

Nicht nötig. Es schadet laut Google nicht, und andere Suchmaschinen und Werkzeuge lesen es weiter. Entfernen Sie es nur, wenn der Text und das Markup auseinanderlaufen und die Pflege mehr kostet als der Nutzen.

### Gehört FAQPage auf jede Seite mit Fragen?

Nur auf Seiten, deren Hauptinhalt ein FAQ ist oder die einen eigenen FAQ-Abschnitt haben. Ein einzelnes Frage-Antwort-Paar in einem Blogbeitrag reicht für einen eigenen Block nicht aus; dort passt `Article` besser.
