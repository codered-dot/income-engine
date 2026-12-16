/**
 * Turn a chat UI answer (HTML from the DOM, or copied text) into clean Markdown.
 * No browser needed: all of this is pure string work and is unit tested.
 */

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "\u2026",
  mdash: "\u2014",
  ndash: "\u2013",
  rsquo: "\u2019",
  lsquo: "\u2018",
  ldquo: "\u201c",
  rdquo: "\u201d",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
};

export function decodeEntities(text) {
  return String(text).replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, name) => {
    const key = name.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(ENTITIES, key)) return ENTITIES[key];
    try {
      if (key.startsWith("#x")) return String.fromCodePoint(parseInt(key.slice(2), 16));
      if (key.startsWith("#")) return String.fromCodePoint(parseInt(key.slice(1), 10));
    } catch {
      return match;
    }
    return match;
  });
}

/**
 * Minimal HTML to Markdown for chat answers.
 * Supports headings, paragraphs, bold/italic/strike, inline code, fenced code,
 * links, ordered and unordered lists, blockquotes, tables (rough), hr and br.
 */
export function htmlToMarkdown(html) {
  if (typeof html !== "string") return "";
  const stash = [];
  const keep = (text) => {
    stash.push(text);
    return `\u0000${stash.length - 1}\u0000`;
  };

  let s = html;
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(script|style|svg|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, "");

  // <pre> code blocks first so inner tags stay literal.
  s = s.replace(/<pre\b([^>]*)>([\s\S]*?)<\/pre>/gi, (_m, attrs, inner) => {
    const langMatch =
      /(?:language|lang)-([a-z0-9+#._-]+)/i.exec(attrs) ||
      /(?:language|lang)-([a-z0-9+#._-]+)/i.exec(inner);
    const lang = langMatch ? langMatch[1].toLowerCase() : "";
    let code = inner
      .replace(/<\/?code\b[^>]*>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, "");
    code = decodeEntities(code).replace(/^\n/, "").replace(/\n+$/, "");
    const fence = code.includes("```") ? "~~~~" : "```";
    return `\n\n${keep(`${fence}${lang}\n${code}\n${fence}`)}\n\n`;
  });

  // Inline code.
  s = s.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner) => {
    const text = decodeEntities(inner.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ");
    const tick = text.includes("`") ? "``" : "`";
    const pad = tick.length > 1 ? " " : "";
    return keep(`${tick}${pad}${text}${pad}${tick}`);
  });

  // Links.
  s = s.replace(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, rawHref, inner) => {
    const href = decodeEntities(rawHref);
    const label = decodeEntities(inner.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim() || href;
    return keep(`[${label}](${href})`);
  });

  // Ordered lists: number the items.
  s = s.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner) => {
    let n = 0;
    const body = inner
      .replace(/<li\b[^>]*>/gi, () => `\n${++n}. `)
      .replace(/<\/li>/gi, "");
    return `\n${body}\n`;
  });

  // Headings.
  s = s.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level, inner) => {
    const text = inner.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    return `\n\n${"#".repeat(Number(level))} ${text}\n\n`;
  });

  // Inline formatting.
  s = s.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, "**$2**");
  s = s.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, "*$2*");
  s = s.replace(/<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, "~~$2~~");

  // Blockquote, hr, br.
  s = s.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => {
    const body = inner.trim().replace(/\n{2,}/g, "\n").replace(/^/gm, "> ");
    return `\n\n${body}\n\n`;
  });
  s = s.replace(/<hr\b[^>]*>/gi, "\n\n---\n\n");
  s = s.replace(/<br\s*\/?>/gi, "\n");

  // List items (unordered; ordered ones were numbered above).
  s = s.replace(/<li\b[^>]*>/gi, "\n- ").replace(/<\/li>/gi, "");

  // Tables (rough).
  s = s.replace(/<\/(td|th)\s*>/gi, " | ").replace(/<\/tr\s*>/gi, "\n");

  // Paragraph and block ends, then opening tags.
  s = s.replace(
    /<\/(p|div|section|article|ul|table|tr|header|footer|main|figure|figcaption|dl|dt|dd)\s*>/gi,
    "\n\n",
  );
  s = s.replace(
    /<(p|div|section|article|ul|table|tr|header|footer|main|figure|figcaption|span|dl|dt|dd)\b[^>]*>/gi,
    "",
  );

  // Everything else is a tag.
  s = s.replace(/<[^>]+>/g, "");
  s = decodeEntities(s);

  // Whitespace between block tags is layout, not content. Stashed code is
  // still a placeholder here, so code blocks keep their spaces.
  s = s
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");

  // Restore stashed Markdown, newest first so nested placeholders resolve.
  for (let i = stash.length - 1; i >= 0; i--) {
    s = s.replaceAll(`\u0000${i}\u0000`, stash[i]);
  }

  return s.replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
}

const CHROME_PATTERNS = [
  "copy(?:\\s+code)?(?:\\s+to\\s+clipboard)?",
  "copy\\s+link",
  "regenerate(?:\\s+response)?",
  "retry",
  "share",
  "edit",
  "like",
  "dislike",
  "thumbs\\s*up",
  "thumbs\\s*down",
  "read\\s+aloud",
  "good\\s+response",
  "bad\\s+response",
  "report",
  "more",
  "show\\s+more",
  "show\\s+less",
  "stop(?:\\s+generating)?",
  "stop\\s+response",
  "continue(?:\\s+generating)?",
  "send",
  "new\\s+chat",
  "save",
  "expand",
  "download",
  "listen",
  "thinking(?:\u2026|\\.{3})?",
  "thought\\s+for\\s+[\\d.]+\\s*(?:s|sec|secs|seconds|m|min|mins|minutes)(?:\\s*[\\d.]+\\s*(?:s|sec|secs|seconds))?",
  "thought\\s+process",
  "show\\s+thinking",
  "hide\\s+thinking",
  "reasoned\\s+for\\s+[\\d.]+\\s*(?:s|sec|secs|seconds)",
  "you",
  "user",
  "assistant",
  "model",
];
const CHROME_LINE = new RegExp(`^(?:${CHROME_PATTERNS.join("|")})$`, "i");

function isChromeLine(line) {
  return CHROME_LINE.test(line.trim());
}

/**
 * Normalise whitespace and strip UI chrome lines from the top and bottom.
 * Chrome inside the answer is kept: a model may legitimately write "Continue".
 */
export function normalizeAnswer(text) {
  if (typeof text !== "string") return "";
  let out = text
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "");
  let lines = out.split("\n").map((line) => line.replace(/[ \t]+$/g, ""));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  let changed = true;
  while (changed && lines.length) {
    changed = false;
    if (lines.length && isChromeLine(lines[0])) {
      lines.shift();
      while (lines.length && !lines[0].trim()) lines.shift();
      changed = true;
    }
    if (lines.length && isChromeLine(lines[lines.length - 1])) {
      lines.pop();
      while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
      changed = true;
    }
  }
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Pick the answer from either DOM HTML or plain text.
 * Returns "" when there is nothing usable.
 */
export function extractAnswer({ html, text } = {}) {
  if (typeof html === "string" && html.trim()) {
    return normalizeAnswer(htmlToMarkdown(html));
  }
  if (typeof text === "string" && text.trim()) {
    return normalizeAnswer(text);
  }
  return "";
}

/** Clean a manually copied or saved answer. `html: true` converts HTML first. */
export function cleanAnswer(raw, { html = false } = {}) {
  if (typeof raw !== "string") return "";
  if (html) return normalizeAnswer(htmlToMarkdown(raw));
  // If a page-saved file is mostly HTML, convert it.
  if (/<(p|div|pre|code|h[1-6]|ul|ol|li|br)\b/i.test(raw) && /<\/[a-z0-9]+>/i.test(raw)) {
    return normalizeAnswer(htmlToMarkdown(raw));
  }
  return normalizeAnswer(raw);
}
