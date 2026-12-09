import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';

export const OFFLINE_ROBOT_IMAGE = 'https://i.imgur.com/swuDIvl.png';

export const ROBOT_IMAGES: Record<string, string> = {
  'Free AI Bot': OFFLINE_ROBOT_IMAGE,
  'AI 1.8': 'https://i.imgur.com/qkFHhDR.png',
  'AI 2.0': 'https://i.imgur.com/JGTKlCJ.png',
  'AI 2.5': 'https://i.imgur.com/3DpE79P.png',
  'AI 3.0': 'https://i.imgur.com/dZqi2MZ.png',
};

export type RobotOperationalStatus =
  | 'syncing'
  | 'offline'
  | 'paused'
  | 'processing'
  | 'analyzing'
  | 'active';

export interface LiveRoiCycleState {
  isConfirmedActive: boolean;
  isStatusKnown: boolean;
  isPaused: boolean;
  operationalStatus: RobotOperationalStatus;
  yieldSum: number;
  progress: number;
  timeLeft: string;
  liveEarnings: number;
  activePlanType: 'regular' | 'premium' | 'elite';
  robotName: string;
  aiBadgeLabel: string;
  activeRobotImage: string;
  activeInvestmentsList: any[];
}

/**
 * Authoritative read-only hook mirroring the exact cycle countdown and live earnings
 * calculation from ROIEngineDisplay without altering any ROI formulas.
 */
export function useLiveRoiCycleState(
  investments: any[],
  isLoaded?: boolean
): LiveRoiCycleState {
  const {
    user,
    profile,
    plans,
    expectedDailyRoi,
    activeInvestments: authActiveInvestments,
    activeInvestmentsLoaded,
  } = useAuth();

  const [progress, setProgress] = useState(0);
  const [timeLeft, setTimeLeft] = useState('00:00:00');
  const [liveEarnings, setLiveEarnings] = useState(0);

  const activeInvestmentsList = useMemo(() => {
    const combined = [...(investments || []), ...(authActiveInvestments || [])];
    const unique = new Map<string, any>();
    combined.forEach((inv: any) => {
      if (!inv) return;
      const key = inv.id || inv._id || `${inv.plan_name}_${inv.amount}_${inv.created_at}`;
      const existing = unique.get(key);
      if (!existing || inv.status === 'active') {
        unique.set(key, inv);
      }
    });
    return Array.from(unique.values()).filter((i: any) => i.status === 'active');
  }, [investments, authActiveInvestments]);

  const activeCount =
    profile?.migration_status === 'accepted' ? 1 : activeInvestmentsList.length;
  const isConfirmedActive = activeCount > 0;
  const isStatusKnown =
    (isLoaded !== undefined ? isLoaded : false) ||
    activeInvestmentsLoaded ||
    isConfirmedActive;
  const isPaused = Boolean(profile?.roi_disabled);
  const yieldSum = isConfirmedActive ? expectedDailyRoi : 0;

  const activePlanType = useMemo((): 'regular' | 'premium' | 'elite' => {
    if (activeInvestmentsList && activeInvestmentsList.length > 0) {
      const sorted = [...activeInvestmentsList].sort((a: any, b: any) => {
        const timeA = new Date(a.activated_at || a.created_at || a.timestamp || 0).getTime();
        const timeB = new Date(b.activated_at || b.created_at || b.timestamp || 0).getTime();
        return timeB - timeA;
      });

      const resolvePlanFromInv = (inv: any): 'regular' | 'premium' | 'elite' | null => {
        if (!inv) return null;
        const nameStr = String(
          inv.plan_name || inv.planName || inv.name || inv.plan || ''
        )
          .toLowerCase()
          .trim();
        const idStr = String(inv.plan_id || inv.planId || '').toLowerCase().trim();

        if (idStr === 'elite' || idStr.includes('elite') || nameStr.includes('elite')) {
          return 'elite';
        }
        if (idStr === 'premium' || idStr.includes('premium') || nameStr.includes('premium')) {
          return 'premium';
        }
        if (
          idStr === 'regular' ||
          idStr.includes('regular') ||
          nameStr.includes('regular') ||
          nameStr.includes('standard') ||
          nameStr.includes('basic')
        ) {
          return 'regular';
        }

        if (plans && Array.isArray(plans)) {
          const matched = plans.find(
            (p: any) =>
              (p.id && (p.id.toLowerCase() === idStr || p.id.toLowerCase() === nameStr)) ||
              (p.name && (p.name.toLowerCase() === nameStr || p.name.toLowerCase() === idStr))
          );
          if (matched) {
            const pId = String(matched.id || '').toLowerCase();
            const pName = String(matched.name || '').toLowerCase();
            if (pId.includes('elite') || pName.includes('elite')) return 'elite';
            if (pId.includes('premium') || pName.includes('premium')) return 'premium';
            if (pId.includes('regular') || pName.includes('regular')) return 'regular';
          }
        }

        const amt = Number(inv.amount) || 0;
        if (amt >= 1000000) return 'elite';
        if (amt >= 100000) return 'premium';
        if (amt > 0) return 'regular';
        return null;
      };

      for (const inv of sorted) {
        const detected = resolvePlanFromInv(inv);
        if (detected) return detected;
      }
      return 'regular';
    }

    const profilePlanStr = String(
      profile?.active_plan_name ||
        profile?.active_plan_id ||
        profile?.active_plan ||
        profile?.plan_name ||
        profile?.plan_id ||
        profile?.plan ||
        profile?.investment_plan ||
        profile?.tier ||
        profile?.migration_plan ||
        ''
    )
      .toLowerCase()
      .trim();

    if (profilePlanStr.includes('elite')) return 'elite';
    if (profilePlanStr.includes('premium')) return 'premium';
    if (profilePlanStr.includes('regular')) return 'regular';

    const invested = Number(
      profile?.remaining_upgraded_assets ?? profile?.total_invested ?? 0
    );
    if (invested >= 1000000) return 'elite';
    if (invested >= 100000) return 'premium';

    return 'regular';
  }, [activeInvestmentsList, plans, profile]);

  const botConfig = useMemo(() => {
    const explicitRobot = String(profile?.active_robot || '').trim();
    if (explicitRobot && ROBOT_IMAGES[explicitRobot]) {
      const upper = explicitRobot.toUpperCase();
      return {
        robotName: explicitRobot,
        badgeLabel: isPaused ? `${upper} PAUSED` : `${upper} ACTIVE`,
        image: ROBOT_IMAGES[explicitRobot],
      };
    }

    switch (activePlanType) {
      case 'elite':
        return {
          robotName: 'AI 3.0',
          badgeLabel: isPaused ? 'AI 3.0 PAUSED' : 'AI 3.0 ACTIVE',
          image: ROBOT_IMAGES['AI 3.0'],
        };
      case 'premium':
        return {
          robotName: 'AI 2.5',
          badgeLabel: isPaused ? 'AI 2.5 PAUSED' : 'AI 2.5 ACTIVE',
          image: ROBOT_IMAGES['AI 2.5'],
        };
      case 'regular':
      default:
        return {
          robotName: 'AI 2.0',
          badgeLabel: isPaused ? 'AI 2.0 PAUSED' : 'AI 2.0 ACTIVE',
          image: ROBOT_IMAGES['AI 2.0'],
        };
    }
  }, [activePlanType, profile?.active_robot, isPaused]);

  const operationalStatus: RobotOperationalStatus = useMemo(() => {
    if (!isConfirmedActive && !isStatusKnown) return 'syncing';
    if (!isConfirmedActive) return 'offline';
    if (isPaused) return 'paused';
    if (progress >= 99.2) return 'processing';
    if (progress <= 0.1) return 'analyzing';
    return 'active';
  }, [isConfirmedActive, isStatusKnown, isPaused, progress]);

  useEffect(() => {
    if (!user || !profile || !isConfirmedActive || !profile.roi_cycle_start) {
      setProgress(0);
      setTimeLeft('00:00:00');
      setLiveEarnings(0);
      return;
    }

    const updateTick = () => {
      const now = new Date().getTime();
      let hours = 24;
      if (activeInvestmentsList && activeInvestmentsList.length > 0) {
        const firstActive = activeInvestmentsList[0];
        const matchingPlan = (plans || []).find(
          (p: any) =>
            p.id === firstActive.plan_id ||
            (p.id || '').toLowerCase() === (firstActive.plan_name || '').toLowerCase() ||
            (p.name || '').toLowerCase() === (firstActive.plan_name || '').toLowerCase() ||
            (firstActive.amount >= p.min && firstActive.amount <= p.max)
        );
        if (matchingPlan && matchingPlan.cycle_duration_hours !== undefined) {
          hours = matchingPlan.cycle_duration_hours;
        }
      }
      const totalDuration = hours * 60 * 60 * 1000;
      const cycleStart = new Date(profile.roi_cycle_start).getTime();
      const elapsed = Math.max(0, now - cycleStart);

      const currentCycleElapsed = elapsed % totalDuration;
      const currentProgress = (currentCycleElapsed / totalDuration) * 100;

      setProgress(currentProgress);
      setLiveEarnings(yieldSum * (currentProgress / 100));

      const diff = Math.max(0, totalDuration - currentCycleElapsed);
      const h = Math.floor(diff / (1000 * 60 * 60));
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const s = Math.floor((diff % (1000 * 60)) / 1000);
      setTimeLeft(
        `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s
          .toString()
          .padStart(2, '0')}`
      );
    };

    updateTick();
    const interval = setInterval(updateTick, 1000);
    return () => clearInterval(interval);
  }, [
    user?.uid,
    profile?.roi_cycle_start,
    isConfirmedActive,
    yieldSum,
    plans,
    activeInvestmentsList,
  ]);

  return {
    isConfirmedActive,
    isStatusKnown,
    isPaused,
    operationalStatus,
    yieldSum,
    progress,
    timeLeft,
    liveEarnings,
    activePlanType,
    robotName: botConfig.robotName,
    aiBadgeLabel: botConfig.badgeLabel,
    activeRobotImage: isConfirmedActive ? botConfig.image : OFFLINE_ROBOT_IMAGE,
    activeInvestmentsList,
  };
}
