// Small Markdown renderer for the article bodies.
// Supports what the content spec allows and nothing else.

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };

export function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (char) => ENTITIES[char]);
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/'/g, "&#39;");
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[`*_[\]()]/g, "")
    .replace(/[^a-z0-9\u00c0-\u024f\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}

export function renderInline(text) {
  const codes = [];
  let source = String(text).replace(/`([^`]+)`/g, (_, code) => {
    codes.push(code);
    return `\u0000${codes.length - 1}\u0000`;
  });
  source = escapeHtml(source);
  source = source.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (match, label, href) => {
    const raw = href.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    if (!/^(https?:\/\/|\/|#)/i.test(raw)) return match;
    return `<a href="${escapeAttr(raw)}">${label}</a>`;
  });
  source = source.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  source = source.replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  source = source.replace(/\u0000(\d+)\u0000/g, (_, index) => `<code>${escapeHtml(codes[Number(index)])}</code>`);
  return source;
}

export function stripFencedBlocks(markdown) {
  return String(markdown).replace(/```[\s\S]*?```/g, "");
}

/** Pull the FAQ section out of a body: [{question, answer}] as plain text. */
export function extractFaq(markdown) {
  const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
  const faq = [];
  let inFaq = false;
  let current = null;
  let buffer = [];

  const flush = () => {
    if (current) {
      const answer = buffer.join(" ").replace(/\s+/g, " ").trim();
      if (answer) faq.push({ question: current, answer });
    }
    buffer = [];
  };

  for (const line of lines) {
    const heading = line.match(/^(#{2,3})\s+(.*)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      if (level === 2) {
        flush();
        current = null;
        inFaq = /^faq$|^h[äa]ufige fragen$/i.test(text);
        continue;
      }
      if (inFaq && level === 3) {
        flush();
        current = text;
        continue;
      }
    }
    if (inFaq && current && line.trim()) buffer.push(renderInlinePlain(line.trim()));
  }
  flush();
  return faq;
}

function renderInlinePlain(text) {
  return String(text)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1");
}

/**
 * Render a body. Returns HTML, the table of contents, the lead paragraph and
 * the headings in document order.
 */
export function renderMarkdown(markdown) {
  const lines = String(markdown).replace(/\r\n/g, "\n").split("\n");
  const blocks = [];
  let index = 0;
  let list = null;
  let quote = null;
  let lead = null;

  const closeList = () => {
    if (list) {
      blocks.push(`<${list.type}>${list.items.join("")}</${list.type}>`);
      list = null;
    }
  };
  const closeQuote = () => {
    if (quote) {
      blocks.push(`<blockquote>${quote.join("")}</blockquote>`);
      quote = null;
    }
  };

  while (index < lines.length) {
    const line = lines[index];

    if (!line.trim()) {
      closeList();
      closeQuote();
      index += 1;
      continue;
    }

    const fence = line.match(/^```(\w+)?\s*$/);
    if (fence) {
      closeList();
      closeQuote();
      const code = [];
      index += 1;
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        code.push(lines[index]);
        index += 1;
      }
      index += 1;
      const language = fence[1] ? ` class="language-${escapeAttr(fence[1])}"` : "";
      blocks.push(`<pre><code${language}>${escapeHtml(code.join("\n"))}</code></pre>`);
      continue;
    }

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      closeQuote();
      if (heading[1].length === 1) {
        // An H1 in a body is a content error, not a heading.
        blocks.push(`<p>${renderInline(heading[2])}</p>`);
        index += 1;
        continue;
      }
      const level = Math.min(heading[1].length, 3);
      const text = heading[2].trim();
      const id = slugify(renderInlinePlain(text)) || `section-${index}`;
      let unique = id;
      let suffix = 1;
      while (blocks.some((block) => block.includes(`id="${unique}"`))) {
        suffix += 1;
        unique = `${id}-${suffix}`;
      }
      blocks.push(`<h${level} id="${escapeAttr(unique)}">${renderInline(text)}</h${level}>`);
      index += 1;
      continue;
    }

    const unordered = line.match(/^-\s+(.*)$/);
    const ordered = line.match(/^\d+\.\s+(.*)$/);
    if (unordered || ordered) {
      closeQuote();
      const type = unordered ? "ul" : "ol";
      if (!list || list.type !== type) {
        closeList();
        list = { type, items: [] };
      }
      list.items.push(`<li>${renderInline((unordered || ordered)[1])}</li>`);
      index += 1;
      continue;
    }

    // Tables: a header row, a separator row, then body rows.
    if (/^\|.*\|\s*$/.test(line) && index + 1 < lines.length && /^\|?[\s:|-]+\|\s*$/.test(lines[index + 1])) {
      closeList();
      closeQuote();
      const cells = (row) => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());
      const head = cells(line);
      index += 2;
      const rows = [];
      while (index < lines.length && /^\|.*\|\s*$/.test(lines[index])) {
        rows.push(cells(lines[index]));
        index += 1;
      }
      const headHtml = head.map((cell) => `<th>${renderInline(cell)}</th>`).join("");
      const rowsHtml = rows
        .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join("")}</tr>`)
        .join("");
      blocks.push(`<div class="table-wrap"><table><thead><tr>${headHtml}</tr></thead><tbody>${rowsHtml}</tbody></table></div>`);
      continue;
    }

    const quoted = line.match(/^>\s?(.*)$/);
    if (quoted) {
      closeList();
      if (!quote) quote = [];
      quote.push(`<p>${renderInline(quoted[1])}</p>`);
      index += 1;
      continue;
    }

    // Paragraph: join lines until a blank line or a block start.
    closeList();
    closeQuote();
    const paragraph = [line];
    index += 1;
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4})\s+/.test(lines[index]) &&
      !/^```/.test(lines[index]) &&
      !/^-\s+/.test(lines[index]) &&
      !/^\d+\.\s+/.test(lines[index]) &&
      !/^>\s?/.test(lines[index])
    ) {
      paragraph.push(lines[index]);
      index += 1;
    }
    const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
    if (!lead && blocks.length === 0) {
      lead = `<p class="lead">${renderInline(text)}</p>`;
    } else {
      blocks.push(`<p>${renderInline(text)}</p>`);
    }
  }
  closeList();
  closeQuote();

  const toc = [];
  for (const block of blocks) {
    const match = block.match(/^<h2 id="([^"]+)">([\s\S]*?)<\/h2>$/);
    if (match) {
      toc.push({ id: match[1], text: match[2].replace(/<[^>]+>/g, "") });
    }
  }

  return {
    html: blocks.join("\n"),
    lead,
    toc,
    faq: extractFaq(markdown),
  };
}

export function textFromHtml(html) {
  return String(html)
    .replace(/<pre[\s\S]*?<\/pre>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function countWords(text) {
  const clean = String(text).trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}
