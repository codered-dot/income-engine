Auf WordPress brauchen Sie für eine `llms.txt` keine eigene Datei: Yoast SEO, Rank Math und All in One SEO bringen die Funktion mit, und ohne eines dieser Plugins laden Sie eine einzelne Textdatei hoch. Entscheidend ist, dass genau ein Weg die Datei erzeugt. Zwei Generatoren am selben Pfad überschreiben sich, und unter `/llms.txt` steht dann eine andere Liste als erwartet.

## Was die Plugins mitbringen

Die großen SEO-Plugins haben die Funktion in den letzten zwei Jahren nachgerüstet. Der Stand der Herstellerangaben:

| Plugin | Seit | Zu finden unter | Kosten |
| --- | --- | --- | --- |
| Yoast SEO | Version 25.3, Juni 2025 | Einstellungen, Website-Funktionen, KI-Werkzeuge | kostenlos |
| Rank Math | Version 1.0.250, Juli 2025 | Eigenes Modul „LLMS Txt“ im Dashboard | kostenlos |
| All in One SEO | ohne Versionsangabe des Herstellers | Sitemaps, LLMs.txt | `llms.txt` in der Lite-Version, `llms-full.txt` in Pro |
| SEOPress | Version 9.5, Januar 2026 | SEO, Pro, llms.txt | nur in der Pro-Version |

Die Datei entsteht dabei nicht aus dem Nichts. Die Plugins lesen Beitragstypen, Titel und Beschreibungen aus der Datenbank und bauen daraus eine Linkliste. Das ist der Grund, warum eine so erzeugte Datei nach dem nächsten Import anders aussieht als vorher.

## Drei Wege, ein Ergebnis

Es gibt drei Wege zu derselben Datei, und für die meisten Websites ist der erste der richtige:

1. **Das vorhandene Plugin.** Ein Schalter, eine Auswahl der Beitragstypen, fertig. Der Vorteil: Die Datei bleibt aktuell, wenn neue Beiträge erscheinen. Der Nachteil: Sie können den Inhalt nur über Filter im Theme ändern.
2. **Eine statische Datei im Wurzelverzeichnis.** Sie schreiben die Datei einmal und laden sie per SFTP oder Dateiverwaltung des Hosters hoch. Geeignet für eine handkuratierte Liste, die sich selten ändert.
3. **Ein eigenes Snippet.** Eine Funktion im Theme, die den Pfad `/llms.txt` abfängt und Text ausgibt. Sinnvoll, wenn die Liste aus einer eigenen Datenquelle kommt.

Nehmen Sie genau einen dieser Wege. Steht eine hochgeladene Datei im Verzeichnis und schreibt ein Plugin gleichzeitig denselben Pfad, hängt das Ergebnis von der Reihenfolge ab, in der Webserver und WordPress den Pfad auflösen. Zwei Werkzeuge, die dasselbe erzeugen, sind ein Fehler, kein Backup.

## Das Minimum an Inhalt

Die Spezifikation verlangt genau eine Sache: eine H1 mit dem Namen der Website. Alles andere ist empfohlen, aber in einer festen Reihenfolge. Ein Zitatblock direkt unter der H1 erklärt in zwei Sätzen, worum es auf der Seite geht. Danach folgen Abschnitte mit Links, je Link eine kurze Notiz:

```
# Beispiel GmbH

> Handwerksbetrieb für Badrenovierung in Bremen, acht Mitarbeiter, Termine innerhalb von vier Wochen.

## Leistungen
- [Badrenovierung](https://beispiel.de/bad/): Ablauf, Dauer und Preisrahmen je Badezimmergröße
- [Barrierefreies Bad](https://beispiel.de/barrierefrei/): Umbau ohne Schwellen, mit Förderhinweisen

## Kontakt
- [Kontakt](https://beispiel.de/kontakt/): Adresse, Telefon, Öffnungszeiten

## Optional
- [Über uns](https://beispiel.de/ueber-uns/): Geschichte und Team
```

Zwei Entscheidungen fallen dabei auf. Nehmen Sie absolute Adressen, weil ein Agent die Datei auch getrennt von der Seite liest und relative Pfade dann nicht auflösen kann. Und kuratieren Sie, statt alle URLs aufzuzählen: Eine Liste mit 300 Einträgen hilft niemandem, eine mit 25 schon. Was sonst hineingehört, steht in [llms.txt erstellen](/de/llms-txt-erstellen/).

## Der Code-Weg ohne Plugin

Wenn Sie kein SEO-Plugin betreiben oder eine eigene Quelle haben, reicht ein Snippet in der `functions.php` des Themes. Es antwortet auf den Pfad, bevor WordPress eine Seite rendert, und setzt den richtigen Inhaltstyp:

```php
add_action('template_redirect', function () {
  $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
  if (rtrim($path, '/') !== '/llms.txt') {
    return;
  }
  header('Content-Type: text/plain; charset=utf-8');
  header('X-Robots-Tag: noindex');
  echo "# Beispiel GmbH\n\n> Kurzbeschreibung in zwei Sätzen.\n\n";
  echo "## Leistungen\n";
  foreach (get_posts(['numberposts' => 20]) as $post) {
    echo "- [" . esc_html(get_the_title($post)) . "](" . get_permalink($post) . ")\n";
  }
  exit;
});
```

Der Inhaltstyp ist der Teil, der oft fehlt. Antwortet der Server mit `text/html`, liefern viele Setups eine Fehlerseite mit Status `200`, und ein Prüfwerkzeug, das nur auf den Statuscode schaut, zählt sie als gültige Datei.

## Ein durchgearbeitetes Beispiel

Eine Website mit 40 Seiten und Rank Math. Das Modul wird im Dashboard eingeschaltet, als Beitragstypen bleiben „Beiträge“ und „Seiten“ aktiv, Produkte werden ausgeschlossen. Die Datei ist sofort erreichbar. Die Prüfung braucht zwei Befehle:

```bash
curl -sI https://beispiel.de/llms.txt | grep -i content-type
curl -s https://beispiel.de/llms.txt | head -n 6
```

Die erste Zeile muss `text/plain` zeigen, die zweite eine H1 mit dem Website-Namen und den Zitatblock. Fehlt der Block, tragen Sie ihn in den Plugin-Einstellungen als eigenen Text ein. Danach prüfen Sie, ob die Datei die Seiten nennt, die Sie wirklich wollen: Eine automatisch erzeugte Liste enthält oft Kategorien, Archive und Tag-Seiten, die niemandem helfen.

## Warum eine leere Datei schlimmer ist als keine

Eine Erhebung von SEOmator vom 13. September 2026 hat die Top 100.000 Domains angefragt: 8,6 Prozent lieferten eine gültige `llms.txt`. Mehr als zehntausend Domains antworteten unter demselben Pfad mit einer gewöhnlichen HTML-Seite und Status `200`. Von den gefundenen Dateien enthielten 16,4 Prozent überhaupt keine Links, und 186 Domains lieferten dort ihre `robots.txt` aus.

Das ist der Grund, warum die Datei allein nichts bringt. Google hat mehrfach gesagt, dass die Suche `llms.txt` nicht auswertet. Wer die Datei veröffentlicht, veröffentlicht eine Beschreibung für Agenten, die sie lesen wollen. Eine leere oder falsche Datei ist für diese Agenten ein Irrtum, und ein Irrtum ist schlechter als eine fehlende Datei, weil er wie eine Aussage aussieht.

## So prüfen Sie es mit dem llms.txt-Generator

1. Öffnen Sie den [llms.txt-Generator](https://tools.codered-engine.workers.dev/de/llms-txt-generator).
2. Tragen Sie Name, Kurzbeschreibung und Ihre wichtigsten Seiten ein. Zehn bis 25 Einträge reichen für den Anfang.
3. Kopieren Sie die fertige Datei in die Plugin-Einstellungen oder laden Sie sie hoch, je nachdem, welchen Weg Sie oben gewählt haben.
4. Prüfen Sie den Inhaltstyp mit dem Befehl aus dem Beispiel oben.
5. Wiederholen Sie die Prüfung nach jedem größeren Redaktionslauf. Eine Datei, die neue Seiten nicht nennt, veraltet still.

Der Generator ist kostenlos und braucht kein Konto. Für eine Prüfung über alle Seiten, inklusive Abrufstatus, Weiterleitungen und Inhaltstyp, gibt es den [Site Health Audit](https://actorlanding.codered-engine.workers.dev/de/site-health-audit) für 0,01 USD pro Seite. Ob Ihre Website die Datei überhaupt braucht, klärt [Brauche ich eine llms.txt?](/de/llms-txt-brauche-ich/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Reicht die Funktion im SEO-Plugin?

Für die meisten Websites ja. Sie erzeugt eine gültige Datei und hält sie aktuell. Prüfen Sie nur, ob die Liste nicht von Archiven und Tag-Seiten dominiert wird, und tragen Sie den Zitatblock nach, wenn er fehlt.

### Was passiert, wenn Plugin und Datei gleichzeitig existieren?

Dann entscheidet die Reihenfolge der Auflösung, welche Fassung ausgeliefert wird. Das kann sich nach einem Update ändern. Entfernen Sie eine der beiden Quellen, statt sich auf das Verhalten zu verlassen.

### Muss die Datei auf Deutsch sein?

Nein. Die Überschriften der Abschnitte sind frei, die H1 trägt den Namen der Website. Schreiben Sie die Notizen in der Sprache Ihrer Leser, denn sie helfen Menschen beim Prüfen und Modellen beim Einordnen.
