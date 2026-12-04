import React, { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Activity, Clock, Bot, ChevronRight, PauseCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { formatCurrency, cn } from '../lib/utils';
import { CandlestickChart, TradingActivity } from './ROIEngineVisuals';
import { DynamicBalance } from './DynamicBalance';
import {
  useLiveRoiCycleState,
  OFFLINE_ROBOT_IMAGE,
} from '../services/roiCycleState';

interface ROIEngineStatsProps {
  investments: any[];
  profile: any;
  user: any;
  variant?: 'dashboard' | 'home';
  isLoaded?: boolean;
}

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

    const operationalSublabel = (() => {
      switch (operationalStatus) {
        case 'syncing':
          return 'Syncing Engine...';
        case 'offline':
          return 'Bot Offline';
        case 'paused':
          return 'Paused by Admin';
        case 'processing':
          return 'Settling Cycle';
        case 'analyzing':
          return 'Scanning Markets';
        case 'active':
        default:
          return 'Executing Trades';
      }
    })();

    const ringRadius = 15;
    const ringCircumference = 2 * Math.PI * ringRadius;
    const ringDashOffset =
      ringCircumference * (1 - Math.min(100, Math.max(0, progress)) / 100);

    return (
      <div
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
          'w-full border rounded-[26px] overflow-hidden flex flex-col p-4 sm:p-5 gap-3.5 relative group transition-all duration-300 cursor-pointer text-left select-none',
          isLight
            ? 'bg-white border-slate-200/80 shadow-[0_12px_36px_rgba(15,23,42,0.06)] hover:border-[#009e42]/40 hover:shadow-[0_16px_44px_rgba(0,158,66,0.10)]'
            : 'bg-[#0B0D13]/92 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.85)] hover:border-[#009e42]/45 backdrop-blur-md'
        )}
      >
        {/* 1. TOP HEADER ROW: Activity Icon + Live Trading (Left) | Dynamic Robot Status Pill (Right) */}
        <div className="flex items-center justify-between gap-2 w-full relative z-10">
          <div className="flex items-center gap-2 min-w-0">
            <Activity
              size={19}
              strokeWidth={2.4}
              className="text-[#009e42] shrink-0"
            />
            <span
              className={cn(
                'text-[15px] sm:text-lg font-bold tracking-tight truncate',
                isLight ? 'text-slate-900' : 'text-white'
              )}
            >
              Live Trading
            </span>
          </div>
          {activeStatusBadge}
        </div>

        {/* 2. RESTORED LIVE TERMINAL: Original AI Trading Robot + Background Candlestick Chart + Continuous Market Feed */}
        <div
          className={cn(
            'relative rounded-2xl border overflow-hidden p-3 sm:p-3.5 min-h-[118px] flex items-center justify-between gap-3 transition-colors',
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
            <CandlestickChart count={26} />
          </div>

          {/* Left: Original AI Trading Robot Showcase */}
          <div className="relative z-10 flex items-center gap-2.5 sm:gap-3 shrink-0">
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
                  'w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-2xl border flex items-center justify-center p-1.5 shadow-md overflow-hidden relative',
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
                  'absolute -top-1 -right-1 w-3 h-3 rounded-full border-2 z-20',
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

            <div className="min-w-0 flex flex-col">
              <span
                data-testid="home-ai-robot-name"
                className={cn(
                  'text-xs sm:text-sm font-black tracking-tight leading-tight',
                  isLight ? 'text-slate-900' : 'text-white'
                )}
              >
                {robotName}
              </span>
              <span
                className={cn(
                  'text-[10px] font-bold uppercase tracking-wider mt-0.5',
                  operationalStatus === 'active'
                    ? 'text-[#009e42]'
                    : operationalStatus === 'paused'
                    ? 'text-amber-500'
                    : isLight
                    ? 'text-slate-500'
                    : 'text-zinc-400'
                )}
              >
                {operationalSublabel}
              </span>
              {progress > 0 && isConfirmedActive && (
                <span
                  className={cn(
                    'text-[10px] font-mono font-semibold tabular-nums mt-1',
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  )}
                >
                  Cycle {progress.toFixed(1)}%
                </span>
              )}
            </div>
          </div>

          {/* Right: Continuous Live Market Executions (respecting marketHolidayService.ts) */}
          <div className="relative z-10 flex-1 min-w-0 max-w-[180px] sm:max-w-[230px]">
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

        {/* 3. BOTTOM STATS SPLIT: Real-Time Earnings (Left) | Time Remaining Ring & Clock (Right) */}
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

          {/* Right: Circular Countdown Ring + Time Remaining */}
          <div
            className={cn(
              'col-span-6 pl-3 border-l flex items-center justify-end sm:justify-start gap-2.5 min-w-0',
              isLight ? 'border-slate-100' : 'border-white/10'
            )}
          >
            <div className="relative w-9 h-9 sm:w-10 sm:h-10 flex items-center justify-center shrink-0">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 36 36">
                <circle
                  cx="18"
                  cy="18"
                  r={ringRadius}
                  fill="none"
                  stroke={isLight ? '#e2e8f0' : 'rgba(255,255,255,0.09)'}
                  strokeWidth="2.5"
                />
                <circle
                  cx="18"
                  cy="18"
                  r={ringRadius}
                  fill="none"
                  stroke="#009e42"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                  className="transition-all duration-500 ease-out"
                />
              </svg>
              <Clock size={14} className="absolute text-[#009e42]" />
            </div>

            <div className="flex flex-col text-left min-w-0">
              <span
                className={cn(
                  'text-[9.5px] sm:text-[10px] font-bold uppercase tracking-wider leading-tight truncate',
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

        {/* 4. FOOTER ROW: Expected Daily Returns + Click affordance to Full Trading Overview */}
        <div
          className={cn(
            'flex items-center justify-between w-full pt-2.5 border-t relative z-10',
            isLight ? 'border-slate-100' : 'border-white/10'
          )}
        >
          <span
            className={cn(
              'text-[10px] sm:text-[11px] font-bold uppercase tracking-wider',
              isLight ? 'text-slate-500' : 'text-zinc-400'
            )}
          >
            Expected Daily Returns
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

        {/* Subtle Cycle Progress Track */}
        <div
          className={cn(
            'h-1.5 rounded-full w-full overflow-hidden relative z-10 -mt-1',
            isLight ? 'bg-slate-100' : 'bg-white/5'
          )}
        >
          <div
            className="h-full bg-gradient-to-r from-[#009e42] to-emerald-400 rounded-full transition-all duration-500 ease-out"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      </div>
    );
  }
);
