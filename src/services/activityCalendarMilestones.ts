export type ActivityCalendarEventType = 'account_created' | 'first_investment_activated';

export interface ActivityCalendarEvent {
  id: string;
  type: ActivityCalendarEventType;
  title: string;
  date: Date;
  dateKey: string; // YYYY-MM-DD in local calendar coordinates
  description: string;
  metadata?: {
    planName?: string;
    amount?: number;
    status?: string;
    sourceField?: string;
  };
}

const ACTIVATED_STATUSES = new Set([
  'active',
  'completed',
  'matured',
  'settled',
  'finished',
]);

const EXCLUDED_NON_ACTIVATED_STATUSES = new Set([
  'pending',
  'inactive',
  'awaiting_payment',
  'awaiting_payment_verification',
  'awaiting_approval',
  'under_review',
  'rejected',
  'declined',
  'cancelled',
  'canceled',
  'failed',
  'draft',
]);

/**
 * Parses real stored timestamp values (Firestore Timestamp, ms epoch, or ISO date string).
 * Strictly returns null when invalid or missing; NEVER defaults to today's date.
 */
export function parseStoredTimestamp(raw: any): Date | null {
  if (raw === null || raw === undefined || raw === '') return null;

  let ms: number | null = null;
  if (raw instanceof Date) {
    ms = raw.getTime();
  } else if (typeof raw === 'number') {
    ms = raw;
  } else if (typeof raw?.toDate === 'function') {
    const d = raw.toDate();
    ms = d instanceof Date ? d.getTime() : null;
  } else if (typeof raw?.toMillis === 'function') {
    ms = raw.toMillis();
  } else if (typeof raw?.seconds === 'number') {
    ms = raw.seconds * 1000;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^\d{10,13}$/.test(trimmed)) {
      const n = Number(trimmed);
      ms = trimmed.length === 10 ? n * 1000 : n;
    } else {
      const parsed = Date.parse(trimmed);
      ms = Number.isNaN(parsed) ? null : parsed;
    }
  }

  if (ms === null || !Number.isFinite(ms) || ms <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  // Sanity lower bound: platform launched well after 2015
  if (date.getUTCFullYear() < 2015) return null;
  return date;
}

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function resolveAccountCreatedDate(
  profile: any,
  user: any
): { date: Date; sourceField: string } | null {
  const candidates: Array<{ raw: any; field: string }> = [
    { raw: profile?.created_at, field: 'profile.created_at' },
    { raw: profile?.joined_at, field: 'profile.joined_at' },
    { raw: user?.metadata?.creationTime, field: 'auth.metadata.creationTime' },
  ];

  let earliest: { date: Date; sourceField: string } | null = null;
  for (const candidate of candidates) {
    const parsed = parseStoredTimestamp(candidate.raw);
    if (!parsed) continue;
    if (!earliest || parsed.getTime() < earliest.date.getTime()) {
      earliest = { date: parsed, sourceField: candidate.field };
    }
  }
  return earliest;
}

export function isGenuinelyActivatedInvestment(inv: any): boolean {
  if (!inv || typeof inv !== 'object') return false;
  const statusNorm = String(inv.status || '').trim().toLowerCase();
  if (EXCLUDED_NON_ACTIVATED_STATUSES.has(statusNorm)) {
    return false;
  }
  if (ACTIVATED_STATUSES.has(statusNorm)) {
    return true;
  }
  return false;
}

export function resolveFirstInvestmentActivation(
  investments: any[]
): {
  date: Date;
  id: string;
  planName: string;
  amount: number;
  status: string;
  sourceField: string;
} | null {
  if (!Array.isArray(investments) || investments.length === 0) return null;

  let earliest: {
    date: Date;
    id: string;
    planName: string;
    amount: number;
    status: string;
    sourceField: string;
  } | null = null;

  for (const inv of investments) {
    if (!isGenuinelyActivatedInvestment(inv)) continue;

    // Strictly prefer explicit activation timestamp (`activated_at`); only fall back to
    // `start_date` if `activated_at` is absent on an already genuinely activated investment.
    const activatedDate = parseStoredTimestamp(inv.activated_at);
    const startDate = activatedDate ? null : parseStoredTimestamp(inv.start_date);
    const chosenDate = activatedDate || startDate;
    const sourceField = activatedDate
      ? 'activated_at'
      : startDate
      ? 'start_date'
      : '';

    if (!chosenDate || !sourceField) continue;

    if (!earliest || chosenDate.getTime() < earliest.date.getTime()) {
      earliest = {
        date: chosenDate,
        id: String(inv.id || inv._id || ''),
        planName: String(inv.plan_name || inv.planName || inv.plan || 'Investment Node'),
        amount: Number(inv.amount || 0),
        status: String(inv.status || 'active'),
        sourceField,
      };
    }
  }

  return earliest;
}

export function resolveUserCalendarMilestones(params: {
  profile: any;
  user: any;
  investments: any[];
}): ActivityCalendarEvent[] {
  const { profile, user, investments } = params;
  const events: ActivityCalendarEvent[] = [];

  const created = resolveAccountCreatedDate(profile, user);
  if (created) {
    events.push({
      id: 'milestone_account_created',
      type: 'account_created',
      title: 'Account Created',
      date: created.date,
      dateKey: formatLocalDateKey(created.date),
      description: 'Your CGA Trades investor account was created and registered.',
      metadata: {
        sourceField: created.sourceField,
      },
    });
  }

  const firstInv = resolveFirstInvestmentActivation(investments);
  if (firstInv) {
    events.push({
      id: `milestone_first_investment_${firstInv.id || 'activated'}`,
      type: 'first_investment_activated',
      title: 'First Investment Activated',
      date: firstInv.date,
      dateKey: formatLocalDateKey(firstInv.date),
      description: `${firstInv.planName} was officially activated to begin automated yield execution.`,
      metadata: {
        planName: firstInv.planName,
        amount: firstInv.amount,
        status: firstInv.status,
        sourceField: firstInv.sourceField,
      },
    });
  }

  return events.sort((a, b) => a.date.getTime() - b.date.getTime());
}
