export type AdvertFormat = 'floating' | 'carousel';

export type AdvertStatus = 'draft' | 'published' | 'paused';

export type AdvertDisplayEffect = 'fade' | 'slide' | 'scale' | 'none';

export type AdvertStyleTemplate = 'glass' | 'neon' | 'minimal' | 'brutalist' | 'warm';

export type AdvertAnchorPreset =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'center-left'
  | 'center'
  | 'center-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right'
  | 'custom';

export type AdvertImageSizePreset =
  | 'full-width'
  | 'standard-landscape'
  | 'medium-banner'
  | 'compact-banner'
  | 'custom';

export type AdvertAspectRatio =
  | 'original'
  | '21:9'
  | '16:9'
  | '4:3'
  | '1:1'
  | 'custom';

export type AdvertSchedulingType =
  | 'every-refresh'
  | 'once-daily'
  | 'every-login'
  | 'custom-interval';

export type AdvertPageTargetingType =
  | 'all'
  | 'dashboard'
  | 'rewards'
  | 'invest'
  | 'profile'
  | 'fund'
  | 'custom';

export interface AdvertCropRect {
  x: number; // 0..100 (%)
  y: number; // 0..100 (%)
  width: number; // 10..100 (%)
  height: number; // 10..100 (%)
}

export interface AdvertImageConfig {
  sourceType: 'upload' | 'url' | 'none';
  url: string;
  originalUrl?: string;
  storagePath?: string;
  fileName?: string;
  contentType?: string;
  mimeType?: string;
  fileSize?: number;
  naturalWidth?: number;
  naturalHeight?: number;
  preset: AdvertImageSizePreset;
  aspectRatio: AdvertAspectRatio;
  customWidth?: string;
  customHeight?: string;
  objectFit: 'cover' | 'contain';
  focalX: number; // 0..100
  focalY: number; // 0..100
  zoom: number; // 1..2.5
  cropRect?: AdvertCropRect;
  mobileHeightPx?: number;
  desktopHeightPx?: number;
}

export interface AdvertSlide {
  id: string;
  title?: string;
  message?: string;
  ctaText?: string;
  redirectLink?: string;
  image: AdvertImageConfig;
}

export interface AdvertPositionCoords {
  anchor: AdvertAnchorPreset;
  xPct: number; // 0..100
  yPct: number; // 0..100
}

export interface AdvertCarouselConfig {
  autoSlide: boolean;
  direction: 'left' | 'right';
  intervalMs: number;
  pauseOnHover: boolean;
  showArrows: boolean;
  showDots: boolean;
  mobileHeightPx: number;
  desktopHeightPx: number;
  mobilePreset: AdvertImageSizePreset;
  desktopPreset: AdvertImageSizePreset;
}

export interface AdvertRecord {
  id: string;
  format: AdvertFormat;
  status: AdvertStatus;
  active: boolean;
  title: string;
  message: string;
  ctaText: string;
  redirectLink: string;
  styleTemplate: AdvertStyleTemplate;
  // Floating format configuration
  displayEffect: AdvertDisplayEffect;
  size: 'small' | 'medium' | 'large';
  width: string;
  height: string;
  position: string; // Legacy anchor compatibility
  popupType: string; // Legacy popup compatibility
  desktopPosition: AdvertPositionCoords;
  mobilePosition: AdvertPositionCoords;
  imageUrl: string;
  imageConfig: AdvertImageConfig;
  // Carousel format configuration (1..5 slides)
  slides: AdvertSlide[];
  carousel: AdvertCarouselConfig;
  // Scheduling & Page targeting (preserved)
  scheduling: {
    type: AdvertSchedulingType | string;
    intervalMinutes: number;
    startDate: string;
    endDate: string;
  };
  pageTargeting: {
    type: AdvertPageTargetingType | string;
    customPath: string;
  };
  createdAt?: string;
  updatedAt?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
}

export const ADVERT_IMAGE_PRESET_SPECS: Record<
  AdvertImageSizePreset,
  {
    label: string;
    shortDesc: string;
    aspectRatio: AdvertAspectRatio;
    floatingHeightPx: number;
    carouselDesktopHeightPx: number;
    carouselMobileHeightPx: number;
    maxWidthClass: string;
  }
> = {
  'full-width': {
    label: 'Full-width Website Banner',
    shortDesc: 'Edge-to-edge wide showcase banner',
    aspectRatio: '21:9',
    floatingHeightPx: 180,
    carouselDesktopHeightPx: 190,
    carouselMobileHeightPx: 120,
    maxWidthClass: 'w-full',
  },
  'standard-landscape': {
    label: 'Standard Landscape Banner',
    shortDesc: 'Balanced 16:9 horizontal hero strip',
    aspectRatio: '16:9',
    floatingHeightPx: 160,
    carouselDesktopHeightPx: 150,
    carouselMobileHeightPx: 104,
    maxWidthClass: 'max-w-7xl mx-auto',
  },
  'medium-banner': {
    label: 'Medium Banner',
    shortDesc: 'Clean mid-profile promo container',
    aspectRatio: '16:9',
    floatingHeightPx: 140,
    carouselDesktopHeightPx: 124,
    carouselMobileHeightPx: 92,
    maxWidthClass: 'max-w-5xl mx-auto',
  },
  'compact-banner': {
    label: 'Compact Banner',
    shortDesc: 'Slim alert strip preserving screen space',
    aspectRatio: '21:9',
    floatingHeightPx: 108,
    carouselDesktopHeightPx: 88,
    carouselMobileHeightPx: 72,
    maxWidthClass: 'max-w-4xl mx-auto',
  },
  custom: {
    label: 'Custom Dimensions / Aspect Ratio',
    shortDesc: 'Define exact width, height & aspect ratio',
    aspectRatio: 'custom',
    floatingHeightPx: 150,
    carouselDesktopHeightPx: 140,
    carouselMobileHeightPx: 96,
    maxWidthClass: 'max-w-7xl mx-auto',
  },
};

export const DEFAULT_ADVERT_IMAGE_CONFIG = (): AdvertImageConfig => ({
  sourceType: 'none',
  url: '',
  preset: 'standard-landscape',
  aspectRatio: '16:9',
  customWidth: '',
  customHeight: '',
  objectFit: 'cover',
  focalX: 50,
  focalY: 50,
  zoom: 1,
  cropRect: { x: 0, y: 0, width: 100, height: 100 },
});

export const DEFAULT_ADVERT_CAROUSEL_CONFIG = (): AdvertCarouselConfig => ({
  autoSlide: true,
  direction: 'left',
  intervalMs: 5000,
  pauseOnHover: true,
  showArrows: true,
  showDots: true,
  mobileHeightPx: 96,
  desktopHeightPx: 136,
  mobilePreset: 'standard-landscape',
  desktopPreset: 'standard-landscape',
});

export function anchorToCoords(anchor?: string): AdvertPositionCoords {
  switch (anchor) {
    case 'top-left':
      return { anchor: 'top-left', xPct: 3, yPct: 4 };
    case 'top-center':
      return { anchor: 'top-center', xPct: 50, yPct: 4 };
    case 'top-right':
      return { anchor: 'top-right', xPct: 97, yPct: 4 };
    case 'center-left':
      return { anchor: 'center-left', xPct: 3, yPct: 50 };
    case 'center':
      return { anchor: 'center', xPct: 50, yPct: 50 };
    case 'center-right':
      return { anchor: 'center-right', xPct: 97, yPct: 50 };
    case 'bottom-left':
      return { anchor: 'bottom-left', xPct: 3, yPct: 96 };
    case 'bottom-center':
      return { anchor: 'bottom-center', xPct: 50, yPct: 96 };
    case 'bottom-right':
      return { anchor: 'bottom-right', xPct: 97, yPct: 96 };
    default:
      return { anchor: 'bottom-right', xPct: 97, yPct: 94 };
  }
}

export function clampPositionCoords(
  coords: Partial<AdvertPositionCoords> | undefined,
  fallbackAnchor: AdvertAnchorPreset = 'bottom-right'
): AdvertPositionCoords {
  const base = anchorToCoords(fallbackAnchor);
  const xRaw = typeof coords?.xPct === 'number' && Number.isFinite(coords.xPct) ? coords.xPct : base.xPct;
  const yRaw = typeof coords?.yPct === 'number' && Number.isFinite(coords.yPct) ? coords.yPct : base.yPct;
  const anchor = (coords?.anchor || base.anchor) as AdvertAnchorPreset;
  return {
    anchor,
    xPct: Math.min(98, Math.max(2, Math.round(xRaw * 10) / 10)),
    yPct: Math.min(98, Math.max(2, Math.round(yRaw * 10) / 10)),
  };
}

function isPlainObject(value: unknown): value is Record<string, any> {
  if (!value || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively strips `undefined` fields from objects and arrays while preserving
 * `false`, `0`, empty strings, `null`, Dates, and Firestore Timestamp/FieldValue instances.
 */
export function sanitizeFirestoreValue<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeFirestoreValue(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const clean: Record<string, any> = {};
    for (const [key, val] of Object.entries(value)) {
      if (val !== undefined) {
        clean[key] = sanitizeFirestoreValue(val);
      }
    }
    return clean as T;
  }
  return value;
}

export function normalizeImageConfig(raw: any, fallbackUrl = ''): AdvertImageConfig {
  const defaults = DEFAULT_ADVERT_IMAGE_CONFIG();
  const url = String(raw?.url || fallbackUrl || '').trim();
  const sourceType =
    raw?.sourceType === 'upload' || raw?.sourceType === 'url'
      ? raw.sourceType
      : url
      ? url.includes('firebasestorage.googleapis.com') || url.startsWith('/api/adverts/image/')
        ? 'upload'
        : 'url'
      : 'none';

  const rawClean = raw && typeof raw === 'object' ? sanitizeFirestoreValue(raw) : {};
  const merged: AdvertImageConfig = {
    ...defaults,
    ...rawClean,
    sourceType,
    url,
    preset: (raw?.preset || defaults.preset) as AdvertImageSizePreset,
    aspectRatio: (raw?.aspectRatio || defaults.aspectRatio) as AdvertAspectRatio,
    objectFit: raw?.objectFit === 'contain' ? 'contain' : 'cover',
    focalX: typeof raw?.focalX === 'number' && Number.isFinite(raw.focalX) ? Math.min(100, Math.max(0, raw.focalX)) : 50,
    focalY: typeof raw?.focalY === 'number' && Number.isFinite(raw.focalY) ? Math.min(100, Math.max(0, raw.focalY)) : 50,
    zoom: typeof raw?.zoom === 'number' && Number.isFinite(raw.zoom) ? Math.min(2.5, Math.max(1, raw.zoom)) : 1,
    cropRect: raw?.cropRect && typeof raw.cropRect === 'object'
      ? {
          x: Math.min(90, Math.max(0, Number(raw.cropRect.x) || 0)),
          y: Math.min(90, Math.max(0, Number(raw.cropRect.y) || 0)),
          width: Math.min(100, Math.max(10, Number(raw.cropRect.width) || 100)),
          height: Math.min(100, Math.max(10, Number(raw.cropRect.height) || 100)),
        }
      : defaults.cropRect,
  };
  return sanitizeFirestoreValue(merged);
}

export function normalizeAdvertRecord(raw: any): AdvertRecord {
  const format: AdvertFormat = raw?.format === 'carousel' ? 'carousel' : 'floating';
  const status: AdvertStatus =
    raw?.status === 'draft' || raw?.status === 'paused' || raw?.status === 'published'
      ? raw.status
      : raw?.active === false
      ? 'paused'
      : 'published';
  const active = status === 'published';

  const legacyAnchor = (raw?.position || 'bottom-right') as AdvertAnchorPreset;
  const desktopPosition = clampPositionCoords(raw?.desktopPosition, legacyAnchor);
  const mobilePosition = clampPositionCoords(
    raw?.mobilePosition,
    legacyAnchor === 'center' ? 'bottom-center' : legacyAnchor
  );

  const displayEffect: AdvertDisplayEffect =
    raw?.displayEffect === 'fade' ||
    raw?.displayEffect === 'slide' ||
    raw?.displayEffect === 'scale' ||
    raw?.displayEffect === 'none'
      ? raw.displayEffect
      : raw?.popupType === 'bottom-slide' || raw?.popupType === 'top-banner'
      ? 'slide'
      : 'scale';

  const imageConfig = normalizeImageConfig(raw?.imageConfig, raw?.imageUrl);
  const slidesRaw = Array.isArray(raw?.slides) ? raw.slides : [];
  const slides: AdvertSlide[] = slidesRaw
    .slice(0, 5)
    .map((s: any, idx: number) => ({
      id: String(s?.id || `slide_${idx + 1}`),
      title: typeof s?.title === 'string' ? s.title : '',
      message: typeof s?.message === 'string' ? s.message : '',
      ctaText: typeof s?.ctaText === 'string' ? s.ctaText : '',
      redirectLink: typeof s?.redirectLink === 'string' ? s.redirectLink : '',
      image: normalizeImageConfig(s?.image, s?.imageUrl || ''),
    }));

  const defaultCarousel = DEFAULT_ADVERT_CAROUSEL_CONFIG();
  const carousel: AdvertCarouselConfig = {
    autoSlide: raw?.carousel?.autoSlide !== undefined ? Boolean(raw.carousel.autoSlide) : defaultCarousel.autoSlide,
    direction: raw?.carousel?.direction === 'right' ? 'right' : 'left',
    intervalMs:
      typeof raw?.carousel?.intervalMs === 'number' && raw.carousel.intervalMs >= 1500
        ? raw.carousel.intervalMs
        : defaultCarousel.intervalMs,
    pauseOnHover:
      raw?.carousel?.pauseOnHover !== undefined ? Boolean(raw.carousel.pauseOnHover) : defaultCarousel.pauseOnHover,
    showArrows:
      raw?.carousel?.showArrows !== undefined ? Boolean(raw.carousel.showArrows) : defaultCarousel.showArrows,
    showDots: raw?.carousel?.showDots !== undefined ? Boolean(raw.carousel.showDots) : defaultCarousel.showDots,
    mobileHeightPx:
      typeof raw?.carousel?.mobileHeightPx === 'number' && raw.carousel.mobileHeightPx >= 56
        ? Math.min(360, raw.carousel.mobileHeightPx)
        : defaultCarousel.mobileHeightPx,
    desktopHeightPx:
      typeof raw?.carousel?.desktopHeightPx === 'number' && raw.carousel.desktopHeightPx >= 64
        ? Math.min(480, raw.carousel.desktopHeightPx)
        : defaultCarousel.desktopHeightPx,
    mobilePreset: (raw?.carousel?.mobilePreset || defaultCarousel.mobilePreset) as AdvertImageSizePreset,
    desktopPreset: (raw?.carousel?.desktopPreset || defaultCarousel.desktopPreset) as AdvertImageSizePreset,
  };

  const normalized: AdvertRecord = {
    id: String(raw?.id || `adv_${Date.now().toString(36)}`),
    format,
    status,
    active,
    title: String(raw?.title || ''),
    message: String(raw?.message || ''),
    ctaText: String(raw?.ctaText || ''),
    redirectLink: String(raw?.redirectLink || ''),
    styleTemplate: (['glass', 'neon', 'minimal', 'brutalist', 'warm'].includes(raw?.styleTemplate)
      ? raw.styleTemplate
      : 'glass') as AdvertStyleTemplate,
    displayEffect,
    size: (['small', 'medium', 'large'].includes(raw?.size) ? raw.size : 'medium') as 'small' | 'medium' | 'large',
    width: String(raw?.width || ''),
    height: String(raw?.height || ''),
    position: String(raw?.position || desktopPosition.anchor || 'bottom-right'),
    popupType: String(raw?.popupType || 'floating-corner'),
    desktopPosition,
    mobilePosition,
    imageUrl: imageConfig.url || String(raw?.imageUrl || ''),
    imageConfig,
    slides,
    carousel,
    scheduling: {
      type: String(raw?.scheduling?.type || 'every-refresh'),
      intervalMinutes: Number(raw?.scheduling?.intervalMinutes) || 30,
      startDate: String(raw?.scheduling?.startDate || ''),
      endDate: String(raw?.scheduling?.endDate || ''),
    },
    pageTargeting: {
      type: String(raw?.pageTargeting?.type || 'all'),
      customPath: String(raw?.pageTargeting?.customPath || ''),
    },
  };

  if (raw?.createdAt !== undefined && raw?.createdAt !== null && raw?.createdAt !== '') {
    normalized.createdAt = raw.createdAt;
  }
  if (raw?.updatedAt !== undefined && raw?.updatedAt !== null && raw?.updatedAt !== '') {
    normalized.updatedAt = raw.updatedAt;
  }
  if (typeof raw?.updatedByUid === 'string' && raw.updatedByUid.trim()) {
    normalized.updatedByUid = raw.updatedByUid.trim();
  }
  if (typeof raw?.updatedByEmail === 'string' && raw.updatedByEmail.trim()) {
    normalized.updatedByEmail = raw.updatedByEmail.trim();
  }

  return sanitizeFirestoreValue(normalized);
}

export function validateAdvertRecordForSave(
  record: AdvertRecord,
  options?: { isPublishing?: boolean }
): string | null {
  if (!record || !String(record.id || '').trim()) {
    return 'Campaign identifier is missing.';
  }
  if (record.format !== 'floating' && record.format !== 'carousel') {
    return 'Invalid campaign format selected.';
  }
  if (!['draft', 'published', 'paused'].includes(record.status)) {
    return 'Invalid campaign status.';
  }

  const checkNotDataUrl = (url?: string) => Boolean(url && /^data:/i.test(url.trim()));
  if (checkNotDataUrl(record.imageUrl) || checkNotDataUrl(record.imageConfig?.url)) {
    return 'Images must be uploaded to Storage or referenced by URL rather than saved as Base64 data in Firestore.';
  }
  for (const slide of record.slides || []) {
    if (checkNotDataUrl(slide?.image?.url)) {
      return 'Carousel slide images must be uploaded to Storage or referenced by URL rather than saved as Base64 data in Firestore.';
    }
  }

  if (record.format === 'floating') {
    if (!record.title.trim() && !record.message.trim() && !record.imageConfig?.url) {
      return 'Provide a title, message, or banner image for the floating advert.';
    }
    if (!record.title.trim() || !record.message.trim()) {
      return 'Title and Message are required for floating advertisements.';
    }
  } else {
    const validSlides = (record.slides || []).filter((s) => Boolean(s?.image?.url?.trim()));
    if (validSlides.length === 0) {
      return 'Please upload or add 1 to 5 images for the In-App Carousel Banner.';
    }
    if (validSlides.length > 5) {
      return 'In-App Carousel Banners allow a maximum of 5 images.';
    }
    if (options?.isPublishing && validSlides.some((s) => !s.image.url.trim())) {
      return 'Wait for all carousel images to finish uploading before publishing.';
    }
  }

  return null;
}

export function buildSanitizedAdvertPayload(
  record: AdvertRecord,
  meta?: { updatedByUid?: string; updatedByEmail?: string }
): Record<string, any> {
  const normalized = normalizeAdvertRecord(record);
  const nowIso = new Date().toISOString();
  const payload: Record<string, any> = {
    ...normalized,
    createdAt: normalized.createdAt || nowIso,
    updatedAt: normalized.updatedAt || nowIso,
  };
  if (meta?.updatedByUid) payload.updatedByUid = meta.updatedByUid;
  if (meta?.updatedByEmail) payload.updatedByEmail = meta.updatedByEmail;
  return sanitizeFirestoreValue(payload);
}

/**
 * Updates only status/active/audit fields on a target advert in an existing adverts array,
 * preserving all legacy and custom fields on both the target advert and all sibling adverts,
 * while guaranteeing zero `undefined` values anywhere in the Firestore payload.
 */
export function buildTargetedStatusUpdateList(
  rawAdverts: any[],
  targetId: string,
  nextStatus: AdvertStatus,
  meta?: { updatedAt?: string; updatedByUid?: string; updatedByEmail?: string }
): { updatedList: any[]; found: boolean } {
  let found = false;
  const updatedAt = meta?.updatedAt || new Date().toISOString();

  const updatedList = (Array.isArray(rawAdverts) ? rawAdverts : [])
    .filter((item) => item && typeof item === 'object')
    .map((item) => {
      if (String(item.id || '') !== targetId) {
        return sanitizeFirestoreValue(item);
      }
      found = true;
      const patched: Record<string, any> = {
        ...item,
        status: nextStatus,
        active: nextStatus === 'published',
        updatedAt,
      };
      if (meta?.updatedByUid) patched.updatedByUid = meta.updatedByUid;
      if (meta?.updatedByEmail) patched.updatedByEmail = meta.updatedByEmail;
      return sanitizeFirestoreValue(patched);
    });

  return { updatedList, found };
}

export function extractStoragePathFromUrl(url?: string | null): string {
  const val = String(url || '').trim();
  if (!val) return '';
  if (val.startsWith('adverts/') || val.startsWith('server_adverts/')) {
    return val;
  }
  if (val.includes('/o/')) {
    const match = val.match(/\/o\/([^?]+)/);
    if (match?.[1]) {
      try {
        return decodeURIComponent(match[1]);
      } catch {
        return match[1];
      }
    }
  }
  const srvMatch = val.match(/^\/api\/adverts\/image\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9._-]+)$/);
  if (srvMatch) {
    return `server_adverts/${srvMatch[1]}/${srvMatch[2]}`;
  }
  return '';
}

export function collectAdvertMediaRefs(advert: any): Array<{ url: string; storagePath: string }> {
  const refs: Array<{ url: string; storagePath: string }> = [];
  if (!advert || typeof advert !== 'object') return refs;

  const pushRef = (url?: string, storagePath?: string) => {
    const u = String(url || '').trim();
    const p = String(storagePath || extractStoragePathFromUrl(u)).trim();
    if (u || p) {
      refs.push({ url: u, storagePath: p });
    }
  };

  pushRef(advert.imageUrl, advert.imageConfig?.storagePath);
  pushRef(advert.imageConfig?.url, advert.imageConfig?.storagePath);
  pushRef(advert.imageConfig?.originalUrl, advert.imageConfig?.storagePath);

  if (Array.isArray(advert.slides)) {
    for (const slide of advert.slides) {
      pushRef(slide?.image?.url, slide?.image?.storagePath);
      pushRef(slide?.image?.originalUrl, slide?.image?.storagePath);
    }
  }

  return refs;
}

export function collectAllReferencedStorageKeys(adverts: any[]): Set<string> {
  const keys = new Set<string>();
  for (const adv of adverts || []) {
    for (const ref of collectAdvertMediaRefs(adv)) {
      if (ref.storagePath) keys.add(ref.storagePath);
      if (ref.url) keys.add(ref.url);
    }
  }
  return keys;
}
