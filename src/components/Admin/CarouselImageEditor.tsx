import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Maximize2,
  Minimize2,
  Move,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  AdvertImageConfig,
  AdvertImageViewportAdjust,
  CAROUSEL_STANDARD_ASPECT_CSS,
  inspectCarouselImageDimensions,
  isInvalidEmbeddedAdvertUrl,
  normalizeViewportAdjust,
  resolveCarouselImageConfig,
  sanitizeFirestoreValue,
} from '../../types/advert';
import { useResolvedAdvertMediaUrl } from '../../services/advertMediaService';

interface CarouselImageEditorProps {
  imageConfig: AdvertImageConfig;
  slideIndex: number;
  viewport: 'mobile' | 'tablet' | 'desktop';
  isDark?: boolean;
  onViewportChange?: (viewport: 'mobile' | 'tablet' | 'desktop') => void;
  onChange: (nextImageConfig: AdvertImageConfig) => void;
}

export function CarouselImageEditor({
  imageConfig,
  slideIndex,
  viewport,
  isDark = true,
  onViewportChange,
  onChange,
}: CarouselImageEditorProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const pointerCacheRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureRef = useRef<{
    mode: 'drag' | 'pinch' | null;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startDistance: number;
    startZoom: number;
    stageWidth: number;
    stageHeight: number;
  }>({
    mode: null,
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
    startDistance: 0,
    startZoom: 1,
    stageWidth: 320,
    stageHeight: 50,
  });

  const [isInteracting, setIsInteracting] = useState(false);
  const [previewImgFailed, setPreviewImgFailed] = useState(false);
  const rawPreviewUrl = String(imageConfig.url || '').trim();
  const isValidPreviewSource = Boolean(rawPreviewUrl && !isInvalidEmbeddedAdvertUrl(rawPreviewUrl));
  const {
    resolvedUrl: displayPreviewUrl,
    isResolving: isResolvingPreview,
    resolveError: previewResolveError,
  } = useResolvedAdvertMediaUrl(isValidPreviewSource ? rawPreviewUrl : '');

  useEffect(() => {
    setPreviewImgFailed(false);
  }, [rawPreviewUrl, displayPreviewUrl]);

  const resolved = useMemo(
    () => resolveCarouselImageConfig(imageConfig),
    [imageConfig]
  );

  const dimCheck = useMemo(
    () => inspectCarouselImageDimensions(imageConfig.naturalWidth, imageConfig.naturalHeight),
    [imageConfig.naturalWidth, imageConfig.naturalHeight]
  );

  const adjust: AdvertImageViewportAdjust = useMemo(
    () =>
      normalizeViewportAdjust({
        objectFit: resolved.objectFit,
        focalX: resolved.focalX,
        focalY: resolved.focalY,
        zoom: resolved.zoom,
        panX: resolved.panX ?? 0,
        panY: resolved.panY ?? 0,
        cropRect: resolved.cropRect || { x: 0, y: 0, width: 100, height: 100 },
        aspectRatio: '6.4:1',
      }),
    [resolved]
  );

  useEffect(() => {
    pointerCacheRef.current.clear();
    gestureRef.current.mode = null;
    setIsInteracting(false);
  }, [slideIndex, imageConfig.url]);

  const commitUnifiedAdjust = (patch: Partial<AdvertImageViewportAdjust>) => {
    const nextAdjust = normalizeViewportAdjust({
      ...adjust,
      ...patch,
      aspectRatio: '6.4:1',
      cropRect: patch.cropRect ? { ...adjust.cropRect, ...patch.cropRect } : adjust.cropRect,
    });

    // Save unified framing across mobile, tablet, and desktop (no divergent per-device crops)
    const {
      desktopAdjust: _dropDesktop,
      mobileAdjust: _dropMobile,
      ...baseWithoutPerViewport
    } = imageConfig;

    const updated: AdvertImageConfig = {
      ...baseWithoutPerViewport,
      preset: 'full-width',
      aspectRatio: '6.4:1',
      objectFit: nextAdjust.objectFit,
      focalX: nextAdjust.focalX,
      focalY: nextAdjust.focalY,
      zoom: nextAdjust.zoom,
      panX: nextAdjust.panX,
      panY: nextAdjust.panY,
      cropRect: nextAdjust.cropRect,
    };

    onChange(sanitizeFirestoreValue(updated));
  };

  const handleResetView = () => {
    commitUnifiedAdjust({
      objectFit: 'contain',
      focalX: 50,
      focalY: 50,
      zoom: 1,
      panX: 0,
      panY: 0,
      cropRect: { x: 0, y: 0, width: 100, height: 100 },
    });
  };

  const computeDistance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(b.x - a.x, b.y - a.y);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imageConfig.url) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
    pointerCacheRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const rect = stageRef.current?.getBoundingClientRect();
    const stageWidth = Math.max(80, rect?.width || 320);
    const stageHeight = Math.max(32, rect?.height || 50);

    if (pointerCacheRef.current.size >= 2) {
      const pts = Array.from<{ x: number; y: number }>(
        pointerCacheRef.current.values() as Iterable<{ x: number; y: number }>
      );
      const dist = Math.max(10, computeDistance(pts[0], pts[1]));
      gestureRef.current = {
        mode: 'pinch',
        startX: (pts[0].x + pts[1].x) / 2,
        startY: (pts[0].y + pts[1].y) / 2,
        startPanX: adjust.panX,
        startPanY: adjust.panY,
        startDistance: dist,
        startZoom: adjust.zoom,
        stageWidth,
        stageHeight,
      };
    } else {
      gestureRef.current = {
        mode: 'drag',
        startX: e.clientX,
        startY: e.clientY,
        startPanX: adjust.panX,
        startPanY: adjust.panY,
        startDistance: 0,
        startZoom: adjust.zoom,
        stageWidth,
        stageHeight,
      };
    }
    setIsInteracting(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerCacheRef.current.has(e.pointerId)) return;
    pointerCacheRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const g = gestureRef.current;
    if (g.mode === 'pinch' && pointerCacheRef.current.size >= 2) {
      const pts = Array.from<{ x: number; y: number }>(
        pointerCacheRef.current.values() as Iterable<{ x: number; y: number }>
      );
      const dist = Math.max(10, computeDistance(pts[0], pts[1]));
      const scaleFactor = dist / Math.max(10, g.startDistance);
      const nextZoom = Math.min(3, Math.max(0.5, Math.round(g.startZoom * scaleFactor * 100) / 100));
      commitUnifiedAdjust({ zoom: nextZoom });
      return;
    }

    if (g.mode === 'drag') {
      const dxPct = ((e.clientX - g.startX) / g.stageWidth) * 100;
      const dyPct = ((e.clientY - g.startY) / g.stageHeight) * 100;
      const nextPanX = Math.min(50, Math.max(-50, Math.round((g.startPanX + dxPct) * 10) / 10));
      const nextPanY = Math.min(50, Math.max(-50, Math.round((g.startPanY + dyPct) * 10) / 10));
      commitUnifiedAdjust({ panX: nextPanX, panY: nextPanY });
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerCacheRef.current.delete(e.pointerId);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {}
    if (pointerCacheRef.current.size === 0) {
      gestureRef.current.mode = null;
      setIsInteracting(false);
    } else if (pointerCacheRef.current.size === 1) {
      const [remaining] = Array.from<{ x: number; y: number }>(
        pointerCacheRef.current.values() as Iterable<{ x: number; y: number }>
      );
      const rect = stageRef.current?.getBoundingClientRect();
      gestureRef.current = {
        mode: 'drag',
        startX: remaining.x,
        startY: remaining.y,
        startPanX: adjust.panX,
        startPanY: adjust.panY,
        startDistance: 0,
        startZoom: adjust.zoom,
        stageWidth: Math.max(80, rect?.width || 320),
        stageHeight: Math.max(32, rect?.height || 50),
      };
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!imageConfig.url) return;
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    const nextZoom = Math.min(3, Math.max(0.5, Math.round((adjust.zoom + delta) * 100) / 100));
    commitUnifiedAdjust({ zoom: nextZoom });
  };

  const crop = adjust.cropRect || { x: 0, y: 0, width: 100, height: 100 };
  const hasCrop = crop.x > 0.5 || crop.y > 0.5 || crop.width < 99.5 || crop.height < 99.5;
  const transformCss = `translate(${adjust.panX}%, ${adjust.panY}%) scale(${adjust.zoom})`;

  const previewImgStyle: React.CSSProperties = hasCrop
    ? {
        position: 'absolute',
        maxWidth: 'none',
        width: `${(100 / Math.max(10, crop.width)) * 100}%`,
        height: `${(100 / Math.max(10, crop.height)) * 100}%`,
        left: `${-(crop.x / Math.max(10, crop.width)) * 100}%`,
        top: `${-(crop.y / Math.max(10, crop.height)) * 100}%`,
        objectFit: adjust.objectFit,
        objectPosition: `${adjust.focalX}% ${adjust.focalY}%`,
        transform: transformCss,
        transformOrigin: `${adjust.focalX}% ${adjust.focalY}%`,
      }
    : {
        width: '100%',
        height: '100%',
        objectFit: adjust.objectFit,
        objectPosition: `${adjust.focalX}% ${adjust.focalY}%`,
        transform: transformCss,
        transformOrigin: `${adjust.focalX}% ${adjust.focalY}%`,
      };

  return (
    <div
      className={cn(
        'p-3.5 rounded-xl border space-y-3',
        isDark ? 'bg-black/25 border-white/10 text-white' : 'bg-slate-50 border-slate-200 text-slate-900'
      )}
    >
      {/* Header row: shared 6.4:1 framing & viewport width preview switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
            <Move size={11} />
            Slide #{slideIndex + 1} · Shared 6.4:1 (1920 × 300) Editor
          </p>
          <p className="text-[10px] opacity-70">
            Optional manual adjustments apply identically across mobile, tablet, and desktop.
          </p>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {onViewportChange && (
            <div
              className={cn(
                'inline-flex rounded-lg border p-0.5',
                isDark ? 'bg-white/5 border-white/10' : 'bg-white border-slate-200'
              )}
            >
              {(['desktop', 'tablet', 'mobile'] as const).map((vp) => (
                <button
                  key={vp}
                  type="button"
                  onClick={() => onViewportChange(vp)}
                  className={cn(
                    'px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer',
                    viewport === vp
                      ? 'bg-[#009e42] text-white'
                      : isDark
                      ? 'text-slate-300 hover:bg-white/5'
                      : 'text-slate-600 hover:bg-slate-100'
                  )}
                >
                  {vp}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleResetView}
            className={cn(
              'px-2.5 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors',
              isDark
                ? 'border-white/10 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            )}
          >
            <RotateCcw size={11} />
            <span>Reset Fit</span>
          </button>
        </div>
      </div>

      {/* Dimension inspection banner */}
      {dimCheck.status !== 'unknown' && (
        <div
          className={cn(
            'p-2.5 rounded-lg border flex items-start gap-2 text-[11px]',
            dimCheck.isRecommended
              ? isDark
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : isDark
              ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          )}
        >
          {dimCheck.isRecommended ? (
            <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-500" />
          ) : (
            <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-500" />
          )}
          <div className="min-w-0 leading-snug">
            <span className="font-black uppercase tracking-wider mr-1.5">
              {dimCheck.headline}:
            </span>
            <span className="opacity-90">{dimCheck.detail}</span>
          </div>
        </div>
      )}

      {/* Interactive WYSIWYG Banner Stage locked to shared 1920 / 300 (6.4:1) ratio */}
      <div
        className={cn(
          'rounded-xl border p-2.5 flex flex-col items-center justify-center',
          isDark ? 'bg-[#05070c] border-white/10' : 'bg-slate-200/70 border-slate-300'
        )}
      >
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onWheel={handleWheelZoom}
          style={{
            width: '100%',
            aspectRatio: CAROUSEL_STANDARD_ASPECT_CSS,
            maxWidth: viewport === 'mobile' ? '360px' : viewport === 'tablet' ? '520px' : '100%',
            touchAction: 'none',
          }}
          className={cn(
            'relative overflow-hidden rounded-xl border select-none transition-shadow',
            isDark ? 'bg-[#0c111b] border-white/15' : 'bg-white border-slate-300',
            isInteracting ? 'cursor-grabbing ring-2 ring-[#009e42]' : 'cursor-grab hover:ring-1 hover:ring-[#009e42]/60'
          )}
        >
          {isResolvingPreview && !displayPreviewUrl ? (
            <div className="w-full h-full flex items-center justify-center text-[10px] font-bold uppercase opacity-60 animate-pulse">
              Loading banner preview...
            </div>
          ) : displayPreviewUrl && !previewImgFailed && !previewResolveError ? (
            <img
              key={rawPreviewUrl || displayPreviewUrl}
              src={displayPreviewUrl}
              alt={`Slide ${slideIndex + 1} interactive framing preview`}
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setPreviewImgFailed(true)}
              style={previewImgStyle}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-[10px] font-bold uppercase opacity-60">
              {previewImgFailed || previewResolveError ? 'Preview image could not load' : 'No preview image selected'}
            </div>
          )}

          {isInteracting && (
            <div className="pointer-events-none absolute inset-0 border border-[#a8fb3c]/40">
              <div className="absolute inset-y-0 left-1/2 w-px bg-[#a8fb3c]/35" />
              <div className="absolute inset-x-0 top-1/2 h-px bg-[#a8fb3c]/35" />
            </div>
          )}

          <div className="pointer-events-none absolute bottom-1 right-2 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9px] font-mono">
            6.4:1 · {adjust.objectFit === 'contain' ? 'Fit' : 'Fill'} · {adjust.zoom.toFixed(2)}x · X{' '}
            {adjust.panX > 0 ? `+${adjust.panX}` : adjust.panX}% · Y{' '}
            {adjust.panY > 0 ? `+${adjust.panY}` : adjust.panY}%
          </div>
        </div>
      </div>

      {/* Primary controls: Zoom +/- + Slider + Fit / Fill */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider opacity-80">
            <span>Zoom ({adjust.zoom.toFixed(2)}x)</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Zoom out"
                onClick={() =>
                  commitUnifiedAdjust({ zoom: Math.max(0.5, Number((adjust.zoom - 0.1).toFixed(2))) })
                }
                className={cn(
                  'p-1 rounded border cursor-pointer',
                  isDark ? 'border-white/10 bg-white/5 hover:bg-white/10' : 'border-slate-200 bg-white hover:bg-slate-100'
                )}
              >
                <ZoomOut size={11} />
              </button>
              <button
                type="button"
                aria-label="Zoom in"
                onClick={() =>
                  commitUnifiedAdjust({ zoom: Math.min(3, Number((adjust.zoom + 0.1).toFixed(2))) })
                }
                className={cn(
                  'p-1 rounded border cursor-pointer',
                  isDark ? 'border-white/10 bg-white/5 hover:bg-white/10' : 'border-slate-200 bg-white hover:bg-slate-100'
                )}
              >
                <ZoomIn size={11} />
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.05}
            value={adjust.zoom}
            onChange={(e) => commitUnifiedAdjust({ zoom: Number(e.target.value) })}
            className="w-full accent-[#009e42]"
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider opacity-80 block">
            Fitting Mode (Default: Scale to Fit)
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => commitUnifiedAdjust({ objectFit: 'contain' })}
              className={cn(
                'py-1.5 px-2 rounded-lg border text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer transition-all',
                adjust.objectFit === 'contain'
                  ? 'border-[#009e42] bg-[#009e42]/15 text-emerald-500'
                  : isDark
                  ? 'border-white/10 bg-white/5 text-slate-300'
                  : 'border-slate-200 bg-white text-slate-700'
              )}
            >
              <Minimize2 size={11} /> Fit (No Crop)
            </button>
            <button
              type="button"
              onClick={() => commitUnifiedAdjust({ objectFit: 'cover' })}
              className={cn(
                'py-1.5 px-2 rounded-lg border text-[10px] font-black uppercase tracking-wider flex items-center justify-center gap-1 cursor-pointer transition-all',
                adjust.objectFit === 'cover'
                  ? 'border-[#009e42] bg-[#009e42]/15 text-emerald-500'
                  : isDark
                  ? 'border-white/10 bg-white/5 text-slate-300'
                  : 'border-slate-200 bg-white text-slate-700'
              )}
            >
              <Maximize2 size={11} /> Fill (Cover)
            </button>
          </div>
        </div>
      </div>

      {/* Position Pan X/Y + Focal X/Y */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[10px]">
        <div>
          <span className="font-bold opacity-75">Pan X ({adjust.panX}%)</span>
          <input
            type="range"
            min={-50}
            max={50}
            step={1}
            value={adjust.panX}
            onChange={(e) => commitUnifiedAdjust({ panX: Number(e.target.value) })}
            className="w-full accent-[#009e42]"
          />
        </div>
        <div>
          <span className="font-bold opacity-75">Pan Y ({adjust.panY}%)</span>
          <input
            type="range"
            min={-50}
            max={50}
            step={1}
            value={adjust.panY}
            onChange={(e) => commitUnifiedAdjust({ panY: Number(e.target.value) })}
            className="w-full accent-[#009e42]"
          />
        </div>
        <div>
          <span className="font-bold opacity-75 flex items-center gap-1">
            <Crosshair size={10} /> Focal X ({Math.round(adjust.focalX)}%)
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={adjust.focalX}
            onChange={(e) => commitUnifiedAdjust({ focalX: Number(e.target.value) })}
            className="w-full accent-[#009e42]"
          />
        </div>
        <div>
          <span className="font-bold opacity-75 flex items-center gap-1">
            <Crosshair size={10} /> Focal Y ({Math.round(adjust.focalY)}%)
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={adjust.focalY}
            onChange={(e) => commitUnifiedAdjust({ focalY: Number(e.target.value) })}
            className="w-full accent-[#009e42]"
          />
        </div>
      </div>

      {/* Optional manual crop bounds */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
        <div>
          <span className="font-bold opacity-75">Crop X ({Math.round(crop.x)}%)</span>
          <input
            type="range"
            min={0}
            max={60}
            value={crop.x}
            onChange={(e) => {
              const nx = Number(e.target.value);
              commitUnifiedAdjust({
                cropRect: {
                  ...crop,
                  x: nx,
                  width: Math.min(crop.width, 100 - nx),
                },
              });
            }}
            className="w-full accent-[#009e42]"
          />
        </div>
        <div>
          <span className="font-bold opacity-75">Crop Y ({Math.round(crop.y)}%)</span>
          <input
            type="range"
            min={0}
            max={60}
            value={crop.y}
            onChange={(e) => {
              const ny = Number(e.target.value);
              commitUnifiedAdjust({
                cropRect: {
                  ...crop,
                  y: ny,
                  height: Math.min(crop.height, 100 - ny),
                },
              });
            }}
            className="w-full accent-[#009e42]"
          />
        </div>
        <div>
          <span className="font-bold opacity-75">Crop W ({Math.round(crop.width)}%)</span>
          <input
            type="range"
            min={20}
            max={100 - crop.x}
            value={crop.width}
            onChange={(e) =>
              commitUnifiedAdjust({
                cropRect: { ...crop, width: Number(e.target.value) },
              })
            }
            className="w-full accent-[#009e42]"
          />
        </div>
        <div>
          <span className="font-bold opacity-75">Crop H ({Math.round(crop.height)}%)</span>
          <input
            type="range"
            min={20}
            max={100 - crop.y}
            value={crop.height}
            onChange={(e) =>
              commitUnifiedAdjust({
                cropRect: { ...crop, height: Number(e.target.value) },
              })
            }
            className="w-full accent-[#009e42]"
          />
        </div>
      </div>
    </div>
  );
}
