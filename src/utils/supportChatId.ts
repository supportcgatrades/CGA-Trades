const CHAT_ID_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function hashStringDeterministic(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Generates a unique, human-readable CGA support Chat ID (e.g. CGA-A4K92M7P).
 */
export function generateSupportChatId(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < 8; i += 1) {
    suffix += CHAT_ID_ALPHABET[bytes[i] % CHAT_ID_ALPHABET.length];
  }
  return `CGA-${suffix}`;
}

export function isValidSupportChatId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  return /^CGA-[A-Z0-9]{6,12}$/.test(value.trim().toUpperCase());
}

/**
 * Returns the persisted Chat ID if present, or deterministically derives a clean
 * CGA-XXXXXXXX identifier from legacy ticket IDs so User UI and Admin UI always match.
 */
export function formatSupportChatId(ticket: {
  id?: string | null;
  chatId?: string | null;
  publicId?: string | null;
} | null | undefined): string {
  if (!ticket) return '';
  const explicit = String(ticket.chatId || '').trim().toUpperCase();
  if (isValidSupportChatId(explicit)) {
    return explicit;
  }
  const pub = String(ticket.publicId || '').trim().toUpperCase();
  if (isValidSupportChatId(pub)) {
    return pub;
  }
  const rawId = String(ticket.id || '').trim();
  if (!rawId) return '';

  const alnum = rawId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (alnum.length >= 8) {
    const hashHex = hashStringDeterministic(rawId)
      .toString(36)
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .padStart(4, 'X')
      .slice(0, 4);
    const tail = alnum.slice(-4).padStart(4, '7');
    return `CGA-${hashHex}${tail}`;
  }
  const padded = `${alnum}${hashStringDeterministic(rawId).toString(36).toUpperCase()}`
    .replace(/[^A-Z0-9]/g, '')
    .padEnd(8, '9')
    .slice(0, 8);
  return `CGA-${padded}`;
}

/**
 * Checks whether a support ticket matches an admin search query, supporting:
 * - Exact Chat ID search (e.g. "CGA-A4K92M7P", case-insensitive, with or without "CGA-" prefix)
 * - Exact Firestore ticket ID / publicId / sessionId match
 * - Substring match across customer name, email, username, country, subject, message, agent
 */
export function doesTicketMatchSearchQuery(ticket: any, rawQuery: string): boolean {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) return true;
  const q = trimmed.toLowerCase();
  const qUpper = trimmed.toUpperCase();

  const formattedChatId = formatSupportChatId(ticket).toUpperCase();
  const rawChatId = String(ticket?.chatId || '').trim().toUpperCase();
  const rawPublicId = String(ticket?.publicId || '').trim().toUpperCase();
  const rawId = String(ticket?.id || '').trim().toLowerCase();
  const rawSessionId = String(ticket?.sessionId || '').trim().toLowerCase();

  // Exact Chat ID matches (both full "CGA-XXXX" and bare suffix if length >= 6)
  if (
    formattedChatId === qUpper ||
    (rawChatId && rawChatId === qUpper) ||
    (rawPublicId && rawPublicId === qUpper) ||
    rawId === q ||
    (rawSessionId && rawSessionId === q)
  ) {
    return true;
  }

  // If the admin explicitly typed a Chat ID formatted query ("CGA-..." or exact 8-char code),
  // avoid false-positive fuzzy hits unless exact/suffix matches.
  if (/^cga-[a-z0-9]{4,}$/i.test(trimmed)) {
    return (
      formattedChatId === qUpper ||
      rawChatId === qUpper ||
      rawPublicId === qUpper ||
      rawId === q
    );
  }

  const hay = [
    formattedChatId,
    ticket?.chatId,
    ticket?.id,
    ticket?.publicId,
    ticket?.sessionId,
    ticket?.name,
    ticket?.guestName,
    ticket?.username,
    ticket?.email,
    ticket?.guestEmail,
    ticket?.country,
    ticket?.subject,
    ticket?.message,
    ticket?.lastMessage,
    ticket?.assignedAgentName,
    ticket?.archivedByName,
    ticket?.resolutionReason,
    ticket?.paymentContext?.planName,
    ticket?.paymentContext?.transactionReference,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  return hay.includes(q);
}
