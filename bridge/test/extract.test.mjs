/**
 * Answer extraction and Markdown cleanup, browser-free.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import { cleanAnswer, decodeEntities, extractAnswer, htmlToMarkdown, normalizeAnswer } from "../lib/extract.mjs";

test("decodeEntities handles named, decimal and hex entities", () => {
  assert.equal(decodeEntities("a &amp; b &lt; c &#39;d&#x27;&nbsp;&hellip;"), "a & b < c 'd' \u2026");
});

test("htmlToMarkdown converts a full answer", () => {
  const html = `
    <div class="answer">
      <div>Thinking\u2026</div>
      <p>Here is <strong>the plan</strong> with <em>care</em> and <code>x = 1</code>.</p>
      <h2>Steps</h2>
      <ol><li>First</li><li>Second</li></ol>
      <ul><li>Alpha</li><li>Beta</li></ul>
      <pre><code class="language-js">const a = 1 &lt; 2;
console.log("ok");
</code></pre>
      <p>See <a href="https://example.com/a?b=1&amp;c=2">the source</a>.</p>
      <blockquote><p>Quoted line</p></blockquote>
      <hr>
      <p>Done &amp; dusted&nbsp;now.</p>
      <script>alert(1)</script>
    </div>`;
  const md = htmlToMarkdown(html);
  assert.equal(
    md,
    [
      "Thinking\u2026",
      "",
      "Here is **the plan** with *care* and `x = 1`.",
      "",
      "## Steps",
      "",
      "1. First",
      "2. Second",
      "",
      "- Alpha",
      "- Beta",
      "",
      "```js",
      "const a = 1 < 2;",
      'console.log("ok");',
      "```",
      "",
      "See [the source](https://example.com/a?b=1&c=2).",
      "",
      "> Quoted line",
      "",
      "---",
      "",
      "Done & dusted now.",
    ].join("\n"),
  );
});

test("extractAnswer strips top and bottom UI chrome but keeps chrome inside", () => {
  const html = `
    <div>Copy</div>
    <div>Regenerate</div>
    <div>Thought for 12 seconds</div>
    <p>Step one</p>
    <p>Continue</p>
    <p>Step two</p>
    <div>Copy</div>
    <div>Thumbs up</div>`;
  assert.equal(extractAnswer({ html }), "Step one\n\nContinue\n\nStep two");
});

test("extractAnswer prefers HTML over text and returns empty for nothing", () => {
  assert.equal(extractAnswer({ html: "<p>From <b>HTML</b></p>", text: "plain" }), "From **HTML**");
  assert.equal(extractAnswer({ text: "  Plain   answer  \n\n" }), "Plain   answer");
  assert.equal(extractAnswer({}), "");
  assert.equal(extractAnswer({ html: "   ", text: "" }), "");
});

test("normalizeAnswer removes UI lines with arrows and labels", () => {
  const raw = "You\r\nAssistant\r\nThinking...\r\n\r\n# Title\r\n\r\nBody text.\r\n\r\nCopy\r\nShow more\r\n";
  assert.equal(normalizeAnswer(raw), "# Title\n\nBody text.");
});

test("htmlToMarkdown uses a longer fence when the code contains three backticks", () => {
  const md = htmlToMarkdown("<pre><code>say ```hi``` now</code></pre>");
  assert.match(md, /^~~~~\nsay ```hi``` now\n~~~~$/);
});

test("cleanAnswer auto-detects HTML and handles plain text", () => {
  assert.equal(cleanAnswer("<div><p>Hello <b>world</b></p><button>Copy</button></div>"), "Hello **world**");
  assert.equal(cleanAnswer("Thinking\u2026\n\nPlain markdown answer\n\nCopy\nRegenerate\n"), "Plain markdown answer");
  assert.equal(cleanAnswer("   \n\n "), "");
});
