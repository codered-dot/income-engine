# 04 — Germany, Europe and company profiles (6 + 2 bonus channels)

German copy is written for DACH payments, e-commerce and engineering readers. Replace `{SITE}`, `{API}`, `{REPO}`, `{NPM}`, `{SPEC}` first. No cold email: use only official contribution forms or profile pages; where a site offers only an editor email, the step is marked "Master decides".

---

## 34. XING — German professional post

**Where:** XING profile/news feed for CodeRed (create or use brand profile; XING has no anonymous company page, so use a brand-named profile, never Master's real name)
**Angle:** German payments and e-commerce decision makers; short, factual, question first.
**Exact copy:**
> **KI-Agent kauft falsch ein – wer zahlt?**
>
> Agentische Bestellungen auf Forter-Netzwerken lagen am Ende der letzten 90 Tage (17. September – 15. Dezember 2026) beim 9,4-Fachen des Niveaus der ersten Woche (Durchschnitt 233 US-Dollar, 80 Prozent Scraper-Agenten). Anthemis nennt zwei offene Schichten; eine davon ist die Frage, wer zahlt, wenn ein autorisierter Agent das Falsche kauft. SUERF Policy Brief Nr. 1635 schreibt, dass Nutzer keinen einzigen, klar benannten Weg haben, einen falschen Agentenkauf korrigieren zu lassen.
>
> Ich habe MandateScope gebaut: einen offenen Standard für den Nachweis. Ein Mensch signiert ein Ausgabenmandat (Händler, Limits, Artikel, Gültigkeit, Freigabeschwelle). Klarer Code prüft den Kauf dagegen. Ein versiegeltes Beweispaket wird zur Entscheidung: Kunde trägt, Händler trägt, Aufteilung an der Grenze oder manuelle Prüfung. Kein Modell im Entscheidungspfad.
>
> Open Source (MIT), CLI, API und MCP-Server. Hosted Review: 2 US-Dollar pro Fall, sobald die Bezahlschranke geöffnet ist.
>
> Es ist eine Beweis- und Ausgleichsrichtlinie für private Streitfälle, keine Rechtsberatung. Kartennetzwerk-Regeln und geltendes Recht gehen vor.
>
> Spec und Code: {REPO}
>
> Händler, PSPs und Chargeback-Teams: Welche Beweisfelder fehlen? #AgenticCommerce #Payments #Chargebacks #KI

**Steps:** 1) Create a brand-named XING profile for CodeRed (no real name, no photo of a person). 2) Publish the post as a feed post. 3) Reply to comments in German. 4) No sales DMs.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 35. Entwickler.de — German guest article pitch

**Where:** https://entwickler.de (Gastbeitrag / Kontaktformular on the site)
**Angle:** Engineering readers: canonical JSON, Ed25519 envelopes without dependencies, conformance vectors, why no LLM in a legal-adjacent decision.
**Exact copy (pitch via the site form):**
> **Betreff:** Gastbeitragsvorschlag: Warum im Streitfall um KI-Agenten kein LLM entscheiden sollte
>
> **Text:** Ich schlage einen technischen Gastbeitrag für entwickler.de vor: "MandateScope: Ein deterministischer Beweisstandard für Käufe von KI-Agenten". Der Artikel zeigt, wie man mit Node ohne Abhängigkeiten (Ed25519, kanonisches JSON, SHA-256-versiegelte Beweispakete) prüft, ob ein Agentenkauf innerhalb eines signierten Mandats liegt, und wie eine Regelrichtlinie (MS-POLICY-1) den Streitwert zwischen Kunde und Händler aufteilt oder an die manuelle Prüfung gibt. Kernpunkt: Warum eine deterministische Funktion mit Konformitätsvektoren für einen Streitfall geeigneter ist als eine Modellantwort. Länge ca. 1.200 Wörter, Codebeispiele aus dem MIT-lizenzierten Repository: {REPO}. Keine Rechtsberatung. Wenn das Thema passt, liefere ich den Text über die offizielle Einreichung.

**Steps:** 1) Find "Gastbeitrag" or the contact/community form on entwickler.de. 2) Paste the pitch and send through the form only. 3) If the only option is an editor's email address, stop and record "Master decides". 4) On acceptance, submit the German article (title + 6 rules + code block + disclaimer).
**Status:** NEEDS ACCOUNT/FORM. No cold email.

---

## 36. Onlinehändler-News — German e-commerce pitch

**Where:** https://www.onlinehaendler-news.de (Gastbeitrag / Kontakt)
**Angle:** Online retailers: what to save when shopping agents order, and what a chargeback looks like.
**Exact copy (pitch):**
> **Betreff:** Gastbeitrag: Wenn der Shopping-Agent bestellt und der Kunde widerspricht – welche Nachweise braucht der Händler?
>
> **Text:** Agentische Bestellungen wachsen schnell (Forter: am Ende der letzten 90 Tage das 9,4-Fache der ersten Woche, 80 Prozent Scraper-Agenten). Für Händler entsteht eine neue Lücke im Rückbuchungsprozess: Der Kunde sagt, sein Agent habe das nicht kaufen dürfen; der Shop hat nur die Bestellung. Mein Gastbeitrag stellt einen offenen Standard vor, mit dem Händler und Agentenplattformen vor dem Kauf ein signiertes Mandat des Kunden prüfen und ein versiegeltes Beweispaket sichern. Die Richtlinie MS-POLICY-1 regelt, wer den Betrag trägt: Kunde, Händler, Aufteilung an der Grenze oder manuelle Prüfung. Kein Modell im Entscheidungspfad, Open Source. Klar gekennzeichnet als Beweisrichtlinie, keine Rechtsberatung; Kartennetzwerk-Regeln gehen vor. Code: {REPO}. Ich reiche über das offizielle Gastbeitrags-/Kontaktformular ein.

**Steps:** 1) Use the site's guest-article/contact form only. 2) On acceptance, write 600–800 words in German with a checklist of evidence fields. 3) No phone calls, no follow-up emails; one form submission only.
**Status:** NEEDS FORM/PITCH. No cold email.

---

## 37. Payment & Banking — German payments pitch

**Where:** https://paymentandbanking.com (Gastbeitrag / Kontakt)
**Angle:** Payments professionals: chargeback evidence, mandates, x402 and card-network rules side by side.
**Exact copy (pitch):**
> **Betreff:** Gastbeitrag: Agenten-Zahlungen und Chargebacks – ein offener Beweisstandard für die Lücke nach der Autorisierung
>
> **Text:** Laut Sekundärbericht behandelt Visa-Regel 4.1.23.10 den Agentic Payment Provider als Cardholder; AP2 beschreibt die Prüfung von Mandaten im Streitfall (ohne Zuordnungsregel); Mastercard Agent Pay arbeitet mit Verifiable Intent. In der Praxis landet der Streit oft beim Händler, dem der Nachweis fehlt, was der Kunde erlaubt hat. Ich stelle MandateScope vor: ein offenes Mandats- und Beweispaket (Ed25519, kanonisches JSON, SHA-256-Siegel) und die Richtlinie MS-POLICY-1, die deterministisch zuordnet: Kunde trägt, Händler trägt, Aufteilung an der Grenze oder manuelle Prüfung. Dazu ein offenes, anonymisiertes Präzedenzregister. Kein Modell im Entscheidungspfad; keine Rechtsberatung; Kartenregeln und Recht gehen vor. Open Source, MIT: {REPO}. Länge ca. 800 Wörter.

**Steps:** 1) Submit through the official guest-article form on paymentandbanking.com. 2) If only an editorial email exists, record "Master decides" and do not send. 3) On acceptance send the finished German article with the disclaimer.
**Status:** NEEDS FORM/PITCH. No cold email.

---

## 38. F6S — company profile

**Where:** https://www.f6s.com (create company profile)
**Angle:** Startup directory profile for CodeRed Engineering and the MandateScope product; helps press and accelerators find the standard.
**Exact copy:**
> **Company:** CodeRed Engineering
> **Website:** `{SITE}`
> **Tagline:** Open evidence standard for who pays when an AI agent buys wrong.
> **Description:** CodeRed Engineering builds free and paid tools for the agent economy. MandateScope is an open standard (MS/1) and deterministic verifier for agent-initiated purchases: signed mandates, sealed evidence bundles, policy MS-POLICY-1, anonymised precedent register. MIT-licensed engine, CLI, API and MCP server. Hosted dispute review: $2 per case via x402 or team API key when the pay door opens. Not legal advice.
> **Industry:** Financial Technology, Developer Tools, Artificial Intelligence
> **Stage:** Pre-seed / Bootstrapped

**Steps:** 1) Create F6S account as CodeRed. 2) Create company profile with the copy and links. 3) Do not apply to paid programs or accelerators without Master's decision.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## 39. Crunchbase — company profile

**Where:** https://www.crunchbase.com (Create profile, free)
**Angle:** Entity record that makes the standard citable by journalists and payments analysts.
**Exact copy:**
> **Name:** CodeRed Engineering
> **Short description:** Open tools and standards for the agent economy; maker of MandateScope.
> **Long description:** CodeRed Engineering publishes MandateScope, an open evidence standard (MS/1) and deterministic scope verifier for AI-agent purchases. A principal signs an Ed25519 spending mandate; plain code checks purchases against limits, merchants, items and approval thresholds; sealed evidence bundles become dispute determinations under policy MS-POLICY-1 (principal bears, merchant bears, split at the cap, human review). The engine is MIT-licensed with CLI, HTTP API and stdio MCP server. A hosted dispute review and an anonymised precedent register are in pre-launch. Not legal advice.
> **Categories:** Artificial Intelligence, Payments, Fintech, Open Source, Developer Tools
> **Website:** `{SITE}` · **LinkedIn:** company page URL

**Steps:** 1) Sign in / create free Crunchbase account as CodeRed. 2) Create the organisation profile (no funding claims; state bootstrapped). 3) Use only the official name and brand email.
**Status:** NEEDS ACCOUNT + DEPLOY.

---

## Bonus channel A. Reddit r/legaltech — legal-tech angle

**Where:** https://www.reddit.com/r/legaltech/
**Angle:** Legal technologists care about evidence standards, chain of custody and private dispute resolution.
**Exact copy:**
> **Title:** An open evidence standard for AI-agent purchase disputes (private policy, not legal advice)
>
> **Body:** Agentic purchases raise a concrete evidence problem: a merchant has a payment record, a buyer has a prompt, and the authorised scope lives nowhere both sides can verify. I published MandateScope: signed mandates (Ed25519), sealed evidence bundles (SHA-256), a few rules-as-code (MS-POLICY-1) that allocate the amount or send weak evidence to human review, and an anonymised precedent register. It is deliberately not a legal decision and not legal advice; it is an opt-in evidence-allocation policy for private resolution while card-network rules and law prevail. Legal-tech question: what chain-of-custody or admissibility gaps would you flag in the bundle format? Spec: {SPEC}. Code: {REPO}. I built this.

**Steps:** 1) Read r/legaltech rules; text post. 2) Reply to substantive critiques. 3) Record any requested changes as GitHub issues.
**Status:** NEEDS ACCOUNT.

---

## Bonus channel B. Agentic Commerce Protocol (ACP) — GitHub Discussion on issue #303

**Where:** https://github.com/agentic-commerce-protocol/agentic-commerce-protocol/issues/303 (ATDRP dispute-resolution SEP thread)
**Angle:** Technical contribution, not promotion: offer the open policy, conformance vectors and reference implementation to the ATDRP discussion on dispute records and determinations.
**Exact copy (comment):**
> Reading the ATDRP draft, I built a small open reference that touches the same dispute flow from the evidence side and I would like the working group's critique. MandateScope (MS/1) defines an Ed25519-signed mandate, a SHA-256-sealed evidence bundle, and a deterministic policy (MS-POLICY-1) that maps an evaluation to PRINCIPAL_BEARS / MERCHANT_BEARS / SPLIT / HUMAN_REVIEW. It returns per-finding reason codes with rule citations, checks principal-signed approvals bound to one purchase, detects tampered or inconsistent evidence, and ships nine conformance vectors (fixed public test keys). Two questions for this group: (1) should a determination record include the cap-split amounts (authorized vs excess) as separate fields rather than a single adjustment amount? (2) for approval thresholds, is "approval must not postdate the purchase (plus clock skew)" the right binding rule? Spec and vectors: {REPO}/tree/main/mandatescope. It is not legal advice and defers to card-network rules. Happy to adapt field names to ATDRP if useful.

**Steps:** 1) Post the comment in the issue thread; it must be a real technical contribution. 2) Answer replies. 3) Never link the paid door in protocol threads.
**Status:** READY once `{REPO}` is public (it is); Master fires with the CodeRed GitHub account.
