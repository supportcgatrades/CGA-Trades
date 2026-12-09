import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, storage } from '../lib/firebase';

export const ALLOWED_SUPPORT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_SUPPORT_DOCUMENT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export const ALLOWED_SUPPORT_ATTACHMENT_MIMES = new Set([
  ...ALLOWED_SUPPORT_IMAGE_MIMES,
  ...ALLOWED_SUPPORT_DOCUMENT_MIMES,
]);

export const MAX_RAW_SUPPORT_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB raw image input
export const MAX_COMPRESSED_SUPPORT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB stored object
export const MAX_SUPPORT_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB stored file

export interface SupportImageAttachmentMetadata {
  attachmentId?: string;
  messageId: string;
  ticketId: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  messageType: 'image' | 'file';
  storagePath: string;
  url: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  width?: number;
  height?: number;
  uploadedAtMs: number;
  uploadStatus: 'uploaded';
}

export interface PreparedSupportImage {
  blob: Blob;
  fileName: string;
  mimeType: string;
  fileSize: number;
  width?: number;
  height?: number;
  previewUrl?: string;
  messageType: 'image' | 'file';
}

export type PreparedSupportAttachment = PreparedSupportImage;

function inferMimeFromFile(file: File): string {
  const explicit = String(file.type || '').toLowerCase().trim();
  if (explicit === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_SUPPORT_ATTACHMENT_MIMES.has(explicit)) {
    return explicit;
  }
  const lowerName = String(file.name || '').toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.pdf')) return 'application/pdf';
  if (lowerName.endsWith('.txt')) return 'text/plain';
  if (lowerName.endsWith('.doc')) return 'application/msword';
  if (lowerName.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  return explicit;
}

export function isImageMimeType(mimeType: string): boolean {
  return String(mimeType || '').toLowerCase().startsWith('image/');
}

export function validateSupportImageFile(file: File): { valid: boolean; mimeType: string; error?: string } {
  if (!file) {
    return { valid: false, mimeType: '', error: 'No image file was selected.' };
  }
  const mimeType = inferMimeFromFile(file);
  if (!ALLOWED_SUPPORT_IMAGE_MIMES.has(mimeType)) {
    return {
      valid: false,
      mimeType,
      error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, WebP, or GIF image.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, mimeType, error: 'Selected image file is empty.' };
  }
  if (file.size > MAX_RAW_SUPPORT_IMAGE_BYTES) {
    return {
      valid: false,
      mimeType,
      error: 'Image file exceeds the 15 MB maximum limit. Please select a smaller screenshot or photo.',
    };
  }
  return { valid: true, mimeType };
}

export function validateSupportAttachmentFile(file: File): {
  valid: boolean;
  mimeType: string;
  kind: 'image' | 'file';
  error?: string;
} {
  if (!file) {
    return { valid: false, mimeType: '', kind: 'file', error: 'No file was selected.' };
  }
  const mimeType = inferMimeFromFile(file);
  const isImage = ALLOWED_SUPPORT_IMAGE_MIMES.has(mimeType);
  const isDoc = ALLOWED_SUPPORT_DOCUMENT_MIMES.has(mimeType);
  if (!isImage && !isDoc) {
    return {
      valid: false,
      mimeType,
      kind: 'file',
      error:
        'Unsupported file format. Accepted formats: JPG, PNG, WebP, GIF, PDF, TXT, DOC, or DOCX.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, mimeType, kind: isImage ? 'image' : 'file', error: 'Selected file is empty.' };
  }
  const maxAllowed =
    isImage && mimeType !== 'image/gif' ? MAX_RAW_SUPPORT_IMAGE_BYTES : MAX_SUPPORT_ATTACHMENT_BYTES;
  if (file.size > maxAllowed) {
    return {
      valid: false,
      mimeType,
      kind: isImage ? 'image' : 'file',
      error: isImage
        ? 'Image file exceeds the maximum upload limit. Please select a file under 10 MB.'
        : 'Document exceeds the 10 MB maximum file size limit.',
    };
  }
  return { valid: true, mimeType, kind: isImage ? 'image' : 'file' };
}

function getExtensionForMime(mimeType: string, rawName: string): string {
  switch (mimeType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'image/gif':
      return 'gif';
    case 'application/pdf':
      return 'pdf';
    case 'text/plain':
      return 'txt';
    case 'application/msword':
      return 'doc';
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      return 'docx';
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    default: {
      const m = String(rawName || '').toLowerCase().match(/\.([a-z0-9]{2,6})$/);
      return m ? m[1] : 'bin';
    }
  }
}

function sanitizeAttachmentFileName(rawName: string, mimeType: string): string {
  const ext = getExtensionForMime(mimeType, rawName);
  const base = String(rawName || 'attachment')
    .replace(/\.[^/.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${base || 'support_attachment'}.${ext}`;
}

export function formatAttachmentByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Prepares either an image (conservatively optimized for crisp receipt readability)
 * or a document (PDF/TXT/DOC/DOCX) for real binary backend upload.
 */
export async function prepareSupportAttachmentFile(file: File): Promise<PreparedSupportImage> {
  const validation = validateSupportAttachmentFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid attachment file.');
  }

  // Non-image documents & animated GIFs preserve their exact binary contents
  if (validation.kind === 'file' || validation.mimeType === 'image/gif') {
    if (file.size > MAX_SUPPORT_ATTACHMENT_BYTES) {
      throw new Error('Attachment exceeds the 10 MB upload limit.');
    }
    const previewUrl =
      validation.kind === 'image' ? URL.createObjectURL(file) : undefined;
    return {
      blob: file,
      fileName: sanitizeAttachmentFileName(file.name, validation.mimeType),
      mimeType: validation.mimeType,
      fileSize: file.size,
      previewUrl,
      messageType: validation.kind,
    };
  }

  const dataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img: HTMLImageElement = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode the selected image file.'));
    el.src = dataUrl;
  });

  const origW = img.naturalWidth || img.width || 1280;
  const origH = img.naturalHeight || img.height || 720;
  const maxDim = 1440;

  let targetW = origW;
  let targetH = origH;
  if (origW > origH && origW > maxDim) {
    targetH = Math.max(1, Math.round((origH * maxDim) / origW));
    targetW = maxDim;
  } else if (origH >= origW && origH > maxDim) {
    targetW = Math.max(1, Math.round((origW * maxDim) / origH));
    targetH = maxDim;
  }

  const outputMime =
    validation.mimeType === 'image/webp'
      ? 'image/webp'
      : validation.mimeType === 'image/png' && targetW * targetH <= 1440 * 1440 && file.size <= 1_800_000
      ? 'image/png'
      : 'image/jpeg';

  if (targetW === origW && targetH === origH && file.size <= 900_000 && validation.mimeType === outputMime) {
    const previewUrl = URL.createObjectURL(file);
    return {
      blob: file,
      fileName: sanitizeAttachmentFileName(file.name, outputMime),
      mimeType: outputMime,
      fileSize: file.size,
      width: origW,
      height: origH,
      previewUrl,
      messageType: 'image',
    };
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing canvas is unavailable.');
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const blob: Blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode image attachment.'));
      },
      outputMime,
      outputMime === 'image/png' ? undefined : 0.86
    );
  });

  if (blob.size > MAX_COMPRESSED_SUPPORT_IMAGE_BYTES) {
    throw new Error('Processed image exceeds the 10 MB upload limit. Please select a smaller file.');
  }

  const previewUrl = URL.createObjectURL(blob);
  return {
    blob,
    fileName: sanitizeAttachmentFileName(file.name, outputMime),
    mimeType: outputMime,
    fileSize: blob.size,
    width: targetW,
    height: targetH,
    previewUrl,
    messageType: 'image',
  };
}

/**
 * Backward-compatible alias for preparing support images or files.
 */
export async function prepareReadableSupportImage(file: File): Promise<PreparedSupportImage> {
  return prepareSupportAttachmentFile(file);
}

/**
 * Uploads binary attachment directly to Firebase Storage (`support_attachments/{ticketId}/{fileName}`)
 * with live progress callbacks and returns structured metadata for persistence in
 * `support_tickets/{ticketId}/messages/{messageId}` (never storing large Base64 strings in Firestore).
 */
export async function uploadSupportAttachmentToStorage(params: {
  ticketId: string;
  messageId: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  prepared: PreparedSupportImage;
  onProgress?: (percent: number) => void;
  idToken?: string;
}): Promise<SupportImageAttachmentMetadata> {
  const { ticketId, messageId, senderId, senderRole, prepared, onProgress } = params;
  if (auth.authStateReady) {
    await auth.authStateReady();
  }
  const currentUser = auth.currentUser;
  const resolvedToken = params.idToken || (await currentUser?.getIdToken());
  if (!resolvedToken || !currentUser) {
    throw new Error('Authentication session expired. Please sign in again to upload attachments.');
  }

  const safeTicketId = ticketId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeMsgId = messageId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const rawName = `${safeMsgId}_${prepared.fileName}`.replace(/[/\\]/g, '_');
  const safeObjectName = rawName.length > 150 ? `${safeMsgId}_${rawName.slice(-110)}` : rawName;
  const storagePath = `support_attachments/${safeTicketId}/${safeObjectName}`;

  if (onProgress) onProgress(10);

  try {
    const fileRef = ref(storage, storagePath);
    const downloadUrl = await new Promise<string>((resolve, reject) => {
      const uploadTask = uploadBytesResumable(fileRef, prepared.blob, {
        contentType: prepared.mimeType,
        cacheControl: 'public, max-age=31536000',
        customMetadata: {
          ticketId: safeTicketId,
          messageId: safeMsgId,
          senderId: String(senderId || currentUser.uid),
          senderRole,
        },
      });

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          if (onProgress && snapshot.totalBytes > 0) {
            const pct = Math.min(
              95,
              Math.max(12, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
            );
            onProgress(pct);
          }
        },
        (error) => {
          reject(error);
        },
        async () => {
          try {
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            resolve(url);
          } catch (urlErr) {
            reject(urlErr);
          }
        }
      );
    });

    if (onProgress) onProgress(100);

    return {
      attachmentId: safeMsgId,
      messageId,
      ticketId,
      senderId: senderId || currentUser.uid,
      senderRole,
      messageType:
        prepared.messageType === 'file' || !isImageMimeType(prepared.mimeType)
          ? 'file'
          : 'image',
      storagePath,
      url: downloadUrl,
      fileName: prepared.fileName,
      mimeType: prepared.mimeType,
      fileSize: prepared.fileSize,
      width: prepared.width,
      height: prepared.height,
      uploadedAtMs: Date.now(),
      uploadStatus: 'uploaded',
    };
  } catch (storageErr: any) {
    const code = String(storageErr?.code || '').toLowerCase();
    const message = String(storageErr?.message || '').toLowerCase();
    const shouldFallbackToServer =
      code.includes('storage/unauthorized') ||
      code.includes('storage/unknown') ||
      code.includes('storage/retry-limit-exceeded') ||
      code.includes('storage/bucket-not-found') ||
      code.includes('storage/project-not-found') ||
      message.includes('cors') ||
      message.includes('network');

    if (!shouldFallbackToServer) {
      throw new Error(storageErr?.message || 'Failed to upload support attachment to Firebase Storage.');
    }

    // Fallback to authenticated server storage endpoint only if bucket rules/CORS are unavailable
    const uploadResponse = await new Promise<{
      attachmentId: string;
      ticketId: string;
      senderId: string;
      storagePath: string;
      url: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      uploadedAtMs: number;
      uploadStatus: 'uploaded';
    }>((resolve, reject) => {
      if (typeof XMLHttpRequest === 'undefined') {
        fetch('/api/support/attachments/upload', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resolvedToken}`,
            'Content-Type': prepared.mimeType,
            'X-Ticket-Id': ticketId,
            'X-Message-Id': messageId,
            'X-Sender-Role': senderRole,
            'X-File-Name': encodeURIComponent(prepared.fileName),
            'X-Mime-Type': prepared.mimeType,
          },
          body: prepared.blob,
        })
          .then(async (res) => {
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              throw new Error(data?.error || data?.message || 'Attachment upload failed.');
            }
            if (onProgress) onProgress(100);
            resolve(data);
          })
          .catch(reject);
        return;
      }

      const xhr = new XMLHttpRequest();
      xhr.open('POST', '/api/support/attachments/upload', true);
      xhr.setRequestHeader('Authorization', `Bearer ${resolvedToken}`);
      xhr.setRequestHeader('Content-Type', prepared.mimeType);
      xhr.setRequestHeader('X-Ticket-Id', ticketId);
      xhr.setRequestHeader('X-Message-Id', messageId);
      xhr.setRequestHeader('X-Sender-Role', senderRole);
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(prepared.fileName));
      xhr.setRequestHeader('X-Mime-Type', prepared.mimeType);

      xhr.upload.onprogress = (evt) => {
        if (onProgress && evt.lengthComputable && evt.total > 0) {
          const pct = Math.min(95, Math.max(15, Math.round((evt.loaded / evt.total) * 100)));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        let parsed: any = null;
        try {
          parsed = JSON.parse(xhr.responseText || '{}');
        } catch {
          parsed = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && parsed?.url) {
          if (onProgress) onProgress(100);
          resolve(parsed);
        } else {
          reject(
            new Error(
              parsed?.error ||
                parsed?.message ||
                storageErr?.message ||
                `Upload failed (HTTP ${xhr.status}).`
            )
          );
        }
      };

      xhr.onerror = () => {
        reject(
          new Error(
            storageErr?.message ||
              'Network error while uploading attachment. Please check your connection and try again.'
          )
        );
      };

      xhr.send(prepared.blob);
    });

    return {
      attachmentId: uploadResponse.attachmentId,
      messageId,
      ticketId: uploadResponse.ticketId || ticketId,
      senderId: uploadResponse.senderId || senderId,
      senderRole,
      messageType:
        prepared.messageType === 'file' || !isImageMimeType(uploadResponse.mimeType || prepared.mimeType)
          ? 'file'
          : 'image',
      storagePath: uploadResponse.storagePath,
      url: uploadResponse.url,
      fileName: uploadResponse.fileName || prepared.fileName,
      mimeType: uploadResponse.mimeType || prepared.mimeType,
      fileSize: uploadResponse.fileSize || prepared.fileSize,
      width: prepared.width,
      height: prepared.height,
      uploadedAtMs: uploadResponse.uploadedAtMs || Date.now(),
      uploadStatus: 'uploaded',
    };
  }
}

export const AGENT_AVATAR_TARGET_MAX_CHARS = 180_000;
export const AGENT_AVATAR_HARD_MAX_CHARS = 240_000;

export interface PreparedAgentAvatarData {
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  width: number;
  height: number;
  byteSize: number;
}

const VALID_BASE64_AVATAR_RE = /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/;

export function selectFittingAgentAvatarCandidate(
  candidates: PreparedAgentAvatarData[],
  targetMaxChars: number = AGENT_AVATAR_TARGET_MAX_CHARS,
  hardMaxChars: number = AGENT_AVATAR_HARD_MAX_CHARS
): PreparedAgentAvatarData {
  const validCandidates = candidates.filter(
    (c) =>
      c &&
      typeof c.dataUrl === 'string' &&
      VALID_BASE64_AVATAR_RE.test(c.dataUrl) &&
      c.byteSize === c.dataUrl.length &&
      c.width > 0 &&
      c.height > 0
  );

  if (validCandidates.length === 0) {
    throw new Error('Could not encode profile image into a valid Base64 image format.');
  }

  const preferred = validCandidates.find((c) => c.dataUrl.length <= targetMaxChars);
  if (preferred) return preferred;

  const withinHardLimit = validCandidates
    .filter((c) => c.dataUrl.length <= hardMaxChars)
    .sort((a, b) => a.dataUrl.length - b.dataUrl.length);

  if (withinHardLimit.length > 0) {
    return withinHardLimit[0];
  }

  throw new Error(
    'Processed profile image still exceeds the safe Firestore document size limit. Please upload a smaller or clearer image.'
  );
}

/**
 * Resizes and compresses a support agent portrait to compact WebP (or JPEG fallback)
 * Base64 Data URL guaranteed to fit comfortably inside a Firestore document without truncation.
 */
export async function prepareAgentProfileDataUrl(file: File): Promise<PreparedAgentAvatarData> {
  const validation = validateSupportImageFile(file);
  if (!validation.valid) {
    throw new Error(
      validation.error || 'Please choose a valid JPG, JPEG, PNG, or WebP image (max 15 MB).'
    );
  }

  const sourceDataUrl: string = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(file);
  });

  const img: HTMLImageElement = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode selected image file.'));
    el.src = sourceDataUrl;
  });

  const origW = img.naturalWidth || img.width || 320;
  const origH = img.naturalHeight || img.height || 320;

  const dimensions = [320, 256, 192];
  const qualities = [0.85, 0.76, 0.66];
  const preferredMimes: Array<'image/webp' | 'image/jpeg'> = ['image/webp', 'image/jpeg'];
  const candidates: PreparedAgentAvatarData[] = [];

  for (const maxDim of dimensions) {
    let targetW = origW;
    let targetH = origH;
    if (origW >= origH && origW > maxDim) {
      targetH = Math.max(1, Math.round((origH * maxDim) / origW));
      targetW = maxDim;
    } else if (origH > origW && origH > maxDim) {
      targetW = Math.max(1, Math.round((origW * maxDim) / origH));
      targetH = maxDim;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas image processing is unavailable.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const mimeType of preferredMimes) {
      for (const quality of qualities) {
        const encoded = canvas.toDataURL(mimeType, quality);
        const actualMime = encoded.startsWith('data:image/webp;base64,')
          ? 'image/webp'
          : encoded.startsWith('data:image/jpeg;base64,')
          ? 'image/jpeg'
          : null;
        if (!actualMime) continue;

        const candidate: PreparedAgentAvatarData = {
          dataUrl: encoded,
          mimeType: actualMime,
          width: targetW,
          height: targetH,
          byteSize: encoded.length,
        };
        candidates.push(candidate);

        if (encoded.length <= AGENT_AVATAR_TARGET_MAX_CHARS && actualMime === 'image/webp') {
          return selectFittingAgentAvatarCandidate(candidates);
        }
      }
    }
  }

  return selectFittingAgentAvatarCandidate(candidates);
}
