Eine Sitemap ist eine Zusage: Jede URL darin ist eine Seite, die Sie veröffentlichen wollen und die erreichbar ist. Sobald die Datei Weiterleitungen, Fehlerseiten oder doppelte Adressen enthält, verliert sie ihren Zweck. Die Prüfung ist deshalb keine Formalität, sondern ein Test der eigenen Seite gegen die eigene Liste.

## Was in eine Sitemap gehört

Das Sitemap-Protokoll ist klar. Eine Datei enthält bis zu 50.000 URLs und höchstens 50 Megabyte unkomprimiert. Jeder Eintrag braucht ein `<loc>` mit einer absoluten URL. `lastmod` ist optional, aber nur sinnvoll, wenn der Wert stimmt.

Weitere Regeln, die in der Praxis zählen:

- **Nur kanonische URLs.** Eine Seite mit `?ref=newsletter` gehört nicht hinein, die kanonische Fassung schon.
- **Nur Status 200.** Keine Weiterleitungen, keine 404-Seiten, keine Seiten mit `noindex`.
- **HTTPS und der richtige Host.** Eine URL mit `http://` oder mit `www`, die auf die andere Variante weiterleitet, ist ein Fehler.
- **Ehrliches `lastmod`.** Das Datum nennt die letzte inhaltliche Änderung. Ein Build, der es jeden Tag auf „jetzt“ setzt, macht das Feld wertlos.
- **Sitemap-Index bei großen Seiten.** Mehrere Dateien werden über einen Index verlinkt. Jede Datei bleibt unter den Grenzen.
- **Verweis in robots.txt.** Eine Zeile `Sitemap: https://example.com/sitemap.xml` hilft, ist aber kein Ersatz für eine korrekte Datei.

Die Datei sollte als `application/xml` ausgeliefert werden, nicht als HTML. Ein Fehler in der Serverkonfiguration führt sonst dazu, dass ein Client die Sitemap als Textseite behandelt.

## Die häufigsten Fehler

In fast jedem Bericht tauchen dieselben Probleme auf:

1. **Weiterleitungen.** Die URL in der Sitemap antwortet mit `301`, weil der Pfad umgezogen ist. Der Client folgt, findet die Seite, aber die Sitemap ist falsch.
2. **Fehlerseiten.** Gelöschte Seiten bleiben in der Datei, bis jemand sie entfernt. Ein Crawler lernt daraus, dass die Liste unzuverlässig ist.
3. **Doppelte Einträge.** Dieselbe Seite erscheint mit und ohne Schrägstrich am Ende, oder mit `www` und ohne. Beide Varianten sind nicht kanonisch.
4. **Falscher Host.** Eine Staging-Domain oder eine alte Domain ist noch in der Datei. Das passiert nach einem Umzug besonders häufig.
5. **`noindex`-Seiten.** Eine Sitemap und ein `noindex`-Header widersprechen sich. Der Client bekommt zwei Anweisungen.
6. **Abgeschnittene Dateien.** Mehr als 50.000 URLs in einer Datei, oder ein Server, der die Antwort bei einer Größe abschneidet. Die XML-Struktur ist dann ungültig.

Wenn eine URL nicht mit `200` antwortet, prüfen Sie auch die Header der Antwort. Ein `403` von einer Firewall sieht wie ein Inhaltsproblem aus, ist aber eine Zugriffsregel. Wie Sie solche Antworten einordnen, steht in [Security-Header setzen, ohne die Seite zu brechen](/de/security-header-setzen/).

## Mit curl und einem Skript prüfen

Ein erster Test braucht kein Werkzeug. Der Statuscode der Sitemap selbst:

```bash
curl -sS -o /dev/null -w "%{http_code} %{content_type}\n" \
  https://example.com/sitemap.xml
```

Danach die URLs einzeln prüfen. Für eine kurze Liste reicht eine Schleife:

```bash
curl -sS https://example.com/sitemap.xml \
  | grep -o '<loc>[^<]*</loc>' \
  | sed 's/<[^>]*>//g' \
  | while read -r url; do
      code=$(curl -sS -o /dev/null -w "%{http_code}" -L "$url")
      echo "$code $url"
    done
```

Achten Sie auf drei Dinge: `-L` folgt Weiterleitungen, deshalb zeigt der Code das Ziel. Prüfen Sie zusätzlich ohne `-L`, um die Weiterleitung selbst zu sehen. Und prüfen Sie die kanonische URL der Zielseite, nicht nur den Status.

Ein vollständiger Test prüft außerdem:

- Ob die Anzahl der `<loc>`-Einträge zur erwarteten Anzahl passt.
- Ob jeder Eintrag eine absolute URL mit `https://` ist.
- Ob `lastmod` ein gültiges Datum im Format `YYYY-MM-DD` oder mit Uhrzeit ist.
- Ob die XML-Struktur gültig ist, also genau ein `<urlset>` oder `<sitemapindex>` enthält.

## Automatisieren und vergleichen

Eine Sitemap ändert sich mit jedem Deploy. Deshalb gehört die Prüfung in die Pipeline und in einen wiederkehrenden Lauf.

1. **Im Build prüfen.** Ein Skript liest die erzeugte Sitemap und prüft Anzahl, Format und URLs.
2. **Nach dem Deploy prüfen.** Ein Lauf gegen die Live-URL findet Fehler, die durch Caching oder Weiterleitungen entstehen.
3. **Wöchentlich wiederholen.** Neue Seiten, alte Links und gelöschte Inhalte fallen nur im Vergleich auf.
4. **Verlauf speichern.** Die Anzahl der URLs und die Liste der fehlenden Seiten sind nützlicher als ein einzelner Bericht.

Ein Sitemap-Vergleich zeigt, was sich verändert hat: neue URLs, entfernte URLs und Änderungen am `lastmod`. Ein Rückgang um viele Einträge ist ein Warnsignal, auch wenn die Datei weiter `200` liefert.

Bei einem Sitemap-Index prüfen Sie jede enthaltene Datei einzeln. Ein Index kann auf eine Datei zeigen, die `404` liefert oder leer ist; der Index selbst bleibt dabei gültig. Zählen Sie die URLs über alle Dateien und vergleichen Sie die Summe mit dem vorherigen Lauf. Wird die Sitemap komprimiert als `.xml.gz` ausgeliefert, muss der Client sie entpacken können; der Medientyp bleibt `application/xml` oder `application/gzip`.

Die wichtigsten URLs können Sie zusätzlich überwachen. Wie ein Check mit Schwelle und Verlauf funktioniert, steht in [Uptime überwachen: Intervalle, Standorte, Schwellen](/de/uptime-ueberwachen/).

## So prüfen Sie es mit dem Sitemap Broken Link Checker

1. Öffnen Sie die Seite [Sitemap Broken Link Checker](https://actorlanding.codered-engine.workers.dev/de/sitemap-broken-link-checker).
2. Geben Sie die URL der Sitemap ein, nicht die der Startseite.
3. Starten Sie die Prüfung. Der Lauf liest die Einträge und ruft jede URL auf.
4. Sortieren Sie die Ergebnisse nach Statuscode. `404` und `410` sind Inhalte, die fehlen; `403` und `429` sind oft Zugriffsregeln.
5. Korrigieren Sie zuerst die Sitemap selbst: Entfernen Sie Weiterleitungen und Fehlerseiten.
6. Wiederholen Sie den Lauf nach dem Deploy und vergleichen Sie die Anzahl der geprüften URLs.

Der Bericht nennt jede URL mit ihrem Status. Die Entscheidung, ob eine Seite zurückkehrt oder aus der Sitemap verschwindet, bleibt redaktionell.

## FAQ

### Muss jede Seite in der Sitemap stehen?

Nein. Die Sitemap enthält Seiten, die indexiert werden sollen. Seiten mit `noindex`, interne Suchseiten und Anmeldeseiten gehören nicht hinein. Eine kleinere, korrekte Sitemap ist besser als eine große, falsche.

### Soll ich `lastmod` setzen, wenn ich es nicht genau weiß?

Dann lassen Sie es weg. Ein falsches Datum ist schlechter als kein Datum, weil ein Client die Aktualität nicht mehr einschätzen kann. Wenn Ihr CMS ein Änderungsdatum speichert, verwenden Sie genau dieses.

### Wie oft sollte die Sitemap neu erzeugt werden?

Bei jedem Deploy, der Inhalte ändert. Die Datei wird aus der Datenbank oder dem Dateibaum erzeugt, nicht von Hand gepflegt. Ein täglicher Lauf ohne Änderungen ist unnötig, aber harmlos, solange `lastmod` korrekt bleibt.
