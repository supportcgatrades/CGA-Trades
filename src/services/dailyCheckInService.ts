import { auth, db } from '../lib/firebase';
import { collection, doc, runTransaction } from 'firebase/firestore';

export interface DailyCheckInResult {
  dateKey: string;
  newPointsBalance: number;
  newStreak: number;
  totalClaimedDays: number;
}

export function getLocalDateKey(date: Date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

export function getYesterdayDateKey(date: Date = new Date()): string {
  const yesterday = new Date(date);
  yesterday.setDate(yesterday.getDate() - 1);
  return getLocalDateKey(yesterday);
}

/**
 * Atomically claims today's Daily Check-In (+1 CGA Point) using a deterministic
 * daily_check_ins/{uid}_{YYYY-MM-DD} lock document and a single Firestore transaction.
 */
export async function claimDailyCheckIn(options?: {
  fallbackUid?: string;
  notificationMessage?: string;
}): Promise<DailyCheckInResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error('Network unavailable. Please reconnect and try again.');
  }

  if (!auth.currentUser && auth.authStateReady) {
    await auth.authStateReady();
  }

  const activeUser = auth.currentUser;
  const activeUid = activeUser?.uid || options?.fallbackUid || '';
  if (!activeUser || !activeUid) {
    throw new Error('Authentication required. Please sign in to claim.');
  }

  // Ensure auth credentials/token are fresh before running the Firestore transaction
  try {
    await activeUser.getIdToken();
  } catch {
    throw new Error('Authentication session expired. Please sign in again.');
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const todayDateKey = getLocalDateKey(now);
  const yesterdayDateKey = getYesterdayDateKey(now);

  const userRef = doc(db, 'users', activeUid);
  const claimRef = doc(db, 'daily_check_ins', `${activeUid}_${todayDateKey}`);

  return runTransaction(db, async (transaction) => {
    const [userSnap, claimSnap] = await Promise.all([
      transaction.get(userRef),
      transaction.get(claimRef),
    ]);

    if (!userSnap.exists()) {
      throw new Error('Core profile record does not exist on CGA Trades protocol.');
    }

    const userData = userSnap.data() || {};
    if (userData.suspended === true || userData.banned === true) {
      throw new Error('Daily check-in is unavailable while account restrictions are active.');
    }

    const existingWithdrawMethods = userData.withdraw_methods || {};
    const claimedDatesList: string[] = Array.isArray(existingWithdrawMethods.claimed_dates)
      ? existingWithdrawMethods.claimed_dates
      : Array.isArray(userData.claimed_dates)
      ? userData.claimed_dates
      : [];
    const claimedDatesSet = new Set(claimedDatesList);

    if (claimSnap.exists() || claimedDatesSet.has(todayDateKey)) {
      throw new Error('Already signed attendance for today.');
    }

    const currentStreak = Number(existingWithdrawMethods.current_streak ?? 0) || 0;
    const lastCheckIn = String(existingWithdrawMethods.last_check_in || '');
    const lastCheckInDateOnly = lastCheckIn ? lastCheckIn.split('T')[0] : '';

    let newStreak = 1;
    if (lastCheckInDateOnly === yesterdayDateKey) {
      newStreak = currentStreak + 1;
    } else if (lastCheckInDateOnly === todayDateKey) {
      newStreak = Math.max(1, currentStreak);
    }

    const currentPoints = Number(
      existingWithdrawMethods.points_balance ?? userData.points_balance ?? 0
    );
    const safeCurrentPoints = Number.isFinite(currentPoints) && currentPoints >= 0 ? currentPoints : 0;
    const newPointsBalance = safeCurrentPoints + 1;
    const newTotalClaimedDays = (Number(existingWithdrawMethods.total_claimed_days ?? 0) || 0) + 1;
    const newClaimedDates = [...claimedDatesList, todayDateKey];

    transaction.set(claimRef, {
      uid: activeUid,
      dateKey: todayDateKey,
      pointsAwarded: 1,
      streakAfterClaim: newStreak,
      claimedAt: nowIso,
    });

    transaction.update(userRef, {
      points_balance: newPointsBalance,
      withdraw_methods: {
        ...existingWithdrawMethods,
        points_balance: newPointsBalance,
        total_claimed_days: newTotalClaimedDays,
        current_streak: newStreak,
        last_check_in: nowIso,
        last_claimed_date: todayDateKey,
        claimed_dates: newClaimedDates,
      },
    });

    const txRef = doc(collection(db, 'transactions'));
    transaction.set(txRef, {
      user_id: activeUid,
      type: 'points_gain',
      amount: 1,
      status: 'approved',
      created_at: nowIso,
      description: 'Daily Check-In Incentive',
    });

    const notifRef = doc(collection(db, 'notifications'));
    transaction.set(notifRef, {
      user_id: activeUid,
      type: 'success',
      title: 'Daily Check-In Successful',
      message:
        options?.notificationMessage ||
        'Successfully checked in today! 1 Point has been credited to your balance.',
      read: false,
      created_at: nowIso,
    });

    return {
      dateKey: todayDateKey,
      newPointsBalance,
      newStreak,
      totalClaimedDays: newTotalClaimedDays,
    };
  });
}
