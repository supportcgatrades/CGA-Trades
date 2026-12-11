import { auth, configuredStorageBucket, firebaseConfig, storage } from '../lib/firebase';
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
export const MAX_STORED_ADVERT_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB processed storage limit

export type AdvertUploadStage = 'validating' | 'preparing' | 'uploading' | 'verifying' | 'done';

export interface AdvertUploadOptions {
  cropRect?: AdvertCropRect;
  aspectRatio?: AdvertAspectRatio;
  maxWidthPx?: number;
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
  createdAt: string;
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
  httpStatus: number | null;
  serverMessage: string;
}

export function classifyFirebaseStorageError(
  err: any,
  bucketName?: string
): ClassifiedStorageError {
  const rawCode = String(err?.code || '').toLowerCase().trim();
  const rawMessage = String(err?.message || '').toLowerCase();
  const serverText = String(err?.serverResponse || err?.customData?.serverResponse || '');
  const projectId = firebaseConfig.projectId || 'configured Firebase project';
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
      serverMsg = String(parsed?.error?.message || '').trim();
    } catch {
      serverMsg = serverText.trim();
    }
  }
  const serverMsgLower = serverMsg.toLowerCase();

  if (rawCode.includes('storage/canceled') || err?.name === 'AbortError') {
    return {
      code: 'storage/canceled',
      message: 'Image upload was canceled.',
      retryable: true,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (rawCode.includes('storage/unauthenticated') || serverStatus === 401) {
    return {
      code: 'storage/unauthenticated',
      message: 'Authentication required. Please sign in again as an administrator.',
      retryable: false,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (
    serverMsgLower.includes('app check') ||
    serverMsgLower.includes('appcheck') ||
    rawMessage.includes('app-check') ||
    rawMessage.includes('appcheck')
  ) {
    return {
      code: 'storage/app-check-failed',
      message: `Firebase App Check rejected the Storage request for ${bucketLabel}. Verify App Check enforcement/site key configuration in Firebase Console.`,
      retryable: false,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (
    serverMsgLower.includes('billing') ||
    serverMsgLower.includes('account is disabled') ||
    serverMsgLower.includes('has not been used in project') ||
    serverMsgLower.includes('service is not enabled')
  ) {
    return {
      code: 'storage/service-unavailable',
      message: `Google Cloud / Firebase Storage API reported a billing or service restriction on project "${projectId}" (${serverMsg || 'check billing & Firebase Storage API status'}).`,
      retryable: false,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (
    rawCode.includes('storage/bucket-not-found') ||
    rawCode.includes('storage/project-not-found') ||
    serverStatus === 404 ||
    serverMsgLower.includes('does not exist') ||
    serverMsgLower.includes('not found')
  ) {
    return {
      code: 'storage/bucket-not-found',
      message: `Firebase Storage returned 404 for bucket ${bucketLabel} in project "${projectId}". Verify the active project ID and exact Storage bucket name in deployment config (VITE_FIREBASE_PROJECT_ID / VITE_FIREBASE_STORAGE_BUCKET) match the provisioned bucket in Firebase Console, and confirm storage.rules is deployed.`,
      retryable: true,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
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
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (rawCode.includes('storage/unauthorized') || serverStatus === 403) {
    return {
      code: 'storage/unauthorized',
      message:
        'Permission denied by Firebase Storage rules (403). Verify you are signed in with an authorized administrator account and that storage.rules is deployed to this bucket.',
      retryable: false,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (rawCode.includes('storage/quota-exceeded') || serverStatus === 429 || serverMsgLower.includes('quota')) {
    return {
      code: 'storage/quota-exceeded',
      message: 'Firebase Storage quota or rate limit exceeded. Please try again later.',
      retryable: true,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (
    rawCode.includes('storage/invalid-argument') ||
    rawCode.includes('storage/invalid-url') ||
    rawCode.includes('storage/invalid-checksum')
  ) {
    return {
      code: rawCode,
      message: 'Invalid image file or Firebase Storage path reference.',
      retryable: false,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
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
      message: `Unable to reach Firebase Storage (${bucketLabel}) due to network timeout or bucket CORS configuration.`,
      retryable: true,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  if (rawCode.includes('storage/unknown')) {
    return {
      code: 'storage/unknown',
      message: `Firebase Storage bucket ${bucketLabel} rejected the upload${serverMsg ? ` (${serverMsg})` : ''}. Confirm the bucket name, CORS policy for this origin, and deployed storage.rules.`,
      retryable: true,
      httpStatus: serverStatus,
      serverMessage: serverMsg,
    };
  }

  return {
    code: rawCode || 'storage/error',
    message: err?.message || 'Unable to complete image upload to Firebase Storage.',
    retryable: true,
    httpStatus: serverStatus,
    serverMessage: serverMsg,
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
      error: 'Unsupported file extension. Allowed formats: PNG, JPG, JPEG, and WEBP.',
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

function generateUniqueFileName(ext: 'jpg' | 'png' | 'webp'): string {
  const entropy =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 10)
      : `${Math.random().toString(36).slice(2, 8)}${Math.random().toString(36).slice(2, 6)}`;
  return `adv_${Date.now()}_${entropy}.${ext}`;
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
      'Image file appears corrupted or cannot be decoded as PNG, JPG, JPEG, or WEBP.',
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

  // Preserve original uncropped image files directly within the 10 MB Firebase Storage limit
  if (!needsCrop && file.size <= MAX_RAW_ADVERT_IMAGE_BYTES) {
    const ext = extensionForMime(originalMime);
    return {
      blob: file,
      mimeType: originalMime,
      extension: ext,
      fileName: generateUniqueFileName(ext),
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

  let processed = await canvasToBlob(canvas, outputMime, 0.92);
  if (processed.size > MAX_STORED_ADVERT_IMAGE_BYTES) {
    processed = await canvasToBlob(canvas, 'image/webp', 0.82);
  }
  if (processed.size > MAX_STORED_ADVERT_IMAGE_BYTES) {
    processed = await canvasToBlob(canvas, 'image/jpeg', 0.78);
  }
  if (processed.size > MAX_STORED_ADVERT_IMAGE_BYTES) {
    throw new AdvertUploadError(
      'Processed image remains larger than 8 MB. Please crop closer or choose a smaller file.',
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
    fileName: generateUniqueFileName(ext),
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

  onProgress?.(10, 'preparing');
  const prepared = await prepareAdvertImageBlob(file, options);
  throwIfAborted(signal);

  const activeBucket =
    String((storage as any)?.bucket || '').trim() ||
    configuredStorageBucket ||
    String(storage?.app?.options?.storageBucket || '').trim();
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
          fileName: prepared.fileName,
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
      createdAt: new Date().toISOString(),
    };
  } catch (storageErr: any) {
    const classified = classifyFirebaseStorageError(storageErr, activeBucket);
    const rawErrCode = String(storageErr?.code || classified.code || '').trim();
    if (classified.code !== 'storage/canceled') {
      console.error('[AdvertStorageDiagnostic]', {
        operation: 'uploadAdvertImage',
        projectId: firebaseConfig.projectId || null,
        configuredStorageBucket: activeBucket,
        appOptionBucket: storage?.app?.options?.storageBucket || null,
        storagePath,
        hasAuthenticatedUser: Boolean(auth.currentUser),
        rawCode: rawErrCode || null,
        classifiedCode: classified.code,
        httpStatus: classified.httpStatus,
        serverMessage: classified.serverMessage || null,
        sdkMessage: storageErr?.message || null,
      });
    }
    const codeSuffix =
      rawErrCode && !classified.message.includes(rawErrCode) ? ` [${rawErrCode}]` : '';
    throw new AdvertUploadError(
      `${classified.message}${codeSuffix}`,
      classified.code,
      classified.retryable
    );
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
      const classified = classifyFirebaseStorageError(err, configuredStorageBucket);
      if (
        !classified.code.includes('object-not-found') &&
        !classified.code.includes('bucket-not-found') &&
        !classified.code.includes('unauthorized')
      ) {
        console.warn('[AdvertStorageDiagnostic]', {
          operation: 'deleteUnusedAdvertAsset',
          projectId: firebaseConfig.projectId || null,
          configuredStorageBucket,
          storagePath: rawPath,
          code: err?.code || classified.code,
          httpStatus: classified.httpStatus,
          message: err?.message || null,
        });
      }
    }
  }
}

export function normalizeExternalImageUrl(rawInput: string): string {
  let trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//')) {
    trimmed = `https:${trimmed}`;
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

  if (originalUrl.startsWith('data:') || originalUrl.startsWith('advert-media://')) {
    return {
      valid: false,
      url: '',
      originalUrl,
      error: 'Please upload local images to Firebase Storage using the File Upload control rather than pasting Base64 or embedded URIs.',
    };
  }

  const normalized = normalizeExternalImageUrl(originalUrl);
  if (!/^https?:\/\//i.test(normalized)) {
    return {
      valid: false,
      url: normalized,
      originalUrl,
      error: 'Enter a valid https:// image URL (for example https://cdn.example.com/banner.webp).',
    };
  }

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
    return {
      valid: false,
      url: normalized,
      originalUrl,
      error:
        'Could not load an image from this URL. Confirm it points directly to a public PNG, JPG, or WebP file and allows external loading, or upload the file directly.',
    };
  }
}
