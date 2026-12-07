import { auth, storage } from '../lib/firebase';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';

export const ALLOWED_PROFILE_PHOTO_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_RAW_PROFILE_PHOTO_BYTES = 10 * 1024 * 1024; // 10 MB raw upload limit
export const MAX_STORED_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB storage limit
export const TARGET_PROFILE_PHOTO_BYTES = 1.5 * 1024 * 1024; // Compress oversized photos cleanly

export interface PreparedProfilePhoto {
  blob: Blob;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  extension: 'jpg' | 'png' | 'webp';
  fileName: string;
  fileSize: number;
}

export interface UploadedProfilePhotoResult {
  downloadURL: string;
  storagePath: string;
  mimeType: string;
  fileSize: number;
  backend: 'firebase_storage' | 'server_storage';
}

export function inferProfilePhotoMime(file: File): string {
  const rawType = String(file?.type || '').toLowerCase().trim();
  if (rawType === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_PROFILE_PHOTO_MIMES.has(rawType)) {
    return rawType;
  }
  const lowerName = String(file?.name || '').toLowerCase().trim();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return rawType;
}

export function validateProfilePhotoFile(file: File): {
  valid: boolean;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | '';
  error?: string;
} {
  if (!file) {
    return { valid: false, mimeType: '', error: 'Please select an image file.' };
  }

  const mimeType = inferProfilePhotoMime(file);
  if (
    mimeType !== 'image/jpeg' &&
    mimeType !== 'image/png' &&
    mimeType !== 'image/webp'
  ) {
    return {
      valid: false,
      mimeType: '',
      error: 'Unsupported image format. Please choose a JPG, JPEG, PNG, or WEBP image.',
    };
  }

  if (file.size <= 0) {
    return { valid: false, mimeType, error: 'Selected image file is empty.' };
  }

  if (file.size > MAX_RAW_PROFILE_PHOTO_BYTES) {
    return {
      valid: false,
      mimeType,
      error: 'Image size exceeds the 10 MB limit. Please select a smaller photo.',
    };
  }

  return { valid: true, mimeType };
}

function extensionForMime(mimeType: 'image/jpeg' | 'image/png' | 'image/webp'): 'jpg' | 'png' | 'webp' {
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

async function readImageElement(file: File | Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to process the selected image.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality
    );
  });
}

export async function prepareProfilePhotoBlob(file: File): Promise<PreparedProfilePhoto> {
  const validation = validateProfilePhotoFile(file);
  if (!validation.valid || !validation.mimeType) {
    throw new Error(validation.error || 'Invalid profile image.');
  }

  const originalMime = validation.mimeType;

  // Keep already-compact, valid images crisp; resize/compress oversized uploads cleanly
  if (file.size <= TARGET_PROFILE_PHOTO_BYTES) {
    const ext = extensionForMime(originalMime);
    return {
      blob: file,
      mimeType: originalMime,
      extension: ext,
      fileName: `avatar_${Date.now()}.${ext}`,
      fileSize: file.size,
    };
  }

  const img = await readImageElement(file);
  const maxDimension = 1024;
  const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round((img.width || 512) * scale));
  const height = Math.max(1, Math.round((img.height || 512) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image processor in this browser.');
  }
  ctx.drawImage(img, 0, 0, width, height);

  const outputMime: 'image/jpeg' | 'image/webp' =
    originalMime === 'image/webp' ? 'image/webp' : 'image/jpeg';

  let processedBlob = await canvasToBlob(canvas, outputMime, 0.88);
  if (processedBlob.size > MAX_STORED_PROFILE_PHOTO_BYTES) {
    processedBlob = await canvasToBlob(canvas, 'image/jpeg', 0.72);
  }
  if (processedBlob.size > MAX_STORED_PROFILE_PHOTO_BYTES) {
    throw new Error('Image remains too large after optimization. Please pick a smaller image under 5 MB.');
  }

  const finalMime = (processedBlob.type === 'image/webp' ? 'image/webp' : 'image/jpeg') as
    | 'image/jpeg'
    | 'image/webp';
  const ext = extensionForMime(finalMime);

  return {
    blob: processedBlob,
    mimeType: finalMime,
    extension: ext,
    fileName: `avatar_${Date.now()}.${ext}`,
    fileSize: processedBlob.size,
  };
}

export async function dataUrlToProfilePhotoFile(dataUrl: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  const mime = blob.type === 'image/png' || blob.type === 'image/webp' ? blob.type : 'image/jpeg';
  const ext = extensionForMime(mime);
  return new File([blob], `camera_avatar_${Date.now()}.${ext}`, { type: mime });
}

export async function uploadProfilePhoto(
  uid: string,
  file: File
): Promise<UploadedProfilePhotoResult> {
  if (!uid) {
    throw new Error('Please sign in to upload a profile photo.');
  }

  const prepared = await prepareProfilePhotoBlob(file);
  const storagePath = `profile_photos/${uid}/${prepared.fileName}`;

  // Ensure Firebase Auth token is ready before writing to Firebase Storage
  if (auth.authStateReady) {
    await auth.authStateReady();
  }
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid) {
    throw new Error('Authentication session expired. Please sign in again.');
  }

  try {
    const fileRef = ref(storage, storagePath);
    await uploadBytes(fileRef, prepared.blob, {
      contentType: prepared.mimeType,
      cacheControl: 'public, max-age=31536000',
    });
    const downloadURL = await getDownloadURL(fileRef);
    return {
      downloadURL,
      storagePath,
      mimeType: prepared.mimeType,
      fileSize: prepared.fileSize,
      backend: 'firebase_storage',
    };
  } catch (storageErr: any) {
    const code = String(storageErr?.code || '').toLowerCase();
    // Fallback to authenticated server binary storage only when bucket rules aren't yet deployed in sandbox
    if (
      code.includes('storage/unauthorized') ||
      code.includes('storage/unknown') ||
      code.includes('storage/retry-limit-exceeded')
    ) {
      const idToken = await currentUser.getIdToken();
      const res = await fetch('/api/profile/photo/upload', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': prepared.mimeType,
          'X-Mime-Type': prepared.mimeType,
          'X-File-Name': encodeURIComponent(prepared.fileName),
        },
        body: prepared.blob,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || storageErr?.message || 'Failed to upload profile photo.');
      }
      return {
        downloadURL: data.url,
        storagePath: data.storagePath || `server_profile_photos/${uid}/${prepared.fileName}`,
        mimeType: prepared.mimeType,
        fileSize: prepared.fileSize,
        backend: 'server_storage',
      };
    }
    throw new Error(storageErr?.message || 'Failed to upload profile photo to storage.');
  }
}

export async function deleteStoredProfilePhoto(
  uid: string,
  storagePath?: string | null,
  photoUrl?: string | null
): Promise<void> {
  if (!uid) return;

  let normalizedPath = typeof storagePath === 'string' ? storagePath.trim() : '';

  // Recover storagePath if only a Firebase Storage URL was saved
  if (!normalizedPath && typeof photoUrl === 'string' && photoUrl.includes('/o/')) {
    try {
      const match = photoUrl.match(/\/o\/([^?]+)/);
      if (match?.[1]) {
        normalizedPath = decodeURIComponent(match[1]);
      }
    } catch {
      normalizedPath = '';
    }
  }

  if (normalizedPath && normalizedPath.startsWith(`profile_photos/${uid}/`)) {
    try {
      await deleteObject(ref(storage, normalizedPath));
    } catch (err: any) {
      const code = String(err?.code || '').toLowerCase();
      if (!code.includes('object-not-found') && !code.includes('unauthorized')) {
        console.warn('Could not delete previous Firebase Storage photo:', err?.message || err);
      }
    }
  }

  if (
    (normalizedPath && normalizedPath.startsWith(`server_profile_photos/${uid}/`)) ||
    (typeof photoUrl === 'string' && photoUrl.startsWith(`/api/profile/photo/${uid}/`))
  ) {
    try {
      const currentUser = auth.currentUser;
      const idToken = currentUser ? await currentUser.getIdToken() : '';
      if (idToken) {
        await fetch('/api/profile/photo', {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${idToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ storagePath: normalizedPath, photoUrl }),
        });
      }
    } catch {
      // Non-blocking cleanup
    }
  }
}
