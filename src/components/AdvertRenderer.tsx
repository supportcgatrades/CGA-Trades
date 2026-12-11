import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Move,
  X,
} from 'lucide-react';
import { cn } from '../lib/utils';
import {
  ADVERT_IMAGE_PRESET_SPECS,
  AdvertAspectRatio,
  AdvertCarouselTransitionEffect,
  AdvertDisplayEffect,
  AdvertImageConfig,
  AdvertPositionCoords,
  AdvertRecord,
  AdvertSlide,
  AdvertStyleTemplate,
  CAROUSEL_STANDARD_ASPECT_CSS,
  clampPositionCoords,
  isAdvertMediaUri,
  isInvalidEmbeddedAdvertUrl,
  resolveCarouselImageConfig,
  resolveViewportImageConfig,
} from '../types/advert';
import {
  getCachedAdvertMediaUrl,
  markAdvertImageDecoded,
  preloadAdvertMediaUrls,
  useResolvedAdvertMediaUrl,
} from '../services/advertMediaService';

function aspectRatioToCss(ratio: AdvertAspectRatio): string | undefined {
  switch (ratio) {
    case '6.4:1':
      return CAROUSEL_STANDARD_ASPECT_CSS;
    case '21:9':
      return '21 / 9';
    case '16:9':
      return '16 / 9';
    case '4:3':
      return '4 / 3';
    case '1:1':
      return '1 / 1';
    default:
      return undefined;
  }
}

function getTemplateCardColors(
  template: AdvertStyleTemplate,
  isDark: boolean
): {
  containerStyle: React.CSSProperties;
  titleStyle: React.CSSProperties;
  messageStyle: React.CSSProperties;
  ctaStyle: React.CSSProperties;
  accentBarClass?: string;
} {
  if (template === 'neon') {
    return {
      containerStyle: {
        backgroundColor: '#0b031c',
        borderColor: 'rgba(168, 85, 247, 0.72)',
        color: '#f3e8ff',
        boxShadow:
          '0 24px 56px -14px rgba(88, 28, 135, 0.58), 0 10px 24px -8px rgba(0, 0, 0, 0.48)',
      },
      titleStyle: {
        backgroundImage: 'linear-gradient(90deg, #c084fc, #22d3ee)',
        WebkitBackgroundClip: 'text',
        color: 'transparent',
      },
      messageStyle: { color: '#e9d5ff' },
      ctaStyle: {
        backgroundImage: 'linear-gradient(90deg, #9333ea, #06b6d4)',
        color: '#ffffff',
        borderColor: 'transparent',
      },
      accentBarClass: 'bg-gradient-to-r from-transparent via-cyan-400 to-transparent',
    };
  }

  if (template === 'brutalist') {
    return {
      containerStyle: {
        backgroundColor: '#050505',
        borderColor: '#ffffff',
        borderWidth: '2px',
        borderRadius: '0px',
        color: '#ffffff',
        boxShadow: '6px 6px 0px 0px rgba(0, 158, 66, 0.85), 0 18px 40px -10px rgba(0, 0, 0, 0.45)',
      },
      titleStyle: { color: '#ffffff' },
      messageStyle: { color: '#e5e7eb' },
      ctaStyle: {
        backgroundColor: '#ffffff',
        color: '#050505',
        borderColor: '#ffffff',
        borderRadius: '0px',
      },
    };
  }

  if (template === 'warm') {
    return {
      containerStyle: {
        backgroundImage: 'linear-gradient(135deg, #160e07 0%, #241409 100%)',
        borderColor: 'rgba(245, 158, 11, 0.45)',
        color: '#fffbeb',
        boxShadow:
          '0 24px 56px -14px rgba(120, 53, 15, 0.54), 0 10px 26px -8px rgba(0, 0, 0, 0.42)',
      },
      titleStyle: { color: '#fef3c7' },
      messageStyle: { color: '#fde68a' },
      ctaStyle: {
        backgroundColor: '#d97706',
        color: '#ffffff',
        borderColor: 'rgba(251, 191, 36, 0.4)',
      },
    };
  }

  if (template === 'minimal') {
    return isDark
      ? {
          containerStyle: {
            backgroundColor: '#11141b',
            borderColor: 'rgba(255,255,255,0.14)',
            color: '#f8fafc',
            boxShadow:
              '0 24px 60px -14px rgba(0, 0, 0, 0.72), 0 10px 24px -6px rgba(0, 0, 0, 0.45)',
          },
          titleStyle: { color: '#ffffff' },
          messageStyle: { color: '#cbd5e1' },
          ctaStyle: {
            backgroundColor: '#009e42',
            color: '#ffffff',
            borderColor: '#009e42',
          },
        }
      : {
          containerStyle: {
            backgroundColor: '#ffffff',
            borderColor: 'rgba(15, 23, 42, 0.10)',
            color: '#0f172a',
            boxShadow:
              '0 22px 52px -12px rgba(15, 23, 42, 0.22), 0 8px 20px -6px rgba(15, 23, 42, 0.10)',
          },
          titleStyle: { color: '#0f172a' },
          messageStyle: { color: '#475569' },
          ctaStyle: {
            backgroundColor: '#009e42',
            color: '#ffffff',
            borderColor: '#009e42',
          },
        };
  }

  // 'glass' default adapts cleanly to Dark vs Light mode with subtle soft elevation shadow
  return isDark
    ? {
        containerStyle: {
          backgroundColor: 'rgba(14, 19, 29, 0.90)',
          backdropFilter: 'blur(20px)',
          borderColor: 'rgba(255, 255, 255, 0.14)',
          color: '#f8fafc',
          boxShadow:
            '0 26px 64px -14px rgba(0, 0, 0, 0.76), 0 12px 28px -8px rgba(0, 0, 0, 0.46)',
        },
        titleStyle: { color: '#ffffff' },
        messageStyle: { color: '#cbd5e1' },
        ctaStyle: {
          backgroundColor: '#a8fb3c',
          color: '#06080c',
          borderColor: '#a8fb3c',
        },
      }
    : {
        containerStyle: {
          backgroundColor: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(20px)',
          borderColor: 'rgba(15, 23, 42, 0.10)',
          color: '#0f172a',
          boxShadow:
            '0 24px 56px -12px rgba(15, 23, 42, 0.22), 0 8px 22px -6px rgba(15, 23, 42, 0.10)',
        },
        titleStyle: { color: '#0f172a' },
        messageStyle: { color: '#475569' },
        ctaStyle: {
          backgroundColor: '#009e42',
          color: '#ffffff',
          borderColor: '#009e42',
        },
      };
}

export function AdvertImageFrame({
  imageConfig,
  viewport = 'desktop',
  alt = 'Advertisement banner',
  className,
  style,
  showPlaceholderOnError = false,
  eager = true,
  roundedClass = 'rounded-2xl',
}: {
  imageConfig?: AdvertImageConfig;
  viewport?: 'mobile' | 'tablet' | 'desktop' | 'shared';
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  showPlaceholderOnError?: boolean;
  eager?: boolean;
  roundedClass?: string;
}) {
  const [failed, setFailed] = useState(false);
  const resolved = useMemo(
    () =>
      viewport === 'shared'
        ? resolveCarouselImageConfig(imageConfig)
        : resolveViewportImageConfig(imageConfig, viewport === 'mobile' ? 'mobile' : 'desktop'),
    [imageConfig, viewport]
  );
  const rawUrl = String(resolved?.url || '').trim();
  const isRenderableUrl = Boolean(
    rawUrl && !isInvalidEmbeddedAdvertUrl(rawUrl) && !/^(javascript|vbscript):/i.test(rawUrl)
  );
  const { resolvedUrl, isResolving, resolveError } = useResolvedAdvertMediaUrl(
    isRenderableUrl ? rawUrl : ''
  );

  useEffect(() => {
    setFailed(false);
  }, [rawUrl, resolvedUrl]);

  if (!rawUrl) {
    if (!showPlaceholderOnError) return null;
    return (
      <div
        style={style}
        className={cn(
          'flex flex-col items-center justify-center border border-dashed border-slate-500/30 bg-slate-500/5 text-center p-3',
          roundedClass,
          className
        )}
      >
        <ImageIcon size={20} className="opacity-45 mb-1" />
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-60">
          No Banner Image Selected
        </span>
      </div>
    );
  }

  if (isResolving && !resolvedUrl) {
    if (!showPlaceholderOnError) return null;
    return (
      <div
        style={style}
        aria-busy="true"
        className={cn(
          'animate-pulse bg-slate-500/10 border border-slate-500/15',
          roundedClass,
          className
        )}
      />
    );
  }

  if (failed || !isRenderableUrl || resolveError || !resolvedUrl) {
    if (!showPlaceholderOnError) return null;
    return (
      <div
        style={style}
        className={cn(
          'flex flex-col items-center justify-center border border-red-500/40 bg-red-500/10 text-red-400 text-center p-3',
          roundedClass,
          className
        )}
      >
        <ImageIcon size={20} className="mb-1" />
        <span className="text-[10px] font-bold uppercase tracking-wider">
          Image Could Not Load
        </span>
      </div>
    );
  }

  const crop = resolved?.cropRect;
  const hasCrop =
    crop &&
    (crop.x > 0.5 || crop.y > 0.5 || crop.width < 99.5 || crop.height < 99.5);
  const zoom =
    typeof resolved?.zoom === 'number' && Number.isFinite(resolved.zoom)
      ? Math.min(3, Math.max(0.5, resolved.zoom))
      : 1;
  const panX =
    typeof resolved?.panX === 'number' && Number.isFinite(resolved.panX)
      ? Math.min(50, Math.max(-50, resolved.panX))
      : 0;
  const panY =
    typeof resolved?.panY === 'number' && Number.isFinite(resolved.panY)
      ? Math.min(50, Math.max(-50, resolved.panY))
      : 0;
  const focalX = typeof resolved?.focalX === 'number' ? resolved.focalX : 50;
  const focalY = typeof resolved?.focalY === 'number' ? resolved.focalY : 50;
  const fit = resolved?.objectFit === 'contain' ? 'contain' : 'cover';

  const hasTransform = panX !== 0 || panY !== 0 || zoom !== 1;
  const transformCss = hasTransform
    ? `translate(${panX}%, ${panY}%) scale(${zoom})`
    : undefined;

  const imgStyle: React.CSSProperties = hasCrop
    ? {
        position: 'absolute',
        maxWidth: 'none',
        width: `${(100 / Math.max(10, crop!.width)) * 100}%`,
        height: `${(100 / Math.max(10, crop!.height)) * 100}%`,
        left: `${-(crop!.x / Math.max(10, crop!.width)) * 100}%`,
        top: `${-(crop!.y / Math.max(10, crop!.height)) * 100}%`,
        objectFit: fit,
        objectPosition: `${focalX}% ${focalY}%`,
        transform: transformCss,
        transformOrigin: `${focalX}% ${focalY}%`,
      }
    : {
        width: '100%',
        height: '100%',
        objectFit: fit,
        objectPosition: `${focalX}% ${focalY}%`,
        transform: transformCss,
        transformOrigin: `${focalX}% ${focalY}%`,
      };

  return (
    <div
      style={style}
      className={cn('relative overflow-hidden select-none', roundedClass, className)}
    >
      <img
        key={rawUrl || resolvedUrl}
        src={resolvedUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        fetchPriority={eager ? 'high' : 'auto'}
        draggable={false}
        onLoad={() => markAdvertImageDecoded(resolvedUrl)}
        onError={() => setFailed(true)}
        style={imgStyle}
      />
    </div>
  );
}

function getMotionVariants(effect: AdvertDisplayEffect, reducedMotion: boolean) {
  if (reducedMotion || effect === 'none') {
    return {
      initial: { opacity: 1, scale: 1, y: 0 },
      animate: { opacity: 1, scale: 1, y: 0 },
      exit: { opacity: 0 },
      transition: { duration: 0.01 },
    };
  }
  if (effect === 'fade') {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0.24, ease: 'easeOut' as const },
    };
  }
  if (effect === 'slide') {
    return {
      initial: { opacity: 0, y: 24 },
      animate: { opacity: 1, y: 0 },
      exit: { opacity: 0, y: 18 },
      transition: { type: 'spring' as const, damping: 24, stiffness: 260 },
    };
  }
  return {
    initial: { opacity: 0, scale: 0.92, y: 10 },
    animate: { opacity: 1, scale: 1, y: 0 },
    exit: { opacity: 0, scale: 0.95, y: 8 },
    transition: { type: 'spring' as const, damping: 22, stiffness: 230 },
  };
}

export interface FloatingAdvertCardProps {
  advert: AdvertRecord;
  viewport: 'mobile' | 'desktop';
  isDark?: boolean;
  previewMode?: boolean;
  isEditingPosition?: boolean;
  stageRef?: React.RefObject<HTMLDivElement | null>;
  onPositionChange?: (viewport: 'mobile' | 'desktop', coords: AdvertPositionCoords) => void;
  onDismiss?: () => void;
  onNavigate?: (url: string) => void;
}

export function FloatingAdvertCard({
  advert,
  viewport,
  isDark = true,
  previewMode = false,
  isEditingPosition = false,
  stageRef,
  onPositionChange,
  onDismiss,
  onNavigate,
}: FloatingAdvertCardProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const cardRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startLeftPx: number;
    startTopPx: number;
    maxLeftPx: number;
    maxTopPx: number;
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const rawPos = viewport === 'mobile' ? advert.mobilePosition : advert.desktopPosition;
  const pos = clampPositionCoords(rawPos, (advert.position as any) || 'bottom-right');
  const templateColors = getTemplateCardColors(advert.styleTemplate, isDark);
  const motionSpec = getMotionVariants(advert.displayEffect, prefersReducedMotion);

  const cardWidth = useMemo(() => {
    if (advert.width && advert.width.trim()) {
      return advert.width.trim();
    }
    if (viewport === 'mobile') {
      return advert.size === 'small' ? '260px' : advert.size === 'large' ? '332px' : '300px';
    }
    return advert.size === 'small' ? '290px' : advert.size === 'large' ? '440px' : '360px';
  }, [advert.width, advert.size, viewport]);

  const imageHeightPx = useMemo(() => {
    const cfg = advert.imageConfig;
    const presetSpec = ADVERT_IMAGE_PRESET_SPECS[cfg?.preset || 'standard-landscape'];
    if (viewport === 'mobile' && cfg?.mobileHeightPx) return cfg.mobileHeightPx;
    if (viewport === 'desktop' && cfg?.desktopHeightPx) return cfg.desktopHeightPx;
    if (cfg?.customHeight && /^\d+px$/i.test(cfg.customHeight.trim())) {
      return parseInt(cfg.customHeight, 10);
    }
    return viewport === 'mobile'
      ? Math.min(140, Math.round(presetSpec.floatingHeightPx * 0.78))
      : presetSpec.floatingHeightPx;
  }, [advert.imageConfig, viewport]);

  const hasImage = Boolean(advert.imageConfig?.url || advert.imageUrl);
  const imageCfg: AdvertImageConfig = {
    ...advert.imageConfig,
    url: advert.imageConfig?.url || advert.imageUrl || '',
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isEditingPosition || !stageRef?.current || !cardRef.current || !onPositionChange) return;
    if ((e.target as HTMLElement)?.closest('button[data-no-drag="true"]')) return;
    e.preventDefault();
    e.stopPropagation();

    const stageRect = stageRef.current.getBoundingClientRect();
    const cardRect = cardRef.current.getBoundingClientRect();
    const maxLeftPx = Math.max(0, stageRect.width - cardRect.width);
    const maxTopPx = Math.max(0, stageRect.height - cardRect.height);

    dragStateRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      startLeftPx: cardRect.left - stageRect.left,
      startTopPx: cardRect.top - stageRect.top,
      maxLeftPx,
      maxTopPx,
    };
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current;
    if (!st?.active || !onPositionChange) return;
    e.preventDefault();
    const nextLeft = Math.min(st.maxLeftPx, Math.max(0, st.startLeftPx + (e.clientX - st.startX)));
    const nextTop = Math.min(st.maxTopPx, Math.max(0, st.startTopPx + (e.clientY - st.startY)));
    const xPct = st.maxLeftPx > 4 ? (nextLeft / st.maxLeftPx) * 100 : 50;
    const yPct = st.maxTopPx > 4 ? (nextTop / st.maxTopPx) * 100 : 50;

    onPositionChange(viewport, clampPositionCoords({ anchor: 'custom', xPct, yPct }));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current?.active) return;
    dragStateRef.current = null;
    setIsDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
  };

  return (
    <motion.div
      ref={cardRef}
      key={`floating-ad-${advert.id}-${viewport}-${advert.displayEffect}`}
      initial={motionSpec.initial}
      animate={motionSpec.animate}
      exit={motionSpec.exit}
      transition={motionSpec.transition}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        position: 'absolute',
        left: `${pos.xPct}%`,
        top: `${pos.yPct}%`,
        transform: `translate(-${pos.xPct}%, -${pos.yPct}%)`,
        width: cardWidth,
        maxWidth: previewMode ? 'calc(100% - 16px)' : 'calc(100vw - 24px)',
        touchAction: isEditingPosition ? 'none' : 'auto',
      }}
      className="pointer-events-auto flex flex-col items-center select-none font-sans"
    >
      {/* Floating Advertisement Panel */}
      <div
        style={{
          height: advert.height && advert.height.trim() ? advert.height.trim() : 'auto',
          ...templateColors.containerStyle,
        }}
        className={cn(
          'relative w-full border p-4 sm:p-5 overflow-hidden transition-transform',
          advert.styleTemplate === 'brutalist' ? 'rounded-none' : 'rounded-3xl',
          isEditingPosition && 'cursor-grab ring-2 ring-[#009e42] ring-offset-1',
          isDragging && 'cursor-grabbing scale-[1.01]'
        )}
      >
        {templateColors.accentBarClass && (
          <div className={cn('absolute top-0 inset-x-0 h-[2px]', templateColors.accentBarClass)} />
        )}

        {isEditingPosition && (
          <div className="mb-2.5 flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-[#009e42]/15 border border-[#009e42]/30 text-[9px] font-black uppercase tracking-wider text-emerald-400">
            <span className="flex items-center gap-1.5">
              <Move size={11} /> Drag to place ({Math.round(pos.xPct)}%, {Math.round(pos.yPct)}%)
            </span>
          </div>
        )}

        <div className="space-y-3 text-center">
          {hasImage && (
            <AdvertImageFrame
              imageConfig={imageCfg}
              viewport={viewport}
              alt={advert.title || 'Advertisement visual'}
              showPlaceholderOnError={previewMode}
              roundedClass={
                advert.styleTemplate === 'brutalist' ? 'rounded-none border border-white' : 'rounded-2xl'
              }
              className="w-full mx-auto"
              style={{
                height:
                  imageCfg.aspectRatio === 'original' || imageCfg.aspectRatio === 'custom'
                    ? `${imageHeightPx}px`
                    : undefined,
                aspectRatio:
                  imageCfg.aspectRatio !== 'original' && imageCfg.aspectRatio !== 'custom'
                    ? aspectRatioToCss(imageCfg.aspectRatio)
                    : undefined,
                maxHeight: `${Math.max(120, imageHeightPx)}px`,
              }}
            />
          )}

          <div className="space-y-1.5 px-1">
            <div
              role="heading"
              aria-level={4}
              style={templateColors.titleStyle}
              className={cn(
                'font-black uppercase tracking-tight leading-snug',
                viewport === 'mobile' ? 'text-sm' : advert.size === 'small' ? 'text-sm' : 'text-base',
                advert.styleTemplate === 'brutalist' && 'font-mono text-left',
                advert.styleTemplate !== 'neon' &&
                  advert.styleTemplate !== 'brutalist' &&
                  'font-serif italic'
              )}
            >
              {advert.title || (previewMode ? 'Floating Campaign Title' : '')}
            </div>

            {advert.message && (
              <p
                style={templateColors.messageStyle}
                className={cn(
                  'text-xs leading-relaxed opacity-90',
                  advert.styleTemplate === 'brutalist' && 'font-mono text-left'
                )}
              >
                {advert.message}
              </p>
            )}
          </div>

          {(advert.ctaText || previewMode) && (
            <button
              type="button"
              data-no-drag="true"
              onClick={() => {
                if (previewMode) return;
                const dest = String(advert.redirectLink || '').trim();
                onDismiss?.();
                if (dest) onNavigate?.(dest);
              }}
              style={templateColors.ctaStyle}
              className={cn(
                'w-full py-2.5 px-4 text-[10px] font-black uppercase tracking-widest border transition-all flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-105 active:scale-[0.98]',
                advert.styleTemplate === 'brutalist' ? 'rounded-none' : 'rounded-xl'
              )}
            >
              <span>{advert.ctaText || 'Learn More'}</span>
              {advert.redirectLink?.startsWith('http') && <ExternalLink size={11} />}
            </button>
          )}
        </div>
      </div>

      {/* External Transparent Close Button directly underneath the Floating Panel */}
      <button
        type="button"
        data-no-drag="true"
        onClick={(e) => {
          e.stopPropagation();
          if (previewMode) return;
          onDismiss?.();
        }}
        aria-label="Close advertisement"
        style={{
          backgroundColor: 'transparent',
          color: isDark ? '#f8fafc' : '#0f172a',
          textShadow: isDark
            ? '0 1px 4px rgba(0, 0, 0, 0.85)'
            : '0 1px 4px rgba(255, 255, 255, 0.95)',
        }}
        className={cn(
          'mt-2.5 inline-flex items-center justify-center gap-1.5 px-3 py-1 bg-transparent border-0 text-[11px] font-bold tracking-wide transition-opacity cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#009e42] rounded-md',
          previewMode ? 'opacity-80 hover:opacity-100' : 'opacity-85 hover:opacity-100 active:scale-95'
        )}
      >
        <X size={13} strokeWidth={2.5} />
        <span>Close</span>
      </button>
    </motion.div>
  );
}

export interface InAppCarouselBannerProps {
  advert: AdvertRecord;
  viewport: 'mobile' | 'tablet' | 'desktop';
  isDark?: boolean;
  previewMode?: boolean;
  previewReplayTrigger?: number;
  onNavigate?: (url: string) => void;
}

function getCarouselSlideMotion(
  effect: AdvertCarouselTransitionEffect,
  stepDirection: 1 | -1,
  reducedMotion: boolean,
  durationMs: number
) {
  if (reducedMotion || effect === 'none') {
    return {
      variants: {
        enter: { opacity: 1, x: '0%', y: '0%', scale: 1 },
        center: { opacity: 1, x: '0%', y: '0%', scale: 1 },
        exit: { opacity: 0, x: '0%', y: '0%', scale: 1 },
      },
      durationSec: 0.01,
    };
  }

  const durationSec = Math.min(3, Math.max(0.15, durationMs / 1000));

  switch (effect) {
    case 'slide-left':
      return {
        durationSec,
        variants: {
          enter: (dir: number) => ({ x: dir >= 0 ? '100%' : '-100%', opacity: 1 }),
          center: { x: '0%', opacity: 1 },
          exit: (dir: number) => ({ x: dir >= 0 ? '-100%' : '100%', opacity: 1 }),
        },
      };
    case 'slide-right':
      return {
        durationSec,
        variants: {
          enter: (dir: number) => ({ x: dir >= 0 ? '-100%' : '100%', opacity: 1 }),
          center: { x: '0%', opacity: 1 },
          exit: (dir: number) => ({ x: dir >= 0 ? '100%' : '-100%', opacity: 1 }),
        },
      };
    case 'slide-up':
      return {
        durationSec,
        variants: {
          enter: (dir: number) => ({ y: dir >= 0 ? '100%' : '-100%', opacity: 1 }),
          center: { y: '0%', opacity: 1 },
          exit: (dir: number) => ({ y: dir >= 0 ? '-100%' : '100%', opacity: 1 }),
        },
      };
    case 'slide-down':
      return {
        durationSec,
        variants: {
          enter: (dir: number) => ({ y: dir >= 0 ? '-100%' : '100%', opacity: 1 }),
          center: { y: '0%', opacity: 1 },
          exit: (dir: number) => ({ y: dir >= 0 ? '100%' : '-100%', opacity: 1 }),
        },
      };
    case 'zoom-in':
      return {
        durationSec,
        variants: {
          enter: { opacity: 0, scale: 0.96, zIndex: 2 },
          center: { opacity: 1, scale: 1, zIndex: 2 },
          exit: { opacity: 1, scale: 1.03, zIndex: 1 },
        },
      };
    case 'zoom-out':
      return {
        durationSec,
        variants: {
          enter: { opacity: 0, scale: 1.04, zIndex: 2 },
          center: { opacity: 1, scale: 1, zIndex: 2 },
          exit: { opacity: 1, scale: 0.96, zIndex: 1 },
        },
      };
    case 'fade':
    default:
      return {
        durationSec,
        variants: {
          enter: { opacity: 0, zIndex: 2 },
          center: { opacity: 1, zIndex: 2 },
          exit: { opacity: 1, zIndex: 1 },
        },
      };
  }
}

export function InAppCarouselBanner({
  advert,
  viewport,
  isDark = true,
  previewMode = false,
  previewReplayTrigger = 0,
  onNavigate,
}: InAppCarouselBannerProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const slides: AdvertSlide[] = useMemo(() => {
    const validSlides = (advert.slides || [])
      .filter((s) => Boolean(s?.image?.url?.trim()))
      .slice()
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    if (validSlides.length > 0) return validSlides;
    const fallbackUrl = advert.imageConfig?.url || advert.imageUrl;
    if (fallbackUrl) {
      return [
        {
          id: 'slide_fallback',
          displayOrder: 0,
          title: advert.title,
          message: advert.message,
          ctaText: advert.ctaText,
          redirectLink: advert.redirectLink,
          image: {
            ...advert.imageConfig,
            url: fallbackUrl,
          },
        },
      ];
    }
    return [];
  }, [advert]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [stepDirection, setStepDirection] = useState<1 | -1>(1);
  const [interactionSeq, setInteractionSeq] = useState(0);
  const [replayNonce, setReplayNonce] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const touchStartXRef = useRef<number | null>(null);
  const prevReplayTriggerRef = useRef(previewReplayTrigger);

  useEffect(() => {
    setActiveIndex((prev) => (slides.length > 0 ? Math.min(prev, slides.length - 1) : 0));
    if (slides.length > 0) {
      void preloadAdvertMediaUrls(slides.map((s) => s?.image?.url));
    }
  }, [slides]);

  const count = slides.length;
  const currentSlideRawUrl = String(slides[activeIndex]?.image?.url || '').trim();
  const needsActiveMediaResolution =
    !previewMode && count > 0 && isAdvertMediaUri(currentSlideRawUrl);
  const { resolvedUrl: resolvedActiveSlideUrl } = useResolvedAdvertMediaUrl(
    needsActiveMediaResolution ? currentSlideRawUrl : ''
  );
  const isWaitingColdSlideMedia =
    needsActiveMediaResolution &&
    !getCachedAdvertMediaUrl(currentSlideRawUrl) &&
    !resolvedActiveSlideUrl;

  useEffect(() => {
    if (previewReplayTrigger === prevReplayTriggerRef.current) return;
    prevReplayTriggerRef.current = previewReplayTrigger;
    setStepDirection(advert.carousel.direction === 'right' ? -1 : 1);
    setInteractionSeq((n) => n + 1);
    if (count > 1) {
      setActiveIndex((prev) =>
        advert.carousel.direction === 'right'
          ? (prev - 1 + count) % count
          : (prev + 1) % count
      );
    } else {
      setReplayNonce((n) => n + 1);
    }
  }, [previewReplayTrigger, count, advert.carousel.direction]);

  const shouldAutoSlide =
    count > 1 && advert.carousel.autoSlide && !isPaused && !prefersReducedMotion;

  useEffect(() => {
    if (!shouldAutoSlide) return;
    const interval = Math.max(1500, advert.carousel.intervalMs || 5000);
    const dir: 1 | -1 = advert.carousel.direction === 'right' ? -1 : 1;
    const timer = window.setInterval(() => {
      setStepDirection(dir);
      setActiveIndex((prev) => (prev + dir + count) % count);
    }, interval);
    return () => window.clearInterval(timer);
  }, [shouldAutoSlide, advert.carousel.intervalMs, advert.carousel.direction, count, interactionSeq]);

  if ((count === 0 && !previewMode) || isWaitingColdSlideMedia) {
    return null;
  }

  const currentSlide = slides[activeIndex];
  const slideTitle = currentSlide?.title?.trim() || advert.title?.trim();
  const slideMessage = currentSlide?.message?.trim() || advert.message?.trim();
  const slideCta = currentSlide?.ctaText?.trim() || advert.ctaText?.trim();
  const slideLink = currentSlide?.redirectLink?.trim() || advert.redirectLink?.trim();

  const transitionEffect: AdvertCarouselTransitionEffect =
    advert.carousel.transitionEffect || 'slide-left';
  const transitionDurationMs = advert.carousel.transitionDurationMs || 500;
  const motionSpec = getCarouselSlideMotion(
    transitionEffect,
    stepDirection,
    prefersReducedMotion,
    transitionDurationMs
  );

  const handleStep = (delta: number) => {
    if (count <= 1) return;
    setStepDirection(delta >= 0 ? 1 : -1);
    setInteractionSeq((n) => n + 1);
    setActiveIndex((prev) => (prev + delta + count) % count);
  };

  const handleJump = (targetIdx: number) => {
    if (count <= 1 || targetIdx === activeIndex) return;
    setStepDirection(targetIdx > activeIndex ? 1 : -1);
    setInteractionSeq((n) => n + 1);
    setActiveIndex(targetIdx);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
    if (advert.carousel.pauseOnHover) setIsPaused(true);
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (advert.carousel.pauseOnHover) setIsPaused(false);
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null || count <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const diff = endX - startX;
    if (Math.abs(diff) >= 36) {
      handleStep(diff < 0 ? 1 : -1);
    }
  };

  // Full-bleed edge-to-edge width across mobile, tablet, desktop, and admin preview (no curves, no borders)
  const containerMaxClass = 'w-full p-0 m-0';

  const activeSlideKey = currentSlide
    ? `${currentSlide.id || activeIndex}-${activeIndex}-${currentSlide.image?.url || ''}-${replayNonce}`
    : `empty-${replayNonce}`;

  return (
    <div className="w-full overflow-hidden p-0 m-0">
      <div className={containerMaxClass}>
        <div
          role="region"
          aria-roledescription={count > 1 ? 'carousel' : 'banner'}
          aria-label={advert.title || 'Featured promotion banner'}
          onMouseEnter={() => advert.carousel.pauseOnHover && setIsPaused(true)}
          onMouseLeave={() => advert.carousel.pauseOnHover && setIsPaused(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
          onClick={() => {
            if (!previewMode && slideLink) {
              onNavigate?.(slideLink);
            }
          }}
          style={{
            width: '100%',
            aspectRatio: CAROUSEL_STANDARD_ASPECT_CSS,
          }}
          className={cn(
            'relative w-full overflow-hidden select-none group rounded-none border-0 shadow-none',
            count === 0 && previewMode && (isDark ? 'bg-[#0c111b]' : 'bg-white'),
            !previewMode && slideLink && 'cursor-pointer'
          )}
        >
          {/* Animated Slide Track (simultaneous enter/exit prevents blank flicker) */}
          {count > 0 && currentSlide ? (
            <div className="relative w-full h-full overflow-hidden">
              <AnimatePresence initial={false} custom={stepDirection}>
                <motion.div
                  key={activeSlideKey}
                  custom={stepDirection}
                  variants={motionSpec.variants}
                  initial="enter"
                  animate="center"
                  exit="exit"
                  transition={{
                    duration: motionSpec.durationSec,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="absolute inset-0 w-full h-full will-change-transform"
                >
                  <AdvertImageFrame
                    imageConfig={currentSlide.image}
                    viewport="shared"
                    alt={currentSlide.title || advert.title || `Slide ${activeIndex + 1}`}
                    eager={true}
                    showPlaceholderOnError={previewMode}
                    roundedClass="rounded-none"
                    className="w-full h-full"
                  />
                </motion.div>
              </AnimatePresence>
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-center px-4">
              <ImageIcon size={18} className="opacity-45 mb-1" />
              <p className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                Upload 1920 × 300 (6.4:1) images to preview In-App Carousel Banner
              </p>
            </div>
          )}

          {/* Compact bottom gradient scrim + optional text/CTA */}
          {(slideTitle || slideMessage || slideCta) && count > 0 && (
            <div className="absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-2.5 px-3 sm:px-5 py-1.5 sm:py-2 bg-gradient-to-t from-black/75 via-black/35 to-transparent pointer-events-none">
              <div className="min-w-0 text-left">
                {slideTitle && (
                  <p
                    style={{ color: '#ffffff' }}
                    className={cn(
                      'font-black uppercase tracking-tight truncate',
                      viewport === 'mobile' ? 'text-[11px]' : 'text-xs sm:text-sm'
                    )}
                  >
                    {slideTitle}
                  </p>
                )}
                {slideMessage && (
                  <p
                    style={{ color: 'rgba(241, 245, 249, 0.92)' }}
                    className="text-[10px] sm:text-xs truncate max-w-xl"
                  >
                    {slideMessage}
                  </p>
                )}
              </div>

              {slideCta && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!previewMode && slideLink) {
                      onNavigate?.(slideLink);
                    }
                  }}
                  style={{ backgroundColor: '#009e42', color: '#ffffff' }}
                  className="pointer-events-auto shrink-0 px-2.5 py-1 rounded-lg text-[9px] sm:text-[10px] font-black uppercase tracking-widest shadow hover:brightness-110 transition-all cursor-pointer"
                >
                  {slideCta}
                </button>
              )}
            </div>
          )}

          {/* Prev / Next Navigation Arrows (No user dismiss/close button) */}
          {count > 1 && advert.carousel.showArrows && viewport !== 'mobile' && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStep(-1);
                }}
                aria-label="Previous slide"
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.62)',
                  color: '#ffffff',
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 p-1.5 rounded-full border border-white/20 opacity-85 hover:opacity-100 hover:scale-105 transition-all cursor-pointer"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleStep(1);
                }}
                aria-label="Next slide"
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.62)',
                  color: '#ffffff',
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 p-1.5 rounded-full border border-white/20 opacity-85 hover:opacity-100 hover:scale-105 transition-all cursor-pointer"
              >
                <ChevronRight size={14} />
              </button>
            </>
          )}

          {/* Dots / Slide Indicators */}
          {count > 1 && advert.carousel.showDots && (
            <div className="absolute top-1.5 sm:top-2 left-1/2 -translate-x-1/2 max-w-[calc(100%-24px)] z-30 flex flex-wrap items-center justify-center gap-1.5 px-2 py-0.5 rounded-full bg-black/45 backdrop-blur-sm">
              {slides.map((s, idx) => (
                <button
                  key={s.id || idx}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleJump(idx);
                  }}
                  className={cn(
                    'h-1.5 rounded-full transition-all cursor-pointer',
                    idx === activeIndex ? 'w-4 bg-[#a8fb3c]' : 'w-1.5 bg-white/50 hover:bg-white/80'
                  )}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
