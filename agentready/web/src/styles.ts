export const CSS = `
:root {
  --bg: #0b0d12;
  --panel: #12161d;
  --panel-2: #171c24;
  --line: #252c36;
  --ink: #f5f7ef;
  --muted: #a3ad9f;
  --lime: #c6f24e;
  --cyan: #7ee0c0;
  --amber: #ffd166;
  --red: #ff5d5d;
  --radius: 16px;
  --font: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --mono: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace;
}

*, *::before, *::after { box-sizing: border-box; }

html { color-scheme: dark; scroll-behavior: smooth; -webkit-text-size-adjust: 100%; }

body {
  margin: 0;
  background:
    radial-gradient(900px 520px at 85% -10%, rgba(198, 242, 78, 0.10), transparent 60%),
    radial-gradient(760px 420px at -5% 5%, rgba(126, 224, 192, 0.06), transparent 55%),
    var(--bg);
  color: var(--ink);
  font-family: var(--font);
  font-size: 16px;
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

a { color: var(--lime); text-underline-offset: 3px; }
a:hover { color: #dfff8f; }
img { max-width: 100%; height: auto; }
button, input { font: inherit; }
strong { font-weight: 700; }

:focus-visible {
  outline: 2px solid var(--lime);
  outline-offset: 3px;
  border-radius: 4px;
}

.sr-only {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0;
}

.skip {
  position: absolute; left: -9999px; top: 12px; z-index: 100;
  background: var(--lime); color: var(--bg); padding: 10px 16px;
  border-radius: 10px; font-weight: 700; text-decoration: none;
}
.skip:focus { left: 16px; }

.wrap { width: min(1080px, 100% - 40px); margin-inline: auto; }

.site-header {
  position: sticky; top: 0; z-index: 20;
  background: rgba(11, 13, 18, 0.82);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--line);
}
.site-header .wrap {
  display: flex; align-items: center; justify-content: space-between; gap: 16px;
  min-height: 64px;
}
.logo {
  display: inline-flex; align-items: center; gap: 8px;
  color: var(--ink); text-decoration: none; font-weight: 800;
  letter-spacing: -0.03em; font-size: 20px;
}
.logo-mark {
  width: 22px; height: 22px; border-radius: 7px;
  background: var(--lime); display: inline-grid; place-items: center;
  color: var(--bg); font-size: 13px; font-weight: 900;
}
.site-nav { display: flex; align-items: center; gap: 20px; }
.site-nav a {
  color: var(--muted); text-decoration: none; font-size: 14px; font-weight: 550;
  padding: 8px 0;
}
.site-nav a:hover { color: var(--ink); }
.site-nav .nav-cta {
  color: var(--bg); background: var(--lime); border-radius: 10px;
  padding: 8px 14px; font-weight: 700;
}
.site-nav .nav-cta:hover { color: var(--bg); filter: brightness(1.06); }

.hero { padding: clamp(48px, 8vw, 92px) 0 12px; }
.eyebrow {
  margin: 0 0 14px; color: var(--lime); font-size: 12px; font-weight: 750;
  letter-spacing: 0.14em; text-transform: uppercase;
}
h1 {
  margin: 0 0 20px; font-size: clamp(38px, 7.2vw, 74px);
  line-height: 1.01; letter-spacing: -0.05em; max-width: 15ch;
}
.lede {
  margin: 0; max-width: 62ch; color: var(--muted);
  font-size: clamp(17px, 2vw, 21px); line-height: 1.5;
}
.lede strong { color: var(--ink); }

.audit-form {
  display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end;
  max-width: 700px; margin-top: 30px; padding: 10px;
  background: var(--panel); border: 1px solid var(--line);
  border-radius: 18px; box-shadow: 0 24px 60px rgba(0, 0, 0, 0.28);
}
.audit-form:focus-within { border-color: #3c4a2c; }
.field { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.field label {
  padding-left: 10px; color: var(--muted); font-size: 11px; font-weight: 700;
  letter-spacing: 0.1em; text-transform: uppercase;
}
.field input {
  width: 100%; min-height: 48px; padding: 6px 10px;
  background: transparent; border: 0; color: var(--ink);
  font-size: 17px; letter-spacing: -0.01em;
}
.field input::placeholder { color: #6b756b; }
.field input:focus { outline: none; }

.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 48px; padding: 0 20px; border-radius: 12px;
  border: 1px solid transparent; background: var(--lime); color: var(--bg);
  font-weight: 750; font-size: 15px; text-decoration: none; cursor: pointer;
  transition: transform 0.12s ease, filter 0.12s ease, background 0.12s ease;
}
.btn:hover { filter: brightness(1.06); color: var(--bg); }
.btn:active { transform: translateY(1px); }
.btn[disabled] { opacity: 0.6; cursor: progress; }
.btn-secondary {
  background: transparent; color: var(--ink); border-color: var(--line);
}
.btn-secondary:hover { color: var(--ink); background: var(--panel-2); }
.btn-small { min-height: 38px; padding: 0 14px; font-size: 13.5px; border-radius: 10px; }

.form-note { margin: 12px 0 0; color: var(--muted); font-size: 13px; max-width: 62ch; }

.alert {
  margin: 18px 0 0; max-width: 700px; padding: 12px 16px;
  background: #2a1414; border: 1px solid #5a2a2a; border-left: 3px solid var(--red);
  border-radius: 10px; color: #ffd7d7; font-size: 14.5px;
}
.alert a { color: #ffd7d7; }

.stats { display: flex; flex-wrap: wrap; gap: 8px 26px; margin: 22px 0 0; color: var(--muted); font-size: 13.5px; }
.stats span { display: inline-flex; align-items: center; gap: 7px; }
.stats strong { color: var(--ink); font-variant-numeric: tabular-nums; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--lime); display: inline-block; }

.proofs {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 14px; margin: 54px 0 0;
}
.proof {
  margin: 0; padding: 22px; background: var(--panel);
  border: 1px solid var(--line); border-radius: var(--radius);
}
.proof-number { color: var(--lime); font-family: var(--mono); font-size: 12px; font-weight: 700; }
.proof h3 { margin: 10px 0 6px; font-size: 17.5px; letter-spacing: -0.02em; }
.proof p { margin: 0; color: var(--muted); font-size: 14.5px; }

.section { padding: clamp(40px, 6vw, 64px) 0 0; }
.section-title {
  margin: 0 0 10px; font-size: clamp(26px, 3.6vw, 38px);
  letter-spacing: -0.035em; line-height: 1.1;
}
.section-lede { margin: 0 0 22px; max-width: 62ch; color: var(--muted); font-size: 15.5px; }

.checks-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1px; background: var(--line); border: 1px solid var(--line);
  border-radius: var(--radius); overflow: hidden;
}
.check-item {
  display: flex; align-items: baseline; justify-content: space-between; gap: 14px;
  padding: 15px 18px; background: var(--panel); font-size: 14.5px;
}
.check-item span:last-child { color: var(--muted); font-family: var(--mono); font-size: 12px; white-space: nowrap; }

.grades { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.grade-pill {
  border: 1px solid var(--line); background: var(--panel); border-radius: 999px;
  padding: 6px 12px; font-size: 12.5px; color: var(--muted);
}
.grade-pill b { color: var(--ink); }

.cta-band {
  margin-top: clamp(44px, 6vw, 72px); padding: 28px;
  display: flex; align-items: center; justify-content: space-between; gap: 20px; flex-wrap: wrap;
  border: 1px solid #303d22; border-radius: 22px;
  background: linear-gradient(120deg, rgba(198, 242, 78, 0.10), rgba(126, 224, 192, 0.04) 55%, transparent);
}
.cta-band h2 { margin: 0; font-size: clamp(22px, 3vw, 30px); letter-spacing: -0.03em; }
.cta-band p { margin: 6px 0 0; color: var(--muted); font-size: 14.5px; }

.faq { display: grid; gap: 12px; max-width: 780px; }
.faq details {
  background: var(--panel); border: 1px solid var(--line); border-radius: 12px;
}
.faq summary {
  cursor: pointer; padding: 16px 18px; font-weight: 650; font-size: 15.5px;
  list-style: none; display: flex; justify-content: space-between; gap: 16px;
}
.faq summary::-webkit-details-marker { display: none; }
.faq summary::after { content: "+"; color: var(--lime); font-weight: 700; }
.faq details[open] summary::after { content: "−"; }
.faq p { margin: 0; padding: 0 18px 18px; color: var(--muted); font-size: 14.5px; max-width: 66ch; }
.faq-notes { max-width: 760px; margin-top: 22px; }
.faq-notes h3 { margin: 20px 0 4px; font-size: 17px; letter-spacing: -0.02em; }
.faq-notes p { margin: 0; color: var(--muted); font-size: 14.5px; max-width: 70ch; }

.site-footer {
  margin-top: 64px; border-top: 1px solid var(--line);
  padding: 26px 0 46px; color: var(--muted); font-size: 13px;
}
.site-footer .wrap { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 16px; }
.footer-links { display: flex; flex-wrap: wrap; gap: 16px; }
.site-footer a { color: var(--muted); text-decoration: none; }
.site-footer a:hover { color: var(--ink); }

/* Report */
.report-head { padding: clamp(34px, 5vw, 56px) 0 8px; }
.report-grid { display: grid; grid-template-columns: 190px 1fr; gap: clamp(22px, 4vw, 40px); align-items: center; }
.score-ring {
  --pct: 0;
  --score-color: var(--lime);
  position: relative; width: 190px; height: 190px; border-radius: 50%;
  background: conic-gradient(var(--score-color) calc(var(--pct) * 1%), #20262f 0);
  display: grid; place-items: center;
}
.score-ring::before {
  content: ""; position: absolute; inset: 9px; border-radius: 50%; background: var(--bg);
}
.score-value {
  position: relative; font-size: 62px; font-weight: 820; line-height: 0.9;
  letter-spacing: -0.06em; font-variant-numeric: tabular-nums;
}
.score-of { font-size: 15px; color: var(--muted); font-weight: 600; letter-spacing: 0; margin-left: 2px; }

.report-intro { min-width: 0; }
.report-intro h1 { font-size: clamp(28px, 4.6vw, 46px); margin: 0 0 6px; letter-spacing: -0.045em; overflow-wrap: anywhere; }
.report-page-title { margin: 0 0 14px; color: var(--muted); font-size: 15.5px; max-width: 70ch; overflow-wrap: anywhere; }
.report-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; color: var(--muted); font-size: 13px; }
.grade-badge {
  display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px;
  border-radius: 999px; background: var(--score-color, var(--lime)); color: var(--bg);
  font-weight: 800; font-size: 13px; letter-spacing: 0.01em;
}
.grade-a { --score-color: #c6f24e; }
.grade-b { --score-color: #7ee0c0; }
.grade-c { --score-color: #ffd166; }
.grade-d { --score-color: #ff9f68; }
.grade-f { --score-color: #ff5d5d; }

.share { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.summary-strip { display: flex; flex-wrap: wrap; gap: 8px; margin: 22px 0 0; }
.pill {
  display: inline-flex; align-items: center; gap: 7px; padding: 7px 12px;
  border: 1px solid var(--line); border-radius: 999px; background: var(--panel);
  color: var(--muted); font-size: 13px;
}
.pill strong { color: var(--ink); font-variant-numeric: tabular-nums; }

.fixes { display: grid; gap: 12px; min-width: 0; }
.fix-card {
  min-width: 0; background: var(--panel); border: 1px solid var(--line);
  border-left: 3px solid var(--amber); border-radius: 12px; padding: 18px;
}
.fix-top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 10px; align-items: flex-start; }
.fix-check { color: var(--muted); font-size: 12px; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase; }
.fix-card h3 { margin: 4px 0 6px; font-size: 17.5px; letter-spacing: -0.02em; }
.fix-card p { margin: 0 0 12px; color: var(--muted); font-size: 14.5px; max-width: 78ch; }
.points {
  flex: none; padding: 4px 10px; border-radius: 999px; background: #28321a;
  color: var(--lime); font-size: 12.5px; font-weight: 750; white-space: nowrap;
}
.success-panel {
  padding: 22px; border: 1px solid #303d22; border-radius: 14px;
  background: linear-gradient(120deg, rgba(198, 242, 78, 0.10), transparent);
}
.success-panel h3 { margin: 0 0 6px; }
.success-panel p { margin: 0; color: var(--muted); font-size: 14.5px; }

.checks-list { display: grid; gap: 10px; }
details.check {
  background: var(--panel); border: 1px solid var(--line);
  border-radius: 12px; overflow: hidden;
}
details.check summary {
  cursor: pointer; list-style: none; padding: 15px 18px;
  display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; align-items: center;
}
details.check summary::-webkit-details-marker { display: none; }
.check-title { display: block; min-width: 0; }
.check-title strong { display: block; font-size: 15.5px; letter-spacing: -0.01em; }
.check-title small { display: block; margin-top: 2px; color: var(--muted); font-size: 13px; }
.check-score { color: var(--ink); font-family: var(--mono); font-size: 13px; white-space: nowrap; }
.check-score span { color: var(--muted); }
.check-bar { grid-column: 1 / -1; height: 5px; border-radius: 999px; background: #232a33; overflow: hidden; }
.check-bar span { display: block; height: 100%; background: var(--lime); border-radius: inherit; }
.status-fail .check-bar span { background: var(--red); }
.status-partial .check-bar span { background: var(--amber); }
.status-fail .check-score { color: #ffa6a6; }
.status-partial .check-score { color: var(--amber); }

.check-body { padding: 4px 18px 18px; border-top: 1px solid var(--line); }
.check-why { margin: 14px 0; color: var(--muted); font-size: 14px; max-width: 76ch; }
.evidence {
  display: grid; gap: 1px; background: var(--line); border: 1px solid var(--line);
  border-radius: 10px; overflow: hidden; margin: 14px 0;
}
.evidence-row {
  display: grid; grid-template-columns: minmax(140px, 210px) 1fr; gap: 12px;
  padding: 10px 12px; background: #11161e; font-size: 13.5px;
}
.evidence-label { color: var(--muted); }
.evidence-value { min-width: 0; overflow-wrap: anywhere; }
.evidence-row[data-ok="true"] .evidence-value::before { content: "✓ "; color: var(--lime); font-weight: 700; }
.evidence-row[data-ok="false"] .evidence-value::before { content: "✕ "; color: var(--red); font-weight: 700; }

.code-block { position: relative; min-width: 0; max-width: 100%; margin-top: 10px; }
.code-block pre {
  margin: 0; padding: 15px; padding-right: 74px; background: #0a0e14;
  border: 1px solid #1e2630; border-radius: 10px; overflow-x: auto; max-width: 100%;
  font-family: var(--mono); font-size: 12.5px; line-height: 1.55; color: #dce6d5;
}
.copy-code {
  position: absolute; top: 8px; right: 8px; min-height: 30px; padding: 0 10px;
  font-size: 11.5px; border-radius: 8px;
}

.expand-row { display: flex; justify-content: flex-end; margin: 0 0 10px; }

.og-preview { margin: 0; }
.og-preview img {
  display: block; width: 100%; height: auto; border-radius: 14px;
  border: 1px solid var(--line); background: var(--panel);
}

.notfound { padding: 12vh 0 8vh; max-width: 640px; }
.notfound h1 { font-size: clamp(40px, 8vw, 72px); }
.notfound p { color: var(--muted); font-size: 17px; }
.notfound .audit-form { margin-top: 24px; }

@media (max-width: 720px) {
  .site-nav a:not(.nav-cta) { display: none; }
  .report-grid { grid-template-columns: 1fr; }
  .score-ring { width: 148px; height: 148px; }
  .score-value { font-size: 48px; }
  .evidence-row { grid-template-columns: 1fr; gap: 2px; }
  .audit-form { border-radius: 14px; }
  .audit-form .btn { width: 100%; }
  .cta-band { padding: 22px; }
  details.check summary { grid-template-columns: 1fr auto; }
}

.tool-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 10px; max-width: 78ch; }
.tool-list li { color: var(--muted); font-size: 15px; line-height: 1.55; }
.tool-list a { color: var(--ink); font-weight: 600; text-decoration: none; border-bottom: 1px solid rgba(0,0,0,.18); }
.tool-list a:hover { border-bottom-color: var(--ink); }

@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`;
