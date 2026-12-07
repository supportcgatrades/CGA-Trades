import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { toast } from 'sonner';
import { auth, db } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import {
  getTradingSystemMarketSnapshot,
  MARKET_DEFINITIONS,
  saveManualMarketOverrides,
  subscribeToMarketHolidayOverrides,
  type ManualMarketOverride,
  type MarketId,
} from '../../services/marketHolidayService';

interface AuditLogEntry {
  id: string;
  action: string;
  actorEmail: string;
  details: Record<string, any>;
  timestampMs?: number;
}

const TRADITIONAL_MARKET_OPTIONS: Array<{ id: Exclude<MarketId, 'CRYPTO'>; label: string }> = [
  { id: 'US_EQUITIES', label: 'US Equities & Indices (NYSE / NASDAQ)' },
  { id: 'UK_EQUITIES', label: 'UK Equities (LSE)' },
  { id: 'EU_EQUITIES', label: 'EU Equities & Indices (GER40 / Xetra)' },
  { id: 'US_BONDS', label: 'US Bonds & Fixed Income (SIFMA)' },
  { id: 'FOREX', label: 'Global Foreign Exchange (FX)' },
  { id: 'COMMODITIES', label: 'Commodities & Metals (COMEX / LBMA)' },
];

export default function MarketHolidayPanel({ canEdit = true }: { canEdit?: boolean }) {
  const [overrides, setOverrides] = useState<ManualMarketOverride[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const [probeDateInput, setProbeDateInput] = useState<string>('');

  // Form state for manual market closure override
  const [selectedMarket, setSelectedMarket] = useState<Exclude<MarketId, 'CRYPTO'>>('US_EQUITIES');
  const [overrideDate, setOverrideDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [sessionType, setSessionType] = useState<'full_day' | 'half_day'>('full_day');
  const [closeTimeHHMM, setCloseTimeHHMM] = useState<string>('13:00');
  const [reason, setReason] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const unsubOverrides = subscribeToMarketHolidayOverrides(setOverrides);

    let unsubLogs = () => {};
    try {
      const logsQ = query(
        collection(db, 'market_holiday_audit_logs'),
        orderBy('timestampMs', 'desc'),
        limit(20)
      );
      unsubLogs = onSnapshot(
        logsQ,
        (snap) => {
          setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
        },
        () => {}
      );
    } catch {}

    const timer = setInterval(() => {
      setNowTick(new Date());
    }, 30000);

    return () => {
      unsubOverrides();
      unsubLogs();
      clearInterval(timer);
    };
  }, []);

  const evaluatedDate = useMemo(() => {
    if (!probeDateInput) return nowTick;
    const parsed = new Date(`${probeDateInput}T14:00:00Z`);
    return Number.isNaN(parsed.getTime()) ? nowTick : parsed;
  }, [probeDateInput, nowTick]);

  const snapshot = useMemo(
    () => getTradingSystemMarketSnapshot(evaluatedDate, overrides),
    [evaluatedDate, overrides]
  );

  const actorEmail = auth.currentUser?.email || 'cipher-admin';
  const actorUid = auth.currentUser?.uid || '';

  const handleAddOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) {
      toast.error('You do not have permission to modify market holiday overrides.');
      return;
    }
    if (!overrideDate || !reason.trim()) {
      toast.error('Please enter a market-local date and a clear reason for the closure override.');
      return;
    }
    setIsSaving(true);
    try {
      const nextItem: ManualMarketOverride = {
        id: `mho_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        marketId: selectedMarket,
        dateYmd: overrideDate,
        sessionType,
        closeTimeHHMM: sessionType === 'half_day' ? closeTimeHHMM : undefined,
        reason: reason.trim(),
        active: true,
        createdBy: actorEmail,
        createdAtMs: Date.now(),
      };
      const updated = [nextItem, ...overrides];
      await saveManualMarketOverrides(updated, {
        action: 'override_added',
        actorEmail,
        actorUid,
        details: {
          marketId: nextItem.marketId,
          dateYmd: nextItem.dateYmd,
          sessionType: nextItem.sessionType,
          closeTimeHHMM: nextItem.closeTimeHHMM || null,
          reason: nextItem.reason,
        },
      });
      setReason('');
      toast.success(`Manual market closure saved for ${MARKET_DEFINITIONS[selectedMarket].name} on ${overrideDate}.`);
    } catch (err: any) {
      toast.error('Failed to save manual market override: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleOverride = async (target: ManualMarketOverride) => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const updated = overrides.map((o) =>
        o.id === target.id ? { ...o, active: !o.active } : o
      );
      await saveManualMarketOverrides(updated, {
        action: 'override_toggled',
        actorEmail,
        actorUid,
        details: {
          overrideId: target.id,
          marketId: target.marketId,
          dateYmd: target.dateYmd,
          active: !target.active,
        },
      });
      toast.success(`Override ${!target.active ? 'activated' : 'paused'}.`);
    } catch (err: any) {
      toast.error('Failed to update override: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteOverride = async (target: ManualMarketOverride) => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const updated = overrides.filter((o) => o.id !== target.id);
      await saveManualMarketOverrides(updated, {
        action: 'override_removed',
        actorEmail,
        actorUid,
        details: {
          overrideId: target.id,
          marketId: target.marketId,
          dateYmd: target.dateYmd,
          reason: target.reason,
        },
      });
      toast.success('Manual closure override removed.');
    } catch (err: any) {
      toast.error('Failed to remove override: ' + (err?.message || 'Unknown error'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      data-testid="admin-market-holiday-panel"
      className="p-6 bg-white/[0.02] border border-white/10 rounded-[28px] space-y-6"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Calendar size={18} className="text-aura-lime" />
            <h3 className="text-sm font-black uppercase tracking-[0.18em] text-white">
              Financial-Market Holiday Detection &amp; Restrictions
            </h3>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              <CheckCircle2 size={11} /> {snapshot.syncStatus}
            </span>
          </div>
          <p className="text-[11px] text-white/60">
            Today (UTC): <span className="font-mono text-white font-bold">{snapshot.utcDateYmd}</span>
            {probeDateInput && (
              <span className="ml-2 text-amber-300 font-bold">
                • Previewing Calendar Date: {probeDateInput}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10">
            <span className="text-[10px] font-bold uppercase tracking-wider text-white/60">
              Calendar Preview:
            </span>
            <input
              type="date"
              value={probeDateInput}
              onChange={(e) => setProbeDateInput(e.target.value)}
              className="bg-transparent text-xs text-white font-mono outline-none"
              aria-label="Preview Holiday Calendar Date"
            />
            {probeDateInput && (
              <button
                type="button"
                onClick={() => setProbeDateInput('')}
                className="text-[10px] font-bold text-aura-lime hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setNowTick(new Date())}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-white cursor-pointer"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {/* Cryptocurrency 24/7 + Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
              Cryptocurrency Desk
            </span>
            <Activity size={14} className="text-emerald-400" />
          </div>
          <p className="text-xs font-black text-white">24/7 Operational</p>
          <p className="text-[10px] text-emerald-200/80">
            {snapshot.cryptoStatus.instruments.length} crypto pairs unaffected by exchange holidays
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-white/50 block">
            Detected Holidays Today
          </span>
          <p className="text-xl font-black font-mono text-amber-300">
            {snapshot.detectedHolidaysToday.length}
          </p>
          <p className="text-[10px] text-white/55 truncate">
            {snapshot.detectedHolidaysToday.length > 0
              ? snapshot.detectedHolidaysToday.map((h) => h.holidayName).join(', ')
              : 'No active exchange holidays'}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-white/50 block">
            Markets Operational
          </span>
          <p className="text-xl font-black font-mono text-aura-lime">
            {snapshot.operationalMarkets.length}/{snapshot.marketStatuses.length}
          </p>
          <p className="text-[10px] text-white/55 truncate">
            {snapshot.operationalMarkets.join(', ')}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-1">
          <span className="text-[10px] font-black uppercase tracking-widest text-white/50 block">
            Restricted Instruments
          </span>
          <p className="text-xl font-black font-mono text-rose-300">
            {snapshot.affectedInstruments.length}
          </p>
          <p className="text-[10px] text-white/55 truncate">
            {snapshot.affectedInstruments.length > 0
              ? snapshot.affectedInstruments.slice(0, 6).join(', ')
              : 'None restricted at current market time'}
          </p>
        </div>
      </div>

      {/* Live Multi-Market Status Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {snapshot.marketStatuses.map((m) => (
          <div
            key={m.marketId}
            className={cn(
              'p-4 rounded-2xl border space-y-2',
              m.canExecute
                ? 'bg-white/[0.02] border-emerald-500/20'
                : m.isHoliday || m.isManualOverride
                ? 'bg-rose-500/[0.06] border-rose-500/30'
                : 'bg-amber-500/[0.04] border-amber-500/20'
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-black text-white truncate">{m.marketName}</p>
                <p className="text-[10px] text-white/50 truncate">
                  {m.exchangeLabel} • {m.marketLocalDate} {m.marketLocalTime} ({m.timezone})
                </p>
              </div>
              <span
                className={cn(
                  'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border shrink-0',
                  m.sessionStatus === 'crypto_24_7' || m.sessionStatus === 'open'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : m.sessionStatus === 'half_day_open'
                    ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    : m.isHoliday || m.isManualOverride
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : 'bg-white/10 text-white/65 border-white/15'
                )}
              >
                {m.sessionStatus === 'crypto_24_7'
                  ? '24/7 Active'
                  : m.sessionStatus === 'open'
                  ? 'Open'
                  : m.sessionStatus === 'half_day_open'
                  ? 'Half-Day Open'
                  : m.sessionStatus === 'half_day_closed'
                  ? 'Half-Day Closed'
                  : m.sessionStatus === 'manual_override_closed'
                  ? 'Admin Closed'
                  : m.sessionStatus === 'holiday_closed'
                  ? 'Holiday Closed'
                  : m.sessionStatus === 'weekend_closed'
                  ? 'Weekend'
                  : 'After Hours'}
              </span>
            </div>

            {m.holidayName && (
              <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1.5">
                <AlertTriangle size={12} className="shrink-0" />
                <span className="truncate">{m.holidayName}</span>
              </p>
            )}

            <p className="text-[11px] text-white/70 leading-snug">{m.reason}</p>

            <div className="flex flex-wrap gap-1 pt-1">
              {m.instruments.slice(0, 6).map((sym) => (
                <span
                  key={sym}
                  className={cn(
                    'text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border',
                    m.canExecute
                      ? 'bg-emerald-500/10 text-emerald-200 border-emerald-500/20'
                      : 'bg-white/5 text-white/55 border-white/10 line-through'
                  )}
                >
                  {sym}
                </span>
              ))}
              {m.instruments.length > 6 && (
                <span className="text-[9px] font-mono text-white/45 px-1">
                  +{m.instruments.length - 6} more
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Two-Column Lower Section: Upcoming Exchange Holidays + Manual Override Controls & Audit Log */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Upcoming Holidays */}
        <div className="p-4 rounded-2xl bg-black/25 border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
              <Clock size={14} className="text-aura-lime" /> Upcoming Recognized Holidays (Next 45 Days)
            </h4>
            <span className="text-[10px] font-mono text-white/45">
              {snapshot.upcomingHolidays.length} events
            </span>
          </div>

          {snapshot.upcomingHolidays.length === 0 ? (
            <p className="text-xs text-white/50 py-6 text-center">
              No traditional exchange holidays scheduled in the next 45 days.
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto divide-y divide-white/10 pr-1">
              {snapshot.upcomingHolidays.map((item, idx) => (
                <div key={`${item.marketId}_${item.dateYmd}_${idx}`} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-white truncate">{item.name}</p>
                    <p className="text-[10px] text-white/55">
                      {item.marketName} • <span className="font-mono">{item.dateYmd}</span>
                      {item.source === 'manual_override' && ' • Admin Override'}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'text-[9px] font-black uppercase px-2 py-0.5 rounded-full border shrink-0',
                      item.kind === 'half_day'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    )}
                  >
                    {item.kind === 'half_day'
                      ? `Early Close ${item.closeTimeHHMM || ''}`
                      : 'Full Day Closed'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Manual Closure Override Form + Active Overrides + Audit Trail */}
        <div className="p-4 rounded-2xl bg-black/25 border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
              <Lock size={14} className="text-amber-300" /> Declare Manual Market Closure (Auditable)
            </h4>
            <ShieldCheck size={14} className="text-emerald-400" />
          </div>

          {canEdit && (
          <form onSubmit={handleAddOverride} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={selectedMarket}
                onChange={(e) => setSelectedMarket(e.target.value as Exclude<MarketId, 'CRYPTO'>)}
                className="bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-aura-lime"
              >
                {TRADITIONAL_MARKET_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#0b0e14] text-white">
                    {opt.label}
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={overrideDate}
                onChange={(e) => setOverrideDate(e.target.value)}
                required
                className="bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-aura-lime"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value as 'full_day' | 'half_day')}
                className="bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-aura-lime"
              >
                <option value="full_day" className="bg-[#0b0e14] text-white">
                  Full-Day Closure
                </option>
                <option value="half_day" className="bg-[#0b0e14] text-white">
                  Shortened Half-Day Session
                </option>
              </select>

              {sessionType === 'half_day' && (
                <input
                  type="time"
                  value={closeTimeHHMM}
                  onChange={(e) => setCloseTimeHHMM(e.target.value)}
                  className="bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-aura-lime"
                />
              )}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Closure reason (e.g., Special Exchange Proclamation / Circuit Halt)..."
                className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/40 outline-none focus:border-aura-lime"
              />
              <button
                type="submit"
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-aura-lime text-aura-black font-black text-xs uppercase tracking-wider hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
              >
                <Plus size={14} /> Add Closure
              </button>
            </div>
          </form>
          )}

          {overrides.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-white/10">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/55">
                Configured Manual Overrides ({overrides.length})
              </p>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {overrides.map((ov) => (
                  <div
                    key={ov.id}
                    className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-white truncate">
                        {ov.marketId} • {ov.dateYmd} ({ov.sessionType === 'half_day' ? `Early ${ov.closeTimeHHMM}` : 'Full Day'})
                      </p>
                      <p className="text-[10px] text-white/55 truncate">
                        {ov.reason} • By {ov.createdBy}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleOverride(ov)}
                        disabled={!canEdit || isSaving}
                        className={cn(
                          'px-2 py-1 rounded-lg text-[10px] font-bold uppercase border',
                          canEdit ? 'cursor-pointer' : 'opacity-60 cursor-default',
                          ov.active
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-white/5 text-white/45 border-white/10'
                        )}
                      >
                        {ov.active ? 'Active' : 'Paused'}
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => handleDeleteOverride(ov)}
                          disabled={isSaving}
                          className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                          title="Remove override"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {auditLogs.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-white/10">
              <p className="text-[10px] font-black uppercase tracking-widest text-white/45">
                Recent Override Audit Log
              </p>
              <div className="max-h-24 overflow-y-auto space-y-1 text-[10px] text-white/60">
                {auditLogs.slice(0, 6).map((log) => (
                  <p key={log.id} className="truncate font-mono">
                    {log.timestampMs ? new Date(log.timestampMs).toLocaleString() : 'Recent'} •{' '}
                    <span className="text-white/85">{log.action}</span> • {log.actorEmail} ({log.details?.marketId}{' '}
                    {log.details?.dateYmd})
                  </p>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
