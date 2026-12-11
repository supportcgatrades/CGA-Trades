import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { Activity, Clock, Bot, ChevronRight, ChevronUp, ChevronDown, PauseCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatCurrency, cn } from '../lib/utils';
import { CandlestickChart, TradingActivity } from './ROIEngineVisuals';
import { DynamicBalance } from './DynamicBalance';
import {
  useLiveRoiCycleState,
  OFFLINE_ROBOT_IMAGE,
} from '../services/roiCycleState';
import { useMode } from '../contexts/ModeContext';

interface ROIEngineStatsProps {
  investments: any[];
  profile: any;
  user: any;
  variant?: 'dashboard' | 'home';
  isLoaded?: boolean;
}

// Tracks whether the one-time initial auto-swipe cycle (Bot -> Earnings -> Bot)
// has completed for the current login / page load so SPA navigation does not replay it
// until the app is refreshed or the user logs out and signs in again.
const completedHomeAutoSwipeUids = new Set<string>();
let completedHomeAutoSwipeAnon = false;

type AutoSwipeStage = 'idle' | 'showing_earnings' | 'completed';

export const ROIEngineStats = React.memo(
  ({
    investments,
    profile,
    user,
    variant = 'home',
    isLoaded,
  }: ROIEngineStatsProps) => {
    const navigate = useNavigate();

    const [isLight, setIsLight] = useState(() =>
      document.documentElement.classList.contains('light')
    );
    useEffect(() => {
      const observer = new MutationObserver(() => {
        setIsLight(document.documentElement.classList.contains('light'));
      });
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
      return () => observer.disconnect();
    }, []);

    const roiCycle = useLiveRoiCycleState(investments, isLoaded);
    const {
      isConfirmedActive,
      isStatusKnown,
      isPaused,
      operationalStatus,
      yieldSum,
      progress,
      timeLeft,
      liveEarnings,
      robotName,
      aiBadgeLabel,
      activeRobotImage,
    } = roiCycle;

    const { mode, isBeta } = useMode();

    // Responsive viewport check: desktop (>=768px) always renders expanded with zero collapse toggle
    const [isDesktopViewport, setIsDesktopViewport] = useState(() =>
      typeof window !== 'undefined' ? window.innerWidth >= 768 : true
    );
    useEffect(() => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return;
      }
      const mql = window.matchMedia('(min-width: 768px)');
      const handleViewportChange = () => setIsDesktopViewport(mql.matches);
      handleViewportChange();
      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handleViewportChange);
        return () => mql.removeEventListener('change', handleViewportChange);
      }
      mql.addListener(handleViewportChange);
      return () => mql.removeListener(handleViewportChange);
    }, []);

    const currentUid: string | null = user?.uid || null;
    const isAlreadyCompletedForSession = currentUid
      ? completedHomeAutoSwipeUids.has(currentUid)
      : completedHomeAutoSwipeAnon;

    // Collapsible Home Card State (collapsed by default on mobile)
    const [isCollapsed, setIsCollapsed] = useState(true);
    const [collapsedSlide, setCollapsedSlide] = useState<0 | 1>(0);
    const [autoSwipeStage, setAutoSwipeStage] = useState<AutoSwipeStage>(() =>
      isAlreadyCompletedForSession ? 'completed' : 'idle'
    );
    const [isPageVisible, setIsPageVisible] = useState(() =>
      typeof document !== 'undefined' ? document.visibilityState !== 'hidden' : true
    );
    const homeCardRef = useRef<HTMLDivElement | null>(null);
    const prevUidRef = useRef<string | null>(currentUid);
    const prevModeRef = useRef(mode);
    const swipeStartXRef = useRef<number | null>(null);
    const swipeDeltaXRef = useRef<number>(0);

    const effectiveCollapsed =
      variant === 'home' && !isDesktopViewport ? isCollapsed : false;

    const markAutoSwipeCompleted = () => {
      if (currentUid) {
        completedHomeAutoSwipeUids.add(currentUid);
      } else {
        completedHomeAutoSwipeAnon = true;
      }
      setAutoSwipeStage('completed');
    };

    useEffect(() => {
      if (typeof document === 'undefined') return;
      const handleVisibilityChange = () => {
        setIsPageVisible(document.visibilityState !== 'hidden');
      };
      document.addEventListener('visibilitychange', handleVisibilityChange);
      return () =>
        document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, []);

    // Reset auto-swipe cycle only on logout/login user change
    useEffect(() => {
      if (variant !== 'home') return;
      const prevUid = prevUidRef.current;
      prevUidRef.current = currentUid;
      if (prevUid === currentUid) return;

      if (!currentUid) {
        completedHomeAutoSwipeUids.clear();
        completedHomeAutoSwipeAnon = false;
        setCollapsedSlide(0);
        setAutoSwipeStage('idle');
      } else {
        const done = completedHomeAutoSwipeUids.has(currentUid);
        setCollapsedSlide(0);
        setAutoSwipeStage(done ? 'completed' : 'idle');
      }
    }, [currentUid, variant]);

    // Always return to collapsed default on Slide 0 when switching between CGA Beta and CGA Lite
    useEffect(() => {
      if (variant !== 'home') return;
      if (prevModeRef.current === mode) return;
      prevModeRef.current = mode;
      setIsCollapsed(true);
      setCollapsedSlide(0);
    }, [mode, variant]);

    // One-time auto-swipe sequence on login / app refresh:
    // 1) After 5s on AI Bot (0) -> swipe to Real-Time Earnings (1)
    // 2) After 5s on Real-Time Earnings (1) -> swipe back to AI Bot (0) and stay permanently
    useEffect(() => {
      if (
        variant !== 'home' ||
        isDesktopViewport ||
        !effectiveCollapsed ||
        !isPageVisible ||
        autoSwipeStage === 'completed'
      ) {
        return;
      }

      if (autoSwipeStage === 'idle' && collapsedSlide === 0) {
        const toEarningsTimer = window.setTimeout(() => {
          setAutoSwipeStage('showing_earnings');
          setCollapsedSlide(1);
        }, 5000);
        return () => window.clearTimeout(toEarningsTimer);
      }

      if (autoSwipeStage === 'showing_earnings' && collapsedSlide === 1) {
        const backToBotTimer = window.setTimeout(() => {
          if (currentUid) {
            completedHomeAutoSwipeUids.add(currentUid);
          } else {
            completedHomeAutoSwipeAnon = true;
          }
          setAutoSwipeStage('completed');
          setCollapsedSlide(0);
        }, 5000);
        return () => window.clearTimeout(backToBotTimer);
      }
    }, [
      variant,
      isDesktopViewport,
      effectiveCollapsed,
      isPageVisible,
      autoSwipeStage,
      collapsedSlide,
      currentUid,
    ]);

    const handleToggleCollapse = (e: React.MouseEvent | React.KeyboardEvent) => {
      e.stopPropagation();
      if (isDesktopViewport) return;
      markAutoSwipeCompleted();
      setIsCollapsed((prev) => {
        const next = !prev;
        if (next) {
          setCollapsedSlide(0);
        }
        return next;
      });
    };

    const handleSwipeTouchStart = (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      swipeStartXRef.current = e.touches[0].clientX;
      swipeDeltaXRef.current = 0;
    };

    const handleSwipeTouchMove = (e: React.TouchEvent) => {
      if (swipeStartXRef.current === null || e.touches.length !== 1) return;
      swipeDeltaXRef.current = e.touches[0].clientX - swipeStartXRef.current;
    };

    const handleSwipeTouchEnd = () => {
      if (swipeStartXRef.current === null) return;
      const deltaX = swipeDeltaXRef.current;
      swipeStartXRef.current = null;
      swipeDeltaXRef.current = 0;

      if (Math.abs(deltaX) > 36) {
        markAutoSwipeCompleted();
        setCollapsedSlide(deltaX < 0 ? 1 : 0);
      }
    };

    // =========================================================================
    // DASHBOARD VARIANT (Preserved cleanly for Dashboard.tsx)
    // =========================================================================
    if (variant === 'dashboard') {
      if (!isConfirmedActive && !isStatusKnown) {
        return (
          <div
            className={cn(
              'p-10 border rounded-[40px] flex flex-col items-center justify-center text-center space-y-3 min-h-[300px] relative overflow-hidden gpu-accelerate transition-all duration-300',
              isLight
                ? 'bg-white border-slate-200/80 shadow-[0_10px_30px_rgba(0,0,0,0.03),0_0_25px_rgba(255,255,255,0.95)]'
                : 'bg-[#0B0D13]/90 border-white/10'
            )}
          >
            <div className="relative mb-2 overflow-visible">
              <div
                className={cn(
                  'w-16 h-16 rounded-2xl border flex items-center justify-center overflow-hidden shadow-inner transition-colors animate-pulse',
                  isLight
                    ? 'bg-slate-100 border-slate-200'
                    : 'bg-[#11141b]/95 border-white/10'
                )}
              >
                <Bot
                  className={cn(
                    'w-7 h-7',
                    isLight ? 'text-slate-300' : 'text-white/20'
                  )}
                />
              </div>
            </div>
            <div
              className={cn(
                'h-4 w-32 rounded-full animate-pulse',
                isLight ? 'bg-slate-200' : 'bg-white/10'
              )}
            />
            <div
              className={cn(
                'h-2.5 w-44 rounded-full animate-pulse',
                isLight ? 'bg-slate-100' : 'bg-white/5'
              )}
            />
          </div>
        );
      }

      if (!isConfirmedActive) {
        return (
          <div
            className={cn(
              'p-10 border rounded-[40px] flex flex-col items-center justify-center text-center space-y-3 min-h-[300px] relative overflow-visible gpu-accelerate transition-all duration-300',
              isLight
                ? 'bg-white border-slate-200/80 shadow-[0_10px_30px_rgba(0,0,0,0.03),0_0_25px_rgba(255,255,255,0.95)]'
                : 'bg-[#11141b] border-white/5'
            )}
          >
            <div className="relative mb-2 overflow-visible">
              <div
                className={cn(
                  'w-16 h-16 rounded-2xl border flex items-center justify-center overflow-hidden shadow-inner transition-colors',
                  isLight
                    ? 'bg-slate-100 border-slate-200'
                    : 'bg-[#11141b]/95 border-red-500/20 bg-gradient-to-br from-[#1c1212]/95 to-[#11141b]/95'
                )}
              >
                <div className="w-14 h-14 relative flex items-center justify-center scale-[1.9]">
                  <img
                    src={OFFLINE_ROBOT_IMAGE}
                    alt="Premium AI Bot Offline"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    className={cn(
                      'w-full h-full object-contain filter drop-shadow-[0_5px_10px_rgba(0,0,0,0.6)] opacity-20 contrast-75',
                      !isLight && 'brightness-[0.4] grayscale'
                    )}
                  />
                </div>
              </div>
            </div>
            <h3
              className={cn(
                'text-xl font-black uppercase tracking-widest transition-colors',
                isLight ? 'text-slate-800' : 'text-white'
              )}
            >
              No active investment
            </h3>
            <p
              className={cn(
                'text-[10px] font-bold uppercase tracking-widest max-w-[200px] transition-colors',
                isLight ? 'text-slate-400' : 'text-aura-muted'
              )}
            >
              Pulse detected, but no core active.
            </p>
            <p
              className={cn(
                'text-[8px] font-bold tracking-[0.1em] opacity-75 mt-4 border-t pt-3 w-full max-w-[200px] transition-colors',
                isLight
                  ? 'text-slate-400 border-slate-100'
                  : 'text-aura-muted border-white/5'
              )}
            >
              Activate your first investment to start earning
            </p>
          </div>
        );
      }

      return (
        <div
          style={{ willChange: 'transform, opacity' }}
          className={cn(
            'p-10 border rounded-[40px] relative overflow-visible group transition-all duration-300 shadow-[0_20px_50px_rgba(0,0,0,0.9)] backdrop-blur-md',
            isLight
              ? 'bg-white border-slate-200/80 shadow-[0_10px_30px_rgba(0,0,0,0.03),0_0_25px_rgba(255,255,255,0.95)]'
              : 'bg-[#0B0D13]/90 border-white/10 hover:border-[#009e42]/40'
          )}
        >
          <div
            className={cn(
              'h-32 mb-10 relative overflow-visible border-b transition-colors',
              isLight ? 'border-slate-100' : 'border-white/5'
            )}
          >
            <div className="absolute inset-0 flex items-end justify-between px-4 gap-2 opacity-40 lg:opacity-50">
              <CandlestickChart count={30} />
            </div>

            <div className="absolute top-4 left-4 lg:top-4 lg:left-6 flex flex-col items-start translate-y-0">
              <div className="relative group/bot">
                <div
                  className={cn(
                    'w-10 h-10 lg:w-14 lg:h-14 backdrop-blur-sm rounded-xl lg:rounded-2xl border flex items-center justify-center shadow-xl transition-all',
                    isLight
                      ? 'bg-slate-100 border-slate-200 text-emerald-600'
                      : 'bg-[#11141b]/90 border-white/10 text-primary'
                  )}
                >
                  <Bot className="w-5 h-5 lg:w-7 lg:h-7 animate-bounce" />
                </div>
                <div className="absolute -top-1 -right-1 lg:-top-1.5 lg:-right-1.5 w-2.5 h-2.5 lg:w-3.5 lg:h-3.5 bg-emerald-500 rounded-full shadow-[0_0_12px_#10b981] z-50 pointer-events-none">
                  <div className="absolute inset-0 rounded-full bg-emerald-500 animate-ping opacity-75" />
                </div>
              </div>
            </div>

            <div className="absolute top-4 right-4 lg:top-4 lg:right-6">
              <TradingActivity />
            </div>

            <div className="absolute bottom-2 left-4 right-4 flex justify-between">
              <div className="text-[7px] font-mono flex items-center gap-4 uppercase overflow-visible">
                <span
                  className={cn(
                    'animate-pulse transition-colors',
                    progress > 0
                      ? isLight
                        ? 'text-emerald-600 font-bold'
                        : 'text-primary'
                      : isLight
                      ? 'text-slate-300'
                      : 'text-white/20'
                  )}
                >
                  {progress > 0 ? 'WAVE_SYNC: SUBMITTING' : 'STANDBY'}
                </span>
                <span
                  className={cn(
                    'hidden md:inline transition-colors',
                    isLight ? 'text-slate-200' : 'text-white/20'
                  )}
                >
                  |
                </span>
                <span
                  className={cn(
                    'animate-pulse delay-75 hidden md:inline transition-colors',
                    isLight ? 'text-slate-500 font-bold' : 'text-white/40'
                  )}
                >
                  CYCLE: {timeLeft}
                </span>
                <span
                  className={cn(
                    'hidden md:inline transition-colors',
                    isLight ? 'text-slate-200' : 'text-white/20'
                  )}
                >
                  ||
                </span>
                <span
                  className={cn(
                    'animate-pulse delay-150 transition-colors',
                    isLight ? 'text-slate-500 font-bold' : 'text-white/40'
                  )}
                >
                  EST_RETURN: ${yieldSum.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex flex-col md:flex-row md:items-end justify-between gap-8">
            <div className="space-y-6 flex-1 flex flex-col items-center md:items-start text-center md:text-left">
              <h3
                className={cn(
                  'text-xs font-black uppercase tracking-[0.3em] transition-colors',
                  isLight ? 'text-slate-400' : 'text-aura-muted'
                )}
              >
                ROI Performance Matrix
              </h3>
              <div className="flex flex-col items-center md:items-start gap-1 lg:gap-2 w-full pt-16 md:pt-0 overflow-visible">
                <span
                  className={cn(
                    'text-lg lg:text-2xl font-black italic font-serif tracking-tighter transition-colors',
                    isLight ? 'text-slate-400' : 'text-white/40'
                  )}
                >
                  {formatCurrency(yieldSum)} / Day
                </span>

                <div className="flex flex-col items-center md:items-start w-full overflow-visible">
                  <DynamicBalance
                    value={formatCurrency(liveEarnings)}
                    className="text-emerald-500"
                    containerClassName="justify-center md:justify-start"
                    baseSizeMobile="text-3xl"
                    baseSizeDesktop="lg:text-5xl"
                  />
                </div>
              </div>
            </div>
            <div className="text-right space-y-2">
              <p
                className={cn(
                  'text-[10px] font-black uppercase tracking-widest transition-colors',
                  isLight ? 'text-slate-400' : 'text-aura-muted'
                )}
              >
                Time Remaining
              </p>
              <p
                className={cn(
                  'text-3xl font-black italic font-serif font-mono transition-colors',
                  isLight ? 'text-slate-800' : 'text-white'
                )}
              >
                {timeLeft}
              </p>
            </div>
          </div>
        </div>
      );
    }

    // =========================================================================
    // HOME VARIANT (Original AI Robot + Live Candlestick Chart + Live Market Executions)
    // =========================================================================
    const activeStatusBadge = (() => {
      if (operationalStatus === 'syncing') {
        return (
          <div
            className={cn(
              'inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase px-3 py-1 rounded-full border',
              isLight
                ? 'bg-slate-100 border-slate-200 text-slate-500'
                : 'bg-white/5 border-white/10 text-zinc-400'
            )}
          >
            <span className="w-2 h-2 rounded-full bg-slate-400 animate-pulse" />
            <span>SYNCING</span>
          </div>
        );
      }

      if (operationalStatus === 'offline') {
        return (
          <div
            className={cn(
              'inline-flex items-center gap-1.5 text-[10px] font-bold tracking-wider uppercase px-3 py-1 rounded-full border',
              isLight
                ? 'bg-slate-100 border-slate-200 text-slate-600'
                : 'bg-white/5 border-white/10 text-zinc-400'
            )}
          >
            <span className="w-2 h-2 rounded-full bg-slate-400" />
            <span>ENGINE OFFLINE</span>
          </div>
        );
      }

      if (operationalStatus === 'paused') {
        return (
          <div
            className={cn(
              'inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase px-3 py-1 rounded-full border',
              isLight
                ? 'bg-amber-50 border-amber-200 text-amber-700'
                : 'bg-amber-500/12 border-amber-500/30 text-amber-300'
            )}
          >
            <PauseCircle size={12} className="shrink-0" />
            <span>{aiBadgeLabel}</span>
          </div>
        );
      }

      if (operationalStatus === 'processing' || operationalStatus === 'analyzing') {
        return (
          <div
            className={cn(
              'inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase px-3 py-1 rounded-full border shadow-xs',
              isLight
                ? 'text-emerald-800 bg-emerald-50/90 border-emerald-200/80'
                : 'text-emerald-300 bg-emerald-500/12 border-emerald-500/30'
            )}
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-70" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-500" />
            </span>
            <span>{operationalStatus === 'processing' ? 'PROCESSING' : 'ANALYZING'}</span>
          </div>
        );
      }

      return (
        <div
          className={cn(
            'inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase px-3 py-1 rounded-full border shadow-xs',
            isLight
              ? 'text-slate-800 bg-emerald-50/90 border-emerald-200/80'
              : 'text-emerald-300 bg-emerald-500/12 border-emerald-500/30'
          )}
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#009e42] opacity-60" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#009e42]" />
          </span>
          <span>{aiBadgeLabel}</span>
        </div>
      );
    })();

    const clampedProgress = Math.min(
      100,
      Math.max(0, Number.isFinite(progress) ? progress : 0)
    );

    const renderProgressTrack = (compact = false) => (
      <div
        className={cn('relative z-10 w-full', compact ? 'mt-0.5 pb-0' : 'mt-0.5 pb-0.5')}
      >
        <div
          className={cn(
            'h-1.5 rounded-full w-full overflow-visible relative',
            isLight ? 'bg-slate-100' : 'bg-white/5'
          )}
        >
          <div
            className="h-full bg-gradient-to-r from-[#009e42] to-emerald-400 rounded-full transition-all duration-500 ease-out relative"
            style={{ width: `${clampedProgress}%` }}
          >
            {clampedProgress > 0 && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-400 border-[1.5px] shadow-[0_0_8px_rgba(0,158,66,0.75)]',
                  isLight ? 'border-white' : 'border-[#0B0D13]'
                )}
              />
            )}
          </div>
        </div>

        {/* Tip-aligned arrow + percentage indicator directly below the progress bar */}
        <div
          className={cn(
            'relative w-full pointer-events-none select-none',
            compact ? 'h-4 mt-0.5' : 'h-5 mt-1'
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'absolute top-0 w-0 h-0 border-l-[4px] border-r-[4px] border-b-[5px] border-l-transparent border-r-transparent transition-all duration-500 ease-out',
              isLight ? 'border-b-[#009e42]' : 'border-b-emerald-400'
            )}
            style={{
              left: `clamp(4px, ${clampedProgress}%, calc(100% - 4px))`,
              transform: 'translateX(-50%)',
            }}
          />
          <div
            className={cn(
              'absolute transition-all duration-500 ease-out',
              compact ? 'top-[5px]' : 'top-[6px]'
            )}
            style={{
              left: `${clampedProgress}%`,
              transform: `translateX(-${clampedProgress}%)`,
            }}
          >
            <span
              data-testid="roi-progress-tip-label"
              className={cn(
                'block text-[10.5px] font-mono font-black tabular-nums leading-none whitespace-nowrap',
                isLight ? 'text-[#008a39]' : 'text-emerald-300'
              )}
            >
              {clampedProgress.toFixed(1)}%
            </span>
          </div>
        </div>
      </div>
    );

    const renderLiveTerminalBox = (compact = false) => (
      <div
        className={cn(
          'relative rounded-2xl border overflow-hidden flex items-center justify-between gap-2.5 sm:gap-3.5 transition-colors',
          compact ? 'p-2' : 'p-2.5 sm:p-3.5 min-h-[104px] sm:min-h-[118px]',
          isLight
            ? 'bg-slate-50/75 border-slate-200/75'
            : 'bg-[#090c12]/90 border-white/10'
        )}
      >
        {/* Ambient Background Live Candlesticks */}
        <div
          aria-hidden="true"
          className={cn(
            'absolute inset-0 px-2 pt-3 pointer-events-none transition-opacity duration-500',
            isConfirmedActive && !isPaused
              ? isLight
                ? 'opacity-30'
                : 'opacity-45'
              : 'opacity-15'
          )}
        >
          <CandlestickChart count={compact ? 20 : 26} />
        </div>

        {/* Left: Original AI Trading Robot Showcase */}
        <div className="relative z-10 flex flex-col items-center sm:flex-row sm:items-center gap-1 sm:gap-2.5 shrink-0">
          <div className="relative">
            <motion.div
              animate={
                isConfirmedActive && !isPaused
                  ? { y: [0, -3, 0] }
                  : { y: 0 }
              }
              transition={{
                duration: 2.6,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              className={cn(
                compact
                  ? 'w-11 h-11 sm:w-14 sm:h-14 rounded-xl border flex items-center justify-center p-1 shadow-md overflow-hidden relative'
                  : 'w-12 h-12 sm:w-[68px] sm:h-[72px] rounded-xl sm:rounded-2xl border flex items-center justify-center p-1 sm:p-1.5 shadow-md overflow-hidden relative',
                isConfirmedActive && !isPaused
                  ? isLight
                    ? 'bg-white border-emerald-200/90 shadow-[0_8px_20px_rgba(0,158,66,0.14)]'
                    : 'bg-[#111622] border-emerald-500/35 shadow-[0_8px_22px_rgba(0,158,66,0.22)]'
                  : isLight
                  ? 'bg-slate-100 border-slate-200'
                  : 'bg-[#11141b] border-white/10'
              )}
            >
              <img
                src={activeRobotImage}
                alt={robotName}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                data-testid="home-ai-robot-image"
                className={cn(
                  'w-full h-full object-contain transition-all duration-300',
                  isConfirmedActive && !isPaused
                    ? 'drop-shadow-[0_6px_12px_rgba(0,158,66,0.25)] scale-105'
                    : 'opacity-40 grayscale'
                )}
              />
            </motion.div>

            {/* Corner Telemetry Pulse Dot */}
            <div
              className={cn(
                'absolute -top-1 -right-1 w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-full border-2 z-20',
                isLight ? 'border-white' : 'border-[#0B0D13]',
                operationalStatus === 'active'
                  ? 'bg-[#009e42] shadow-[0_0_10px_#009e42]'
                  : operationalStatus === 'paused' ||
                    operationalStatus === 'processing' ||
                    operationalStatus === 'analyzing'
                  ? 'bg-amber-500'
                  : 'bg-slate-400'
              )}
            >
              {isConfirmedActive && !isPaused && (
                <span className="absolute inset-0 rounded-full bg-[#009e42] animate-ping opacity-75" />
              )}
            </div>
          </div>

          <span
            data-testid="home-ai-robot-name"
            className={cn(
              'text-[10.5px] sm:text-sm font-black tracking-tight leading-tight text-center sm:text-left whitespace-nowrap',
              isLight ? 'text-slate-900' : 'text-white'
            )}
          >
            {robotName}
          </span>
        </div>

        {/* Right: Continuous Live Market Executions */}
        <div className="relative z-10 flex-1 min-w-0 sm:max-w-[260px]">
          {operationalStatus === 'syncing' ? (
            <div className="space-y-1.5">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className={cn(
                    'h-6 w-full rounded-xl animate-pulse',
                    isLight ? 'bg-slate-200/70' : 'bg-white/5'
                  )}
                />
              ))}
            </div>
          ) : !isConfirmedActive ? (
            <div
              className={cn(
                'p-2.5 rounded-xl border text-right',
                isLight
                  ? 'bg-white/85 border-slate-200 text-slate-600'
                  : 'bg-[#0d1017]/85 border-white/10 text-zinc-400'
              )}
            >
              <p
                className={cn(
                  'text-[11px] font-bold leading-tight',
                  isLight ? 'text-slate-800' : 'text-white/85'
                )}
              >
                No Active Node
              </p>
              <p className="text-[10px] leading-snug mt-0.5">
                Activate an investment to launch live bot executions
              </p>
            </div>
          ) : isPaused ? (
            <div
              className={cn(
                'p-2.5 rounded-xl border text-right',
                isLight
                  ? 'bg-amber-50/90 border-amber-200 text-amber-800'
                  : 'bg-amber-500/10 border-amber-500/25 text-amber-200'
              )}
            >
              <p className="text-[11px] font-bold leading-tight">
                Execution Paused
              </p>
              <p className="text-[10px] leading-snug mt-0.5 opacity-85">
                Yield accrual suspended for this account
              </p>
            </div>
          ) : (
            <TradingActivity variant="home" />
          )}
        </div>
      </div>
    );

    return (
      <div
        className="w-full"
        data-testid="home-live-trading-wrapper"
      >
        <div
          ref={homeCardRef}
          role="button"
          tabIndex={0}
          onClick={() => navigate('/trading-overview')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              navigate('/trading-overview');
            }
          }}
          aria-label="Open full Trading Overview"
          data-testid="home-live-trading-card"
          className={cn(
            'w-full border rounded-[24px] sm:rounded-[26px] overflow-hidden flex flex-col relative group transition-all duration-300 cursor-pointer text-left select-none',
            effectiveCollapsed
              ? 'px-3 pt-2.5 pb-1.5 sm:p-4 gap-1.5'
              : 'p-3.5 sm:p-5 gap-3 sm:gap-3.5',
            isLight
              ? 'bg-white border-slate-200/80 shadow-[0_12px_36px_rgba(15,23,42,0.06)] hover:border-[#009e42]/40 hover:shadow-[0_16px_44px_rgba(0,158,66,0.10)]'
              : 'bg-[#0B0D13]/92 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.85)] hover:border-[#009e42]/45 backdrop-blur-md'
          )}
        >
          {/* 1. TOP HEADER ROW: Activity Icon + Live Trading (Left) | Dynamic Robot Status (Right) */}
          <div className="flex items-start justify-between gap-2 w-full relative z-10">
            <div className="flex items-start gap-2 min-w-0">
              <Activity
                size={18}
                strokeWidth={2.4}
                className="text-[#009e42] shrink-0 mt-0.5"
              />
              <div className="flex flex-col min-w-0">
                <span
                  className={cn(
                    'text-[15px] sm:text-lg font-bold tracking-tight truncate leading-tight',
                    isLight ? 'text-slate-900' : 'text-white'
                  )}
                >
                  Live Trading
                </span>
                {isBeta && (
                  <p
                    data-testid="home-trading-overview-subtitle"
                    className={cn(
                      'text-[10px] sm:text-[11px] font-medium leading-tight truncate mt-0.5',
                      isLight ? 'text-slate-500' : 'text-zinc-400'
                    )}
                  >
                    Here is your trading overview for today
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {activeStatusBadge}
            </div>
          </div>

          {!effectiveCollapsed ? (
            <>
              {/* 2. RESTORED LIVE TERMINAL: Original AI Trading Robot + Background Candlestick Chart + Continuous Market Feed */}
              {renderLiveTerminalBox(false)}

              {/* 3. BOTTOM STATS SPLIT: Real-Time Earnings (Left) | Time Remaining (Right) */}
              <div
                className={cn(
                  'grid grid-cols-12 items-center pt-2.5 border-t relative z-10',
                  isLight ? 'border-slate-100' : 'border-white/10'
                )}
              >
                {/* Left: Real-Time Earnings */}
                <div className="col-span-6 pr-2 min-w-0">
                  <span
                    className={cn(
                      'text-[10px] font-bold uppercase tracking-wider block',
                      isLight ? 'text-slate-500' : 'text-zinc-400'
                    )}
                  >
                    Real-Time Earnings
                  </span>
                  <DynamicBalance
                    value={formatCurrency(liveEarnings)}
                    className="text-left font-black font-sans tracking-tight text-[#009e42] tabular-nums"
                    containerClassName="justify-start mt-0.5"
                    baseSizeMobile="text-xl"
                    baseSizeDesktop="lg:text-2xl"
                  />
                </div>

                {/* Right: Clean Clock Icon + Time Remaining */}
                <div
                  className={cn(
                    'col-span-6 pl-3 border-l flex items-center justify-end sm:justify-start gap-2.5 min-w-0',
                    isLight ? 'border-slate-100' : 'border-white/10'
                  )}
                >
                  <div
                    className={cn(
                      'w-8 h-8 sm:w-9 sm:h-9 rounded-xl border flex items-center justify-center shrink-0',
                      isLight
                        ? 'bg-emerald-50/80 border-emerald-200/80'
                        : 'bg-emerald-500/10 border-emerald-500/25'
                    )}
                  >
                    <Clock size={15} className="text-[#009e42]" />
                  </div>

                  <div className="flex flex-col text-left min-w-0">
                    <span
                      className={cn(
                        'text-[10.5px] sm:text-[11px] font-semibold tracking-normal leading-tight truncate',
                        isLight ? 'text-slate-500' : 'text-zinc-400'
                      )}
                    >
                      Time Remaining
                    </span>
                    <span
                      className={cn(
                        'text-sm sm:text-base font-black font-mono tabular-nums mt-0.5 tracking-tight',
                        isLight ? 'text-slate-900' : 'text-white'
                      )}
                    >
                      {timeLeft}
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. FOOTER ROW: Expected Daily Return + Click affordance to Full Trading Overview */}
              <div
                className={cn(
                  'flex items-center justify-between w-full pt-2.5 border-t relative z-10',
                  isLight ? 'border-slate-100' : 'border-white/10'
                )}
              >
                <span
                  className={cn(
                    'text-[10.5px] sm:text-[11px] font-semibold tracking-normal',
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  )}
                >
                  Expected Daily Return
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm sm:text-base font-black font-mono tabular-nums text-[#009e42]">
                    {formatCurrency(yieldSum)}
                  </span>
                  <ChevronRight
                    size={14}
                    className={cn(
                      'transition-transform group-hover:translate-x-0.5',
                      isLight ? 'text-slate-400' : 'text-zinc-500'
                    )}
                  />
                </div>
              </div>

              {/* Cycle Progress Track with Plain Endpoint Percentage Indicator */}
              {renderProgressTrack(false)}
            </>
          ) : (
            /* COLLAPSED VIEW: Compact 2-section Horizontally Swipeable Card */
            <div
              data-testid="trading-card-collapsed-view"
              className="w-full relative z-10 space-y-1.5"
              onTouchStart={handleSwipeTouchStart}
              onTouchMove={handleSwipeTouchMove}
              onTouchEnd={handleSwipeTouchEnd}
            >
              <div className="overflow-hidden w-full">
                <div
                  className="flex items-stretch transition-transform duration-300 ease-out"
                  style={{ transform: `translateX(-${collapsedSlide * 100}%)` }}
                >
                  {/* SLIDE 0: AI Trading Robot + Live Trading Executions */}
                  <div className="w-full shrink-0" data-testid="collapsed-slide-bot">
                    {renderLiveTerminalBox(true)}
                  </div>

                  {/* SLIDE 1: Real-Time Earnings, Countdown Timer & Cycle Progress */}
                  <div
                    className={cn(
                      'w-full shrink-0 rounded-2xl border p-2 sm:p-2.5 flex flex-col justify-between gap-1.5',
                      isLight
                        ? 'bg-slate-50/75 border-slate-200/75'
                        : 'bg-[#090c12]/90 border-white/10'
                    )}
                    data-testid="collapsed-slide-earnings"
                  >
                    <div className="grid grid-cols-12 items-center gap-2">
                      <div className="col-span-6 min-w-0">
                        <span
                          className={cn(
                            'text-[9.5px] font-bold uppercase tracking-wider block leading-tight',
                            isLight ? 'text-slate-500' : 'text-zinc-400'
                          )}
                        >
                          Real-Time Earnings
                        </span>
                        <DynamicBalance
                          value={formatCurrency(liveEarnings)}
                          className="text-left font-black font-sans tracking-tight text-[#009e42] tabular-nums"
                          containerClassName="justify-start mt-0.5"
                          baseSizeMobile="text-lg"
                          baseSizeDesktop="lg:text-xl"
                        />
                      </div>

                      <div
                        className={cn(
                          'col-span-6 pl-2.5 border-l flex items-center justify-end sm:justify-start gap-2 min-w-0',
                          isLight ? 'border-slate-200/80' : 'border-white/10'
                        )}
                      >
                        <div
                          className={cn(
                            'w-7 h-7 rounded-lg border flex items-center justify-center shrink-0',
                            isLight
                              ? 'bg-emerald-50/80 border-emerald-200/80'
                              : 'bg-emerald-500/10 border-emerald-500/25'
                          )}
                        >
                          <Clock size={13} className="text-[#009e42]" />
                        </div>
                        <div className="flex flex-col text-left min-w-0">
                          <span
                            className={cn(
                              'text-[10px] font-semibold leading-tight truncate',
                              isLight ? 'text-slate-500' : 'text-zinc-400'
                            )}
                          >
                            Time Remaining
                          </span>
                          <span
                            className={cn(
                              'text-xs sm:text-sm font-black font-mono tabular-nums tracking-tight',
                              isLight ? 'text-slate-900' : 'text-white'
                            )}
                          >
                            {timeLeft}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div
                      className={cn(
                        'flex items-center justify-between w-full pt-1 border-t',
                        isLight ? 'border-slate-200/70' : 'border-white/10'
                      )}
                    >
                      <span
                        className={cn(
                          'text-[10px] font-semibold tracking-normal',
                          isLight ? 'text-slate-500' : 'text-zinc-400'
                        )}
                      >
                        Expected Daily Return
                      </span>
                      <span className="text-xs sm:text-sm font-black font-mono tabular-nums text-[#009e42]">
                        {formatCurrency(yieldSum)}
                      </span>
                    </div>

                    {renderProgressTrack(true)}
                  </div>
                </div>
              </div>

              {/* Compact Bottom Row: Swipe Indicator Dots (Left) + Inline Expand Handle (Center) */}
              <div
                className="grid grid-cols-3 items-center pt-0.5"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-1.5 justify-self-start">
                  <button
                    type="button"
                    aria-label="Show AI Bot and live trades"
                    onClick={() => {
                      markAutoSwipeCompleted();
                      setCollapsedSlide(0);
                    }}
                    className={cn(
                      'h-1.5 rounded-full transition-all cursor-pointer',
                      collapsedSlide === 0
                        ? 'w-5 bg-[#009e42]'
                        : isLight
                        ? 'w-1.5 bg-slate-300 hover:bg-slate-400'
                        : 'w-1.5 bg-white/25 hover:bg-white/40'
                    )}
                  />
                  <button
                    type="button"
                    aria-label="Show earnings and cycle countdown"
                    onClick={() => {
                      markAutoSwipeCompleted();
                      setCollapsedSlide(1);
                    }}
                    className={cn(
                      'h-1.5 rounded-full transition-all cursor-pointer',
                      collapsedSlide === 1
                        ? 'w-5 bg-[#009e42]'
                        : isLight
                        ? 'w-1.5 bg-slate-300 hover:bg-slate-400'
                        : 'w-1.5 bg-white/25 hover:bg-white/40'
                    )}
                  />
                </div>
                <div className="flex justify-center justify-self-center">
                  <button
                    type="button"
                    aria-expanded={false}
                    aria-label="Expand Live Trading card"
                    data-testid="trading-card-collapse-toggle"
                    onClick={handleToggleCollapse}
                    title="Expand card"
                    className={cn(
                      'group/handle inline-flex flex-col items-center justify-center gap-0.5 px-5 py-0.5 min-h-[20px] rounded-full cursor-pointer transition-colors focus:outline-none touch-manipulation',
                      isLight ? 'hover:bg-slate-100/80 active:bg-slate-200/70' : 'hover:bg-white/[0.04] active:bg-white/[0.08]'
                    )}
                  >
                    <span
                      className={cn(
                        'w-9 h-[3.5px] rounded-full transition-all duration-200',
                        isLight
                          ? 'bg-slate-300 group-hover/handle:bg-[#009e42] group-hover/handle:w-11'
                          : 'bg-white/25 group-hover/handle:bg-[#009e42] group-hover/handle:w-11'
                      )}
                    />
                    <ChevronDown
                      size={10}
                      strokeWidth={2.5}
                      className={cn(
                        'transition-colors -mt-0.5',
                        isLight
                          ? 'text-slate-400 group-hover/handle:text-[#009e42]'
                          : 'text-zinc-500 group-hover/handle:text-emerald-400'
                      )}
                    />
                  </button>
                </div>
                <div aria-hidden="true" />
              </div>
            </div>
          )}

          {/* Bottom-Center Horizontal Dash Collapse Control when Expanded on Mobile */}
          {!isDesktopViewport && !effectiveCollapsed && (
            <div className="flex justify-center pt-0 -mb-1.5 relative z-10">
              <button
                type="button"
                aria-expanded={true}
                aria-label="Collapse Live Trading card"
                data-testid="trading-card-collapse-toggle"
                onClick={handleToggleCollapse}
                title="Collapse card"
                className={cn(
                  'group/handle inline-flex flex-col items-center justify-center gap-0.5 px-6 py-1 min-h-[22px] rounded-full cursor-pointer transition-colors focus:outline-none touch-manipulation',
                  isLight ? 'hover:bg-slate-100/80 active:bg-slate-200/70' : 'hover:bg-white/[0.04] active:bg-white/[0.08]'
                )}
              >
                <span
                  className={cn(
                    'w-9 h-[3.5px] rounded-full transition-all duration-200',
                    isLight
                      ? 'bg-slate-300 group-hover/handle:bg-[#009e42] group-hover/handle:w-11'
                      : 'bg-white/25 group-hover/handle:bg-[#009e42] group-hover/handle:w-11'
                  )}
                />
                <ChevronUp
                  size={10}
                  strokeWidth={2.5}
                  className={cn(
                    'transition-colors -mt-0.5',
                    isLight
                      ? 'text-slate-400 group-hover/handle:text-[#009e42]'
                      : 'text-zinc-500 group-hover/handle:text-emerald-400'
                  )}
                />
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
);
