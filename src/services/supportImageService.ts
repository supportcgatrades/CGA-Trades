import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { storage } from '../lib/firebase';

export const ALLOWED_SUPPORT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_RAW_SUPPORT_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB raw input
export const MAX_COMPRESSED_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB stored object

export interface SupportImageAttachmentMetadata {
  messageId: string;
  ticketId: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  messageType: 'image';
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
  width: number;
  height: number;
  previewUrl: string;
}

function inferMimeFromFile(file: File): string {
  const explicit = String(file.type || '').toLowerCase().trim();
  if (ALLOWED_SUPPORT_IMAGE_MIMES.has(explicit)) {
    return explicit === 'image/jpg' ? 'image/jpeg' : explicit;
  }
  const lowerName = String(file.name || '').toLowerCase();
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  return explicit;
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
      error: 'Unsupported image format. Please upload a JPG, JPEG, PNG, or WebP image.',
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

function sanitizeAttachmentFileName(rawName: string, mimeType: string): string {
  const ext =
    mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const base = String(rawName || 'receipt')
    .replace(/\.[^/.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `${base || 'payment_evidence'}.${ext}`;
}

/**
 * Compresses & scales image conservatively (max 1440px, quality 0.86) so bank slips,
 * receipts, and transaction IDs stay sharp and readable while preventing oversized uploads.
 */
export async function prepareReadableSupportImage(file: File): Promise<PreparedSupportImage> {
  const validation = validateSupportImageFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Invalid image file.');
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

  // Keep PNG if PNG & modest size (receipt screenshots with crisp UI text stay crystal clear),
  // otherwise JPEG 0.86 or WebP 0.86
  const outputMime =
    validation.mimeType === 'image/webp'
      ? 'image/webp'
      : validation.mimeType === 'image/png' && targetW * targetH <= 1440 * 1440 && file.size <= 1_800_000
      ? 'image/png'
      : 'image/jpeg';

  // If no resize needed and already <= 900 KB in target format, keep original binary crispness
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
    throw new Error('Processed image exceeds 5 MB storage limit. Please upload a cropped receipt or screenshot.');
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
  };
}

/**
 * Uploads compressed binary image to Firebase Storage (NEVER Firestore base64)
 * and returns structured metadata for persistence in `support_tickets/{ticketId}/messages/{messageId}`.
 */
export async function uploadSupportAttachmentToStorage(params: {
  ticketId: string;
  messageId: string;
  senderId: string;
  senderRole: 'user' | 'admin';
  prepared: PreparedSupportImage;
  onProgress?: (percent: number) => void;
}): Promise<SupportImageAttachmentMetadata> {
  const { ticketId, messageId, senderId, senderRole, prepared, onProgress } = params;
  const safePathName = `${messageId}_${prepared.fileName}`;
  const storagePath = `support_attachments/${ticketId}/${safePathName}`;
  const fileRef = storageRef(storage, storagePath);

  await new Promise<void>((resolve, reject) => {
    const task = uploadBytesResumable(fileRef, prepared.blob, {
      contentType: prepared.mimeType,
      customMetadata: {
        ticketId,
        messageId,
        senderId,
        senderRole,
      },
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (onProgress && snapshot.totalBytes > 0) {
          const pct = Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          onProgress(pct);
        }
      },
      (err) => {
        reject(err);
      },
      () => {
        if (onProgress) onProgress(100);
        resolve();
      }
    );
  });

  const url = await getDownloadURL(fileRef);

  return {
    messageId,
    ticketId,
    senderId,
    senderRole,
    messageType: 'image',
    storagePath,
    url,
    fileName: prepared.fileName,
    mimeType: prepared.mimeType,
    fileSize: prepared.fileSize,
    width: prepared.width,
    height: prepared.height,
    uploadedAtMs: Date.now(),
    uploadStatus: 'uploaded',
  };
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

