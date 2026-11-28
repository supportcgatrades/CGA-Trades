export type SupportMessageSenderType = 'user' | 'ai' | 'admin' | 'system';

function isPlainObject(value: unknown): value is Record<string, any> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  if ('_methodName' in value || typeof (value as any).toDate === 'function') {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips `undefined` properties and array entries while preserving
 * Firestore FieldValue sentinels (e.g. serverTimestamp()), Timestamp, and Date.
 */
export function sanitizeFirestoreData<T extends Record<string, any>>(data: T): T {
  const out: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      out[key] = value
        .filter((item) => item !== undefined)
        .map((item) => (isPlainObject(item) ? sanitizeFirestoreData(item) : item));
    } else if (isPlainObject(value)) {
      out[key] = sanitizeFirestoreData(value);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

/**
 * Enforces that every persisted chat message text is a non-empty trimmed string
 * compatible with Firestore security rules (`text is string && size >= 1 && <= 8000`).
 */
export function validateSupportMessageText(rawText: unknown, maxLength = 8000): string {
  if (typeof rawText !== 'string') {
    throw new Error('Cannot write support message: text must be a string.');
  }
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new Error('Cannot write support message: text must not be empty.');
  }
  return trimmed.length > maxLength ? trimmed.slice(0, maxLength) : trimmed;
}

export interface BuildSupportMessageDocParams {
  ticketId: string;
  senderType: SupportMessageSenderType;
  senderName: string;
  text: unknown;
  createdAtSentinel: unknown;
  senderUid?: string;
  guestSessionId?: string;
  topicCategory?: string;
  metadata?: Record<string, any>;
  clientTimestamp?: number;
}

export function buildSupportMessageDoc(params: BuildSupportMessageDocParams): Record<string, any> {
  const ticketId = typeof params.ticketId === 'string' ? params.ticketId.trim() : '';
  if (!ticketId) {
    throw new Error('Cannot write support message: ticketId is required.');
  }

  const text = validateSupportMessageText(params.text);
  const senderName =
    typeof params.senderName === 'string' && params.senderName.trim()
      ? params.senderName.trim().slice(0, 120)
      : 'CGA Support';

  const baseDoc: Record<string, any> = {
    ticketId,
    senderType: params.senderType,
    senderName,
    text,
    clientTimestamp:
      typeof params.clientTimestamp === 'number' && Number.isFinite(params.clientTimestamp)
        ? params.clientTimestamp
        : Date.now(),
    created_at: params.createdAtSentinel,
  };

  if (typeof params.senderUid === 'string' && params.senderUid.trim()) {
    baseDoc.senderUid = params.senderUid.trim();
  }
  if (typeof params.guestSessionId === 'string' && params.guestSessionId.trim()) {
    baseDoc.guestSessionId = params.guestSessionId.trim();
  }
  if (typeof params.topicCategory === 'string' && params.topicCategory.trim()) {
    baseDoc.topicCategory = params.topicCategory.trim();
  }
  if (params.metadata && isPlainObject(params.metadata)) {
    const cleanMeta = sanitizeFirestoreData(params.metadata);
    if (Object.keys(cleanMeta).length > 0) {
      baseDoc.metadata = cleanMeta;
    }
  }

  return sanitizeFirestoreData(baseDoc);
}
