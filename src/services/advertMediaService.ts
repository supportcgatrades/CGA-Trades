import { auth, storage } from '../lib/firebase';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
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

export interface AdvertUploadOptions {
  cropRect?: AdvertCropRect;
  aspectRatio?: AdvertAspectRatio;
  maxWidthPx?: number;
}

export interface UploadedAdvertMediaResult {
  downloadURL: string;
  storagePath: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSize: number;
  width: number;
  height: number;
  backend: 'firebase_storage' | 'server_storage';
}

export interface ImageUrlValidationResult {
  valid: boolean;
  url: string;
  originalUrl: string;
  width?: number;
  height?: number;
  error?: string;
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

export function validateAdvertImageFile(file: File): {
  valid: boolean;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | '';
  error?: string;
} {
  if (!file) {
    return { valid: false, mimeType: '', error: 'Please select an image file.' };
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
      reject(new Error('Unable to load image from this URL.'));
    };
    img.src = src;
  });
}

async function readLocalImageFile(file: File | Blob): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(file);
  try {
    return await loadImageElement(objectUrl);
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
    throw new Error(validation.error || 'Invalid advert image file.');
  }

  const originalMime = validation.mimeType;
  const img = await readLocalImageFile(file);
  const natW = img.naturalWidth || img.width || 800;
  const natH = img.naturalHeight || img.height || 450;

  const crop = options?.cropRect;
  const needsCrop = crop && !hasFullCrop(crop);

  // Preserve compact uncropped images cleanly
  if (!needsCrop && file.size <= TARGET_OPTIMIZED_BYTES) {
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
    throw new Error('Could not initialize browser image processor.');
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
    throw new Error('Processed image remains larger than 5 MB. Please crop closer or choose a smaller file.');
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

export async function uploadAdvertImage(
  advertId: string,
  file: File,
  options?: AdvertUploadOptions
): Promise<UploadedAdvertMediaResult> {
  const safeAdvertId = String(advertId || `adv_${Date.now().toString(36)}`).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeAdvertId || safeAdvertId.length < 3) {
    throw new Error('Invalid campaign identifier for image upload.');
  }

  if (auth.authStateReady) {
    await auth.authStateReady();
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Admin authentication session required to upload advert images.');
  }

  const prepared = await prepareAdvertImageBlob(file, options);
  const storagePath = `adverts/${safeAdvertId}/${prepared.fileName}`;

  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, prepared.blob, {
      contentType: prepared.mimeType,
      cacheControl: 'public, max-age=31536000',
    });
    const downloadURL = await getDownloadURL(storageRef);
    return {
      downloadURL,
      storagePath,
      mimeType: prepared.mimeType,
      fileSize: prepared.fileSize,
      width: prepared.width,
      height: prepared.height,
      backend: 'firebase_storage',
    };
  } catch (storageErr: any) {
    const code = String(storageErr?.code || '').toLowerCase();
    if (
      code.includes('storage/unauthorized') ||
      code.includes('storage/unknown') ||
      code.includes('storage/retry-limit-exceeded')
    ) {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/adverts/upload-image', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': prepared.mimeType,
          'X-Mime-Type': prepared.mimeType,
          'X-Advert-Id': safeAdvertId,
          'X-File-Name': encodeURIComponent(prepared.fileName),
        },
        body: prepared.blob,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || storageErr?.message || 'Failed to upload advert image.');
      }
      return {
        downloadURL: data.url,
        storagePath: data.storagePath || `server_adverts/${safeAdvertId}/${prepared.fileName}`,
        mimeType: prepared.mimeType,
        fileSize: prepared.fileSize,
        width: prepared.width,
        height: prepared.height,
        backend: 'server_storage',
      };
    }
    throw new Error(storageErr?.message || 'Failed to upload advert image to storage.');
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
