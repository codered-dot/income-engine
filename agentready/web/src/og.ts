/**
 * Dependency-free 1200x630 Open Graph card renderer.
 *
 * It writes RGBA pixels, compresses them with the platform zlib stream
 * (`CompressionStream('deflate')`) and wraps the result in a valid PNG.
 * No canvas, no image service, no native modules.
 */

export interface OgCheck {
  title: string;
  score: number;
  maxScore: number;
}

export interface OgCardData {
  headline: string;
  scoreText: string;
  gradeText: string;
  /** Text after the score, usually "/100". Leave empty for a non-numeric card. */
  scoreSuffix?: string;
  checks?: OgCheck[];
}

type PaletteColor = readonly [number, number, number];

const WIDTH = 1200;
const HEIGHT = 630;

/**
 * Indexed PNG: one byte per pixel keeps painting and deflate cheap enough
 * for a free-tier Worker. The palette holds every colour the card uses.
 */
const PALETTE: PaletteColor[] = [
  [11, 13, 18],
  [13, 17, 21],
  [15, 21, 22],
  [245, 247, 239],
  [163, 173, 159],
  [198, 242, 78],
  [255, 209, 102],
  [255, 93, 93],
  [126, 224, 192],
  [255, 159, 104],
  [35, 42, 32],
  [38, 44, 54],
];

const BG = 0;
const BG_2 = 1;
const BG_3 = 2;
const INK = 3;
const MUTED = 4;
const LIME = 5;
const AMBER = 6;
const RED = 7;
const CYAN = 8;
const ORANGE = 9;
const BAR_BG = 10;
const LINE = 11;
const DARK = BG;

/** 5x7 bitmap font. Lowercase input is upper-cased; unknown glyphs render as space. */
const FONT: Record<string, readonly string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  ',': ['00000', '00000', '00000', '00000', '00110', '00110', '01100'],
  ':': ['00000', '00110', '00110', '00000', '00110', '00110', '00000'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '%': ['11001', '11010', '00010', '00100', '01000', '01011', '10011'],
  '?': ['01110', '10001', '00001', '00010', '00100', '00000', '00100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '#': ['01010', '11111', '01010', '01010', '01010', '11111', '01010'],
  '|': ['00100', '00100', '00100', '00100', '00100', '00100', '00100'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  "'": ['00100', '00100', '00000', '00000', '00000', '00000', '00000'],
  _: ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '=': ['00000', '00000', '11111', '00000', '11111', '00000', '00000'],
  '*': ['00000', '10101', '01110', '11111', '01110', '10101', '00000'],
};

function textWidth(text: string, scale: number, spacing = 1): number {
  const characters = Math.max(1, text.length);
  return (characters * (5 + spacing) - spacing) * scale;
}

function fillRect(pixels: Uint8Array, x: number, y: number, width: number, height: number, color: number): void {
  const startX = Math.max(0, x);
  const endX = Math.min(WIDTH, x + width);
  if (endX <= startX) return;
  for (let row = Math.max(0, y); row < Math.min(HEIGHT, y + height); row += 1) {
    const start = row * WIDTH + startX;
    pixels.fill(color, start, start + (endX - startX));
  }
}

function fillRoundRect(
  pixels: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  color: number,
): void {
  const radiusSquared = radius * radius;
  for (let row = y; row < y + height; row += 1) {
    for (let column = x; column < x + width; column += 1) {
      const edgeX = column < x + radius ? x + radius - column : column >= x + width - radius ? column - (x + width - radius - 1) : 0;
      const edgeY = row < y + radius ? y + radius - row : row >= y + height - radius ? row - (y + height - radius - 1) : 0;
      if (edgeX * edgeX + edgeY * edgeY <= radiusSquared) pixels[row * WIDTH + column] = color;
    }
  }
}

function drawText(
  pixels: Uint8Array,
  text: string,
  x: number,
  y: number,
  scale: number,
  color: number,
  spacing = 1,
): void {
  let cursor = x;
  for (const raw of text.toUpperCase()) {
    const glyph = FONT[raw] ?? FONT[' ']!;
    for (let row = 0; row < glyph.length; row += 1) {
      const line = glyph[row]!;
      for (let column = 0; column < line.length; column += 1) {
        if (line[column] === '1') {
          fillRect(pixels, cursor + column * scale, y + row * scale, scale, scale, color);
        }
      }
    }
    cursor += (5 + spacing) * scale;
  }
}

function clip(text: string, max: number): string {
  const clean = text.trim();
  return clean.length <= max ? clean : `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}.`;
}

/** Short labels keep every check name legible on one line of the card. */
const CHECK_SHORT: Record<string, string> = {
  'AI CRAWLER ACCESS': 'CRAWLERS',
  'LLMS.TXT': 'LLMS.TXT',
  'MCP DISCOVERY': 'MCP',
  'MARKDOWN CONTENT NEGOTIATION': 'MARKDOWN',
  'SITEMAP PRESENCE AND FRESHNESS': 'SITEMAP',
  'STRUCTURED DATA': 'SCHEMA',
  'SEMANTIC HTML': 'SEMANTICS',
  'CONTENT EXTRACTABILITY': 'EXTRACTABILITY',
  'ANSWER-ENGINE SIGNALS': 'ANSWERS',
  'MACHINE INTERFACES': 'INTERFACES',
  'PERFORMANCE AND SAFETY BASICS': 'SAFETY',
};

function shortCheckTitle(title: string): string {
  const key = title.trim().toUpperCase();
  return CHECK_SHORT[key] ?? key;
}

function gradeColor(grade: string): number {
  if (grade.startsWith('A')) return LIME;
  if (grade.startsWith('B')) return CYAN;
  if (grade.startsWith('C')) return AMBER;
  if (grade.startsWith('D')) return ORANGE;
  return RED;
}

function ratioColor(ratio: number): number {
  if (ratio >= 0.9) return LIME;
  if (ratio >= 0.5) return AMBER;
  return RED;
}

function background(pixels: Uint8Array): void {
  fillRect(pixels, 0, 0, WIDTH, 180, BG);
  fillRect(pixels, 0, 180, WIDTH, 270, BG_2);
  fillRect(pixels, 0, 450, WIDTH, 180, BG_3);

  fillRect(pixels, 0, 0, WIDTH, 8, LIME);
}

/** Render the OG card and return PNG bytes. */
export async function generateOgPng(data: OgCardData): Promise<Uint8Array> {
  const pixels = new Uint8Array(WIDTH * HEIGHT);
  background(pixels);

  drawText(pixels, 'AI AGENT READINESS AUDIT', 80, 62, 4, MUTED);
  drawText(pixels, clip(data.scoreText, 4), 76, 112, 22, INK);

  const scoreWidth = textWidth(clip(data.scoreText, 4), 22);
  const scoreSuffix = data.scoreSuffix ?? '/100';
  if (scoreSuffix) drawText(pixels, scoreSuffix, 84 + scoreWidth, 210, 7, MUTED);

  const badgeColor = data.gradeText === 'AUDIT' ? LIME : gradeColor(data.gradeText);
  fillRoundRect(pixels, 880, 104, 240, 220, 32, badgeColor);
  const gradeLabel = clip(data.gradeText, 6);
  const gradeScale = Math.max(7, Math.min(16, Math.floor(200 / Math.max(1, gradeLabel.length * 6 - 1))));
  const gradeWidth = textWidth(gradeLabel, gradeScale);
  const gradeY = 174 + Math.round((136 - 7 * gradeScale) / 2);
  const badgeLabel = data.checks && data.checks.length > 0 ? 'GRADE' : 'FREE';
  drawText(pixels, badgeLabel, 910, 136, 4, DARK);
  drawText(pixels, gradeLabel, 1000 - gradeWidth / 2, gradeY, gradeScale, DARK);

  drawText(pixels, data.checks && data.checks.length > 0 ? 'SITE AUDITED' : 'FREE AUDIT', 80, 318, 3, MUTED);
  drawText(pixels, clip(data.headline, 30), 80, 346, 6, INK);

  fillRect(pixels, 80, 404, 1040, 2, LINE);

  if (data.checks && data.checks.length > 0) {
    const lowest = [...data.checks]
      .sort((a, b) => a.score / Math.max(1, a.maxScore) - b.score / Math.max(1, b.maxScore))
      .slice(0, 3);
    lowest.forEach((check, index) => {
      const y = 440 + index * 54;
      const ratio = check.maxScore > 0 ? check.score / check.maxScore : 0;
      drawText(pixels, clip(shortCheckTitle(check.title), 18), 80, y, 4, INK);
      fillRect(pixels, 520, y + 2, 450, 18, BAR_BG);
      fillRect(pixels, 520, y + 2, Math.round(450 * ratio), 18, ratioColor(ratio));
      drawText(pixels, `${check.score}/${check.maxScore}`, 1000, y, 4, MUTED);
    });
  } else {
    drawText(pixels, 'SCORE YOUR SITE', 80, 444, 7, LIME);
    drawText(pixels, 'IN 30 SECONDS. NO SIGNUP.', 80, 516, 4, MUTED);
  }

  drawText(pixels, 'AGENTREADY - FREE AI READINESS AUDIT', 80, 596, 3, MUTED);

  return encodePng(WIDTH, HEIGHT, pixels, PALETTE);
}

let crcTable: Uint32Array | null = null;

function getCrcTable(): Uint32Array {
  if (crcTable) return crcTable;
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  crcTable = table;
  return table;
}

function crc32(bytes: Uint8Array): number {
  const table = getCrcTable();
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = table[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const output = new Uint8Array(12 + data.length);
  const view = new DataView(output.buffer);
  view.setUint32(0, data.length);
  output.set(typeBytes, 4);
  output.set(data, 8);
  const crcInput = new Uint8Array(4 + data.length);
  crcInput.set(typeBytes, 0);
  crcInput.set(data, 4);
  view.setUint32(8 + data.length, crc32(crcInput));
  return output;
}

async function deflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes.buffer as ArrayBuffer]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function join(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

async function encodePng(
  width: number,
  height: number,
  pixels: Uint8Array,
  palette: readonly PaletteColor[],
): Promise<Uint8Array> {
  const raw = new Uint8Array((width + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width + 1)] = 0;
    raw.set(pixels.subarray(y * width, (y + 1) * width), y * (width + 1) + 1);
  }

  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width);
  headerView.setUint32(4, height);
  header[8] = 8; // bit depth
  header[9] = 3; // indexed colour
  header[10] = 0; // deflate
  header[11] = 0; // adaptive filtering
  header[12] = 0; // no interlace

  const plte = new Uint8Array(palette.length * 3);
  palette.forEach((color, index) => {
    plte[index * 3] = color[0];
    plte[index * 3 + 1] = color[1];
    plte[index * 3 + 2] = color[2];
  });

  return join([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('PLTE', plte),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array()),
  ]);
}

export { WIDTH as OG_WIDTH, HEIGHT as OG_HEIGHT };
