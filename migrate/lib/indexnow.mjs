// IndexNow key for the GitHub Pages copy of income-engine.
//
// The same 32-hex key is already used by the Worker sites (see
// .github/workflows/indexping.yml and static-files/README.md). The key is public
// by design: IndexNow requires it to be served as a text file on the host, and
// keyLocation tells the endpoint where to read it.
//
// This file is written to public/<key>.txt by migrate/build.mjs so the live URL
// is https://codered-dot.github.io/income-engine/<key>.txt.

export const INDEXNOW_ORIGIN = "https://codered-dot.github.io/income-engine";
export const INDEXNOW_KEY = "b0f3a1c9d4e27658a1c3f5d709be2468";
export const INDEXNOW_KEY_FILE = `${INDEXNOW_KEY}.txt`;

export function indexNowKeyLocation(origin = INDEXNOW_ORIGIN) {
  return `${String(origin).replace(/\/+$/, "")}/${INDEXNOW_KEY_FILE}`;
}
