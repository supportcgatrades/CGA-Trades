export type AdvertFormat = 'floating' | 'carousel';

export type AdvertCategory = 'carousel_banner' | 'floating_advert';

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
  | '6.4:1'
  | '21:9'
  | '16:9'
  | '4:3'
  | '1:1'
  | 'custom';

export const CAROUSEL_STANDARD_WIDTH = 1920;
export const CAROUSEL_STANDARD_HEIGHT = 300;
export const CAROUSEL_STANDARD_ASPECT_RATIO = CAROUSEL_STANDARD_WIDTH / CAROUSEL_STANDARD_HEIGHT; // 6.4
export const CAROUSEL_STANDARD_ASPECT_CSS = '1920 / 300';

export interface CarouselDimensionInspection {
  status: 'recommended' | 'different' | 'unknown';
  isRecommended: boolean;
  width?: number;
  height?: number;
  aspectRatio?: number;
  headline: string;
  detail: string;
}

export function inspectCarouselImageDimensions(
  width?: number,
  height?: number
): CarouselDimensionInspection {
  const w = typeof width === 'number' && Number.isFinite(width) && width > 0 ? Math.round(width) : 0;
  const h = typeof height === 'number' && Number.isFinite(height) && height > 0 ? Math.round(height) : 0;
  if (!w || !h) {
    return {
      status: 'unknown',
      isRecommended: false,
      headline: 'Dimensions unavailable',
      detail: 'Recommended carousel banner size: 1920 × 300 pixels (6.4:1).',
    };
  }
  const ratio = Number((w / h).toFixed(2));
  if (w === CAROUSEL_STANDARD_WIDTH && h === CAROUSEL_STANDARD_HEIGHT) {
    return {
      status: 'recommended',
      isRecommended: true,
      width: w,
      height: h,
      aspectRatio: ratio,
      headline: 'Recommended dimensions',
      detail: 'The uploaded image matches 1920 × 300 and is ready to use.',
    };
  }
  return {
    status: 'different',
    isRecommended: false,
    width: w,
    height: h,
    aspectRatio: ratio,
    headline: 'Different dimensions',
    detail: `Uploaded image is ${w} × ${h} px (${ratio}:1), while recommended size is 1920 × 300 px (6.4:1). It can still be used without distortion; preview or adjust positioning before publishing.`,
  };
}

export type AdvertSchedulingType =
  | 'every-refresh'
  | 'every-1h'
  | 'every-3h'
  | 'every-6h'
  | 'every-12h'
  | 'once-daily'
  | 'custom-interval'
  | 'every-login';

export type AdvertSchedulingUnit = 'minutes' | 'hours';

export type AdvertCarouselTransitionEffect =
  | 'slide-left'
  | 'slide-right'
  | 'slide-up'
  | 'slide-down'
  | 'fade'
  | 'zoom-in'
  | 'zoom-out'
  | 'none';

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

export interface AdvertImageViewportAdjust {
  objectFit: 'cover' | 'contain';
  focalX: number; // 0..100 (%)
  focalY: number; // 0..100 (%)
  zoom: number; // 0.5..3
  panX: number; // -50..50 (%)
  panY: number; // -50..50 (%)
  cropRect: AdvertCropRect;
  aspectRatio?: AdvertAspectRatio;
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
  uploadedAt?: string;
  preset: AdvertImageSizePreset;
  aspectRatio: AdvertAspectRatio;
  customWidth?: string;
  customHeight?: string;
  objectFit: 'cover' | 'contain';
  focalX: number; // 0..100
  focalY: number; // 0..100
  zoom: number; // 0.5..3
  panX?: number; // -50..50 (%)
  panY?: number; // -50..50 (%)
  cropRect?: AdvertCropRect;
  mobileAdjust?: AdvertImageViewportAdjust;
  desktopAdjust?: AdvertImageViewportAdjust;
  mobileHeightPx?: number;
  desktopHeightPx?: number;
}

export interface AdvertSlide {
  id: string;
  displayOrder: number;
  createdAt?: string;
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
  transitionEffect: AdvertCarouselTransitionEffect;
  transitionDurationMs: number;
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
  advertCategory: AdvertCategory;
  displayOrder: number;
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
  // Carousel format configuration (supports unlimited slides)
  slides: AdvertSlide[];
  carousel: AdvertCarouselConfig;
  // Scheduling & Page targeting (preserved)
  scheduling: {
    type: AdvertSchedulingType | string;
    intervalMinutes: number;
    intervalValue?: number;
    intervalUnit?: AdvertSchedulingUnit;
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
    shortDesc: 'Edge-to-edge sleek wide showcase banner',
    aspectRatio: '21:9',
    floatingHeightPx: 180,
    carouselDesktopHeightPx: 112,
    carouselMobileHeightPx: 72,
    maxWidthClass: 'w-full',
  },
  'standard-landscape': {
    label: 'Standard Landscape Banner',
    shortDesc: 'Sleek balanced horizontal strip',
    aspectRatio: '16:9',
    floatingHeightPx: 160,
    carouselDesktopHeightPx: 92,
    carouselMobileHeightPx: 64,
    maxWidthClass: 'max-w-7xl mx-auto',
  },
  'medium-banner': {
    label: 'Medium Banner',
    shortDesc: 'Clean slim promo container',
    aspectRatio: '16:9',
    floatingHeightPx: 140,
    carouselDesktopHeightPx: 84,
    carouselMobileHeightPx: 58,
    maxWidthClass: 'max-w-5xl mx-auto',
  },
  'compact-banner': {
    label: 'Compact Banner',
    shortDesc: 'Ultra-slim alert strip preserving screen space',
    aspectRatio: '21:9',
    floatingHeightPx: 108,
    carouselDesktopHeightPx: 68,
    carouselMobileHeightPx: 50,
    maxWidthClass: 'max-w-4xl mx-auto',
  },
  custom: {
    label: 'Custom Dimensions / Aspect Ratio',
    shortDesc: 'Define exact width, height & aspect ratio',
    aspectRatio: 'custom',
    floatingHeightPx: 150,
    carouselDesktopHeightPx: 96,
    carouselMobileHeightPx: 64,
    maxWidthClass: 'max-w-7xl mx-auto',
  },
};

export const DEFAULT_ADVERT_VIEWPORT_ADJUST = (): AdvertImageViewportAdjust => ({
  objectFit: 'cover',
  focalX: 50,
  focalY: 50,
  zoom: 1,
  panX: 0,
  panY: 0,
  cropRect: { x: 0, y: 0, width: 100, height: 100 },
});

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
  panX: 0,
  panY: 0,
  cropRect: { x: 0, y: 0, width: 100, height: 100 },
});

export const DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG = (): AdvertImageConfig => ({
  sourceType: 'none',
  url: '',
  preset: 'full-width',
  aspectRatio: '6.4:1',
  customWidth: '',
  customHeight: '',
  objectFit: 'contain',
  focalX: 50,
  focalY: 50,
  zoom: 1,
  panX: 0,
  panY: 0,
  cropRect: { x: 0, y: 0, width: 100, height: 100 },
});

export const DEFAULT_ADVERT_CAROUSEL_CONFIG = (): AdvertCarouselConfig => ({
  autoSlide: true,
  direction: 'left',
  intervalMs: 5000,
  transitionEffect: 'slide-left',
  transitionDurationMs: 500,
  pauseOnHover: true,
  showArrows: true,
  showDots: true,
  mobileHeightPx: 64,
  desktopHeightPx: 92,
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

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100));
}

function normalizeCropRect(rawCrop: any): AdvertCropRect {
  if (!rawCrop || typeof rawCrop !== 'object') {
    return { x: 0, y: 0, width: 100, height: 100 };
  }
  const x = clampNum(rawCrop.x, 0, 90, 0);
  const y = clampNum(rawCrop.y, 0, 90, 0);
  const width = clampNum(rawCrop.width, 10, 100 - x, 100);
  const height = clampNum(rawCrop.height, 10, 100 - y, 100);
  return { x, y, width, height };
}

export function normalizeViewportAdjust(
  raw: any,
  fallbackBase?: Partial<AdvertImageViewportAdjust>
): AdvertImageViewportAdjust {
  const base = { ...DEFAULT_ADVERT_VIEWPORT_ADJUST(), ...(fallbackBase || {}) };
  const result: AdvertImageViewportAdjust = {
    objectFit: raw?.objectFit === 'contain' ? 'contain' : raw?.objectFit === 'cover' ? 'cover' : base.objectFit,
    focalX: clampNum(raw?.focalX, 0, 100, base.focalX),
    focalY: clampNum(raw?.focalY, 0, 100, base.focalY),
    zoom: clampNum(raw?.zoom, 0.5, 3, base.zoom),
    panX: clampNum(raw?.panX, -50, 50, base.panX),
    panY: clampNum(raw?.panY, -50, 50, base.panY),
    cropRect: normalizeCropRect(raw?.cropRect || base.cropRect),
  };
  if (raw?.aspectRatio || base.aspectRatio) {
    result.aspectRatio = (raw?.aspectRatio || base.aspectRatio) as AdvertAspectRatio;
  }
  return sanitizeFirestoreValue(result);
}

export function resolveViewportImageConfig(
  imageConfig: AdvertImageConfig | undefined,
  viewport: 'mobile' | 'desktop' = 'desktop'
): AdvertImageConfig {
  const base = imageConfig || DEFAULT_ADVERT_IMAGE_CONFIG();
  const vpAdjust = viewport === 'mobile' ? base.mobileAdjust : base.desktopAdjust;
  if (!vpAdjust) {
    return {
      ...base,
      panX: typeof base.panX === 'number' && Number.isFinite(base.panX) ? base.panX : 0,
      panY: typeof base.panY === 'number' && Number.isFinite(base.panY) ? base.panY : 0,
    };
  }
  return {
    ...base,
    objectFit: vpAdjust.objectFit || base.objectFit,
    focalX: typeof vpAdjust.focalX === 'number' ? vpAdjust.focalX : base.focalX,
    focalY: typeof vpAdjust.focalY === 'number' ? vpAdjust.focalY : base.focalY,
    zoom: typeof vpAdjust.zoom === 'number' ? vpAdjust.zoom : base.zoom,
    panX: typeof vpAdjust.panX === 'number' ? vpAdjust.panX : base.panX ?? 0,
    panY: typeof vpAdjust.panY === 'number' ? vpAdjust.panY : base.panY ?? 0,
    cropRect: vpAdjust.cropRect || base.cropRect,
    aspectRatio: vpAdjust.aspectRatio || base.aspectRatio,
  };
}

/**
 * Resolves a single unified image framing configuration for carousel slides so
 * mobile, tablet, laptop, and desktop render the exact same composition without
 * viewport-specific auto-crops.
 */
export function resolveCarouselImageConfig(
  imageConfig: AdvertImageConfig | undefined
): AdvertImageConfig {
  const base = imageConfig || DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG();
  const cropRect = normalizeCropRect(base.cropRect);
  return {
    ...base,
    objectFit: base.objectFit === 'cover' ? 'cover' : 'contain',
    focalX: clampNum(base.focalX, 0, 100, 50),
    focalY: clampNum(base.focalY, 0, 100, 50),
    zoom: clampNum(base.zoom, 0.5, 3, 1),
    panX: clampNum(base.panX, -50, 50, 0),
    panY: clampNum(base.panY, -50, 50, 0),
    cropRect,
    aspectRatio: '6.4:1',
  };
}

export function computeSchedulingIntervalMs(scheduling?: {
  type?: string;
  intervalMinutes?: number;
  intervalValue?: number;
  intervalUnit?: string;
}): number {
  const type = String(scheduling?.type || 'every-refresh');
  switch (type) {
    case 'every-1h':
      return 1 * 60 * 60 * 1000;
    case 'every-3h':
      return 3 * 60 * 60 * 1000;
    case 'every-6h':
      return 6 * 60 * 60 * 1000;
    case 'every-12h':
      return 12 * 60 * 60 * 1000;
    case 'once-daily':
      return 24 * 60 * 60 * 1000;
    case 'custom-interval': {
      const unit = scheduling?.intervalUnit === 'hours' ? 'hours' : 'minutes';
      const hasVal = typeof scheduling?.intervalValue === 'number' && Number.isFinite(scheduling.intervalValue) && scheduling.intervalValue > 0;
      const rawMinutes = hasVal
        ? unit === 'hours'
          ? scheduling!.intervalValue! * 60
          : scheduling!.intervalValue!
        : Number(scheduling?.intervalMinutes) || 30;
      const clampedMinutes = Math.min(43200, Math.max(1, rawMinutes));
      return clampedMinutes * 60 * 1000;
    }
    case 'every-login':
    case 'every-refresh':
    default:
      return 0;
  }
}

export function normalizeImageConfig(raw: any, fallbackUrl = ''): AdvertImageConfig {
  const defaults = DEFAULT_ADVERT_IMAGE_CONFIG();
  const url = String(raw?.url || fallbackUrl || '').trim();
  const sourceType =
    raw?.sourceType === 'upload' || raw?.sourceType === 'url'
      ? raw.sourceType
      : url
      ? url.includes('firebasestorage.googleapis.com') || isAdvertMediaUri(url)
        ? 'upload'
        : 'url'
      : 'none';

  const rawClean = raw && typeof raw === 'object' ? sanitizeFirestoreValue(raw) : {};
  const baseFocalX = clampNum(raw?.focalX, 0, 100, 50);
  const baseFocalY = clampNum(raw?.focalY, 0, 100, 50);
  const baseZoom = clampNum(raw?.zoom, 0.5, 3, 1);
  const basePanX = clampNum(raw?.panX, -50, 50, 0);
  const basePanY = clampNum(raw?.panY, -50, 50, 0);
  const baseCropRect = normalizeCropRect(raw?.cropRect);
  const baseFit = raw?.objectFit === 'contain' ? 'contain' : 'cover';
  const baseRatio = (raw?.aspectRatio || defaults.aspectRatio) as AdvertAspectRatio;

  const merged: AdvertImageConfig = {
    ...defaults,
    ...rawClean,
    sourceType,
    url,
    preset: (raw?.preset || defaults.preset) as AdvertImageSizePreset,
    aspectRatio: baseRatio,
    objectFit: baseFit,
    focalX: baseFocalX,
    focalY: baseFocalY,
    zoom: baseZoom,
    panX: basePanX,
    panY: basePanY,
    cropRect: baseCropRect,
  };

  if (raw?.desktopAdjust && typeof raw.desktopAdjust === 'object') {
    merged.desktopAdjust = normalizeViewportAdjust(raw.desktopAdjust, {
      objectFit: baseFit,
      focalX: baseFocalX,
      focalY: baseFocalY,
      zoom: baseZoom,
      panX: basePanX,
      panY: basePanY,
      cropRect: baseCropRect,
      aspectRatio: baseRatio,
    });
  }
  if (raw?.mobileAdjust && typeof raw.mobileAdjust === 'object') {
    merged.mobileAdjust = normalizeViewportAdjust(raw.mobileAdjust, {
      objectFit: baseFit,
      focalX: baseFocalX,
      focalY: baseFocalY,
      zoom: baseZoom,
      panX: basePanX,
      panY: basePanY,
      cropRect: baseCropRect,
      aspectRatio: baseRatio,
    });
  }

  return sanitizeFirestoreValue(merged);
}

const VALID_TRANSITION_EFFECTS: ReadonlySet<AdvertCarouselTransitionEffect> = new Set([
  'slide-left',
  'slide-right',
  'slide-up',
  'slide-down',
  'fade',
  'zoom-in',
  'zoom-out',
  'none',
]);

export function normalizeAdvertRecord(raw: any, indexFallback = 0): AdvertRecord {
  const format: AdvertFormat = raw?.format === 'carousel' ? 'carousel' : 'floating';
  const advertCategory: AdvertCategory =
    format === 'carousel' ? 'carousel_banner' : 'floating_advert';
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
    .filter((s: any) => s && typeof s === 'object')
    .map((s: any, idx: number) => ({
      id: String(s?.id || `slide_${idx + 1}`),
      displayOrder:
        typeof s?.displayOrder === 'number' && Number.isFinite(s.displayOrder)
          ? Math.max(0, Math.round(s.displayOrder))
          : idx,
      ...(typeof s?.createdAt === 'string' && s.createdAt.trim()
        ? { createdAt: s.createdAt.trim() }
        : {}),
      title: typeof s?.title === 'string' ? s.title : '',
      message: typeof s?.message === 'string' ? s.message : '',
      ctaText: typeof s?.ctaText === 'string' ? s.ctaText : '',
      redirectLink: typeof s?.redirectLink === 'string' ? s.redirectLink : '',
      image: normalizeImageConfig(
        {
          objectFit: 'contain',
          aspectRatio: '6.4:1',
          ...(s?.image && typeof s.image === 'object' ? s.image : {}),
        },
        s?.imageUrl || ''
      ),
    }))
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((s, idx) => ({ ...s, displayOrder: idx }));

  const defaultCarousel = DEFAULT_ADVERT_CAROUSEL_CONFIG();
  const rawTransition = raw?.carousel?.transitionEffect;
  const transitionEffect: AdvertCarouselTransitionEffect = VALID_TRANSITION_EFFECTS.has(rawTransition)
    ? rawTransition
    : defaultCarousel.transitionEffect;

  const carousel: AdvertCarouselConfig = {
    autoSlide: raw?.carousel?.autoSlide !== undefined ? Boolean(raw.carousel.autoSlide) : defaultCarousel.autoSlide,
    direction: raw?.carousel?.direction === 'right' ? 'right' : 'left',
    intervalMs:
      typeof raw?.carousel?.intervalMs === 'number' && raw.carousel.intervalMs >= 1500
        ? Math.min(30000, raw.carousel.intervalMs)
        : defaultCarousel.intervalMs,
    transitionEffect,
    transitionDurationMs:
      typeof raw?.carousel?.transitionDurationMs === 'number' && Number.isFinite(raw.carousel.transitionDurationMs)
        ? Math.min(3000, Math.max(150, Math.round(raw.carousel.transitionDurationMs)))
        : defaultCarousel.transitionDurationMs,
    pauseOnHover:
      raw?.carousel?.pauseOnHover !== undefined ? Boolean(raw.carousel.pauseOnHover) : defaultCarousel.pauseOnHover,
    showArrows:
      raw?.carousel?.showArrows !== undefined ? Boolean(raw.carousel.showArrows) : defaultCarousel.showArrows,
    showDots: raw?.carousel?.showDots !== undefined ? Boolean(raw.carousel.showDots) : defaultCarousel.showDots,
    mobileHeightPx:
      typeof raw?.carousel?.mobileHeightPx === 'number' && raw.carousel.mobileHeightPx >= 40
        ? Math.min(360, raw.carousel.mobileHeightPx)
        : defaultCarousel.mobileHeightPx,
    desktopHeightPx:
      typeof raw?.carousel?.desktopHeightPx === 'number' && raw.carousel.desktopHeightPx >= 52
        ? Math.min(480, raw.carousel.desktopHeightPx)
        : defaultCarousel.desktopHeightPx,
    mobilePreset: (raw?.carousel?.mobilePreset || defaultCarousel.mobilePreset) as AdvertImageSizePreset,
    desktopPreset: (raw?.carousel?.desktopPreset || defaultCarousel.desktopPreset) as AdvertImageSizePreset,
  };

  const schedUnit: AdvertSchedulingUnit = raw?.scheduling?.intervalUnit === 'hours' ? 'hours' : 'minutes';
  const rawMinutes =
    typeof raw?.scheduling?.intervalMinutes === 'number' && Number.isFinite(raw.scheduling.intervalMinutes)
      ? Math.max(1, Math.round(raw.scheduling.intervalMinutes))
      : 30;
  const rawVal =
    typeof raw?.scheduling?.intervalValue === 'number' && Number.isFinite(raw.scheduling.intervalValue)
      ? Math.max(1, Math.round(raw.scheduling.intervalValue))
      : schedUnit === 'hours'
      ? Math.max(1, Math.round(rawMinutes / 60))
      : rawMinutes;

  const displayOrder =
    typeof raw?.displayOrder === 'number' && Number.isFinite(raw.displayOrder)
      ? Math.max(0, Math.round(raw.displayOrder))
      : Math.max(0, Math.round(indexFallback));

  const normalized: AdvertRecord = {
    id: String(raw?.id || `adv_${Date.now().toString(36)}`),
    format,
    advertCategory,
    displayOrder,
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
      intervalMinutes: schedUnit === 'hours' ? rawVal * 60 : rawVal,
      intervalValue: rawVal,
      intervalUnit: schedUnit,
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

const VALID_ADVERT_MEDIA_URI_RE = /^advert-media:\/\/[a-zA-Z0-9_-]{3,128}$/;

export function isAdvertMediaUri(url?: string | null): boolean {
  return VALID_ADVERT_MEDIA_URI_RE.test(String(url || '').trim());
}

export function extractAdvertMediaAssetId(url?: string | null): string {
  const trimmed = String(url || '').trim();
  if (!VALID_ADVERT_MEDIA_URI_RE.test(trimmed)) return '';
  return trimmed.slice('advert-media://'.length);
}

export function isInvalidEmbeddedAdvertUrl(url?: string): boolean {
  const val = String(url || '').trim().toLowerCase();
  if (!val) return false;
  if (val.startsWith('data:')) return true;
  if (val.startsWith('advert-media://') && !isAdvertMediaUri(url)) return true;
  return false;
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

  if (isInvalidEmbeddedAdvertUrl(record.imageUrl) || isInvalidEmbeddedAdvertUrl(record.imageConfig?.url)) {
    return 'Images must be stored in Firebase Storage or referenced by HTTPS URL rather than saved as Base64 data in Firestore.';
  }
  for (const slide of record.slides || []) {
    if (isInvalidEmbeddedAdvertUrl(slide?.image?.url)) {
      return 'Carousel slide images must be stored in Firebase Storage or referenced by HTTPS URL rather than saved as Base64 data in Firestore.';
    }
  }

  if (record.format === 'floating') {
    if (!record.title.trim() && !record.message.trim() && !record.imageConfig?.url) {
      return 'Provide a title, message, or banner image for the floating advert.';
    }
    if (options?.isPublishing && (!record.title.trim() || !record.message.trim())) {
      return 'Title and Message are required for floating advertisements.';
    }
  } else {
    const validSlides = (record.slides || []).filter((s) => Boolean(s?.image?.url?.trim()));
    if (validSlides.length === 0) {
      return 'Please upload or add at least 1 image for the In-App Carousel Banner.';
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
    advertCategory: normalized.format === 'carousel' ? 'carousel_banner' : 'floating_advert',
    createdAt: normalized.createdAt || nowIso,
    updatedAt: normalized.updatedAt || nowIso,
  };
  if (meta?.updatedByUid) payload.updatedByUid = meta.updatedByUid;
  if (meta?.updatedByEmail) payload.updatedByEmail = meta.updatedByEmail;
  return sanitizeFirestoreValue(payload);
}

/**
 * Produces the public-safe list written to `settings/adverts` containing ONLY
 * published active campaigns with administrator audit identifiers stripped.
 */
export function buildPublishedPublicAdvertsList(rawAdverts: any[]): any[] {
  const list = Array.isArray(rawAdverts)
    ? rawAdverts.filter((item) => item && typeof item === 'object')
    : [];

  return sanitizeFirestoreValue(
    list
      .filter((item) => {
        const status = item?.status;
        const isPublished =
          status === 'published' || (status === undefined && item?.active !== false);
        return isPublished && item?.active !== false;
      })
      .map((item) => {
        const { updatedByUid: _uid, updatedByEmail: _email, ...publicItem } = item;
        return sanitizeFirestoreValue(publicItem);
      })
  );
}

/**
 * Idempotently updates a matching advert by id in an adverts array or appends it once if absent.
 * Guarantees retries never create duplicate advert documents or duplicate array records.
 */
export function upsertAdvertRecordInList(
  rawAdverts: any[],
  targetRecord: Record<string, any>
): any[] {
  const targetId = String(targetRecord?.id || '').trim();
  const list = Array.isArray(rawAdverts)
    ? rawAdverts.filter((item) => item && typeof item === 'object')
    : [];
  const existingIdx = targetId
    ? list.findIndex((item) => String(item?.id || '').trim() === targetId)
    : -1;

  const nextList =
    existingIdx >= 0
      ? list.map((item, idx) => (idx === existingIdx ? targetRecord : item))
      : [...list, targetRecord];

  return sanitizeFirestoreValue(
    nextList.map((item, idx) => ({
      ...item,
      displayOrder:
        typeof item?.displayOrder === 'number' && Number.isFinite(item.displayOrder)
          ? item.displayOrder
          : idx,
    }))
  );
}

export interface UploadedMediaDescriptor {
  downloadURL: string;
  storagePath: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSize: number;
  width: number;
  height: number;
  createdAt?: string;
}

/**
 * Produces the updated AdvertRecord and Firestore payload right after Firebase Storage upload completes.
 * Unsaved new campaigns are persisted as 'draft' (active: false) so uploading images never
 * prematurely publishes incomplete campaigns while still persisting metadata durably to Firestore.
 */
export function buildPostUploadAdvertRecord(params: {
  draft: AdvertRecord;
  editingId: string | null;
  uploadedMedia: UploadedMediaDescriptor[];
  mode: 'append' | 'replace-active';
  activeSlideIndex: number;
  nowIso?: string;
  updatedByUid?: string;
  updatedByEmail?: string;
}): {
  nextDraft: AdvertRecord;
  nextSelectedSlideIndex: number;
  firestoreRecord: Record<string, any>;
} {
  const {
    draft,
    editingId,
    uploadedMedia,
    mode,
    activeSlideIndex,
    nowIso = new Date().toISOString(),
    updatedByUid,
    updatedByEmail,
  } = params;

  const targetId = editingId || draft.id || `adv_${Date.now().toString(36)}`;
  const targetStatus: AdvertStatus = editingId ? draft.status : 'draft';
  const targetActive = targetStatus === 'published';

  let nextSelectedSlideIndex = activeSlideIndex;
  let nextDraft: AdvertRecord;

  if (draft.format === 'floating') {
    const res = uploadedMedia[0];
    const nextImg = res
      ? normalizeImageConfig({
          ...draft.imageConfig,
          sourceType: 'upload',
          url: res.downloadURL,
          originalUrl: res.downloadURL,
          storagePath: res.storagePath,
          fileName: res.fileName,
          contentType: res.contentType,
          mimeType: res.mimeType,
          fileSize: res.fileSize,
          naturalWidth: res.width,
          naturalHeight: res.height,
          uploadedAt: res.createdAt || nowIso,
          cropRect: { x: 0, y: 0, width: 100, height: 100 },
          zoom: 1,
          focalX: 50,
          focalY: 50,
        })
      : draft.imageConfig;

    nextDraft = normalizeAdvertRecord({
      ...draft,
      id: targetId,
      advertCategory: 'floating_advert',
      status: targetStatus,
      active: targetActive,
      imageUrl: nextImg.url,
      imageConfig: nextImg,
      createdAt: draft.createdAt || nowIso,
      updatedAt: nowIso,
    });
  } else {
    const nextSlides = [...(draft.slides || [])];
    if (mode === 'replace-active' && nextSlides[activeSlideIndex] && uploadedMedia[0]) {
      const res = uploadedMedia[0];
      nextSlides[activeSlideIndex] = {
        ...nextSlides[activeSlideIndex],
        displayOrder: activeSlideIndex,
        createdAt: nextSlides[activeSlideIndex].createdAt || res.createdAt || nowIso,
        image: normalizeImageConfig({
          ...DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG(),
          sourceType: 'upload',
          url: res.downloadURL,
          originalUrl: res.downloadURL,
          storagePath: res.storagePath,
          fileName: res.fileName,
          contentType: res.contentType,
          mimeType: res.mimeType,
          fileSize: res.fileSize,
          naturalWidth: res.width,
          naturalHeight: res.height,
          uploadedAt: res.createdAt || nowIso,
        }),
      };
      nextSelectedSlideIndex = activeSlideIndex;
    } else {
      for (const res of uploadedMedia) {
        const orderIdx = nextSlides.length;
        nextSlides.push({
          id: `slide_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          displayOrder: orderIdx,
          createdAt: res.createdAt || nowIso,
          title: '',
          message: '',
          ctaText: '',
          redirectLink: '',
          image: normalizeImageConfig({
            ...DEFAULT_CAROUSEL_SLIDE_IMAGE_CONFIG(),
            sourceType: 'upload',
            url: res.downloadURL,
            originalUrl: res.downloadURL,
            storagePath: res.storagePath,
            fileName: res.fileName,
            contentType: res.contentType,
            mimeType: res.mimeType,
            fileSize: res.fileSize,
            naturalWidth: res.width,
            naturalHeight: res.height,
            uploadedAt: res.createdAt || nowIso,
          }),
        });
      }
      nextSelectedSlideIndex = Math.max(0, nextSlides.length - 1);
    }

    nextDraft = normalizeAdvertRecord({
      ...draft,
      id: targetId,
      advertCategory: 'carousel_banner',
      status: targetStatus,
      active: targetActive,
      imageUrl: nextSlides[0]?.image?.url || '',
      slides: nextSlides.map((s, idx) => ({ ...s, displayOrder: idx })),
      createdAt: draft.createdAt || nowIso,
      updatedAt: nowIso,
    });
  }

  const firestoreRecord = buildSanitizedAdvertPayload(nextDraft, {
    updatedByUid,
    updatedByEmail,
  });

  return {
    nextDraft,
    nextSelectedSlideIndex,
    firestoreRecord,
  };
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
  const mediaId = extractAdvertMediaAssetId(val);
  if (mediaId) {
    return `advert_media/${mediaId}`;
  }
  if (val.startsWith('adverts/') || val.startsWith('advert_media/')) {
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
