Barrierefreiheit bedeutet, dass Menschen mit Tastatur, Screenreader oder eingeschränktem Sehvermögen eine Seite nutzen können. Die Grundlagen sind wenige Regeln: klare Überschriften, sichtbarer Fokus, echte Beschriftungen und ausreichender Kontrast. Diese Regeln helfen fast immer auch einem Parser, weil sie zu sauberem HTML zwingen.

## Überschriften und Landmarks

Eine Überschriftenhierarchie ist die Landkarte der Seite. Sie beginnt mit genau einer `h1` und geht ohne Sprünge weiter: `h2` für Abschnitte, `h3` für Unterabschnitte. Ein `h4` nach einer `h1` ist ein Bruch, auch wenn es optisch passt.

Prüfen Sie drei Dinge:

- **Eine `h1` pro Seite.** Mehrere `h1` verwirren die Zuordnung, besonders wenn sie aus einem Template stammen.
- **Keine Überschrift als Gestaltung.** Wer eine Zeile nur größer machen will, nimmt CSS. Eine `h3` ohne Inhalt darunter ist ein leeres Versprechen.
- **Landmarks.** `<header>`, `<nav>`, `<main>`, `<footer>` und `<aside>` geben der Seite eine Struktur. Der Hauptinhalt gehört in `<main>`, und diese Region darf nur einmal vorkommen.

Ein Sprunglink am Anfang der Seite hilft Tastaturnutzern, die Navigation zu überspringen. Er ist unsichtbar, bis er den Fokus bekommt, und dann sichtbar. Das ist eine kleine Änderung mit großer Wirkung.

## Tastatur und Fokus

Jede Funktion muss ohne Maus erreichbar sein. Der Test ist einfach: Klicken Sie in die Adresszeile, drücken Sie `Tab` und arbeiten Sie sich durch die Seite.

Achten Sie auf:

- **Sichtbaren Fokus.** Ein `outline: none` ohne Ersatz macht die Seite für Tastaturnutzer unbenutzbar. WCAG 2.2 fordert einen sichtbaren Fokusindikator.
- **Reihenfolge.** Der Fokus folgt der visuellen Reihenfolge. Ein `tabindex` größer als null stört diese Ordnung und ist fast immer ein Fehler.
- **Fallen.** Ein Dialog muss den Fokus halten und mit `Escape` schließen. Danach kehrt der Fokus zum auslösenden Element zurück.
- **Echte Elemente.** Ein `div` mit `onclick` ist kein Button. `<button>` bringt Tastaturverhalten und Rolle mit; ein Link `<a href>` wird mit `Enter` ausgelöst.

Wenn ein Menü nur mit der Maus funktioniert, ist es für einen Teil der Nutzer nicht vorhanden. Das gilt auch für Karussells und Tabs, die ohne Tastatur nicht bedienbar sind.

## Kontrast und Textgröße

Kontrast ist messbar. WCAG 2.2 nennt für normalen Text ein Verhältnis von mindestens 4,5 zu 1, für großen Text mindestens 3 zu 1. Großer Text bedeutet etwa 24 Pixel oder 18,66 Pixel fett. Für Bedienelemente und grafische Symbole gilt ebenfalls 3 zu 1.

Weitere Punkte:

- **Nicht nur Farbe.** Ein Pflichtfeld, das nur rot markiert ist, ist für einen farbenblinden Nutzer nicht erkennbar. Ein Text oder ein Symbol ergänzt die Farbe.
- **Zoom.** Bei 200 Prozent Zoom darf nichts abgeschnitten werden. Ein Layout, das nur bei einer festen Breite funktioniert, bricht hier.
- **Textabstand.** Nutzer können Zeilenhöhe und Abstände erhöhen. Wenn dadurch Inhalte überlappen, ist das ein Fehler.
- **Bilder mit Text.** Text in einem Bild lässt sich nicht vergrößern und nicht vorlesen. Echter Text ist immer die bessere Wahl.

Ein Kontrastprüfer zeigt die Werte für Vordergrund und Hintergrund. Prüfen Sie auch den Zustand bei Hover und Fokus, nicht nur den Ruhezustand.

Zwei moderne Fälle kommen oft hinzu. Erstens der dunkle Modus: Wer die Farben nur für helle Hintergründe prüft, bekommt im dunklen Modus unlesbare Texte. Zweitens der erzwungene Farbmodus (`forced-colors`), den manche Nutzer im Betriebssystem aktivieren. Hier ersetzt das System die Farben, und eigene Verläufe oder Symbole können verschwinden. Testen Sie beide Zustände, wenn Ihre Seite sie unterstützt.

## Formulare und Fehlermeldungen

Formulare sind der Ort, an dem Barrierefreiheit am häufigsten scheitert. Vier Regeln decken das Wichtigste ab:

1. **Jedes Feld hat ein Label.** `<label for="email">` mit passender `id` am Eingabefeld. Ein Platzhalter ist kein Label, weil er beim Tippen verschwindet.
2. **Fehler sind Text.** Eine Meldung nennt das Feld und das Problem: „E-Mail-Adresse fehlt das @-Zeichen.“ Ein rotes Feld ohne Text reicht nicht.
3. **Fehler sind verknüpft.** `aria-describedby` verbindet die Meldung mit dem Feld, `aria-invalid="true"` markiert den Zustand. Ein Screenreader liest beides vor.
4. **Die Reihenfolge stimmt.** Die Fehlerzusammenfassung steht am Anfang des Formulars und verlinkt auf die betroffenen Felder. Wer das Formular abschickt, hört zuerst, was zu tun ist.

Autovervollständigung mit `autocomplete` spart allen Nutzern Zeit und ist für viele eine echte Erleichterung. Ein Feld für die E-Mail-Adresse sollte `autocomplete="email"` tragen, ein Passwortfeld die passenden Werte für neues oder aktuelles Passwort.

## Prüfen: Werkzeuge und Grenzen

Automatische Prüfungen finden Strukturfehler, fehlende Labels und schwache Kontraste. Sie finden nicht, ob eine Fehlermeldung verständlich ist oder ob die Reihenfolge im Dialog Sinn ergibt. Ein Werkzeug ersetzt keinen Durchgang mit Tastatur und Screenreader.

Ein kurzer Prüfplan:

- Zwei Seiten mit `Tab` durchlaufen und jede Funktion auslösen.
- Auf 200 Prozent zoomen und prüfen, ob Inhalte erreichbar bleiben.
- Ein Formular mit einem Fehler abschicken und die Meldung anhören.
- Einen automatischen Lauf starten und die Treffer einzeln bewerten.

Prüfen Sie abschließend den ersten Bildschirm mit einem Cookie- oder Zustimmungsbanner. Wenn es den Fokus einfängt und keinen sichtbaren Schließen-Knopf mit Tastatur bietet, ist die Seite für einen Teil der Nutzer gesperrt, bevor der Inhalt beginnt.

Die technische Seite hat eine Grenze: Eine Seite, die nicht erreichbar ist, kann auch nicht barrierefrei sein. Wie Sie Ausfälle bemerken, steht in [Uptime überwachen: Intervalle, Standorte, Schwellen](/de/uptime-ueberwachen/). Und weil Header das Verhalten im Browser mitbestimmen, lohnt ein Blick auf [Security-Header setzen, ohne die Seite zu brechen](/de/security-header-setzen/).

## So prüfen Sie es mit Site Health Audit

1. Öffnen Sie die Seite [Site Health Audit](https://actorlanding.codered-engine.workers.dev/de/site-health-audit).
2. Geben Sie die URL einer Seite ein, die Sie zuerst prüfen wollen.
3. Lesen Sie die Zeile für diese Seite: Statuscode, Anzahl der H1, fehlender Alternativtext und defekte interne Links.
4. Korrigieren Sie zuerst fehlende Alternativtexte und eine zweite H1.
5. Prüfen Sie danach die Tastaturführung von Hand.
6. Wiederholen Sie den Lauf für jeden Seitentyp und vergleichen Sie die Zahlen pro URL.

Der Bericht nennt die Seite und die Zahl. Beides zusammen reicht, um die Stelle im Template zu finden.

## FAQ

### Reicht ein automatischer Test für Barrierefreiheit?

Nein. Automatische Tests finden einen Teil der Probleme, vor allem Struktur und Kontrast. Verständliche Fehlermeldungen, sinnvolle Reihenfolgen und bedienbare Dialoge brauchen einen manuellen Test.

### Muss jede Seite einen Sprunglink haben?

Sinnvoll ist er auf jeder Seite mit einer umfangreichen Navigation. Bei einer Seite ohne Menü bringt er wenig. Der Aufwand ist gering, und er stört niemanden, der ihn nicht braucht.

### Wie prüfe ich Kontrast ohne spezielles Werkzeug?

Mit den Entwicklerwerkzeugen des Browsers: Farbe auswählen, Kontrastwert anzeigen lassen. Für schnelle Prüfungen reicht ein Online-Rechner mit Vordergrund- und Hintergrundfarbe. Wichtig ist, den tatsächlichen Hintergrund zu messen, nicht den Wert aus dem Stylesheet.
