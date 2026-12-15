import { parseIssueForm, PRO_HEADING, proGrantedComment, proProblemComment } from "./issue.mjs";
import { loadData, saveData } from "./store.mjs";
import { verifyProSession } from "./stripe.mjs";

/**
 * Turns a paid Stripe subscription into Pro for one GitHub login.
 *
 * The buyer submits the checkout session id from the static welcome page in
 * the "Activate Watch Pro" issue form. The workflow asks Stripe about that
 * session with the existing secret key and grants Pro to the issue author.
 * One session id can activate one account and never a second one.
 */

const SESSION_RE = /^cs_(live|test)_[A-Za-z0-9]{10,}$/;

export async function handleProClaim({
  dataDir,
  issue,
  now = Date.now(),
  fetchImpl,
  stripeKey,
  api,
} = {}) {
  const data = await loadData(dataDir);
  const config = data.config;
  const fields = parseIssueForm(issue?.body);
  if (!Object.prototype.hasOwnProperty.call(fields, PRO_HEADING)) return { status: "ignored", changed: [] };

  const owner = String(issue?.user?.login || "").trim();
  const issueNumber = Number(issue?.number || 0);
  if (!owner || !issueNumber) return { status: "ignored", changed: [] };
  const ownerKey = owner.toLowerCase();
  const comment = (text) => `${text}`;

  const sessionId = String(fields[PRO_HEADING] || "").trim();
  if (!SESSION_RE.test(sessionId)) {
    return {
      status: "invalid",
      changed: [],
      comment: comment(
        proProblemComment({
          title: "That is not a Stripe checkout session id.",
          message:
            "A checkout session id starts with `cs_live_` (or `cs_test_` in Stripe test mode). It is on the welcome page after payment, and in the URL of the Stripe receipt page.",
        }),
      ),
    };
  }

  // One payment, one account. A session that already activated a grant is final.
  for (const grant of data.pro.grants) {
    const used = Array.isArray(grant.session_ids) ? grant.session_ids : [];
    if (!used.includes(sessionId)) continue;
    if (String(grant.owner).toLowerCase() === ownerKey) {
      return {
        status: "already",
        changed: [],
        grant,
        comment: comment(
          proProblemComment({
            title: "Pro is already active for this account.",
            message: `Payment \`${sessionId}\` is already linked to @${owner}. Nothing was charged twice.`,
          }),
        ),
      };
    }
    return {
      status: "used",
      changed: [],
      comment: comment(
        proProblemComment({
          title: "This payment is already linked to another GitHub account.",
          message: "One payment activates one account. Nothing was changed.",
        }),
      ),
    };
  }

  const verified = await verifyProSession({ sessionId, stripeKey, config, fetchImpl, api, now });
  if (!verified.ok) {
    return {
      status: "refused",
      reason: verified.reason,
      changed: [],
      comment: comment(proProblemComment({ title: "Pro was not turned on.", message: verified.message })),
    };
  }

  let grant = data.pro.grants.find((entry) => String(entry.owner).toLowerCase() === ownerKey);
  if (!grant) {
    grant = {
      owner,
      plan: "pro",
      granted_at: now,
      period_end: 0,
      active_until: 0,
      status: "active",
      subscription_id: "",
      session_ids: [],
      issue: issueNumber,
      last_sync_at: 0,
    };
    data.pro.grants.push(grant);
  }
  grant.plan = "pro";
  grant.period_end = verified.periodEnd;
  grant.active_until = verified.activeUntil;
  grant.status = verified.status;
  grant.subscription_id = verified.subscriptionId;
  grant.session_ids = [...new Set([...(grant.session_ids || []), sessionId])];
  grant.issue = issueNumber;
  grant.granted_at = grant.granted_at || now;
  grant.last_sync_at = now;

  data.status.last_pages_at = now;
  const changed = await saveData(dataDir, data);
  return {
    status: "granted",
    changed,
    grant: {
      owner: grant.owner,
      subscription_id: grant.subscription_id,
      period_end: grant.period_end,
      active_until: grant.active_until,
      status: grant.status,
    },
    wantsDispatch: true,
    comment: comment(proGrantedComment({ owner, grant, config })),
  };
}
