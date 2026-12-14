// A small PDF writer for the audit report.
//
// No dependency: the file is built byte by byte from the standard Helvetica
// fonts every PDF reader has. The layout is a single column of text blocks on
// A4, so a report of any length paginates the same way and the page count is
// known before the file is written.
//
// Text is encoded as WinAnsi. Anything outside that set is transliterated
// first, because a character the font cannot draw would print as a blank.

export const PAGE_W = 595.28;
export const PAGE_H = 841.89;
export const MARGIN = 56;
export const CONTENT_W = PAGE_W - MARGIN * 2;

// Helvetica advance widths, thousandths of an em, for ASCII 32-126.
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

const TRANSLIT = [
  ["→", "->"], ["←", "<-"], ["≥", ">="], ["≤", "<="], ["≈", "~"], ["–", "-"], ["—", "-"],
  ["’", "'"], ["‘", "'"], ["“", '"'], ["”", '"'], ["…", "..."], ["·", "-"], ["×", "x"],
  ["•", "-"], ["\u00a0", " "], ["\t", "    "],
];

const WIN_ANSI = new Map([
  ["ä", 228], ["ö", 246], ["ü", 252], ["Ä", 196], ["Ö", 214], ["Ü", 220], ["ß", 223],
  ["€", 128], ["§", 167], ["°", 176], ["´", 180], ["³", 179], ["²", 178],
]);

function normalise(text) {
  let out = String(text ?? "");
  for (const [from, to] of TRANSLIT) out = out.split(from).join(to);
  return out.replace(/\s+/g, " ");
}

/** A PDF literal string in WinAnsi, with every byte that needs it escaped. */
function pdfString(text) {
  const bytes = [];
  for (const char of normalise(text)) {
    const mapped = WIN_ANSI.get(char);
    if (mapped !== undefined) bytes.push(mapped);
    else if (char.codePointAt(0) < 32 || char.codePointAt(0) > 126) bytes.push(63); // "?"
    else bytes.push(char.codePointAt(0));
  }
  let out = "(";
  for (const byte of bytes) {
    if (byte === 40 || byte === 41 || byte === 92) out += `\\${String.fromCharCode(byte)}`;
    else if (byte < 32 || byte > 126) out += `\\${byte.toString(8).padStart(3, "0")}`;
    else out += String.fromCharCode(byte);
  }
  return `${out})`;
}

export function textWidth(text, size, font = "F1") {
  const str = normalise(text);
  let units = 0;
  for (const char of str) {
    const code = char.codePointAt(0);
    if (code >= 32 && code <= 126) units += HELV[code - 32];
    else units += 556;
  }
  const factor = font === "F2" ? 1.03 : font === "F4" ? 1 : 1;
  if (font === "F4") units = str.length * 600;
  return (units / 1000) * size * factor;
}

/** Greedy word wrap. Long tokens (URLs, hashes) are broken by character. */
export function wrap(text, size, font, maxWidth) {
  const str = normalise(text);
  const lines = [];
  const breakToken = (token) => {
    let piece = "";
    for (const char of token) {
      if (textWidth(piece + char, size, font) > maxWidth && piece) {
        lines.push(piece);
        piece = "";
      }
      piece += char;
    }
    return piece;
  };
  for (const paragraph of str.split("\n")) {
    let line = "";
    for (const token of paragraph.split(" ").filter((item) => item !== "")) {
      const candidate = line ? `${line} ${token}` : token;
      if (textWidth(candidate, size, font) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      line = textWidth(token, size, font) > maxWidth ? breakToken(token) : token;
    }
    lines.push(line);
  }
  return lines;
}

export class Layout {
  constructor({ headerLeft = "", headerRight = "" } = {}) {
    this.headerLeft = headerLeft;
    this.headerRight = headerRight;
    this.pages = [];
    this.ops = [];
    this.y = PAGE_H - MARGIN;
    this.newPage();
  }

  newPage() {
    if (this.ops.length) this.pages.push(this.ops);
    this.ops = [];
    this.y = PAGE_H - MARGIN - 26;
  }

  gap(points) {
    this.y -= points;
  }

  ensure(height) {
    if (this.y - height < MARGIN + 36) this.newPage();
  }

  line(x1, y1, x2, y2, grey = 0.82, width = 0.6) {
    this.ops.push(`${grey} ${grey} ${grey} RG ${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`);
  }

  fill(x, y, w, h, grey) {
    this.ops.push(`${grey} ${grey} ${grey} rg ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  /** One line of text at the cursor, without wrapping. */
  raw(text, { size = 9.5, font = "F1", grey = 0.12, x = MARGIN, align = "left" } = {}) {
    const width = textWidth(text, size, font);
    const startX = align === "right" ? x - width : align === "center" ? x + (CONTENT_W - width) / 2 : x;
    this.ops.push(`BT /${font} ${size} Tf ${grey} ${grey} ${grey} rg 1 0 0 1 ${startX.toFixed(2)} ${this.y.toFixed(2)} Tm ${pdfString(text)} Tj ET`);
  }

  text(text, { size = 9.5, font = "F1", grey = 0.12, lead = 1.5, after = 6, width = CONTENT_W, x = MARGIN } = {}) {
    const lines = wrap(text, size, font, width);
    for (const line of lines) {
      this.ensure(size * lead);
      this.y -= size * lead;
      this.raw(line, { size, font, grey, x });
    }
    this.y -= after;
  }

  bullets(items, { size = 9.5, lead = 1.5, after = 6 } = {}) {
    for (const item of items) {
      const lines = wrap(item, size, "F1", CONTENT_W - 14);
      lines.forEach((line, index) => {
        this.ensure(size * lead);
        this.y -= size * lead;
        if (index === 0) this.raw("-", { size, grey: 0.45 });
        this.raw(line, { size, x: MARGIN + 12 });
      });
    }
    this.y -= after;
  }

  h2(text, { size = 14, before = 16, after = 8 } = {}) {
    this.ensure(size * 3);
    this.y -= before;
    this.raw(text, { size, font: "F2", grey: 0.06 });
    this.y -= size * 0.55;
    this.line(MARGIN, this.y, PAGE_W - MARGIN, this.y, 0.78, 0.8);
    this.y -= after;
  }

  h3(text, { size = 10.5, before = 10, after = 3 } = {}) {
    this.ensure(size * 3);
    this.y -= before;
    this.raw(text, { size, font: "F2", grey: 0.08 });
    this.y -= after;
  }

  /** A two-column row: label on the left, value wrapping on the right. */
  row(label, value, { labelWidth = 128, size = 9, after = 2.5 } = {}) {
    const valueWidth = CONTENT_W - labelWidth;
    const valueLines = wrap(value, size, "F1", valueWidth);
    // The label wraps in its own column: one long label (a path, a header name)
    // must not run under the value.
    const labelLines = wrap(label, size, "F2", labelWidth - 6);
    const count = Math.max(valueLines.length, labelLines.length);
    this.ensure(size * 1.45 * count + after);
    for (let index = 0; index < count; index += 1) {
      this.y -= size * 1.45;
      if (labelLines[index]) this.raw(labelLines[index], { size, font: "F2", grey: 0.35 });
      if (valueLines[index]) this.raw(valueLines[index], { size, x: MARGIN + labelWidth });
    }
    this.y -= after;
  }

  /** Monospaced block with a light background, for file lines and hashes. */
  code(lines, { size = 7.6, lead = 1.45, pad = 8, after = 8 } = {}) {
    const wrapped = [];
    for (const line of lines) wrapped.push(...wrap(line, size, "F4", CONTENT_W - pad * 2));
    const height = wrapped.length * size * lead + pad * 2;
    this.ensure(height + after);
    const top = this.y - 2;
    this.fill(MARGIN, top - height, CONTENT_W, height, 0.955);
    this.y = top - pad;
    for (const line of wrapped) {
      this.y -= size * lead;
      this.raw(line, { size, font: "F4", grey: 0.2, x: MARGIN + pad });
    }
    this.y = top - height - after;
  }

  header() {
    this.raw(this.headerLeft, { size: 7.6, grey: 0.45 });
    this.raw(this.headerRight, { size: 7.6, grey: 0.45, x: PAGE_W - MARGIN, align: "right" });
    this.y -= 8;
    this.line(MARGIN, this.y, PAGE_W - MARGIN, this.y, 0.85, 0.5);
    this.y -= 18;
  }

  build({ title, author = "CodeRed Engine" }) {
    if (this.ops.length) this.pages.push(this.ops);
    const total = this.pages.length;
    const pageOps = this.pages.map((ops, index) => {
      const saved = { ops: this.ops, y: this.y };
      this.ops = [];
      this.y = PAGE_H - MARGIN;
      this.header();
      const footY = MARGIN + 8;
      this.raw(`${pageOf(index + 1, total)}`, { size: 7.6, grey: 0.45, x: MARGIN });
      this.raw(`${author} - ${title}`, { size: 7.6, grey: 0.45, x: PAGE_W - MARGIN, align: "right" });
      this.line(MARGIN, footY + 12, PAGE_W - MARGIN, footY + 12, 0.85, 0.5);
      const result = [...this.ops, ...ops];
      this.ops = saved.ops;
      this.y = saved.y;
      return result;
    });
    this.pages = pageOps;
    return assemble(this, { title, author });
  }
}

function pageOf(page, total) {
  return `Page ${page} of ${total}`;
}

function assemble(layout, { title, author }) {
  const objects = [];
  const add = (body) => {
    objects.push(body);
    return objects.length;
  };

  // Helvetica is a standard font: no file is embedded, every reader has it.
  const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const f4 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");

  const contents = layout.pages.map((ops) => {
    const stream = `${ops.join("\n")}\n`;
    return add(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}endstream`);
  });

  const pagesId = add(""); // filled after page ids are known
  const pageObjectIds = [];
  layout.pages.forEach((_, index) => {
    const id = add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F4 ${f4} 0 R >> >> /Contents ${contents[index]} 0 R >>`);
    pageObjectIds.push(id);
  });
  objects[pagesId - 1] = `<< /Type /Pages /Count ${pageObjectIds.length} /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] >>`;
  const catalogId = add(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  const infoId = add(`<< /Title ${pdfString(title)} /Author ${pdfString(author)} /Producer (CodeRed Engine audit builder) >>`);

  let pdf = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new Uint8Array(Buffer.from(pdf, "latin1"));
}
