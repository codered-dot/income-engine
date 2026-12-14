Sitemap und JSON-LD helfen einem Agenten erst, wenn er die Datei findet, das Markup einer benannten Entität zuordnen kann und den Angaben traut, weil sie zur sichtbaren Seite passen. Drei Fehler zerbrechen diese Kette: eine Sitemap, die nicht auffindbar oder nicht nutzbar ist, ein Schema ohne Entität und Markup, das eine Handlung behauptet, die die Seite nicht anbietet. Beheben Sie diese drei Punkte, und die Dateien bekommen Gewicht; bleibt einer offen, liefern sie einem Agenten nichts, worauf er sich stützen kann.

## Drei Fehler, die kein Agent umgehen kann

### 1. Die Sitemap ist nicht auffindbar oder nicht nutzbar

Das Sitemap-Protokoll ist kurz. Adressen müssen absolut sein und denselben Host wie die Sitemap verwenden, das Wurzelelement heißt `urlset` oder `sitemapindex`, und `lastmod` ist freiwillig. Ein Agent braucht zusätzlich zwei Dinge, die das Protokoll nicht erzwingt: eine Zeile `Sitemap:` in der `robots.txt` und ein `lastmod`, das sich ändert, wenn sich die Seite ändert.

Eine Sitemap, die `200` liefert und relative Pfade enthält, ist unbrauchbar. Dasselbe gilt für eine Datei, die `www` und den nackten Hostnamen mischt, oder für eine, die eine Seite noch führt, nachdem sie umgezogen ist. Die Datei ist eine Aussage darüber, welche Adressen Ihnen gehören. Stimmt die Aussage nicht, hat ein Agent keinen Grund, sie einem Link auf der Seite vorzuziehen.

### 2. Das Markup nennt keine Entität

Ein JSON-LD-Block, der sich parsen lässt, ist noch nicht nützlich. Agenten suchen eine benannte Entität, an die sie Fakten hängen können: eine `Organization` mit `name` und `url`, eine `WebSite` mit `name` und `url` und eine `BreadcrumbList`, die zeigt, wo die Seite steht. `logo` hilft, wenn ein Client eines anzeigen will.

Der häufige Fehler ist ein Graph aus Typen ohne Identität: `{"@type":"Organization"}` mit einem Namen, der nicht zur sichtbaren Marke passt, eine `url`, die auf eine andere Domain zeigt, oder keine `@id`, die die Knoten verbindet. Ein Parser akzeptiert das und lernt nichts, was er auf der nächsten Seite wiederverwenden kann.

### 3. Das Markup beschreibt etwas, das die Seite nicht tut

Agenten handeln auf `potentialAction`, `SearchAction` und `FAQPage`. Eine `potentialAction` mit einem `target`, das kein Endpunkt beantwortet, eine `SearchAction` für eine Suche, die es nicht gibt, oder eine `FAQPage`, deren Antworten auf der Seite nicht sichtbar sind, sind schlimmer als gar kein Markup. Die Seite macht ein Versprechen, das die Website nicht halten kann, und der nächste Schritt scheitert, nachdem der Agent ihn schon gewählt hat.

## Die Sitemap wie ein Agent prüfen

Beginnen Sie mit der Auffindbarkeit und lesen Sie die Datei dann als Daten:

```bash
curl -sS https://example.com/robots.txt | grep -i "^Sitemap:"
curl -sSI https://example.com/sitemap.xml | head -n 8
curl -sS https://example.com/sitemap.xml | grep -c "<loc>"
```

Ein bestandenes Ergebnis hat eine Zeile `Sitemap:`, den Status `200`, den Typ `application/xml` oder `text/xml` und eine Anzahl `<loc>`, die zu den erwarteten Seiten passt. Prüfen Sie danach drei Eigenschaften:

- Jede `loc` beginnt mit `https://` und nennt denselben Host.
- Jede wichtige Adresse hat ein `lastmod` im Format `JJJJ-MM-TT`.
- Keine `loc` liefert eine Weiterleitung oder einen `404`.

Den dritten Punkt lassen die meisten aus. Eine Sitemap ist eine Liste von Versprechen, und eine umgezogene Seite bricht das Versprechen, auch wenn das XML gültig ist.

## Das Schema wie ein Agent prüfen

Rufen Sie die Seite wie ein Crawler ab und parsen Sie jeden Block:

```bash
curl -sS https://example.com/ | grep -o 'application/ld+json' | wc -l
```

Zählen Sie die Blöcke und beantworten Sie für jeden vier Fragen:

1. Lässt er sich als JSON ohne abschließendes Komma parsen?
2. Gibt es eine `Organization` oder `WebSite` mit `name` und `url`?
3. Entspricht die `url` im Markup der kanonischen Adresse der Seite?
4. Existiert jede im Markup genannte Handlung auf der Seite?

Können Sie Frage vier nicht mit einer Adresse beantworten, die eine Anfrage annimmt, entfernen Sie die Handlung. Ein kleinerer Graph, der stimmt, ist besser als ein größerer, der nur dekoriert.

## Das Rechenbeispiel: 167 bewertete Domains

Der Dezember-Index 2026 hat 167 bewertete Domains von 300 gelisteten Domains erfasst. Der Median lag bei 49 von 100 Punkten, und 131 der 167 Seiten erhielten die Note F.

Zwei Zahlen aus dieser Momentaufnahme gehören in diesen Artikel, eine nicht. Die Prüfung „Strukturierte Daten“ gab keiner der 167 Seiten die volle Punktzahl und 95 Seiten eine teilweise Gutschrift. Markup, das sich parsen lässt, aber keine nutzbare Entität nennt, war also der Normalfall. Die Sitemap-Prüfung gab dagegen allen 167 Seiten null Punkte. Ein so gleichmäßiges Ergebnis sagt mehr über die Regel als über das Web; der Bericht kennzeichnet es deshalb als Grenze und trifft keine Aussage über Sitemaps. Wir verwenden es hier nicht als Beleg.

Bleibt eine belegte Aussage: In dieser Momentaufnahme war strukturiertes Markup die Prüfung, die am häufigsten halb erledigt war, und die Sitemap-Prüfung konnte nichts beitragen. Die Zahlen beschreiben einen festen Tag und je eine Startseite pro Domain. Sie sind keine Vorhersage für Ihre Website.

## So prüfen Sie es mit dem Sitemap- und Schema-Checker

Der [Sitemap- und Schema-Checker für KI](https://freetools.codered-engine.workers.dev/tools/ai-sitemap-schema-checker) liest beide Dateien mit Blick auf die Nutzung durch Agenten. Tragen Sie eine Domain ein und lesen Sie das Ergebnis in dieser Reihenfolge:

1. **Sitemap-Adressen.** Absolutes `https`, ein Host und eine Anzahl, die Sie wiedererkennen.
2. **lastmod-Abdeckung.** Fehlende Daten sind ein Hinweis, kein Fehler; falsche Daten sind schlimmer als keine.
3. **Die Zeile `Sitemap:`.** Nennt die `robots.txt` die Datei nicht, klären Sie, wie Crawler sie sonst finden sollen.
4. **JSON-LD-Blöcke.** Der Checker zählt die Blöcke, die sich parsen lassen, und listet die `@type`-Werte.
5. **Entität und Handlung.** `Organization` mit `name` und `url`, `WebSite`, `BreadcrumbList`, `FAQPage` oder `potentialAction`.

Beheben Sie zuerst die Sitemap. Das ist die günstigere Änderung, und sie entscheidet, für welche Seiten der Rest der Arbeit gilt. Danach korrigieren Sie einen Schema-Typ nach dem anderen und prüfen erneut.

Der [Bericht vom Dezember 2026](https://blog.codered-engine.workers.dev/de/stand-der-ki-lesbarkeit-dezember-2026) druckt die Zahlen oben neben den Prüfungen, aus denen sie stammen, einschließlich der Sitemap-Grenze. Erreicht der Crawler die Seite gar nicht, beginnen Sie mit [Kann ChatGPT meine Website lesen](/de/kann-chatgpt-website-lesen/). Stimmt das Markup und scheitert trotzdem die Aufgabe, lesen Sie [Kann ein KI-Agent eine Aufgabe abschließen](/de/ki-agent-aufgabe-testen/). Alle deutschen Anleitungen stehen auf [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## Was die Prüfung nicht sieht

Der Checker liest die Sitemap-Datei und das Markup der Startseite. Er ruft nicht jede Adresse der Sitemap ab, eine `loc` mit `404` kann die Prüfung auf Dateiebene also bestehen. Er führt kein JavaScript aus, im Browser erzeugtes Markup bleibt unsichtbar. Er parst JSON-LD, kann aber nicht bestätigen, dass die Angaben stimmen. Und er testet keine Handlung, eine `potentialAction` mit totem Endpunkt zählt trotzdem als vorhanden. Nutzen Sie ihn, um die strukturellen Fehler zu finden, und prüfen Sie die Behauptungen danach selbst.

## Häufige Fragen

### Reicht eine gültige Sitemap, damit ein Agent sie nutzt?

Nein. Gültiges XML ist das Minimum. Ein Agent muss die Datei außerdem finden, meist über die Zeile `Sitemap:` in der `robots.txt`, und er braucht Adressen, die er ohne Weiterleitung abrufen kann. Eine gültige Datei mit relativen Adressen oder gemischten Hosts scheitert am zweiten Test.

### Braucht jede Seite Organization- und WebSite-Markup?

Nein. Legen Sie die Knoten `Organization` und `WebSite` einmal mit stabilen `@id`-Werten an und verweisen Sie von den Seiten darauf. Entscheidend ist, dass `name` und `url` stimmen und die `url` zum kanonischen Host passt, damit ein Agent die Seite der Entität zuordnen kann.

### Sollte ich Schema entfernen, das nicht mehr zur Seite passt?

Ja. Markup, das eine Handlung verspricht, die die Website nicht ausführen kann, ist schlimmer als kein Markup, weil der Agent einen Schritt auf ein Ziel verwendet, das nicht antwortet. Entfernen Sie den Block oder korrigieren Sie ihn im selben Änderungsschritt wie die Seite.
