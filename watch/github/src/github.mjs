/**
 * The two GitHub surfaces this product uses instead of a server:
 *   - issue comments (the first result, alerts, Pro answers)
 *   - workflow_dispatch, to ask the Pages workflow to rebuild the static site
 *
 * Both are plain REST calls with the built-in GITHUB_TOKEN of the workflow.
 */

const HEADERS = {
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
  "user-agent": "CoderedWatch/1.0",
};

export function githubEnv(env = process.env) {
  return {
    token: String(env.GITHUB_TOKEN || "").trim(),
    repo: String(env.GITHUB_REPOSITORY || "").trim(),
    api: String(env.GITHUB_API_URL || "https://api.github.com").replace(/\/+$/, ""),
    ref: String(env.GITHUB_REF_NAME || "").trim(),
    runUrl: String(env.RUN_URL || "").trim(),
    actions: env.GITHUB_ACTIONS === "true",
    dryRun: env.WATCH_DRY_RUN === "1",
  };
}

async function safeText(res) {
  try {
    return (await res.text()).slice(0, 300);
  } catch {
    return "";
  }
}

/** Posts one comment on an issue. Never throws; returns what happened. */
export async function postIssueComment({ token, repo, api = "https://api.github.com", issueNumber, body, fetchImpl = fetch }) {
  if (!token || !repo || !issueNumber) return { posted: false, reason: "no GitHub context" };
  try {
    const res = await fetchImpl(`${api}/repos/${repo}/issues/${Number(issueNumber)}/comments`, {
      method: "POST",
      headers: {
        ...HEADERS,
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ body }),
    });
    if (!res.ok) return { posted: false, status: res.status, reason: (await safeText(res)) || `HTTP ${res.status}` };
    return { posted: true, status: res.status };
  } catch (error) {
    return { posted: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Asks a workflow (default: the Pages workflow) to run on `ref`. Never throws. */
export async function dispatchWorkflow({
  token,
  repo,
  api = "https://api.github.com",
  workflow = "pages.yml",
  ref,
  fetchImpl = fetch,
}) {
  if (!token || !repo || !ref) return { dispatched: false, reason: "no GitHub context" };
  try {
    const res = await fetchImpl(
      `${api}/repos/${repo}/actions/workflows/${encodeURIComponent(workflow)}/dispatches`,
      {
        method: "POST",
        headers: {
          ...HEADERS,
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ ref }),
      },
    );
    if (res.status === 204 || res.ok) return { dispatched: true, status: res.status };
    return { dispatched: false, status: res.status, reason: (await safeText(res)) || `HTTP ${res.status}` };
  } catch (error) {
    return { dispatched: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
