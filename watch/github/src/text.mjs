/** Small text helpers shared by the pages and the issue comments. */

const ESCAPES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/** 2026-12-15 08:15 UTC. Always UTC, always explicit. */
export function fmtUtc(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return `${new Date(value).toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/** 2026-12-15, the day only. */
export function fmtDay(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value) || value <= 0) return "—";
  return new Date(value).toISOString().slice(0, 10);
}

/** "just now", "12 min ago", "3 h ago", "2 d ago". */
export function fmtAgo(diffMs) {
  const diff = Math.max(0, Number(diffMs) || 0);
  const minutes = Math.round(diff / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function plural(count, word) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

export function hostOf(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return String(url ?? "");
  }
}

/** A markdown table cell: no pipes, no newlines. */
export function cell(value) {
  return String(value ?? "—").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim() || "—";
}

export function percent(part, whole) {
  if (!whole) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}
