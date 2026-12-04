import {
  findAsset,
  SecuritiesHoldingRecord,
  SecuritiesOrderRecord,
} from './securitiesData';

export type NormalizedTradeSource =
  | 'securities_order'
  | 'roi_harvest'
  | 'investment'
  | 'compound';

export type NormalizedTradeSide = 'buy' | 'sell' | 'roi' | 'allocation';

export type NormalizedTradeStatus =
  | 'open'
  | 'completed'
  | 'pending'
  | 'cancelled'
  | 'failed';

export interface TradeLifecycleEvent {
  id: string;
  stage: string;
  label: string;
  timestamp: string;
  actor?: string;
  detail?: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
}

export interface NormalizedTradeRecord {
  id: string;
  source: NormalizedTradeSource;
  sourceId: string;
  symbol: string;
  assetName: string;
  assetCategory: 'stock' | 'bond' | 'mutual_fund' | 'ai_bot';
  side: NormalizedTradeSide;
  orderType?: string;
  quantity: number | null;
  entryPrice: number | null;
  executionPrice: number | null;
  currentPrice: number | null;
  totalAmount: number;
  fee: number;
  realizedPnl: number | null;
  unrealizedPnl: number | null;
  displayPnl: number | null;
  pnlPercent: number | null;
  status: NormalizedTradeStatus;
  rawStatus: string;
  createdAt: string;
  createdAtMs: number;
  executedAt?: string;
  updatedAt?: string;
  settlementDate?: string;
  notes?: string;
  lifecycle: TradeLifecycleEvent[];
  metadata: Record<string, unknown>;
}

export interface EnrichedHoldingPosition {
  id: string;
  symbol: string;
  name: string;
  assetType: 'stock' | 'bond' | 'mutual_fund' | 'ai_node';
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  costBasis: number;
  marketValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  updatedAt: string;
}

export interface PnlSeriesPoint {
  timestamp: string;
  timestampMs: number;
  label: string;
  cumulativePnl: number;
  eventDelta: number;
  sourceLabel: string;
  isLiveTick?: boolean;
}

export interface DailyTradeSummary {
  dateKey: string;
  totalTrades: number;
  buyExecutions: number;
  sellExecutions: number;
  roiSettlements: number;
  profitableTrades: number;
  losingTrades: number;
  totalRealizedPnl: number;
  openPositions: number;
  completedPositions: number;
}

export type DatePresetFilter =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'custom'
  | 'all';

export type SideFilter = 'all' | 'buy' | 'sell' | 'roi';
export type OutcomeFilter = 'all' | 'profitable' | 'losing';
export type StatusFilter =
  | 'all'
  | 'open'
  | 'completed'
  | 'pending'
  | 'cancelled'
  | 'failed';

export interface TradeFilterOptions {
  datePreset: DatePresetFilter;
  customStartDate?: string;
  customEndDate?: string;
  specificDay?: string; // YYYY-MM-DD local date key
  side: SideFilter;
  outcome: OutcomeFilter;
  status: StatusFilter;
  search?: string;
}

export interface RawSecuritiesAuditLog {
  id: string;
  order_id?: string;
  user_id?: string;
  action?: string;
  actor?: string;
  details?: Record<string, unknown>;
  timestamp?: string;
}

export function toIsoString(raw: unknown): string {
  if (!raw) return '';
  if (typeof raw === 'string') {
    const parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  if (typeof raw === 'number') {
    const parsed = new Date(raw);
    return isNaN(parsed.getTime()) ? '' : parsed.toISOString();
  }
  if (typeof raw === 'object' && raw !== null && 'toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
    const d = (raw as { toDate: () => Date }).toDate();
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }
  if (typeof raw === 'object' && raw !== null && 'seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
    const d = new Date((raw as { seconds: number }).seconds * 1000);
    return isNaN(d.getTime()) ? '' : d.toISOString();
  }
  return '';
}

export function getLocalDateKey(dateInput: Date | string | number): string {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function normalizeOrderStatus(rawStatus: string | undefined): NormalizedTradeStatus {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (s === 'filled' || s === 'completed' || s === 'approved' || s === 'settled') {
    return 'completed';
  }
  if (s === 'partially_filled' || s === 'active' || s === 'open') {
    return 'open';
  }
  if (s === 'pending' || s === 'submitted' || s === 'inactive' || s === 'processing') {
    return 'pending';
  }
  if (s === 'cancelled' || s === 'canceled') {
    return 'cancelled';
  }
  if (s === 'rejected' || s === 'failed' || s === 'declined' || s === 'error') {
    return 'failed';
  }
  return 'pending';
}

function getLatestMarketPrice(symbol: string, fallbackPrice: number): number {
  const asset = findAsset(symbol);
  if (!asset) return fallbackPrice;
  if (asset.type === 'bond') return asset.priceDollars;
  if (asset.type === 'mutual_fund') return asset.nav;
  return asset.price;
}

export function enrichHoldings(
  holdings: SecuritiesHoldingRecord[],
  investments: any[]
): EnrichedHoldingPosition[] {
  const positions: EnrichedHoldingPosition[] = [];

  for (const h of holdings) {
    if (!h || Number(h.quantity) <= 0) continue;
    const latestPrice = getLatestMarketPrice(h.symbol, Number(h.current_price || h.average_price || 0));
    const qty = Number(h.quantity || 0);
    const avgPrice = Number(h.average_price || 0);
    const costBasis = Number(h.total_invested || parseFloat((qty * avgPrice).toFixed(2)));
    const marketValue = parseFloat((qty * latestPrice).toFixed(2));
    const unrealizedPnl = parseFloat((marketValue - costBasis).toFixed(2));
    const unrealizedPnlPct = costBasis > 0 ? parseFloat(((unrealizedPnl / costBasis) * 100).toFixed(2)) : 0;

    positions.push({
      id: h.id,
      symbol: h.symbol,
      name: h.name,
      assetType: h.asset_type,
      quantity: qty,
      averagePrice: avgPrice,
      currentPrice: latestPrice,
      costBasis,
      marketValue,
      unrealizedPnl,
      unrealizedPnlPct,
      updatedAt: toIsoString(h.updated_at),
    });
  }

  for (const inv of investments) {
    if (!inv || inv.status !== 'active') continue;
    const amount = Number(inv.amount || 0);
    const earned = Number(inv.total_earned || 0);
    positions.push({
      id: `inv_${inv.id}`,
      symbol: String(inv.plan_name || inv.plan_id || 'AI NODE').toUpperCase(),
      name: `${inv.plan_name || 'AI Trading'} Active Allocation`,
      assetType: 'ai_node',
      quantity: 1,
      averagePrice: amount,
      currentPrice: amount + earned,
      costBasis: amount,
      marketValue: amount + earned,
      unrealizedPnl: earned,
      unrealizedPnlPct: amount > 0 ? parseFloat(((earned / amount) * 100).toFixed(2)) : 0,
      updatedAt: toIsoString(inv.activated_at || inv.created_at),
    });
  }

  return positions;
}

function formatAuditActionLabel(action: string | undefined): string {
  if (!action) return 'Order Event Recorded';
  return action
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getAuditTone(action: string | undefined): TradeLifecycleEvent['tone'] {
  const a = String(action || '').toLowerCase();
  if (a.includes('fill') || a.includes('complete') || a.includes('execut') || a.includes('approv')) {
    return 'success';
  }
  if (a.includes('cancel')) return 'warning';
  if (a.includes('reject') || a.includes('fail')) return 'danger';
  return 'info';
}

export function normalizeAllTradeRecords(params: {
  orders: SecuritiesOrderRecord[];
  holdings: SecuritiesHoldingRecord[];
  auditLogs: RawSecuritiesAuditLog[];
  investments: any[];
  transactions: any[];
  totalInvestedBaseline?: number;
}): NormalizedTradeRecord[] {
  const { orders, holdings, auditLogs, investments, transactions, totalInvestedBaseline = 0 } = params;

  const holdingsBySymbol = new Map<string, SecuritiesHoldingRecord>();
  for (const h of holdings) {
    if (h?.symbol) holdingsBySymbol.set(h.symbol.toUpperCase(), h);
  }

  const auditsByOrderId = new Map<string, RawSecuritiesAuditLog[]>();
  for (const log of auditLogs) {
    if (!log?.order_id) continue;
    const arr = auditsByOrderId.get(log.order_id) || [];
    arr.push(log);
    auditsByOrderId.set(log.order_id, arr);
  }

  // First pass: compute FIFO/weighted average realized P&L across filled securities orders per symbol
  const chronologicalOrders = [...orders].sort((a, b) => {
    const tA = new Date(a.execution_time || a.created_at || 0).getTime();
    const tB = new Date(b.execution_time || b.created_at || 0).getTime();
    return tA - tB;
  });

  const costBasisPool = new Map<string, { qty: number; totalCost: number }>();
  const computedSellRealizedPnl = new Map<string, { pnl: number; pct: number | null; entryAvg: number }>();

  for (const ord of chronologicalOrders) {
    if (ord.status !== 'filled') continue;
    const sym = String(ord.symbol || '').toUpperCase();
    const qty = Number(ord.quantity || 0);
    const execPrice = Number(ord.execution_price ?? ord.price ?? 0);
    const pool = costBasisPool.get(sym) || { qty: 0, totalCost: 0 };

    if (ord.side === 'buy') {
      pool.qty += qty;
      pool.totalCost += Number(ord.total_amount || qty * execPrice);
      costBasisPool.set(sym, pool);
    } else if (ord.side === 'sell') {
      if (pool.qty > 0 && qty > 0) {
        const avgEntry = pool.totalCost / pool.qty;
        const matchedQty = Math.min(qty, pool.qty);
        const costOfSold = avgEntry * matchedQty;
        const proceeds = Number(ord.total_amount || qty * execPrice) * (matchedQty / qty);
        const realized = parseFloat((proceeds - costOfSold - Number(ord.fee || 0)).toFixed(2));
        const pct = costOfSold > 0 ? parseFloat(((realized / costOfSold) * 100).toFixed(2)) : null;
        computedSellRealizedPnl.set(ord.id, { pnl: realized, pct, entryAvg: parseFloat(avgEntry.toFixed(4)) });
        pool.qty = Math.max(0, pool.qty - matchedQty);
        pool.totalCost = Math.max(0, pool.totalCost - costOfSold);
        costBasisPool.set(sym, pool);
      }
    }
  }

  const normalized: NormalizedTradeRecord[] = [];

  // 1. Securities orders
  for (const ord of orders) {
    const createdIso = toIsoString(ord.created_at) || new Date(0).toISOString();
    const execIso = toIsoString(ord.execution_time);
    const updatedIso = toIsoString(ord.updated_at);
    const sym = String(ord.symbol || '').toUpperCase();
    const holding = holdingsBySymbol.get(sym);
    const execPrice = Number(ord.execution_price ?? ord.price ?? 0);
    const latestPrice = getLatestMarketPrice(sym, execPrice);
    const status = normalizeOrderStatus(ord.status);

    let realizedPnl: number | null = null;
    let unrealizedPnl: number | null = null;
    let displayPnl: number | null = null;
    let pnlPercent: number | null = null;
    let entryPrice: number | null = ord.side === 'buy' ? execPrice : null;

    if (ord.side === 'sell' && ord.status === 'filled') {
      const calc = computedSellRealizedPnl.get(ord.id);
      if (calc) {
        realizedPnl = calc.pnl;
        displayPnl = calc.pnl;
        pnlPercent = calc.pct;
        entryPrice = calc.entryAvg;
      }
    } else if (ord.side === 'buy' && ord.status === 'filled' && holding && holding.quantity > 0) {
      const diff = parseFloat(((latestPrice - execPrice) * Number(ord.quantity || 0)).toFixed(2));
      unrealizedPnl = diff;
      displayPnl = diff;
      pnlPercent = execPrice > 0 ? parseFloat((((latestPrice - execPrice) / execPrice) * 100).toFixed(2)) : null;
    }

    // Build honest lifecycle from stored fields + matching audit logs
    const lifecycle: TradeLifecycleEvent[] = [];
    if (createdIso) {
      lifecycle.push({
        id: `${ord.id}_created`,
        stage: ord.order_type === 'market' ? 'initiated' : 'submitted',
        label: `Order Submitted (${ord.side.toUpperCase()} ${ord.order_type.toUpperCase()})`,
        timestamp: createdIso,
        actor: ord.user_email,
        detail: `${ord.quantity} ${sym} @ $${Number(ord.price || 0).toFixed(2)}`,
        tone: 'info',
      });
    }
    if (execIso) {
      lifecycle.push({
        id: `${ord.id}_executed`,
        stage: 'executed',
        label: 'Execution Recorded',
        timestamp: execIso,
        detail: `Executed at $${execPrice.toFixed(2)} (${ord.total_amount.toLocaleString('en-US', { style: 'currency', currency: 'USD' })})`,
        tone: 'success',
      });
    }
    const orderAudits = auditsByOrderId.get(ord.id) || [];
    for (const log of orderAudits) {
      const logIso = toIsoString(log.timestamp);
      if (!logIso) continue;
      // Avoid duplicating exact initial order_placed timestamp if same action
      if (log.action?.startsWith('order_placed_') && Math.abs(new Date(logIso).getTime() - new Date(createdIso).getTime()) < 5000) {
        continue;
      }
      lifecycle.push({
        id: log.id || `${ord.id}_audit_${logIso}`,
        stage: log.action || 'audit',
        label: formatAuditActionLabel(log.action),
        timestamp: logIso,
        actor: log.actor,
        detail: log.details ? JSON.stringify(log.details) : undefined,
        tone: getAuditTone(log.action),
      });
    }
    if (updatedIso && updatedIso !== execIso && updatedIso !== createdIso) {
      lifecycle.push({
        id: `${ord.id}_updated`,
        stage: ord.status,
        label: `Status Updated: ${ord.status.toUpperCase()}`,
        timestamp: updatedIso,
        detail: ord.notes,
        tone: status === 'cancelled' ? 'warning' : status === 'failed' ? 'danger' : 'neutral',
      });
    }
    lifecycle.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    normalized.push({
      id: `sec_${ord.id}`,
      source: 'securities_order',
      sourceId: ord.id,
      symbol: sym,
      assetName: ord.name || sym,
      assetCategory: ord.asset_type || 'stock',
      side: ord.side,
      orderType: ord.order_type,
      quantity: Number(ord.quantity || 0),
      entryPrice,
      executionPrice: execPrice,
      currentPrice: latestPrice,
      totalAmount: Number(ord.total_amount || 0),
      fee: Number(ord.fee || 0),
      realizedPnl,
      unrealizedPnl,
      displayPnl,
      pnlPercent,
      status,
      rawStatus: ord.status,
      createdAt: createdIso,
      createdAtMs: new Date(createdIso).getTime(),
      executedAt: execIso || undefined,
      updatedAt: updatedIso || undefined,
      settlementDate: toIsoString(ord.settlement_date) || undefined,
      notes: ord.notes,
      lifecycle,
      metadata: {
        orderType: ord.order_type,
        assetType: ord.asset_type,
        limitPrice: ord.limit_price,
        stopPrice: ord.stop_price,
      },
    });
  }

  // 2. ROI Harvests from transactions
  for (const tx of transactions) {
    if (!tx) continue;
    const txType = String(tx.type || '').toLowerCase();
    if (txType !== 'roi_harvest' && txType !== 'compound') continue;

    const createdIso = toIsoString(tx.created_at || tx.timestamp);
    if (!createdIso) continue;
    const amt = Number(tx.amount || 0);
    const txStatus = normalizeOrderStatus(tx.status || 'approved');
    const isRoi = txType === 'roi_harvest';

    const pct =
      isRoi && totalInvestedBaseline > 0
        ? parseFloat(((amt / totalInvestedBaseline) * 100).toFixed(2))
        : null;

    const lifecycle: TradeLifecycleEvent[] = [
      {
        id: `${tx.id}_recorded`,
        stage: isRoi ? 'settled' : 'compounded',
        label: isRoi ? 'ROI Cycle Settlement Credited' : 'Profits Compounded to Active Node',
        timestamp: createdIso,
        detail: tx.description || (isRoi ? 'Automated ROI yield payout' : 'Reinvested balance'),
        tone: txStatus === 'completed' ? 'success' : txStatus === 'failed' ? 'danger' : 'info',
      },
    ];

    normalized.push({
      id: `tx_${tx.id}`,
      source: isRoi ? 'roi_harvest' : 'compound',
      sourceId: tx.id,
      symbol: isRoi ? 'AI ROI' : 'COMPOUND',
      assetName: tx.description || (isRoi ? 'Automated Daily ROI Settlement' : 'Automated Balance Compound'),
      assetCategory: 'ai_bot',
      side: isRoi ? 'roi' : 'allocation',
      orderType: tx.type_detail || txType,
      quantity: null,
      entryPrice: null,
      executionPrice: null,
      currentPrice: null,
      totalAmount: amt,
      fee: 0,
      realizedPnl: isRoi && txStatus === 'completed' ? amt : null,
      unrealizedPnl: null,
      displayPnl: isRoi ? amt : null,
      pnlPercent: pct,
      status: txStatus,
      rawStatus: String(tx.status || 'approved'),
      createdAt: createdIso,
      createdAtMs: new Date(createdIso).getTime(),
      notes: tx.description,
      lifecycle,
      metadata: {
        type: tx.type,
        typeDetail: tx.type_detail,
      },
    });
  }

  // 3. Investments (AI Node allocations)
  for (const inv of investments) {
    if (!inv) continue;
    const createdIso = toIsoString(inv.activated_at || inv.created_at || inv.timestamp);
    if (!createdIso) continue;

    const rawInvStatus = String(inv.status || 'pending').toLowerCase();
    const status: NormalizedTradeStatus =
      rawInvStatus === 'active'
        ? 'open'
        : rawInvStatus === 'completed'
        ? 'completed'
        : normalizeOrderStatus(rawInvStatus);

    const amount = Number(inv.amount || 0);
    const totalEarned = typeof inv.total_earned === 'number' ? Number(inv.total_earned) : null;
    const pct =
      totalEarned !== null && amount > 0
        ? parseFloat(((totalEarned / amount) * 100).toFixed(2))
        : null;

    const lifecycle: TradeLifecycleEvent[] = [];
    const subIso = toIsoString(inv.created_at);
    if (subIso) {
      lifecycle.push({
        id: `${inv.id}_created`,
        stage: 'initiated',
        label: 'Node Allocation Submitted',
        timestamp: subIso,
        detail: `${inv.plan_name || 'Trading Plan'} — $${amount.toLocaleString()}`,
        tone: 'info',
      });
    }
    const actIso = toIsoString(inv.activated_at);
    if (actIso && actIso !== subIso) {
      lifecycle.push({
        id: `${inv.id}_activated`,
        stage: 'open',
        label: 'AI Trading Node Activated',
        timestamp: actIso,
        detail: `Status: ${inv.status}`,
        tone: 'success',
      });
    }
    const compIso = toIsoString(inv.completed_at);
    if (compIso) {
      lifecycle.push({
        id: `${inv.id}_completed`,
        stage: 'completed',
        label: 'Allocation Cycle Completed',
        timestamp: compIso,
        detail: totalEarned !== null ? `Final recorded yield: $${totalEarned.toFixed(2)}` : undefined,
        tone: 'success',
      });
    }
    lifecycle.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

    normalized.push({
      id: `inv_${inv.id}`,
      source: 'investment',
      sourceId: inv.id,
      symbol: String(inv.plan_name || inv.plan_id || 'AI NODE').toUpperCase(),
      assetName: `${inv.plan_name || 'Trading'} Node Allocation`,
      assetCategory: 'ai_bot',
      side: 'allocation',
      orderType: 'node_allocation',
      quantity: 1,
      entryPrice: amount,
      executionPrice: amount,
      currentPrice: totalEarned !== null ? amount + totalEarned : amount,
      totalAmount: amount,
      fee: 0,
      realizedPnl: status === 'completed' ? totalEarned : null,
      unrealizedPnl: status === 'open' ? totalEarned : null,
      displayPnl: totalEarned,
      pnlPercent: pct,
      status,
      rawStatus: rawInvStatus,
      createdAt: createdIso,
      createdAtMs: new Date(createdIso).getTime(),
      executedAt: actIso || undefined,
      notes: inv.notes,
      lifecycle,
      metadata: {
        planId: inv.plan_id,
        planName: inv.plan_name,
        roiRate: inv.roi,
      },
    });
  }

  normalized.sort((a, b) => b.createdAtMs - a.createdAtMs);
  return normalized;
}

export function filterTradeRecords(
  records: NormalizedTradeRecord[],
  filters: TradeFilterOptions
): NormalizedTradeRecord[] {
  const now = new Date();
  const todayKey = getLocalDateKey(now);
  const yestDate = new Date(now);
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterdayKey = getLocalDateKey(yestDate);

  const sevenDaysAgoMs = now.getTime() - 7 * 24 * 60 * 60 * 1000;
  const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  let customStartMs = 0;
  let customEndMs = Number.MAX_SAFE_INTEGER;
  if (filters.datePreset === 'custom') {
    if (filters.customStartDate) {
      const d = new Date(`${filters.customStartDate}T00:00:00`);
      if (!isNaN(d.getTime())) customStartMs = d.getTime();
    }
    if (filters.customEndDate) {
      const d = new Date(`${filters.customEndDate}T23:59:59.999`);
      if (!isNaN(d.getTime())) customEndMs = d.getTime();
    }
  }

  const searchQ = (filters.search || '').trim().toLowerCase();

  return records.filter((rec) => {
    if (filters.specificDay) {
      if (getLocalDateKey(rec.createdAt) !== filters.specificDay) return false;
    } else if (filters.datePreset === 'today') {
      if (getLocalDateKey(rec.createdAt) !== todayKey) return false;
    } else if (filters.datePreset === 'yesterday') {
      if (getLocalDateKey(rec.createdAt) !== yesterdayKey) return false;
    } else if (filters.datePreset === '7d') {
      if (rec.createdAtMs < sevenDaysAgoMs) return false;
    } else if (filters.datePreset === '30d') {
      if (rec.createdAtMs < thirtyDaysAgoMs) return false;
    } else if (filters.datePreset === 'custom') {
      if (rec.createdAtMs < customStartMs || rec.createdAtMs > customEndMs) return false;
    }

    if (filters.side !== 'all' && rec.side !== filters.side) return false;

    if (filters.status !== 'all' && rec.status !== filters.status) return false;

    if (filters.outcome === 'profitable') {
      if (rec.displayPnl === null || rec.displayPnl <= 0) return false;
    } else if (filters.outcome === 'losing') {
      if (rec.displayPnl === null || rec.displayPnl >= 0) return false;
    }

    if (searchQ) {
      const hay = `${rec.symbol} ${rec.assetName} ${rec.sourceId} ${rec.rawStatus} ${rec.notes || ''}`.toLowerCase();
      if (!hay.includes(searchQ)) return false;
    }

    return true;
  });
}

export function computeDailySummary(
  records: NormalizedTradeRecord[],
  dateKey: string
): DailyTradeSummary {
  const dayRecords = records.filter((r) => getLocalDateKey(r.createdAt) === dateKey);

  let buyExecutions = 0;
  let sellExecutions = 0;
  let roiSettlements = 0;
  let profitableTrades = 0;
  let losingTrades = 0;
  let totalRealizedPnl = 0;
  let openPositions = 0;
  let completedPositions = 0;

  for (const r of dayRecords) {
    if (r.side === 'buy') buyExecutions++;
    if (r.side === 'sell') sellExecutions++;
    if (r.side === 'roi') roiSettlements++;

    if (r.status === 'open') openPositions++;
    if (r.status === 'completed') completedPositions++;

    const effectivePnl = r.realizedPnl !== null ? r.realizedPnl : r.displayPnl;
    if (r.realizedPnl !== null) {
      totalRealizedPnl += r.realizedPnl;
    }
    if (effectivePnl !== null) {
      if (effectivePnl > 0) profitableTrades++;
      else if (effectivePnl < 0) losingTrades++;
    }
  }

  return {
    dateKey,
    totalTrades: dayRecords.length,
    buyExecutions,
    sellExecutions,
    roiSettlements,
    profitableTrades,
    losingTrades,
    totalRealizedPnl: parseFloat(totalRealizedPnl.toFixed(2)),
    openPositions,
    completedPositions,
  };
}

/**
 * Builds a chronological cumulative P&L progression curve strictly from
 * real realized events (`roi_harvest`, realized securities sells) plus the
 * real current active cycle liveEarnings tick (when > 0).
 * Never fabricates upward curves or simulated ticks.
 */
export function buildRealPnlSeries(params: {
  records: NormalizedTradeRecord[];
  liveEarnings?: number;
  unrealizedHoldingsPnl?: number;
  includeLiveCycle?: boolean;
}): PnlSeriesPoint[] {
  const { records, liveEarnings = 0, includeLiveCycle = true } = params;

  const realizedEvents = records
    .filter((r) => r.status === 'completed' && r.realizedPnl !== null && r.realizedPnl !== 0)
    .sort((a, b) => a.createdAtMs - b.createdAtMs);

  const points: PnlSeriesPoint[] = [];
  let running = 0;

  if (realizedEvents.length > 0) {
    // Baseline point right before first recorded P&L event
    const firstMs = realizedEvents[0].createdAtMs;
    points.push({
      timestamp: new Date(firstMs - 1000).toISOString(),
      timestampMs: firstMs - 1000,
      label: 'Start',
      cumulativePnl: 0,
      eventDelta: 0,
      sourceLabel: 'Baseline',
    });

    for (const ev of realizedEvents) {
      const delta = Number(ev.realizedPnl || 0);
      running = parseFloat((running + delta).toFixed(2));
      const d = new Date(ev.createdAt);
      points.push({
        timestamp: ev.createdAt,
        timestampMs: ev.createdAtMs,
        label: isNaN(d.getTime())
          ? ''
          : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        cumulativePnl: running,
        eventDelta: delta,
        sourceLabel: `${ev.symbol} (${ev.side.toUpperCase()})`,
      });
    }
  }

  if (includeLiveCycle && liveEarnings > 0) {
    const now = new Date();
    const totalWithLive = parseFloat((running + liveEarnings).toFixed(2));
    if (points.length === 0) {
      points.push({
        timestamp: new Date(now.getTime() - 60000).toISOString(),
        timestampMs: now.getTime() - 60000,
        label: 'Cycle Start',
        cumulativePnl: 0,
        eventDelta: 0,
        sourceLabel: 'Current Cycle',
      });
    }
    points.push({
      timestamp: now.toISOString(),
      timestampMs: now.getTime(),
      label: 'Live',
      cumulativePnl: totalWithLive,
      eventDelta: parseFloat(liveEarnings.toFixed(2)),
      sourceLabel: 'Active AI Cycle Accrual',
      isLiveTick: true,
    });
  }

  return points;
}
