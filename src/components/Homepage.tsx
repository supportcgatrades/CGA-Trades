import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Building2, 
  Wallet, 
  Coins, 
  Bot, 
  Zap,
  Activity,
  Clock,
  X,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  BookOpen,
  Cpu,
  History,
  User,
  Layout,
  Gift,
  Bell,
  Star,
  Users,
  Info,
  HelpCircle,
  Handshake,
  Compass,
  ArrowRightLeft,
  Settings,
  Eye,
  EyeOff,
  ShieldCheck,
  Sparkles,
  Calendar,
  ChevronRight
} from 'lucide-react';
import { cn, formatCurrency } from '../lib/utils';
import { useNavigate } from 'react-router-dom';
import Footer from './Footer';
import { useAuth, isLegacyUser } from '../contexts/AuthContext';
import { useLanguage } from '../contexts/LanguageContext';
import { useUI } from '../contexts/UIContext';
import { DynamicBalance } from './DynamicBalance';
import { RotatingButtonText } from './RotatingButtonText';
import { collection, query, where, onSnapshot, doc, updateDoc, runTransaction, increment } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { toast } from 'sonner';
import { isGoogleProfileIncomplete } from '../utils/googleProfile';
import { broadcastActivity } from '../lib/activity_logger';
import { useTradingOverviewData } from '../services/tradingOverviewService';

import TopInvestorsSection from './TopInvestorsSection';
import WhyChooseSection from './WhyChooseSection';
import { ROIEngineStats } from './ROIEngineDisplay';
import LiveActivityNotification from './LiveActivityNotification';
import { useMode } from '../contexts/ModeContext';
import MobilePullDownGesture from './MobilePullDownGesture';
import BetaHomeCustomizer from './BetaHomeCustomizer';

const MemoizedTopInvestorsSection = React.memo(TopInvestorsSection);
const MemoizedWhyChooseSection = React.memo(WhyChooseSection);

export default function Homepage() {
  const { user, profile, activeInvestments: authActiveInvestments, activeInvestmentsLoaded } = useAuth();
  const { t } = useLanguage();
  const { mode, isLite, isBeta } = useMode();
  const { requestPopup, closePopup, activePopupId, openTransferModal, openVerificationPrompt } = useUI();
  const navigate = useNavigate();

  const handleInvestAction = () => {
    if (user && isGoogleProfileIncomplete(user, profile)) {
      openVerificationPrompt("Please verify your account to access this feature.");
      return;
    }
    navigate('/invest');
  };

  const handleFundAction = () => {
    if (user && isGoogleProfileIncomplete(user, profile)) {
      openVerificationPrompt("Please verify your account to access this feature.");
      return;
    }
    navigate('/fund/deposit');
  };
  const [showBalance, setShowBalance] = useState(() => localStorage.getItem('show_homepage_balance') !== 'false');
  
  const [isLight, setIsLight] = useState(() => document.documentElement.classList.contains('light'));
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsLight(document.documentElement.classList.contains('light'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  const [investmentsLoaded, setInvestmentsLoaded] = useState<boolean>(() => {
    try {
      if (typeof window !== 'undefined' && sessionStorage.getItem('cga_investments_cache')) {
        return true;
      }
    } catch {}
    return false;
  });

  const [investments, setInvestments] = useState<any[]>(() => {
    try {
      if (typeof window !== 'undefined') {
        const cached = sessionStorage.getItem('cga_investments_cache');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
    } catch {}
    return [];
  });

  const effectiveInvestments = useMemo(() => {
    if (investments && investments.length > 0) return investments;
    if (authActiveInvestments && authActiveInvestments.length > 0) return authActiveInvestments;
    return [];
  }, [investments, authActiveInvestments]);

  const isInvestmentsAuthoritativelyKnown = investmentsLoaded || activeInvestmentsLoaded || effectiveInvestments.some((i: any) => i.status === 'active');

  useEffect(() => {
    if (!user) return;

    // Listen to investments to determine state
    const qInv = query(collection(db, 'investments'), where('user_id', '==', user.uid));
    const unsubInvestments = onSnapshot(qInv, (snap) => {
      const list = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setInvestments(list);
      setInvestmentsLoaded(true);
      try {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('cga_investments_cache', JSON.stringify(list));
        }
      } catch {}
    }, (error) => {
        console.error("Error fetching investments:", error);
        setInvestmentsLoaded(true);
    });

    return () => unsubInvestments();
  }, [user, profile]);

  const tradingData = useTradingOverviewData();

  const [showCheckInPopup, setShowCheckInPopup] = useState(false);
  const [claimStatus, setClaimStatus] = useState<'idle' | 'claiming' | 'claimed'>('idle');
  const [activeSlide, setActiveSlide] = useState(0);

  const [showExploreModal, setShowExploreModal] = useState(false);

  // CGA Beta Mobile Home Screen Edit Mode Long-Press Controller
  const [isBetaHomeEditing, setIsBetaHomeEditing] = useState(false);
  const homeLongPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  const homeTouchStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const homeDidTriggerLongPressRef = useRef(false);

  const cancelHomeLongPress = useCallback(() => {
    if (homeLongPressTimerRef.current) {
      clearTimeout(homeLongPressTimerRef.current);
      homeLongPressTimerRef.current = null;
    }
    homeTouchStartPosRef.current = null;
  }, []);

  const handleHomeTouchStart = useCallback((clientX: number, clientY: number, target: EventTarget | null) => {
    if (isBetaHomeEditing) return;
    if (target instanceof HTMLElement && target.closest('[data-no-longpress="true"]')) {
      return;
    }

    homeTouchStartPosRef.current = { x: clientX, y: clientY };
    homeDidTriggerLongPressRef.current = false;

    if (homeLongPressTimerRef.current) {
      clearTimeout(homeLongPressTimerRef.current);
    }

    homeLongPressTimerRef.current = setTimeout(() => {
      homeDidTriggerLongPressRef.current = true;
      setIsBetaHomeEditing(true);

      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate([40, 40]);
        } catch (_) {}
      }
    }, 600);
  }, [isBetaHomeEditing]);

  const handleHomeTouchMove = useCallback((clientX: number, clientY: number) => {
    if (!homeTouchStartPosRef.current || !homeLongPressTimerRef.current) return;
    const dx = Math.abs(clientX - homeTouchStartPosRef.current.x);
    const dy = Math.abs(clientY - homeTouchStartPosRef.current.y);
    if (dx > 8 || dy > 8) {
      cancelHomeLongPress();
    }
  }, [cancelHomeLongPress]);

  const handleHomeTouchEnd = useCallback(() => {
    cancelHomeLongPress();
    if (homeDidTriggerLongPressRef.current) {
      setTimeout(() => {
        homeDidTriggerLongPressRef.current = false;
      }, 300);
    }
  }, [cancelHomeLongPress]);

  useEffect(() => {
    return () => {
      if (homeLongPressTimerRef.current) {
        clearTimeout(homeLongPressTimerRef.current);
      }
    };
  }, []);

  const toTitleCase = (str: string) => {
    return str
      .toLowerCase()
      .split(' ')
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  const getGreeting = () => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 18) return 'Good afternoon';
    return 'Good evening';
  };

  // Compound popup states
  const [showCompoundPopup, setShowCompoundPopup] = useState(false);
  const [showCompoundSuccess, setShowCompoundSuccess] = useState(false);
  const [isConfirmingSkip, setIsConfirmingSkip] = useState(false);
  const [isCompounding, setIsCompounding] = useState(false);
  const [showDurationSelector, setShowDurationSelector] = useState(false);
  const [selectedCompoundingDays, setSelectedCompoundingDays] = useState<number | 'instant'>(30);

  const localNow = new Date();
  const todayDateStr = [localNow.getFullYear(), String(localNow.getMonth() + 1).padStart(2, '0'), String(localNow.getDate()).padStart(2, '0')].join('-');

  const lastCompoundDate = profile?.withdraw_methods?.last_compound_popup_date || 
                           (user ? localStorage.getItem(`last_compound_popup_date_${user.uid}`) : '') || '';
  
  const hasActiveInvestment = investments.some(i => i.status === 'active');
  const availableBalance = profile?.available_balance || 0;
  const rewardBalance = profile?.withdraw_methods?.reward_dollar_balance ?? profile?.reward_dollar_balance ?? 0;
  const hasEligibleBalance = availableBalance >= 5 || rewardBalance >= 5;

  const shouldShowCompoundToday = !lastCompoundDate || lastCompoundDate !== todayDateStr;
  const isAutoCompound = !!(
    profile?.auto_compound_enabled &&
    profile?.auto_compound_end_date &&
    new Date(profile.auto_compound_end_date).getTime() > new Date().getTime()
  );
  const isAutoCompoundActive = isAutoCompound;

  const isCompoundSessionDismissed = typeof window !== 'undefined' && sessionStorage.getItem('cga_compound_session_dismissed') === todayDateStr;
  const isCompoundPopupEligible = user && profile && investmentsLoaded && hasActiveInvestment && shouldShowCompoundToday && hasEligibleBalance && !isAutoCompound && !isCompoundSessionDismissed;

  // Trigger Compound Popup
  useEffect(() => {
    if (!user || !profile || !investmentsLoaded) return;

    if (isCompoundPopupEligible && !showCompoundPopup && activePopupId !== 'compound-profits') {
      const timer = setTimeout(() => {
        requestPopup(
          'compound-profits', 
          () => {
            setShowCompoundPopup(true);
            setIsConfirmingSkip(false);
          }, 
          () => {
            setShowCompoundPopup(false);
          }
        );
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [user, profile, investmentsLoaded, isCompoundPopupEligible, showCompoundPopup, activePopupId, requestPopup]);

  // Handle other popups conditional suspension
  useEffect(() => {
    if (!user || !profile || !investmentsLoaded) return;
    
    // SUSPEND daily check-in popup if compound popup is eligible, showing, or compound success popup is showing !
    if (isCompoundPopupEligible || showCompoundPopup || showCompoundSuccess) {
      return;
    }

    // Check if session dismissed
    const isDailyClaimSessionDismissed = typeof window !== 'undefined' && sessionStorage.getItem('cga_daily_claim_session_dismissed') === todayDateStr;
    if (isDailyClaimSessionDismissed) return;

    // Check if yesterday or today claimed in profile record
    const claimedDates = profile?.withdraw_methods?.claimed_dates || profile?.claimed_dates || [];
    const alreadyClaimed = claimedDates.includes(todayDateStr);

    if (!alreadyClaimed && !showCheckInPopup) {
      // Show Check-In popup first (slightly delayed for a premium entry flow)
      const timer = setTimeout(() => {
        requestPopup('daily-check-in', () => setShowCheckInPopup(true), () => setShowCheckInPopup(false));
      }, 1000);
      return () => clearTimeout(timer);
    }
  }, [user, profile, investmentsLoaded, isCompoundPopupEligible, showCompoundPopup, showCompoundSuccess, showCheckInPopup, requestPopup, todayDateStr]);

  const isClaimingRef = useRef(false);

  const handleDismissDailyClaim = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) e.stopPropagation();
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('cga_daily_claim_session_dismissed', todayDateStr);
      }
    } catch {}
    setShowCheckInPopup(false);
    closePopup('daily-check-in');
    setClaimStatus('idle');
    isClaimingRef.current = false;
  };

  const handleDailyClaim = async (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) e.stopPropagation();
    if (!user || isClaimingRef.current || claimStatus !== 'idle') return;
    
    // Check network connectivity first
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error("Network unavailable. Please reconnect and try again.");
      return;
    }
    
    isClaimingRef.current = true;
    setClaimStatus('claiming');
    const toastId = toast.loading("Processing check-in...");
    
    try {
      if (!auth.currentUser && auth.authStateReady) {
        await auth.authStateReady();
      }
      const activeUser = auth.currentUser || user;
      if (!activeUser?.uid) {
        throw new Error("Authentication required. Please sign in to claim.");
      }

      const now = new Date();
      const nowIso = now.toISOString();
      const currentTodayDateStr = [
        now.getFullYear(), 
        String(now.getMonth() + 1).padStart(2, '0'), 
        String(now.getDate()).padStart(2, '0')
      ].join('-');

      const yesterdayDate = new Date(now);
      yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      const yStr = [
        yesterdayDate.getFullYear(), 
        String(yesterdayDate.getMonth() + 1).padStart(2, '0'), 
        String(yesterdayDate.getDate()).padStart(2, '0')
      ].join('-');

      const userRef = doc(db, 'users', activeUser.uid);

      await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) {
          throw new Error("Core profile record does not exist on CGA Trades protocol.");
        }

        const userData = userSnap.data();
        const existingWithdrawMethods = userData.withdraw_methods || {};
        
        // Retrieve current reward tracking state nested under withdraw_methods
        const currentStreak = existingWithdrawMethods.current_streak || 0;
        const lastCheckIn = existingWithdrawMethods.last_check_in || '';
        const claimedDatesList = existingWithdrawMethods.claimed_dates || userData.claimed_dates || [];
        const claimedDatesSet = new Set(claimedDatesList);

        // Check if already claimed today
        if (claimedDatesSet.has(currentTodayDateStr)) {
          throw new Error("Already signed attendance for today.");
        }

        const lastCheckInDateOnly = lastCheckIn ? lastCheckIn.split('T')[0] : '';

        // Calculate new streak
        let newStreak = 1;
        if (lastCheckIn) {
          if (lastCheckInDateOnly === yStr) {
            newStreak = currentStreak + 1;
          } else if (lastCheckInDateOnly === currentTodayDateStr) {
            newStreak = currentStreak;
          } else {
            newStreak = 1;
          }
        }

        const newClaimedDates = [...claimedDatesList, currentTodayDateStr];
        const newPointsBalance = (existingWithdrawMethods.points_balance || userData.points_balance || 0) + 1;
        const newTotalClaimedDays = (existingWithdrawMethods.total_claimed_days || 0) + 1;

        // Perform transaction write update
        transaction.update(userRef, {
          points_balance: newPointsBalance,
          withdraw_methods: {
            ...existingWithdrawMethods,
            points_balance: newPointsBalance,
            total_claimed_days: newTotalClaimedDays,
            current_streak: newStreak,
            last_check_in: nowIso,
            claimed_dates: newClaimedDates
          }
        });

        // Write Transaction Log
        const txRef = doc(collection(db, 'transactions'));
        transaction.set(txRef, {
          user_id: activeUser.uid,
          type: 'points_gain',
          amount: 1,
          status: 'approved',
          created_at: nowIso,
          description: 'Daily Check-In Incentive'
        });

        // Write Notification Log
        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          user_id: activeUser.uid,
          type: 'success',
          title: 'Daily Check-In Successful',
          message: 'Successfully checked in today! 1 Point has been credited to your balance.',
          read: false,
          created_at: nowIso
        });
      });

      toast.success("Successfully checked-in today! +1 CGA Point credited.", { id: toastId });
      setClaimStatus('claimed');
      try {
        if (typeof window !== 'undefined') {
          sessionStorage.setItem('cga_daily_claim_session_dismissed', currentTodayDateStr);
        }
      } catch {}
      
      // Close popup immediately upon authoritative success
      setTimeout(() => {
        setShowCheckInPopup(false);
        closePopup('daily-check-in');
      }, 500);

    } catch (err: any) {
      console.error("Daily claim error:", err);
      setClaimStatus('idle');
      if (err?.message?.includes("Already signed attendance")) {
        toast.info("Attendance already confirmed for today.", { id: toastId });
        try {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('cga_daily_claim_session_dismissed', todayDateStr);
          }
        } catch {}
        setShowCheckInPopup(false);
        closePopup('daily-check-in');
      } else {
        toast.error(err.message || "Failed to process check-in. Please try again.", { id: toastId });
      }
    } finally {
      isClaimingRef.current = false;
    }
  };

  const isCompoundingRef = useRef(false);
  const isTogglingAutoCompoundRef = useRef(false);

  const handleDismissCompound = (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) e.stopPropagation();
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('cga_compound_session_dismissed', todayDateStr);
      }
    } catch {}
    setShowCompoundPopup(false);
    closePopup('compound-profits');
    setIsConfirmingSkip(false);
    setShowDurationSelector(false);
  };

  const handleCancelClick = (e?: React.MouseEvent | React.TouchEvent) => {
    // When a user clicks Cancel, close the popup immediately without trapping or compounding
    handleDismissCompound(e);
  };

  const executeAutoCompoundingIfEligible = async () => {
    if (!user || isCompoundingRef.current) return;
    try {
      const userRef = doc(db, 'users', user.uid);
      const nowIso = new Date().toISOString();
      let transferred = 0;

      await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) return;
        const userData = userSnap.data();

        if (!userData.auto_compound_enabled) return;

        const curAvail = userData.available_balance || 0;
        const curRew = userData.withdraw_methods?.reward_dollar_balance ?? userData.reward_dollar_balance ?? 0;

        let availDed = curAvail >= 5 ? curAvail : 0;
        let rewDed = curRew >= 5 ? curRew : 0;
        const total = availDed + rewDed;

        if (total < 5) return;
        transferred = total;

        const updates: any = {};
        if (availDed > 0) {
          updates.available_balance = increment(-availDed);
        }
        if (rewDed > 0) {
          const wm = userData.withdraw_methods || {};
          const oldRew = wm.reward_dollar_balance ?? userData.reward_dollar_balance ?? 0;
          updates.withdraw_methods = {
            ...wm,
            reward_dollar_balance: oldRew - rewDed
          };
        }

        updates.total_invested = increment(total);

        const wmUpdate = updates.withdraw_methods || userData.withdraw_methods || {};
        const existingCompounds = wmUpdate.compounded_amounts || userData.compounded_amounts || [];
        updates.withdraw_methods = {
          ...wmUpdate,
          compounded_amounts: [...existingCompounds, total],
          last_compound_popup_date: todayDateStr
        };

        if (userData.compounded_amounts) {
          updates.compounded_amounts = [...(userData.compounded_amounts || []), total];
        }

        transaction.update(userRef, updates);

        if (availDed > 0) {
          const txRef1 = doc(collection(db, 'transactions'));
          transaction.set(txRef1, {
            user_id: user.uid,
            type: 'compound',
            type_detail: 'compound_available_balance',
            amount: availDed,
            status: 'approved',
            created_at: nowIso,
            description: 'Auto-Compounded Available Balance to active investment asset'
          });
        }
        if (rewDed > 0) {
          const txRef2 = doc(collection(db, 'transactions'));
          transaction.set(txRef2, {
            user_id: user.uid,
            type: 'compound',
            type_detail: 'compound_reward_balance',
            amount: rewDed,
            status: 'approved',
            created_at: nowIso,
            description: 'Auto-Compounded Reward Balance to active investment asset'
          });
        }

        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          user_id: user.uid,
          type: 'success',
          title: 'Balance Auto-Compounded to Assets',
          message: `Your balance of ${formatCurrency(total)} has been automatically transferred to your Asset Portfolio.`,
          read: false,
          created_at: nowIso
        });
      });

      if (transferred > 0) {
        localStorage.setItem(`last_compound_popup_date_${user.uid}`, todayDateStr);
        toast.success(`Auto-Compounded ${formatCurrency(transferred)} to Assets!`);
        broadcastActivity(
          profile?.name || "Client",
          "Compounded Balance to Assets",
          `$${transferred.toFixed(2)}`,
          true,
          "🔁"
        );
      }
    } catch (e) {
      console.warn("Auto-compound check execution:", e);
    }
  };

  // Run auto-compound check once per session when auto-compound is active
  useEffect(() => {
    if (!user || !profile || !isAutoCompound) return;
    const sessionExecutedKey = `cga_auto_compound_checked_${user.uid}_${todayDateStr}`;
    if (typeof window !== 'undefined' && sessionStorage.getItem(sessionExecutedKey)) return;
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(sessionExecutedKey, '1');
      }
    } catch {}
    executeAutoCompoundingIfEligible();
  }, [user, profile?.auto_compound_enabled, isAutoCompound]);

  const handleToggleAutoCompound = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (!user || isTogglingAutoCompoundRef.current) return;
    isTogglingAutoCompoundRef.current = true;

    const willEnable = !isAutoCompound;
    try {
      const userRef = doc(db, 'users', user.uid);
      if (willEnable) {
        const now = new Date();
        const duration = profile?.auto_compound_duration || 30;
        const endDate = new Date(now.getTime() + duration * 86400000);

        await updateDoc(userRef, {
          auto_compound_enabled: true,
          auto_compound_duration: duration,
          auto_compound_start_date: now.toISOString(),
          auto_compound_end_date: endDate.toISOString(),
          auto_compound_expired: false
        });

        // Automatically compound any eligible funds immediately
        await executeAutoCompoundingIfEligible();
      } else {
        await updateDoc(userRef, {
          auto_compound_enabled: false,
          auto_compound_end_date: null
        });
      }
    } catch (err: any) {
      console.error("Failed to toggle auto-compound:", err);
      toast.error("Failed to update Auto-Compound setting.");
    } finally {
      isTogglingAutoCompoundRef.current = false;
    }
  };

  const handleOpenManualCompound = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (isCompoundingRef.current) return;
    setIsConfirmingSkip(false);
    setShowDurationSelector(true);
    setShowCompoundPopup(true);
  };

  const handleCompoundClick = async (e?: React.MouseEvent | React.TouchEvent) => {
    if (e) e.stopPropagation();
    if (!user || isCompoundingRef.current || isCompounding) return;

    if (isAutoCompound) {
      handleDismissCompound();
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error("Network unavailable. Please reconnect and try again.");
      return;
    }

    isCompoundingRef.current = true;
    setIsCompounding(true);

    // If an automated duration schedule is selected (e.g. 15, 30, 90, 180, 365 Days)
    if (typeof selectedCompoundingDays === 'number') {
      const days = selectedCompoundingDays;
      const toastId = toast.loading(`Activating ${days}-day compounding protocol...`);
      try {
        const startDate = new Date();
        const endDate = new Date(startDate.getTime() + days * 86400000);
        const userRef = doc(db, 'users', user.uid);
        const nowIso = new Date().toISOString();

        await runTransaction(db, async (transaction) => {
          const userSnap = await transaction.get(userRef);
          if (!userSnap.exists()) {
            throw new Error("User profile not found.");
          }

          const userData = userSnap.data();
          const curAvailable = userData.available_balance || 0;
          const curReward = userData.withdraw_methods?.reward_dollar_balance ?? userData.reward_dollar_balance ?? 0;

          const availableDeduction = curAvailable >= 5 ? curAvailable : 0;
          const rewardDeduction = curReward >= 5 ? curReward : 0;
          const totalToCompound = availableDeduction + rewardDeduction;

          const updates: any = {
            auto_compound_enabled: true,
            auto_compound_duration: days,
            auto_compound_start_date: startDate.toISOString(),
            auto_compound_end_date: endDate.toISOString(),
            auto_compound_expired: false
          };

          if (totalToCompound >= 5) {
            if (availableDeduction > 0) {
              updates.available_balance = increment(-availableDeduction);
            }
            if (rewardDeduction > 0) {
              const existingWithdrawMethods = userData.withdraw_methods || {};
              const oldReward = existingWithdrawMethods.reward_dollar_balance ?? userData.reward_dollar_balance ?? 0;
              updates.withdraw_methods = {
                ...existingWithdrawMethods,
                reward_dollar_balance: oldReward - rewardDeduction
              };
            }
            updates.total_invested = increment(totalToCompound);
            const existingWithdrawMethodsUpdate = updates.withdraw_methods || userData.withdraw_methods || {};
            const existingCompounds = existingWithdrawMethodsUpdate.compounded_amounts || userData.compounded_amounts || [];
            updates.withdraw_methods = {
              ...existingWithdrawMethodsUpdate,
              compounded_amounts: [...existingCompounds, totalToCompound],
              last_compound_popup_date: todayDateStr
            };

            if (userData.compounded_amounts) {
              updates.compounded_amounts = [...(userData.compounded_amounts || []), totalToCompound];
            }
          }

          const notifRef = doc(collection(db, 'notifications'));
          transaction.set(notifRef, {
            user_id: user.uid,
            type: 'success',
            title: 'Automated Compounding Active',
            message: `Successfully set up ${days}-day automated compounding protocol${totalToCompound >= 5 ? ` and reinvested $${totalToCompound.toFixed(2)}` : ''}.`,
            read: false,
            created_at: nowIso
          });

          transaction.update(userRef, updates);

          if (availableDeduction > 0) {
            const txRef1 = doc(collection(db, 'transactions'));
            transaction.set(txRef1, {
              user_id: user.uid,
              type: 'compound',
              type_detail: 'compound_available_balance',
              amount: availableDeduction,
              status: 'approved',
              created_at: nowIso,
              description: `Automated Compounding (${days} Days) - Available Balance reinvestment`
            });
          }
          if (rewardDeduction > 0) {
            const txRef2 = doc(collection(db, 'transactions'));
            transaction.set(txRef2, {
              user_id: user.uid,
              type: 'compound',
              type_detail: 'compound_reward_balance',
              amount: rewardDeduction,
              status: 'approved',
              created_at: nowIso,
              description: `Automated Compounding (${days} Days) - Reward Balance reinvestment`
            });
          }
        });

        localStorage.setItem(`last_compound_popup_date_${user.uid}`, todayDateStr);
        toast.success(`Automated compounding protocol (${days} days) active!`, { id: toastId });
        handleDismissCompound();
      } catch (err: any) {
        console.error("Compounding schedule setup failed:", err);
        toast.error(err.message || "Failed to activate compounding schedule.", { id: toastId });
      } finally {
        isCompoundingRef.current = false;
        setIsCompounding(false);
      }
      return;
    }

    // Direct Instant Reinvestment to Assets
    const toastId = toast.loading("Processing compounding transfer to Assets...");
    try {
      const userRef = doc(db, 'users', user.uid);
      const nowIso = new Date().toISOString();
      let transferredAmount = 0;

      await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) {
          throw new Error("User profile not found.");
        }

        const userData = userSnap.data();
        const curAvailable = userData.available_balance || 0;
        const curReward = userData.withdraw_methods?.reward_dollar_balance ?? userData.reward_dollar_balance ?? 0;

        const walletsToCompound: ('available' | 'reward')[] = [];
        if (curAvailable >= 5) {
          walletsToCompound.push('available');
        }
        if (curReward >= 5) {
          walletsToCompound.push('reward');
        }

        let availableDeduction = 0;
        let rewardDeduction = 0;

        if (walletsToCompound.includes('available')) {
          availableDeduction = curAvailable;
        }
        if (walletsToCompound.includes('reward')) {
          rewardDeduction = curReward;
        }

        const totalToCompound = availableDeduction + rewardDeduction;
        if (totalToCompound <= 0) {
          throw new Error("Eligible balance threshold not met. Minimum amount is $5.");
        }

        transferredAmount = totalToCompound;

        const updates: any = {};
        if (availableDeduction > 0) {
          updates.available_balance = increment(-availableDeduction);
        }

        if (rewardDeduction > 0) {
          const existingWithdrawMethods = userData.withdraw_methods || {};
          const oldReward = existingWithdrawMethods.reward_dollar_balance ?? userData.reward_dollar_balance ?? 0;
          updates.withdraw_methods = {
            ...existingWithdrawMethods,
            reward_dollar_balance: oldReward - rewardDeduction
          };
        }

        updates.total_invested = increment(totalToCompound);

        const existingCompounds = userData.withdraw_methods?.compounded_amounts || userData.compounded_amounts || [];
        const newCompounds = [...existingCompounds, totalToCompound];

        const existingWithdrawMethodsUpdate = updates.withdraw_methods || userData.withdraw_methods || {};
        updates.withdraw_methods = {
          ...existingWithdrawMethodsUpdate,
          compounded_amounts: newCompounds,
          last_compound_popup_date: todayDateStr
        };

        if (userData.compounded_amounts) {
          const existingCompoundsStd = userData.compounded_amounts || [];
          updates.compounded_amounts = [...existingCompoundsStd, totalToCompound];
        }

        transaction.update(userRef, updates);

        if (availableDeduction > 0) {
          const txRef1 = doc(collection(db, 'transactions'));
          transaction.set(txRef1, {
            user_id: user.uid,
            type: 'compound',
            type_detail: 'compound_available_balance',
            amount: availableDeduction,
            status: 'approved',
            created_at: nowIso,
            description: 'Compounded Available Balance to active investment asset'
          });
        }
        if (rewardDeduction > 0) {
          const txRef2 = doc(collection(db, 'transactions'));
          transaction.set(txRef2, {
            user_id: user.uid,
            type: 'compound',
            type_detail: 'compound_reward_balance',
            amount: rewardDeduction,
            status: 'approved',
            created_at: nowIso,
            description: 'Compounded Reward Balance to active investment asset'
          });
        }

        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          user_id: user.uid,
          type: 'success',
          title: 'Balance Compounded to Assets',
          message: `Your balance of ${formatCurrency(totalToCompound)} has been successfully transferred to your Asset Portfolio. Reinvestment complete.`,
          read: false,
          created_at: nowIso
        });
      });

      localStorage.setItem(`last_compound_popup_date_${user.uid}`, todayDateStr);
      toast.success(`Transferred ${formatCurrency(transferredAmount)} to Assets!`, { id: toastId });

      broadcastActivity(
        profile?.name || "Client",
        "Compounded Balance to Assets",
        `$${transferredAmount.toFixed(2)}`,
        true,
        "🔁"
      );

      handleDismissCompound();
    } catch (err: any) {
      console.error("Compounding transfer failed:", err);
      toast.error(err.message || "Failed to process compounding transfer.", { id: toastId });
    } finally {
      isCompoundingRef.current = false;
      setIsCompounding(false);
    }
  };

  const selectCompoundingDuration = async (days: number) => {
    if (!user || isCompoundingRef.current) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      toast.error("Network unavailable. Please reconnect and try again.");
      return;
    }

    isCompoundingRef.current = true;
    setIsCompounding(true);
    const toastId = toast.loading(`Activating ${days}-day automated compounding schedule...`);

    try {
      const startDate = new Date();
      const endDate = new Date(startDate.getTime() + days * 86400000);

      const userRef = doc(db, 'users', user.uid);

      await runTransaction(db, async (transaction) => {
        const userSnap = await transaction.get(userRef);
        if (!userSnap.exists()) {
          throw new Error("User profile not found.");
        }

        const updates: any = {
          auto_compound_enabled: true,
          auto_compound_duration: days,
          auto_compound_start_date: startDate.toISOString(),
          auto_compound_end_date: endDate.toISOString(),
          auto_compound_expired: false
        };

        const nowIso = new Date().toISOString();
        const notifRef = doc(collection(db, 'notifications'));
        transaction.set(notifRef, {
          user_id: user.uid,
          type: 'success',
          title: 'Automated Compounding Active',
          message: `Successfully set up ${days}-day automated compounding protocol. Daily ROI will be reinvested automatically.`,
          read: false,
          created_at: nowIso
        });

        transaction.update(userRef, updates);
      });

      toast.success(`Automated compounding protocol (${days} days) active!`, { id: toastId });

      // Automatically execute compounding for any currently eligible funds
      await executeAutoCompoundingIfEligible();
      handleDismissCompound();
    } catch (err: any) {
      console.error("Compounding schedule setup failed:", err);
      toast.error(err.message || "Failed to activate compounding schedule.", { id: toastId });
    } finally {
      isCompoundingRef.current = false;
      setIsCompounding(false);
    }
  };

  const handleSkipConfirmYes = async () => {
    handleDismissCompound();
  };

  const handleSkipConfirmNo = () => {
    setIsConfirmingSkip(false);
  };

  const activeCount = investments.filter(i => i.status === 'active').length;

  const balanceSlides = [
    {
      id: 'assets',
      name: 'Total Assets',
      value: profile?.total_invested || 0,
    },
    {
      id: 'funding',
      name: 'Funding Balance', // This is the "deposit" balance
      value: profile?.funding_balance || 0,
    },
    {
      id: 'available',
      name: 'Available Balance', // This is the "withdrawal" balance
      value: profile?.available_balance || 0,
    }
  ];

  const firstName = useMemo(() => {
    const raw = profile?.name || user?.displayName || profile?.username || '';
    const trimmed = String(raw).trim();
    if (!trimmed) return 'Trader';
    return toTitleCase(trimmed.split(/\s+/)[0]);
  }, [profile?.name, profile?.username, user?.displayName]);

  const formattedCurrentDate = useMemo(() => {
    return new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
    });
  }, []);

  const renderWelcomeHero = () => (
    <div
      className={cn(
        "relative w-full overflow-hidden rounded-[22px] sm:rounded-[26px] px-3.5 py-3 sm:px-6 sm:py-5 border transition-colors duration-300",
        isLight
          ? "bg-gradient-to-br from-white via-[#f2fbf6] to-[#ddf5e6] border-emerald-200/60 shadow-[0_8px_28px_rgba(0,158,66,0.06)]"
          : "bg-gradient-to-br from-[#070a0f] via-[#091510] to-[#0a2316] border-white/10 shadow-[0_14px_36px_rgba(0,0,0,0.65)]"
      )}
    >
      {/* Decorative Candlestick & Wave Trading Backdrop (Right-aligned like Reference Image 2) */}
      <svg
        viewBox="0 0 360 170"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="pointer-events-none select-none absolute right-0 top-0 bottom-0 h-full w-[54%] sm:w-[46%] md:w-[38%] object-cover opacity-90"
        preserveAspectRatio="xMaxYMid slice"
      >
        <defs>
          <linearGradient id="heroWaveGrad" x1="40" y1="160" x2="350" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#009e42" stopOpacity="0.06" />
            <stop offset="55%" stopColor="#009e42" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#009e42" stopOpacity="0.72" />
          </linearGradient>
          <linearGradient id="heroWaveAccent" x1="80" y1="150" x2="360" y2="30" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.0" />
            <stop offset="65%" stopColor="#059669" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#047857" stopOpacity="0.92" />
          </linearGradient>
        </defs>
        {/* Ascending background wave */}
        <path
          d="M 10 170 C 90 155, 190 130, 270 72 C 305 46, 335 20, 360 5 L 360 170 Z"
          fill="url(#heroWaveGrad)"
        />
        <path
          d="M 75 170 C 170 155, 250 112, 320 52 C 338 37, 350 26, 360 18 L 360 170 Z"
          fill="url(#heroWaveAccent)"
        />
        {/* Crisp stylized candlesticks */}
        <g opacity={isLight ? 0.55 : 0.45}>
          {[
            { x: 118, wickTop: 94, wickBot: 148, bodyY: 106, bodyH: 26 },
            { x: 140, wickTop: 82, wickBot: 136, bodyY: 94, bodyH: 28 },
            { x: 162, wickTop: 64, wickBot: 124, bodyY: 74, bodyH: 34 },
            { x: 184, wickTop: 54, wickBot: 112, bodyY: 66, bodyH: 28 },
            { x: 206, wickTop: 42, wickBot: 98, bodyY: 50, bodyH: 32 },
            { x: 228, wickTop: 32, wickBot: 86, bodyY: 42, bodyH: 24 },
            { x: 250, wickTop: 22, wickBot: 74, bodyY: 30, bodyH: 26 },
            { x: 288, wickTop: 86, wickBot: 144, bodyY: 96, bodyH: 34 },
            { x: 308, wickTop: 72, wickBot: 134, bodyY: 84, bodyH: 32 },
            { x: 328, wickTop: 62, wickBot: 120, bodyY: 72, bodyH: 30 },
          ].map((c, idx) => (
            <g key={idx}>
              <line x1={c.x} y1={c.wickTop} x2={c.x} y2={c.wickBot} stroke="#009e42" strokeWidth="1.8" />
              <rect x={c.x - 4.5} y={c.bodyY} width="9" height={c.bodyH} rx="2" fill="#009e42" />
            </g>
          ))}
        </g>
      </svg>

      {/* Foreground Hero Content */}
      <div className="relative z-10 flex flex-col items-start max-w-[78%] sm:max-w-[70%]">
        <button
          type="button"
          onClick={() => navigate('/activity-calendar')}
          data-testid="home-calendar-btn"
          aria-label="Open Activity Calendar"
          className={cn(
            "inline-flex items-center gap-1.5 text-[11px] sm:text-[13px] font-semibold mb-1.5 px-2.5 py-1 -ml-2 rounded-full border transition-all cursor-pointer active:scale-95",
            isLight
              ? "bg-white/75 hover:bg-white border-emerald-200/70 hover:border-[#009e42]/45 text-slate-700 hover:text-[#009e42] shadow-2xs"
              : "bg-white/5 hover:bg-white/10 border-white/10 hover:border-emerald-400/40 text-zinc-200 hover:text-emerald-300"
          )}
        >
          <Calendar size={13} className="text-[#009e42] shrink-0" />
          <span>{formattedCurrentDate}</span>
          <ChevronRight size={12} className="opacity-65 shrink-0" />
        </button>

        <h2
          className={cn(
            "text-[21px] sm:text-2xl lg:text-[30px] font-extrabold leading-[1.14] tracking-tight",
            isLight ? "text-slate-900" : "text-white"
          )}
        >
          {getGreeting()},{' '}
          <span className="inline-block sm:block sm:mt-0.5 text-[#009e42] font-black" style={{ color: '#009e42' }}>
            {firstName} <span aria-hidden="true">👋</span>
          </span>
        </h2>

        <p
          className={cn(
            "mt-1 sm:mt-1.5 text-[11.5px] sm:text-sm font-medium",
            isLight ? "text-slate-600" : "text-zinc-400"
          )}
        >
          Here&apos;s your trading overview for today.
        </p>
      </div>
    </div>
  );

  const renderBalanceBoard = () => {
    const currentSlide = balanceSlides[activeSlide];
    const returnPct = tradingData.last7DaysReturnPct;
    const hasPositiveReturn = returnPct !== null && returnPct >= 0;

    return (
      <div
        className={cn(
          "relative w-full min-h-[134px] sm:min-h-[158px] border rounded-[24px] overflow-hidden group select-none transition-all duration-300",
          isLight
            ? "bg-white border-slate-200/85 shadow-[0_14px_38px_rgba(15,23,42,0.06)]"
            : "bg-[#0B0D13]/95 border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.85)] hover:border-[#009e42]/40 backdrop-blur-md"
        )}
      >
        <div className="bg-grid opacity-30" />
        <div className="absolute top-0 left-0 right-0 h-[1.5px] bg-gradient-to-r from-transparent via-[#009e42]/30 to-transparent pointer-events-none" />

        {/* Decorative Rising Emerald Bars + Upward Arrow Graphic (Bottom-Right) */}
        <svg
          viewBox="0 0 150 96"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="pointer-events-none select-none absolute bottom-1.5 right-2.5 sm:right-5 w-[92px] sm:w-[126px] h-[58px] sm:h-[80px] z-0 opacity-90"
        >
          <defs>
            <linearGradient id="emeraldBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="45%" stopColor="#009e42" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
            <linearGradient id="emeraldArrowGrad" x1="36" y1="44" x2="112" y2="8" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#009e42" />
            </linearGradient>
          </defs>
          {/* 5 ascending glossy bars */}
          <rect x="8" y="68" width="17" height="22" rx="4" fill="url(#emeraldBarGrad)" opacity="0.82" />
          <rect x="33" y="57" width="17" height="33" rx="4" fill="url(#emeraldBarGrad)" opacity="0.88" />
          <rect x="58" y="46" width="17" height="44" rx="4" fill="url(#emeraldBarGrad)" opacity="0.93" />
          <rect x="83" y="34" width="17" height="56" rx="4" fill="url(#emeraldBarGrad)" opacity="0.97" />
          <rect x="108" y="21" width="17" height="69" rx="4" fill="url(#emeraldBarGrad)" />
          {/* Curved ascending arrow */}
          <path
            d="M 46 40 C 66 36, 86 24, 102 9"
            stroke="url(#emeraldArrowGrad)"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d="M 92 8 L 104 7 L 103 19"
            stroke="#009e42"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {/* Swipeable Card Body */}
        <motion.div
          key={activeSlide}
          initial={{ opacity: 0, x: 18 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -18 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="relative z-10 w-full h-full px-4 py-3.5 sm:px-6 sm:py-5 flex flex-col justify-between cursor-grab active:cursor-grabbing"
          drag="x"
          dragConstraints={{ left: 0, right: 0 }}
          onDragEnd={(_, info) => {
            const swipeThreshold = 55;
            if (info.offset.x < -swipeThreshold) {
              setActiveSlide((prev) => Math.min(prev + 1, balanceSlides.length - 1));
            } else if (info.offset.x > swipeThreshold) {
              setActiveSlide((prev) => Math.max(prev - 1, 0));
            }
          }}
        >
          {/* Top Row: Slide Title + Compound/History controls + Green Eye Pill */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-1.5 min-w-0">
              <span
                className={cn(
                  "text-[11px] font-bold uppercase tracking-[0.12em]",
                  isLight ? "text-slate-600" : "text-zinc-300"
                )}
              >
                {currentSlide.name}
              </span>

              {(currentSlide.id === 'assets' || currentSlide.id === 'available') && (
                <div className="inline-flex items-center gap-1.5 ml-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isAutoCompound}
                    title={isAutoCompound ? "Auto-Compound enabled" : "Auto-Compound disabled"}
                    onClick={handleToggleAutoCompound}
                    className={cn(
                      "relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors duration-200 focus:outline-none select-none",
                      isAutoCompound
                        ? "bg-[#009e42]"
                        : isLight
                          ? "bg-slate-300 hover:bg-slate-400"
                          : "bg-white/20 hover:bg-white/30"
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "pointer-events-none inline-block h-3 w-3 transform rounded-full bg-white shadow-sm transition duration-200",
                        isAutoCompound ? "translate-x-3" : "translate-x-0.5"
                      )}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenManualCompound}
                    className={cn(
                      "px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer border select-none",
                      isLight
                        ? "bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-[#009e42] border-slate-200"
                        : "bg-white/5 hover:bg-white/10 text-slate-200 border-white/10 hover:border-[#009e42]/40"
                    )}
                  >
                    Compound
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate('/fund/transactions');
                }}
                className={cn(
                  "hidden sm:inline-flex items-center gap-1 px-2.5 py-1 border rounded-full text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer",
                  isLight
                    ? "bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-600 hover:text-[#009e42]"
                    : "bg-white/5 hover:bg-white/10 border-white/10 text-zinc-300 hover:text-[#009e42]"
                )}
              >
                <History size={11} />
                <span>History</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  const nextVal = !showBalance;
                  setShowBalance(nextVal);
                  localStorage.setItem('show_homepage_balance', String(nextVal));
                }}
                className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-full bg-[#009e42] hover:bg-[#02b84d] active:scale-95 text-[#ffffff] shadow-sm shadow-[#009e42]/25 transition-all cursor-pointer"
                title={showBalance ? "Hide balance" : "Show balance"}
                aria-label={showBalance ? "Hide balance" : "Show balance"}
              >
                {showBalance ? (
                  <Eye size={15} className="text-[#ffffff]" />
                ) : (
                  <EyeOff size={15} className="text-[#ffffff]" />
                )}
              </button>
            </div>
          </div>

          {/* Primary Bold Green Balance Display */}
          <div className="my-1.5 sm:my-2 pr-[100px] sm:pr-36 min-w-0">
            {showBalance ? (
              <DynamicBalance
                value={formatCurrency(currentSlide.value)}
                baseSizeMobile="text-[32px]"
                baseSizeDesktop="lg:text-[38px]"
                className="font-sans font-black tracking-tight text-[#009e42] tabular-nums leading-none"
                containerClassName="justify-start"
              />
            ) : (
              <div className="flex items-center min-h-[38px] select-none">
                <span
                  className={cn(
                    "text-2xl font-black tracking-[0.25em] leading-none",
                    isLight ? "text-slate-400" : "text-zinc-500"
                  )}
                >
                  *****
                </span>
              </div>
            )}
          </div>

          {/* Bottom Row: Real Performance Delta / History + Slide Dots */}
          <div className="flex items-center justify-between gap-2 pt-0.5 pr-20 sm:pr-28">
            <div className="flex items-center gap-2 min-w-0">
              {currentSlide.id === 'assets' ? (
                returnPct !== null ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate('/trading-overview');
                    }}
                    className="inline-flex items-center gap-1.5 text-left cursor-pointer group/perf"
                    title="Open Trading Overview"
                  >
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold tabular-nums",
                        hasPositiveReturn
                          ? isLight
                            ? "bg-emerald-50 text-[#009e42]"
                            : "bg-emerald-500/15 text-emerald-400"
                          : isLight
                            ? "bg-red-50 text-red-600"
                            : "bg-red-500/15 text-red-400"
                      )}
                    >
                      <span>{hasPositiveReturn ? '▲' : '▼'}</span>
                      <span>{`${hasPositiveReturn ? '+' : ''}${returnPct.toFixed(2)}%`}</span>
                    </span>
                    <span
                      className={cn(
                        "text-xs font-medium truncate group-hover/perf:underline",
                        isLight ? "text-slate-600" : "text-zinc-400"
                      )}
                    >
                      vs last week
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate('/trading-overview');
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 text-xs font-semibold hover:underline cursor-pointer",
                      isLight ? "text-[#009e42]" : "text-emerald-400"
                    )}
                  >
                    <Activity size={13} />
                    <span>View Trading Overview</span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/fund/transactions');
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold hover:underline cursor-pointer",
                    isLight ? "text-slate-600 hover:text-[#009e42]" : "text-zinc-400 hover:text-emerald-400"
                  )}
                >
                  <History size={12} />
                  <span>View Transactions</span>
                </button>
              )}
            </div>

            {/* Slide Switcher Dots */}
            <div className="flex items-center gap-1.5 shrink-0">
              {balanceSlides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveSlide(idx);
                  }}
                  className={cn(
                    "h-1.5 rounded-full transition-all duration-300 cursor-pointer",
                    activeSlide === idx
                      ? "bg-[#009e42] w-4"
                      : isLight
                        ? "bg-slate-200 hover:bg-slate-300 w-1.5"
                        : "bg-white/20 hover:bg-white/35 w-1.5"
                  )}
                  aria-label={`Show ${slide.name}`}
                />
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    );
  };

  const renderPrimaryActionsRow = (isDesktopGrid = false) => (
    <div
      className={cn(
        "grid grid-cols-4 gap-1.5 sm:gap-3 w-full",
        !isDesktopGrid && "max-w-xl mx-auto"
      )}
    >
      <button
        type="button"
        onClick={handleInvestAction}
        className={cn(
          "flex flex-col items-center justify-center gap-1 py-2.5 sm:py-3 px-1 sm:px-1.5 rounded-[18px] sm:rounded-[20px] min-h-[56px] sm:min-h-[66px] text-[9.5px] sm:text-[11px] font-black uppercase tracking-wider transition-all duration-200 active:scale-95 cursor-pointer",
          isLight
            ? "text-slate-800 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-[0_6px_18px_rgba(15,23,42,0.05)]"
            : "text-zinc-200 bg-zinc-900/90 border border-white/10 hover:border-blue-500/40 hover:text-white shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
        )}
      >
        <TrendingUp size={17} className={isLight ? "text-blue-600" : "text-blue-400"} />
        <span className="truncate max-w-full">Invest</span>
      </button>

      <button
        type="button"
        onClick={handleFundAction}
        className="flex flex-col items-center justify-center gap-1 py-2.5 sm:py-3 px-1 sm:px-1.5 rounded-[18px] sm:rounded-[20px] min-h-[56px] sm:min-h-[66px] text-[9.5px] sm:text-[11px] font-black uppercase tracking-wider text-[#ffffff] bg-[#009e42] hover:bg-[#02b84d] border border-[#009e42]/20 shadow-[0_8px_22px_rgba(0,158,66,0.28)] hover:shadow-[0_10px_26px_rgba(0,158,66,0.38)] active:scale-95 transition-all duration-200 cursor-pointer"
      >
        <Wallet size={17} className="text-[#ffffff]" />
        <span className="text-[#ffffff] truncate max-w-full">Fund</span>
      </button>

      <button
        type="button"
        onClick={() => navigate('/fund/withdraw')}
        className={cn(
          "flex flex-col items-center justify-center gap-1 py-2.5 sm:py-3 px-1 sm:px-1.5 rounded-[18px] sm:rounded-[20px] min-h-[56px] sm:min-h-[66px] text-[9.5px] sm:text-[11px] font-black uppercase tracking-wider transition-all duration-200 active:scale-95 cursor-pointer",
          isLight
            ? "text-slate-800 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-[0_6px_18px_rgba(15,23,42,0.05)]"
            : "text-zinc-200 bg-zinc-900/90 border border-white/10 hover:border-red-500/40 hover:text-white shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
        )}
      >
        <ArrowUpRight size={17} className={isLight ? "text-red-500" : "text-red-400"} />
        <span className="truncate max-w-full">Withdraw</span>
      </button>

      <button
        type="button"
        onClick={() => openTransferModal()}
        className={cn(
          "flex flex-col items-center justify-center gap-1 py-2.5 sm:py-3 px-1 sm:px-1.5 rounded-[18px] sm:rounded-[20px] min-h-[56px] sm:min-h-[66px] text-[9.5px] sm:text-[11px] font-black uppercase tracking-wider transition-all duration-200 active:scale-95 cursor-pointer",
          isLight
            ? "text-slate-800 bg-white border border-slate-200/80 hover:bg-slate-50 shadow-[0_6px_18px_rgba(15,23,42,0.05)]"
            : "text-zinc-200 bg-zinc-900/90 border border-white/10 hover:border-purple-500/40 hover:text-white shadow-[0_6px_18px_rgba(0,0,0,0.35)]"
        )}
      >
        <ArrowRightLeft size={17} className={isLight ? "text-violet-600" : "text-violet-400"} />
        <span className="truncate max-w-full">Transfer</span>
      </button>
    </div>
  );

  const exploreItems = [
    { label: 'Dashboard', path: '/dashboard', icon: Layout, betaOnly: false },
    { label: 'Trading Overview', path: '/trading-overview', icon: Activity, betaOnly: false },
    { label: 'Activity Calendar', path: '/activity-calendar', icon: Calendar, betaOnly: false },
    { label: 'Invest', path: '/invest', icon: TrendingUp, betaOnly: false },
    { label: 'Fund', path: '/fund/deposit', icon: Wallet, betaOnly: false },
    { label: 'Withdraw', path: '/fund/withdraw', icon: ArrowUpRight, betaOnly: false },
    { label: 'History', path: '/fund/transactions', icon: History, betaOnly: false },
    { label: 'Reward', path: '/rewards', icon: Gift, betaOnly: false },
    { label: 'Token', path: '/token', icon: Coins, betaOnly: true },
    { label: 'Mining', path: '/mining', icon: Cpu, betaOnly: true },
    { label: 'AI', path: '/ai-marketplace', icon: Bot, betaOnly: true },
    { label: 'Referrals', path: '/referrals', icon: Users, betaOnly: false },
    { label: 'Settings', path: '/settings', icon: Settings, betaOnly: false },
    { label: 'Daily Points', path: '/daily-points', icon: Zap, betaOnly: true }
  ].filter(item => !item.betaOnly || isBeta);

  return (
    <div className="w-full flex flex-col items-center pt-0 px-0.5 sm:px-3 lg:px-0">
      {/* Mobile Two-Stage Pull-Down Gesture (Refresh & Mode Switch) */}
      <MobilePullDownGesture />

      {/* Main Content Sections */}
      <div className="w-full flex flex-col items-center space-y-2.5 md:space-y-6 lg:space-y-7">

        {/* --- MOBILE LAYOUT (Compact, stacked, aligned to Reference Image 2) --- */}
        {isBeta ? (
          <div
            id="beta-mobile-home-container"
            className="w-full flex flex-col items-center md:hidden space-y-2.5 select-none"
            onTouchStartCapture={(e) => {
              if (e.touches.length === 1) {
                handleHomeTouchStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
              } else {
                cancelHomeLongPress();
              }
            }}
            onTouchMoveCapture={(e) => {
              if (e.touches.length === 1) {
                handleHomeTouchMove(e.touches[0].clientX, e.touches[0].clientY);
              } else {
                cancelHomeLongPress();
              }
            }}
            onTouchEndCapture={handleHomeTouchEnd}
            onTouchCancelCapture={cancelHomeLongPress}
            onMouseDownCapture={(e) => {
              if (e.button === 0) {
                handleHomeTouchStart(e.clientX, e.clientY, e.target);
              }
            }}
            onMouseMoveCapture={(e) => {
              handleHomeTouchMove(e.clientX, e.clientY);
            }}
            onMouseUpCapture={handleHomeTouchEnd}
            onClickCapture={(e) => {
              if (homeDidTriggerLongPressRef.current) {
                e.preventDefault();
                e.stopPropagation();
                homeDidTriggerLongPressRef.current = false;
              }
            }}
          >
            <div className="w-full max-w-xl mx-auto">
              {renderWelcomeHero()}
            </div>

            <BetaHomeCustomizer
              user={user}
              profile={profile}
              investments={effectiveInvestments}
              isLight={isLight}
              renderBalanceBoard={renderBalanceBoard}
              openTransferModal={openTransferModal}
              navigate={navigate}
              isEditing={isBetaHomeEditing}
              setIsEditing={setIsBetaHomeEditing}
              isLoaded={isInvestmentsAuthoritativelyKnown}
            />
          </div>
        ) : (
          <div className="w-full flex flex-col items-center space-y-2.5 md:hidden">
            {/* Welcome Hero */}
            <div className="w-full max-w-xl mx-auto">
              {renderWelcomeHero()}
            </div>

            {/* Total Assets Hero Card */}
            <div className="w-full max-w-xl mx-auto">
              {renderBalanceBoard()}
            </div>

            {/* 4 Quick Action Cards (INVEST, FUND, WITHDRAW, TRANSFER) */}
            {renderPrimaryActionsRow(false)}

            {/* Live Trading Dashboard Card */}
            <div className="w-full max-w-xl mx-auto">
              <ROIEngineStats
                investments={effectiveInvestments}
                profile={profile}
                user={user}
                variant="home"
                isLoaded={isInvestmentsAuthoritativelyKnown}
              />
            </div>
          </div>
        )}

        {/* --- DESKTOP & TABLET BENTO LAYOUT --- */}
        <div className="hidden md:flex flex-col w-full max-w-6xl mx-auto space-y-6 lg:space-y-8">
          {/* Welcome Hero Header */}
          {renderWelcomeHero()}

          {/* Primary 2-Column Bento Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full items-stretch">
            {/* Left Column: Balance Card + Primary & Secondary Quick Actions */}
            <div className="lg:col-span-6 flex flex-col justify-between gap-4">
              {renderBalanceBoard()}

              {renderPrimaryActionsRow(true)}

              {/* Secondary Utility Shortcuts */}
              <div className={cn("grid gap-2.5 w-full", isBeta ? "grid-cols-5" : "grid-cols-4")}>
                <button
                  type="button"
                  onClick={() => navigate('/trading-overview')}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl text-[10px] font-bold uppercase tracking-wider active:scale-95 transition-all cursor-pointer",
                    isLight
                      ? "text-[#009e42] bg-emerald-50/70 border border-emerald-200/80 hover:bg-emerald-50"
                      : "text-emerald-400 bg-[#009e42]/10 border border-[#009e42]/25 hover:bg-[#009e42]/15"
                  )}
                >
                  <Activity size={14} />
                  <span className="truncate">Overview</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigate('/fund/transactions')}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl text-[10px] font-bold uppercase tracking-wider active:scale-95 transition-all cursor-pointer",
                    isLight
                      ? "text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
                      : "text-zinc-300 bg-zinc-900/80 border border-white/10 hover:border-white/20 hover:text-white"
                  )}
                >
                  <History size={14} className={isLight ? "text-amber-600" : "text-amber-400"} />
                  <span className="truncate">History</span>
                </button>

                {isBeta && (
                  <button
                    type="button"
                    onClick={() => navigate('/ai-marketplace')}
                    className={cn(
                      "flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl text-[10px] font-bold uppercase tracking-wider active:scale-95 transition-all cursor-pointer",
                      isLight
                        ? "text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
                        : "text-zinc-300 bg-zinc-900/80 border border-white/10 hover:border-white/20 hover:text-white"
                    )}
                  >
                    <Bot size={14} className={isLight ? "text-purple-600" : "text-purple-400"} />
                    <span className="truncate">AI Market</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => navigate('/rewards')}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl text-[10px] font-bold uppercase tracking-wider active:scale-95 transition-all cursor-pointer",
                    isLight
                      ? "text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
                      : "text-zinc-300 bg-zinc-900/80 border border-white/10 hover:border-white/20 hover:text-white"
                  )}
                >
                  <Gift size={14} className={isLight ? "text-pink-600" : "text-pink-400"} />
                  <span className="truncate">Reward</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowExploreModal(true)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl text-[10px] font-bold uppercase tracking-wider active:scale-95 transition-all cursor-pointer",
                    isLight
                      ? "text-slate-700 bg-white border border-slate-200 hover:bg-slate-50"
                      : "text-zinc-300 bg-zinc-900/80 border border-white/10 hover:border-white/20 hover:text-white"
                  )}
                >
                  <Compass size={14} className="text-[#009e42]" />
                  <span className="truncate">Explore</span>
                </button>
              </div>
            </div>

            {/* Right Column: Live Trading Dashboard */}
            <div className="lg:col-span-6 flex">
              <ROIEngineStats
                investments={effectiveInvestments}
                profile={profile}
                user={user}
                variant="home"
                isLoaded={isInvestmentsAuthoritativelyKnown}
              />
            </div>
          </div>
        </div>

        <div className="mt-10 lg:mt-14 w-full">
          <MemoizedTopInvestorsSection />
        </div>
        <MemoizedWhyChooseSection />
      </div>

      {/* Daily Check-In/Claim Popup */}
      <AnimatePresence>
        {showCheckInPopup && (
          <motion.div 
            key="daily-check-in-popup-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex flex-col items-center justify-center p-4 pointer-events-auto"
          >
            {/* Reduced background blur - backdrop-blur-[2px] instead of heavy blur */}
            <div 
              onClick={handleDismissDailyClaim}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px] cursor-pointer"
            />
            
            {/* Flex column container keeping Card at top and CLAIM button below */}
            <div 
              onClick={(e) => e.stopPropagation()}
              className="flex flex-col items-center gap-5 max-w-[260px] w-full relative z-10 select-none pointer-events-auto"
            >
              
              {/* Premium Light, Transparent/Glassmorphic Card */}
              <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                transition={{ type: 'spring', duration: 0.4 }}
                className={cn(
                  "w-full rounded-2xl px-6 py-10 text-center relative overflow-hidden transition-all duration-300 pointer-events-auto",
                  isLight
                    ? "bg-white border border-slate-200 shadow-[0_15px_35px_rgba(0,0,0,0.08)]"
                    : "bg-[#050608]/80 border border-white/10 hover:border-white/20 backdrop-blur-md shadow-[0_15px_35px_rgba(0,0,0,0.5)]"
                )}
              >
                {/* Dismiss X button */}
                <button
                  type="button"
                  onClick={handleDismissDailyClaim}
                  className={cn(
                    "absolute top-3 right-3 p-1.5 rounded-full transition-colors cursor-pointer z-20",
                    isLight ? "text-slate-400 hover:text-slate-700 hover:bg-slate-100" : "text-white/40 hover:text-white hover:bg-white/10"
                  )}
                  aria-label="Dismiss check-in"
                >
                  <X size={14} />
                </button>

                {/* Decorative Accent Glow */}
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-28 h-28 bg-[#10B981]/5 rounded-full blur-xl pointer-events-none" />
                
                {/* Visual Icon Badge */}
                <div className={cn(
                  "mb-5 inline-flex w-12 h-12 rounded-xl items-center justify-center shadow-inner",
                  isLight ? "bg-emerald-50 border border-emerald-200 text-emerald-600" : "bg-white/5 border border-white/10 text-[#10B981]"
                )}>
                  <Coins size={22} className="animate-bounce" />
                </div>
                
                <h3 className={cn("text-sm font-black italic uppercase tracking-wider mb-3 font-sans", isLight ? "text-slate-900" : "text-white")}>
                  Daily Check-In
                </h3>
                
                <p className={cn("text-[10px] leading-relaxed max-w-[200px] mx-auto", isLight ? "text-slate-600" : "text-[#8E8A9E]")}>
                  Acknowledge your daily attendance to receive <span className="text-[#10B981] font-black tracking-wide">+1 CGA Point</span> instantly credited to your active wallet node.
                </p>
              </motion.div>
              
              {/* Standalone centered CLAIM button separated below */}
              <motion.button
                type="button"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ delay: 0.1 }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDailyClaim(e);
                }}
                disabled={claimStatus !== 'idle'}
                className={cn(
                  "px-8 py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.25em] text-white shadow-lg transition-all italic duration-200 cursor-pointer w-auto min-w-[150px] text-center touch-manipulation select-none pointer-events-auto",
                  claimStatus === 'idle' && "bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 active:scale-95 shadow-[0_8px_20px_rgba(16,185,129,0.2)]",
                  claimStatus === 'claiming' && (isLight ? "bg-slate-200 text-slate-500 cursor-wait" : "bg-[#1F1D2B]/50 border border-white/5 opacity-80 cursor-wait"),
                  claimStatus === 'claimed' && "bg-emerald-500/25 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 shadow-[0_4px_15px_rgba(16,185,129,0.15)] italic font-black uppercase"
                )}
              >
                {claimStatus === 'idle' && "Claim"}
                {claimStatus === 'claiming' && "Signing..."}
                {claimStatus === 'claimed' && "Claimed"}
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Explore Menu Popup */}
      <AnimatePresence>
        {showExploreModal && (
          <motion.div 
            key="explore-modal-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1100] flex items-center justify-center p-4 pointer-events-auto"
          >
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowExploreModal(false)}
              className={cn("absolute inset-0 backdrop-blur-md", isLight ? "bg-slate-900/40" : "bg-black/80")}
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ type: 'spring', duration: 0.5 }}
              className={cn(
                "relative max-w-3xl w-full max-h-[85vh] overflow-y-auto rounded-3xl p-6 sm:p-8 transition-all duration-300 flex flex-col z-10",
                isLight 
                  ? "bg-white border border-slate-200 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.12)]" 
                  : "bg-[#070b13] border border-white/10 shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)]"
              )}
            >
              {/* Header */}
              <div className={cn("flex items-center justify-between border-b pb-4 mb-6", isLight ? "border-slate-100" : "border-white/5")}>
                <div className="flex items-center gap-2.5">
                  <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center transition-colors", isLight ? "bg-emerald-50 text-emerald-600 border border-emerald-200/80" : "bg-[#009e42]/10 border border-[#009e42]/20 text-[#009e42]")}>
                    <Compass size={16} className="animate-spin-slow" />
                  </div>
                  <h3 className={cn("text-xs font-black uppercase tracking-[0.2em] font-sans transition-colors", isLight ? "text-slate-900" : "text-white")}>
                    Explore
                  </h3>
                </div>
                <button 
                  onClick={() => setShowExploreModal(false)}
                  className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer",
                    isLight 
                      ? "bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-500 hover:text-slate-800" 
                      : "bg-white/5 hover:bg-white/10 border border-white/5 hover:border-white/10 text-white/60 hover:text-white"
                  )}
                >
                  <X size={14} />
                </button>
              </div>

              {/* Grid of Links */}
              <div className="grid grid-cols-3 md:grid-cols-6 gap-3.5">
                {exploreItems.map((item) => (
                  <button
                    key={item.label}
                    onClick={() => {
                      setShowExploreModal(false);
                      if (user && isGoogleProfileIncomplete(user, profile) && (item.path.startsWith('/invest') || item.path.startsWith('/fund'))) {
                        openVerificationPrompt("Please verify your account to access this feature.");
                        return;
                      }
                      navigate(item.path);
                    }}
                    className={cn(
                      "group flex flex-col items-center justify-between p-3.5 border rounded-2xl aspect-square w-full transition-all duration-300 active:scale-95 cursor-pointer shadow-sm relative overflow-hidden",
                      isLight 
                        ? "bg-white hover:bg-slate-50/80 border-slate-200 hover:border-slate-300 hover:shadow-md" 
                        : "bg-[#101726]/40 hover:bg-[#18233c] border-white/5 hover:border-[#009e42]/30 hover:shadow-[0_10px_20px_rgba(0,158,66,0.15)]"
                    )}
                  >
                    {/* Hover Glow Accent Background */}
                    <div className={cn(
                      "absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none bg-gradient-to-br",
                      isLight 
                        ? "from-slate-100/50 to-transparent" 
                        : "from-[#009e42]/10 to-transparent"
                    )} />

                    {/* Premium Hovering Page Icon wrapper */}
                    <div className={cn(
                      "flex-1 flex items-center justify-center transition-all duration-300 transform group-hover:scale-105",
                      isLight 
                        ? "text-slate-700 group-hover:text-slate-900" 
                        : "text-slate-400 group-hover:text-[#009e42]"
                    )}>
                      <item.icon size={26} className="transition-all duration-300" />
                    </div>

                    <div className={cn(
                      "w-full border py-1.5 px-1.5 text-center transition-all duration-300 relative z-10 rounded-xl",
                      isLight 
                        ? "bg-white border-slate-200/90 group-hover:border-slate-300" 
                        : "bg-white/5 group-hover:bg-[#009e42]/10 border-white/5 group-hover:border-[#009e42]/25"
                    )}>
                      <span className={cn(
                        "block text-[10px] font-bold tracking-wider truncate transition-colors duration-300",
                        isLight 
                          ? "text-slate-700 group-hover:text-slate-900" 
                          : "text-white group-hover:text-[#009e42]"
                      )}>
                        {item.label}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compound Your Profits Popup */}
      <AnimatePresence>
        {showCompoundPopup && (() => {
          const isAutoCompoundActive = !!(
            profile?.auto_compound_enabled &&
            profile?.auto_compound_end_date &&
            new Date(profile.auto_compound_end_date).getTime() > new Date().getTime()
          );

          return (
            <motion.div 
              key="compound-popup-overlay"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[1000] flex flex-col items-center justify-center p-4 pointer-events-auto"
            >
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={handleDismissCompound}
                className="absolute inset-0 bg-black/60 backdrop-blur-[2px] cursor-pointer"
              />
              
              {/* Flex column container keeping Card at top and buttons below, matching Daily Reward layout */}
              <div className={cn(
                "flex flex-col items-center gap-5 w-full relative z-10 select-none transition-all duration-300",
                showDurationSelector && !isAutoCompoundActive ? "max-w-[340px]" : "max-w-[300px] sm:max-w-[320px]"
              )}>
                
                <motion.div 
                  initial={{ opacity: 0, scale: 0.95, y: 15 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 15 }}
                  transition={{ type: 'spring', duration: 0.4 }}
                  className={cn(
                    "w-full rounded-2xl px-6 py-10 text-center relative overflow-hidden transition-all duration-300",
                    isLight 
                      ? "bg-white border border-slate-200 shadow-[0_15px_35px_rgba(0,0,0,0.08)]"
                      : "bg-[#050608]/80 border border-white/10 hover:border-white/20 backdrop-blur-md shadow-[0_15px_35px_rgba(0,0,0,0.5)]"
                  )}
                >
                  {/* Close button */}
                  <button
                    type="button"
                    onClick={handleDismissCompound}
                    className={cn(
                      "absolute top-3 right-3 p-1.5 rounded-full transition-colors cursor-pointer z-20",
                      isLight ? "text-slate-400 hover:text-slate-700 hover:bg-slate-100" : "text-white/40 hover:text-white hover:bg-white/10"
                    )}
                    aria-label="Close"
                  >
                    <X size={14} />
                  </button>

                  {/* Decorative Glow */}
                  <div className={cn(
                    "absolute top-0 left-1/2 -translate-x-1/2 w-28 h-28 rounded-full blur-xl pointer-events-none",
                    isConfirmingSkip ? "bg-red-500/5" : "bg-[#10B981]/5"
                  )} />
                  
                  {/* Confirmation Dialogue, Active plan view, selection grid or Intro view */}
                  {isConfirmingSkip ? (
                    <div>
                      <div className={cn(
                        "mb-5 inline-flex w-12 h-12 rounded-xl items-center justify-center text-red-500 shadow-inner",
                        isLight ? "bg-red-50 border border-red-200" : "bg-white/5 border border-white/10"
                      )}>
                        <Clock size={22} className="animate-pulse" />
                      </div>
                      
                      <h3 className={cn("text-sm font-black italic uppercase tracking-wider mb-3 font-sans", isLight ? "text-slate-900" : "text-white")}>
                        Skip Compounding?
                      </h3>
                      
                      <p className={cn("text-[10px] leading-relaxed max-w-[200px] mx-auto", isLight ? "text-slate-600" : "text-[#8E8A9E]")}>
                        Are you sure you don't want to compound your profits? Reinvesting maximizes your daily ROI potentials.
                      </p>
                    </div>
                  ) : isAutoCompoundActive ? (
                    <div>
                      <div className={cn(
                        "mb-5 inline-flex w-12 h-12 rounded-xl items-center justify-center text-[#10B981] shadow-inner",
                        isLight ? "bg-emerald-50 border border-emerald-200" : "bg-[#10B981]/15 border border-[#10B981]/30"
                      )}>
                        <Bot size={22} className="animate-pulse" />
                      </div>
                      
                      <h3 className={cn("text-sm font-black italic uppercase tracking-wider mb-2 font-sans", isLight ? "text-slate-900" : "text-white")}>
                        Auto-Compound Active
                      </h3>
                      
                      <p className={cn("text-[10px] leading-relaxed max-w-[200px] mx-auto mb-4 font-sans", isLight ? "text-slate-600" : "text-[#8E8A9E]")}>
                        Your high-yield quant node is configured for <span className="text-[#10B981] font-black">{profile?.auto_compound_duration} Days</span> automated reinvestment.
                      </p>

                      <div className={cn("rounded-xl p-3 text-left space-y-2 mb-1", isLight ? "bg-slate-50 border border-slate-200" : "bg-white/[0.02] border border-white/5")}>
                        <div className="flex justify-between text-[9px] font-sans">
                          <span className={isLight ? "text-slate-500" : "text-white/40"}>Duration:</span>
                          <span className={cn("font-bold", isLight ? "text-slate-800" : "text-white/80")}>{profile?.auto_compound_duration} Days</span>
                        </div>
                        <div className="flex justify-between text-[9px] font-sans">
                          <span className={isLight ? "text-slate-500" : "text-white/40"}>Start Date:</span>
                          <span className={cn("font-mono text-[8px]", isLight ? "text-slate-700 font-semibold" : "text-white/80")}>
                            {profile?.auto_compound_start_date ? new Date(profile.auto_compound_start_date).toLocaleDateString() : 'N/A'}
                          </span>
                        </div>
                        <div className="flex justify-between text-[9px] font-sans">
                          <span className={isLight ? "text-slate-500" : "text-white/40"}>End Date:</span>
                          <span className="font-mono text-emerald-500 dark:text-emerald-400 font-bold text-[8px]">
                            {profile?.auto_compound_end_date ? new Date(profile.auto_compound_end_date).toLocaleDateString() : 'N/A'}
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : showDurationSelector ? (
                    <div className="w-full">
                      <div className={cn(
                        "mb-4 inline-flex w-12 h-12 rounded-xl items-center justify-center text-purple-500 dark:text-purple-400 shadow-inner",
                        isLight ? "bg-purple-50 border border-purple-200" : "bg-purple-500/10 border border-purple-500/20"
                      )}>
                        <Clock size={22} className="animate-pulse" />
                      </div>
                      
                      <h3 className={cn("text-sm font-black italic uppercase tracking-wider mb-2 font-sans", isLight ? "text-slate-900" : "text-white")}>
                        Select Duration
                      </h3>
                      
                      <p className={cn("text-[10px] leading-relaxed max-w-[240px] mx-auto mb-5 font-sans", isLight ? "text-slate-600" : "text-[#8E8A9E]")}>
                        Choose a duration for automatic daily reinvesting of your ROI earnings.
                      </p>

                      {/* Elegant premium cards list for duration options */}
                      <div className="space-y-2 w-full">
                        {[15, 30, 90, 180, 365].map((days) => (
                          <button
                            key={days}
                            onClick={() => selectCompoundingDuration(days)}
                            disabled={isCompounding}
                            className={cn(
                              "w-full flex items-center justify-between p-3 rounded-xl transition-all duration-200 group text-left cursor-pointer active:scale-[0.99] select-none touch-manipulation",
                              isLight 
                                ? "bg-slate-50 hover:bg-slate-100/80 border border-slate-200 hover:border-emerald-500/40"
                                : "bg-white/[0.015] hover:bg-white/[0.04] border border-white/5 hover:border-[#10B981]/30"
                            )}
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-1.5 h-1.5 rounded-full bg-[#10B981] opacity-60 group-hover:opacity-100 transition-opacity" />
                              <div>
                                <span className={cn("text-xs font-black", isLight ? "text-slate-900" : "text-white")}>{days} Days</span>
                                <p className={cn("text-[8px] mt-0.5 font-sans", isLight ? "text-slate-400" : "text-white/35")}>Continuous reinvesting protocol</p>
                              </div>
                            </div>
                            <span className="text-[9px] font-black text-emerald-500 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                              SET &rarr;
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div>
                      {/* Visual Icon Badge */}
                      <div className={cn(
                        "mb-3.5 inline-flex w-12 h-12 rounded-xl items-center justify-center text-[#10B981] shadow-inner",
                        isLight ? "bg-emerald-50 border border-emerald-200" : "bg-white/5 border border-white/10"
                      )}>
                        <TrendingUp size={22} className="animate-bounce" />
                      </div>
                      
                      <h3 className={cn("text-sm font-black italic uppercase tracking-wider mb-2 font-sans", isLight ? "text-slate-900" : "text-white")}>
                        ROI/Profit Compounding
                      </h3>
                      
                      <p className={cn("text-[10px] leading-relaxed max-w-[220px] mx-auto", isLight ? "text-slate-600" : "text-[#8E8A9E]")}>
                        Reinvest your accumulated earnings into your active investment to compound daily yield.
                      </p>

                      {/* Compounding Time Frame Selector */}
                      <div className="mt-4 mb-1">
                        <p className={cn("text-[8px] font-black uppercase tracking-wider mb-2 text-center", isLight ? "text-slate-500" : "text-white/50")}>
                          Select Time Frame
                        </p>
                        <div className="grid grid-cols-3 gap-1.5 w-full">
                          {[
                            { id: 'instant' as const, label: 'Instant' },
                            { id: 15, label: '15 Days' },
                            { id: 30, label: '30 Days' },
                            { id: 90, label: '90 Days' },
                            { id: 180, label: '180 Days' },
                            { id: 365, label: '365 Days' }
                          ].map((tf) => {
                            const isSelected = selectedCompoundingDays === tf.id;
                            return (
                              <button
                                key={String(tf.id)}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedCompoundingDays(tf.id);
                                }}
                                className={cn(
                                  "py-1.5 px-1 rounded-lg text-[9px] font-black uppercase tracking-wider transition-all cursor-pointer touch-manipulation select-none border",
                                  isSelected
                                    ? "bg-[#10B981] text-white border-[#10B981] shadow-md shadow-[#10B981]/25 scale-105"
                                    : isLight
                                      ? "bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300"
                                      : "bg-white/5 text-white/70 border-white/10 hover:border-white/20"
                                )}
                              >
                                {tf.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </motion.div>

                {/* Standalone action buttons below the Card, matching Daily Reward layout pattern */}
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 10 }}
                  transition={{ delay: 0.1 }}
                  className="flex gap-3 w-full justify-center"
                >
                  {isConfirmingSkip ? (
                    <>
                      <button
                        type="button"
                        onClick={handleSkipConfirmYes}
                        className={cn(
                          "flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.25em] text-red-500 transition-all duration-200 cursor-pointer italic text-center touch-manipulation select-none",
                          isLight ? "bg-red-50 hover:bg-red-100 border border-red-200" : "bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 hover:border-red-500/50 text-red-400"
                        )}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={handleSkipConfirmNo}
                        className="flex-1 py-3 bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 active:scale-95 shadow-[0_8px_20px_rgba(16,185,129,0.2)] text-white rounded-xl text-[10px] font-black uppercase tracking-[0.25em] transition-all duration-200 cursor-pointer italic text-center shadow-lg touch-manipulation select-none"
                      >
                        No
                      </button>
                    </>
                  ) : isAutoCompoundActive ? (
                    <button
                      type="button"
                      onClick={() => handleDismissCompound()}
                      className="w-full py-3 bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 active:scale-95 shadow-[0_8px_20px_rgba(16,185,129,0.2)] text-white rounded-xl text-[10px] font-black uppercase tracking-[0.25em] transition-all duration-200 cursor-pointer italic text-center shadow-lg touch-manipulation select-none"
                    >
                      Got It
                    </button>
                  ) : showDurationSelector ? (
                    <button
                      type="button"
                      onClick={handleDismissCompound}
                      className={cn(
                        "w-full py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.25em] transition-all duration-200 cursor-pointer italic text-center touch-manipulation select-none",
                        isLight ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200" : "bg-white/5 hover:bg-white/10 border border-white/10 text-white"
                      )}
                    >
                      Exit
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCancelClick(e);
                        }}
                        className={cn(
                          "flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.25em] transition-all duration-200 cursor-pointer italic text-center touch-manipulation select-none",
                          isLight ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200" : "bg-white/5 hover:bg-white/10 border border-white/10 text-white"
                        )}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleCompoundClick(e);
                        }}
                        disabled={isCompounding}
                        className={cn(
                          "flex-1 py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.25em] transition-all duration-200 cursor-pointer italic text-center shadow-lg touch-manipulation select-none",
                          isCompounding
                            ? (isLight ? "bg-slate-200 border border-slate-300 text-slate-500 cursor-wait" : "bg-[#1F1D2B]/50 border border-white/5 opacity-80 cursor-wait text-gray-400")
                            : "bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 active:scale-95 shadow-[0_8px_20px_rgba(16,185,129,0.2)] text-white"
                        )}
                      >
                        {isCompounding ? "Signing..." : "Compound"}
                      </button>
                    </>
                  )}
                </motion.div>
              </div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Success Popup */}
      <AnimatePresence>
        {showCompoundSuccess && (
          <motion.div 
            key="compound-success-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1000] flex flex-col items-center justify-center p-4 pointer-events-auto"
          >
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
            />
            
            {/* Flex column container keeping Card at top and OK button below, matching Daily Reward layout exactly */}
            <div className="flex flex-col items-center gap-5 max-w-[260px] w-full relative z-10 select-none">
              
              <motion.div 
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                transition={{ type: 'spring', duration: 0.4 }}
                className={cn(
                  "w-full rounded-2xl px-6 py-10 text-center relative overflow-hidden transition-all duration-300",
                  isLight
                    ? "bg-white border border-slate-200 shadow-[0_15px_35px_rgba(0,0,0,0.08)]"
                    : "bg-[#050608]/80 border border-white/10 hover:border-white/20 backdrop-blur-md shadow-[0_15px_35px_rgba(0,0,0,0.5)]"
                )}
              >
                {/* Decorative Accent Glow */}
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-28 h-28 bg-[#10B981]/5 rounded-full blur-xl pointer-events-none" />
                
                {/* Visual Icon Badge */}
                <div className={cn(
                  "mb-5 inline-flex w-12 h-12 rounded-xl items-center justify-center text-[#10B981] shadow-inner",
                  isLight ? "bg-emerald-50 border border-emerald-200" : "bg-white/5 border border-white/10"
                )}>
                  <TrendingUp size={22} className="animate-bounce" />
                </div>
                
                <h3 className={cn("text-sm font-black italic uppercase tracking-wider mb-3 font-sans", isLight ? "text-slate-900" : "text-white")}>
                  Successfully Compounded!
                </h3>
                
                <div className={cn("text-[10px] leading-relaxed max-w-[200px] mx-auto font-sans font-medium space-y-1 text-center", isLight ? "text-slate-600" : "text-[#8E8A9E]")}>
                  <p>Keep Compounding.</p>
                  <p>Keep Earning.</p>
                  <p>Keep Referring.</p>
                  <p>Keep Growing with CGA Trades.</p>
                </div>
              </motion.div>
              
              {/* Standalone centered OK button separated below */}
              <motion.button
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 10 }}
                transition={{ delay: 0.1 }}
                onClick={() => setShowCompoundSuccess(false)}
                className="px-8 py-3 rounded-xl text-[10px] font-black uppercase tracking-[0.25em] text-white shadow-lg transition-all italic duration-200 cursor-pointer w-auto min-w-[150px] text-center bg-gradient-to-r from-[#10B981] to-[#059669] hover:brightness-110 active:scale-95 shadow-[0_8px_20px_rgba(16,185,129,0.2)]"
              >
                OK
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
