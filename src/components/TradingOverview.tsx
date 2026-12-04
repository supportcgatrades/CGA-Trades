import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Filter,
  Layers,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { cn, formatCurrency } from '../lib/utils';
import { useLiveRoiCycleState } from '../services/roiCycleState';
import {
  useRealPnlChartSeries,
  useTradingOverviewData,
} from '../services/tradingOverviewService';
import {
  computeDailySummary,
  DatePresetFilter,
  filterTradeRecords,
  getLocalDateKey,
  NormalizedTradeRecord,
  NormalizedTradeStatus,
  OutcomeFilter,
  SideFilter,
  StatusFilter,
} from '../services/tradingOverviewUtils';

const PAGE_SIZE = 20;

export default function TradingOverview() {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark';

  const tradingData = useTradingOverviewData();
  const roiCycle = useLiveRoiCycleState(
    tradingData.investments,
    !tradingData.loading
  );

  // Filter states
  const [datePreset, setDatePreset] = useState<DatePresetFilter>('all');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [selectedDailyDate, setSelectedDailyDate] = useState<string>(() =>
    getLocalDateKey(new Date())
  );
  const [isDailyFocusEnabled, setIsDailyFocusEnabled] = useState(false);

  const [sideFilter, setSideFilter] = useState<SideFilter>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [selectedTrade, setSelectedTrade] =
    useState<NormalizedTradeRecord | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // Reset pagination whenever filters change
  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [
    datePreset,
    customStartDate,
    customEndDate,
    selectedDailyDate,
    isDailyFocusEnabled,
    sideFilter,
    outcomeFilter,
    statusFilter,
    searchTerm,
  ]);

  const pnlSeries = useRealPnlChartSeries(
    tradingData.records,
    roiCycle.isConfirmedActive ? roiCycle.liveEarnings : 0,
    true
  );

  const latestPnlPoint =
    pnlSeries.length > 0 ? pnlSeries[pnlSeries.length - 1].cumulativePnl : 0;
  const chartIsNegative = latestPnlPoint < 0;

  // Compute distinct active dates present in trade history for fast daily jump chips
  const activeDates = useMemo(() => {
    const set = new Set<string>();
    const todayKey = getLocalDateKey(new Date());
    set.add(todayKey);
    for (const r of tradingData.records) {
      const k = getLocalDateKey(r.createdAt);
      if (k) set.add(k);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a)).slice(0, 14);
  }, [tradingData.records]);

  const dailySummary = useMemo(
    () => computeDailySummary(tradingData.records, selectedDailyDate),
    [tradingData.records, selectedDailyDate]
  );

  const filteredTrades = useMemo(
    () =>
      filterTradeRecords(tradingData.records, {
        datePreset,
        customStartDate,
        customEndDate,
        specificDay: isDailyFocusEnabled ? selectedDailyDate : undefined,
        side: sideFilter,
        outcome: outcomeFilter,
        status: statusFilter,
        search: searchTerm,
      }),
    [
      tradingData.records,
      datePreset,
      customStartDate,
      customEndDate,
      isDailyFocusEnabled,
      selectedDailyDate,
      sideFilter,
      outcomeFilter,
      statusFilter,
      searchTerm,
    ]
  );

  const paginatedTrades = useMemo(
    () => filteredTrades.slice(0, visibleLimit),
    [filteredTrades, visibleLimit]
  );

  const totalAssets = Number(profile?.total_invested || 0);
  const fundingBalance = Number(profile?.funding_balance || 0);
  const availableBalance = Number(profile?.available_balance || 0);

  const renderStatusPill = (status: NormalizedTradeStatus, rawStatus: string) => {
    const label = rawStatus ? rawStatus.replace(/_/g, ' ').toUpperCase() : status.toUpperCase();
    const styles: Record<NormalizedTradeStatus, string> = {
      completed: isDark
        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
        : 'bg-emerald-50 text-[#009e42] border-emerald-200',
      open: isDark
        ? 'bg-sky-500/15 text-sky-400 border-sky-500/30'
        : 'bg-sky-50 text-sky-700 border-sky-200',
      pending: isDark
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
        : 'bg-amber-50 text-amber-700 border-amber-200',
      cancelled: isDark
        ? 'bg-white/10 text-zinc-400 border-white/15'
        : 'bg-slate-100 text-slate-600 border-slate-200',
      failed: isDark
        ? 'bg-red-500/15 text-red-400 border-red-500/30'
        : 'bg-red-50 text-red-600 border-red-200',
    };

    return (
      <span
        className={cn(
          'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap',
          styles[status]
        )}
      >
        {status === 'completed' && <CheckCircle2 size={10} />}
        {status === 'open' && <Activity size={10} />}
        {status === 'pending' && <Clock size={10} />}
        {status === 'cancelled' && <XCircle size={10} />}
        {status === 'failed' && <AlertCircle size={10} />}
        <span>{label}</span>
      </span>
    );
  };

  const renderSideTag = (side: NormalizedTradeRecord['side']) => {
    if (side === 'buy') {
      return (
        <span
          className={cn(
            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
            isDark
              ? 'bg-emerald-500/20 text-emerald-400'
              : 'bg-emerald-100 text-[#009e42]'
          )}
        >
          BUY
        </span>
      );
    }
    if (side === 'sell') {
      return (
        <span
          className={cn(
            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
            isDark ? 'bg-red-500/20 text-red-400' : 'bg-red-100 text-red-600'
          )}
        >
          SELL
        </span>
      );
    }
    if (side === 'roi') {
      return (
        <span
          className={cn(
            'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
            isDark
              ? 'bg-emerald-500/15 text-emerald-300'
              : 'bg-emerald-50 text-[#009e42] border border-emerald-200'
          )}
        >
          ROI
        </span>
      );
    }
    return (
      <span
        className={cn(
          'px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider',
          isDark
            ? 'bg-indigo-500/20 text-indigo-300'
            : 'bg-indigo-50 text-indigo-700'
        )}
      >
        NODE
      </span>
    );
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-4 lg:px-0 pb-16 space-y-6">
      {/* Mobile Header with Back Control */}
      <div className="flex lg:hidden items-center justify-between pt-2 pb-1">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className={cn(
            'inline-flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-bold transition-colors cursor-pointer min-h-[44px]',
            isDark
              ? 'bg-white/5 border-white/10 text-white hover:bg-white/10'
              : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50 shadow-sm'
          )}
        >
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/markets/portfolio')}
            className={cn(
              'px-3 py-2 rounded-xl border text-[11px] font-bold uppercase tracking-wider cursor-pointer min-h-[44px]',
              isDark
                ? 'bg-white/5 border-white/10 text-white/80 hover:text-white'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            )}
          >
            Portfolio
          </button>
          <button
            type="button"
            onClick={() => navigate('/markets/orders')}
            className="px-3 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b84d] text-[#ffffff] text-[11px] font-black uppercase tracking-wider cursor-pointer min-h-[44px]"
          >
            Orders
          </button>
        </div>
      </div>

      {/* Page Hero Header */}
      <div
        className={cn(
          'rounded-[28px] border p-5 sm:p-7 relative overflow-hidden transition-colors',
          isDark
            ? 'bg-[#0B0D13]/95 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.65)]'
            : 'bg-white border-slate-200/90 shadow-[0_12px_36px_rgba(15,23,42,0.05)]'
        )}
      >
        <div
          className="absolute -top-24 -right-24 w-72 h-72 rounded-full pointer-events-none blur-3xl opacity-20"
          style={{ background: '#009e42' }}
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#009e42]/10 border border-[#009e42]/25 flex items-center justify-center text-[#009e42]">
                <Activity size={18} />
              </div>
              <h1
                className={cn(
                  'text-2xl sm:text-3xl font-black tracking-tight',
                  isDark ? 'text-white' : 'text-slate-900'
                )}
              >
                Trading Overview
              </h1>

              {/* Live Engine Status Pill */}
              {roiCycle.isConfirmedActive ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border',
                    isDark
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : 'bg-emerald-50 text-[#009e42] border-emerald-200'
                  )}
                >
                  <span className="w-2 h-2 rounded-full bg-[#009e42] animate-pulse" />
                  {roiCycle.aiBadgeLabel}
                </span>
              ) : roiCycle.isStatusKnown ? (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border',
                    isDark
                      ? 'bg-white/5 text-zinc-400 border-white/15'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  )}
                >
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  Engine Offline
                </span>
              ) : (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border',
                    isDark
                      ? 'bg-white/5 text-zinc-400 border-white/10'
                      : 'bg-slate-100 text-slate-500 border-slate-200'
                  )}
                >
                  Syncing Status...
                </span>
              )}
            </div>

            <p
              className={cn(
                'text-xs sm:text-sm max-w-2xl',
                isDark ? 'text-zinc-400' : 'text-slate-600'
              )}
            >
              Real-time account balances, cycle accrual telemetry, cumulative P&L
              curve, open positions, and complete auditable execution history.
            </p>
          </div>

          {/* Desktop Action Shortcuts */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/markets/portfolio')}
              className={cn(
                'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border text-xs font-bold uppercase tracking-wider transition-all cursor-pointer',
                isDark
                  ? 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                  : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
              )}
            >
              <span>Holdings</span>
              <ExternalLink size={13} />
            </button>
            <button
              type="button"
              onClick={() => navigate('/markets/stocks')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#009e42] hover:bg-[#02b84d] text-[#ffffff] text-xs font-black uppercase tracking-wider shadow-md shadow-[#009e42]/20 transition-all cursor-pointer"
            >
              <span>Trade Markets</span>
              <ArrowUpRight size={14} />
            </button>
          </div>
        </div>

        {/* Listener warning banner if any Firestore read failed gracefully */}
        {tradingData.errors.length > 0 && (
          <div
            className={cn(
              'mt-4 px-4 py-2.5 rounded-xl border text-xs flex items-center gap-2',
              isDark
                ? 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            )}
          >
            <AlertCircle size={15} className="shrink-0" />
            <span>
              Partial data sync notice: some historical records could not be
              refreshed ({tradingData.errors[0]}).
            </span>
          </div>
        )}
      </div>

      {/* 4.1 ACCOUNT SUMMARY KPI GRID */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        {/* Total Assets */}
        <div
          className={cn(
            'p-4 sm:p-5 rounded-2xl border space-y-1.5',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            Total Assets
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#009e42]">
            {formatCurrency(totalAssets)}
          </p>
          <span
            className={cn(
              'text-[11px] block',
              isDark ? 'text-zinc-500' : 'text-slate-500'
            )}
          >
            Active capital base
          </span>
        </div>

        {/* Funding Balance */}
        <div
          className={cn(
            'p-4 sm:p-5 rounded-2xl border space-y-1.5',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            Funding Balance
          </span>
          <p
            className={cn(
              'text-xl sm:text-2xl font-black font-mono tabular-nums',
              isDark ? 'text-white' : 'text-slate-900'
            )}
          >
            {formatCurrency(fundingBalance)}
          </p>
          <span
            className={cn(
              'text-[11px] block',
              isDark ? 'text-zinc-500' : 'text-slate-500'
            )}
          >
            Ready for allocation
          </span>
        </div>

        {/* Available Balance */}
        <div
          className={cn(
            'p-4 sm:p-5 rounded-2xl border space-y-1.5',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            Available Balance
          </span>
          <p
            className={cn(
              'text-xl sm:text-2xl font-black font-mono tabular-nums',
              isDark ? 'text-white' : 'text-slate-900'
            )}
          >
            {formatCurrency(availableBalance)}
          </p>
          <span
            className={cn(
              'text-[11px] block',
              isDark ? 'text-zinc-500' : 'text-slate-500'
            )}
          >
            Liquid / withdrawable
          </span>
        </div>

        {/* Real-Time Earnings */}
        <div
          className={cn(
            'p-4 sm:p-5 rounded-2xl border space-y-1.5',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            Real-Time Earnings
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#009e42]">
            {formatCurrency(roiCycle.liveEarnings)}
          </p>
          <span
            className={cn(
              'text-[11px] font-mono tabular-nums block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            {roiCycle.isConfirmedActive
              ? `${roiCycle.progress.toFixed(1)}% · ${roiCycle.timeLeft}`
              : 'Cycle standby'}
          </span>
        </div>

        {/* Realized P&L */}
        <div
          className={cn(
            'p-4 sm:p-5 rounded-2xl border space-y-1.5',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            Realized P&L
          </span>
          <p
            className={cn(
              'text-xl sm:text-2xl font-black font-mono tabular-nums',
              tradingData.realizedPnl >= 0 ? 'text-[#009e42]' : 'text-red-500'
            )}
          >
            {tradingData.realizedPnl >= 0 ? '+' : ''}
            {formatCurrency(tradingData.realizedPnl)}
          </p>
          <span
            className={cn(
              'text-[11px] block',
              isDark ? 'text-zinc-500' : 'text-slate-500'
            )}
          >
            Settled closed trades & ROI
          </span>
        </div>

        {/* Expected Daily Returns / Unrealized P&L */}
        <div
          className={cn(
            'p-4 sm:p-5 rounded-2xl border space-y-1.5',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <span
            className={cn(
              'text-[10px] font-black uppercase tracking-wider block',
              isDark ? 'text-zinc-400' : 'text-slate-500'
            )}
          >
            Expected Daily ROI
          </span>
          <p className="text-xl sm:text-2xl font-black font-mono tabular-nums text-[#009e42]">
            {formatCurrency(roiCycle.yieldSum)}
          </p>
          <span
            className={cn(
              'text-[11px] font-mono tabular-nums block',
              tradingData.unrealizedPnl >= 0
                ? isDark
                  ? 'text-emerald-400'
                  : 'text-[#009e42]'
                : 'text-red-500'
            )}
          >
            Unrealized: {tradingData.unrealizedPnl >= 0 ? '+' : ''}
            {formatCurrency(tradingData.unrealizedPnl)}
          </span>
        </div>
      </div>

      {/* CUMULATIVE P&L CHART + OPEN POSITIONS BENTO ROW */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Real P&L Progression Chart (7 cols) */}
        <div
          className={cn(
            'lg:col-span-7 p-5 sm:p-6 rounded-[28px] border flex flex-col justify-between gap-4',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                className={cn(
                  'text-base sm:text-lg font-black tracking-tight',
                  isDark ? 'text-white' : 'text-slate-900'
                )}
              >
                Cumulative Trading P&L Curve
              </h2>
              <p
                className={cn(
                  'text-xs',
                  isDark ? 'text-zinc-400' : 'text-slate-500'
                )}
              >
                Derived strictly from recorded ROI settlements, closed order P&L,
                and active cycle accrual
              </p>
            </div>
            <div className="text-right">
              <span
                className={cn(
                  'text-xs uppercase font-bold tracking-wider block',
                  isDark ? 'text-zinc-400' : 'text-slate-500'
                )}
              >
                Net Curve Value
              </span>
              <span
                className={cn(
                  'text-lg font-black font-mono tabular-nums',
                  chartIsNegative ? 'text-red-500' : 'text-[#009e42]'
                )}
              >
                {latestPnlPoint >= 0 ? '+' : ''}
                {formatCurrency(latestPnlPoint)}
              </span>
            </div>
          </div>

          <div className="h-[240px] w-full">
            {pnlSeries.length >= 2 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={pnlSeries}
                  margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="tradingPnlGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="5%"
                        stopColor={chartIsNegative ? '#ef4444' : '#009e42'}
                        stopOpacity={0.3}
                      />
                      <stop
                        offset="95%"
                        stopColor={chartIsNegative ? '#ef4444' : '#009e42'}
                        stopOpacity={0.0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={
                      isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)'
                    }
                  />
                  <XAxis
                    dataKey="label"
                    tick={{
                      fill: isDark ? '#94a3b8' : '#64748b',
                      fontSize: 10,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{
                      fill: isDark ? '#94a3b8' : '#64748b',
                      fontSize: 10,
                    }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) => `$${Number(v).toLocaleString()}`}
                    width={64}
                  />
                  <ReferenceLine
                    y={0}
                    stroke={isDark ? 'rgba(255,255,255,0.15)' : '#cbd5e1'}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f141e' : '#ffffff',
                      borderColor: isDark
                        ? 'rgba(255,255,255,0.12)'
                        : '#e2e8f0',
                      borderRadius: '14px',
                      fontSize: '12px',
                      color: isDark ? '#f8fafc' : '#0f172a',
                    }}
                    formatter={(val: any) => [
                      formatCurrency(Number(val || 0)),
                      'Cumulative P&L',
                    ]}
                    labelFormatter={(_, payload) => {
                      const pt = payload?.[0]?.payload;
                      if (!pt) return '';
                      return `${new Date(pt.timestamp).toLocaleString()} · ${
                        pt.sourceLabel
                      }`;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="cumulativePnl"
                    stroke={chartIsNegative ? '#ef4444' : '#009e42'}
                    strokeWidth={2.5}
                    fill="url(#tradingPnlGrad)"
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div
                className={cn(
                  'h-full w-full rounded-2xl border border-dashed flex flex-col items-center justify-center text-center p-6 space-y-2',
                  isDark
                    ? 'border-white/10 bg-white/[0.02]'
                    : 'border-slate-200 bg-slate-50/70'
                )}
              >
                <TrendingUp
                  size={24}
                  className={isDark ? 'text-zinc-500' : 'text-slate-400'}
                />
                <p
                  className={cn(
                    'text-sm font-bold',
                    isDark ? 'text-white/80' : 'text-slate-700'
                  )}
                >
                  No historical P&L data recorded yet
                </p>
                <p
                  className={cn(
                    'text-xs max-w-sm',
                    isDark ? 'text-zinc-500' : 'text-slate-500'
                  )}
                >
                  Once ROI settlements, closed securities trades, or active cycle
                  earnings accrue, your real cumulative P&L curve will appear here.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Open Positions Panel (5 cols) */}
        <div
          className={cn(
            'lg:col-span-5 p-5 sm:p-6 rounded-[28px] border flex flex-col gap-4',
            isDark
              ? 'bg-[#0B0D13]/90 border-white/10'
              : 'bg-white border-slate-200/90 shadow-sm'
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                className={cn(
                  'text-base sm:text-lg font-black tracking-tight',
                  isDark ? 'text-white' : 'text-slate-900'
                )}
              >
                Open Positions ({tradingData.enrichedPositions.length})
              </h2>
              <p
                className={cn(
                  'text-xs',
                  isDark ? 'text-zinc-400' : 'text-slate-500'
                )}
              >
                Active securities holdings & live AI allocations
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/markets/portfolio')}
              className="text-xs font-bold text-[#009e42] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Manage</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {tradingData.enrichedPositions.length === 0 ? (
            <div
              className={cn(
                'flex-1 rounded-2xl border border-dashed flex flex-col items-center justify-center text-center p-6 space-y-3',
                isDark
                  ? 'border-white/10 bg-white/[0.02]'
                  : 'border-slate-200 bg-slate-50/70'
              )}
            >
              <Layers
                size={22}
                className={isDark ? 'text-zinc-500' : 'text-slate-400'}
              />
              <div className="space-y-1">
                <p
                  className={cn(
                    'text-sm font-bold',
                    isDark ? 'text-white/80' : 'text-slate-700'
                  )}
                >
                  No open positions
                </p>
                <p
                  className={cn(
                    'text-xs',
                    isDark ? 'text-zinc-500' : 'text-slate-500'
                  )}
                >
                  Activate an investment node or open a position in Markets.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/invest')}
                  className="px-3.5 py-2 rounded-xl bg-[#009e42] text-[#ffffff] text-xs font-bold cursor-pointer"
                >
                  Invest
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/markets/stocks')}
                  className={cn(
                    'px-3.5 py-2 rounded-xl border text-xs font-bold cursor-pointer',
                    isDark
                      ? 'border-white/15 text-white hover:bg-white/5'
                      : 'border-slate-200 text-slate-700 hover:bg-slate-100'
                  )}
                >
                  Explore Markets
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
              {tradingData.enrichedPositions.map((pos) => {
                const isPos = pos.unrealizedPnl >= 0;
                return (
                  <div
                    key={pos.id}
                    className={cn(
                      'p-3.5 rounded-2xl border flex items-center justify-between gap-3',
                      isDark
                        ? 'bg-white/[0.03] border-white/10'
                        : 'bg-slate-50/80 border-slate-200/80'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'text-xs font-black uppercase tracking-tight',
                            isDark ? 'text-white' : 'text-slate-900'
                          )}
                        >
                          {pos.symbol}
                        </span>
                        <span
                          className={cn(
                            'text-[10px] font-bold uppercase px-1.5 py-0.5 rounded',
                            isDark
                              ? 'bg-white/10 text-zinc-300'
                              : 'bg-slate-200/70 text-slate-700'
                          )}
                        >
                          {pos.assetType.replace('_', ' ')}
                        </span>
                      </div>
                      <p
                        className={cn(
                          'text-[11px] truncate max-w-[180px] mt-0.5',
                          isDark ? 'text-zinc-400' : 'text-slate-500'
                        )}
                      >
                        {pos.name}
                      </p>
                      <p
                        className={cn(
                          'text-[10px] font-mono tabular-nums mt-0.5',
                          isDark ? 'text-zinc-500' : 'text-slate-500'
                        )}
                      >
                        {pos.assetType === 'ai_node'
                          ? `Principal: ${formatCurrency(pos.costBasis)}`
                          : `${pos.quantity} units @ $${pos.averagePrice.toFixed(
                              2
                            )} → $${pos.currentPrice.toFixed(2)}`}
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p
                        className={cn(
                          'text-sm font-black font-mono tabular-nums',
                          isDark ? 'text-white' : 'text-slate-900'
                        )}
                      >
                        {formatCurrency(pos.marketValue)}
                      </p>
                      <p
                        className={cn(
                          'text-[11px] font-bold font-mono tabular-nums flex items-center justify-end gap-0.5',
                          isPos ? 'text-[#009e42]' : 'text-red-500'
                        )}
                      >
                        {isPos ? (
                          <ArrowUpRight size={12} />
                        ) : (
                          <ArrowDownRight size={12} />
                        )}
                        {isPos ? '+' : ''}
                        {formatCurrency(pos.unrealizedPnl)} (
                        {isPos ? '+' : ''}
                        {pos.unrealizedPnlPct.toFixed(2)}%)
                      </p>
                      <span
                        className={cn(
                          'text-[9px] uppercase tracking-wider font-semibold',
                          isDark ? 'text-zinc-500' : 'text-slate-400'
                        )}
                      >
                        Unrealized
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 4.3 DAILY TRADING HISTORY SUMMARY & DATE PICKER */}
      <div
        className={cn(
          'p-5 sm:p-6 rounded-[28px] border space-y-5',
          isDark
            ? 'bg-[#0B0D13]/90 border-white/10'
            : 'bg-white border-slate-200/90 shadow-sm'
        )}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#009e42]/10 border border-[#009e42]/25 flex items-center justify-center text-[#009e42]">
              <Calendar size={16} />
            </div>
            <div>
              <h2
                className={cn(
                  'text-base sm:text-lg font-black tracking-tight',
                  isDark ? 'text-white' : 'text-slate-900'
                )}
              >
                Daily Trading Breakdown
              </h2>
              <p
                className={cn(
                  'text-xs',
                  isDark ? 'text-zinc-400' : 'text-slate-500'
                )}
              >
                Inspect execution counts and P&L metrics for a specific trading day
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              type="date"
              value={selectedDailyDate}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedDailyDate(e.target.value);
                  setIsDailyFocusEnabled(true);
                }
              }}
              aria-label="Select trading history date"
              className="h-10 px-3 rounded-xl border text-xs font-mono cursor-pointer outline-none"
            />
            <button
              type="button"
              onClick={() => setIsDailyFocusEnabled((prev) => !prev)}
              className={cn(
                'h-10 px-4 rounded-xl text-xs font-bold uppercase tracking-wider border transition-all cursor-pointer',
                isDailyFocusEnabled
                  ? 'bg-[#009e42] border-[#009e42] text-[#ffffff]'
                  : isDark
                  ? 'bg-white/5 border-white/10 text-zinc-300 hover:text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              )}
            >
              {isDailyFocusEnabled
                ? `Filtering: ${selectedDailyDate} (Clear)`
                : 'Filter Table to Day'}
            </button>
          </div>
        </div>

        {/* Active Recent Date Pills */}
        {activeDates.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {activeDates.map((dKey) => {
              const isSelected = dKey === selectedDailyDate;
              return (
                <button
                  key={dKey}
                  type="button"
                  onClick={() => {
                    setSelectedDailyDate(dKey);
                    setIsDailyFocusEnabled(true);
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-[11px] font-mono font-bold border whitespace-nowrap transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-[#009e42] border-[#009e42] text-[#ffffff]'
                      : isDark
                      ? 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                  )}
                >
                  {dKey === getLocalDateKey(new Date()) ? `Today (${dKey})` : dKey}
                </button>
              );
            })}
          </div>
        )}

        {/* Daily Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {[
            { label: 'Total Trades', value: String(dailySummary.totalTrades) },
            {
              label: 'BUY Executions',
              value: String(dailySummary.buyExecutions),
              tone: 'positive',
            },
            {
              label: 'SELL Executions',
              value: String(dailySummary.sellExecutions),
              tone: dailySummary.sellExecutions > 0 ? 'negative' : undefined,
            },
            {
              label: 'Profitable',
              value: String(dailySummary.profitableTrades),
              tone: 'positive',
            },
            {
              label: 'Losing',
              value: String(dailySummary.losingTrades),
              tone: dailySummary.losingTrades > 0 ? 'negative' : undefined,
            },
            {
              label: 'Realized P&L',
              value: `${dailySummary.totalRealizedPnl >= 0 ? '+' : ''}${formatCurrency(
                dailySummary.totalRealizedPnl
              )}`,
              tone: dailySummary.totalRealizedPnl >= 0 ? 'positive' : 'negative',
            },
            {
              label: 'Open',
              value: String(dailySummary.openPositions),
            },
            {
              label: 'Completed',
              value: String(dailySummary.completedPositions),
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className={cn(
                'p-3 rounded-xl border',
                isDark
                  ? 'bg-white/[0.02] border-white/10'
                  : 'bg-slate-50/70 border-slate-200/80'
              )}
            >
              <span
                className={cn(
                  'text-[9px] font-bold uppercase tracking-wider block',
                  isDark ? 'text-zinc-400' : 'text-slate-500'
                )}
              >
                {stat.label}
              </span>
              <span
                className={cn(
                  'text-sm sm:text-base font-black font-mono tabular-nums mt-0.5 block',
                  stat.tone === 'positive'
                    ? 'text-[#009e42]'
                    : stat.tone === 'negative'
                    ? 'text-red-500'
                    : isDark
                    ? 'text-white'
                    : 'text-slate-900'
                )}
              >
                {stat.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 4.2 & 4.4 COMPLETE TRADE HISTORY + FILTER TOOLBAR */}
      <div
        className={cn(
          'p-5 sm:p-6 rounded-[28px] border space-y-5',
          isDark
            ? 'bg-[#0B0D13]/90 border-white/10'
            : 'bg-white border-slate-200/90 shadow-sm'
        )}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2
              className={cn(
                'text-base sm:text-lg font-black tracking-tight flex items-center gap-2',
                isDark ? 'text-white' : 'text-slate-900'
              )}
            >
              <Filter size={17} className="text-[#009e42]" />
              <span>Complete Trade & Execution History</span>
            </h2>
            <p
              className={cn(
                'text-xs mt-0.5',
                isDark ? 'text-zinc-400' : 'text-slate-500'
              )}
            >
              Showing {paginatedTrades.length} of {filteredTrades.length} matching
              records ({tradingData.records.length} total recorded)
            </p>
          </div>

          {(isDailyFocusEnabled ||
            datePreset !== 'all' ||
            sideFilter !== 'all' ||
            outcomeFilter !== 'all' ||
            statusFilter !== 'all' ||
            searchTerm) && (
            <button
              type="button"
              onClick={() => {
                setIsDailyFocusEnabled(false);
                setDatePreset('all');
                setCustomStartDate('');
                setCustomEndDate('');
                setSideFilter('all');
                setOutcomeFilter('all');
                setStatusFilter('all');
                setSearchTerm('');
              }}
              className="self-start sm:self-auto px-3 py-1.5 rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 text-xs font-bold cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>

        {/* Time Range Presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All History' },
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: '7d', label: 'Last 7 Days' },
              { id: '30d', label: 'Last 30 Days' },
              { id: 'custom', label: 'Custom Range' },
            ] as { id: DatePresetFilter; label: string }[]
          ).map((preset) => {
            const active = !isDailyFocusEnabled && datePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setIsDailyFocusEnabled(false);
                  setDatePreset(preset.id);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer',
                  active
                    ? 'bg-[#009e42] border-[#009e42] text-[#ffffff]'
                    : isDark
                    ? 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Custom Date Range Pickers */}
        {datePreset === 'custom' && !isDailyFocusEnabled && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="text-xs font-semibold flex items-center gap-2">
              <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                From:
              </span>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="h-9 px-2.5 rounded-lg border text-xs font-mono"
              />
            </label>
            <label className="text-xs font-semibold flex items-center gap-2">
              <span className={isDark ? 'text-zinc-400' : 'text-slate-600'}>
                To:
              </span>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="h-9 px-2.5 rounded-lg border text-xs font-mono"
              />
            </label>
          </div>
        )}

        {/* Filter Controls Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 relative">
            <Search
              size={15}
              className={cn(
                'absolute left-3.5 top-3.5 pointer-events-none',
                isDark ? 'text-zinc-500' : 'text-slate-400'
              )}
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search pair, symbol, or reference ID..."
              className="w-full h-11 pl-10 pr-4 rounded-xl border text-xs outline-none"
            />
          </div>

          <div className="lg:col-span-2">
            <select
              value={sideFilter}
              onChange={(e) => setSideFilter(e.target.value as SideFilter)}
              aria-label="Filter by trade side"
              className="w-full h-11 px-3 rounded-xl border text-xs font-semibold outline-none"
            >
              <option value="all">All Sides</option>
              <option value="buy">BUY Only</option>
              <option value="sell">SELL Only</option>
              <option value="roi">ROI Settlements</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={outcomeFilter}
              onChange={(e) => setOutcomeFilter(e.target.value as OutcomeFilter)}
              aria-label="Filter by trade outcome"
              className="w-full h-11 px-3 rounded-xl border text-xs font-semibold outline-none"
            >
              <option value="all">All Outcomes</option>
              <option value="profitable">Profitable</option>
              <option value="losing">Losing</option>
            </select>
          </div>

          <div className="lg:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              aria-label="Filter by execution status"
              className="w-full h-11 px-3 rounded-xl border text-xs font-semibold outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="completed">Completed</option>
              <option value="pending">Pending</option>
              <option value="cancelled">Cancelled</option>
              <option value="failed">Failed / Rejected</option>
            </select>
          </div>
        </div>

        {/* Loading / Empty / Table */}
        {tradingData.loading ? (
          <div className="space-y-3 py-6">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className={cn(
                  'h-14 rounded-2xl animate-pulse',
                  isDark ? 'bg-white/5' : 'bg-slate-100'
                )}
              />
            ))}
          </div>
        ) : filteredTrades.length === 0 ? (
          <div
            className={cn(
              'py-14 rounded-2xl border border-dashed text-center space-y-3 px-4',
              isDark
                ? 'border-white/10 bg-white/[0.015]'
                : 'border-slate-200 bg-slate-50/60'
            )}
          >
            <Activity
              size={28}
              className={cn(
                'mx-auto',
                isDark ? 'text-zinc-500' : 'text-slate-400'
              )}
            />
            <div className="space-y-1">
              <p
                className={cn(
                  'text-sm font-bold',
                  isDark ? 'text-white' : 'text-slate-800'
                )}
              >
                No trading executions match your criteria
              </p>
              <p
                className={cn(
                  'text-xs max-w-md mx-auto',
                  isDark ? 'text-zinc-500' : 'text-slate-500'
                )}
              >
                {tradingData.records.length === 0
                  ? 'No real trade executions or ROI cycle settlements have been recorded on your account yet.'
                  : 'Try clearing or widening your date range, side, or status filters.'}
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead>
                  <tr
                    className={cn(
                      'border-b uppercase font-mono text-[10px]',
                      isDark
                        ? 'border-white/10 text-zinc-400'
                        : 'border-slate-200 text-slate-500'
                    )}
                  >
                    <th className="pb-3">Timestamp</th>
                    <th className="pb-3">Market / Instrument</th>
                    <th className="pb-3">Side</th>
                    <th className="pb-3 text-right">Size / Qty</th>
                    <th className="pb-3 text-right">Exec Price</th>
                    <th className="pb-3 text-right">Amount</th>
                    <th className="pb-3 text-right">P&L / Yield</th>
                    <th className="pb-3 text-center">Status</th>
                    <th className="pb-3 text-right">Lifecycle</th>
                  </tr>
                </thead>
                <tbody
                  className={cn(
                    'divide-y',
                    isDark ? 'divide-white/5' : 'divide-slate-100'
                  )}
                >
                  {paginatedTrades.map((trade) => {
                    const pnlVal = trade.displayPnl;
                    const pnlPositive = pnlVal !== null && pnlVal >= 0;
                    return (
                      <tr
                        key={trade.id}
                        onClick={() => setSelectedTrade(trade)}
                        className={cn(
                          'transition-colors cursor-pointer',
                          isDark
                            ? 'hover:bg-white/[0.03]'
                            : 'hover:bg-slate-50/90'
                        )}
                      >
                        <td className="py-3.5 font-mono tabular-nums whitespace-nowrap">
                          <span
                            className={cn(
                              'block font-semibold',
                              isDark ? 'text-white/90' : 'text-slate-800'
                            )}
                          >
                            {new Date(trade.createdAt).toLocaleDateString([], {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>
                          <span
                            className={cn(
                              'text-[10px]',
                              isDark ? 'text-zinc-500' : 'text-slate-500'
                            )}
                          >
                            {new Date(trade.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </td>
                        <td className="py-3.5">
                          <span
                            className={cn(
                              'font-black uppercase tracking-tight block',
                              isDark ? 'text-white' : 'text-slate-900'
                            )}
                          >
                            {trade.symbol}
                          </span>
                          <span
                            className={cn(
                              'text-[11px] truncate max-w-[190px] block',
                              isDark ? 'text-zinc-400' : 'text-slate-500'
                            )}
                          >
                            {trade.assetName}
                          </span>
                        </td>
                        <td className="py-3.5">{renderSideTag(trade.side)}</td>
                        <td
                          className={cn(
                            'py-3.5 text-right font-mono tabular-nums',
                            isDark ? 'text-zinc-300' : 'text-slate-700'
                          )}
                        >
                          {trade.quantity !== null ? trade.quantity : '—'}
                        </td>
                        <td
                          className={cn(
                            'py-3.5 text-right font-mono tabular-nums',
                            isDark ? 'text-zinc-300' : 'text-slate-700'
                          )}
                        >
                          {trade.executionPrice !== null
                            ? formatCurrency(trade.executionPrice)
                            : '—'}
                        </td>
                        <td
                          className={cn(
                            'py-3.5 text-right font-mono font-bold tabular-nums',
                            isDark ? 'text-white' : 'text-slate-900'
                          )}
                        >
                          {formatCurrency(trade.totalAmount)}
                        </td>
                        <td className="py-3.5 text-right font-mono tabular-nums">
                          {pnlVal !== null ? (
                            <div>
                              <span
                                className={cn(
                                  'font-bold block',
                                  pnlPositive ? 'text-[#009e42]' : 'text-red-500'
                                )}
                              >
                                {pnlPositive ? '+' : ''}
                                {formatCurrency(pnlVal)}
                              </span>
                              {trade.pnlPercent !== null && (
                                <span
                                  className={cn(
                                    'text-[10px]',
                                    pnlPositive ? 'text-[#009e42]' : 'text-red-500'
                                  )}
                                >
                                  ({pnlPositive ? '+' : ''}
                                  {trade.pnlPercent.toFixed(2)}%)
                                </span>
                              )}
                            </div>
                          ) : (
                            <span
                              className={
                                isDark ? 'text-zinc-500' : 'text-slate-400'
                              }
                            >
                              —
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 text-center">
                          {renderStatusPill(trade.status, trade.rawStatus)}
                        </td>
                        <td className="py-3.5 text-right">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#009e42]">
                            Details <ChevronRight size={13} />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards List */}
            <div className="md:hidden space-y-2.5">
              {paginatedTrades.map((trade) => {
                const pnlVal = trade.displayPnl;
                const pnlPositive = pnlVal !== null && pnlVal >= 0;
                return (
                  <button
                    key={trade.id}
                    type="button"
                    onClick={() => setSelectedTrade(trade)}
                    className={cn(
                      'w-full text-left p-3.5 rounded-2xl border flex items-center justify-between gap-3 transition-colors cursor-pointer',
                      isDark
                        ? 'bg-white/[0.02] border-white/10 hover:bg-white/[0.05]'
                        : 'bg-slate-50/80 border-slate-200/80 hover:bg-slate-100/70'
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        {renderSideTag(trade.side)}
                        <span
                          className={cn(
                            'text-xs font-black uppercase tracking-tight truncate',
                            isDark ? 'text-white' : 'text-slate-900'
                          )}
                        >
                          {trade.symbol}
                        </span>
                      </div>
                      <p
                        className={cn(
                          'text-[11px] truncate max-w-[190px]',
                          isDark ? 'text-zinc-400' : 'text-slate-500'
                        )}
                      >
                        {trade.assetName}
                      </p>
                      <div className="flex items-center gap-2">
                        {renderStatusPill(trade.status, trade.rawStatus)}
                        <span
                          className={cn(
                            'text-[10px] font-mono',
                            isDark ? 'text-zinc-500' : 'text-slate-500'
                          )}
                        >
                          {new Date(trade.createdAt).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 space-y-0.5">
                      <p
                        className={cn(
                          'text-sm font-black font-mono tabular-nums',
                          isDark ? 'text-white' : 'text-slate-900'
                        )}
                      >
                        {formatCurrency(trade.totalAmount)}
                      </p>
                      {pnlVal !== null && (
                        <p
                          className={cn(
                            'text-[11px] font-bold font-mono tabular-nums',
                            pnlPositive ? 'text-[#009e42]' : 'text-red-500'
                          )}
                        >
                          {pnlPositive ? '+' : ''}
                          {formatCurrency(pnlVal)}
                        </p>
                      )}
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#009e42]">
                        View <ChevronRight size={11} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Pagination Control */}
            {filteredTrades.length > visibleLimit && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + PAGE_SIZE)}
                  className={cn(
                    'px-5 py-2.5 rounded-xl border text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors',
                    isDark
                      ? 'bg-white/5 border-white/10 text-white hover:bg-white/10'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  )}
                >
                  Load More ({filteredTrades.length - visibleLimit} remaining)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* 4.5 & 4.6 INDIVIDUAL TRADE DETAIL MODAL / DRAWER */}
      {selectedTrade && (
        <div
          className="fixed inset-0 z-[1250] flex items-end sm:items-center justify-center sm:p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => setSelectedTrade(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={cn(
              'w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] border p-5 sm:p-7 shadow-2xl max-h-[90vh] overflow-y-auto space-y-5',
              isDark
                ? 'bg-[#0b0e14] border-white/15 text-white'
                : 'bg-white border-slate-200 text-slate-900'
            )}
          >
            {/* Header */}
            <div
              className={cn(
                'flex items-start justify-between gap-3 pb-4 border-b',
                isDark ? 'border-white/10' : 'border-slate-200'
              )}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {renderSideTag(selectedTrade.side)}
                  <span className="text-[11px] font-mono uppercase opacity-60">
                    {selectedTrade.assetCategory.replace('_', ' ')}
                  </span>
                </div>
                <h3
                  className={cn(
                    'text-xl font-black tracking-tight',
                    isDark ? 'text-white' : 'text-slate-900'
                  )}
                >
                  {selectedTrade.symbol} — {selectedTrade.assetName}
                </h3>
                <p
                  className={cn(
                    'text-[11px] font-mono',
                    isDark ? 'text-zinc-400' : 'text-slate-500'
                  )}
                >
                  Ref ID: {selectedTrade.sourceId}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTrade(null)}
                aria-label="Close trade detail modal"
                className={cn(
                  'p-2 rounded-xl cursor-pointer transition-colors',
                  isDark
                    ? 'hover:bg-white/10 text-zinc-400 hover:text-white'
                    : 'hover:bg-slate-100 text-slate-500 hover:text-slate-800'
                )}
              >
                <X size={18} />
              </button>
            </div>

            {/* Key Execution Fields */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div
                className={cn(
                  'p-3 rounded-xl border',
                  isDark
                    ? 'bg-white/[0.03] border-white/10'
                    : 'bg-slate-50 border-slate-200'
                )}
              >
                <span
                  className={cn(
                    'text-[10px] uppercase font-bold block',
                    isDark ? 'text-zinc-400' : 'text-slate-500'
                  )}
                >
                  Total Amount
                </span>
                <span className="text-base font-black font-mono tabular-nums mt-0.5 block">
                  {formatCurrency(selectedTrade.totalAmount)}
                </span>
              </div>

              <div
                className={cn(
                  'p-3 rounded-xl border',
                  isDark
                    ? 'bg-white/[0.03] border-white/10'
                    : 'bg-slate-50 border-slate-200'
                )}
              >
                <span
                  className={cn(
                    'text-[10px] uppercase font-bold block',
                    isDark ? 'text-zinc-400' : 'text-slate-500'
                  )}
                >
                  {selectedTrade.realizedPnl !== null
                    ? 'Realized P&L'
                    : selectedTrade.unrealizedPnl !== null
                    ? 'Unrealized P&L'
                    : 'Recorded Outcome'}
                </span>
                <span
                  className={cn(
                    'text-base font-black font-mono tabular-nums mt-0.5 block',
                    selectedTrade.displayPnl === null
                      ? ''
                      : selectedTrade.displayPnl >= 0
                      ? 'text-[#009e42]'
                      : 'text-red-500'
                  )}
                >
                  {selectedTrade.displayPnl !== null
                    ? `${selectedTrade.displayPnl >= 0 ? '+' : ''}${formatCurrency(
                        selectedTrade.displayPnl
                      )}${
                        selectedTrade.pnlPercent !== null
                          ? ` (${selectedTrade.pnlPercent >= 0 ? '+' : ''}${selectedTrade.pnlPercent.toFixed(
                              2
                            )}%)`
                          : ''
                      }`
                    : '—'}
                </span>
              </div>
            </div>

            <div className="space-y-2.5 text-xs font-mono">
              <div className="flex justify-between">
                <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                  Execution Status:
                </span>
                <span>
                  {renderStatusPill(
                    selectedTrade.status,
                    selectedTrade.rawStatus
                  )}
                </span>
              </div>
              {selectedTrade.quantity !== null && (
                <div className="flex justify-between">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                    Quantity / Units:
                  </span>
                  <span className="font-bold">{selectedTrade.quantity}</span>
                </div>
              )}
              {selectedTrade.entryPrice !== null && (
                <div className="flex justify-between">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                    Entry Price:
                  </span>
                  <span>{formatCurrency(selectedTrade.entryPrice)}</span>
                </div>
              )}
              {selectedTrade.executionPrice !== null && (
                <div className="flex justify-between">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                    Execution Price:
                  </span>
                  <span>{formatCurrency(selectedTrade.executionPrice)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                  Fee:
                </span>
                <span>{formatCurrency(selectedTrade.fee)}</span>
              </div>
              <div className="flex justify-between">
                <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                  Created At:
                </span>
                <span>{new Date(selectedTrade.createdAt).toLocaleString()}</span>
              </div>
              {selectedTrade.executedAt && (
                <div className="flex justify-between">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                    Executed At:
                  </span>
                  <span>
                    {new Date(selectedTrade.executedAt).toLocaleString()}
                  </span>
                </div>
              )}
              {selectedTrade.settlementDate && (
                <div className="flex justify-between">
                  <span className={isDark ? 'text-zinc-400' : 'text-slate-500'}>
                    Settlement Date:
                  </span>
                  <span>
                    {new Date(selectedTrade.settlementDate).toLocaleDateString()}
                  </span>
                </div>
              )}
              {selectedTrade.notes && (
                <div
                  className={cn(
                    'pt-2 border-t font-sans text-xs',
                    isDark
                      ? 'border-white/10 text-zinc-300'
                      : 'border-slate-200 text-slate-600'
                  )}
                >
                  <span className="block font-bold mb-0.5">Notes:</span>
                  {selectedTrade.notes}
                </div>
              )}
            </div>

            {/* 4.5 Chronological Lifecycle Timeline */}
            <div
              className={cn(
                'pt-4 border-t space-y-3',
                isDark ? 'border-white/10' : 'border-slate-200'
              )}
            >
              <h4
                className={cn(
                  'text-xs font-black uppercase tracking-wider',
                  isDark ? 'text-zinc-300' : 'text-slate-700'
                )}
              >
                Execution Lifecycle Timeline
              </h4>
              {selectedTrade.lifecycle.length === 0 ? (
                <p
                  className={cn(
                    'text-xs',
                    isDark ? 'text-zinc-500' : 'text-slate-500'
                  )}
                >
                  Single-stage execution recorded at creation timestamp.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {selectedTrade.lifecycle.map((ev) => (
                    <div
                      key={ev.id}
                      className={cn(
                        'p-3 rounded-xl border flex items-start justify-between gap-3 text-xs',
                        isDark
                          ? 'bg-white/[0.02] border-white/10'
                          : 'bg-slate-50 border-slate-200'
                      )}
                    >
                      <div className="space-y-0.5 min-w-0">
                        <span className="font-bold block">{ev.label}</span>
                        {ev.detail && (
                          <span
                            className={cn(
                              'text-[11px] block break-words',
                              isDark ? 'text-zinc-400' : 'text-slate-500'
                            )}
                          >
                            {ev.detail}
                          </span>
                        )}
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-mono shrink-0',
                          isDark ? 'text-zinc-400' : 'text-slate-500'
                        )}
                      >
                        {new Date(ev.timestamp).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSelectedTrade(null)}
              className="w-full py-3 rounded-xl bg-[#009e42] hover:bg-[#02b84d] text-[#ffffff] text-xs font-black uppercase tracking-wider cursor-pointer transition-colors"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
