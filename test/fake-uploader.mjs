/**
 * Test-only uploader. It stands where a real platform call stands, so the whole
 * guard chain in loop/mirror.mjs runs for real and only the network part is
 * replaced. It records the bytes it was handed, so a test can prove the file
 * came off the runner's own disk.
 */
import { appendFileSync } from "node:fs";
import { createHash } from "node:crypto";

export default async function fakeUpload(platform, item, buf) {
  const log = process.env.FAKE_UPLOAD_LOG;
  if (log) {
    appendFileSync(log, `${JSON.stringify({
      platform,
      title: item.title,
      bytes: buf.length,
      sha256: createHash("sha256").update(buf).digest("hex"),
    })}\n`);
  }
  return { id: `fake-${platform}-1`, url: `https://example.com/fake/${platform}/1` };
}
