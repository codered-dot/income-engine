Warum kann ChatGPT meine Website nicht lesen? Meist scheitert schon der Abruf. Eine Regel in der `robots.txt`, eine Firewall-Regel oder eine Anmeldeseite stoppt die Anfrage, oder der Server schickt eine Hülle, deren Text erst per JavaScript entsteht. Dann hat das Modell nichts, was es zitieren könnte, und es antwortet mit einer anderen Seite.

Hinter dem Wort „lesen“ stehen drei Schritte, und sie scheitern in dieser Reihenfolge: Der Crawler muss die Seite abrufen dürfen, die Antwort muss den Text enthalten, und der Text muss sich herauslösen lassen. Eine Seite kann einen Schritt bestehen und am nächsten scheitern. Prüfen Sie von oben nach unten; kein Markup repariert einen blockierten Abruf.

## Was ein KI-Crawler tatsächlich tut

OpenAI dokumentiert drei User-Agents für drei Aufgaben. `GPTBot` sammelt Seiten für das Training. `OAI-SearchBot` crawlt für die Suche hinter den Antworten der ChatGPT-Suche. `ChatGPT-User` ruft eine einzelne Adresse ab, wenn eine Person danach fragt. Die Dokumentation unter [platform.openai.com/docs/bots](https://platform.openai.com/docs/bots) beschreibt sie als getrennte Clients. Das ist wichtig, weil `robots.txt` sie ebenfalls getrennt behandelt.

Jeder dieser Agenten sendet eine Anfrage mit eigener Kennung, liest zuerst die `robots.txt`, dann die Seite, und behält, was er auswerten kann. In dieser Kette gibt es keinen Browser. Er klickt nicht, meldet sich nicht an, akzeptiert keinen Zustimmungsdialog und wartet nicht auf ein Skript. OpenAI veröffentlicht die IP-Bereiche der drei Agenten als JSON-Dateien auf openai.com (`gptbot.json`, `searchbot.json`, `chatgpt-user.json`). Prüfen Sie im Log beides: Eine Kennung lässt sich fälschen, ein Bereich nicht.

Deshalb kann eine Seite im Browser vollständig aussehen und auf der anderen Seite leer ankommen. Ihr Browser führt das Skript aus. Der Crawler liest den Quelltext.

## Die vier Teile und was ohne sie ankommt

| Fehlt | Was der Crawler bekommt | Was Sie merken |
| --- | --- | --- |
| die Freigabe in der `robots.txt` | eine Absage, die er beachten muss | die Seite wird nie abgerufen |
| Text im ausgelieferten HTML | eine Hülle und ein Menü | das Zitat ist leer oder allgemein |
| eine Sitemap | keine Karte, nur Links, denen er folgen kann | neue Seiten brauchen länger, verwaiste bleiben unsichtbar |
| eine `llms.txt` | die Seite, ganz normal gelesen | für sich genommen nichts |

Die erste Zeile erklärt mehr Ausfälle als die anderen drei zusammen, und zwei Details erklären warum.

RFC 9309 ist das Regelwerk, das Crawler umsetzen. Eine Gruppe, die einen Agenten nennt, schlägt `User-agent: *`. Eine wilde Sperre `Disallow: /` ohne benannte Ausnahme schließt die Website also für jeden Agenten, der dem Standard folgt. Dieselbe Spezifikation verlangt, eine `5xx`-Antwort auf die `robots.txt` wie eine vollständige Sperre zu behandeln; ein `404` bedeutet dagegen „alles erlaubt“. Eine kaputte `robots.txt` ist deshalb schlimmer als eine fehlende.

Eine Sitemap ist eine Liste zum Finden, keine Erlaubnis. Das Protokoll von sitemaps.org begrenzt eine Datei auf 50.000 Adressen und 50 MB unkomprimiert. Sie hilft bei Seiten, auf die kein Link zeigt. Sie macht keine Seite lesbar und hebt keine Regel der `robots.txt` auf.

`llms.txt` ist der schwächste der vier Teile. [llmstxt.org](https://llmstxt.org/) veröffentlicht das Format, aber es ist ein Vorschlag und kein Standard, und keine der drei OpenAI-Beschreibungen nennt die Datei. Veröffentlichen Sie eine, wenn Sie eine Textkarte für Clients anbieten wollen, die danach sucht. Erwarten Sie nicht, dass sie einen blockierten Abruf oder eine Seite ohne Text repariert.

Zu Cloudflare eine eigene Zeile, weil der übliche Ratschlag dazu falsch ist. Die Dokumentation sagt, dass KI-Suche für neue Domains standardmäßig erlaubt ist, und seit dem 15. September 2026 blockieren die Vorgaben Trainings- und Agenten-Bots nur auf Seiten mit Werbung. Eine Voreinstellung ist deshalb selten der Grund, warum ein Such-Crawler abgewiesen wird. Suchen Sie die Richtlinie, die jemand auf „Block“ gestellt hat, oder eine Firewall-Regel, bevor Sie der Plattform die Schuld geben.

## Was unsere Messung ergeben hat

Für den [Bericht vom Dezember 2026](https://blog.codered-engine.workers.dev/de/stand-der-ki-lesbarkeit-dezember-2026) haben wir 300 öffentliche Startseiten geprüft. Das sind unsere eigenen Daten aus einem Lauf am 11. Dezember 2026, keine Umfrage über das ganze Web.

133 der 300 Domains hatten am Ende keine Bewertung. Bei 98 davon war keine nutzbare `robots.txt` zu bekommen, und die Prüfung hielt sich daran; 25 antworteten mit `403`; vier begrenzten die Rate, vier liefen in eine Zeitüberschreitung und zwei leiteten auf eine andere Domain um. Bei 44,3 % der Liste kommt ein Assistent also nicht an den Text, und fast nichts davon liegt an der Formulierung.

Auf den 167 bewerteten Seiten bestand die Prüfung „KI-Crawler-Zugriff“ 143 Mal. Ein gesperrter Crawler war dort also nicht die übliche Ursache. „Inhaltsextraktion“ bestand 61 Mal und war auf 99 Seiten teilweise erfüllt: Die Seiten ließen den Crawler herein und gaben ihm Text, der sich schwer herauslösen lässt. Der Median lag bei 49 von 100 Punkten, und 131 der 167 Seiten erhielten die Note F.

Zwei Grenzen gehören zu diesen Zahlen. Der Bericht bewertet eine Seite pro Domain, und seine Sitemap-Prüfung gab allen Seiten null Punkte; über Sitemaps sagt er deshalb nichts. Und er misst Seiten, keine Antworten: Er stellt ChatGPT keine Fragen.

## Die Prüfung in fünf Minuten, ohne Werkzeug

Nehmen Sie die Seite, die eine Kundenfrage beantworten soll, nicht die Startseite.

1. **`robots.txt` lesen.** Die Adresse `ihre-domain/robots.txt` in die Adresszeile eingeben. Suchen Sie die Gruppe `User-agent: *` und jede Gruppe, die `GPTBot`, `OAI-SearchBot` oder `ChatGPT-User` nennt. Eine benannte Gruppe gewinnt. Antwortet die Datei mit einem Serverfehler, gilt sie als vollständige Sperre.
2. **Den Quelltext lesen.** Setzen Sie `view-source:` vor die Adresse der Seite und suchen Sie im Quelltext einen Satz, der zitiert werden soll. Steht er nicht dort, entsteht der Text per JavaScript, und keine andere Korrektur hilft im Moment.
3. **Im Quelltext nach `noindex` suchen.** Ein `noindex` im Meta-Tag oder in den Antwort-Headern hält die Seite aus dem Index, auch wenn der Abruf klappt.
4. **`sitemap.xml` öffnen.** Suchen Sie die Adresse der geprüften Seite. Fehlt sie, findet ein Crawler ohne anderen Link sie nicht.
5. **`llms.txt` öffnen.** Ein `404` ist in Ordnung. HTML, wo Text erwartet wird, ist ein Fehler, meist eine Rewrite-Regel, die jede unbekannte Adresse auf die Startseite schickt.

Wenn Schritt 2 besteht und Schritt 1 nichts sperrt, ist die Seite lesbar. Der [KI-Lesbarkeits-Check](https://freetools.codered-engine.workers.dev/ai-readiness-check) stellt dieselben Fragen an eine Domain und nennt die drei größten Probleme mit der jeweiligen Korrektur.

## So prüfen Sie es mit dem KI-Lesbarkeits-Checker

Der [KI-Lesbarkeits-Checker](https://freetools.codered-engine.workers.dev/tools/ai-readability-checker) zeigt, was ein Abruf einer Seite zurückgibt: Wörter, Überschriften, Alternativtexte und Meta-Angaben. Er ist die Maschinenfassung von Schritt 2.

1. Die Adresse einfügen und die Wortzahl mit der Seite im Browser vergleichen. Eine große Lücke bedeutet Rendering im Browser.
2. Die Überschriften lesen. Eine Seite mit einer `h1` und flachen `h2` lässt sich leichter zitieren als eine aus `div`-Ketten.
3. Prüfen, ob der Antwortsatz im ersten Bildschirm des extrahierten Textes steht und nicht hinter einem Zustimmungsblock.
4. Einen Punkt beheben und erneut prüfen. Eine Änderung lässt sich leichter bestätigen als fünf.

Wenn der Abruf stimmt und die Seite trotzdem nicht genutzt wird, liegt der nächste Fehler im Markup und in dem, was die Seite belegen kann. [Warum Sitemap und Schema für Agenten wertlos sind](/de/sitemap-schema-agenten/) behandelt das. [Kann ChatGPT meine Website lesen?](/de/kann-chatgpt-website-lesen/) geht die drei OpenAI-Agenten einzeln durch, und [Warum ChatGPT meine Website nicht sieht](/de/chatgpt-sieht-website-nicht/) die vier Ursachen in ihrer Reihenfolge.

## Häufige Fragen

### Liest ChatGPT eine Seite, die JavaScript braucht?

Nur wenn der Text im HTML steht, das der Server schickt. Keine der drei OpenAI-Beschreibungen nennt Rendering, und ein Abruf, der eine leere Hülle zurückgibt, liefert dem Parser nichts. Die Lösung ist serverseitiges Rendern, statische Generierung oder ein Vorlauf-Schritt für die Routen, die zählen.

### Warum beschreibt ChatGPT eine alte Fassung meiner Seite?

Antworten kommen aus einem Index und einem Zwischenspeicher, und beide sind nicht live. Prüfen Sie das Abrufdatum im Log und `dateModified` auf der Seite, und fragen Sie in einer neuen Unterhaltung erneut. Eine zweite Adresse mit demselben Inhalt verschlimmert das, weil dann vielleicht die Kopie zitiert wird, die Sie nicht pflegen.

### Ist ein 403 immer eine bewusste Sperre?

Nein. Eine WAF-Regel, ein Ratenlimit, eine Bot-Prüfung oder eine regionale Regel erzeugen alle denselben Status. Lesen Sie den Inhalt der Antwort und vergleichen Sie die Quell-IP mit den veröffentlichten OpenAI-Bereichen. Ein `403` aus einer Regel, die Sie selbst gesetzt haben, ist eine Entscheidung; ein `403`, das in keiner Einstellung auftaucht, ist ein Fehler.
