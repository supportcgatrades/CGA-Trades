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

export type SupportMessageType = 'text' | 'image';

export interface SupportMessageAttachment {
  storagePath: string;
  url: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedAtMs: number;
  uploadStatus: 'uploaded';
  width?: number;
  height?: number;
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
  messageType?: SupportMessageType;
  attachment?: SupportMessageAttachment;
  metadata?: Record<string, any>;
  clientTimestamp?: number;
}

function sanitizeMessageAttachment(att?: SupportMessageAttachment): SupportMessageAttachment | undefined {
  if (!att || typeof att !== 'object') return undefined;
  const storagePath = typeof att.storagePath === 'string' ? att.storagePath.trim() : '';
  const url = typeof att.url === 'string' ? att.url.trim() : '';
  const fileName = typeof att.fileName === 'string' ? att.fileName.trim().slice(0, 180) : 'attachment';
  const mimeType = typeof att.mimeType === 'string' ? att.mimeType.trim().toLowerCase() : '';
  const fileSize = Number(att.fileSize || 0);

  if (!storagePath || !url) {
    throw new Error('Attachment requires valid storagePath and download URL.');
  }
  if (url.startsWith('data:') || storagePath.startsWith('data:')) {
    throw new Error('Base64 data URIs cannot be stored in Firestore support messages.');
  }
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) {
    throw new Error('Unsupported attachment MIME type.');
  }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > 5 * 1024 * 1024) {
    throw new Error('Attachment fileSize must be between 1 byte and 5 MB.');
  }

  const sanitized: SupportMessageAttachment = {
    storagePath,
    url,
    fileName: fileName || 'image',
    mimeType,
    fileSize: Math.round(fileSize),
    uploadedAtMs:
      typeof att.uploadedAtMs === 'number' && Number.isFinite(att.uploadedAtMs)
        ? att.uploadedAtMs
        : Date.now(),
    uploadStatus: 'uploaded',
  };
  if (typeof att.width === 'number' && Number.isFinite(att.width) && att.width > 0) {
    sanitized.width = Math.round(att.width);
  }
  if (typeof att.height === 'number' && Number.isFinite(att.height) && att.height > 0) {
    sanitized.height = Math.round(att.height);
  }
  return sanitized;
}

export function buildSupportMessageDoc(params: BuildSupportMessageDocParams): Record<string, any> {
  const ticketId = typeof params.ticketId === 'string' ? params.ticketId.trim() : '';
  if (!ticketId) {
    throw new Error('Cannot write support message: ticketId is required.');
  }

  const cleanAttachment = sanitizeMessageAttachment(params.attachment);
  const messageType: SupportMessageType =
    params.messageType === 'image' || cleanAttachment ? 'image' : 'text';

  const rawText = typeof params.text === 'string' ? params.text.trim() : '';
  const fallbackText =
    !rawText && cleanAttachment ? `Sent image: ${cleanAttachment.fileName}` : params.text;
  const text = validateSupportMessageText(fallbackText);
  if (text.startsWith('data:image/')) {
    throw new Error('Inline base64 image strings are not allowed in message text.');
  }

  const senderName =
    typeof params.senderName === 'string' && params.senderName.trim()
      ? params.senderName.trim().slice(0, 120)
      : 'CGA Support';

  const baseDoc: Record<string, any> = {
    ticketId,
    senderType: params.senderType,
    senderName,
    messageType,
    text,
    clientTimestamp:
      typeof params.clientTimestamp === 'number' && Number.isFinite(params.clientTimestamp)
        ? params.clientTimestamp
        : Date.now(),
    created_at: params.createdAtSentinel,
  };

  if (cleanAttachment) {
    baseDoc.attachment = cleanAttachment;
  }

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
