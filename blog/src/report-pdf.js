// The published report PDF, served byte for byte from the Worker bundle.
//
// The base64 comes from scripts/build-report-pdf.mjs, which reads the committed
// file at report/state-of-ai-readiness-december-2026.pdf. Nothing here edits the
// bytes: the decoded array is checked against the recorded size at load time.

import { REPORT_PDF } from "./report-pdf.generated.js";

export const REPORT_PDF_FILENAME = REPORT_PDF.filename;
export const REPORT_PDF_PATH = `/report/${REPORT_PDF.filename}`;
export const REPORT_PDF_BYTES = REPORT_PDF.bytes;
export const REPORT_PDF_SHA256 = REPORT_PDF.sha256;
export const REPORT_PDF_PAGES = REPORT_PDF.pages;

function decode(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

const FILE = decode(REPORT_PDF.base64);

if (FILE.byteLength !== REPORT_PDF.bytes) {
  throw new Error(`report PDF: decoded ${FILE.byteLength} bytes, expected ${REPORT_PDF.bytes}`);
}

export function reportPdfResponse() {
  return {
    status: 200,
    type: "application/pdf",
    body: FILE,
    cache: "public, max-age=31536000, immutable",
    headers: {
      "content-disposition": `inline; filename="${REPORT_PDF.filename}"`,
      "content-length": String(REPORT_PDF.bytes),
      etag: `"${REPORT_PDF.sha256}"`,
    },
  };
}
