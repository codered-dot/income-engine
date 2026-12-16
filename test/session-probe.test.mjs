/**
 * Read-only YouTube readiness probe: exact statuses, exact error body, and no
 * upload bytes. It must never follow the resumable Location header.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { probeYoutube } from "../loop/session-probe.mjs";

const ENV = {
  YOUTUBE_CLIENT_ID: "client-id",
  YOUTUBE_CLIENT_SECRET: "client-secret",
  YOUTUBE_REFRESH_TOKEN: "refresh-token",
};
const META = { title: "Probe title", description: "Probe description", tags: ["ark"], categoryId: "20", bytes: 1234 };

function response(status, body = "", headers = {}) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? "OK" : "Forbidden",
    headers: { get: (name) => headers[String(name).toLowerCase()] || null },
    text: async () => text,
  };
}

test("probe reports uploadLimitExceeded with the exact error body and sends no PUT", async () => {
  const calls = [];
  const limitBody = {
    error: {
      code: 403,
      message: "The user has exceeded the number of videos they may upload.",
      errors: [{ reason: "uploadLimitExceeded", domain: "youtube.quota", message: "The user has exceeded the number of videos they may upload." }],
    },
  };
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET", headers: init.headers || {}, body: init.body });
    if (url.includes("oauth2.googleapis.com/token")) {
      return response(200, { access_token: "secret-token", token_type: "Bearer", expires_in: 3600, scope: "https://www.googleapis.com/auth/youtube.upload" });
    }
    if (url.includes("youtube/v3/channels")) {
      return response(403, { error: { code: 403, message: "Request had insufficient authentication scopes.", errors: [{ reason: "insufficientPermissions" }] } });
    }
    if (url.includes("upload/youtube/v3/videos")) {
      return response(403, limitBody);
    }
    throw new Error(`unexpected call ${url}`);
  };
  const out = await probeYoutube({ env: ENV, fetchImpl, meta: META, now: Date.UTC(2026, 11, 16, 15, 0, 0) });
  assert.equal(out.token.status, 200);
  assert.equal(out.token.hasAccessToken, true);
  assert.equal("access_token" in out.token, false, "access token is never written to the report");
  assert.equal(out.channels.status, 403);
  assert.equal(out.channels.errorReason, "insufficientPermissions");
  assert.equal(out.resumableInit.status, 403);
  assert.equal(out.resumableInit.limitExceeded, true);
  assert.equal(out.resumableInit.bytesSent, 0);
  assert.match(out.resumableInit.errorBody, /uploadLimitExceeded/);
  assert.equal(out.ok, false);
  assert.equal(calls.length, 3, "token, channels.list, resumable init only");
  assert.equal(calls.filter((call) => call.method === "PUT").length, 0, "no PUT and no bytes sent");
  assert.equal(calls[2].headers["x-upload-content-length"], "1234");
  assert.equal(calls[2].method, "POST");
});

test("probe treats a 200 resumable Location as ready without following it", async () => {
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, method: init.method || "GET" });
    if (url.includes("oauth2.googleapis.com/token")) {
      return response(200, { access_token: "secret-token", expires_in: 3600 });
    }
    if (url.includes("youtube/v3/channels")) {
      return response(200, { items: [{ id: "UC1", snippet: { title: "CodeRed" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } }, status: { privacyStatus: "public" } }] });
    }
    if (url.includes("upload/youtube/v3/videos")) {
      return response(200, "", { location: "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&upload_id=abc" });
    }
    throw new Error(`unexpected call ${url}`);
  };
  const out = await probeYoutube({ env: ENV, fetchImpl, meta: META });
  assert.equal(out.resumableInit.status, 200);
  assert.equal(out.resumableInit.locationHeaderPresent, true);
  assert.equal(out.resumableInit.bytesSent, 0);
  assert.equal("location" in out.resumableInit, false, "the upload session URL is not written to the report");
  assert.equal(out.ok, true);
  assert.equal(calls.length, 3);
});

test("probe reports missing secrets and makes no request", async () => {
  let called = 0;
  const out = await probeYoutube({
    env: {},
    fetchImpl: async () => {
      called += 1;
      throw new Error("no request expected");
    },
    meta: META,
  });
  assert.equal(out.ok, false);
  assert.match(out.error, /MISSING_SECRET/);
  assert.deepEqual(out.missingSecrets, ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET", "YOUTUBE_REFRESH_TOKEN"]);
  assert.equal(called, 0);
});
