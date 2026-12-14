Ein Aufruf mit `GPTBot` im User-Agent beweist nicht, dass OpenAI Ihre Seite liest. Jede Zeichenfolge lässt sich kopieren, und ein Scraper aus einem Rechenzentrum schreibt sie in seine Anfrage, wenn er unauffällig wirken will. Prüfen Sie stattdessen die Herkunft: Für jeden der vier OpenAI-Agenten gibt es eine eigene Liste mit IP-Bereichen, und der Abgleich dauert weniger als eine Minute.

## Vier Agenten mit vier Aufgaben

OpenAI dokumentiert vier Web-Agenten, und jeder hat eine andere Aufgabe. Eine Sperre wirkt deshalb je nach Agent anders, und die IP-Liste ist für jeden eine eigene Datei.

| Agent | Aufgabe | robots.txt | Veröffentlichte Liste |
| --- | --- | --- | --- |
| `GPTBot` | Sammelt Inhalte, die für das Training der Modelle genutzt werden können | wird befolgt | `openai.com/gptbot.json` |
| `OAI-SearchBot` | Baut den Index, aus dem die Suche in ChatGPT Seiten zeigt und zitiert | wird befolgt | `openai.com/searchbot.json` |
| `ChatGPT-User` | Ruft eine Seite ab, wenn eine Person in ChatGPT danach fragt | kann laut OpenAI nicht greifen | `openai.com/chatgpt-user.json` |
| `OAI-AdsBot` | Prüft Seiten, die als Anzeige bei ChatGPT eingereicht wurden | nicht zugesagt | `openai.com/adsbot.json` |

Für die Sichtbarkeit zählt `OAI-SearchBot`: Wer ihn aussperrt, fehlt in den Suchantworten, kann aber weiter als Navigationslink erscheinen. OpenAI nennt für eine Änderung an dieser Datei etwa 24 Stunden, bis sie greift. `GPTBot` betrifft nur das Training. Ein Block dort kostet keine Zitate, ändert aber auch nichts an einer Seite, die aus anderen Gründen nicht gelesen wird.

## Warum der User-Agent allein nichts beweist

Zwei Gründe. Erstens ist die Zeichenfolge frei wählbar. Wer sich als `GPTBot` ausgibt, bekommt in vielen Konfigurationen genau die Ausnahme, die eigentlich für OpenAI gedacht war. Zweitens ändert sich die Zeichenfolge selbst: OpenAIs Dokumentation nennt `GPTBot/1.4` als Beispiel und schreibt dazu, dass sich die Versionsnummer ändern kann. Eine Regel, die auf den genauen String passt, fällt beim nächsten Update um.

Für `robots.txt` ist das kein Problem, weil dort der Produktname verglichen wird. RFC 9309 legt fest, dass der Vergleich ohne Rücksicht auf Groß- und Kleinschreibung läuft, also trifft `User-agent: GPTBot` auch `GPTBot/1.4`. Im Server-Log sieht die Zeile dann so aus:

```
Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.4; +openai.com/gptbot
```

Das ist eine Behauptung des Clients. Die Prüfung braucht die zweite Angabe: die IP-Adresse.

## Die IP gegen die veröffentlichte Datei prüfen

Die Datei ist klein und lässt sich direkt ansehen:

```bash
curl -sL https://openai.com/gptbot.json | head -n 12
```

Sie enthält ein Feld `creationTime` und eine Liste `prefixes` mit Einträgen wie `"ipv4Prefix": "20.171.206.0/24"`. Das Datum ist der wichtigste Teil: Es sagt, wie alt die Liste ist. Beim Schreiben dieses Textes stammte die GPTBot-Datei vom 22. September 2026, die Datei für `OAI-SearchBot` vom 2. Januar 2026. Kopieren Sie die Bereiche deshalb nicht einmal in eine Firewall, sondern lesen Sie sie bei jeder Prüfung neu.

Der Abgleich selbst sind fünf Zeilen:

```bash
IP="20.171.206.10"
curl -sL https://openai.com/gptbot.json \
  | python3 -c 'import json,ipaddress,sys
ip = ipaddress.ip_address(sys.argv[1])
data = json.load(sys.stdin)
print(any(ip in ipaddress.ip_network(p["ipv4Prefix"]) for p in data["prefixes"] if p.get("ipv4Prefix")))' "$IP"
```

Antwortet das Skript mit `True`, liegt die Adresse in einem von OpenAI veröffentlichten Bereich. Bei `False` hat der Client nur den Namen kopiert.

Dasselbe Muster gilt für die anderen Anbieter, mit einem Unterschied: Anthropic führt alle drei Agenten (`ClaudeBot`, `Claude-SearchBot`, `Claude-User`) in einer gemeinsamen Datei unter `claude.com/crawling/bots.json`, ohne Zuordnung pro Agent. Wer dort eine Adresse findet, weiß also, dass der Aufruf von Anthropic kommt, aber nicht, welcher Agent es war. Perplexity veröffentlicht zwei getrennte Dateien, `perplexity.ai/perplexitybot.json` und `perplexity.ai/perplexity-user.json`.

## Ein Beispiel aus einem Server-Log

Zwei Zeilen aus demselben Tag, beide behaupten, GPTBot zu sein:

```
20.171.206.44 - - [10/Dec/2026:09:14:02 +0100] "GET /preise/ HTTP/1.1" 200 18342 "-" "… compatible; GPTBot/1.4; +openai.com/gptbot"
45.155.204.11 - - [10/Dec/2026:09:20:51 +0100] "GET /preise/ HTTP/1.1" 200 18342 "-" "… compatible; GPTBot/1.4; +openai.com/gptbot"
```

Die erste Adresse liegt in `20.171.206.0/24` und damit in der veröffentlichten Liste. Die zweite liegt in keinem der Bereiche, und ein Abruf derselben Seite acht Minuten später ist für einen Trainingscrawler ungewöhnlich. Das ist kein OpenAI-Aufruf, sondern ein fremder Client mit kopiertem Namen.

Die richtige Reaktion unterscheidet sich: Für die erste Zeile braucht es eine Ausnahme in der Firewall, falls sie mit `403` beantwortet wird. Für die zweite Zeile hilft eine Regel auf IP-Ebene, nicht auf User-Agent-Ebene, denn eine Sperre nach Namen trifft beide Zeilen. Details zu den Regeln selbst stehen in [KI-Crawler in robots.txt](/de/ki-crawler-robots-txt/).

## Was aus dem Ergebnis folgt

Vier Fälle sind häufig, und jeder hat eine andere Antwort:

- **Echte Aufrufe bekommen `403`.** Eine WAF-Regel oder ein Bot-Schutz beim Hoster weist den Agenten ab, obwohl `robots.txt` ihn erlaubt. Tragen Sie die veröffentlichten Bereiche als Ausnahme ein und protokollieren Sie die Anfragen weiter.
- **Fremde Clients tragen KI-Namen.** Sperren Sie die IP oder das Netz, nicht den Namen. Sonst verlieren Sie den echten Agenten mit.
- **Es kommen nur Aufrufe der Startseite.** Der Bot findet die Unterseiten nicht. Prüfen Sie die interne Verlinkung und die Sitemap, bevor Sie über Inhalte nachdenken.
- **Es kommt gar kein OpenAI-Aufruf.** Dann liegt das Problem vor dem Log: eine `Disallow`-Regel, ein Hoster mit Standardsperre oder eine Weiterleitungskette. Der Zustand einer Seite in ChatGPT hängt an genau dieser Kette, die [Warum ChatGPT meine Website nicht sieht](/de/chatgpt-sieht-website-nicht/) Schritt für Schritt durchgeht.

## So prüfen Sie es mit dem Agent-Readiness-Checker

1. Öffnen Sie den [Agent-Readiness-Checker](https://tools.codered-engine.workers.dev/de/agent-readiness).
2. Tragen Sie die URL einer Unterseite ein, nicht die Startseite. Der Abruf einer Unterseite zeigt, ob der Bot den Weg dorthin findet.
3. Lesen Sie das Ergebnis von oben nach unten. Blockierte Abrufe stehen vor allen Feinheiten.
4. Vergleichen Sie das Ergebnis mit dem Log-Abgleich oben. Stimmen beide überein, ist die Ursache gefunden.
5. Wiederholen Sie den Lauf nach jeder Änderung an `robots.txt` oder an der Firewall.

Der Checker arbeitet ohne Konto und ohne Schlüssel. Wenn Sie alle elf Prüfungen in einem Bericht brauchen, mit Punktzahl und Reihenfolge der Korrekturen, übernimmt das der [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) für 0,03 USD pro Website. Einen Überblick über alle deutschen Artikel und Prüfungen gibt die Seite [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Reicht es, den User-Agenten zu sperren?

Nein. Eine Sperre nach Namen trifft den echten Agenten und jeden, der den Namen kopiert, und sie lässt jeden durch, der einen anderen Namen wählt. Prüfen Sie die IP und sperren Sie fremde Clients auf Netzebene.

### Warum fehlt OpenAI im Log, obwohl nichts gesperrt ist?

Häufig antwortet der Server mit `403` oder `429`, ohne dass eine Regel in `robots.txt` sichtbar wäre. Ein Bot-Schutz beim Hoster reicht dafür aus. Prüfen Sie einen Abruf mit dem User-Agent des Agenten und vergleichen Sie den Statuscode.

### Ändern sich die IP-Bereiche?

Ja, und die Dateien tragen dafür ein eigenes Datum. Lesen Sie die Liste bei jeder Prüfung neu, statt Bereiche in eine Firewall zu kopieren und dort zu vergessen.
