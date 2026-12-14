Eine Barrierefreiheitsprüfung ist ein Foto. Sie zeigt, wie das Markup am Tag der Prüfung aussah, auf den Seiten, die Sie übergeben haben, mit den Regeln, die der Scanner kannte. Eine Woche später kommt ein Theme-Update, ein Formular wird neu gebaut, ein Plugin lädt ein neues Widget, und das Foto ist veraltet, ohne dass jemand etwas merkt.

Das ist kein Argument gegen die Prüfung. Es ist ein Argument für den zweiten Lauf und dafür, die Differenz zwischen zwei Läufen als das eigentliche Ergebnis zu behandeln.

## Warum eine Prüfung nicht reicht

Barrierefreiheit steckt im gerenderten Markup, und das Markup ändert sich mit jedem Deployment. Eine Template-Änderung entfernt ein Label, ein Design-Token schiebt eine Farbe unter den Kontrastgrenzwert, ein Rich-Text-Block fügt ein Bild ohne Alternativtext ein, und ein neues Drittanbieter-Skript setzt einen Tastatur-Fokus-Falle mitten in den Checkout.

Keine dieser Änderungen bricht die Seite für Menschen mit Maus. Die Seite sieht richtig aus, der Statuscode ist weiter 200, die Analytics zählen weiter. Wer die Seite nicht nutzen kann, ist eine Minderheit, von der Sie oft nichts hören, weil der Rückmeldeweg häufig genau das ist, was kaputtgegangen ist.

Eine einzelne Prüfung hat außerdem ein strukturelles Problem: Sie liefert eine Liste, keine Bezugsgröße. Beim nächsten Lauf kann niemand sagen, welche der 40 Befunde neu sind und welche seit zwei Jahren akzeptiert wurden. Ohne diesen Vergleich startet jede Prüfung bei null, dieselben Fehler werden zweimal behoben, und eine frische Regression wartet.

## Was ein Scanner sieht und was nicht

Ein Scanner liest das gerenderte Dokument und wendet Regeln an. Er ist sehr gut bei dem, was eine Maschine entscheiden kann: ein Bild ohne alt-Attribut, ein Formularfeld ohne zugänglichen Namen, ein Button ohne Text, eine Seite ohne Sprachangabe, eine Überschriftenfolge, die von eins auf drei springt, ein Kontrastverhältnis unter dem Grenzwert, eine doppelte ID.

Er kann nicht entscheiden, ob der Alternativtext gut ist. Ein Scanner akzeptiert `alt="Bild"` und beanstandet daran nichts. Er kann nicht sagen, ob die Fokusreihenfolge der sichtbaren Reihenfolge folgt, ob ein Dialog den Fokus fängt, ob eine Fehlermeldung erklärt, wie das Feld zu korrigieren ist, ob eine Bildunterschrift das Diagramm beschreibt oder ob eine Seite in einfacher Sprache verständlich ist. Dafür braucht es einen Menschen mit Tastatur und idealerweise mit Screenreader.

Die ehrliche Konstruktion hat deshalb zwei Ebenen. Automatische Läufe finden den mechanischen Teil bei jedem Deployment, und dort passieren Regressionen tatsächlich. Eine menschliche Prüfung deckt die Bedeutung auf den wichtigen Seiten ab, in einem langsameren Rhythmus. Keine ersetzt die andere, und die automatische Ebene ist billig genug für deutlich mehr Läufe.

## Was sich zwischen zwei Läufen ändert

Die Änderungen, die zählen, sind alltäglich und wiederholbar.

- **Template- und Theme-Updates.** Eine neue Kopfzeile verliert ihr Landmark, oder ein dekoratives Icon bekommt einen Tab-Stopp.
- **CMS- und Plugin-Updates.** Ein Formular-Builder ändert sein Fehler-Markup, oder der Editor setzt keine alt-Attribute mehr.
- **Designänderungen.** Ein Relaunch macht aus einem Grau ein helleres Grau, und der Kontrast auf sekundären Buttons fällt unter den Grenzwert.
- **Inhaltsänderungen.** Eine Marketingseite wird mit einem Karussell neu gebaut, und das Karussell hat keine Pause.
- **Neue Einbettungen.** Ein Chat-Widget, ein Cookie-Banner oder ein Videoplayer kommt von Dritten mit eigenem Tastaturverhalten.
- **Lokalisierung.** Eine Übersetzung verdoppelt die Länge eines Button-Textes, und das Layout schneidet ihn bei 200 Prozent Zoom ab.

Jede dieser Änderungen ist klein, normal und gut gemeint. Die Regression ist kein Fehler der Prüfung; sie ist der Preis dafür, dass Sie ausliefern.

## Den zweiten Lauf einrichten

Die Mechanik ist mit jedem Scanner machbar, und die Disziplin zählt mehr als das Werkzeug.

1. Legen Sie die URL-Liste fest. Nehmen Sie die Seiten, die Geld tragen, und die Seiten mit Formularen. Behalten Sie dieselbe Liste in jedem Lauf, damit die Zahl der Befunde vergleichbar bleibt.
2. Legen Sie die Regelmenge fest. Wenn der Scanner WCAG-Tags unterstützt, halten Sie die Tags stabil. Ein Wechsel der Regeln zwischen zwei Läufen macht den Vergleich wertlos.
3. Speichern Sie jeden Lauf. Behalten Sie die Rohausgabe, nicht einen Screenshot der Zusammenfassung. Sie brauchen Regel-ID und Element-Selektor, um sauber zu vergleichen.
4. Vergleichen Sie nach Regel und Element. Ein neuer Verstoß ist eine neue Regel auf einem Element, oder dieselbe Regel auf einem Element, das es vorher nicht gab. Eine Zahl, die von 40 auf 42 steigt, mit denselben zwei Regeln, ist Rauschen; ein neuer `label`-Verstoß auf dem Checkout-Button ist eine Regression.
5. Lassen Sie es nach Zeitplan und nach Deployments laufen. Wöchentlich findet langsame Drift; ein Lauf nach einem Release findet die Ursache, solange die Änderung frisch ist.
6. Behalten Sie eine menschliche Prüfung pro Quartal auf den wichtigsten Seiten. Der Scanner sagt Ihnen nie, dass der Alternativtext falsch ist, nur dass er fehlt.

Eine weitere Regel: Ein sauberer Lauf ist kein Nachweis der Konformität. Ein Scanner, der nichts findet, hat nichts gefunden, und das ist eine andere Aussage. Der Unterschied zählt, sobald Sie eine Erklärung zur Barrierefreiheit veröffentlichen.

## So prüfen Sie es mit Site Health Audit

[Site Health Audit](https://actorlanding.codered-engine.workers.dev/de/site-health-audit) ist der live verfügbare Apify-Actor, der die Signale für zugängliches Markup in unserem Angebot trägt. Er liefert eine Zeile pro Seite mit HTTP-Status, Weiterleitungskette, Antwortzeit, Titel, Meta-Beschreibung, Anzahl der H1, fehlendem Alternativtext und defekten internen Links, für 10 US-Dollar pro 1.000 Seiten. Fehlender Alternativtext und die H1-Zahl sind die beiden Werte, die sich nach einer Template-Änderung am häufigsten bewegen, und die, die sich zwischen zwei Läufen zu vergleichen lohnen.

Damit daraus eine Überwachung wird, legen Sie den Actor als Apify-Task auf einen Zeitplan, behalten jedes Dataset und vergleichen die Zahlen für Alternativtext und Überschriften pro URL. Unser eigener Barrierefreiheits-Actor ist noch nicht im Apify-Store; bis dahin ist dies das Werkzeug, das heute läuft, und es sagt offen, wie weit sein Umfang reicht.

Für die Prüfungen, die es nicht abdeckt, meldet der kostenlose [Agent-Readiness-Scan](https://tools.codered-engine.workers.dev/de/scan) semantisches HTML und Extrahierbarkeit, also die strukturelle Hälfte der Barrierefreiheit. Für die inhaltliche Hälfte ist eine Tastaturprüfung pro Quartal sinnvoll, und [Barrierefreiheit: die Grundlagen, die zählen](/de/barrierefreiheit-grundlagen/) erklärt das Markup, das der Scanner liest. Wenn Sie aus demselben Grund Uptime und Änderungen überwachen wollen, beschreibt [Uptime überwachen: Intervalle, Standorte, Schwellen](/de/uptime-ueberwachen/) die andere Hälfte der laufenden Prüfung.

## Häufige Fragen

### Wie oft sollte der automatische Lauf stattfinden?

Wöchentlich bei einer stabilen Seite, und nach jedem Release, das Templates, Formulare oder das Designsystem berührt. Ein täglicher Lauf ist bei 0,01 US-Dollar pro Seite billig und macht aus einer Regression einen Befund am selben Tag. Er hilft aber nur, wenn jemand die Differenz liest.

### Erkennt ein Scanner eine Tastatur-Falle?

Teilweise. Manche Regeln melden fokussierbare Elemente, die versteckt oder nicht erreichbar sind, und manche melden eine Seite, die scrollt, obwohl sie es nicht sollte. Eine echte Falle, bei der der Fokus in ein Widget hineingeht und nicht mehr herauskommt, müssen Sie in der Regel selbst mit der Tab-Taste nachstellen.

### Bedeutet ein sauberer Scan, dass die Seite barrierefrei ist?

Nein. Es bedeutet, dass die Regeln dieses Scans auf diesen Seiten nichts gefunden haben. Qualität des Alternativtextes, Fokusreihenfolge, Fehlerhinweise, einfache Sprache und das Verhalten im Screenreader liegen außerhalb dessen, was eine automatische Regel entscheiden kann. Deshalb gibt es die zwei Ebenen.
