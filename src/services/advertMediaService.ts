import { auth, configuredStorageBucket, storage } from '../lib/firebase';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import {
  AdvertAspectRatio,
  AdvertCropRect,
  collectAllReferencedStorageKeys,
  extractStoragePathFromUrl,
} from '../types/advert';

export const ALLOWED_ADVERT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_RAW_ADVERT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB raw upload limit
export const MAX_STORED_ADVERT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB processed storage limit
export const TARGET_OPTIMIZED_BYTES = 2 * 1024 * 1024;

export type AdvertUploadStage = 'validating' | 'preparing' | 'uploading' | 'fallback' | 'verifying' | 'done';

export interface AdvertUploadOptions {
  cropRect?: AdvertCropRect;
  aspectRatio?: AdvertAspectRatio;
  maxWidthPx?: number;
  allowServerFallback?: boolean;
  onProgress?: (percent: number, stage: AdvertUploadStage) => void;
  signal?: AbortSignal;
}

export interface UploadedAdvertMediaResult {
  downloadURL: string;
  storagePath: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSize: number;
  width: number;
  height: number;
  backend: 'firebase_storage' | 'server_storage';
  storageErrorCode?: string;
  storageFallbackReason?: string;
}

export interface ImageUrlValidationResult {
  valid: boolean;
  url: string;
  originalUrl: string;
  width?: number;
  height?: number;
  error?: string;
}

export class AdvertUploadError extends Error {
  code: string;
  retryable: boolean;

  constructor(message: string, code = 'upload_failed', retryable = true) {
    super(message);
    this.name = 'AdvertUploadError';
    this.code = code;
    this.retryable = retryable;
  }
}

export interface ClassifiedStorageError {
  code: string;
  message: string;
  retryable: boolean;
  canFallbackToServer: boolean;
}

export function classifyFirebaseStorageError(
  err: any,
  bucketName?: string
): ClassifiedStorageError {
  const rawCode = String(err?.code || '').toLowerCase().trim();
  const rawMessage = String(err?.message || '').toLowerCase();
  const serverText = String(err?.serverResponse || err?.customData?.serverResponse || '');
  const bucketLabel = bucketName ? `"${bucketName}"` : 'configured Firebase Storage bucket';
  const rawHttpStatus = Number(err?.status_ ?? err?.customData?.httpStatus);
  let serverStatus: number | null =
    Number.isFinite(rawHttpStatus) && rawHttpStatus > 0 ? rawHttpStatus : null;
  let serverMsg = '';

  if (serverText) {
    try {
      const parsed = JSON.parse(serverText);
      const codeNum = Number(parsed?.error?.code);
      if (Number.isFinite(codeNum)) serverStatus = codeNum;
      serverMsg = String(parsed?.error?.message || '').toLowerCase();
    } catch {
      serverMsg = serverText.toLowerCase();
    }
  }

  if (rawCode.includes('storage/canceled') || err?.name === 'AbortError') {
    return {
      code: 'storage/canceled',
      message: 'Image upload was canceled.',
      retryable: true,
      canFallbackToServer: false,
    };
  }

  if (rawCode.includes('storage/unauthenticated') || serverStatus === 401) {
    return {
      code: 'storage/unauthenticated',
      message: 'Authentication required. Please sign in again as an administrator.',
      retryable: false,
      canFallbackToServer: false,
    };
  }

  if (
    rawCode.includes('storage/bucket-not-found') ||
    rawCode.includes('storage/project-not-found') ||
    serverStatus === 404 ||
    serverMsg.includes('does not exist') ||
    (rawCode.includes('storage/unknown') && serverMsg.includes('not found'))
  ) {
    return {
      code: 'storage/bucket-not-found',
      message: `Firebase Storage bucket ${bucketLabel} does not exist or is not provisioned yet.`,
      retryable: true,
      canFallbackToServer: true,
    };
  }

  if (
    rawCode.includes('storage/invalid-default-bucket') ||
    rawCode.includes('storage/no-default-bucket')
  ) {
    return {
      code: 'storage/invalid-bucket',
      message: `Firebase Storage bucket configuration (${bucketLabel}) is invalid or missing.`,
      retryable: false,
      canFallbackToServer: true,
    };
  }

  if (rawCode.includes('storage/unauthorized') || serverStatus === 403) {
    return {
      code: 'storage/unauthorized',
      message:
        'Permission denied by Firebase Storage rules. Verify administrator credentials and deployed storage.rules.',
      retryable: false,
      canFallbackToServer: true,
    };
  }

  if (rawCode.includes('storage/quota-exceeded') || serverStatus === 429 || serverMsg.includes('quota')) {
    return {
      code: 'storage/quota-exceeded',
      message: 'Storage quota or rate limit exceeded. Please try again later.',
      retryable: true,
      canFallbackToServer: true,
    };
  }

  if (
    rawCode.includes('storage/invalid-argument') ||
    rawCode.includes('storage/invalid-url') ||
    rawCode.includes('storage/invalid-checksum')
  ) {
    return {
      code: rawCode,
      message: 'Invalid image file or storage path reference.',
      retryable: false,
      canFallbackToServer: false,
    };
  }

  if (
    rawCode.includes('storage/retry-limit-exceeded') ||
    rawCode.includes('storage/timeout') ||
    rawMessage.includes('network') ||
    rawMessage.includes('cors') ||
    rawMessage.includes('timeout')
  ) {
    return {
      code: 'storage/network-error',
      message: `Unable to reach Firebase Storage (${bucketLabel}) due to network timeout or CORS configuration.`,
      retryable: true,
      canFallbackToServer: true,
    };
  }

  if (rawCode.includes('storage/unknown')) {
    return {
      code: 'storage/unknown',
      message: `Firebase Storage (${bucketLabel}) rejected the upload. Verify the bucket is provisioned, CORS allows this domain, and storage.rules is deployed.`,
      retryable: true,
      canFallbackToServer: true,
    };
  }

  return {
    code: rawCode || 'storage/error',
    message: err?.message || 'Unable to complete image upload to Firebase Storage.',
    retryable: true,
    canFallbackToServer: false,
  };
}

export function inferAdvertImageMime(file: File): string {
  const rawType = String(file?.type || '').toLowerCase().trim();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_ADVERT_IMAGE_MIMES.has(rawType)) return rawType;
  const lowerName = String(file?.name || '').toLowerCase().trim();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return rawType;
}

const ALLOWED_EXTENSION_RE = /\.(jpg|jpeg|png|webp)$/i;

export function validateAdvertImageFile(file: File): {
  valid: boolean;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | '';
  error?: string;
} {
  if (!file) {
    return { valid: false, mimeType: '', error: 'Please select an image file.' };
  }
  const fileName = String(file.name || '').trim();
  if (fileName && fileName.includes('.') && !ALLOWED_EXTENSION_RE.test(fileName)) {
    return {
      valid: false,
      mimeType: '',
      error: 'Unsupported file extension. Allowed formats: JPG, JPEG, PNG, and WEBP.',
    };
  }
  const mimeType = inferAdvertImageMime(file);
  if (mimeType !== 'image/jpeg' && mimeType !== 'image/png' && mimeType !== 'image/webp') {
    return {
      valid: false,
      mimeType: '',
      error: 'Unsupported file format. Please upload a PNG, JPG, JPEG, or WEBP image.',
    };
  }
  if (file.size <= 0) {
    return { valid: false, mimeType, error: 'Selected image file is empty.' };
  }
  if (file.size > MAX_RAW_ADVERT_IMAGE_BYTES) {
    return {
      valid: false,
      mimeType,
      error: 'Image exceeds the 10 MB upload limit. Please select a smaller file.',
    };
  }
  return { valid: true, mimeType };
}

function extensionForMime(mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): 'jpg' | 'png' | 'webp' {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Image timed out while loading. Check that the host allows hotlinking.'));
      }
    }, 9000);

    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if ((img.naturalWidth || img.width) <= 0) {
        reject(new Error('Image decoded with zero dimensions.'));
        return;
      }
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      reject(new Error('Unable to load image from this URL or corrupted image file.'));
    };
    img.src = src;
  });
}

async function readLocalImageFile(file: File | Blob): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await loadImageElement(objectUrl);
  } catch {
    throw new AdvertUploadError(
      'Image file appears corrupted or cannot be decoded as PNG, JPG, or WEBP.',
      'corrupted_image',
      false
    );
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not process advert image in browser canvas.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

function hasFullCrop(cropRect?: AdvertCropRect): boolean {
  if (!cropRect) return true;
  return (
    cropRect.x <= 0.5 &&
    cropRect.y <= 0.5 &&
    cropRect.width >= 99.5 &&
    cropRect.height >= 99.5
  );
}

export async function prepareAdvertImageBlob(
  file: File,
  options?: AdvertUploadOptions
): Promise<{
  blob: Blob;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
  fileName: string;
  fileSize: number;
  width: number;
  height: number;
}> {
  const validation = validateAdvertImageFile(file);
  if (!validation.valid || !validation.mimeType) {
    throw new AdvertUploadError(
      validation.error || 'Invalid advert image file.',
      'invalid_file',
      false
    );
  }

  const originalMime = validation.mimeType;
  const img = await readLocalImageFile(file);
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 450;

  const crop = options?.cropRect;
  const needsCrop = crop && !hasFullCrop(crop);

  // Preserve original uncropped image files directly within the 10 MB Storage limit
  if (!needsCrop && file.size <= MAX_RAW_ADVERT_IMAGE_BYTES) {
    const ext = extensionForMime(originalMime);
    return {
      blob: file,
      mimeType: originalMime,
      extension: ext,
      fileName: `adv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`,
      fileSize: file.size,
      width: natW,
      height: natH,
    };
  }

  const sx = needsCrop ? Math.max(0, Math.round((crop!.x / 100) * natW)) : 0;
  const sy = needsCrop ? Math.max(0, Math.round((crop!.y / 100) * natH)) : 0;
  const sw = needsCrop
    ? Math.max(16, Math.min(natW - sx, Math.round((crop!.width / 100) * natW)))
    : natW;
  const sh = needsCrop
    ? Math.max(16, Math.min(natH - sy, Math.round((crop!.height / 100) * natH)))
    : natH;

  const maxDim = options?.maxWidthPx || 1920;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const outW = Math.max(16, Math.round(sw * scale));
  const outH = Math.max(16, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new AdvertUploadError('Could not initialize browser image processor.', 'canvas_error', true);
  }
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);

  const outputMime: 'image/jpeg' | 'image/png' | 'image/webp' =
    originalMime === 'image/png' ? 'image/webp' : originalMime;

  let processed = await canvasToBlob(canvas, outputMime, 0.9);
  if (processed.size > MAX_STORED_ADVERT_IMAGE_BYTES) {
    processed = await canvasToBlob(canvas, 'image/webp', 0.78);
  }
  if (processed.size > MAX_STORED_ADVERT_IMAGE_BYTES) {
    processed = await canvasToBlob(canvas, 'image/jpeg', 0.75);
  }
  if (processed.size > MAX_STORED_ADVERT_IMAGE_BYTES) {
    throw new AdvertUploadError(
      'Processed image remains larger than 5 MB. Please crop closer or choose a smaller file.',
      'file_too_large',
      false
    );
  }

  const finalMime: 'image/jpeg' | 'image/png' | 'image/webp' =
    processed.type === 'image/webp'
      ? 'image/webp'
      : processed.type === 'image/png'
      ? 'image/png'
      : 'image/jpeg';
  const ext = extensionForMime(finalMime);

  return {
    blob: processed,
    mimeType: finalMime,
    extension: ext,
    fileName: `adv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`,
    fileSize: processed.size,
    width: outW,
    height: outH,
  };
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) {
    throw new AdvertUploadError('Image upload was canceled.', 'storage/canceled', true);
  }
}

function uploadViaServerXhr(params: {
  idToken: string;
  advertId: string;
  prepared: Awaited<ReturnType<typeof prepareAdvertImageBlob>>;
  onProgress?: (percent: number, stage: AdvertUploadStage) => void;
  signal?: AbortSignal;
  storageReason?: string;
}): Promise<{
  url: string;
  storagePath: string;
  fileName: string;
  contentType: string;
  backend: 'firebase_storage' | 'server_storage';
  storageFallbackReason?: string;
}> {
  const { idToken, advertId, prepared, onProgress, signal, storageReason } = params;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AdvertUploadError('Image upload was canceled.', 'storage/canceled', true));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/adverts/upload-image', true);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);
    xhr.setRequestHeader('Content-Type', prepared.mimeType);
    xhr.setRequestHeader('X-Mime-Type', prepared.mimeType);
    xhr.setRequestHeader('X-Advert-Id', advertId);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(prepared.fileName));
    xhr.timeout = 45000;

    const handleAbort = () => {
      try {
        xhr.abort();
      } catch {}
    };
    signal?.addEventListener('abort', handleAbort, { once: true });

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && evt.total > 0) {
        const pct = Math.min(92, Math.max(20, Math.round((evt.loaded / evt.total) * 90)));
        onProgress?.(pct, 'fallback');
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', handleAbort);
      const rawText = String(xhr.responseText || '');
      const contentTypeHeader = String(xhr.getResponseHeader('content-type') || '').toLowerCase();
      const trimmedLower = rawText.trim().slice(0, 120).toLowerCase();
      const looksLikeHtml =
        contentTypeHeader.includes('text/html') ||
        trimmedLower.startsWith('<!doctype') ||
        trimmedLower.startsWith('<html');

      if (looksLikeHtml) {
        reject(
          new AdvertUploadError(
            `${storageReason ? `${storageReason} ` : ''}The /api/adverts/upload-image server fallback endpoint is unavailable in this static deployment. Enable Firebase Storage for the project and deploy storage.rules.`,
            'endpoint_unavailable',
            false
          )
        );
        return;
      }

      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if (xhr.status >= 200 && xhr.status < 300 && data?.url) {
        onProgress?.(100, 'done');
        const resolvedBackend: 'firebase_storage' | 'server_storage' =
          data?.backend === 'firebase_storage' ? 'firebase_storage' : 'server_storage';
        resolve({
          url: String(data.url),
          storagePath: String(
            data.storagePath ||
              (resolvedBackend === 'firebase_storage'
                ? `adverts/${advertId}/${prepared.fileName}`
                : `server_adverts/${advertId}/${prepared.fileName}`)
          ),
          fileName: String(data.fileName || prepared.fileName),
          contentType: String(data.contentType || prepared.mimeType),
          backend: resolvedBackend,
          storageFallbackReason:
            resolvedBackend === 'server_storage'
              ? String(data?.storageError || storageReason || '')
              : undefined,
        });
        return;
      }

      if (xhr.status === 401) {
        reject(new AdvertUploadError(data?.error || 'Admin authentication expired. Sign in again.', 'unauthenticated', false));
      } else if (xhr.status === 403) {
        reject(new AdvertUploadError(data?.error || 'You do not have administrator permission to upload advert media.', 'unauthorized', false));
      } else if (xhr.status === 413) {
        reject(new AdvertUploadError(data?.error || 'Image exceeds the 5 MB upload limit.', 'file_too_large', false));
      } else if (xhr.status === 415) {
        reject(new AdvertUploadError(data?.error || 'Unsupported or corrupted image file.', 'invalid_file', false));
      } else if (xhr.status === 503 || xhr.status === 404) {
        reject(
          new AdvertUploadError(
            `${storageReason ? `${storageReason} ` : ''}${data?.error || `Media upload endpoint returned HTTP ${xhr.status}.`}`,
            `http_${xhr.status}`,
            false
          )
        );
      } else {
        reject(
          new AdvertUploadError(
            data?.error || `Media upload failed (HTTP ${xhr.status}). Please retry.`,
            `http_${xhr.status}`,
            xhr.status >= 500
          )
        );
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', handleAbort);
      reject(new AdvertUploadError('Network connection lost during advert image upload. Please retry.', 'network_error', true));
    };

    xhr.ontimeout = () => {
      signal?.removeEventListener('abort', handleAbort);
      reject(new AdvertUploadError('Image upload timed out. Check your connection and retry.', 'timeout', true));
    };

    xhr.onabort = () => {
      signal?.removeEventListener('abort', handleAbort);
      reject(new AdvertUploadError('Image upload was canceled.', 'storage/canceled', true));
    };

    xhr.send(prepared.blob);
  });
}

export async function uploadAdvertImage(
  advertId: string,
  file: File,
  options?: AdvertUploadOptions
): Promise<UploadedAdvertMediaResult> {
  const onProgress = options?.onProgress;
  const signal = options?.signal;

  onProgress?.(4, 'validating');
  throwIfAborted(signal);

  const safeAdvertId = String(advertId || `adv_${Date.now().toString(36)}`).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeAdvertId || safeAdvertId.length < 3) {
    throw new AdvertUploadError('Invalid campaign identifier for image upload.', 'invalid_reference', false);
  }

  if (auth.authStateReady) {
    await auth.authStateReady();
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new AdvertUploadError(
      'Admin authentication session required to upload advert images. Please sign in again.',
      'storage/unauthenticated',
      false
    );
  }

  let idToken: string;
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    throw new AdvertUploadError(
      'Admin authentication token expired. Please sign in again.',
      'storage/unauthenticated',
      false
    );
  }

  onProgress?.(10, 'preparing');
  const prepared = await prepareAdvertImageBlob(file, options);
  throwIfAborted(signal);

  const activeBucket = configuredStorageBucket || String(storage?.app?.options?.storageBucket || '').trim();
  if (!activeBucket) {
    throw new AdvertUploadError(
      'Firebase Storage bucket is not configured in the application.',
      'storage/invalid-bucket',
      false
    );
  }

  const storagePath = `adverts/${safeAdvertId}/${prepared.fileName}`;
  let storageRef;
  try {
    storageRef = ref(storage, storagePath);
  } catch (refErr: any) {
    throw new AdvertUploadError(
      `Invalid Firebase Storage reference (${storagePath}): ${refErr?.message || 'check bucket configuration'}`,
      'storage/invalid-reference',
      false
    );
  }

  onProgress?.(16, 'uploading');

  try {
    const downloadURL = await new Promise<string>((resolve, reject) => {
      let settled = false;
      const uploadTask: UploadTask = uploadBytesResumable(storageRef, prepared.blob, {
        contentType: prepared.mimeType,
        cacheControl: 'public, max-age=31536000',
        customMetadata: {
          advertId: safeAdvertId,
          uploadedBy: currentUser.uid,
        },
      });

      const cleanup = () => {
        signal?.removeEventListener('abort', handleAbort);
        window.clearTimeout(stallTimer);
      };

      const handleAbort = () => {
        try {
          uploadTask.cancel();
        } catch {}
      };
      signal?.addEventListener('abort', handleAbort, { once: true });

      let stallTimer = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', handleAbort);
        try {
          uploadTask.cancel();
        } catch {}
        reject({
          code: 'storage/timeout',
          message: 'Firebase Storage upload stalled or was blocked by network/CORS timeout.',
        });
      }, 24000);

      const resetStallTimer = () => {
        window.clearTimeout(stallTimer);
        stallTimer = window.setTimeout(() => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener('abort', handleAbort);
          try {
            uploadTask.cancel();
          } catch {}
          reject({
            code: 'storage/timeout',
            message: 'Firebase Storage upload stalled before completion.',
          });
        }, 24000);
      };

      uploadTask.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.bytesTransferred > 0) {
            resetStallTimer();
          }
          if (snapshot.totalBytes > 0) {
            const pct = Math.min(92, Math.max(16, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 90)));
            onProgress?.(pct, 'uploading');
          }
        },
        (taskError) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(taskError);
        },
        async () => {
          if (settled) return;
          try {
            onProgress?.(95, 'verifying');
            const url = await getDownloadURL(uploadTask.snapshot.ref);
            if (!url || !/^https?:\/\//i.test(url)) {
              settled = true;
              cleanup();
              reject(new AdvertUploadError('Firebase Storage returned an invalid download URL.', 'invalid_download_url', true));
              return;
            }
            settled = true;
            cleanup();
            resolve(url);
          } catch (urlErr) {
            settled = true;
            cleanup();
            reject(urlErr);
          }
        }
      );
    });

    onProgress?.(100, 'done');
    return {
      downloadURL,
      storagePath,
      fileName: prepared.fileName,
      contentType: prepared.mimeType,
      mimeType: prepared.mimeType,
      fileSize: prepared.fileSize,
      width: prepared.width,
      height: prepared.height,
      backend: 'firebase_storage',
    };
  } catch (storageErr: any) {
    const classified = classifyFirebaseStorageError(storageErr, activeBucket);
    if (classified.code === 'storage/canceled') {
      throw new AdvertUploadError(classified.message, classified.code, true);
    }

    const rawErrCode = String(storageErr?.code || classified.code || '').trim();
    const shouldAllowFallback = options?.allowServerFallback !== false;

    if (!shouldAllowFallback || !classified.canFallbackToServer) {
      const codeSuffix =
        rawErrCode && !classified.message.includes(rawErrCode) ? ` [${rawErrCode}]` : '';
      throw new AdvertUploadError(
        `${classified.message}${codeSuffix}`,
        classified.code,
        classified.retryable
      );
    }

    console.warn(
      `[AdvertMedia] Firebase Storage primary upload unavailable (${classified.code}): ${classified.message}. Attempting authenticated server media endpoint.`
    );

    onProgress?.(20, 'fallback');
    throwIfAborted(signal);

    try {
      const serverRes = await uploadViaServerXhr({
        idToken,
        advertId: safeAdvertId,
        prepared,
        onProgress,
        signal,
        storageReason: classified.message,
      });

      return {
        downloadURL: serverRes.url,
        storagePath: serverRes.storagePath,
        fileName: serverRes.fileName,
        contentType: prepared.mimeType,
        mimeType: prepared.mimeType,
        fileSize: prepared.fileSize,
        width: prepared.width,
        height: prepared.height,
        backend: serverRes.backend,
        storageErrorCode: serverRes.backend === 'server_storage' ? classified.code : undefined,
        storageFallbackReason:
          serverRes.backend === 'server_storage'
            ? serverRes.storageFallbackReason || classified.message
            : undefined,
      };
    } catch (fallbackErr: any) {
      if (fallbackErr instanceof AdvertUploadError) {
        throw fallbackErr;
      }
      throw new AdvertUploadError(
        `${classified.message} Fallback upload also failed: ${fallbackErr?.message || 'Unknown error.'}`,
        classified.code,
        true
      );
    }
  }
}

export async function deleteUnusedAdvertAsset(
  asset: { storagePath?: string | null; url?: string | null },
  remainingAdverts: any[]
): Promise<void> {
  const rawPath = String(asset?.storagePath || extractStoragePathFromUrl(asset?.url) || '').trim();
  const rawUrl = String(asset?.url || '').trim();
  if (!rawPath && !rawUrl) return;

  const activeRefs = collectAllReferencedStorageKeys(remainingAdverts);
  if ((rawPath && activeRefs.has(rawPath)) || (rawUrl && activeRefs.has(rawUrl))) {
    return; // Still referenced by another advert or slide
  }

  if (rawPath.startsWith('adverts/')) {
    try {
      await deleteObject(ref(storage, rawPath));
    } catch (err: any) {
      const code = String(err?.code || '').toLowerCase();
      if (!code.includes('object-not-found') && !code.includes('unauthorized')) {
        console.warn('Could not delete unused Firebase Storage advert asset:', err?.message || err);
      }
    }
    return;
  }

  if (rawPath.startsWith('server_adverts/') || rawUrl.startsWith('/api/adverts/image/')) {
    try {
      const currentUser = auth.currentUser;
      const idToken = currentUser ? await currentUser.getIdToken() : '';
      if (!idToken) return;
      await fetch('/api/adverts/image', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ storagePath: rawPath, url: rawUrl }),
      });
    } catch {
      // Non-blocking cleanup
    }
  }
}

export function normalizeExternalImageUrl(rawInput: string): string {
  let trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    trimmed = `https:${trimmed}`;
  }
  if (trimmed.startsWith('/api/adverts/image/') || trimmed.startsWith('/')) {
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return trimmed;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return trimmed;
  }

  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname;

  // Imgur landing page -> direct i.imgur image URL
  if ((host === 'imgur.com' || host === 'www.imgur.com') && !path.startsWith('/a/') && !path.startsWith('/gallery/')) {
    const id = path.replace(/^\/+/, '').split('/')[0];
    if (id && /^[a-zA-Z0-9]+$/.test(id)) {
      return `https://i.imgur.com/${id}.png`;
    }
  }

  // Google Drive file share URL -> direct uc?export=view URL
  if (host === 'drive.google.com') {
    const match = path.match(/\/file\/d\/([^/]+)/);
    const idParam = parsed.searchParams.get('id');
    const fileId = match?.[1] || idParam;
    if (fileId) {
      return `https://drive.google.com/uc?export=view&id=${encodeURIComponent(fileId)}`;
    }
  }

  // Dropbox ?dl=0 share link -> ?raw=1
  if (host.endsWith('dropbox.com')) {
    parsed.searchParams.delete('dl');
    parsed.searchParams.set('raw', '1');
    return parsed.toString();
  }

  return parsed.toString();
}

export async function validateAdvertImageUrl(rawUrl: string): Promise<ImageUrlValidationResult> {
  const originalUrl = String(rawUrl || '').trim();
  if (!originalUrl) {
    return { valid: false, url: '', originalUrl, error: 'Enter an image URL or upload an image file.' };
  }

  if (/^(javascript|vbscript):/i.test(originalUrl)) {
    return { valid: false, url: '', originalUrl, error: 'Unsupported URL protocol.' };
  }

  if (originalUrl.startsWith('data:')) {
    return {
      valid: false,
      url: '',
      originalUrl,
      error: 'Please upload local images using the File Upload control rather than pasting Base64 data URLs.',
    };
  }

  const normalized = normalizeExternalImageUrl(originalUrl);
  if (
    !normalized.startsWith('/api/adverts/image/') &&
    !normalized.startsWith('/') &&
    !/^https?:\/\//i.test(normalized)
  ) {
    return {
      valid: false,
      url: normalized,
      originalUrl,
      error: 'Enter a valid https:// image URL (for example https://cdn.example.com/banner.webp).',
    };
  }

  // 1. Direct browser image load test
  try {
    const img = await loadImageElement(normalized);
    return {
      valid: true,
      url: normalized,
      originalUrl,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
    };
  } catch {
    // 2. If user pasted a webpage link (e.g. unsplash page / imgur album), try server og:image resolution
    if (/^https?:\/\//i.test(normalized) && auth.currentUser) {
      try {
        const idToken = await auth.currentUser.getIdToken();
        const res = await fetch('/api/adverts/resolve-image-url', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ url: originalUrl }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.resolvedUrl && data.resolvedUrl !== normalized) {
          const resolvedImg = await loadImageElement(data.resolvedUrl);
          return {
            valid: true,
            url: data.resolvedUrl,
            originalUrl,
            width: resolvedImg.naturalWidth || resolvedImg.width,
            height: resolvedImg.naturalHeight || resolvedImg.height,
          };
        }
        if (!res.ok && data?.error) {
          return {
            valid: false,
            url: normalized,
            originalUrl,
            error: data.error,
          };
        }
      } catch {
        // Fall through to descriptive message
      }
    }

    return {
      valid: false,
      url: normalized,
      originalUrl,
      error:
        'Could not load an image from this URL. Confirm it points directly to a public PNG, JPG, or WebP file and allows external loading, or upload the file directly.',
    };
  }
}
