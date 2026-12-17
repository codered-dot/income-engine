/**
 * Commit state files and push so a rebase conflict on generated state cannot
 * swallow a ledger row or leave the job on a detached HEAD.
 *
 * The workflow stages the files, then calls:
 *
 *   node loop/commit-state.mjs --message "auto: 2026-12-16T08:00:00Z"
 *
 * Path:
 *   1. git commit (if there is staged work)
 *   2. git pull --rebase --autostash origin main || true
 *   3. If the tree is in rebase or unmerged, resolve ONLY generated state:
 *      - our run's files (loop/last-auto.json, loop/window-record.json,
 *        loop/reports/*) keep the replayed commit's copy;
 *      - files another writer owns (loop/perf.json, loop/playbooks/*.json)
 *        keep the upstream copy, so the other writer's update is not lost and
 *        the state commit still goes out.
 *      A conflict in any other file aborts the rebase and keeps the commit on
 *      the branch (never a silent detached junk state); the line says blocked.
 *   4. git push origin main while on a branch; if still not on a branch,
 *      git push origin HEAD:main.
 *   5. Print exactly one line naming the path used.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

const cleanPath = (path) => String(path || "").replace(/\\/g, "/").replace(/^\.\//, "");

// Files written by this run: the replayed commit's copy is the run's state.
const OUR_GENERATED = (path) => {
  const clean = cleanPath(path);
  return clean === "loop/last-auto.json" || clean === "loop/window-record.json" || (clean.startsWith("loop/reports/") && clean.length > "loop/reports/".length);
};

// Files another writer updates from its own measurements. On a conflict keep
// the upstream copy; this run's perf/playbook numbers are rebuilt next run.
const OTHER_WRITER_GENERATED = (path) => {
  const clean = cleanPath(path);
  return clean === "loop/perf.json" || /^loop\/playbooks\/[^/]+\.json$/.test(clean);
};

const ALLOWED_GENERATED = (path) => OUR_GENERATED(path) || OTHER_WRITER_GENERATED(path);

function runGit(cwd, args, { env = {}, allowFail = true } = {}) {
  const res = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_EDITOR: "true", GIT_SEQUENCE_EDITOR: "true", ...env },
  });
  const out = `${res.stdout || ""}${res.stderr || ""}`.trim();
  if (res.status !== 0 && !allowFail) {
    const err = new Error(`git ${args.join(" ")} failed (${res.status}): ${out.slice(0, 600)}`);
    err.git = { status: res.status, out };
    throw err;
  }
  return { ok: res.status === 0, status: res.status ?? 1, out, stdout: String(res.stdout || "").trim() };
}

function rebaseInProgress(cwd) {
  for (const name of ["rebase-merge", "rebase-apply"]) {
    const pathRes = runGit(cwd, ["rev-parse", "--git-path", name]);
    if (!pathRes.ok) continue;
    const p = isAbsolute(pathRes.stdout) ? pathRes.stdout : resolve(cwd, pathRes.stdout);
    if (existsSync(p)) return true;
  }
  return false;
}

function unmergedFiles(cwd) {
  const res = runGit(cwd, ["ls-files", "-u", "-z"]);
  if (!res.ok) return [];
  const raw = spawnSync("git", ["ls-files", "-u", "-z"], { cwd, encoding: "utf8" }).stdout || "";
  const seen = new Set();
  for (const entry of raw.split("\0")) {
    if (!entry) continue;
    const tab = entry.indexOf("\t");
    if (tab === -1) continue;
    seen.add(entry.slice(tab + 1));
  }
  return [...seen].sort();
}

function resolveGeneratedFile(cwd, path, stages = [3, 2]) {
  // During rebase stage 3 is the commit being replayed (our run's state) and
  // stage 2 is upstream. Our own files keep stage 3 (fall back to stage 2);
  // files owned by another writer keep stage 2 only, so their newer copy wins.
  for (const stage of stages) {
    const show = spawnSync("git", ["show", `:${stage}:${path}`], { cwd });
    if (show.status === 0) {
      const target = resolve(cwd, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, show.stdout);
      runGit(cwd, ["add", "--", path], { allowFail: false });
      return true;
    }
  }
  runGit(cwd, ["rm", "--cached", "--ignore-unmatch", "--", path]);
  rmSync(resolve(cwd, path), { force: true });
  return true;
}

function headSha(cwd) {
  const r = runGit(cwd, ["rev-parse", "--short=8", "HEAD"]);
  return r.ok ? r.stdout : "unknown";
}

function currentBranch(cwd) {
  const r = runGit(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  return r.ok && r.stdout ? r.stdout : null;
}

function oneLine(result) {
  return Object.entries(result)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key}=${String(value).replace(/\s+/g, " ").slice(0, 300)}`)
    .join(" ");
}

export function commitState({
  cwd = process.cwd(),
  message = `auto: ${new Date().toISOString()}`,
  remote = "origin",
  branch = "main",
  log = console.log,
  retryDelayMs = 1000,
  sleep = (ms) => {
    if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  },
} = {}) {
  const line = (result) => {
    const text = `COMMIT_PATH ${oneLine(result)}`;
    log(text);
    return { text, ...result };
  };

  // 1. Commit staged work if there is any.
  const staged = runGit(cwd, ["diff", "--cached", "--quiet"]);
  let committed = false;
  if (!staged.ok) {
    const commit = runGit(cwd, ["commit", "-m", message], { allowFail: true });
    if (!commit.ok) {
      return { ok: false, ...line({ path: "blocked_commit", files: commit.out.slice(0, 200), commit: headSha(cwd), pushed: "no" }) };
    }
    committed = true;
  }

  const resolveRebase = () => {
    for (let round = 0; round < 20; round += 1) {
      const inRebase = rebaseInProgress(cwd);
      const unmerged = unmergedFiles(cwd);
      if (!inRebase && unmerged.length === 0) return { ok: true, inRebase: false, unmerged: [] };
      if (unmerged.length === 0 && !inRebase) return { ok: true, inRebase: false, unmerged: [] };
      if (unmerged.length === 0) {
        // Rebase paused for another reason; continue once.
        const cont = runGit(cwd, ["rebase", "--continue"], { allowFail: true });
        if (!cont.ok && !rebaseInProgress(cwd) && unmergedFiles(cwd).length === 0) return { ok: true, inRebase: false, unmerged: [] };
        continue;
      }
      const bad = unmerged.filter((path) => !ALLOWED_GENERATED(path));
      if (bad.length) {
        if (inRebase) runGit(cwd, ["rebase", "--abort"], { allowFail: true });
        else {
          // A merge-style conflict outside a rebase: leave the commit intact on
          // the branch and do not touch non-generated files.
          runGit(cwd, ["merge", "--abort"], { allowFail: true });
        }
        return { ok: false, path: "blocked_non_generated_conflict", files: bad.join(","), commit: headSha(cwd), pushed: "no" };
      }
      for (const path of unmerged) resolveGeneratedFile(cwd, path, OTHER_WRITER_GENERATED(path) ? [2] : [3, 2]);
      if (inRebase) {
        const cont = runGit(cwd, ["rebase", "--continue"], { allowFail: true });
        if (!cont.ok && !rebaseInProgress(cwd) && unmergedFiles(cwd).length === 0) return { ok: true, inRebase: false, unmerged: [] };
      } else {
        // Not in rebase: staged generated resolution is enough.
        return { ok: true, inRebase: false, unmerged: [] };
      }
    }
    if (rebaseInProgress(cwd)) {
      runGit(cwd, ["rebase", "--abort"], { allowFail: true });
      return { ok: false, path: "blocked_rebase_loop", files: unmergedFiles(cwd).join(","), commit: headSha(cwd), pushed: "no" };
    }
    return { ok: true, inRebase: false, unmerged: [] };
  };

  // 2. Pull with rebase; a conflict is handled below, never left to kill the step.
  runGit(cwd, ["pull", "--rebase", "--autostash", remote, branch], { allowFail: true });
  let resolved = resolveRebase();
  if (!resolved.ok) return { ok: false, ...line({ path: resolved.path, files: resolved.files, commit: resolved.commit, pushed: "no" }) };

  const pushOnce = () => {
    const onBranch = currentBranch(cwd);
    if (onBranch) {
      return { push: runGit(cwd, ["push", remote, branch], { allowFail: true }), detached: false, branch: onBranch };
    }
    return { push: runGit(cwd, ["push", remote, "HEAD:" + branch], { allowFail: true }), detached: true, branch: null };
  };

  let pushed = pushOnce();
  if (!pushed.push.ok) {
    // One retry: someone pushed between our pull and push.
    sleep(Number(retryDelayMs || 0));
    runGit(cwd, ["pull", "--rebase", "--autostash", remote, branch], { allowFail: true });
    resolved = resolveRebase();
    if (!resolved.ok) return { ok: false, ...line({ path: resolved.path, files: resolved.files, commit: resolved.commit, pushed: "no" }) };
    pushed = pushOnce();
  }
  if (!pushed.push.ok) {
    return { ok: false, ...line({ path: "blocked_push", detail: pushed.push.out, commit: headSha(cwd), pushed: "no" }) };
  }

  const path = pushed.detached ? "detached_head_push" : "branch_push";
  return {
    ok: true,
    ...line({
      path,
      branch: pushed.branch || branch,
      ref: pushed.detached ? `HEAD:${branch}` : branch,
      commit: headSha(cwd),
      committed: committed ? "new" : "existing",
      resolved: resolved.ok ? "yes" : "no",
      pushed: "yes",
    }),
  };
}

function parseArgs(argv) {
  const out = { message: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--message" || arg === "-m") out.message = argv[++i] || out.message;
    else if (arg.startsWith("--message=")) out.message = arg.slice(10);
  }
  return out;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  const result = commitState(args.message ? { message: args.message } : {});
  if (!result.ok) process.exitCode = 1;
}

export { ALLOWED_GENERATED, OTHER_WRITER_GENERATED };
