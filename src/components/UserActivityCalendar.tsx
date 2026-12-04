import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Info,
  ArrowLeft,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import { useTheme } from '../contexts/ThemeContext';
import { cn, formatCurrency } from '../lib/utils';
import {
  ActivityCalendarEvent,
  formatLocalDateKey,
  resolveUserCalendarMilestones,
} from '../services/activityCalendarMilestones';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface CalendarCell {
  date: Date;
  dateKey: string;
  inCurrentMonth: boolean;
}

function buildMonthGrid(year: number, month: number): CalendarCell[] {
  const firstOfMonth = new Date(year, month, 1);
  const startDayOfWeek = firstOfMonth.getDay(); // 0 = Sun
  const startDate = new Date(year, month, 1 - startDayOfWeek);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i
    );
    cells.push({
      date: cellDate,
      dateKey: formatLocalDateKey(cellDate),
      inCurrentMonth: cellDate.getMonth() === month && cellDate.getFullYear() === year,
    });
  }
  return cells;
}

function formatFullDateLabel(date: Date): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

function formatTimeLabel(date: Date): string {
  return date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function UserActivityCalendar() {
  const navigate = useNavigate();
  const { user, profile, activeInvestments } = useAuth();
  const { effectiveTheme } = useTheme();
  const isLight = effectiveTheme === 'light';

  const [userInvestments, setUserInvestments] = useState<any[]>([]);
  const [investmentsLoaded, setInvestmentsLoaded] = useState(false);

  const now = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => formatLocalDateKey(now), [now]);

  const [viewYear, setViewYear] = useState(() => now.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => now.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => todayKey);

  // Subscribe to all user investment records (no fabrication, real stored docs only)
  useEffect(() => {
    if (!user?.uid) {
      setUserInvestments([]);
      setInvestmentsLoaded(true);
      return;
    }

    const q = query(
      collection(db, 'investments'),
      where('user_id', '==', user.uid)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((docSnap) => ({
          id: docSnap.id,
          ...docSnap.data(),
        }));
        setUserInvestments(list);
        setInvestmentsLoaded(true);
      },
      () => {
        setInvestmentsLoaded(true);
      }
    );

    return () => unsub();
  }, [user?.uid]);

  const mergedInvestments = useMemo(() => {
    const map = new Map<string, any>();
    [...(activeInvestments || []), ...userInvestments].forEach((inv) => {
      if (!inv) return;
      const key = String(inv.id || inv._id || `${inv.plan_name}_${inv.created_at || ''}`);
      if (!map.has(key)) {
        map.set(key, inv);
      }
    });
    return Array.from(map.values());
  }, [activeInvestments, userInvestments]);

  const milestones = useMemo<ActivityCalendarEvent[]>(() => {
    return resolveUserCalendarMilestones({
      profile,
      user,
      investments: mergedInvestments,
    });
  }, [profile, user, mergedInvestments]);

  const eventsByDateKey = useMemo(() => {
    const map = new Map<string, ActivityCalendarEvent[]>();
    milestones.forEach((ev) => {
      const existing = map.get(ev.dateKey) || [];
      existing.push(ev);
      map.set(ev.dateKey, existing);
    });
    return map;
  }, [milestones]);

  const accountCreatedEvent = useMemo(
    () => milestones.find((e) => e.type === 'account_created') || null,
    [milestones]
  );

  const firstInvestmentEvent = useMemo(
    () => milestones.find((e) => e.type === 'first_investment_activated') || null,
    [milestones]
  );

  const monthCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const monthHeaderLabel = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [viewYear, viewMonth]);

  const selectedDayDate = useMemo(() => {
    const [y, m, d] = selectedDateKey.split('-').map(Number);
    if (!y || !m || !d) return now;
    return new Date(y, m - 1, d);
  }, [selectedDateKey, now]);

  const selectedDayEvents = useMemo(
    () => eventsByDateKey.get(selectedDateKey) || [],
    [eventsByDateKey, selectedDateKey]
  );

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToDate = (date: Date) => {
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
    setSelectedDateKey(formatLocalDateKey(date));
  };

  return (
    <div
      data-testid="user-activity-calendar-page"
      className="w-full max-w-5xl mx-auto px-3 sm:px-4 lg:px-0 py-3 sm:py-6 space-y-5"
    >
      {/* Top Header */}
      <div
        className={cn(
          'rounded-[28px] border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors',
          isLight
            ? 'bg-white border-slate-200/90 shadow-[0_10px_30px_rgba(15,23,42,0.05)]'
            : 'bg-[#0B0D13]/95 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
        )}
      >
        <div className="flex items-start sm:items-center gap-3.5">
          <button
            type="button"
            onClick={() => navigate('/home')}
            className={cn(
              'lg:hidden w-10 h-10 rounded-xl flex items-center justify-center border shrink-0 cursor-pointer transition-colors',
              isLight
                ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
            )}
            aria-label="Back to Home"
          >
            <ArrowLeft size={18} />
          </button>

          <div
            className={cn(
              'w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 border',
              isLight
                ? 'bg-emerald-50 border-emerald-200 text-[#009e42]'
                : 'bg-[#009e42]/15 border-[#009e42]/30 text-emerald-400'
            )}
          >
            <CalendarIcon size={22} />
          </div>

          <div>
            <h1
              className={cn(
                'text-xl sm:text-2xl font-black tracking-tight',
                isLight ? 'text-slate-900' : 'text-white'
              )}
            >
              Activity Calendar
            </h1>
            <p
              className={cn(
                'text-xs sm:text-sm font-medium mt-0.5',
                isLight ? 'text-slate-600' : 'text-zinc-400'
              )}
            >
              Verified timeline of your CGA Trades account creation and first investment activation.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => handleJumpToDate(now)}
          className={cn(
            'self-start sm:self-auto px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors cursor-pointer shrink-0',
            isLight
              ? 'bg-slate-100 hover:bg-emerald-50 border-slate-200 hover:border-[#009e42]/40 text-slate-700 hover:text-[#009e42]'
              : 'bg-white/5 hover:bg-[#009e42]/15 border-white/10 hover:border-[#009e42]/40 text-white hover:text-emerald-300'
          )}
        >
          Jump to Today
        </button>
      </div>

      {/* Two Milestone Quick Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Account Created Summary */}
        <button
          type="button"
          disabled={!accountCreatedEvent}
          onClick={() => accountCreatedEvent && handleJumpToDate(accountCreatedEvent.date)}
          data-testid="milestone-summary-account-created"
          className={cn(
            'p-4 sm:p-5 rounded-[24px] border text-left transition-all flex items-start gap-3.5',
            accountCreatedEvent ? 'cursor-pointer' : 'cursor-default opacity-80',
            isLight
              ? 'bg-white border-slate-200/90 hover:border-[#009e42]/45 shadow-xs'
              : 'bg-[#0B0D13]/95 border-white/10 hover:border-emerald-500/40'
          )}
        >
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border',
              isLight
                ? 'bg-emerald-50 border-emerald-200 text-[#009e42]'
                : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
            )}
          >
            <UserPlus size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-[#009e42]">
                Account Created
              </span>
              {accountCreatedEvent && (
                <span
                  className={cn(
                    'text-[10px] font-bold px-2 py-0.5 rounded-full',
                    isLight
                      ? 'bg-emerald-50 text-[#009e42]'
                      : 'bg-emerald-500/15 text-emerald-300'
                  )}
                >
                  View Date
                </span>
              )}
            </div>
            {accountCreatedEvent ? (
              <>
                <p
                  className={cn(
                    'text-sm sm:text-base font-bold mt-1',
                    isLight ? 'text-slate-900' : 'text-white'
                  )}
                >
                  {formatFullDateLabel(accountCreatedEvent.date)}
                </p>
                <p
                  className={cn(
                    'text-[11px] font-mono mt-0.5',
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  )}
                >
                  {formatTimeLabel(accountCreatedEvent.date)}
                </p>
              </>
            ) : (
              <p
                className={cn(
                  'text-xs mt-1 font-medium',
                  isLight ? 'text-slate-500' : 'text-zinc-400'
                )}
              >
                Registration date unavailable in profile metadata
              </p>
            )}
          </div>
        </button>

        {/* First Investment Activated Summary */}
        <button
          type="button"
          disabled={!firstInvestmentEvent}
          onClick={() => firstInvestmentEvent && handleJumpToDate(firstInvestmentEvent.date)}
          data-testid="milestone-summary-first-investment"
          className={cn(
            'p-4 sm:p-5 rounded-[24px] border text-left transition-all flex items-start gap-3.5',
            firstInvestmentEvent ? 'cursor-pointer' : 'cursor-default opacity-85',
            isLight
              ? 'bg-white border-slate-200/90 hover:border-blue-500/45 shadow-xs'
              : 'bg-[#0B0D13]/95 border-white/10 hover:border-blue-400/40'
          )}
        >
          <div
            className={cn(
              'w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border',
              isLight
                ? 'bg-blue-50 border-blue-200 text-blue-600'
                : 'bg-blue-500/15 border-blue-500/30 text-blue-400'
            )}
          >
            <TrendingUp size={18} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className={cn(
                  'text-[10px] font-black uppercase tracking-wider',
                  isLight ? 'text-blue-600' : 'text-blue-400'
                )}
              >
                First Investment Activated
              </span>
              {firstInvestmentEvent && (
                <span
                  className={cn(
                    'text-[10px] font-bold px-2 py-0.5 rounded-full',
                    isLight
                      ? 'bg-blue-50 text-blue-600'
                      : 'bg-blue-500/15 text-blue-300'
                  )}
                >
                  View Date
                </span>
              )}
            </div>
            {!investmentsLoaded ? (
              <p
                className={cn(
                  'text-xs mt-1 font-medium animate-pulse',
                  isLight ? 'text-slate-500' : 'text-zinc-400'
                )}
              >
                Checking activation records...
              </p>
            ) : firstInvestmentEvent ? (
              <>
                <p
                  className={cn(
                    'text-sm sm:text-base font-bold mt-1',
                    isLight ? 'text-slate-900' : 'text-white'
                  )}
                >
                  {formatFullDateLabel(firstInvestmentEvent.date)}
                </p>
                <p
                  className={cn(
                    'text-[11px] font-mono mt-0.5',
                    isLight ? 'text-slate-500' : 'text-zinc-400'
                  )}
                >
                  {formatTimeLabel(firstInvestmentEvent.date)}
                  {firstInvestmentEvent.metadata?.planName
                    ? ` • ${firstInvestmentEvent.metadata.planName}`
                    : ''}
                </p>
              </>
            ) : (
              <p
                className={cn(
                  'text-xs mt-1 font-medium',
                  isLight ? 'text-slate-500' : 'text-zinc-400'
                )}
              >
                No investment has been activated yet
              </p>
            )}
          </div>
        </button>
      </div>

      {/* Main Calendar Grid + Selected Date Event Details Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendar Board */}
        <div
          className={cn(
            'lg:col-span-7 rounded-[28px] border p-4 sm:p-6 space-y-4 transition-colors',
            isLight
              ? 'bg-white border-slate-200/90 shadow-[0_12px_32px_rgba(15,23,42,0.05)]'
              : 'bg-[#0B0D13]/95 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
          )}
        >
          {/* Month Navigation */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous Month"
              className={cn(
                'w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors',
                isLight
                  ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
              )}
            >
              <ChevronLeft size={18} />
            </button>

            <h2
              data-testid="calendar-month-year-label"
              className={cn(
                'text-base sm:text-lg font-black tracking-tight',
                isLight ? 'text-slate-900' : 'text-white'
              )}
            >
              {monthHeaderLabel}
            </h2>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next Month"
              className={cn(
                'w-9 h-9 rounded-xl border flex items-center justify-center cursor-pointer transition-colors',
                isLight
                  ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  : 'bg-white/5 hover:bg-white/10 border-white/10 text-white'
              )}
            >
              <ChevronRight size={18} />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
            {WEEKDAY_LABELS.map((day) => (
              <div
                key={day}
                className={cn(
                  'py-1.5 text-[10px] font-black uppercase tracking-wider',
                  isLight ? 'text-slate-500' : 'text-zinc-400'
                )}
              >
                {day}
              </div>
            ))}
          </div>

          {/* 42-Cell Day Grid */}
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {monthCells.map((cell) => {
              const cellEvents = eventsByDateKey.get(cell.dateKey) || [];
              const hasCreated = cellEvents.some((e) => e.type === 'account_created');
              const hasFirstInv = cellEvents.some(
                (e) => e.type === 'first_investment_activated'
              );
              const isSelected = cell.dateKey === selectedDateKey;
              const isToday = cell.dateKey === todayKey;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => {
                    setSelectedDateKey(cell.dateKey);
                    if (!cell.inCurrentMonth) {
                      setViewYear(cell.date.getFullYear());
                      setViewMonth(cell.date.getMonth());
                    }
                  }}
                  aria-label={`${formatFullDateLabel(cell.date)}${
                    cellEvents.length > 0
                      ? ` (${cellEvents.map((e) => e.title).join(', ')})`
                      : ''
                  }`}
                  data-testid={`calendar-day-${cell.dateKey}`}
                  className={cn(
                    'min-h-[48px] sm:min-h-[58px] p-1 sm:p-1.5 rounded-2xl border flex flex-col items-center justify-between transition-all cursor-pointer relative',
                    !cell.inCurrentMonth && 'opacity-40',
                    isSelected
                      ? isLight
                        ? 'bg-emerald-50 border-[#009e42] ring-2 ring-[#009e42]/25 text-slate-900'
                        : 'bg-[#009e42]/18 border-[#009e42] ring-2 ring-[#009e42]/30 text-white'
                      : isToday
                      ? isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-900'
                        : 'bg-white/[0.06] border-white/25 text-white'
                      : isLight
                      ? 'bg-white hover:bg-slate-50 border-slate-200/75 text-slate-800'
                      : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/10 text-zinc-200'
                  )}
                >
                  <span
                    className={cn(
                      'text-xs sm:text-[13px] font-bold tabular-nums leading-none mt-1',
                      isToday && !isSelected && 'text-[#009e42] font-black'
                    )}
                  >
                    {cell.date.getDate()}
                  </span>

                  {/* Milestone Indicators */}
                  <div className="flex items-center justify-center gap-1 min-h-[10px] mb-0.5">
                    {hasCreated && (
                      <span
                        title="Account Created"
                        className="w-2 h-2 rounded-full bg-[#009e42] shadow-xs"
                      />
                    )}
                    {hasFirstInv && (
                      <span
                        title="First Investment Activated"
                        className="w-2 h-2 rounded-full bg-blue-500 shadow-xs"
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Event Legend */}
          <div
            className={cn(
              'pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-[11px] font-semibold',
              isLight ? 'border-slate-100 text-slate-600' : 'border-white/10 text-zinc-300'
            )}
          >
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#009e42]" />
                <span>Account Created</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                <span>First Investment Activated</span>
              </span>
            </div>
            <span
              className={cn(
                'text-[10px] font-medium',
                isLight ? 'text-slate-400' : 'text-zinc-500'
              )}
            >
              Tap any highlighted date for details
            </span>
          </div>
        </div>

        {/* Event Details Panel */}
        <div
          data-testid="calendar-event-details-panel"
          className={cn(
            'lg:col-span-5 rounded-[28px] border p-5 sm:p-6 space-y-4 transition-colors',
            isLight
              ? 'bg-white border-slate-200/90 shadow-[0_12px_32px_rgba(15,23,42,0.05)]'
              : 'bg-[#0B0D13]/95 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.75)]'
          )}
        >
          <div className="space-y-1 border-b pb-3 border-slate-100 dark:border-white/10">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#009e42]">
              Selected Date Details
            </span>
            <h3
              className={cn(
                'text-base sm:text-lg font-extrabold tracking-tight',
                isLight ? 'text-slate-900' : 'text-white'
              )}
            >
              {formatFullDateLabel(selectedDayDate)}
            </h3>
          </div>

          {selectedDayEvents.length > 0 ? (
            <div className="space-y-3">
              {selectedDayEvents.map((ev) => {
                const isCreated = ev.type === 'account_created';
                return (
                  <div
                    key={ev.id}
                    data-testid={`calendar-event-detail-${ev.type}`}
                    className={cn(
                      'p-4 rounded-2xl border space-y-2.5',
                      isCreated
                        ? isLight
                          ? 'bg-emerald-50/70 border-emerald-200'
                          : 'bg-emerald-500/10 border-emerald-500/30'
                        : isLight
                        ? 'bg-blue-50/70 border-blue-200'
                        : 'bg-blue-500/10 border-blue-500/30'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            'w-8 h-8 rounded-xl flex items-center justify-center shrink-0',
                            isCreated
                              ? 'bg-[#009e42] text-[#ffffff]'
                              : 'bg-blue-600 text-[#ffffff]'
                          )}
                        >
                          {isCreated ? <UserPlus size={15} /> : <TrendingUp size={15} />}
                        </span>
                        <div>
                          <p
                            className={cn(
                              'text-sm font-black',
                              isLight ? 'text-slate-900' : 'text-white'
                            )}
                          >
                            {ev.title}
                          </p>
                          <p
                            className={cn(
                              'text-[11px] font-mono flex items-center gap-1',
                              isLight ? 'text-slate-600' : 'text-zinc-300'
                            )}
                          >
                            <Clock size={11} />
                            <span>{formatTimeLabel(ev.date)}</span>
                          </p>
                        </div>
                      </div>

                      <span
                        className={cn(
                          'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0',
                          isCreated
                            ? isLight
                              ? 'bg-emerald-100 text-[#009e42]'
                              : 'bg-emerald-500/20 text-emerald-300'
                            : isLight
                            ? 'bg-blue-100 text-blue-700'
                            : 'bg-blue-500/20 text-blue-300'
                        )}
                      >
                        Verified
                      </span>
                    </div>

                    <p
                      className={cn(
                        'text-xs leading-relaxed',
                        isLight ? 'text-slate-700' : 'text-zinc-300'
                      )}
                    >
                      {ev.description}
                    </p>

                    {ev.type === 'first_investment_activated' && ev.metadata && (
                      <div
                        className={cn(
                          'grid grid-cols-2 gap-2 pt-2 border-t text-xs',
                          isLight ? 'border-blue-200/70' : 'border-white/10'
                        )}
                      >
                        {ev.metadata.planName && (
                          <div>
                            <span className="text-[10px] uppercase font-bold opacity-70 block">
                              Plan
                            </span>
                            <span className="font-bold">{ev.metadata.planName}</span>
                          </div>
                        )}
                        {typeof ev.metadata.amount === 'number' && ev.metadata.amount > 0 && (
                          <div>
                            <span className="text-[10px] uppercase font-bold opacity-70 block">
                              Principal
                            </span>
                            <span className="font-mono font-bold text-[#009e42]">
                              {formatCurrency(ev.metadata.amount)}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div
              className={cn(
                'p-5 rounded-2xl border border-dashed text-center space-y-2',
                isLight
                  ? 'bg-slate-50/70 border-slate-200 text-slate-600'
                  : 'bg-white/[0.02] border-white/10 text-zinc-400'
              )}
            >
              <Info size={20} className="mx-auto opacity-60" />
              <p className="text-xs font-bold">No account milestones on this date</p>
              <p className="text-[11px] leading-relaxed opacity-85">
                {milestones.length > 0
                  ? 'Select a date marked with a green or blue dot—or tap one of the milestone cards above—to inspect its verified timestamp.'
                  : 'Your account milestones will appear here automatically once recorded.'}
              </p>
            </div>
          )}

          {/* Transparency Notice */}
          <div
            className={cn(
              'p-3.5 rounded-2xl border flex items-start gap-2.5 text-[11px] leading-relaxed',
              isLight
                ? 'bg-slate-50 border-slate-200/80 text-slate-600'
                : 'bg-white/[0.03] border-white/10 text-zinc-400'
            )}
          >
            <ShieldCheck size={15} className="text-[#009e42] shrink-0 mt-0.5" />
            <span>
              Milestones reflect verified timestamps from your registration record and approved investment activations only. Pending or unapproved submissions are excluded.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
