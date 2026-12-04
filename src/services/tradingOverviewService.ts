import { useEffect, useMemo, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';
import {
  SecuritiesHoldingRecord,
  SecuritiesOrderRecord,
} from './securitiesData';
import {
  buildRealPnlSeries,
  enrichHoldings,
  EnrichedHoldingPosition,
  normalizeAllTradeRecords,
  NormalizedTradeRecord,
  PnlSeriesPoint,
  RawSecuritiesAuditLog,
} from './tradingOverviewUtils';

export interface TradingOverviewState {
  loading: boolean;
  errors: string[];
  orders: SecuritiesOrderRecord[];
  holdings: SecuritiesHoldingRecord[];
  enrichedPositions: EnrichedHoldingPosition[];
  auditLogs: RawSecuritiesAuditLog[];
  investments: any[];
  transactions: any[];
  records: NormalizedTradeRecord[];
  realizedPnl: number;
  unrealizedPnl: number;
  last7DaysReturnPct: number | null;
  last7DaysPnl: number;
  hasAnyTradingData: boolean;
}

/**
 * Shared read-only Firestore subscription hook for Trading Overview, Homepage Live Trading,
 * and Total Assets performance telemetry.
 *
 * Strictly scoped to `user_id == uid` without composite-index-requiring orderBy clauses.
 * Does NOT mutate any Firestore records or duplicate ROI calculation formulas.
 */
export function useTradingOverviewData(): TradingOverviewState {
  const { user, profile, activeInvestments } = useAuth();
  const uid = user?.uid;

  const [orders, setOrders] = useState<SecuritiesOrderRecord[]>([]);
  const [holdings, setHoldings] = useState<SecuritiesHoldingRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<RawSecuritiesAuditLog[]>([]);
  const [investments, setInvestments] = useState<any[]>([]);
  const [transactions, setTransactions] = useState<any[]>([]);

  const [loadedFlags, setLoadedFlags] = useState({
    orders: false,
    holdings: false,
    audits: false,
    investments: false,
    transactions: false,
  });
  const [sourceErrors, setSourceErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!uid) {
      setOrders([]);
      setHoldings([]);
      setAuditLogs([]);
      setInvestments([]);
      setTransactions([]);
      setLoadedFlags({
        orders: true,
        holdings: true,
        audits: true,
        investments: true,
        transactions: true,
      });
      setSourceErrors({});
      return;
    }

    setLoadedFlags({
      orders: false,
      holdings: false,
      audits: false,
      investments: false,
      transactions: false,
    });

    const markError = (key: string, msg: string) => {
      setSourceErrors((prev) => ({ ...prev, [key]: msg }));
    };

    const unsubOrders = onSnapshot(
      query(collection(db, 'securities_orders'), where('user_id', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as SecuritiesOrderRecord));
        setOrders(list);
        setLoadedFlags((prev) => ({ ...prev, orders: true }));
      },
      (err) => {
        console.warn('[TradingOverview] securities_orders listener error:', err.message);
        markError('orders', err.message);
        setLoadedFlags((prev) => ({ ...prev, orders: true }));
      }
    );

    const unsubHoldings = onSnapshot(
      query(collection(db, 'securities_holdings'), where('user_id', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as SecuritiesHoldingRecord));
        setHoldings(list);
        setLoadedFlags((prev) => ({ ...prev, holdings: true }));
      },
      (err) => {
        console.warn('[TradingOverview] securities_holdings listener error:', err.message);
        markError('holdings', err.message);
        setLoadedFlags((prev) => ({ ...prev, holdings: true }));
      }
    );

    const unsubAudits = onSnapshot(
      query(collection(db, 'securities_audit_logs'), where('user_id', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as RawSecuritiesAuditLog));
        setAuditLogs(list);
        setLoadedFlags((prev) => ({ ...prev, audits: true }));
      },
      (err) => {
        console.warn('[TradingOverview] securities_audit_logs listener error:', err.message);
        markError('audits', err.message);
        setLoadedFlags((prev) => ({ ...prev, audits: true }));
      }
    );

    const unsubInvestments = onSnapshot(
      query(collection(db, 'investments'), where('user_id', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setInvestments(list);
        setLoadedFlags((prev) => ({ ...prev, investments: true }));
      },
      (err) => {
        console.warn('[TradingOverview] investments listener error:', err.message);
        markError('investments', err.message);
        setLoadedFlags((prev) => ({ ...prev, investments: true }));
      }
    );

    const unsubTransactions = onSnapshot(
      query(collection(db, 'transactions'), where('user_id', '==', uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setTransactions(list);
        setLoadedFlags((prev) => ({ ...prev, transactions: true }));
      },
      (err) => {
        console.warn('[TradingOverview] transactions listener error:', err.message);
        markError('transactions', err.message);
        setLoadedFlags((prev) => ({ ...prev, transactions: true }));
      }
    );

    return () => {
      unsubOrders();
      unsubHoldings();
      unsubAudits();
      unsubInvestments();
      unsubTransactions();
    };
  }, [uid]);

  const effectiveInvestments = useMemo(() => {
    if (investments.length > 0) return investments;
    return activeInvestments || [];
  }, [investments, activeInvestments]);

  const enrichedPositions = useMemo(
    () => enrichHoldings(holdings, effectiveInvestments),
    [holdings, effectiveInvestments]
  );

  const totalInvestedBaseline = Number(profile?.total_invested || 0);

  const records = useMemo(
    () =>
      normalizeAllTradeRecords({
        orders,
        holdings,
        auditLogs,
        investments: effectiveInvestments,
        transactions,
        totalInvestedBaseline,
      }),
    [orders, holdings, auditLogs, effectiveInvestments, transactions, totalInvestedBaseline]
  );

  const { realizedPnl, unrealizedPnl, last7DaysPnl, last7DaysReturnPct } = useMemo(() => {
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let realized = 0;
    let last7d = 0;

    for (const r of records) {
      if (r.realizedPnl !== null) {
        realized += r.realizedPnl;
        if (r.createdAtMs >= sevenDaysAgoMs) {
          last7d += r.realizedPnl;
        }
      }
    }

    const unrealized = enrichedPositions.reduce((sum, p) => sum + p.unrealizedPnl, 0);
    const totalPositionsCost = enrichedPositions.reduce((sum, p) => sum + p.costBasis, 0);
    const denominator = totalInvestedBaseline > 0 ? totalInvestedBaseline : totalPositionsCost;

    const pct =
      denominator > 0 && (last7d !== 0 || unrealized !== 0)
        ? parseFloat((((last7d + unrealized) / denominator) * 100).toFixed(2))
        : null;

    return {
      realizedPnl: parseFloat(realized.toFixed(2)),
      unrealizedPnl: parseFloat(unrealized.toFixed(2)),
      last7DaysPnl: parseFloat(last7d.toFixed(2)),
      last7DaysReturnPct: pct,
    };
  }, [records, enrichedPositions, totalInvestedBaseline]);

  const loading =
    Boolean(uid) &&
    (!loadedFlags.orders ||
      !loadedFlags.holdings ||
      !loadedFlags.investments ||
      !loadedFlags.transactions);

  const errors = useMemo(() => Object.values(sourceErrors).filter(Boolean), [sourceErrors]);

  return {
    loading,
    errors,
    orders,
    holdings,
    enrichedPositions,
    auditLogs,
    investments: effectiveInvestments,
    transactions,
    records,
    realizedPnl,
    unrealizedPnl,
    last7DaysReturnPct,
    last7DaysPnl,
    hasAnyTradingData: records.length > 0 || enrichedPositions.length > 0,
  };
}

export function useRealPnlChartSeries(
  records: NormalizedTradeRecord[],
  liveEarnings = 0,
  includeLiveCycle = true
): PnlSeriesPoint[] {
  return useMemo(
    () =>
      buildRealPnlSeries({
        records,
        liveEarnings,
        includeLiveCycle,
      }),
    [records, liveEarnings, includeLiveCycle]
  );
}
