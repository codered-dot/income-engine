import { PLANS } from "./plans.mjs";
import { cell, fmtUtc, hostOf } from "./text.mjs";
import { issueFormUrl, siteUrl, statusPageUrl } from "./store.mjs";

/**
 * Issue forms are how a stranger signs up and how a buyer claims Pro. GitHub
 * renders an issue form as `### Label` sections, so parsing the issue body is
 * the whole API. These functions turn that body into fields and build the
 * comments the bot posts back.
 */

export const CHECK_HEADING = "Website URL";
export const NAME_HEADING = "Name (optional)";
export const PRO_HEADING = "Stripe checkout session id";

export const FIRST_COMMENT_MARKER = "<!-- codered-watch:first-check -->";
export const PRO_COMMENT_MARKER = "<!-- codered-watch:pro -->";

/** Parses a GitHub issue-form body into { heading: value }. */
export function parseIssueForm(body) {
  const fields = {};
  const text = String(body ?? "").replace(/\r\n/g, "\n");
  const parts = text.split(/^###[ \t]+/m).slice(1);
  for (const part of parts) {
    const newline = part.indexOf("\n");
    const label = (newline === -1 ? part : part.slice(0, newline)).trim();
    let value = (newline === -1 ? "" : part.slice(newline + 1)).trim();
    if (!label) continue;
    if (/^_no response_$/i.test(value)) value = "";
    fields[label] = value;
  }
  return fields;
}

export function isCheckIssue(body) {
  return Object.prototype.hasOwnProperty.call(parseIssueForm(body), CHECK_HEADING);
}

export function isProIssue(body) {
  return Object.prototype.hasOwnProperty.call(parseIssueForm(body), PRO_HEADING);
}

function monitorForm(config) {
  return issueFormUrl(config, "watch-check.yml");
}

/** The first real result, posted on the signup issue. Every number is measured. */
export function firstCheckComment({ monitor, plan, result, config }) {
  const page = statusPageUrl(config, monitor.id);
  const pricing = siteUrl(config, "pricing/");
  const head = result.ok ? "**It is up.**" : "**It is down.**";
  const tls = result.tls_days_left === null || result.tls_days_left === undefined ? "—" : `${result.tls_days_left} days left`;
  const redirect =
    result.final_url && result.final_url !== monitor.url ? `\nRedirects to: <${result.final_url}>` : "";
  return `${FIRST_COMMENT_MARKER}
${head} \`${monitor.url}\` — ${result.summary}.${redirect}

| Field | Value |
| --- | --- |
| Monitor | \`${monitor.id}\` (${cell(monitor.name || hostOf(monitor.url))}) |
| HTTP status | ${cell(result.status_code ?? "no answer")} |
| Response time | ${result.latency_ms === null || result.latency_ms === undefined ? "—" : `${result.latency_ms} ms`} |
| TLS certificate | ${cell(tls)} |
| Page title | ${cell(result.title ?? "—")} |
| Checked at | ${fmtUtc(result.checked_at)} |
| Plan | ${plan.name}: ${plan.monitors} monitors, a check every ${plan.intervalMinutes} minutes |

**Your status page:** ${page} — it appears after the next site build, usually within a few minutes. This comment is your first real check, made just now.
Your monitor is a file in this public repository: the GitHub login \`@${monitor.owner}\` and the URL are public. Free allows ${PLANS.free.monitors} monitors, each checked every ${PLANS.free.intervalMinutes} minutes, with ${PLANS.free.historyDays} days of history.
Pro is $${PLANS.pro.priceUsd} per month for ${PLANS.pro.monitors} monitors, a check every ${PLANS.pro.intervalMinutes} minutes, 1 year of history and alerts on this issue: ${pricing}
Add another site: ${monitorForm(config)}

_Checked by a GitHub Actions workflow. No server, no tracking._`;
}

export function firstCheckProblemComment({ title, message, next, config }) {
  const lines = [`${FIRST_COMMENT_MARKER}`, `**${title}** ${message}`, ""];
  if (next) lines.push(next, "");
  lines.push(
    `Free allows ${PLANS.free.monitors} monitors. Pro is $${PLANS.pro.priceUsd} per month for ${PLANS.pro.monitors} monitors, a check every ${PLANS.pro.intervalMinutes} minutes, 1 year of history and alerts on your GitHub issue: ${siteUrl(config, "pricing/")}`,
    `Open the sign-up form again: ${monitorForm(config)}`,
  );
  return lines.join("\n");
}

export function invalidUrlComment({ message, config }) {
  return firstCheckProblemComment({
    title: "That URL cannot be watched.",
    message,
    next: "Nothing was saved. Open a new issue with a public address like `https://example.com`.",
    config,
  });
}

/** Alert posted on a Pro monitor's issue when the state changes. */
export function alertComment({ monitor, check, previous, plan, config }) {
  const page = statusPageUrl(config, monitor.id);
  if (check.state === "down") {
    const before = previous?.checked_at ? `The previous check (${fmtUtc(previous.checked_at)}) was up. ` : "";
    return `**Down since ${fmtUtc(check.checked_at)}.** \`${monitor.url}\` — ${check.summary}

${before}The monitor is checked every ${plan.intervalMinutes} minutes.
Status page: ${page}
_This alert is a comment on your monitor issue because your plan is Pro. GitHub delivers it by email or in the app, depending on your GitHub notification settings._`;
  }
  return `**Back up at ${fmtUtc(check.checked_at)}.** \`${monitor.url}\` — ${check.summary}

It was down since ${fmtUtc(previous?.down_since ?? check.down_since ?? previous?.checked_at)}.
Status page: ${page}`;
}

export function proGrantedComment({ owner, grant, config }) {
  return `${PRO_COMMENT_MARKER}
**Watch Pro is on for @${owner}.** Stripe confirmed the payment (subscription \`${grant.subscription_id}\`).

| Field | Value |
| --- | --- |
| Plan | Pro: ${PLANS.pro.monitors} monitors, a check every ${PLANS.pro.intervalMinutes} minutes, 1 year of history, alerts on your monitor issues |
| Pro runs until | ${fmtUtc(grant.active_until)} |
| Paid period ends | ${fmtUtc(grant.period_end)} |

Add a monitor: ${monitorForm(config)}
Your existing monitors move to the Pro interval and history on the next run.

**Cancel:** cancel the subscription in Stripe (the receipt has the link). A daily workflow reads the subscription state from Stripe and turns Pro off when the paid period ends; until then Pro stays on. There is no webhook and no server.
_Payment verified with the Stripe API by a GitHub Actions workflow. This issue shows the session id you submitted; no card and no email is stored here._`;
}

export function proProblemComment({ title, message }) {
  return `${PRO_COMMENT_MARKER}
**${title}** ${message}

Nothing was changed on any account.`;
}
