import { useEffect, useState } from 'react';
import { auth, configuredStorageBucket, db, firebaseConfig, storage } from '../lib/firebase';
import {
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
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
  extractAdvertMediaAssetId,
  extractStoragePathFromUrl,
  isAdvertMediaUri,
} from '../types/advert';

export const ALLOWED_ADVERT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_RAW_ADVERT_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB raw upload limit
export const MAX_STORED_ADVERT_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB Firebase Storage processed limit
const MAX_FIRESTORE_MEDIA_BINARY_BYTES = 660 * 1024; // Guarantees dataUrl + doc stays strictly < 1 MiB
const MAX_FIRESTORE_MEDIA_DATAURL_CHARS = 900_000;
const BUCKET_PROBE_TTL_MS = 60 * 1000;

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

const resolvedAdvertMediaCache = new Map<string, string>();
const inflightAdvertMediaFetches = new Map<string, Promise<string>>();
const decodedAdvertImageUrls = new Set<string>();
const inflightImageDecodes = new Map<string, Promise<boolean>>();
let bucketAvailabilityCache: { bucket: string; available: boolean; checkedAtMs: number } | null = null;

const PUBLISHED_ADVERTS_STORAGE_KEY = 'cga_published_adverts_cache_v1';
const MEDIA_LRU_STORAGE_KEY = 'cga_adv_med_lru_v1';
const MEDIA_ITEM_STORAGE_PREFIX = 'cga_adv_med_';
const MAX_CACHED_MEDIA_ITEMS = 8;

function readMediaLruList(): string[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(MEDIA_LRU_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && id.length > 0) : [];
  } catch {
    return [];
  }
}

function writeMediaLruList(list: string[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(MEDIA_LRU_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage write restriction
  }
}

function removeMediaFromLocalStorage(assetId: string): void {
  if (!assetId) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(`${MEDIA_ITEM_STORAGE_PREFIX}${assetId}`);
    const nextLru = readMediaLruList().filter((id) => id !== assetId);
    writeMediaLruList(nextLru);
  } catch {
    // Ignore storage removal errors
  }
}

function persistMediaToLocalStorage(assetId: string, dataUrl: string): void {
  if (!assetId || !dataUrl) return;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const key = `${MEDIA_ITEM_STORAGE_PREFIX}${assetId}`;
    let lru = readMediaLruList().filter((id) => id !== assetId);

    while (lru.length >= MAX_CACHED_MEDIA_ITEMS) {
      const evicted = lru.shift();
      if (evicted) {
        try {
          window.localStorage.removeItem(`${MEDIA_ITEM_STORAGE_PREFIX}${evicted}`);
        } catch {}
      }
    }

    try {
      window.localStorage.setItem(key, dataUrl);
    } catch {
      // Evict older cached images on QuotaExceededError and retry once
      while (lru.length > 0) {
        const evicted = lru.shift();
        if (evicted) {
          try {
            window.localStorage.removeItem(`${MEDIA_ITEM_STORAGE_PREFIX}${evicted}`);
          } catch {}
        }
      }
      try {
        window.localStorage.setItem(key, dataUrl);
      } catch {
        writeMediaLruList(lru);
        return;
      }
    }

    lru.push(assetId);
    writeMediaLruList(lru);
  } catch {
    // Non-fatal cache miss
  }
}

function hydrateAdvertMediaCacheFromStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const lru = readMediaLruList();
    for (const assetId of lru) {
      const val = window.localStorage.getItem(`${MEDIA_ITEM_STORAGE_PREFIX}${assetId}`);
      if (val && /^data:image\/(jpeg|png|webp);base64,/i.test(val)) {
        resolvedAdvertMediaCache.set(`advert-media://${assetId}`, val);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

hydrateAdvertMediaCacheFromStorage();

export function readCachedPublishedAdverts(): any[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(PUBLISHED_ADVERTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeCachedPublishedAdverts(adverts: any[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = Array.isArray(adverts) ? adverts : [];
    window.localStorage.setItem(PUBLISHED_ADVERTS_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota / private-mode restrictions
  }
}

export function isAdvertImageDecoded(url?: string | null): boolean {
  const key = String(url || '').trim();
  return Boolean(key && decodedAdvertImageUrls.has(key));
}

export function markAdvertImageDecoded(url?: string | null): void {
  const key = String(url || '').trim();
  if (key) {
    decodedAdvertImageUrls.add(key);
  }
}

export function warmBrowserImageDecode(src?: string | null): Promise<boolean> {
  const cleanSrc = String(src || '').trim();
  if (!cleanSrc || typeof window === 'undefined') return Promise.resolve(false);
  if (decodedAdvertImageUrls.has(cleanSrc)) return Promise.resolve(true);

  const existing = inflightImageDecodes.get(cleanSrc);
  if (existing) return existing;

  const promise = new Promise<boolean>((resolve) => {
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'sync';
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (ok) decodedAdvertImageUrls.add(cleanSrc);
      inflightImageDecodes.delete(cleanSrc);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), 6000);
    img.onload = () => {
      window.clearTimeout(timer);
      if (typeof img.decode === 'function') {
        img.decode().then(() => finish(true)).catch(() => finish(true));
      } else {
        finish(true);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      finish(false);
    };
    img.src = cleanSrc;
  });

  inflightImageDecodes.set(cleanSrc, promise);
  return promise;
}

export function primeAdvertMediaCache(mediaUri: string, dataUrl: string): void {
  const key = String(mediaUri || '').trim();
  const val = String(dataUrl || '').trim();
  if (key && val) {
    resolvedAdvertMediaCache.set(key, val);
    const assetId = extractAdvertMediaAssetId(key);
    if (assetId) {
      persistMediaToLocalStorage(assetId, val);
    }
    void warmBrowserImageDecode(val);
  }
}

export function getCachedAdvertMediaUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (!isAdvertMediaUri(trimmed)) return trimmed;
  return resolvedAdvertMediaCache.get(trimmed) || '';
}

export async function resolveAdvertMediaUrl(rawUrl?: string | null): Promise<string> {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (!isAdvertMediaUri(trimmed)) return trimmed;

  const cached = resolvedAdvertMediaCache.get(trimmed);
  if (cached) return cached;

  const existingFetch = inflightAdvertMediaFetches.get(trimmed);
  if (existingFetch) return existingFetch;

  const assetId = extractAdvertMediaAssetId(trimmed);
  if (!assetId) return '';

  const promise = (async () => {
    try {
      const assetRef = doc(db, 'advert_media', assetId);
      let snap = await getDoc(assetRef);
      if (!snap.exists()) {
        try {
          snap = await getDocFromServer(assetRef);
        } catch {
          // Offline or unavailable
        }
      }
      if (!snap.exists()) return '';
      const dataUrl = String(snap.data()?.dataUrl || '').trim();
      if (dataUrl && /^data:image\/(jpeg|png|webp);base64,/i.test(dataUrl)) {
        resolvedAdvertMediaCache.set(trimmed, dataUrl);
        persistMediaToLocalStorage(assetId, dataUrl);
        void warmBrowserImageDecode(dataUrl);
        return dataUrl;
      }
      return '';
    } catch (err: any) {
      const msg = String(err?.message || err || '');
      if (msg.toLowerCase().includes('permission')) {
        console.warn('[AdvertMedia] Firestore read permission notice for asset:', assetId, msg);
      }
      return '';
    } finally {
      inflightAdvertMediaFetches.delete(trimmed);
    }
  })();

  inflightAdvertMediaFetches.set(trimmed, promise);
  return promise;
}

export async function preloadAdvertMediaUrls(
  urls: Array<string | undefined | null>
): Promise<void> {
  const unique = Array.from(
    new Set((urls || []).map((u) => String(u || '').trim()).filter(Boolean))
  );
  if (unique.length === 0) return;

  await Promise.allSettled(
    unique.map(async (u) => {
      if (isAdvertMediaUri(u)) {
        const resolved = await resolveAdvertMediaUrl(u);
        if (resolved) {
          await warmBrowserImageDecode(resolved);
        }
      } else if (/^https?:\/\//i.test(u)) {
        await warmBrowserImageDecode(u);
      }
    })
  );
}

export async function warmPublishedAdvertsMedia(adverts: any[]): Promise<void> {
  if (!Array.isArray(adverts) || adverts.length === 0) return;
  const urls: Array<string | undefined> = [];
  for (const adv of adverts) {
    if (!adv || typeof adv !== 'object') continue;
    if (adv.status === 'paused' || adv.status === 'draft' || adv.active === false) continue;
    urls.push(adv?.imageConfig?.url, adv?.imageUrl);
    if (Array.isArray(adv?.slides)) {
      for (const s of adv.slides) {
        urls.push(s?.image?.url);
      }
    }
  }
  await preloadAdvertMediaUrls(urls);
}

export function useResolvedAdvertMediaUrl(rawUrl?: string | null): {
  resolvedUrl: string;
  isResolving: boolean;
  resolveError: boolean;
} {
  const trimmed = String(rawUrl || '').trim();
  const needsFirestoreLookup = isAdvertMediaUri(trimmed);
  const initialCached = needsFirestoreLookup
    ? resolvedAdvertMediaCache.get(trimmed) || ''
    : trimmed;

  const [resolvedUrl, setResolvedUrl] = useState<string>(initialCached);
  const [isResolving, setIsResolving] = useState<boolean>(
    Boolean(trimmed && needsFirestoreLookup && !initialCached)
  );
  const [resolveError, setResolveError] = useState<boolean>(false);

  useEffect(() => {
    if (!trimmed) {
      setResolvedUrl('');
      setIsResolving(false);
      setResolveError(false);
      return;
    }

    if (!needsFirestoreLookup) {
      setResolvedUrl(trimmed);
      setIsResolving(false);
      setResolveError(false);
      return;
    }

    const cachedNow = resolvedAdvertMediaCache.get(trimmed);
    if (cachedNow) {
      setResolvedUrl(cachedNow);
      setIsResolving(false);
      setResolveError(false);
      return;
    }

    let cancelled = false;
    setResolvedUrl('');
    setIsResolving(true);
    setResolveError(false);

    resolveAdvertMediaUrl(trimmed)
      .then((url) => {
        if (cancelled) return;
        if (url) {
          setResolvedUrl(url);
          setResolveError(false);
        } else {
          setResolvedUrl('');
          setResolveError(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setResolvedUrl('');
        setResolveError(true);
      })
      .finally(() => {
        if (!cancelled) {
          setIsResolving(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [trimmed, needsFirestoreLookup]);

  return { resolvedUrl, isResolving, resolveError };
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

function generateMediaAssetId(): string {
  const entropy =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Math.random().toString(36).slice(2, 8)}${Math.random().toString(36).slice(2, 8)}`;
  return `med_${Date.now().toString(36)}_${entropy}`;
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

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode processed image to Base64 data URL.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read processed image blob.'));
    reader.readAsDataURL(blob);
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

async function checkStorageBucketAvailable(
  bucketName: string,
  signal?: AbortSignal
): Promise<boolean> {
  const cleanBucket = String(bucketName || '').trim();
  if (!cleanBucket) return false;

  const now = Date.now();
  if (
    bucketAvailabilityCache &&
    bucketAvailabilityCache.bucket === cleanBucket &&
    now - bucketAvailabilityCache.checkedAtMs < BUCKET_PROBE_TTL_MS
  ) {
    return bucketAvailabilityCache.available;
  }

  const probeController = new AbortController();
  const timeout = window.setTimeout(() => probeController.abort(), 3000);
  const onExternalAbort = () => probeController.abort();
  signal?.addEventListener('abort', onExternalAbort, { once: true });

  try {
    const res = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(cleanBucket)}/o?maxResults=1`,
      { method: 'GET', signal: probeController.signal }
    );
    const available = res.status !== 404;
    bucketAvailabilityCache = { bucket: cleanBucket, available, checkedAtMs: Date.now() };
    return available;
  } catch {
    throwIfAborted(signal);
    return true;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

async function encodeCompactFirestoreAdvertMedia(
  file: File,
  prepared: {
    blob: Blob;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    width: number;
    height: number;
  },
  options?: AdvertUploadOptions
): Promise<{
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileName: string;
  fileSize: number;
  width: number;
  height: number;
}> {
  if (prepared.blob.size <= MAX_FIRESTORE_MEDIA_BINARY_BYTES) {
    const rawDataUrl = await blobToDataUrl(prepared.blob);
    if (
      rawDataUrl.length <= MAX_FIRESTORE_MEDIA_DATAURL_CHARS &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(rawDataUrl)
    ) {
      const ext = extensionForMime(prepared.mimeType);
      return {
        dataUrl: rawDataUrl,
        mimeType: prepared.mimeType,
        fileName: generateUniqueFileName(ext),
        fileSize: prepared.blob.size,
        width: prepared.width,
        height: prepared.height,
      };
    }
  }

  const img = await readLocalImageFile(file);
  const natW = img.naturalWidth || img.width || prepared.width || 800;
  const natH = img.naturalHeight || img.height || prepared.height || 450;
  const crop = options?.cropRect;
  const needsCrop = crop && !hasFullCrop(crop);

  const sx = needsCrop ? Math.max(0, Math.round((crop!.x / 100) * natW)) : 0;
  const sy = needsCrop ? Math.max(0, Math.round((crop!.y / 100) * natH)) : 0;
  const sw = needsCrop
    ? Math.max(16, Math.min(natW - sx, Math.round((crop!.width / 100) * natW)))
    : natW;
  const sh = needsCrop
    ? Math.max(16, Math.min(natH - sy, Math.round((crop!.height / 100) * natH)))
    : natH;

  const initialMaxDim = Math.min(options?.maxWidthPx || 1920, Math.max(sw, sh));
  const maxDimSteps = Array.from(
    new Set([initialMaxDim, Math.min(initialMaxDim, 1600), Math.min(initialMaxDim, 1280), 960, 720])
  );
  const attempts: Array<{ mime: 'image/webp' | 'image/jpeg'; quality: number }> = [
    { mime: 'image/webp', quality: 0.9 },
    { mime: 'image/webp', quality: 0.82 },
    { mime: 'image/jpeg', quality: 0.84 },
    { mime: 'image/webp', quality: 0.72 },
    { mime: 'image/jpeg', quality: 0.74 },
    { mime: 'image/webp', quality: 0.6 },
    { mime: 'image/jpeg', quality: 0.62 },
  ];

  for (const maxDim of maxDimSteps) {
    throwIfAborted(options?.signal);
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

    for (const attempt of attempts) {
      const candidateBlob = await canvasToBlob(canvas, attempt.mime, attempt.quality);
      if (candidateBlob.size > MAX_FIRESTORE_MEDIA_BINARY_BYTES) continue;
      const dataUrl = await blobToDataUrl(candidateBlob);
      if (
        dataUrl.length <= MAX_FIRESTORE_MEDIA_DATAURL_CHARS &&
        /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)
      ) {
        const finalMime: 'image/jpeg' | 'image/png' | 'image/webp' =
          candidateBlob.type === 'image/webp'
            ? 'image/webp'
            : candidateBlob.type === 'image/png'
            ? 'image/png'
            : 'image/jpeg';
        const ext = extensionForMime(finalMime);
        return {
          dataUrl,
          mimeType: finalMime,
          fileName: generateUniqueFileName(ext),
          fileSize: candidateBlob.size,
          width: outW,
          height: outH,
        };
      }
    }
  }

  throw new AdvertUploadError(
    'Unable to optimize image within the cloud database media size limit. Please choose a smaller image file.',
    'file_too_large',
    false
  );
}

async function saveAdvertImageToFirestoreMedia(
  safeAdvertId: string,
  currentUserUid: string,
  file: File,
  prepared: {
    blob: Blob;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
    width: number;
    height: number;
  },
  options?: AdvertUploadOptions
): Promise<UploadedAdvertMediaResult> {
  const onProgress = options?.onProgress;
  throwIfAborted(options?.signal);
  onProgress?.(42, 'uploading');

  const compact = await encodeCompactFirestoreAdvertMedia(file, prepared, options);
  throwIfAborted(options?.signal);
  onProgress?.(74, 'uploading');

  const assetId = generateMediaAssetId();
  const storagePath = `advert_media/${assetId}`;
  const mediaUri = `advert-media://${assetId}`;

  try {
    await setDoc(doc(db, 'advert_media', assetId), {
      id: assetId,
      advertId: safeAdvertId,
      fileName: compact.fileName,
      contentType: compact.mimeType,
      mimeType: compact.mimeType,
      fileSize: compact.fileSize,
      width: compact.width,
      height: compact.height,
      dataUrl: compact.dataUrl,
      createdByUid: currentUserUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (fsErr: any) {
    const rawMsg = String(fsErr?.message || 'Unable to store banner image in Firestore.');
    const isPerm = rawMsg.toLowerCase().includes('permission');
    throw new AdvertUploadError(
      isPerm
        ? 'Permission denied saving advert image to Firestore. Verify admin role/permissions and deployed firestore.rules.'
        : `Failed to store advert image in Firestore: ${rawMsg}`,
      isPerm ? 'firestore/permission-denied' : 'firestore/upload-failed',
      !isPerm
    );
  }

  primeAdvertMediaCache(mediaUri, compact.dataUrl);
  onProgress?.(94, 'verifying');

  return {
    downloadURL: mediaUri,
    storagePath,
    fileName: compact.fileName,
    contentType: compact.mimeType,
    mimeType: compact.mimeType,
    fileSize: compact.fileSize,
    width: compact.width,
    height: compact.height,
    createdAt: new Date().toISOString(),
  };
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

  const bucketReady = activeBucket
    ? await checkStorageBucketAvailable(activeBucket, signal)
    : false;
  throwIfAborted(signal);

  if (!bucketReady) {
    const result = await saveAdvertImageToFirestoreMedia(
      safeAdvertId,
      currentUser.uid,
      file,
      prepared,
      options
    );
    onProgress?.(100, 'done');
    return result;
  }

  const storagePath = `adverts/${safeAdvertId}/${prepared.fileName}`;
  let storageRef;
  try {
    storageRef = ref(storage, storagePath);
  } catch {
    const result = await saveAdvertImageToFirestoreMedia(
      safeAdvertId,
      currentUser.uid,
      file,
      prepared,
      options
    );
    onProgress?.(100, 'done');
    return result;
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
    if (classified.code === 'storage/canceled') {
      throw new AdvertUploadError(classified.message, classified.code, true);
    }
    if (classified.code === 'storage/unauthenticated') {
      throw new AdvertUploadError(classified.message, classified.code, false);
    }
    if (classified.code === 'storage/bucket-not-found') {
      bucketAvailabilityCache = {
        bucket: activeBucket,
        available: false,
        checkedAtMs: Date.now(),
      };
    }

    // Automatic durable fallback to real-time Firestore advert_media collection
    const fallbackResult = await saveAdvertImageToFirestoreMedia(
      safeAdvertId,
      currentUser.uid,
      file,
      prepared,
      options
    );
    onProgress?.(100, 'done');
    return fallbackResult;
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

  const mediaAssetId =
    extractAdvertMediaAssetId(rawUrl) ||
    (rawPath.startsWith('advert_media/') ? rawPath.slice('advert_media/'.length) : '');
  if (mediaAssetId) {
    try {
      await deleteDoc(doc(db, 'advert_media', mediaAssetId));
      resolvedAdvertMediaCache.delete(`advert-media://${mediaAssetId}`);
      removeMediaFromLocalStorage(mediaAssetId);
    } catch {
      // Non-fatal cleanup miss
    }
    return;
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
