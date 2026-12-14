Bytespider ist der Crawler von ByteDance, dem Unternehmen hinter TikTok. ByteDance nennt für ihn keinen User-Agent und keine IP-Bereiche, und unabhängige Messungen zeigen, dass er sich nicht zuverlässig an `robots.txt` hält. Eine Sperre braucht deshalb zwei Ebenen: eine Regel in der Datei und eine Regel am Server.

## Was Bytespider ist, und was nicht

ByteDance beschreibt Bytepider in keiner eigenen Crawler-Dokumentation. Die Kennung steht in der gemeinsamen Liste `ai.robots.txt` auf GitHub, dort als Trainingscrawler geführt, mit dem Vermerk, dass er die Datei nicht respektiert. Fortune berichtete im Oktober 2024, der Crawler ignoriere `robots.txt`. TollBit hat im August 2026 Messungen aus der ersten Jahreshälfte veröffentlicht: Bytespider gehörte zu drei Agenten, die auf fast der Hälfte der europäischen Websites, die sie in der Datei nannten, auch gesperrte Adressen abriefen.

Zwei Dinge folgen daraus. Erstens ist eine Sperre in `robots.txt` eine Bitte, und diese Bitte wird nicht von allen befolgt. Zweitens ist eine Sperre auf Netzebene die einzige, die technisch wirkt. Sie kostet aber mehr Aufwand, weil sie die IP-Adresse braucht.

Und ein Punkt, der oft verwechselt wird: Bytespider hat nichts mit der Vorschau zu tun, die TikTok beim Teilen eines Links anzeigt. Dafür sind andere Agenten zuständig. Wer Bytepider sperrt, verliert keine Linkvorschau.

## Warum die Datei allein nicht reicht

`robots.txt` ist nach RFC 9309 ein Vorschlag, kein Zugriffsschutz. Die Datei sagt einem Crawler, was er darf; sie hindert ihn nicht daran, es trotzdem zu tun. Bei den großen Suchmaschinen funktioniert das, weil die Betreiber ein Interesse an der Regel haben. Bei einem Crawler ohne veröffentlichte Dokumentation ist dieses Interesse nicht belegt.

Dazu kommt die Ebene, die viele übersehen: Ihr Hoster. Hetzner sperrt seit 2026 auf Webhosting- und Managed-Server-Tarifen standardmäßig acht Crawler aus, darunter Bytespider, GPTBot und ClaudeBot. Der Webserver antwortet mit `403`, ein Browser bekommt dieselbe Seite normal. Kunden können die Sperre nicht selbst abschalten, nur der Support gibt einzelne Crawler frei. Wer also prüft, ob Bytepider zugelassen ist, muss beim Hoster nachsehen und nicht nur in der eigenen Datei.

| Ebene | Was Sie setzen | Was es bewirkt |
| --- | --- | --- |
| `robots.txt` | eigene Gruppe mit `Disallow: /` | eine Bitte, die befolgt werden kann |
| Webserver | `403` für den User-Agenten | der Abruf endet vor dem Inhalt |
| Hoster | Standardregel oder Support-Anfrage | gilt für alle Domains auf dem Tarif |

## Die Regel in robots.txt

Die Datei bekommt eine eigene Gruppe. `Disallow: /` in der Gruppe `User-agent: *` würde alle Crawler treffen, auch Googlebot, und das ist fast nie gewollt:

```
User-agent: Bytespider
Disallow: /

User-agent: *
Allow: /
```

Wichtig ist die Reihenfolge nicht, wichtig ist die Gruppenbildung. Jede Zeile mit `User-agent` beginnt eine neue Gruppe, und die Regeln darunter gelten nur für diese Gruppe. Ein `Disallow: /` unter `User-agent: *` trifft dagegen jeden Crawler, der nicht ausdrücklich genannt ist, und damit auch neue Agenten, die Sie noch nicht kennen.

Prüfen Sie nach der Änderung, ob Googlebot weiterhin `200` bekommt. Der Abruf mit einem fremden User-Agenten ist der schnellste Test, und wenn dabei `403` herauskommt, liegt die Ursache beim Hoster oder in einer Firewall-Regel.

## Die Regel am Server

Ohne veröffentlichte IP-Liste bleibt nur der User-Agent. Das ist unscharf, weil sich jede Zeichenfolge kopieren lässt, aber es ist besser als eine Bitte in einer Textdatei. In nginx sieht die Regel so aus:

```nginx
map $http_user_agent $blocked_bot {
    default 0;
    ~*Bytespider 1;
}

server {
    if ($blocked_bot) {
        return 403;
    }
}
```

In Apache genügt eine Zeile in der `.htaccess`, sofern `mod_rewrite` aktiv ist:

```apache
RewriteCond %{HTTP_USER_AGENT} Bytespider [NC]
RewriteRule ^ - [F]
```

Beide Regeln treffen nur den Namen. Ein Crawler, der einen anderen Namen wählt, kommt durch. Wer mehr will, braucht eine Liste der Adressen, und die gibt es für Bytespider nicht. Ein Block auf Verdacht trifft irgendwann einen Dienst, den Sie brauchen.

## Was eine Sperre kostet

Für die Google-Suche kostet sie nichts. Bytepider ist kein Crawler von Google, und eine Sperre ändert nichts an Indexierung oder Ranking. Auch die TikTok-Linkvorschau bleibt, weil sie über andere Agenten läuft.

Was Sie verlieren, ist die Möglichkeit, dass Inhalte in ByteDances Modellen und Produkten auftauchen. Ob das ein Verlust ist, hängt vom Publikum ab: Wer in Deutschland verkauft, wird den Unterschied selten messen können. Wer Inhalte lizenziert, sollte die Entscheidung bewusst treffen und nicht als Nebeneffekt einer allgemeinen Bot-Sperre.

Ein letzter Punkt: Etwa 15 Prozent der 10.000 meistbesuchten Websites sperren Bytepider in der Datei. Das ist eine der höchsten Quoten unter den KI-Crawlern, und sie sagt mehr über die Nervigkeit des Crawlers als über eine Strategie.

## So prüfen Sie es mit dem Agent-Readiness-Checker

1. Öffnen Sie den [Agent-Readiness-Checker](https://tools.codered-engine.workers.dev/de/agent-readiness) und tragen Sie eine Seite ein, die öffentlich bleiben soll.
2. Prüfen Sie den Abrufstatus für die genannten Agenten. Steht dort `403`, ist der Crawler schon jetzt gesperrt, und die Frage nach `robots.txt` erledigt sich.
3. Tragen Sie die Regel aus diesem Artikel ein und prüfen Sie erneut. Ein zweiter Lauf zeigt, ob die Änderung angekommen ist.
4. Wiederholen Sie die Prüfung nach jedem Wechsel des Hosters. Die Standardsperren unterscheiden sich stark.
5. Dokumentieren Sie die Entscheidung mit Datum. In sechs Monaten fragt jemand, warum der Crawler draußen ist.

Der Checker ist kostenlos. Wenn die Prüfung nach jedem Deployment laufen soll, übernimmt [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) den Abruf und die übrigen zehn Prüfungen für 30 USD pro 1.000 Seiten. Wie Sie einen Crawler sauber von einem anderen trennen, steht in [KI-Crawler in robots.txt](/de/ki-crawler-robots-txt/), und wie Sie echte von gefälschten Aufrufen unterscheiden, in [OpenAI-Crawler erkennen](/de/openai-crawler-pruefen/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Hält sich Bytespider an robots.txt?

ByteDance sagt dazu nichts Verlässliches, und die Messungen sind uneinheitlich. Behandeln Sie die Datei als Bitte und den Server als Sperre.

### Schadet die Sperre meinem Google-Ranking?

Nein. Bytepider ist kein Google-Crawler. Prüfen Sie nur, dass die Regel nicht versehentlich die Gruppe `User-agent: *` trifft, sonst sperren Sie Googlebot mit.

### Warum sehe ich den Crawler trotz Sperre im Log?

Weil ein `403` im Log steht, nicht im Nirwana. Der Abruf ist protokolliert, aber ohne Inhalt beantwortet. Zählen Sie für die Auswertung nur Antworten mit Status `200`.
