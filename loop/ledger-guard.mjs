/**
 * The ledger is the hash record. A record is trusted only when:
 *
 * 1. it carries ok, platform, a 64-hex sha256, an id and an http(s) url;
 * 2. the same platform + id belongs to exactly one sha256 (the same video id
 *    cannot be created from two different files);
 * 3. the id was read back in the same run that created it (readBack: true),
 *    which appendCreatedRecord enforces before it writes anything.
 *
 * sanitizeLedger() drops malformed rows and conflicting identities. It never
 * touches published videos; it only refuses to trust a bad ledger row.
 */
const HEX64 = /^[a-f0-9]{64}$/i;
const clean = (value) => String(value ?? "").trim();
const idKey = (platform, id) => `${clean(platform)}\u0000${clean(id).toLowerCase()}`;

export function trustedRecord(row) {
  if (!row || row.ok !== true || row.dryRun === true) return false;
  if (!clean(row.platform)) return false;
  if (!HEX64.test(clean(row.sha256))) return false;
  if (!clean(row.id)) return false;
  if (!/^https?:\/\//i.test(clean(row.url))) return false;
  return true;
}

/** Drop malformed rows and rows whose platform+id is claimed by two hashes. */
export function sanitizeLedger(ledger) {
  const source = Array.isArray(ledger?.records) ? ledger.records : [];
  const valid = source.filter(trustedRecord);
  const hashesById = new Map();
  for (const row of valid) {
    const key = idKey(row.platform, row.id);
    if (!hashesById.has(key)) hashesById.set(key, new Set());
    hashesById.get(key).add(clean(row.sha256).toLowerCase());
  }
  const kept = valid.filter((row) => hashesById.get(idKey(row.platform, row.id)).size === 1);
  const dropped = source.filter((row) => !kept.includes(row));
  return { ledger: { ...(ledger || {}), records: kept }, dropped };
}

/** A trusted prior row for this exact file hash and platform, or null. */
export function alreadyPublished(ledger, sha256, platform) {
  const hash = clean(sha256).toLowerCase();
  if (!HEX64.test(hash)) return null;
  return (
    (ledger?.records || []).find(
      (row) =>
        trustedRecord(row) &&
        row.platform === platform &&
        clean(row.sha256).toLowerCase() === hash,
    ) || null
  );
}

/**
 * Write a ledger row only when the platform returned an id and url that were
 * read back in this run. Conflicting rows for the same platform+id that point
 * at another file hash are dropped first: they are not trusted.
 */
export function appendCreatedRecord(ledger, record) {
  if (!record || record.ok !== true || record.dryRun === true) {
    throw new Error("LEDGER_REFUSED: not a real successful upload");
  }
  if (record.readBack !== true) {
    throw new Error("LEDGER_REFUSED: no same-run read-back");
  }
  if (!trustedRecord(record)) {
    throw new Error("LEDGER_REFUSED: id, url or sha256 is missing or malformed");
  }
  ledger.records = Array.isArray(ledger.records) ? ledger.records : [];
  const hash = clean(record.sha256).toLowerCase();
  const key = idKey(record.platform, record.id);
  ledger.records = ledger.records.filter((row) => {
    if (row.platform !== record.platform) return true;
    if (idKey(row.platform, row.id) !== key) return true;
    return clean(row.sha256).toLowerCase() === hash;
  });
  const sameHash = ledger.records.find(
    (row) =>
      row.platform === record.platform &&
      clean(row.sha256).toLowerCase() === hash &&
      row.ok === true,
  );
  if (sameHash) {
    throw new Error(`LEDGER_REFUSED: ${record.platform} already has this hash as ${sameHash.id}`);
  }
  const stored = { ...record };
  ledger.records.push(stored);
  return stored;
}
