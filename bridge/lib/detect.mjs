/**
 * Page and answer state detection. Pure functions, unit tested with fake pages.
 *
 * classifyPage: is the page blocked by a verification wall, a login wall, or a
 * rate limit? Any non-"ok" state is a stop for this provider. Nothing here
 * tries to solve a CAPTCHA or a verification step.
 *
 * classifySnapshot: has the answer finished? Stop button gone plus stable text
 * is the rule. A visible "Continue" button is a pause, not a finish.
 */

export const SIGNALS = {
  captchaText: [
    "verify you are human",
    "verify that you are a real person",
    "complete the operation to verify",
    "access verification",
    "are you a robot",
    "i'm not a robot",
    "i am not a robot",
    "human verification",
    "human-check",
    "human check",
    "captcha",
    "unusual traffic",
    "robot check",
    "security check",
  ],
  verificationText: [
    "verify it's you",
    "verify it\u2019s you",
    "verify your identity",
    "confirm it's you",
    "confirm it\u2019s you",
    "two-step verification",
    "2-step verification",
    "enter the verification code",
    "enter the code we sent",
    "check your email for a code",
    "we sent a code",
    "verification code",
    "authenticator",
    "passkey",
    "confirm your identity",
    "sign-in verification",
    "login verification",
  ],
  signedOutText: [
    "sign in to continue",
    "log in to continue",
    "sign in to start",
    "log in to start",
    "please sign in",
    "please log in",
    "sign in to chat",
    "log in to chat",
    "sign in to use",
    "log in to use",
    "create an account to continue",
    "you need to sign in",
    "you must sign in",
    "you must be signed in",
    "sign in to keep chatting",
    "log in to keep chatting",
  ],
  rateLimitedText: [
    "you've reached your limit",
    "you have reached your limit",
    "you\u2019ve reached your limit",
    "usage limit",
    "message limit",
    "limit reached",
    "too many requests",
    "rate limit",
    "rate-limited",
    "try again later",
    "try again in ",
    "please try again tomorrow",
    "come back tomorrow",
    "quota exceeded",
    "too many people are chatting",
    "server is busy",
    "server busy",
    "you've hit your",
    "resets at",
    "limit will reset",
    "out of messages",
  ],
  captchaUrl: [/\/captcha\b/i, /\/challenge\/captcha/i, /\/punish\b/i, /challenge-platform/i, /\/cdn-cgi\/challenge/i],
  verificationUrl: [/\/verify\b/i, /\/verification\b/i, /\/two-step\b/i, /\/2fa\b/i, /\/challenge\/pw/i],
  signedOutUrl: [/\/login\b/i, /\/signin\b/i, /\/sign-in\b/i, /\/auth(\/|\?|$)/i, /\/account\/login/i],
};

const STATE_TO_CODE = {
  captcha: "CAPTCHA",
  verification_required: "VERIFICATION_REQUIRED",
  signed_out: "SIGNED_OUT",
  rate_limited: "RATE_LIMITED",
};

/**
 * @param {{url?: string, title?: string, text?: string}} page
 *   `text` must be page chrome only (the driver strips the answer text first),
 *   so a model answer that talks about CAPTCHAs does not trigger a stop.
 * @returns {{state: "ok"|"captcha"|"verification_required"|"signed_out"|"rate_limited", reason: string|null}}
 */
export function classifyPage({ url = "", title = "", text = "" } = {}) {
  const u = String(url).toLowerCase();
  const hay = `${String(title).toLowerCase()}\n${String(text).toLowerCase()}`;

  const checks = [
    ["captcha", SIGNALS.captchaUrl, SIGNALS.captchaText],
    ["verification_required", SIGNALS.verificationUrl, SIGNALS.verificationText],
    ["signed_out", SIGNALS.signedOutUrl, SIGNALS.signedOutText],
    ["rate_limited", [], SIGNALS.rateLimitedText],
  ];

  for (const [state, urlPatterns, textMarkers] of checks) {
    for (const pattern of urlPatterns) {
      if (pattern.test(u)) return { state, reason: `url matches ${pattern}` };
    }
    for (const marker of textMarkers) {
      if (hay.includes(marker)) return { state, reason: `text contains "${marker}"` };
    }
  }
  return { state: "ok", reason: null };
}

export function stateToCode(state) {
  return STATE_TO_CODE[state] ?? "ERROR";
}

/**
 * @returns {"waiting"|"generating"|"paused"|"done"}
 */
export function classifySnapshot({
  text = "",
  busyVisible = false,
  pausedVisible = false,
  unchangedPolls = 0,
  requiredStablePolls = 4,
} = {}) {
  if (pausedVisible && !busyVisible) return "paused";
  if (busyVisible) return "generating";
  if (!String(text).trim()) return "waiting";
  if (unchangedPolls >= Math.max(1, Number(requiredStablePolls) || 1)) return "done";
  return "generating";
}
