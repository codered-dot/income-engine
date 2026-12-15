import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanMonitorName,
  monitorIdFor,
  normalizeMonitorUrl,
  parseCheckUrl,
  publicTargetProblem,
} from "../src/validate.mjs";
import { parseIssueForm, isCheckIssue, isProIssue, CHECK_HEADING, PRO_HEADING } from "../src/issue.mjs";
import { hostOf } from "../src/text.mjs";

test("parseCheckUrl accepts a bare host and a full URL, nothing else", () => {
  assert.equal(parseCheckUrl("example.com").toString(), "https://example.com/");
  assert.equal(parseCheckUrl("  http://example.com/path?q=1#x ").toString(), "http://example.com/path?q=1");
  assert.equal(parseCheckUrl("https://sub.example.co.uk:8443/a").toString(), "https://sub.example.co.uk:8443/a");
  assert.equal(parseCheckUrl("ftp://example.com"), null);
  assert.equal(parseCheckUrl("not-a-url"), null);
  assert.equal(parseCheckUrl(""), null);
  assert.equal(parseCheckUrl("file://" + "/etc/" + "passwd"), null);
  assert.equal(parseCheckUrl("https://example.com/" + "a".repeat(600)), null);
});

test("a private host, an IP literal or credentials are refused with one sentence", () => {
  for (const raw of [
    "http://localhost/",
    "http://foo.localhost/",
    "http://127.0.0.1/",
    "http://10.0.0.5/",
    "http://192.168.1.10/",
    "http://172.16.0.1/",
    "http://" + "169.254.169.254" + "/latest/meta-data",
    "http://" + "[::1]/",
    "http://printer.local/",
    "http://service.internal/",
    "http://" + "2130706433/",
    "http://" + "0x7f000001/",
    "http://" + "user" + ":" + "pass" + "@example.com/",
  ]) {
    const result = normalizeMonitorUrl(raw);
    assert.equal(result.ok, false, `${raw} must be refused`);
    assert.ok(result.error.length > 10);
  }
  const ok = normalizeMonitorUrl("Example.COM");
  assert.equal(ok.ok, true);
  assert.equal(ok.url, "https://example.com/");
});

test("publicTargetProblem names the reason plainly", () => {
  assert.match(publicTargetProblem(new URL("http://localhost/")), /private host/);
  assert.match(publicTargetProblem(new URL("http://10.1.2.3/")), /IP address or a private host/);
  assert.equal(publicTargetProblem(new URL("https://example.com/")), null);
});

test("the monitor id is readable and stable per URL and owner", () => {
  const a = monitorIdFor("https://www.example.com/", "alice");
  const b = monitorIdFor("https://www.example.com/", "alice");
  const c = monitorIdFor("https://www.example.com/", "bob");
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.match(a, /^example-com-[0-9a-f]{8}$/);
  assert.equal(cleanMonitorName("", "https://www.example.com/"), "www.example.com");
  assert.equal(cleanMonitorName("  My   shop \n ", "https://x.test/"), "My shop");
  assert.equal(hostOf("https://example.com/a"), "example.com");
});

test("issue-form bodies parse into the fields the bot reads", () => {
  const body = [
    "### Website URL",
    "",
    "https://example.com",
    "",
    "### Name (optional)",
    "",
    "_No response_",
    "",
  ].join("\r\n");
  const fields = parseIssueForm(body);
  assert.equal(fields[CHECK_HEADING], "https://example.com");
  assert.equal(fields["Name (optional)"], "");
  assert.equal(isCheckIssue(body), true);
  assert.equal(isProIssue(body), false);

  const pro = parseIssueForm("### Stripe checkout session id\n\ncs_live_abcdefghijklmnop\n");
  assert.equal(pro[PRO_HEADING], "cs_live_abcdefghijklmnop");
  assert.equal(isProIssue("### Stripe checkout session id\n\ncs_live_abc\n"), true);
  assert.equal(isCheckIssue("hello"), false);
  assert.deepEqual(parseIssueForm(""), {});
});
