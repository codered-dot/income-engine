ChatGPT liest Ihre Website nur, wenn ein Abruf die Seite erreicht und die Antwort verwertbares HTML enthält. Drei verschiedene OpenAI-Agenten erledigen diese Arbeit, und jeder von ihnen kann an einer Zeile in der `robots.txt`, an einem `noindex`-Tag oder an einer Bot-Prüfung scheitern. Die sinnvolle Frage lautet deshalb nicht „Sieht KI meine Website?“, sondern: Welcher der drei Wege ist zu, und wo?

## Drei Abrufe, drei getrennte Wege

OpenAI veröffentlicht für verschiedene Aufgaben verschiedene User-Agents, und `robots.txt` behandelt sie als getrennte Clients:

- **GPTBot** sammelt Seiten für das Training und für die Auffrischung des Korpus.
- **OAI-SearchBot** crawlt für die Suche, die Antworten speist.
- **ChatGPT-User** ruft eine einzelne Adresse ab, wenn eine Person danach fragt oder das Modell einem Link folgt.

Eine benannte Gruppe in `robots.txt` schlägt die Wildcard-Gruppe. RFC 9309, der Standard für das Robots Exclusion Protocol, legt fest, dass ein Crawler die Gruppe anwendet, die ihn nennt, und `User-agent: *` ignoriert, sobald eine eigene Gruppe existiert. Eine wilde Sperre `Disallow: /` plus eine Gruppe `User-agent: GPTBot` mit `Allow: /` lässt GPTBot also herein und sperrt jeden nicht genannten Crawler aus. Dieser eine Punkt erklärt die meisten widersprüchlichen Beobachtungen von Betreibern.

Eine Sperre für GPTBot sperrt die beiden anderen nicht. Eine Website kann aus dem Trainingskorpus verschwinden und in einer Live-Antwort weiterhin zitiert werden, und umgekehrt.

## Was den Abruf stoppt, bevor der Parser etwas sieht

Der erste Fehler ist eine Antwort, die nie bei Ihrer Anwendung ankommt:

1. Eine `Disallow`-Zeile für den Agenten in der `robots.txt`.
2. Eine Firewall-, CDN- oder Bot-Regel, die mit `403` oder `429` antwortet.
3. Eine JavaScript-Prüfung, die eine Seite „Ihr Browser wird geprüft“ mit Status `200` zurückgibt.
4. Eine Weiterleitung auf einen anderen Host, auf eine Anmeldeseite oder auf eine Cookie-Wand.
5. Ein TLS- oder DNS-Fehler, den nur manche Netze sehen.

Im Browser sehen diese fünf Fälle verschieden aus, in einem Zähler für Statuscodes gleich. Prüfen Sie mit dem echten User-Agent:

```bash
curl -sSI -A "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)" https://example.com/ | head -n 12
curl -sS -A "Mozilla/5.0 (compatible; ChatGPT-User/1.0)" https://example.com/ | grep -c "<p"
```

Der erste Befehl zeigt Status und Header. Der zweite zählt Absätze im HTML, das der Server geschickt hat, ohne Browser. Eine `200`-Antwort mit Prüfseite besteht den ersten Test und scheitert am zweiten.

## Was den Parser nach dem Abruf stoppt

War der Abruf erfolgreich, scheitert der nächste Schritt an Inhalten, die der Parser nicht behalten kann:

- `<meta name="robots" content="noindex">` oder ein Header `X-Robots-Tag: noindex` auf einer Seite, die zitiert werden soll.
- Ein Canonical, der auf eine andere Seite zeigt.
- Text, der erst nach JavaScript entsteht: Preise, technische Daten, Öffnungszeiten, die Antwort selbst.
- Derselbe Text als Bild ohne Alternative.
- Ein Cookie-Hinweis, der im Roh-HTML den ganzen Artikel überdeckt.

Der letzte Fall ist bei Nachrichten- und Shop-Vorlagen häufig. Die Seite wird abgerufen, die Wortzahl sieht gut aus, und die ersten zweihundert Wörter sind ein Zustimmungsdialog.

## Die Prüfung in fünf Minuten

1. Rufen Sie `https://ihre-domain/robots.txt` ab und lesen Sie die Gruppen für `GPTBot`, `OAI-SearchBot` und `ChatGPT-User`.
2. Fragen Sie die Seite mit jedem User-Agent ab und notieren Sie den Status.
3. Lesen Sie die ersten 50 KB der Antwort und suchen Sie den Satz, der zitiert werden soll.
4. Schalten Sie JavaScript im Browser ab und laden Sie die Seite neu.
5. Prüfen Sie die Antwort-Header auf `x-robots-tag`, `content-type` und `location`.

Eine Seite genügt für den Anfang. Nehmen Sie die Seite, die eine Kundenfrage beantworten soll, nicht die Startseite.

## Das Rechenbeispiel: 167 bewertete Domains

Der Dezember-Index 2026 hat 167 bewertete Domains von 300 gelisteten Domains gemessen. Der Median lag bei 49 von 100 Punkten, und 131 der 167 Seiten erhielten die Note F. Weitere 98 Domains erreichten gar keine Bewertung: Die Prüfung brach ab, weil die Website keine nutzbare `robots.txt` lieferte, und der Crawler hielt sich daran.

Die Einzelheiten sind wichtiger als die Überschrift. Auf den 167 Seiten bestand die Prüfung „KI-Crawler-Zugriff“ 143 Mal; ein gesperrter Crawler war also nicht die übliche Ursache. Die Prüfung „Inhaltsextraktion“ bestand nur 61 Mal, auf 99 Seiten war sie teilweise erfüllt. Anders gesagt: Die meisten dieser Websites ließen den Crawler herein und gaben ihm dann eine Seite, aus der sich Text nur schwer herausziehen lässt.

Das ist ein Messwert für eine feste Momentaufnahme, keine Vorhersage für Ihre Website. Der Index misst außerdem keine Antworten: Er liest Seiten, er stellt ChatGPT keine Fragen.

## Was die Maschinenprüfung nicht sagen kann

Eine Prüfung, die eine Adresse abruft, hat Grenzen. Nennen Sie sie, bevor Sie einer Punktzahl trauen:

- Sie liest eine Seite einer Domain, nicht alle Seiten.
- Sie führt kein JavaScript aus und sieht deshalb nur, was der Server schickt.
- Sie kann nicht beweisen, dass OpenAI die Seite morgen abruft oder dass eine Antwort sie zitiert.
- Sie liest `robots.txt` als Regelwerk; ob eine Firewall davor dieselben Regeln befolgt, prüft sie nicht.
- Ein zwischengespeichertes Ergebnis kann bis zu 24 Stunden alt sein; eine Korrektur erscheint deshalb nicht sofort.

## So prüfen Sie es mit dem ChatGPT-Sichtbarkeits-Checker

Der [ChatGPT-Sichtbarkeits-Checker](https://freetools.codered-engine.workers.dev/tools/chatgpt-visibility-checker) erledigt Abruf und Auswertung in einer Anfrage. Tragen Sie eine Domain ein und lesen Sie das Ergebnis in dieser Reihenfolge:

1. **Die drei Agenten.** Jede Zeile nennt die angewendete Regel und, bei einer Sperre, die genaue `Disallow`-Zeile.
2. **Das noindex-Tag.** Ein Tag auf der Startseite gilt für die Startseite. Prüfen Sie andere Vorlagen getrennt.
3. **llms.txt.** Der Checker meldet, ob die Datei existiert und einen Titel hat. Die Datei ist eine Karte, kein Schlüssel; sie gewährt keinen Zugriff.
4. **Sichtbare Wörter.** Eine niedrige Zahl bedeutet meist, dass der Text im Browser entsteht. Vergleichen Sie mit dem, was Sie bei eingeschaltetem JavaScript sehen.
5. **Einen Punkt beheben und erneut prüfen.** Eine Änderung lässt sich leichter bestätigen als fünf.

Für die Textseite zeigt der [KI-Lesbarkeits-Checker](https://freetools.codered-engine.workers.dev/tools/ai-readability-checker), was ein Abruf einer einzelnen Seite zurückgibt: Wörter, Überschriften, Alternativtexte und Meta-Angaben. Führen Sie ihn nach der Zugriffsprüfung aus, nicht an ihrer Stelle.

Der [Bericht vom Dezember 2026](https://blog.codered-engine.workers.dev/de/stand-der-ki-lesbarkeit-dezember-2026) druckt die Zahlen oben mit ihrem Stichtag und den Grenzen jeder Prüfung. Lesen Sie [warum Sitemap und Schema für Agenten wertlos sind](/de/sitemap-schema-agenten/), wenn der Abruf klappt und die Seite trotzdem nicht genutzt wird, und [ob ein Agent eine Aufgabe abschließen kann](/de/ki-agent-aufgabe-testen/), wenn aus Lesen Handeln wird. Den Mechanismus von der Freigabe bis zur Extraktion erklärt [warum ChatGPT meine Website nicht lesen kann](/de/warum-kann-chatgpt-meine-website-nicht-lesen/). Alle deutschen Anleitungen sammelt die Seite [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## Häufige Fragen

### Hält ChatGPT sich an robots.txt?

OpenAI dokumentiert, dass die eigenen Crawler `robots.txt` beachten. Es gilt die genaueste Gruppe für den User-Agent, und eine benannte Gruppe schlägt `User-agent: *`. Eine Website, die im Wildcard-Block alle Crawler sperrt, ist für jeden Agenten unsichtbar, der dem Standard folgt, auch für die drei OpenAI-Agenten.

### Reicht ein Status 200 als Beweis, dass die Seite lesbar ist?

Nein. Eine Bot-Prüfung, eine Zustimmungswand oder eine leere App-Hülle können alle mit `200` antworten. Lesen Sie den Inhalt der Antwort und suchen Sie den Satz, der zitiert werden soll. Steht er nicht im HTML, das der Server schickt, sieht ihn ein Crawler ohne JavaScript nicht.

### Bringt eine llms.txt ChatGPT dazu, meine Website zu lesen?

Es gibt keine OpenAI-Dokumentation, die sagt, dass ChatGPT `llms.txt` liest. Die Datei kann einem Client helfen, der sie sucht, aber sie gewährt keinen Zugriff und ersetzt keine `robots.txt`. Zugriff und serverseitig gerendertes HTML entscheiden über das Ergebnis; die Datei ist eine freiwillige Karte darüber.
