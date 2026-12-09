import { describe, expect, it } from 'vitest';
import { generateOgPng, OG_HEIGHT, OG_WIDTH } from '../src/og.js';

function chunkType(png: Uint8Array, offset: number): string {
  return new TextDecoder().decode(png.subarray(offset + 4, offset + 8));
}

function idat(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [];
  let offset = 8;
  while (offset + 12 <= png.byteLength) {
    const length = view.getUint32(offset);
    if (chunkType(png, offset) === 'IDAT') {
      parts.push(png.subarray(offset + 8, offset + 8 + length));
    }
    offset += 12 + length;
    if (chunkType(png, offset - 12) === 'IEND') break;
  }
  const size = parts.reduce((total, part) => total + part.byteLength, 0);
  const merged = new Uint8Array(size);
  let cursor = 0;
  for (const part of parts) {
    merged.set(part, cursor);
    cursor += part.byteLength;
  }
  return merged;
}

describe('OG image generator', () => {
  it('writes a valid PNG with a 1200x630 IHDR', async () => {
    const png = await generateOgPng({
      headline: 'example.com',
      scoreText: '87',
      gradeText: 'B+',
      checks: [
        { title: 'AI crawler access', score: 10, maxScore: 10 },
        { title: 'llms.txt', score: 0, maxScore: 10 },
        { title: 'Structured data', score: 6, maxScore: 12 },
      ],
    });

    expect([...png.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    expect(view.getUint32(8)).toBe(13);
    expect(chunkType(png, 8)).toBe('IHDR');
    expect(view.getUint32(16)).toBe(OG_WIDTH);
    expect(view.getUint32(20)).toBe(OG_HEIGHT);
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(3);
    expect(chunkType(png, png.byteLength - 12)).toBe('IEND');
  });

  it('compresses scanlines that decompress to the full RGBA frame', async () => {
    const png = await generateOgPng({ headline: 'AGENTREADY', scoreText: 'FREE', gradeText: 'AUDIT' });
    const compressed = idat(png);
    expect(compressed.byteLength).toBeGreaterThan(0);

    const stream = new Blob([compressed.slice().buffer as ArrayBuffer]).stream().pipeThrough(new DecompressionStream('deflate'));
    const raw = new Uint8Array(await new Response(stream).arrayBuffer());
    expect(raw.byteLength).toBe(OG_HEIGHT * (1 + OG_WIDTH));
    for (let row = 0; row < OG_HEIGHT; row += 1) {
      expect(raw[row * (1 + OG_WIDTH)]).toBe(0);
    }
  });
});
