import { runCheck } from "./check.mjs";
import { firstCheckComment, firstCheckProblemComment, invalidUrlComment, parseIssueForm, CHECK_HEADING, NAME_HEADING } from "./issue.mjs";
import { monitorRefusal } from "./limits.mjs";
import { planForOwner } from "./plans.mjs";
import { applyCheck } from "./snapshot.mjs";
import { loadData, saveData, siteUrl, statusPageUrl } from "./store.mjs";
import { cleanMonitorName, monitorIdFor, normalizeMonitorUrl } from "./validate.mjs";

/**
 * Sign-up without a server: one GitHub issue from the "Watch a URL" form.
 *
 * Reads the issue body, checks the URL, counts the owner's monitors against
 * the plan limit, runs a real check immediately, saves the monitor and the
 * result, and returns the comment to post on the issue.
 *
 * The caller (scripts/first-check.mjs) posts the comment, commits and asks the
 * Pages workflow to rebuild. This function only touches the data files.
 */
export async function handleFirstCheck({
  dataDir,
  issue,
  now = Date.now(),
  fetchImpl,
  tlsProbe,
  timeoutMs,
} = {}) {
  const data = await loadData(dataDir);
  const config = data.config;
  const fields = parseIssueForm(issue?.body);

  if (!Object.prototype.hasOwnProperty.call(fields, CHECK_HEADING)) {
    return { status: "ignored", changed: [] };
  }
  const owner = String(issue?.user?.login || "").trim();
  const issueNumber = Number(issue?.number || 0);
  if (!owner || !issueNumber) return { status: "ignored", changed: [] };

  const ownerKey = owner.toLowerCase();
  const already = data.monitors.monitors.find(
    (monitor) => Number(monitor.issue) === issueNumber && String(monitor.owner).toLowerCase() === ownerKey,
  );
  if (already) return { status: "already", changed: [], monitor: already };

  const normalized = normalizeMonitorUrl(fields[CHECK_HEADING]);
  if (!normalized.ok) {
    return { status: "invalid", changed: [], comment: invalidUrlComment({ message: normalized.error, config }) };
  }
  const url = normalized.url;

  const plan = planForOwner(data.pro, owner, now);
  const used = data.monitors.monitors.filter((monitor) => String(monitor.owner).toLowerCase() === ownerKey).length;
  const refusal = monitorRefusal(plan, used);
  if (refusal) {
    return {
      status: "limit",
      changed: [],
      refusal,
      comment: firstCheckProblemComment({
        title: "That is the Free limit.",
        message: refusal.message,
        next: `To free a slot, stop a monitor by asking on this repository, or upgrade to Pro: ${siteUrl(config, "pricing/")}`,
        config,
      }),
    };
  }

  const duplicate = data.monitors.monitors.find(
    (monitor) => String(monitor.owner).toLowerCase() === ownerKey && monitor.url === url,
  );
  if (duplicate) {
    return {
      status: "duplicate",
      changed: [],
      monitor: duplicate,
      comment: firstCheckProblemComment({
        title: "You already watch this URL.",
        message: `Monitor \`${duplicate.id}\` is already on @${owner}. Its page: ${statusPageUrl(config, duplicate.id)}`,
        next: "Nothing was changed.",
        config,
      }),
    };
  }

  const monitor = {
    id: monitorIdFor(url, owner),
    owner,
    issue: issueNumber,
    name: cleanMonitorName(fields[NAME_HEADING], url),
    url,
    created_at: now,
  };

  const result = await runCheck(url, { now, fetchImpl, tlsProbe, timeoutMs });

  data.monitors.monitors.push(monitor);
  applyCheck(data.status, monitor, plan, result, now);
  data.status.last_run = { at: now, ok: true, kind: "first-check", checked: 1, error: null };
  data.status.last_pages_at = now;
  const changed = await saveData(dataDir, data);

  return {
    status: "checked",
    monitor,
    result,
    plan,
    changed,
    comment: firstCheckComment({ monitor, plan, result, config }),
  };
}
