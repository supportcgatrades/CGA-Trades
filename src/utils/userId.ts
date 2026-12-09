/**
 * Shared Canonical User Public ID utilities (pure TypeScript).
 *
 * Canonical User Public ID Specification:
 * - Exactly 8 uppercase alphanumeric characters
 * - Contains BOTH at least one uppercase letter [A-Z] and at least one digit [0-9]
 * - No spaces, dashes, or special characters
 */

export const CANONICAL_PUBLIC_ID_LENGTH = 8;
export const CANONICAL_PUBLIC_ID_REGEX = /^(?=.*[A-Z])(?=.*[0-9])[A-Z0-9]{8}$/;

const LETTER_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGIT_ALPHABET = '0123456789';
const ALPHANUMERIC_ALPHABET = `${LETTER_ALPHABET}${DIGIT_ALPHABET}`;

function getRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  const cryptoObj = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
    let rand = 0;
    do {
      cryptoObj.getRandomValues(arr);
      rand = arr[0];
    } while (rand >= limit);
    return rand % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

/**
 * Generates an 8-character uppercase alphanumeric User ID guaranteed
 * to contain at least one letter [A-Z] and at least one digit [0-9].
 */
export function generateCanonicalPublicId(): string {
  const chars: string[] = [
    LETTER_ALPHABET.charAt(getRandomInt(LETTER_ALPHABET.length)),
    DIGIT_ALPHABET.charAt(getRandomInt(DIGIT_ALPHABET.length)),
  ];

  while (chars.length < CANONICAL_PUBLIC_ID_LENGTH) {
    chars.push(ALPHANUMERIC_ALPHABET.charAt(getRandomInt(ALPHANUMERIC_ALPHABET.length)));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const j = getRandomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

/**
 * Checks strictly whether a stored ID value matches the canonical format:
 * 8 uppercase alphanumeric chars with both letters and digits.
 */
export function isCanonicalPublicId(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return CANONICAL_PUBLIC_ID_REGEX.test(value);
}

/**
 * Normalizes a Public ID input cleanly by trimming leading/trailing spaces and
 * uppercasing ASCII letters.
 */
export function normalizePublicIdValue(value: unknown): string {
  if (value === undefined || value === null) return '';
  return String(value).trim().toUpperCase();
}

/**
 * Validates and normalizes an entered User ID lookup string (supports canonical
 * 8-char alphanumeric IDs, preserved legacy IDs, or Firebase UIDs; rejects internal spaces).
 */
export function parseUserIdLookupInput(rawInput: unknown): {
  valid: boolean;
  trimmed: string;
  upper: string;
  lower: string;
} {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed || /\s/.test(trimmed) || !/^[a-zA-Z0-9._:-]{2,128}$/.test(trimmed)) {
    return {
      valid: false,
      trimmed,
      upper: trimmed.toUpperCase(),
      lower: trimmed.toLowerCase(),
    };
  }
  return {
    valid: true,
    trimmed,
    upper: trimmed.toUpperCase(),
    lower: trimmed.toLowerCase(),
  };
}

/**
 * Extracts all preserved legacy Public IDs from a user document safely.
 */
export function collectUserLegacyIds(record: Record<string, any> | null | undefined): string[] {
  if (!record || typeof record !== 'object') return [];
  const uid = String(record.uid || record.id || '').trim();
  const canonicalUpper = normalizePublicIdValue(record.public_id);
  const seen = new Set<string>();
  const out: string[] = [];

  const pushCandidate = (val: unknown) => {
    if (val === undefined || val === null) return;
    const raw = String(val).trim();
    if (!raw || raw === uid) return;
    const upper = raw.toUpperCase();
    if (!upper || seen.has(upper)) return;
    seen.add(upper);
    out.push(upper);
  };

  if (Array.isArray(record.legacy_public_ids)) {
    for (const item of record.legacy_public_ids) {
      pushCandidate(item);
    }
  }
  pushCandidate(record.legacy_public_id);
  pushCandidate(record.publicId);
  pushCandidate(record.user_id);
  pushCandidate(record.userId);

  if (record.public_id !== undefined && record.public_id !== null) {
    const rawPub = String(record.public_id).trim();
    if (rawPub && (!isCanonicalPublicId(rawPub) || rawPub.toUpperCase() !== canonicalUpper)) {
      pushCandidate(rawPub);
    }
  }

  return out;
}

/**
 * Computes an idempotent migration patch for an existing user profile doc if its
 * public_id is missing or non-canonical, or if public_id_lower / legacy_public_ids
 * metadata is incomplete. Never modifies uid, doc ID, balances, transactions, or investments.
 */
export function buildUserIdMigrationPatch(
  record: Record<string, any> | null | undefined,
  freshUniqueId?: () => string
): Record<string, any> | null {
  if (!record || typeof record !== 'object') return null;

  const rawExisting = record.public_id !== undefined && record.public_id !== null
    ? String(record.public_id).trim()
    : '';
  const upperExisting = rawExisting.toUpperCase();
  const alreadyCanonical = isCanonicalPublicId(rawExisting);
  const upperIsCanonical = isCanonicalPublicId(upperExisting);

  const legacyList = collectUserLegacyIds(record).filter((id) => id !== upperExisting || !upperIsCanonical);
  const hasLower = record.public_id_lower === rawExisting.toLowerCase() && alreadyCanonical;
  const existingLegacyArr = Array.isArray(record.legacy_public_ids)
    ? record.legacy_public_ids.map((x: any) => String(x || '').trim().toUpperCase()).filter(Boolean)
    : null;
  const legacyMatches =
    existingLegacyArr !== null &&
    existingLegacyArr.length === legacyList.length &&
    legacyList.every((val, idx) => existingLegacyArr[idx] === val);

  if (alreadyCanonical && hasLower && legacyMatches) {
    return null;
  }

  let nextPublicId = '';
  if (upperIsCanonical) {
    nextPublicId = upperExisting;
  } else {
    nextPublicId = freshUniqueId ? freshUniqueId() : generateCanonicalPublicId();
  }

  const finalLegacy = legacyList.filter((id) => id !== nextPublicId);
  const patch: Record<string, any> = {
    public_id: nextPublicId,
    public_id_lower: nextPublicId.toLowerCase(),
    legacy_public_ids: finalLegacy,
    updated_at: new Date().toISOString(),
  };

  if (finalLegacy.length > 0) {
    patch.legacy_public_id = String(record.legacy_public_id || finalLegacy[0]).trim().toUpperCase();
  }

  return patch;
}

/**
 * Exact (never partial/substring) User ID matcher supporting:
 * - Firebase Auth UID / Firestore doc ID
 * - Canonical 8-char alphanumeric public_id (case-insensitive)
 * - Legacy IDs stored in legacy_public_ids, legacy_public_id, publicId, user_id, userId
 */
export function doesUserRecordMatchIdExact(
  record: Record<string, any> | null | undefined,
  rawInput: unknown
): boolean {
  if (!record || typeof record !== 'object') return false;
  const parsed = parseUserIdLookupInput(rawInput);
  if (!parsed.valid) return false;

  const docId = String(record.id ?? '').trim();
  const uid = String(record.uid ?? '').trim();
  if ((docId && docId === parsed.trimmed) || (uid && uid === parsed.trimmed)) {
    return true;
  }

  const candidates = new Set<string>();
  const addVal = (v: unknown) => {
    if (v === undefined || v === null) return;
    const s = String(v).trim().toLowerCase();
    if (s) candidates.add(s);
  };

  addVal(record.public_id);
  addVal(record.public_id_lower);
  addVal(record.publicId);
  addVal(record.legacy_public_id);
  addVal(record.user_id);
  addVal(record.userId);
  if (Array.isArray(record.legacy_public_ids)) {
    for (const item of record.legacy_public_ids) {
      addVal(item);
    }
  }

  return candidates.has(parsed.lower);
}
