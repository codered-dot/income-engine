KI-Sichtbarkeit lässt sich messen, aber nicht als eine Zahl. Vier Messungen sind ohne bezahltes Werkzeug möglich: Crawler-Aufrufe im Server-Log, Verweise aus KI-Diensten in der Auswertung, ein fester Fragensatz und der Abrufstatus der Seiten. Jede hat eine Grenze, und wer die Grenze nicht nennt, verkauft eine Genauigkeit, die es nicht gibt.

## Was sich messen lässt und was nicht

Ein Anbieter, der „mehr KI-Sichtbarkeit“ meldet, meint meist eine seiner vier Größen, ohne zu sagen welche. Die Unterscheidung ist der erste Schritt, weil die Zahlen nicht austauschbar sind:

| Messung | Was sie zeigt | Grenze |
| --- | --- | --- |
| Crawler-Aufrufe | ob ein Agent die Seite abruft | sagt nichts über Zitate |
| Verweise aus KI-Diensten | wie viele Menschen den Link öffnen | die meisten Antworten werden ohne Klick gelesen |
| Fester Fragensatz | ob der Name in Antworten vorkommt | eine Antwort ist ein Beispiel, keine Rate |
| Abrufstatus und Index | ob die Seite überhaupt lesbar ist | sagt nichts über Auswahl |

Wer nur eine dieser Zahlen berichtet, berichtet nicht Sichtbarkeit, sondern einen Ausschnitt. Ein Bericht sollte immer sagen, welche Größe er misst, sonst lässt sich eine Veränderung nicht einordnen.

## Messung 1: Crawler-Aufrufe im Server-Log

Die einfachste Messung ist die, die niemand fälschen kann: Steht der Agent im Log? Filtern Sie die Zeilen nach den Kennungen, und zählen Sie nur Antworten mit Status `200`:

```bash
zcat /var/log/nginx/access.log.*.gz \
  | grep -Ei 'OAI-SearchBot|ChatGPT-User|PerplexityBot|ClaudeBot|Claude-User|GPTBot' \
  | awk '$9 == 200 {print $1, $7}' \
  | sort | uniq -c | sort -rn | head -n 20
```

Das Ergebnis zeigt, welche Agenten welche Seiten abrufen. Zwei Muster sind aussagekräftig: Ruft ein Suchagent nur die Startseite ab, findet er die Unterseiten nicht. Ruft er dieselbe Seite mehrfach am Tag ab, ist die Seite wichtig für ihn, und ein Fehler dort kostet mehr.

Die Grenze: Ein `200` im Log beweist nur, dass der Inhalt ausgeliefert wurde. Ob er in einer Antwort verwendet wurde, steht dort nicht. Und ein Aufruf mit einer kopierten Kennung zählt mit, wenn Sie nicht zusätzlich die IP prüfen.

## Messung 2: Verweise aus KI-Diensten

Jeder Link aus einer Antwort trägt einen Referrer. In der Auswertung ist das eine Zeile pro Dienst:

| Referrer | Dienst |
| --- | --- |
| `chatgpt.com`, `chat.openai.com` | ChatGPT |
| `perplexity.ai` | Perplexity |
| `copilot.microsoft.com` | Microsoft Copilot |
| `claude.ai` | Claude |
| `gemini.google.com` | Gemini |

Legen Sie dafür ein festes Segment an, dann ist die Zahl jederzeit abrufbar. Die Grenze ist die Größe: Die absoluten Zahlen sind klein, und viele Antworten werden gelesen, ohne dass jemand klickt. Ein Rückgang ist deshalb kein Beweis für weniger Sichtbarkeit. Wer die Zahl über Wochen vergleicht, sieht trotzdem eine Richtung, und die genügt für die Frage, ob eine Änderung etwas bewegt hat.

## Messung 3: Ein fester Fragensatz

Der einzige Weg, Zitate zu messen, führt über Fragen. Schreiben Sie zehn Fragen auf, die ein Kunde stellen würde, und stellen Sie sie in derselben Reihenfolge in ChatGPT, Perplexity und der KI-Übersicht von Google. Notieren Sie für jede Antwort drei Dinge: Wird Ihr Name genannt, wird Ihre Seite als Quelle verlinkt, und wen nennt das System stattdessen.

Die Bedingungen müssen vergleichbar bleiben: gleiche Fragen, gleiche Sprache, gleiche Woche, gleiches Konto oder ein frisches ohne Verlauf. Eine einzelne Antwort ist immer nur ein Beispiel. Erst zehn Fragen über vier Wochen ergeben ein Muster, und auch das nur für Ihre zehn Fragen. Ein Werkzeug, das mit 25 Prompts wirbt, hat dasselbe Problem in größerem Maßstab.

## Messung 4: Abrufstatus und Index

Bevor Sie Zitate zählen, prüfen Sie, ob die Seite überhaupt lesbar ist. Drei Fehler machen jede andere Messung wertlos: eine `noindex`-Angabe, ein `403` für den Agenten und ein Inhalt, der nur im Browser entsteht. Der kostenlose [Scan](https://tools.codered-engine.workers.dev/de/scan) prüft alle drei in einem Lauf. Die Grenze dieser Messung ist die andere Richtung: Eine lesbare Seite ist nicht automatisch eine zitierte Seite.

## Ein durchgearbeitetes Protokoll

Legen Sie eine Tabelle an, in der jede Zeile eine Woche ist. Die Zellen bleiben leer, bis Sie die Zahl erhoben haben; geschätzte Werte gehören nicht hinein.

| Woche | Aufrufe Suchagenten | Verweise aus KI-Diensten | Nennungen bei 10 Fragen | Seiten mit Fehler |
| --- | --- | --- | --- | --- |
| 1 | Anzahl aus dem Log | Anzahl aus der Auswertung | Anteil der Antworten | Anzahl aus dem Scan |
| 2 | dieselbe Zählung | dieselbe Zählung | dieselben Fragen | derselbe Scan |
| 3 | nach der Änderung | nach der Änderung | dieselben Fragen | nach der Änderung |
| 4 | Vergleich mit Woche 1 | Vergleich mit Woche 1 | Vergleich mit Woche 1 | Vergleich mit Woche 1 |

Nach vier Wochen wissen Sie drei Dinge: ob die Agenten die geänderten Seiten abrufen, ob die Fehler verschwunden sind und ob der Name in den Antworten häufiger vorkommt. Wenn nur die erste Zahl steigt, ist die Technik in Ordnung und die Auswahl noch nicht. Wenn keine Zahl steigt, prüfen Sie zuerst den Abrufstatus und danach den ersten Absatz der Seite.

## So prüfen Sie es mit dem AgentReady Audit

1. Öffnen Sie den [Agent-Readiness-Checker](https://tools.codered-engine.workers.dev/de/agent-readiness) und prüfen Sie die drei Seiten, die in den Antworten fehlen. Nehmen Sie nicht die Startseite.
2. Beheben Sie zuerst alles, was den Abruf verhindert. Ohne `200` für den Agenten ist jede weitere Messung verschwendet.
3. Schreiben Sie die Antwort in den ersten Absatz der Seite. Eine Passage, die die Frage in zwei Sätzen beantwortet, ist die Grundlage für ein Zitat.
4. Führen Sie das Protokoll aus dem Abschnitt oben vier Wochen lang. Eine Woche sagt nichts.
5. Vergleichen Sie am Ende die vier Zahlen, nicht eine. Der Bericht, den Sie daraus bauen, ist ehrlicher als jede Punktzahl.

Der Checker ist kostenlos. Wenn Sie alle elf Prüfungen in einem Bericht brauchen, mit Punktzahl und Reihenfolge der Korrekturen, übernimmt das der [AgentReady Audit](https://actorlanding.codered-engine.workers.dev/de/agentready-audit) für 0,03 USD pro Website. Warum der Abruf zuerst scheitert, steht in [Warum ChatGPT meine Website nicht sieht](/de/chatgpt-sieht-website-nicht/), und was eine Seite für eine KI-Übersicht mitbringen muss, in [In Google AI Overviews erscheinen](/de/google-ai-overviews/). Alle deutschen Anleitungen stehen in der Übersicht [KI-Sichtbarkeit auf Deutsch](/de/ki-sichtbarkeit/).

## FAQ

### Welche Zahl sollte ich zuerst erheben?

Den Abrufstatus. Wenn der Agent die Seite nicht bekommt, sind alle anderen Zahlen null, und die Ursache liegt vor dem Inhalt.

### Warum schwanken die Nennungen so stark?

Weil Antworten von Formulierung, Verlauf, Standort und Modell abhängen. Ein einzelner Lauf ist ein Beispiel. Vergleichen Sie deshalb nur Läufe mit denselben Fragen unter ähnlichen Bedingungen.

### Kann ich KI-Sichtbarkeit mit einem Tool bewerten lassen?

Ja, aber lesen Sie, was das Tool misst. Ein Sichtbarkeitsindex über Millionen von Prompts ist ein Modell, kein Messwert für Ihre zehn Kundenfragen. Für eine Entscheidung reicht oft das eigene Protokoll.
