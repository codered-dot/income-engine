Ein DMARC-Eintrag ist ein einzelner TXT-Eintrag unter `_dmarc.<Domain>`. Fehlt dieser Name, veröffentlicht die Domain keine Policy, und der Empfänger fällt auf die übergeordnete Domain zurück oder auf gar keine Regel. Die Prüfung ist ein Befehl, und das Tag `p=` in der Antwort sagt, ob Mail, die die Prüfung nicht besteht, zugestellt, aussortiert oder abgewiesen wird.

## Zuerst nachsehen, dann lesen

Zwei Befehle beantworten den größten Teil der Frage:

```bash
dig +short TXT _dmarc.example.com
dig +short TXT example.com
```

Der erste liest den DMARC-Eintrag. Der zweite liest den SPF-Eintrag, denn DMARC hat nichts durchzusetzen, solange SPF oder DKIM nicht besteht. Ausgabe dieser Befehle vom 10. Dezember 2026:

```text
$ dig +short TXT _dmarc.github.com
"v=DMARC1; p=quarantine; sp=reject; pct=100; rua=mailto:dmarc@github.com; ruf=mailto:dmarc@github.com; fo=1"

$ dig +short TXT _dmarc.google.com
"v=DMARC1; p=reject; rua=mailto:mailauth-reports@google.com"
```

Drei Eigenschaften des Formats führen zu den meisten Fehldeutungen:

- Ein TXT-Eintrag kann aus mehreren Zeichenketten bestehen. Ein langer Eintrag kommt als `"Teil eins" "Teil zwei"` an, und Sie setzen die Teile vor dem Lesen zusammen.
- Eine Domain veröffentlicht viele TXT-Einträge: Website-Verifizierung, SPF, Anbieter-Token. Nur der Eintrag, der mit `v=DMARC1` beginnt, ist der DMARC-Eintrag. Tag-Namen und Werte sind unabhängig von Groß- und Kleinschreibung.
- Eine leere Antwort ist eine Antwort. Prüfen Sie danach die übergeordnete Domain, denn dorthin fällt ein Empfänger zurück, wenn die Subdomain keinen Eintrag hat.

## Den Eintrag Tag für Tag lesen

Ein Eintrag ist eine Liste von `Tag=Wert`-Paaren, getrennt durch Semikolons. Das erste Tag muss `v=DMARC1` sein; RFC 7489 legt fest, dass ein Eintrag ohne dieses erste Tag verworfen wird.

| Tag | Bedeutung | Worauf Sie achten |
| --- | --- | --- |
| `v` | Version | Muss `DMARC1` sein und an erster Stelle stehen |
| `p` | Policy für die Domain | `none`, `quarantine` oder `reject` |
| `sp` | Policy für Subdomains | Oft strenger als `p`; fehlt sie, gilt `p` |
| `pct` | Anteil der Mail, den die Policy abdeckt | `100` ist volle Abdeckung; ein kleinerer Wert lässt den Rest nur beobachten |
| `rua` | Adresse für Gesamtberichte | Eine `mailto:`-Adresse oder ein Berichtsdienst |
| `ruf` | Adresse für Fehlerberichte | Optional; eine Nachricht pro fehlgeschlagener Zustellung |
| `fo` | Wann ein Fehlerbericht entsteht | `0`, `1`, `d` oder `s`; `1` meldet jeden Fehlschlag |
| `adkim`, `aspf` | Ausrichtung für DKIM und SPF | `r` relaxed (Standard) oder `s` strict |

Der GitHub-Eintrag oben ist streng gelesen: `p=quarantine` für die Domain, `sp=reject` für Subdomains, volle `pct=100`, Gesamt- und Fehlerberichte an ein Postfach und `fo=1`, damit jeder Fehlschlag einen Bericht erzeugt. Der Google-Eintrag ist kürzer, weil zwei Tags genügen: alles abweisen und die Tagesberichte hierher schicken.

Die Ausrichtung ist der Teil, der übersprungen wird. DMARC besteht, wenn SPF oder DKIM besteht **und** die Kennung zur Domain im `From`-Header passt. Mit `aspf=r` passt auch eine Bounce-Domain unter `example.com`, mit `aspf=s` muss es genau `example.com` sein.

## p=none, quarantine und reject

- **`p=none`** bittet Empfänger, Fehler zu melden und die Mail trotzdem zuzustellen. Nichts wird blockiert. Das ist der richtige erste Zustand und der falsche Dauerzustand.
- **`p=quarantine`** bittet Empfänger, fehlgeschlagene Mail als verdächtig zu behandeln. Die meisten legen sie in den Spam-Ordner, ein Newsletter mit gebrochenem SPF-Pfad landet dort.
- **`p=reject`** bittet Empfänger, die Nachricht abzulehnen. Das ist der Endzustand für eine Domain, deren Versandwege Sie kennen. Ein Fehlalarm ist eine verlorene Rechnung.

Der Schritt dazwischen ist eine Frage der Daten, nicht des Mutes. Die Berichte aus `rua=` nennen die sendenden IP-Adressen und das SPF- und DKIM-Ergebnis je Absender, und zwei Wochen unter `p=none` nennen meist das eine System, das Sie vergessen haben: ein CRM, ein Helpdesk, ein altes Marketing-Werkzeug.

## Das Limit von zehn Lookups ist der stille SPF-Fehler

SPF erlaubt höchstens zehn DNS-Abfragen pro Prüfung (RFC 7208, Abschnitt 4.6.4). Jedes `include`, `a`, `mx`, `ptr`, `exists` und `redirect` zählt, und ein `include` kann weitere Abfragen nach sich ziehen. Über dem Limit ist das SPF-Ergebnis ein dauerhafter Fehler, die Domain erreicht also keine DMARC-Ausrichtung über SPF.

Zählen Sie die Mechanismen, bevor Sie einen weiteren hinzufügen:

```bash
dig +short TXT github.com | tr -d '"' | sed 's/ *include:/ include:/g' | grep -o 'include:' | wc -l
```

Der Eintrag, den `github.com` am 10. Dezember 2026 veröffentlicht, antwortet mit `8`: Outlook, zweimal Google-Netblocks, Zendesk, Salesforce, Mailchimp, Mailjet und SendGrid. Acht Includes lassen zwei Abfragen bis zum Limit, und verschachtelte Includes kosten mehr als eine. Der Eintrag endet auf `~all` und nicht auf `-all`; das ist die weiche Variante eines großen Versenders, der nicht jeden Pfad belegen kann.

Zwei Einträge mit `v=spf1` auf einem Namen sind ebenfalls ein dauerhafter Fehler. Führen Sie sie zusammen.

## Die eine Änderung, die am meisten bringt

Steht im Eintrag `p=none`, ändern Sie `p`. Alles andere ist Vorbereitung. Mail, die die Prüfung nicht besteht, wird weiterhin zugestellt, der Eintrag dokumentiert also ein Problem, ohne es zu beheben.

Gehen Sie in der Reihenfolge vor, die die Berichte erlauben:

1. `rua=` ergänzen oder reparieren und `p=none` mit `pct=100` setzen, damit Sie den gesamten Verkehr sehen.
2. Zwei Wochen Gesamtberichte lesen und jeden fehlschlagenden Versender notieren.
3. Den SPF-Pfad jedes echten Versenders reparieren oder seine DKIM-Signatur ergänzen.
4. `p=quarantine` setzen und die Berichte weiterlaufen lassen.
5. `p=reject` setzen, wenn die Berichte keinen legitimen Versender mehr mit Fehlschlag zeigen.

Die TTL entscheidet, wann eine Änderung greift. Bei 3600 Sekunden halten Empfänger die alte Policy bis zu einer Stunde, eine Änderung ist also nach etwa zwei TTL überall sichtbar.

Eine Abfrage von Hand zeigt nur den Stand von heute. [Änderungen am DMARC-Eintrag überwachen](https://actorlanding.codered-engine.workers.dev/directory#email-auth-drift-monitor) ist dieselbe Prüfung als geplanter Lauf, mit Preis und einem echten Lauf.

## So prüfen Sie es mit dem DMARC- und SPF-Prüfer

Der [DMARC- und SPF-Prüfer](https://tools.codered-engine.workers.dev/de/dmarc-check) macht die beiden Abfragen, zählt die SPF-Mechanismen und liest die DMARC-Tags in einem Aufruf:

1. Tragen Sie die Domain nach dem `@`-Zeichen ein, zum Beispiel `example.com`. Keine vollständige Adresse.
2. Lesen Sie zuerst die SPF-Zeile. Ein fehlender Eintrag, zwei Einträge oder mehr als zehn Lookups beenden den Rest.
3. Lesen Sie danach die DMARC-Zeile: Policy, Subdomain-Policy, `pct` und `rua`.
4. Ein `p=reject` über einem SPF-Eintrag über dem Limit kann nicht bestehen.
5. Ändern Sie einen Eintrag, warten Sie die TTL ab und prüfen Sie erneut.

Die kostenlose Prüfung liest eine Domain ohne Historie. Der [DMARC Monitor](https://apify.com/codered_engine/email-auth-drift-monitor) prüft SPF, DKIM, DMARC, BIMI und MTA-STS für eine Liste von Domains und meldet, was sich seit dem letzten Lauf geändert hat. Er kostet 0,002 USD pro Domain und Ereignis, ohne Abo.

Diese Seite gibt es auch [auf Englisch](/check-dmarc-record/). Für die übrige Absicherung: [Security-Header setzen](/de/security-header-setzen/) und [Uptime überwachen](/de/uptime-ueberwachen/). Alle deutschen Anleitungen stehen in [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Bricht fehlendes DMARC den Mailversand?

Nein. Ohne Eintrag haben Empfänger keine Policy von Ihnen und stellen die Mail wie bisher zu. Das Risiko liegt in die andere Richtung: Jeder kann Ihre Domain in den Umschlag schreiben, und nichts weist den Empfänger an, die Mail abzulehnen.

### Wie lange dauert es, bis eine Policy-Änderung greift?

So lange wie die TTL plus der Cache des Empfängers. Bei 3600 Sekunden prüfen Sie nach einer Stunde mit einem öffentlichen Resolver erneut. Berichte kommen täglich, die Wirkung zeigt sich über Tage.

### Brauche ich DKIM, wenn SPF korrekt ist?

Eines genügt, damit DMARC besteht, zwei überleben eine Weiterleitung. Eine weitergeleitete Nachricht behält die DKIM-Signatur und bricht den SPF-Pfad, eine Domain mit nur SPF sieht also Fehlschläge bei echter Mail.
