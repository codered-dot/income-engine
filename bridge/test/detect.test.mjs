/**
 * Page classification (walls) and snapshot classification (answer finished).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { SIGNALS, classifyPage, classifySnapshot, stateToCode } from "../lib/detect.mjs";

test("classifyPage returns ok for a neutral chat page", () => {
  const verdict = classifyPage({ url: "https://chat.qwen.ai/", title: "Qwen Chat", text: "Type a message" });
  assert.equal(verdict.state, "ok");
  assert.equal(verdict.reason, null);
});

test("classifyPage detects CAPTCHA text and URLs first", () => {
  assert.equal(classifyPage({ text: "Access Verification - please complete the operation to verify that you are a real person" }).state, "captcha");
  assert.equal(classifyPage({ url: "https://chat.qwen.ai/api/v1/punish?action=captcha" }).state, "captcha");
  assert.equal(classifyPage({ title: "Just a moment..." }).state, "ok");
  assert.equal(classifyPage({ text: "Please verify you are human" }).state, "captcha");
});

test("classifyPage detects login verification questions", () => {
  assert.equal(classifyPage({ title: "Verify it's you", text: "We sent a code to your email" }).state, "verification_required");
  assert.equal(classifyPage({ url: "https://accounts.google.com/signin/v2/challenge/pwd" }).state, "verification_required");
  assert.equal(classifyPage({ text: "Enter the verification code from your authenticator" }).state, "verification_required");
});

test("classifyPage detects login walls by text and URL", () => {
  assert.equal(classifyPage({ url: "https://chat.qwen.ai/auth", text: "Welcome back" }).state, "signed_out");
  assert.equal(classifyPage({ url: "https://chatgpt.com/", text: "Sign in to continue" }).state, "signed_out");
  assert.equal(classifyPage({ url: "https://www.kimi.ai/login" }).state, "signed_out");
});

test("classifyPage detects rate limits and busy states", () => {
  assert.equal(classifyPage({ text: "You've reached your limit. Try again in 3 hours." }).state, "rate_limited");
  assert.equal(classifyPage({ text: "Too many people are chatting with Kimi" }).state, "rate_limited");
  assert.equal(classifyPage({ text: "Server busy, please try again later." }).state, "rate_limited");
});

test("stateToCode maps walls to BridgeError codes", () => {
  assert.equal(stateToCode("captcha"), "CAPTCHA");
  assert.equal(stateToCode("verification_required"), "VERIFICATION_REQUIRED");
  assert.equal(stateToCode("signed_out"), "SIGNED_OUT");
  assert.equal(stateToCode("rate_limited"), "RATE_LIMITED");
  assert.equal(stateToCode("ok"), "ERROR");
});

test("classifySnapshot: waiting, generating, paused, done", () => {
  assert.equal(classifySnapshot({ text: "" }), "waiting");
  assert.equal(classifySnapshot({ text: "partial", busyVisible: true, unchangedPolls: 99 }), "generating");
  assert.equal(classifySnapshot({ text: "partial", pausedVisible: true, unchangedPolls: 0 }), "paused");
  assert.equal(classifySnapshot({ text: "partial", unchangedPolls: 3, requiredStablePolls: 4 }), "generating");
  assert.equal(classifySnapshot({ text: "full answer", unchangedPolls: 4, requiredStablePolls: 4 }), "done");
  // A visible Stop button wins over stable text: Gemini can leave a stale Stop button.
  assert.equal(classifySnapshot({ text: "full answer", busyVisible: true, unchangedPolls: 10 }), "generating");
  // Unchanged empty text is not done.
  assert.equal(classifySnapshot({ text: "   ", unchangedPolls: 10 }), "waiting");
});

test("signals include the known provider walls", () => {
  assert.ok(SIGNALS.captchaText.some((s) => s.includes("complete the operation to verify")));
  assert.ok(SIGNALS.rateLimitedText.includes("too many people are chatting"));
  assert.ok(SIGNALS.signedOutUrl.some((re) => re.test("https://chat.qwen.ai/auth")));
});
