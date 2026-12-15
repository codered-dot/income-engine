import { execFileSync } from "node:child_process";
import { REPO_ROOT } from "./store.mjs";

/**
 * Commits the data files from a workflow and pushes them.
 *
 * Only runs inside GitHub Actions: a local run writes the files and stops.
 * A push that loses a race is retried on top of a rebase, three times.
 */
export function commitAndPush({
  repoRoot = REPO_ROOT,
  files = ["watch/github/data"],
  message,
  env = process.env,
  log = console.log,
  exec = execFileSync,
}) {
  if (env.GITHUB_ACTIONS !== "true" || env.WATCH_DRY_RUN === "1") {
    log(`[watch] local run: no commit (${message})`);
    return { committed: false, pushed: false, skipped: true };
  }
  if (!env.GITHUB_TOKEN) {
    log("[watch] GITHUB_TOKEN is empty: no commit");
    return { committed: false, pushed: false, skipped: true };
  }

  const git = (args) => {
    try {
      const out = exec("git", args, { cwd: repoRoot, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env });
      return { code: 0, out: String(out || "") };
    } catch (error) {
      return { code: error.status || 1, out: `${error.stdout || ""}${error.stderr || ""}` };
    }
  };

  git(["config", "user.name", "github-actions[bot]"]);
  git(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"]);

  const add = git(["add", "--", ...files]);
  if (add.code !== 0) throw new Error(`git add failed: ${add.out.trim().slice(0, 300)}`);

  const diff = git(["diff", "--cached", "--quiet"]);
  if (diff.code === 0) {
    log("[watch] data unchanged: nothing to commit");
    return { committed: false, pushed: false };
  }

  const commit = git(["commit", "-m", message]);
  if (commit.code !== 0) throw new Error(`git commit failed: ${commit.out.trim().slice(0, 300)}`);
  log(`[watch] committed: ${message}`);

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const push = git(["push"]);
    if (push.code === 0) {
      log("[watch] pushed");
      return { committed: true, pushed: true };
    }
    log(`[watch] push attempt ${attempt} failed: ${push.out.trim().split("\n").slice(-1)[0]}`);
    git(["pull", "--rebase", "--autostash"]);
  }
  throw new Error("git push failed after 3 attempts");
}
