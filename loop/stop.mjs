/**
 * Stop: the loop's typed stop error. Kept free of browser imports so the
 * network-only checks (daily link health) can run without Playwright.
 */
export class Stop extends Error {
  constructor(reason, detail = "", extra = {}) {
    super(`${reason}${detail ? `: ${detail}` : ""}`);
    this.name = "Stop";
    this.reason = reason;
    this.detail = detail;
    if (extra && typeof extra === "object") Object.assign(this, extra);
  }
}
