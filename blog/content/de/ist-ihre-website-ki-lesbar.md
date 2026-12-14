Eine Website ist für KI-Agenten lesbar, wenn drei Dinge zusammenpassen: Der Crawler darf die Seite abrufen, er kann aus dem HTML Bedeutung gewinnen, und er kann der Aussage trauen. Jeder dieser Schritte lässt sich prüfen, und jeder scheitert anders als im Browser.

Unser Index prüft mehrere hundert öffentliche Websites mit 11 benannten Prüfungen und vergibt bis zu 100 Punkte. Die Prüfungen sind öffentlich, die Daten sind öffentlich, und die kostenlose Ansicht braucht kein Konto. Dieser Text zeigt, was jede Prüfung ändert und wo Sie Ihre eigene Punktzahl ohne Anmeldung sehen.

## Was ein KI-Crawler mit Ihrer Seite macht

Der Abruf ist unspektakulär und endgültig. Der Crawler fragt eine URL mit seinem eigenen User-Agent ab, aus seinem eigenen Netz, und liest den Statuscode. Ein 403 aus einer Firewall, ein 429 aus einem Rate-Limit oder ein 200 mit leerer Hülle beenden die Geschichte an dieser Stelle. Kein guter Text überlebt eine gesperrte Anfrage.

Die Auswertung ist der Punkt, an dem die meisten Seiten still verlieren. Der Crawler führt Ihre Oberfläche nicht aus. Er bekommt HTML, folgt Links, liest Überschriften und Listen und sucht strukturiertes JSON. Eine Seite, die ihren Produkttext erst per JavaScript nachlädt, kann für Menschen perfekt und für den Parser leer sein.

Das Vertrauen ist der letzte Schritt und der am wenigsten sichtbare. Ein Agent, der einen Preis, eine Öffnungszeit oder eine Regel zitiert, will eine typisierte Aussage, die er prüfen kann: JSON-LD, das zur sichtbaren Seite passt, ein Datum, eine Autorin, eine kanonische Adresse. Wenn diese Angaben einander widersprechen, nimmt ein vernünftiger Agent die Seite, die Sie nicht geschrieben haben, oder gar nichts.

## Die 11 Prüfungen des Index

Die Namen kommen so aus der API. Die Punkte sind das Maximum, das jede Prüfung beitragen kann; zusammen ergeben sie 100.

| Prüfung | Punkte | Was sich ändert, wenn sie besteht |
| --- | --- | --- |
| AI crawler access (`robots-ai`) | 10 | Die robots.txt lässt die benannten KI-Agenten abrufen, statt sie an der Tür abzuweisen. |
| llms.txt file (`llms-txt`) | 10 | Eine Textdatei unter /llms.txt antwortet mit dem richtigen Content-Type und auflösbaren Links. |
| MCP endpoint (`mcp`) | 6 | Ein MCP-Endpunkt beantwortet den Handshake und listet Werkzeuge, die ein Agent aufrufen kann. |
| Markdown negotiation (`markdown-negotiation`) | 8 | Eine Anfrage mit `Accept: text/markdown` liefert Markdown statt einer vollen HTML-Hülle. |
| XML sitemap (`sitemap`) | 6 | Eine gültige Sitemap antwortet mit 200 und listet kanonische URLs. |
| Structured data (`structured-data`) | 12 | JSON-LD lässt sich parsen und beschreibt die Seite als Article, Product, FAQPage oder Organization. |
| Semantic HTML (`semantic-html`) | 12 | Landmarks, eine klare Überschriftenfolge und echte Links geben dem Parser eine Struktur. |
| Content extractability (`extractability`) | 12 | Der Haupttext steht im HTML und nicht erst nach einem Skript, sodass ein Leser ihn zitieren kann. |
| Answer signals (`answer-signals`) | 12 | Kurze Antworten, Fragen als Überschriften und Datumsangaben machen die Seite als Antwort nutzbar. |
| Machine interfaces (`machine-interfaces`) | 6 | Maschinenlesbare Einstiegspunkte jenseits der HTML-Seite sind vorhanden und benutzbar. |
| Performance and safety (`performance-safety`) | 6 | HTTPS, Antwortzeit und Seitengewicht bleiben in dem Rahmen, den ein Crawler toleriert. |

Zwei Sätze zur Tabelle. Die Punkte sind nicht gleich verteilt und sollen es nicht sein: Inhalt, den ein Parser extrahieren kann, zählt doppelt so viel wie eine Sitemap. Und die Prüfungen sind mechanisch. Sie sagen, was ein Programm gefunden hat, nicht ob Ihre Seite gut ist.

## Was die Zahlen heute sagen

Die API liefert unter `/v1/preview` eine Live-Stichprobe: die fünf besten Domains und einen vollständigen Datensatz. Die Stichprobe meldet `domains_in_index`, die Zahl der bewerteten Seiten, neben `domains_listed` und `method_version: "1.0.0"`. Beide Zahlen tragen den Zeitstempel `generated_at` der Antwort und ändern sich mit jedem täglichen Crawl. Lesen Sie sie dort und nicht in einem Text.

Der vollständige Datensatz in dieser Stichprobe ist netlify.com, die bestbewertete Seite im Index: Note B, in den hohen Achtzigern. Die Seite holt volle Punkte bei Abruf, MCP, Markdown-Aushandlung, semantischem HTML, Extrahierbarkeit und Antwortsignalen und verliert bei Performance nur einen Bruchteil. Bei einer Prüfung fällt sie trotzdem komplett durch: XML-Sitemap. Bei den Maschinenschnittstellen liegt sie nahe am unteren Rand. Die genauen Punkte ändern sich mit jedem Crawl; den heutigen Datensatz liefert die Live-Stichprobe.

Genau diese Kombination ist die Lehre. Der Spitzenreiter des Index hat keine perfekte Seite. Er hat eine Seite, die leicht abzurufen und leicht zu parsen ist, und lässt sechs Punkte Sitemap und fünf Punkte Schnittstellen liegen. Eine kleinere Seite kann diese Punkte an einem Nachmittag holen.

## So sehen Sie Ihre eigene Punktzahl kostenlos

Es gibt drei Wege, und keiner verlangt ein Anmeldeformular.

Die Index-Seite unter [aiindex.codered-engine.workers.dev](https://aiindex.codered-engine.workers.dev/) zeigt die Rangliste und die Belege hinter jeder Punktzahl. Steht Ihre Domain im Index, ist die Seite bereits geschrieben.

Der kostenlose Scan unter [tools.codered-engine.workers.dev/scan](https://tools.codered-engine.workers.dev/scan) prüft eine Domain, die Sie eingeben, ohne Schlüssel und ohne Konto. Das ist der schnellste Weg zu der Frage, ob die Grundlagen halten. Die deutsche Oberfläche liegt unter [tools.codered-engine.workers.dev/de](https://tools.codered-engine.workers.dev/de).

Die JSON-API unter [data.codered-engine.workers.dev](https://data.codered-engine.workers.dev/) hat eine Vorschau ohne Schlüssel und einen kostenlosen Schlüssel mit 100 Aufrufen pro Tag für den Rest. Was ein Aufruf zurückgibt, zeigt die englische Anleitung [How to check if a page is readable by AI in 60 seconds](/check-page-ai-readability-60-seconds/).

## So prüfen Sie es mit AgentReady Audit

Der kostenlose Scan sagt Ihnen, wo Sie stehen. Der bezahlte Bericht sagt Ihnen, was Sie ändern müssen, Seite für Seite, und speichert das Ergebnis, damit der nächste Lauf mit diesem vergleichbar ist. [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) ist ein Apify-Actor, der bis zu 500 Seiten in einem Lauf bewertet, die fehlgeschlagenen Prüfungen zurückgibt und zu jeder die Korrektur nennt. Er kostet 30 US-Dollar pro 1.000 Seiten, ein einzelner Lauf also drei Cent.

Die Reihenfolge, die funktioniert: zuerst der kostenlose Scan auf der Startseite, dann die Prüfung mit der größten Punktlücke beheben, dann der bezahlte Lauf über die Seiten, die Geld tragen. Steht Ihre Domain schon im Index, beginnen Sie mit diesem Datensatz. Es ist dieselbe Prüfmenge, vom selben Motor, mit einem Datum darauf.

Was die drei Ebenen Abruf, Auswertung und Vertrauen im Detail bedeuten, steht in [Website für KI-Agenten lesbar machen](/de/website-fuer-ki-agenten/), und eine Prüfung ohne Werkzeug beschreibt [Agent Readiness einer Website prüfen](/de/agent-readiness-pruefen/).

Wenn sich die Zahl Woche für Woche bewegt, lassen Sie [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) erneut auf dieselbe URL laufen und vergleichen Sie die beiden Berichte. Eine Punktzahl, die ohne Deployment fällt, ist der interessante Fall, und sie bleibt unsichtbar, wenn Sie nur einmal hinsehen.

## Häufige Fragen

### Brauche ich eine llms.txt, um lesbar zu sein?

Nein. Die Prüfung gibt Punkte dafür, und eine gute Datei hilft einem Agenten, die richtigen Seiten zu finden. Aber eine Seite mit sauberem HTML, gültiger Sitemap und erlaubender robots.txt ist auch ohne die Datei lesbar. Behandeln Sie die Datei als Inhaltsverzeichnis für Maschinen, nicht als Schalter.

### Garantiert eine hohe Punktzahl, dass ein Assistent meine Seite zitiert?

Nein. Die Punktzahl misst, ob ein Crawler die Seite abrufen, parsen und ihr trauen kann. Ob ein Produkt mit Ihrer Seite antwortet, hängt von dessen eigener Rangfolge, seinen Aktualitätsregeln und der Frage ab. Eine hohe Punktzahl entfernt die technischen Gründe, übersprungen zu werden; sie verspricht kein Zitat.

### Warum fällt die beste Seite im Index bei der Sitemap durch?

Weil die Prüfungen unabhängig sind. netlify.com liefert eine Seite, die leicht zu parsen ist, und eine Sitemap, die unsere Prüfung nicht akzeptiert hat. Beides steht im selben Datensatz. Das ist der Sinn einer Prüfliste statt einer einzigen Note: Sie sehen, welche Prüfung fehlt, nicht nur dass die Summe in den hohen Achtzigern liegt.
