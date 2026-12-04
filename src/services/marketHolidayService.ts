import { collection, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type MarketId =
  | 'CRYPTO'
  | 'US_EQUITIES'
  | 'UK_EQUITIES'
  | 'EU_EQUITIES'
  | 'US_BONDS'
  | 'FOREX'
  | 'COMMODITIES';

export type MarketSessionStatus =
  | 'crypto_24_7'
  | 'open'
  | 'half_day_open'
  | 'half_day_closed'
  | 'holiday_closed'
  | 'manual_override_closed'
  | 'weekend_closed'
  | 'after_hours';

export interface MarketCalendarDefinition {
  id: MarketId;
  name: string;
  exchangeLabel: string;
  timezone: string;
  timezoneLabel: string;
  assetClass: 'crypto' | 'stock' | 'bond' | 'mutual_fund' | 'forex' | 'commodity' | 'index';
  instruments: string[];
}

export interface HolidayRuleMatch {
  name: string;
  kind: 'full_day' | 'half_day';
  openMinutes?: number;
  closeMinutes?: number;
  source: 'exchange_calendar' | 'manual_override';
  reason?: string;
}

export interface ManualMarketOverride {
  id: string;
  marketId: Exclude<MarketId, 'CRYPTO'>;
  dateYmd: string; // YYYY-MM-DD in market-local date
  sessionType: 'full_day' | 'half_day';
  closeTimeHHMM?: string; // e.g. '13:00'
  reason: string;
  active: boolean;
  createdBy: string;
  createdAtMs: number;
}

export interface MarketAvailabilityResult {
  supported: boolean;
  instrument: string;
  marketId: MarketId;
  marketName: string;
  exchangeLabel: string;
  timezone: string;
  marketLocalDate: string;
  marketLocalTime: string;
  dayOfWeek: number; // 0=Sun ... 6=Sat
  isOpen: boolean;
  canExecute: boolean;
  isHoliday: boolean;
  isHalfDay: boolean;
  isManualOverride: boolean;
  sessionStatus: MarketSessionStatus;
  holidayName: string | null;
  reason: string;
  nextSession: string;
}

export interface UpcomingHolidayItem {
  marketId: MarketId;
  marketName: string;
  dateYmd: string;
  name: string;
  kind: 'full_day' | 'half_day';
  closeTimeHHMM?: string;
  source: 'exchange_calendar' | 'manual_override';
}

export interface TradingSystemMarketSnapshot {
  evaluatedAtIso: string;
  utcDateYmd: string;
  syncStatus: string;
  cryptoStatus: {
    isOpen: boolean;
    label: string;
    instruments: string[];
  };
  detectedHolidaysToday: Array<{
    marketId: MarketId;
    marketName: string;
    marketLocalDate: string;
    holidayName: string;
    kind: 'full_day' | 'half_day';
    source: 'exchange_calendar' | 'manual_override';
    affectedInstruments: string[];
  }>;
  marketStatuses: Array<MarketAvailabilityResult & { instruments: string[] }>;
  affectedMarkets: MarketId[];
  affectedInstruments: string[];
  operationalMarkets: MarketId[];
  upcomingHolidays: UpcomingHolidayItem[];
}

export const MARKET_DEFINITIONS: Record<MarketId, MarketCalendarDefinition> = {
  CRYPTO: {
    id: 'CRYPTO',
    name: 'Cryptocurrency Spot Markets',
    exchangeLabel: '24/7 Decentralized & Institutional Crypto Venues',
    timezone: 'UTC',
    timezoneLabel: 'UTC (24/7)',
    assetClass: 'crypto',
    instruments: ['BTC/USD', 'ETH/USD', 'SOL/USD', 'BNB/USD', 'XRP/USD', 'DOT/USD', 'AVAX/USD'],
  },
  US_EQUITIES: {
    id: 'US_EQUITIES',
    name: 'US Equities & Indices',
    exchangeLabel: 'NYSE / NASDAQ',
    timezone: 'America/New_York',
    timezoneLabel: 'US Eastern (ET)',
    assetClass: 'stock',
    instruments: [
      'AAPL', 'TSLA', 'NVDA', 'AMZN', 'MSFT', 'GOOGL', 'META', 'AMD', 'NFLX', 'BRK.B', 'JPM', 'LLY',
      'NASDAQ', 'US30', 'S&P 500', 'VFIAX', 'FCNTX', 'CGAGX',
    ],
  },
  UK_EQUITIES: {
    id: 'UK_EQUITIES',
    name: 'UK Equities & London Benchmark',
    exchangeLabel: 'London Stock Exchange (LSE)',
    timezone: 'Europe/London',
    timezoneLabel: 'London (GMT/BST)',
    assetClass: 'stock',
    instruments: ['UK100', 'FTSE100', 'HSBA.L', 'BP.L', 'AZN.L', 'SHEL.L'],
  },
  EU_EQUITIES: {
    id: 'EU_EQUITIES',
    name: 'European Equities & Indices',
    exchangeLabel: 'Deutsche Börse Xetra / Eurex',
    timezone: 'Europe/Berlin',
    timezoneLabel: 'Central European (CET/CEST)',
    assetClass: 'index',
    instruments: ['GER40', 'DAX', 'EU50'],
  },
  US_BONDS: {
    id: 'US_BONDS',
    name: 'US Treasury & Fixed Income',
    exchangeLabel: 'SIFMA US Bond Market',
    timezone: 'America/New_York',
    timezoneLabel: 'US Eastern (ET)',
    assetClass: 'bond',
    instruments: ['US10Y', 'US2Y', 'US30Y', 'AAPL-33', 'MSFT-27', 'JPM-34', 'NYCTFA-38', 'VBTLX'],
  },
  FOREX: {
    id: 'FOREX',
    name: 'Global Foreign Exchange (FX)',
    exchangeLabel: 'Interbank FX Global Session',
    timezone: 'UTC',
    timezoneLabel: 'UTC (Sun 22:00 – Fri 22:00)',
    assetClass: 'forex',
    instruments: [
      'EUR/USD', 'GBP/USD', 'USD/JPY', 'AUD/USD', 'USD/CAD', 'USD/CHF', 'NZD/USD', 'EUR/GBP', 'EUR/JPY', 'GBP/JPY',
    ],
  },
  COMMODITIES: {
    id: 'COMMODITIES',
    name: 'Precious Metals & Commodities',
    exchangeLabel: 'COMEX / CME / LBMA',
    timezone: 'America/New_York',
    timezoneLabel: 'US Eastern (ET)',
    assetClass: 'commodity',
    instruments: ['XAU/USD', 'GOLD', 'SILVER', 'XAG/USD', 'WTI', 'BRENT'],
  },
};

const SYMBOL_TO_MARKET_MAP: Record<string, MarketId> = (() => {
  const map: Record<string, MarketId> = {};
  (Object.keys(MARKET_DEFINITIONS) as MarketId[]).forEach((mId) => {
    for (const sym of MARKET_DEFINITIONS[mId].instruments) {
      map[sym.toUpperCase()] = mId;
    }
  });
  return map;
})();

let cachedManualOverrides: ManualMarketOverride[] = [];

export function getCachedManualMarketOverrides(): ManualMarketOverride[] {
  return cachedManualOverrides;
}

export function setCachedManualMarketOverrides(overrides: ManualMarketOverride[]): void {
  cachedManualOverrides = Array.isArray(overrides) ? overrides : [];
}

/**
 * Subscribe to Firestore manual market holiday overrides (`settings/market_holiday_overrides`).
 * Fail-safe: silently keeps existing overrides if offline or unconfigured.
 */
export function subscribeToMarketHolidayOverrides(
  onUpdate?: (overrides: ManualMarketOverride[]) => void
): () => void {
  try {
    return onSnapshot(
      doc(db, 'settings', 'market_holiday_overrides'),
      (snap) => {
        const data = snap.exists() ? snap.data() : null;
        const list: ManualMarketOverride[] = Array.isArray(data?.overrides)
          ? data.overrides.filter((o: any) => o && o.marketId && o.dateYmd)
          : [];
        cachedManualOverrides = list;
        if (onUpdate) onUpdate(list);
      },
      () => {
        // Keep safe cache
      }
    );
  } catch {
    return () => {};
  }
}

export async function saveManualMarketOverrides(
  overrides: ManualMarketOverride[],
  auditEntry?: {
    action: 'override_added' | 'override_toggled' | 'override_removed';
    actorEmail: string;
    actorUid?: string;
    details: Record<string, any>;
  }
): Promise<void> {
  await setDoc(
    doc(db, 'settings', 'market_holiday_overrides'),
    {
      overrides,
      updatedAt: serverTimestamp(),
      updatedAtMs: Date.now(),
    },
    { merge: true }
  );
  cachedManualOverrides = overrides;

  if (auditEntry) {
    const logRef = doc(collection(db, 'market_holiday_audit_logs'));
    await setDoc(logRef, {
      id: logRef.id,
      action: auditEntry.action,
      actorEmail: auditEntry.actorEmail,
      actorUid: auditEntry.actorUid || '',
      details: auditEntry.details,
      timestamp: serverTimestamp(),
      timestampMs: Date.now(),
    });
  }
}

// --- DATE & TIMEZONE HELPERS (DST-ACCURATE VIA INTL) ---

interface LocalDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  dayOfWeek: number; // 0=Sun..6=Sat
  ymd: string; // YYYY-MM-DD
  hhmm: string; // HH:MM
  minutesOfDay: number;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function getMarketLocalParts(date: Date, timeZone: string): LocalDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    weekday: 'short',
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value || '';

  const year = Number(get('year'));
  const month = Number(get('month'));
  const day = Number(get('day'));
  let hour = Number(get('hour'));
  if (hour === 24) hour = 0;
  const minute = Number(get('minute'));
  const dayOfWeek = WEEKDAY_MAP[get('weekday')] ?? 0;

  const ymd = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const hhmm = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    year,
    month,
    day,
    hour,
    minute,
    dayOfWeek,
    ymd,
    hhmm,
    minutesOfDay: hour * 60 + minute,
  };
}

function formatYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addDaysUtc(year: number, month: number, day: number, deltaDays: number): { year: number; month: number; day: number; dayOfWeek: number; ymd: string } {
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = dt.getUTCFullYear();
  const m = dt.getUTCMonth() + 1;
  const d = dt.getUTCDate();
  return {
    year: y,
    month: m,
    day: d,
    dayOfWeek: dt.getUTCDay(),
    ymd: formatYmd(y, m, d),
  };
}

function getDayOfWeekUtc(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/**
 * Anonymous Gregorian Easter Sunday computation (valid for any modern year).
 */
function getEasterSundayUtc(year: number): { year: number; month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { year, month, day };
}

function getNthWeekdayOfMonth(year: number, month: number, targetWeekday: number, nth: number): string {
  const firstDow = getDayOfWeekUtc(year, month, 1);
  const offset = (targetWeekday - firstDow + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return formatYmd(year, month, day);
}

function getLastWeekdayOfMonth(year: number, month: number, targetWeekday: number): string {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const lastDow = getDayOfWeekUtc(year, month, daysInMonth);
  const offset = (lastDow - targetWeekday + 7) % 7;
  return formatYmd(year, month, daysInMonth - offset);
}

function observeUsFixedHoliday(year: number, month: number, day: number): string {
  const dow = getDayOfWeekUtc(year, month, day);
  if (dow === 6) return addDaysUtc(year, month, day, -1).ymd; // Saturday -> Friday
  if (dow === 0) return addDaysUtc(year, month, day, 1).ymd; // Sunday -> Monday
  return formatYmd(year, month, day);
}

function observeUkFixedHoliday(year: number, month: number, day: number): string {
  const dow = getDayOfWeekUtc(year, month, day);
  if (dow === 6) return addDaysUtc(year, month, day, 2).ymd; // Saturday -> Monday
  if (dow === 0) return addDaysUtc(year, month, day, 1).ymd; // Sunday -> Monday
  return formatYmd(year, month, day);
}

function formatMinutesToAmPm(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function parseHHMMToMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [hStr, mStr] = hhmm.trim().split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

// --- EXCHANGE-SPECIFIC MULTI-YEAR CALENDARS ---

function buildCalendarMapForYear(
  marketId: Exclude<MarketId, 'CRYPTO'>,
  year: number
): Map<string, HolidayRuleMatch> {
  const map = new Map<string, HolidayRuleMatch>();
  const easter = getEasterSundayUtc(year);
  const goodFriday = addDaysUtc(easter.year, easter.month, easter.day, -2).ymd;
  const easterMonday = addDaysUtc(easter.year, easter.month, easter.day, 1).ymd;

  const setRule = (ymd: string, rule: HolidayRuleMatch) => {
    const existing = map.get(ymd);
    if (!existing || existing.kind === 'half_day') {
      map.set(ymd, rule);
    }
  };

  if (marketId === 'US_EQUITIES') {
    setRule(observeUsFixedHoliday(year, 1, 1), {
      name: "New Year's Day",
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(getNthWeekdayOfMonth(year, 1, 1, 3), {
      name: 'Martin Luther King Jr. Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(getNthWeekdayOfMonth(year, 2, 1, 3), {
      name: "Presidents' Day (Washington's Birthday)",
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(goodFriday, {
      name: 'Good Friday',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(getLastWeekdayOfMonth(year, 5, 1), {
      name: 'Memorial Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    if (year >= 2022) {
      setRule(observeUsFixedHoliday(year, 6, 19), {
        name: 'Juneteenth National Independence Day',
        kind: 'full_day',
        source: 'exchange_calendar',
      });
    }
    const july4Observed = observeUsFixedHoliday(year, 7, 4);
    setRule(july4Observed, {
      name: 'Independence Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    // NYSE early close 1:00 PM ET on July 3 when July 3 is Mon-Fri and not observed July 4
    const july3Dow = getDayOfWeekUtc(year, 7, 3);
    const july3Ymd = formatYmd(year, 7, 3);
    if (july3Dow >= 1 && july3Dow <= 5 && july3Ymd !== july4Observed) {
      setRule(july3Ymd, {
        name: 'Independence Day Eve (Early Close 1:00 PM ET)',
        kind: 'half_day',
        openMinutes: 9 * 60 + 30,
        closeMinutes: 13 * 60,
        source: 'exchange_calendar',
      });
    }

    setRule(getNthWeekdayOfMonth(year, 9, 1, 1), {
      name: 'Labor Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });

    const thanksgivingYmd = getNthWeekdayOfMonth(year, 11, 4, 4);
    setRule(thanksgivingYmd, {
      name: 'Thanksgiving Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    const tParts = thanksgivingYmd.split('-').map(Number);
    const blackFriday = addDaysUtc(tParts[0], tParts[1], tParts[2], 1).ymd;
    setRule(blackFriday, {
      name: 'Day After Thanksgiving (Early Close 1:00 PM ET)',
      kind: 'half_day',
      openMinutes: 9 * 60 + 30,
      closeMinutes: 13 * 60,
      source: 'exchange_calendar',
    });

    const christmasObserved = observeUsFixedHoliday(year, 12, 25);
    setRule(christmasObserved, {
      name: 'Christmas Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    const dec24Dow = getDayOfWeekUtc(year, 12, 24);
    const dec24Ymd = formatYmd(year, 12, 24);
    if (dec24Dow >= 1 && dec24Dow <= 5 && dec24Ymd !== christmasObserved) {
      setRule(dec24Ymd, {
        name: 'Christmas Eve (Early Close 1:00 PM ET)',
        kind: 'half_day',
        openMinutes: 9 * 60 + 30,
        closeMinutes: 13 * 60,
        source: 'exchange_calendar',
      });
    }
    return map;
  }

  if (marketId === 'US_BONDS') {
    // SIFMA follows NYSE plus Columbus Day & Veterans Day, plus 2:00 PM ET early closes
    const usEqMap = buildCalendarMapForYear('US_EQUITIES', year);
    usEqMap.forEach((v, k) => {
      if (v.kind === 'half_day') {
        map.set(k, {
          ...v,
          name: v.name.replace('1:00 PM', '2:00 PM'),
          openMinutes: 8 * 60,
          closeMinutes: 14 * 60,
        });
      } else {
        map.set(k, v);
      }
    });
    setRule(getNthWeekdayOfMonth(year, 10, 1, 2), {
      name: 'Columbus Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(observeUsFixedHoliday(year, 11, 11), {
      name: 'Veterans Day',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    const dec31Dow = getDayOfWeekUtc(year, 12, 31);
    const dec31Ymd = formatYmd(year, 12, 31);
    if (dec31Dow >= 1 && dec31Dow <= 5) {
      setRule(dec31Ymd, {
        name: "New Year's Eve (SIFMA Early Close 2:00 PM ET)",
        kind: 'half_day',
        openMinutes: 8 * 60,
        closeMinutes: 14 * 60,
        source: 'exchange_calendar',
      });
    }
    return map;
  }

  if (marketId === 'UK_EQUITIES') {
    setRule(observeUkFixedHoliday(year, 1, 1), {
      name: "New Year's Day (UK Bank Holiday)",
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(goodFriday, {
      name: 'Good Friday (LSE)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(easterMonday, {
      name: 'Easter Monday (LSE)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(getNthWeekdayOfMonth(year, 5, 1, 1), {
      name: 'Early May Bank Holiday',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(getLastWeekdayOfMonth(year, 5, 1), {
      name: 'Spring Bank Holiday',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(getLastWeekdayOfMonth(year, 8, 1), {
      name: 'Summer Bank Holiday',
      kind: 'full_day',
      source: 'exchange_calendar',
    });

    // Christmas & Boxing Day UK substitution
    const dec25Dow = getDayOfWeekUtc(year, 12, 25);
    let xmasObs = formatYmd(year, 12, 25);
    let boxingObs = formatYmd(year, 12, 26);
    if (dec25Dow === 6) {
      // Sat Dec 25, Sun Dec 26 -> Mon Dec 27 & Tue Dec 28
      xmasObs = formatYmd(year, 12, 27);
      boxingObs = formatYmd(year, 12, 28);
    } else if (dec25Dow === 0) {
      // Sun Dec 25, Mon Dec 26 -> Mon Dec 26 (Boxing), Tue Dec 27 (Christmas sub)
      boxingObs = formatYmd(year, 12, 26);
      xmasObs = formatYmd(year, 12, 27);
    } else if (dec25Dow === 5) {
      // Fri Dec 25, Sat Dec 26 -> Mon Dec 28 (Boxing sub)
      boxingObs = formatYmd(year, 12, 28);
    }
    setRule(xmasObs, {
      name: 'Christmas Day (LSE)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(boxingObs, {
      name: 'Boxing Day (LSE)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });

    const dec24Dow = getDayOfWeekUtc(year, 12, 24);
    if (dec24Dow >= 1 && dec24Dow <= 5) {
      setRule(formatYmd(year, 12, 24), {
        name: 'Christmas Eve (LSE Half-Day 12:30 PM London)',
        kind: 'half_day',
        openMinutes: 8 * 60,
        closeMinutes: 12 * 60 + 30,
        source: 'exchange_calendar',
      });
    }
    const dec31Dow = getDayOfWeekUtc(year, 12, 31);
    if (dec31Dow >= 1 && dec31Dow <= 5) {
      setRule(formatYmd(year, 12, 31), {
        name: "New Year's Eve (LSE Half-Day 12:30 PM London)",
        kind: 'half_day',
        openMinutes: 8 * 60,
        closeMinutes: 12 * 60 + 30,
        source: 'exchange_calendar',
      });
    }
    return map;
  }

  if (marketId === 'EU_EQUITIES') {
    setRule(formatYmd(year, 1, 1), {
      name: "New Year's Day (Xetra/Eurex)",
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(goodFriday, {
      name: 'Good Friday (Xetra/Eurex)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(easterMonday, {
      name: 'Easter Monday (Xetra/Eurex)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(formatYmd(year, 5, 1), {
      name: 'Labour Day (Xetra/Eurex)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(formatYmd(year, 12, 24), {
      name: 'Christmas Eve (Xetra Closed)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(formatYmd(year, 12, 25), {
      name: 'Christmas Day (Xetra Closed)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(formatYmd(year, 12, 26), {
      name: 'Boxing Day / St. Stephen Day (Xetra Closed)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    setRule(formatYmd(year, 12, 31), {
      name: "New Year's Eve (Xetra Closed)",
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    return map;
  }

  if (marketId === 'FOREX') {
    // Interbank global FX only pauses on Jan 1 & Dec 25 (with early liquidity wind-down Dec 24 / Dec 31)
    setRule(formatYmd(year, 1, 1), {
      name: "New Year's Day (Global FX Liquidity Halt)",
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    const dec24Dow = getDayOfWeekUtc(year, 12, 24);
    if (dec24Dow >= 1 && dec24Dow <= 5) {
      setRule(formatYmd(year, 12, 24), {
        name: 'Christmas Eve (FX Early Liquidity Close 18:00 UTC)',
        kind: 'half_day',
        openMinutes: 0,
        closeMinutes: 18 * 60,
        source: 'exchange_calendar',
      });
    }
    setRule(formatYmd(year, 12, 25), {
      name: 'Christmas Day (Global FX Holiday)',
      kind: 'full_day',
      source: 'exchange_calendar',
    });
    const dec31Dow = getDayOfWeekUtc(year, 12, 31);
    if (dec31Dow >= 1 && dec31Dow <= 5) {
      setRule(formatYmd(year, 12, 31), {
        name: "New Year's Eve (FX Early Liquidity Close 18:00 UTC)",
        kind: 'half_day',
        openMinutes: 0,
        closeMinutes: 18 * 60,
        source: 'exchange_calendar',
      });
    }
    return map;
  }

  // COMMODITIES (CME / COMEX / LBMA Gold & Silver)
  setRule(observeUsFixedHoliday(year, 1, 1), {
    name: "New Year's Day (COMEX/CME)",
    kind: 'full_day',
    source: 'exchange_calendar',
  });
  setRule(goodFriday, {
    name: 'Good Friday (COMEX/CME/LBMA)',
    kind: 'full_day',
    source: 'exchange_calendar',
  });
  setRule(observeUsFixedHoliday(year, 12, 25), {
    name: 'Christmas Day (COMEX/CME)',
    kind: 'full_day',
    source: 'exchange_calendar',
  });

  // Shortened COMEX Metals/Energy early-close sessions (halt at 14:30 ET)
  const earlyHolidays: Array<[string, string]> = [
    [getNthWeekdayOfMonth(year, 1, 1, 3), 'MLK Jr. Day (COMEX Early Close 2:30 PM ET)'],
    [getNthWeekdayOfMonth(year, 2, 1, 3), "Presidents' Day (COMEX Early Close 2:30 PM ET)"],
    [getLastWeekdayOfMonth(year, 5, 1), 'Memorial Day (COMEX Early Close 2:30 PM ET)'],
    [observeUsFixedHoliday(year, 6, 19), 'Juneteenth (COMEX Early Close 2:30 PM ET)'],
    [observeUsFixedHoliday(year, 7, 4), 'Independence Day (COMEX Early Close 2:30 PM ET)'],
    [getNthWeekdayOfMonth(year, 9, 1, 1), 'Labor Day (COMEX Early Close 2:30 PM ET)'],
    [getNthWeekdayOfMonth(year, 11, 4, 4), 'Thanksgiving Day (COMEX Early Close 2:30 PM ET)'],
  ];
  for (const [ymd, name] of earlyHolidays) {
    setRule(ymd, {
      name,
      kind: 'half_day',
      openMinutes: 0,
      closeMinutes: 14 * 60 + 30,
      source: 'exchange_calendar',
    });
  }
  return map;
}

export function resolveMarketIdForInstrument(
  symbolOrPair: string,
  fallbackAssetClass?: 'crypto' | 'stock' | 'bond' | 'mutual_fund' | 'forex' | 'commodity' | 'index'
): MarketId | null {
  const clean = String(symbolOrPair || '').trim().toUpperCase();
  if (clean && SYMBOL_TO_MARKET_MAP[clean]) {
    return SYMBOL_TO_MARKET_MAP[clean];
  }
  if (clean.endsWith('/USD') && /(BTC|ETH|SOL|BNB|XRP|DOT|AVAX|ADA|DOGE|LTC)/.test(clean)) {
    return 'CRYPTO';
  }
  if (clean.includes('/') && /(EUR|GBP|JPY|AUD|CAD|CHF|NZD)/.test(clean)) {
    return 'FOREX';
  }
  if (clean.includes('XAU') || clean.includes('XAG') || clean.includes('GOLD') || clean.includes('SILVER')) {
    return 'COMMODITIES';
  }
  if (clean.endsWith('.L') || clean.startsWith('UK') || clean.includes('FTSE')) {
    return 'UK_EQUITIES';
  }
  if (clean.includes('GER40') || clean.includes('DAX') || clean.includes('EU50')) {
    return 'EU_EQUITIES';
  }
  switch (fallbackAssetClass) {
    case 'crypto':
      return 'CRYPTO';
    case 'forex':
      return 'FOREX';
    case 'commodity':
      return 'COMMODITIES';
    case 'bond':
      return 'US_BONDS';
    case 'stock':
    case 'mutual_fund':
    case 'index':
      return 'US_EQUITIES';
    default:
      return null;
  }
}

export function getHolidayMatchForDate(
  marketId: Exclude<MarketId, 'CRYPTO'>,
  dateYmd: string,
  overrides: ManualMarketOverride[] = cachedManualOverrides
): HolidayRuleMatch | null {
  // 1. Check active manual administrator override first
  const manual = overrides.find(
    (o) => o.active && o.marketId === marketId && o.dateYmd === dateYmd
  );
  if (manual) {
    const parsedClose = manual.sessionType === 'half_day' ? parseHHMMToMinutes(manual.closeTimeHHMM) : null;
    return {
      name: manual.reason || 'Administrative Market Closure',
      kind: manual.sessionType === 'half_day' && parsedClose !== null ? 'half_day' : 'full_day',
      closeMinutes: parsedClose ?? undefined,
      source: 'manual_override',
      reason: manual.reason,
    };
  }

  const year = Number(dateYmd.slice(0, 4));
  if (!Number.isFinite(year)) return null;
  const cal = buildCalendarMapForYear(marketId, year);
  return cal.get(dateYmd) || null;
}

/**
 * Primary market-availability evaluator for a specific market calendar (`US_EQUITIES`, `UK_EQUITIES`, `FOREX`, `COMMODITIES`, `CRYPTO`, etc.).
 * Fail-safe: Traditional markets default to CLOSED if calendar evaluation fails; CRYPTO always remains OPEN 24/7.
 */
export function evaluateMarketAvailability(
  marketId: MarketId,
  nowDate: Date = new Date(),
  overrides: ManualMarketOverride[] = cachedManualOverrides,
  instrumentLabel?: string
): MarketAvailabilityResult {
  const def = MARKET_DEFINITIONS[marketId];
  const inst = instrumentLabel || def.name;

  // Cryptocurrency NEVER stops for traditional market holidays or manual traditional overrides
  if (marketId === 'CRYPTO') {
    const parts = getMarketLocalParts(nowDate, 'UTC');
    return {
      supported: true,
      instrument: inst,
      marketId: 'CRYPTO',
      marketName: def.name,
      exchangeLabel: def.exchangeLabel,
      timezone: def.timezone,
      marketLocalDate: parts.ymd,
      marketLocalTime: parts.hhmm,
      dayOfWeek: parts.dayOfWeek,
      isOpen: true,
      canExecute: true,
      isHoliday: false,
      isHalfDay: false,
      isManualOverride: false,
      sessionStatus: 'crypto_24_7',
      holidayName: null,
      reason: 'Cryptocurrency market operates 24/7 independently of traditional exchange holidays.',
      nextSession: 'Continuous 24/7 Operation',
    };
  }

  try {
    const local = getMarketLocalParts(nowDate, def.timezone);
    const holiday = getHolidayMatchForDate(marketId, local.ymd, overrides);
    const isManual = holiday?.source === 'manual_override';

    // Handle Continuous/Near-24x5 markets (FOREX & COMMODITIES) separately from Cash Equities/Bonds
    if (marketId === 'FOREX') {
      // Weekend window: Sat full day, Fri >= 22:00 UTC, Sun < 22:00 UTC
      const isWeekendClosed =
        local.dayOfWeek === 6 ||
        (local.dayOfWeek === 5 && local.minutesOfDay >= 22 * 60) ||
        (local.dayOfWeek === 0 && local.minutesOfDay < 22 * 60);

      if (holiday && holiday.kind === 'full_day') {
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: false,
          canExecute: false,
          isHoliday: !isManual,
          isHalfDay: false,
          isManualOverride: isManual,
          sessionStatus: isManual ? 'manual_override_closed' : 'holiday_closed',
          holidayName: holiday.name,
          reason: `${def.name} closed for ${holiday.name}.`,
          nextSession: 'Reopens next FX liquidity session',
        };
      }

      if (isWeekendClosed) {
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: false,
          canExecute: false,
          isHoliday: false,
          isHalfDay: false,
          isManualOverride: false,
          sessionStatus: 'weekend_closed',
          holidayName: null,
          reason: 'Global Forex market is closed for the weekend.',
          nextSession: 'Opens Sun 22:00 UTC',
        };
      }

      if (holiday && holiday.kind === 'half_day') {
        const closeMin = holiday.closeMinutes ?? 18 * 60;
        const stillOpen = local.minutesOfDay < closeMin;
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: stillOpen,
          canExecute: stillOpen,
          isHoliday: true,
          isHalfDay: true,
          isManualOverride: isManual,
          sessionStatus: stillOpen ? 'half_day_open' : 'half_day_closed',
          holidayName: holiday.name,
          reason: stillOpen
            ? `Half-day liquidity session open until ${formatMinutesToAmPm(closeMin)} UTC (${holiday.name}).`
            : `Market closed early at ${formatMinutesToAmPm(closeMin)} UTC (${holiday.name}).`,
          nextSession: stillOpen
            ? `Early close today at ${formatMinutesToAmPm(closeMin)} UTC`
            : 'Reopens next FX session',
        };
      }

      return {
        supported: true,
        instrument: inst,
        marketId,
        marketName: def.name,
        exchangeLabel: def.exchangeLabel,
        timezone: def.timezone,
        marketLocalDate: local.ymd,
        marketLocalTime: local.hhmm,
        dayOfWeek: local.dayOfWeek,
        isOpen: true,
        canExecute: true,
        isHoliday: false,
        isHalfDay: false,
        isManualOverride: false,
        sessionStatus: 'open',
        holidayName: null,
        reason: 'Forex interbank session is active.',
        nextSession: local.dayOfWeek === 5 ? 'Closes Today 22:00 UTC' : '24h Weekday Session Active',
      };
    }

    if (marketId === 'COMMODITIES') {
      // CME/COMEX Futures: Sun 18:00 ET – Fri 17:00 ET (daily maintenance 17:00–18:00 ET)
      const isWeekendClosed =
        local.dayOfWeek === 6 ||
        (local.dayOfWeek === 5 && local.minutesOfDay >= 17 * 60) ||
        (local.dayOfWeek === 0 && local.minutesOfDay < 18 * 60);
      const isDailyMaintenance =
        local.dayOfWeek >= 1 &&
        local.dayOfWeek <= 4 &&
        local.minutesOfDay >= 17 * 60 &&
        local.minutesOfDay < 18 * 60;

      if (holiday && holiday.kind === 'full_day') {
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: false,
          canExecute: false,
          isHoliday: !isManual,
          isHalfDay: false,
          isManualOverride: isManual,
          sessionStatus: isManual ? 'manual_override_closed' : 'holiday_closed',
          holidayName: holiday.name,
          reason: `${def.exchangeLabel} closed for ${holiday.name}.`,
          nextSession: 'Opens 6:00 PM ET next session',
        };
      }

      if (isWeekendClosed) {
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: false,
          canExecute: false,
          isHoliday: false,
          isHalfDay: false,
          isManualOverride: false,
          sessionStatus: 'weekend_closed',
          holidayName: null,
          reason: 'Commodities futures market closed for weekend.',
          nextSession: 'Opens Sun 6:00 PM ET',
        };
      }

      if (holiday && holiday.kind === 'half_day') {
        const closeMin = holiday.closeMinutes ?? 14 * 60 + 30;
        const stillOpen = local.minutesOfDay < closeMin && !isDailyMaintenance;
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: stillOpen,
          canExecute: stillOpen,
          isHoliday: true,
          isHalfDay: true,
          isManualOverride: isManual,
          sessionStatus: stillOpen ? 'half_day_open' : 'half_day_closed',
          holidayName: holiday.name,
          reason: stillOpen
            ? `Shortened commodity session open until ${formatMinutesToAmPm(closeMin)} ET (${holiday.name}).`
            : `Commodities early holiday halt reached (${formatMinutesToAmPm(closeMin)} ET - ${holiday.name}).`,
          nextSession: stillOpen
            ? `Early close today at ${formatMinutesToAmPm(closeMin)} ET`
            : 'Opens next session 6:00 PM ET',
        };
      }

      if (isDailyMaintenance) {
        return {
          supported: true,
          instrument: inst,
          marketId,
          marketName: def.name,
          exchangeLabel: def.exchangeLabel,
          timezone: def.timezone,
          marketLocalDate: local.ymd,
          marketLocalTime: local.hhmm,
          dayOfWeek: local.dayOfWeek,
          isOpen: false,
          canExecute: false,
          isHoliday: false,
          isHalfDay: false,
          isManualOverride: false,
          sessionStatus: 'after_hours',
          holidayName: null,
          reason: 'Daily CME/COMEX clearing break (5:00 PM – 6:00 PM ET).',
          nextSession: 'Resumes Today 6:00 PM ET',
        };
      }

      return {
        supported: true,
        instrument: inst,
        marketId,
        marketName: def.name,
        exchangeLabel: def.exchangeLabel,
        timezone: def.timezone,
        marketLocalDate: local.ymd,
        marketLocalTime: local.hhmm,
        dayOfWeek: local.dayOfWeek,
        isOpen: true,
        canExecute: true,
        isHoliday: false,
        isHalfDay: false,
        isManualOverride: false,
        sessionStatus: 'open',
        holidayName: null,
        reason: 'COMEX/CME commodities session is open.',
        nextSession: local.dayOfWeek === 5 ? 'Closes Today 5:00 PM ET' : 'Daily break at 5:00 PM ET',
      };
    }

    // Standard cash session exchanges: US_EQUITIES, US_BONDS, UK_EQUITIES, EU_EQUITIES
    const defaultHours: Record<'US_EQUITIES' | 'US_BONDS' | 'UK_EQUITIES' | 'EU_EQUITIES', { open: number; close: number }> = {
      US_EQUITIES: { open: 9 * 60 + 30, close: 16 * 60 },
      US_BONDS: { open: 8 * 60, close: 17 * 60 },
      UK_EQUITIES: { open: 8 * 60, close: 16 * 60 + 30 },
      EU_EQUITIES: { open: 9 * 60, close: 17 * 60 + 30 },
    };
    const hours = defaultHours[marketId];

    // Weekend check first
    if (local.dayOfWeek === 0 || local.dayOfWeek === 6) {
      return {
        supported: true,
        instrument: inst,
        marketId,
        marketName: def.name,
        exchangeLabel: def.exchangeLabel,
        timezone: def.timezone,
        marketLocalDate: local.ymd,
        marketLocalTime: local.hhmm,
        dayOfWeek: local.dayOfWeek,
        isOpen: false,
        canExecute: false,
        isHoliday: false,
        isHalfDay: false,
        isManualOverride: false,
        sessionStatus: 'weekend_closed',
        holidayName: null,
        reason: `${def.exchangeLabel} is closed on weekends.`,
        nextSession: `Opens Mon ${formatMinutesToAmPm(hours.open)}`,
      };
    }

    // Full-day holiday / manual override
    if (holiday && holiday.kind === 'full_day') {
      return {
        supported: true,
        instrument: inst,
        marketId,
        marketName: def.name,
        exchangeLabel: def.exchangeLabel,
        timezone: def.timezone,
        marketLocalDate: local.ymd,
        marketLocalTime: local.hhmm,
        dayOfWeek: local.dayOfWeek,
        isOpen: false,
        canExecute: false,
        isHoliday: !isManual,
        isHalfDay: false,
        isManualOverride: isManual,
        sessionStatus: isManual ? 'manual_override_closed' : 'holiday_closed',
        holidayName: holiday.name,
        reason: `${def.exchangeLabel} closed all day for ${holiday.name}.`,
        nextSession: `Next regular trading day ${formatMinutesToAmPm(hours.open)}`,
      };
    }

    const openMin = holiday?.openMinutes ?? hours.open;
    const closeMin = holiday?.closeMinutes ?? hours.close;
    const isHalfDay = holiday?.kind === 'half_day';
    const withinHours = local.minutesOfDay >= openMin && local.minutesOfDay < closeMin;

    if (isHalfDay) {
      return {
        supported: true,
        instrument: inst,
        marketId,
        marketName: def.name,
        exchangeLabel: def.exchangeLabel,
        timezone: def.timezone,
        marketLocalDate: local.ymd,
        marketLocalTime: local.hhmm,
        dayOfWeek: local.dayOfWeek,
        isOpen: withinHours,
        canExecute: withinHours,
        isHoliday: true,
        isHalfDay: true,
        isManualOverride: isManual,
        sessionStatus: withinHours
          ? 'half_day_open'
          : local.minutesOfDay < openMin
          ? 'after_hours'
          : 'half_day_closed',
        holidayName: holiday?.name || null,
        reason: withinHours
          ? `${def.exchangeLabel} half-day session open (${formatMinutesToAmPm(openMin)} – ${formatMinutesToAmPm(closeMin)}).`
          : local.minutesOfDay < openMin
          ? `${def.exchangeLabel} pre-market (${holiday?.name}); opens at ${formatMinutesToAmPm(openMin)}.`
          : `${def.exchangeLabel} closed early at ${formatMinutesToAmPm(closeMin)} (${holiday?.name}).`,
        nextSession: withinHours
          ? `Early close today at ${formatMinutesToAmPm(closeMin)}`
          : local.minutesOfDay < openMin
          ? `Opens Today ${formatMinutesToAmPm(openMin)}`
          : `Closed early (${formatMinutesToAmPm(closeMin)})`,
      };
    }

    return {
      supported: true,
      instrument: inst,
      marketId,
      marketName: def.name,
      exchangeLabel: def.exchangeLabel,
      timezone: def.timezone,
      marketLocalDate: local.ymd,
      marketLocalTime: local.hhmm,
      dayOfWeek: local.dayOfWeek,
      isOpen: withinHours,
      canExecute: withinHours,
      isHoliday: false,
      isHalfDay: false,
      isManualOverride: false,
      sessionStatus: withinHours ? 'open' : 'after_hours',
      holidayName: null,
      reason: withinHours
        ? `${def.exchangeLabel} regular session active.`
        : `${def.exchangeLabel} is currently outside regular trading hours.`,
      nextSession: withinHours
        ? `Closes Today ${formatMinutesToAmPm(hours.close)}`
        : local.minutesOfDay < hours.open
        ? `Opens Today ${formatMinutesToAmPm(hours.open)}`
        : local.dayOfWeek === 5
        ? `Opens Mon ${formatMinutesToAmPm(hours.open)}`
        : `Opens Tomorrow ${formatMinutesToAmPm(hours.open)}`,
    };
  } catch (err) {
    // Fail-safe policy (§2.2 / §2.7): fail CLOSED on unexpected calendar failure for traditional markets
    return {
      supported: true,
      instrument: inst,
      marketId,
      marketName: def.name,
      exchangeLabel: def.exchangeLabel,
      timezone: def.timezone,
      marketLocalDate: '',
      marketLocalTime: '',
      dayOfWeek: 0,
      isOpen: false,
      canExecute: false,
      isHoliday: false,
      isHalfDay: false,
      isManualOverride: false,
      sessionStatus: 'holiday_closed',
      holidayName: 'Calendar Fail-Safe Protection',
      reason: `Fail-safe halt active for ${def.exchangeLabel}: unable to verify open session.`,
      nextSession: 'Awaiting calendar verification',
    };
  }
}

/**
 * Check a single trading bot or securities instrument against its exact market calendar & timezone.
 * Verifies:
 *  1. Whether instrument is supported.
 *  2. Which market it belongs to.
 *  3. Whether that market is open.
 *  4. Whether the market-local date is a recognized holiday or manual override.
 *  5. Whether a shortened half-day trading-hours restriction applies.
 */
export function evaluateInstrumentMarketAvailability(
  symbolOrPair: string,
  nowDate: Date = new Date(),
  overrides: ManualMarketOverride[] = cachedManualOverrides,
  fallbackAssetClass?: 'crypto' | 'stock' | 'bond' | 'mutual_fund' | 'forex' | 'commodity' | 'index'
): MarketAvailabilityResult {
  const marketId = resolveMarketIdForInstrument(symbolOrPair, fallbackAssetClass);
  if (!marketId) {
    // Fail-safe: unrecognized instruments cannot execute traditional trades
    return {
      supported: false,
      instrument: symbolOrPair,
      marketId: 'US_EQUITIES',
      marketName: 'Unrecognized Instrument',
      exchangeLabel: 'Unknown',
      timezone: 'UTC',
      marketLocalDate: '',
      marketLocalTime: '',
      dayOfWeek: 0,
      isOpen: false,
      canExecute: false,
      isHoliday: false,
      isHalfDay: false,
      isManualOverride: false,
      sessionStatus: 'after_hours',
      holidayName: null,
      reason: `Instrument "${symbolOrPair}" is not mapped to an authorized trading calendar.`,
      nextSession: 'Unavailable',
    };
  }
  return evaluateMarketAvailability(marketId, nowDate, overrides, symbolOrPair);
}

/**
 * Used by TradingActivity & market feeds to decide whether a bot instrument is allowed to execute right now.
 */
export function checkTradableAsset(
  pair: string,
  nowDate: Date = new Date(),
  overrides: ManualMarketOverride[] = cachedManualOverrides,
  fallbackAssetClass?: 'crypto' | 'stock' | 'bond' | 'mutual_fund' | 'forex' | 'commodity' | 'index'
): MarketAvailabilityResult {
  return evaluateInstrumentMarketAvailability(pair, nowDate, overrides, fallbackAssetClass);
}

export function getUpcomingMarketHolidays(
  fromDate: Date = new Date(),
  daysAhead = 45,
  overrides: ManualMarketOverride[] = cachedManualOverrides
): UpcomingHolidayItem[] {
  const items: UpcomingHolidayItem[] = [];
  const seen = new Set<string>();
  const traditionalMarkets: Array<Exclude<MarketId, 'CRYPTO'>> = [
    'US_EQUITIES',
    'UK_EQUITIES',
    'EU_EQUITIES',
    'US_BONDS',
    'FOREX',
    'COMMODITIES',
  ];

  for (let offset = 0; offset <= daysAhead; offset++) {
    const probe = new Date(fromDate.getTime() + offset * 24 * 60 * 60 * 1000);
    for (const mId of traditionalMarkets) {
      const def = MARKET_DEFINITIONS[mId];
      const local = getMarketLocalParts(probe, def.timezone);
      const key = `${mId}:${local.ymd}`;
      if (seen.has(key)) continue;
      const match = getHolidayMatchForDate(mId, local.ymd, overrides);
      if (match) {
        seen.add(key);
        const closeHHMM =
          typeof match.closeMinutes === 'number'
            ? `${String(Math.floor(match.closeMinutes / 60)).padStart(2, '0')}:${String(
                match.closeMinutes % 60
              ).padStart(2, '0')}`
            : undefined;
        items.push({
          marketId: mId,
          marketName: def.name,
          dateYmd: local.ymd,
          name: match.name,
          kind: match.kind,
          closeTimeHHMM: closeHHMM,
          source: match.source,
        });
      }
    }
  }

  return items.sort((a, b) => a.dateYmd.localeCompare(b.dateYmd));
}

export function getTradingSystemMarketSnapshot(
  nowDate: Date = new Date(),
  overrides: ManualMarketOverride[] = cachedManualOverrides
): TradingSystemMarketSnapshot {
  const allMarkets = Object.keys(MARKET_DEFINITIONS) as MarketId[];
  const utcParts = getMarketLocalParts(nowDate, 'UTC');

  const marketStatuses = allMarkets.map((mId) => {
    const res = evaluateMarketAvailability(mId, nowDate, overrides);
    return {
      ...res,
      instruments: MARKET_DEFINITIONS[mId].instruments,
    };
  });

  const detectedHolidaysToday = marketStatuses
    .filter((m) => m.marketId !== 'CRYPTO' && (m.isHoliday || m.isManualOverride))
    .map((m) => ({
      marketId: m.marketId,
      marketName: m.marketName,
      marketLocalDate: m.marketLocalDate,
      holidayName: m.holidayName || 'Market Closure',
      kind: (m.isHalfDay ? 'half_day' : 'full_day') as 'full_day' | 'half_day',
      source: (m.isManualOverride ? 'manual_override' : 'exchange_calendar') as
        | 'exchange_calendar'
        | 'manual_override',
      affectedInstruments: m.instruments,
    }));

  const affectedMarkets = marketStatuses
    .filter((m) => !m.canExecute)
    .map((m) => m.marketId);

  const affectedInstruments = marketStatuses
    .filter((m) => !m.canExecute)
    .flatMap((m) => m.instruments);

  const operationalMarkets = marketStatuses
    .filter((m) => m.canExecute)
    .map((m) => m.marketId);

  return {
    evaluatedAtIso: nowDate.toISOString(),
    utcDateYmd: utcParts.ymd,
    syncStatus: 'Synced • Multi-Exchange Algorithmic Calendar + Manual Overrides',
    cryptoStatus: {
      isOpen: true,
      label: 'Operational 24/7 (Unaffected by Traditional Holidays)',
      instruments: MARKET_DEFINITIONS.CRYPTO.instruments,
    },
    detectedHolidaysToday,
    marketStatuses,
    affectedMarkets,
    affectedInstruments,
    operationalMarkets,
    upcomingHolidays: getUpcomingMarketHolidays(nowDate, 45, overrides),
  };
}
