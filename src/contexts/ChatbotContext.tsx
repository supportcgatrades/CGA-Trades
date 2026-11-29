import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  databaseId,
  db,
  firebaseConfig,
  fromFirestoreRestFields,
  upsertUserDocRest,
} from '../lib/firebase';
import { useAuth, handleFirestoreError, OperationType } from './AuthContext';
import { useMode } from './ModeContext';
import { isGoogleProfileIncomplete } from '../utils/googleProfile';
import { buildSafeUserContext } from '../data/cgaKnowledgeBase';
import {
  DEFAULT_SUPPORT_KB_ENTRIES,
  DEFAULT_WELCOME_QUESTIONS,
  SupportKnowledgeEntry,
  SupportWelcomeQuestion,
  UNMATCHED_FALLBACK_MESSAGE,
} from '../data/supportKnowledgeDefaults';
import {
  computeCanonicalQuestionKey,
  detectHumanAgentIntent,
  inferSupportCategory,
  isGenuineSupportQuestion,
  isKnowledgeEntryPubliclyActive,
  matchKnowledgeBaseQuestion,
  normalizeQueryText,
} from '../services/supportKbMatcher';
import { readConfirmedSignupCountry } from '../utils/userProfileSync';
import {
  buildSupportMessageDoc,
  sanitizeFirestoreData,
  validateSupportMessageText,
} from '../utils/firestoreSupportUtils';

export type SupportSenderType = 'user' | 'ai' | 'admin' | 'system';
export type SupportHandlingMode = 'ai' | 'queued' | 'human';
export type SupportTicketStatus =
  | 'open'
  | 'pending'
  | 'queued'
  | 'assigned'
  | 'resolved'
  | 'reopened'
  | 'in-progress'
  | 'closed';

export interface BankTransferPaymentContext {
  fullName: string;
  username: string;
  email: string;
  phone: string;
  country: string;
  planName?: string;
  amountUsd: number;
  currency: string;
  transactionReference?: string;
  flowType: 'fund' | 'invest';
}

export interface BankTransferSupportInput {
  amountUsd: number;
  currency?: string;
  planName?: string;
  transactionReference?: string;
  flowType: 'fund' | 'invest';
}

export interface SupportChatMessage {
  id: string;
  ticketId: string;
  senderType: SupportSenderType;
  senderName: string;
  senderUid?: string;
  text: string;
  topicCategory?: string;
  metadata?: Record<string, any>;
  clientTimestamp: number;
  created_at?: any;
}

export interface SupportConversationTicket {
  id: string;
  userId: string;
  publicId?: string;
  username?: string;
  name?: string;
  email: string;
  phone?: string;
  country?: string;
  subject?: string;
  message: string;
  category?: string;
  source?: string;
  sessionId?: string;
  status: SupportTicketStatus;
  handlingMode?: SupportHandlingMode;
  isGuest?: boolean;
  guestName?: string;
  guestEmail?: string;
  guestSessionId?: string;
  bankTransferRequest?: boolean;
  paymentContext?: BankTransferPaymentContext | null;
  queueEntryTime?: any;
  assignedAgentUid?: string;
  assignedAgentName?: string;
  agentTypingName?: string;
  agentTypingUntilMs?: number;
  greetingSentForSeq?: number;
  lastMessage?: string;
  lastSenderType?: SupportSenderType;
  unreadForAdmin?: boolean;
  unreadForUser?: boolean;
  assignmentApprovalSeq?: number;
  resolvedAt?: any;
  resolvedAtMs?: number;
  closeAfterMs?: number;
  autoClosedAt?: any;
  autoClosedAtMs?: number;
  created_at?: any;
  updated_at?: any;
}

interface QueueEntryRecord {
  ticketId: string;
  ownerUid: string;
  status: 'queued' | 'assigned' | 'resolved';
  category?: string;
  isGuest?: boolean;
  queueEntryTime?: any;
  updatedAt?: any;
}

export interface QueueStatusSummary {
  isQueued: boolean;
  isAssigned: boolean;
  position: number | null;
  totalQueued: number;
  assignedAgentName?: string;
}

export interface StreamingSupportMessage {
  ticketId: string;
  text: string;
}

export interface AssignedAgentTypingState {
  ticketId: string;
  agentName: string;
}

interface ChatbotContextValue {
  isOpen: boolean;
  isClosing: boolean;
  showOnboardingWelcomeBanner: boolean;
  dismissOnboardingWelcomeBanner: () => void;
  isLoading: boolean;
  isAiTyping: boolean;
  isSending: boolean;
  isWaitingForAgent: boolean;
  isAuthenticatedUser: boolean;
  activeTicket: SupportConversationTicket | null;
  ticketHistory: SupportConversationTicket[];
  messages: SupportChatMessage[];
  streamingMessage: StreamingSupportMessage | null;
  assignedAgentTyping: AssignedAgentTypingState | null;
  queueStatus: QueueStatusSummary;
  unreadAgentCount: number;
  welcomeQuestions: string[];
  welcomeQuestionsLoaded: boolean;
  welcomeSessionNonce: number;
  chatError: string | null;
  failedRetryMessage: string | null;
  clearChatError: () => void;
  openChat: () => void;
  closeChat: () => void;
  toggleChat: () => void;
  sendMessage: (text: string) => Promise<void>;
  retryLastMessage: () => Promise<void>;
  requestLiveAgent: (reasonNote?: string) => Promise<void>;
  openBankTransferSupport: (input: BankTransferSupportInput) => Promise<void>;
  startNewConversation: () => Promise<void>;
  selectTicket: (ticketId: string) => void;
  reopenTicket: (ticketId: string) => Promise<void>;
}

const GUEST_MESSAGES_KEY = 'cga_guest_chat_messages_v1';
const GUEST_SESSION_KEY = 'cga_guest_session_id_v1';
const GUEST_TICKET_KEY = 'cga_guest_escalated_ticket_v1';
const GUEST_QUEUED_KEY = 'cga_guest_queued_v1';
const ONE_HOUR_MS = 60 * 60 * 1000;
const CHATBOT_EXCLUDED_PATHS = new Set([
  '/',
  '/welcome',
  '/country-selection',
  '/select-country',
  '/signup',
  '/cga-traits',
  '/traits',
  '/support-chat',
  '/cipher',
]);

function isExcludedAutoOpenPath(pathname: string): boolean {
  return CHATBOT_EXCLUDED_PATHS.has(pathname) || pathname.startsWith('/cipher');
}

function getWelcomeDoneKey(uid: string): string {
  return `cga_cb_welcome_done_${uid}`;
}

function getSessionHandledKey(uid: string): string {
  return `cga_cb_session_handled_${uid}`;
}

function getSessionDelayKey(uid: string): string {
  return `cga_cb_session_delay_${uid}`;
}

export function buildCombinedQueueNotificationText(position: number | null): string {
  const pos = typeof position === 'number' && position >= 1 ? position : 1;
  return `You are now being connected to a live support agent. You are currently in a support queue. Your position is ${pos}. An agent will join this conversation as soon as possible.`;
}

export function sanitizePublicAgentName(name?: string | null): string | undefined {
  const clean = (name || '').trim();
  if (!clean || clean.toLowerCase().includes('cipher')) {
    return undefined;
  }
  return clean;
}

export function isTicketClosedOrExpired(ticket?: SupportConversationTicket | null): boolean {
  if (!ticket) return false;
  const status = String(ticket.status || '').toLowerCase();
  if (status === 'closed') return true;
  if (status === 'resolved') {
    const resolvedAtMs = Number(ticket.resolvedAtMs || toMillis(ticket.resolvedAt) || 0);
    const rawCloseAfterMs = Number(ticket.closeAfterMs || 0);
    const closeAfterMs =
      rawCloseAfterMs > 0
        ? rawCloseAfterMs
        : resolvedAtMs > 0
        ? resolvedAtMs + ONE_HOUR_MS
        : 0;
    if (closeAfterMs > 0 && Date.now() >= closeAfterMs) {
      return true;
    }
  }
  return false;
}

function isTicketActiveStatus(ticket?: SupportConversationTicket | null): boolean {
  if (!ticket) return false;
  const status = String(ticket.status || '').toLowerCase();
  return (
    status === 'open' ||
    status === 'assigned' ||
    status === 'queued' ||
    status === 'reopened' ||
    status === 'pending' ||
    status === 'in-progress'
  );
}

function toMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  const parsed = Date.parse(String(ts));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function makeClientId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getOrCreateGuestSessionId(): string {
  try {
    const existing = sessionStorage.getItem(GUEST_SESSION_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,100}$/.test(existing)) return existing;
    const next = `gs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem(GUEST_SESSION_KEY, next);
    return next;
  } catch {
    return `gs_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

function parseGuestContactInput(rawText: string): { name: string; email: string } | null {
  const emailMatch = rawText.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
  if (!emailMatch) return null;
  const email = emailMatch[0].trim();
  const remainder = rawText
    .replace(emailMatch[0], ' ')
    .replace(/\b(my\s+name\s+is|name\s*:|email\s*:|and|is|here)\b/gi, ' ')
    .replace(/[,;|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const name = remainder.length >= 2 ? remainder.slice(0, 100) : 'Guest Visitor';
  return { name, email };
}

async function fetchActiveKbViaRestFallback(
  timeoutMs = 3500
): Promise<{ entries: SupportKnowledgeEntry[]; seeded: boolean } | null> {
  if (!firebaseConfig.projectId) return null;
  const baseRoot = `projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(
    databaseId
  )}/documents`;
  const keySuffix = firebaseConfig.apiKey ? `?key=${encodeURIComponent(firebaseConfig.apiKey)}` : '';
  const metaUrl = `https://firestore.googleapis.com/v1/${baseRoot}/settings/support_kb_meta${keySuffix}`;
  const runQueryUrl = `https://firestore.googleapis.com/v1/${baseRoot}:runQuery${keySuffix}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const [metaRes, queryRes] = await Promise.all([
      fetch(metaUrl, { signal: controller.signal }).catch(() => null),
      fetch(runQueryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'support_knowledge_base' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            limit: 500,
          },
        }),
      }),
    ]);

    let seeded = false;
    if (metaRes && metaRes.ok) {
      const metaJson: any = await metaRes.json().catch(() => null);
      seeded = fromFirestoreRestFields(metaJson?.fields)?.seeded === true;
    }

    if (!queryRes.ok) return null;
    const rows: any[] = await queryRes.json().catch(() => []);
    const entries: SupportKnowledgeEntry[] = [];
    for (const row of rows) {
      const docObj = row?.document;
      if (!docObj?.fields) continue;
      const fields = fromFirestoreRestFields(docObj.fields);
      const parts = String(docObj.name || '').split('/');
      const docId = parts[parts.length - 1] || String(fields.id || '');
      if (!docId || fields.isActive !== true) continue;
      const candidateEntry: SupportKnowledgeEntry = {
        id: String(fields.id || docId),
        title: String(fields.title || ''),
        alternativeQuestions: Array.isArray(fields.alternativeQuestions)
          ? fields.alternativeQuestions.map(String)
          : [],
        answer: String(fields.answer || ''),
        category: String(fields.category || 'Frequently asked questions'),
        keywords: Array.isArray(fields.keywords) ? fields.keywords.map(String) : [],
        isActive: fields.isActive === true,
        publicationStatus: fields.publicationStatus || undefined,
        triggersLiveSupport: Boolean(fields.triggersLiveSupport),
        dynamicContextType: fields.dynamicContextType || 'none',
        sortOrder: typeof fields.sortOrder === 'number' ? fields.sortOrder : 999,
      };
      if (!isKnowledgeEntryPubliclyActive(candidateEntry)) continue;
      entries.push(candidateEntry);
    }
    entries.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return { entries, seeded };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const ChatbotContext = createContext<ChatbotContextValue | undefined>(undefined);

export function ChatbotProvider({ children }: { children: React.ReactNode }) {
  const { user, profile, loading: authLoading, profileLoaded, isCipher } = useAuth();
  const { mode } = useMode();
  const location = useLocation();
  const navigate = useNavigate();

  const isOpen = location.pathname === '/support-chat';
  const [isClosing, setIsClosing] = useState(false);
  const [showOnboardingWelcomeBanner, setShowOnboardingWelcomeBanner] = useState(false);
  const returnPathRef = useRef<string>('/welcome');
  const manualHistorySelectionRef = useRef<string | null>(null);
  const autoOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAutoOpenUidRef = useRef<string | null>(null);
  const lastAuthUidRef = useRef<string | null>(null);
  const sessionHandledUidsRef = useRef<Set<string>>(new Set());
  const sessionDelayByUidRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (location.pathname !== '/support-chat') {
      returnPathRef.current = `${location.pathname}${location.search}${location.hash}`;
      setIsClosing(false);
    }
  }, [location.pathname, location.search, location.hash]);

  const [kbEntries, setKbEntries] = useState<SupportKnowledgeEntry[]>([]);
  const [kbSnapshotReady, setKbSnapshotReady] = useState(false);
  const [kbSeeded, setKbSeeded] = useState<boolean | null>(null);

  const [welcomeQuestionDocs, setWelcomeQuestionDocs] = useState<SupportWelcomeQuestion[]>([]);
  const [welcomeSnapshotReady, setWelcomeSnapshotReady] = useState(false);
  const [welcomeMetaSeeded, setWelcomeMetaSeeded] = useState<boolean | null>(null);

  const [ticketHistory, setTicketHistory] = useState<SupportConversationTicket[]>([]);
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [authMessages, setAuthMessages] = useState<SupportChatMessage[]>([]);
  const [guestMessages, setGuestMessages] = useState<SupportChatMessage[]>(() => {
    try {
      const saved = sessionStorage.getItem(GUEST_MESSAGES_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (m: any) =>
              m &&
              m.id !== 'guest_welcome' &&
              typeof m.text === 'string' &&
              m.text.trim().length > 0
          );
        }
      }
    } catch {}
    return [];
  });
  const [guestIsQueued, setGuestIsQueued] = useState<boolean>(() => {
    try {
      return (
        sessionStorage.getItem(GUEST_QUEUED_KEY) === 'true' ||
        Boolean(sessionStorage.getItem(GUEST_TICKET_KEY))
      );
    } catch {
      return false;
    }
  });
  const [guestAwaitingContactInfo, setGuestAwaitingContactInfo] = useState(false);
  const [queueEntries, setQueueEntries] = useState<QueueEntryRecord[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isHandoverConnecting, setIsHandoverConnecting] = useState(false);
  const [welcomeSessionNonce, setWelcomeSessionNonce] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);
  const [failedRetryMessage, setFailedRetryMessage] = useState<string | null>(null);
  const [typingClockNow, setTypingClockNow] = useState<number>(() => Date.now());

  const guestSessionIdRef = useRef<string>(getOrCreateGuestSessionId());
  const isDraftNewChatRef = useRef(false);
  const inFlightSendRef = useRef(false);
  const recordedUnansweredKeysRef = useRef<Set<string>>(new Set());
  const failedRetryMetaRef = useRef<{ ticketId: string | null; skipUserEcho: boolean }>({
    ticketId: null,
    skipUserEcho: false,
  });
  const isAuthenticatedUser = Boolean(user?.uid);

  const activeTicket = useMemo(
    () => ticketHistory.find((t) => t.id === activeTicketId) || null,
    [ticketHistory, activeTicketId]
  );

  // Real-time listener to ONLY active published Knowledge Base entries + seed meta
  useEffect(() => {
    const kbQuery = query(
      collection(db, 'support_knowledge_base'),
      where('isActive', '==', true)
    );
    const unsubKb = onSnapshot(
      kbQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            ...(d.data() as any),
            id: d.id,
          }))
          .filter((entry: SupportKnowledgeEntry) => isKnowledgeEntryPubliclyActive(entry));
        list.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
        setKbEntries(list);
        setKbSnapshotReady(true);
      },
      (err) => {
        console.warn('Public support knowledge base listener notice:', err?.message || err);
      }
    );

    const unsubMeta = onSnapshot(
      doc(db, 'settings', 'support_kb_meta'),
      (snap) => {
        setKbSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      () => {
        setKbSeeded(false);
      }
    );

    const wqQuery = query(
      collection(db, 'support_welcome_questions'),
      where('isActive', '==', true)
    );
    const unsubWq = onSnapshot(
      wqQuery,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportWelcomeQuestion[];
        list.sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));
        setWelcomeQuestionDocs(list);
        setWelcomeSnapshotReady(true);
      },
      (err) => {
        console.warn('Public welcome questions listener notice:', err?.message || err);
      }
    );

    const unsubWqMeta = onSnapshot(
      doc(db, 'settings', 'support_welcome_meta'),
      (snap) => {
        setWelcomeMetaSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      () => {
        setWelcomeMetaSeeded(false);
      }
    );

    return () => {
      unsubKb();
      unsubMeta();
      unsubWq();
      unsubWqMeta();
    };
  }, []);

  // Persist guest messages in sessionStorage
  useEffect(() => {
    if (isAuthenticatedUser) return;
    try {
      sessionStorage.setItem(GUEST_MESSAGES_KEY, JSON.stringify(guestMessages.slice(-60)));
    } catch {}
  }, [guestMessages, isAuthenticatedUser]);

  // Persist guest queued lock across page refreshes
  useEffect(() => {
    if (isAuthenticatedUser) return;
    try {
      if (guestIsQueued) {
        sessionStorage.setItem(GUEST_QUEUED_KEY, 'true');
      } else {
        sessionStorage.removeItem(GUEST_QUEUED_KEY);
      }
    } catch {}
  }, [guestIsQueued, isAuthenticatedUser]);

  // Subscribe to authenticated user's persistent chat tickets
  useEffect(() => {
    if (!user?.uid) {
      setTicketHistory([]);
      setActiveTicketId(null);
      setAuthMessages([]);
      setQueueEntries([]);
      return;
    }

    setIsLoading(true);
    const ticketsQuery = query(
      collection(db, 'support_tickets'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) } as SupportConversationTicket))
          .filter(
            (t) =>
              t.source === 'chatbot' ||
              t.source === 'bank_transfer_chatbot' ||
              Boolean(t.handlingMode)
          );

        list.sort((a, b) => {
          const bTime = Math.max(toMillis(b.updated_at), toMillis(b.created_at));
          const aTime = Math.max(toMillis(a.updated_at), toMillis(a.created_at));
          return bTime - aTime;
        });

        setTicketHistory(list);
        setIsLoading(false);

        setActiveTicketId((currentId) => {
          if (isDraftNewChatRef.current) {
            return null;
          }
          if (currentId) {
            const matchedCurrent = list.find((t) => t.id === currentId);
            if (matchedCurrent) {
              if (manualHistorySelectionRef.current === currentId) {
                return currentId;
              }
              if (!isTicketClosedOrExpired(matchedCurrent)) {
                return currentId;
              }
            }
          }
          try {
            const storageKey = `cga_active_chat_ticket_${user.uid}`;
            const remembered = localStorage.getItem(storageKey);
            if (remembered) {
              const rememberedTicket = list.find((t) => t.id === remembered);
              if (rememberedTicket && isTicketActiveStatus(rememberedTicket)) {
                return remembered;
              }
              localStorage.removeItem(storageKey);
            }
          } catch {}
          const activeOne = list.find((t) => isTicketActiveStatus(t));
          return activeOne?.id || null;
        });
      },
      (err) => {
        console.error('Support chat tickets listener error:', err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user?.uid]);

  // Remember active non-closed ticket per user
  useEffect(() => {
    if (!user?.uid) return;
    const storageKey = `cga_active_chat_ticket_${user.uid}`;
    try {
      if (activeTicketId && activeTicket && isTicketActiveStatus(activeTicket)) {
        localStorage.setItem(storageKey, activeTicketId);
      } else if (!activeTicketId || isTicketClosedOrExpired(activeTicket)) {
        localStorage.removeItem(storageKey);
      }
    } catch {}
  }, [user?.uid, activeTicketId, activeTicket]);

  // Trigger backend reconciliation for resolved support sessions past 1 hour
  useEffect(() => {
    if (!user?.uid) return;
    let cancelled = false;

    const reconcileSessions = async () => {
      try {
        const token = await user.getIdToken();
        if (!token || cancelled) return;
        let res = await fetch('/api/support/reconcile-sessions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        });
        const ct = res.headers.get('content-type') || '';
        if (!res.ok && (res.status === 404 || ct.includes('text/html'))) {
          await fetch('/.netlify/functions/support-reconcile', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
          });
        }
      } catch {
        // Non-fatal background reconciliation
      }
    };

    reconcileSessions();
    const timer = setInterval(reconcileSessions, 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user, isOpen]);

  // Subscribe to messages of the active ticket
  useEffect(() => {
    if (!user?.uid || !activeTicketId) {
      setAuthMessages([]);
      return;
    }

    const messagesRef = collection(db, 'support_tickets', activeTicketId, 'messages');
    const unsubscribe = onSnapshot(
      messagesRef,
      (snapshot) => {
        const msgs = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as any),
        })) as SupportChatMessage[];

        msgs.sort((a, b) => {
          const tA = a.clientTimestamp || toMillis(a.created_at);
          const tB = b.clientTimestamp || toMillis(b.created_at);
          return tA - tB;
        });

        setAuthMessages(msgs);
      },
      (err) => {
        console.error('Support messages listener error:', err);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, activeTicketId]);

  // Subscribe to PII-free queue entries for real queue position calculation
  useEffect(() => {
    if (!user?.uid) return;
    const queueQuery = query(
      collection(db, 'support_queue'),
      where('status', 'in', ['queued', 'assigned'])
    );
    const unsubscribe = onSnapshot(
      queueQuery,
      (snapshot) => {
        const items = snapshot.docs.map((d) => ({
          ...(d.data() as QueueEntryRecord),
          ticketId: d.id,
        }));
        setQueueEntries(items);
      },
      (err) => {
        console.warn('Support queue listener error:', err?.message || err);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Clear unreadForUser badge when viewing an active ticket
  useEffect(() => {
    if (!isOpen || !user?.uid || !activeTicket || !activeTicket.unreadForUser) return;
    updateDoc(doc(db, 'support_tickets', activeTicket.id), {
      unreadForUser: false,
    }).catch(() => {});
  }, [isOpen, user?.uid, activeTicket]);

  // Drive bounded ~2s clock for assigned live-agent typing indicator so it never gets stuck
  useEffect(() => {
    if (
      !activeTicket ||
      activeTicket.status !== 'assigned' ||
      activeTicket.handlingMode !== 'human'
    ) {
      return;
    }
    const approvalSeq = Number(activeTicket.assignmentApprovalSeq || 0);
    const sentSeq = Number(activeTicket.greetingSentForSeq || 0);
    const untilMs = Number(activeTicket.agentTypingUntilMs || 0);
    if (approvalSeq <= sentSeq || untilMs <= 0 || Date.now() >= untilMs + 1500) {
      return;
    }

    setTypingClockNow(Date.now());
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingClockNow(now);
      if (now >= untilMs + 1500) {
        clearInterval(timer);
      }
    }, 200);

    return () => clearInterval(timer);
  }, [
    activeTicket?.id,
    activeTicket?.status,
    activeTicket?.handlingMode,
    activeTicket?.assignmentApprovalSeq,
    activeTicket?.greetingSentForSeq,
    activeTicket?.agentTypingUntilMs,
  ]);

  const assignedAgentTyping = useMemo<AssignedAgentTypingState | null>(() => {
    if (!activeTicket || isTicketClosedOrExpired(activeTicket)) return null;
    if (activeTicket.status !== 'assigned' || activeTicket.handlingMode !== 'human') {
      return null;
    }
    const agentName = sanitizePublicAgentName(
      activeTicket.agentTypingName || activeTicket.assignedAgentName
    );
    if (!agentName) return null;

    const approvalSeq = Number(activeTicket.assignmentApprovalSeq || 0);
    const sentSeq = Number(activeTicket.greetingSentForSeq || 0);
    const untilMs = Number(activeTicket.agentTypingUntilMs || 0);
    if (approvalSeq <= 0 || sentSeq >= approvalSeq || untilMs <= 0) {
      return null;
    }

    const expectedGreetingId = `greet_${activeTicket.id}_${approvalSeq}`;
    const alreadyGreeted = authMessages.some(
      (m) =>
        m.id === expectedGreetingId ||
        (Boolean(m.metadata?.isAssignmentGreeting) && Number(m.metadata?.approvalSeq) === approvalSeq)
    );
    if (alreadyGreeted) return null;

    if (typingClockNow < untilMs + 1500) {
      return {
        ticketId: activeTicket.id,
        agentName,
      };
    }
    return null;
  }, [activeTicket, authMessages, typingClockNow]);

  const queueStatus = useMemo<QueueStatusSummary>(() => {
    if (!activeTicket) {
      return {
        isQueued: !isAuthenticatedUser && guestIsQueued,
        isAssigned: false,
        position: null,
        totalQueued: 0,
      };
    }
    const isResolved = activeTicket.status === 'resolved' || activeTicket.status === 'closed';
    const isAssigned =
      !isResolved &&
      activeTicket.status === 'assigned' &&
      activeTicket.handlingMode === 'human' &&
      Boolean(activeTicket.assignedAgentUid);

    const isQueued =
      !isResolved &&
      !isAssigned &&
      (activeTicket.status === 'queued' || activeTicket.handlingMode === 'queued');

    const waiting = queueEntries
      .filter((entry) => entry.status === 'queued')
      .sort((a, b) => {
        const tA = toMillis(a.queueEntryTime) || toMillis(a.updatedAt);
        const tB = toMillis(b.queueEntryTime) || toMillis(b.updatedAt);
        return tA - tB;
      });

    const idx = waiting.findIndex((e) => e.ticketId === activeTicket.id);
    return {
      isQueued,
      isAssigned,
      position: isQueued && idx >= 0 ? idx + 1 : isQueued && waiting.length > 0 ? waiting.length : null,
      totalQueued: waiting.length,
      assignedAgentName: sanitizePublicAgentName(activeTicket.assignedAgentName),
    };
  }, [activeTicket, queueEntries, isAuthenticatedUser, guestIsQueued]);

  // Strictly lock chat input from moment handover begins until an authorized live agent accepts the ticket
  const isWaitingForAgent = useMemo(() => {
    if (isHandoverConnecting) return true;
    if (!isAuthenticatedUser) return guestIsQueued;
    if (!activeTicket) return false;
    const isResolved = activeTicket.status === 'resolved' || activeTicket.status === 'closed';
    if (isResolved) return false;
    return !queueStatus.isAssigned && queueStatus.isQueued;
  }, [isHandoverConnecting, isAuthenticatedUser, guestIsQueued, activeTicket, queueStatus]);

  const unreadAgentCount = useMemo(
    () => ticketHistory.filter((t) => Boolean(t.unreadForUser)).length,
    [ticketHistory]
  );

  // Rule-based deterministic Firestore knowledge base lookup (NO external AI / Gemini)
  const resolveAutomatedSupportReply = useCallback(
    async (userText: string) => {
      const browserTimeZone =
        typeof Intl !== 'undefined'
          ? Intl.DateTimeFormat().resolvedOptions().timeZone
          : undefined;
      const confirmedCountry = readConfirmedSignupCountry();

      const safeContext = buildSafeUserContext({
        isAuthenticated: Boolean(user?.uid),
        uid: user?.uid,
        profile: profile
          ? {
              ...profile,
              emailVerified: user?.emailVerified || profile?.email_verified,
            }
          : confirmedCountry
          ? {
              country: confirmedCountry.countryName,
              countryCode: confirmedCountry.countryCode,
            }
          : null,
        interfaceMode: mode,
        browserTimeZone,
      });

      let effectiveEntries: SupportKnowledgeEntry[] = kbEntries;
      let effectiveSeeded = kbSeeded === true;

      if (!kbSnapshotReady) {
        const restRes = await fetchActiveKbViaRestFallback();
        if (restRes) {
          effectiveEntries = restRes.entries;
          effectiveSeeded = restRes.seeded;
        }
      }

      if (effectiveEntries.length === 0 && !effectiveSeeded) {
        effectiveEntries = DEFAULT_SUPPORT_KB_ENTRIES.map((e) => ({ ...e }));
      }

      return matchKnowledgeBaseQuestion(userText, effectiveEntries, safeContext);
    },
    [user, profile, mode, kbEntries, kbSnapshotReady, kbSeeded]
  );

  // Save genuine unmatched customer questions to support_unanswered_questions for Cipher Admin review
  const recordUnansweredQuestion = useCallback(
    async (questionText: string, ticketId?: string) => {
      const cleanQuestion = questionText.trim().slice(0, 1000);
      if (!cleanQuestion || !isGenuineSupportQuestion(cleanQuestion)) return;

      const normalized =
        normalizeQueryText(cleanQuestion).slice(0, 1000) || cleanQuestion.toLowerCase();
      const canonicalKey = computeCanonicalQuestionKey(cleanQuestion);
      const suggestedCategory = inferSupportCategory(cleanQuestion);

      const sessionDedupKey = `${user?.uid || guestSessionIdRef.current}:${canonicalKey}`;
      if (recordedUnansweredKeysRef.current.has(sessionDedupKey)) {
        return;
      }
      recordedUnansweredKeysRef.current.add(sessionDedupKey);

      const uqId = makeClientId('uq');
      const sid = guestSessionIdRef.current;

      const docData = sanitizeFirestoreData({
        id: uqId,
        questionText: cleanQuestion,
        normalizedQuestion: normalized,
        canonicalKey,
        suggestedCategory,
        occurrenceCount: 1,
        alternativePhrasings: [],
        userId: user?.uid ? user.uid : `guest_${sid}`,
        userName: user?.uid
          ? profile?.name || user.displayName || profile?.username || 'CGA Customer'
          : 'Guest Visitor',
        ticketId: ticketId || undefined,
        isGuest: !user?.uid,
        guestSessionId: !user?.uid ? sid : undefined,
        status: 'new',
        lastAskedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await setDoc(doc(db, 'support_unanswered_questions', uqId), docData);
      } catch (err) {
        recordedUnansweredKeysRef.current.delete(sessionDedupKey);
        console.warn('Could not log unanswered support question:', err);
      }
    },
    [user, profile]
  );

  const createAuthenticatedTicket = useCallback(
    async (params: {
      subject: string;
      initialMessage: string;
      category?: string;
      source?: 'chatbot' | 'bank_transfer_chatbot';
      handlingMode?: SupportHandlingMode;
      status?: 'open' | 'queued';
      bankTransferRequest?: boolean;
      paymentContext?: BankTransferPaymentContext | null;
      welcomeAiText?: string;
      systemNoticeText?: string;
    }): Promise<string> => {
      if (!user?.uid) throw new Error('Authentication required');

      const ticketId = makeClientId('tkt');
      const nowMs = Date.now();
      const handlingMode = params.handlingMode || 'ai';
      const status = params.status || (handlingMode === 'queued' ? 'queued' : 'open');

      const fullName =
        profile?.name ||
        user.displayName ||
        profile?.username ||
        user.email?.split('@')[0] ||
        'CGA User';
      const username =
        profile?.username ||
        fullName.toLowerCase().replace(/[^a-z0-9]+/g, '') ||
        'cga_user';
      const country =
        profile?.country || profile?.countryName || profile?.countryCode || 'Global';

      const ticketDoc = sanitizeFirestoreData<Record<string, any>>({
        userId: user.uid,
        publicId: profile?.public_id || user.uid,
        name: fullName,
        username,
        email: profile?.email || user.email || '',
        phone: profile?.phone || '',
        country,
        subject: params.subject,
        message: validateSupportMessageText(params.initialMessage, 4000),
        category: params.category || 'general',
        source: params.source || 'chatbot',
        sessionId: ticketId,
        status,
        handlingMode,
        isGuest: false,
        bankTransferRequest: Boolean(params.bankTransferRequest),
        paymentContext: params.paymentContext || null,
        lastMessage:
          params.systemNoticeText || params.welcomeAiText || params.initialMessage,
        lastSenderType: params.systemNoticeText
          ? 'system'
          : params.welcomeAiText
          ? 'ai'
          : 'user',
        unreadForAdmin: status === 'queued' || Boolean(params.bankTransferRequest),
        unreadForUser: false,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
        queueEntryTime: status === 'queued' ? serverTimestamp() : undefined,
      });

      await setDoc(doc(db, 'support_tickets', ticketId), ticketDoc);

      if (params.welcomeAiText && params.welcomeAiText.trim()) {
        const welcomeId = makeClientId('msg');
        const welcomeDoc = buildSupportMessageDoc({
          ticketId,
          senderType: 'ai',
          senderName: 'CGA AI Support',
          text: params.welcomeAiText,
          topicCategory: params.category || 'general',
          clientTimestamp: nowMs,
          createdAtSentinel: serverTimestamp(),
        });
        await setDoc(doc(db, 'support_tickets', ticketId, 'messages', welcomeId), welcomeDoc);
      }

      if (params.initialMessage && params.initialMessage.trim()) {
        const userMsgId = makeClientId('msg');
        const userMsgDoc = buildSupportMessageDoc({
          ticketId,
          senderType: 'user',
          senderName: fullName,
          senderUid: user.uid,
          text: params.initialMessage,
          metadata: params.paymentContext
            ? { paymentContext: params.paymentContext }
            : undefined,
          clientTimestamp: nowMs + 1,
          createdAtSentinel: serverTimestamp(),
        });
        await setDoc(doc(db, 'support_tickets', ticketId, 'messages', userMsgId), userMsgDoc);
      }

      if (params.systemNoticeText && params.systemNoticeText.trim()) {
        const sysMsgId = `queue_notice_${ticketId}`;
        const sysMsgDoc = buildSupportMessageDoc({
          ticketId,
          senderType: 'system',
          senderName: 'CGA Support',
          text: params.systemNoticeText,
          metadata: { isQueueNotification: true },
          clientTimestamp: nowMs + 2,
          createdAtSentinel: serverTimestamp(),
        });
        await setDoc(doc(db, 'support_tickets', ticketId, 'messages', sysMsgId), sysMsgDoc);
      }

      if (status === 'queued') {
        await setDoc(
          doc(db, 'support_queue', ticketId),
          sanitizeFirestoreData({
            ticketId,
            ownerUid: user.uid,
            status: 'queued',
            category: params.category || 'live_support',
            isGuest: false,
            queueEntryTime: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }

      isDraftNewChatRef.current = false;
      manualHistorySelectionRef.current = null;
      setActiveTicketId(ticketId);
      return ticketId;
    },
    [user, profile]
  );

  const appendAuthenticatedMessage = useCallback(
    async (
      ticketId: string,
      msg: {
        idOverride?: string;
        senderType: SupportSenderType;
        senderName: string;
        text: string;
        topicCategory?: string;
        metadata?: Record<string, any>;
        markUnreadForAdmin?: boolean;
        reopenIfResolved?: boolean;
      }
    ) => {
      if (!user?.uid) return;
      const msgId = msg.idOverride || makeClientId('msg');
      const payload = buildSupportMessageDoc({
        ticketId,
        senderType: msg.senderType,
        senderName: msg.senderName,
        senderUid: msg.senderType === 'user' ? user.uid : undefined,
        text: msg.text,
        topicCategory: msg.topicCategory,
        metadata: msg.metadata,
        createdAtSentinel: serverTimestamp(),
      });

      await setDoc(doc(db, 'support_tickets', ticketId, 'messages', msgId), payload);

      const ticketUpdate = sanitizeFirestoreData<Record<string, any>>({
        lastMessage: payload.text,
        lastSenderType: msg.senderType,
        updated_at: serverTimestamp(),
        unreadForAdmin:
          msg.markUnreadForAdmin !== undefined ? msg.markUnreadForAdmin : undefined,
        status: msg.reopenIfResolved ? 'reopened' : undefined,
        handlingMode: msg.reopenIfResolved ? 'ai' : undefined,
      });

      await updateDoc(doc(db, 'support_tickets', ticketId), ticketUpdate);
    },
    [user]
  );

  const fetchRealQueuePosition = useCallback(
    async (ticketId: string): Promise<{ position: number | null; totalQueued: number }> => {
      try {
        const q = query(collection(db, 'support_queue'), where('status', '==', 'queued'));
        const snap = await getDocs(q);
        const entries = snap.docs
          .map((d) => ({
            ...(d.data() as QueueEntryRecord),
            ticketId: d.id,
          }))
          .sort((a, b) => {
            const tA = toMillis(a.queueEntryTime) || toMillis(a.updatedAt);
            const tB = toMillis(b.queueEntryTime) || toMillis(b.updatedAt);
            return tA - tB;
          });
        const idx = entries.findIndex((e) => e.ticketId === ticketId);
        return {
          position: idx >= 0 ? idx + 1 : entries.length > 0 ? entries.length : 1,
          totalQueued: entries.length,
        };
      } catch (err) {
        console.warn('Could not read support_queue for live position:', err);
        return { position: 1, totalQueued: 1 };
      }
    },
    []
  );

  const performAuthenticatedHandover = useCallback(
    async (ticketId: string, category: string = 'live_support') => {
      if (!user?.uid) return;
      setIsHandoverConnecting(true);
      try {
        await updateDoc(doc(db, 'support_tickets', ticketId), {
          status: 'queued',
          handlingMode: 'queued',
          category,
          queueEntryTime: serverTimestamp(),
          unreadForAdmin: true,
          updated_at: serverTimestamp(),
        });

        await setDoc(doc(db, 'support_queue', ticketId), {
          ticketId,
          ownerUid: user.uid,
          status: 'queued',
          category,
          isGuest: false,
          queueEntryTime: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const { position } = await fetchRealQueuePosition(ticketId);
        const combinedQueueText = buildCombinedQueueNotificationText(position);

        // Single deterministic queue notification per ticket — never duplicated
        await appendAuthenticatedMessage(ticketId, {
          idOverride: `queue_notice_${ticketId}`,
          senderType: 'system',
          senderName: 'CGA Support',
          text: combinedQueueText,
          metadata: {
            isQueueNotification: true,
            queuePosition: typeof position === 'number' && position >= 1 ? position : 1,
          },
          markUnreadForAdmin: true,
        });
      } finally {
        setIsHandoverConnecting(false);
      }
    },
    [user, appendAuthenticatedMessage, fetchRealQueuePosition]
  );

  const queueGuestTicketInChat = useCallback(
    async (name: string, email: string, note: string) => {
      const cleanName = name.trim() || 'Guest Visitor';
      const cleanEmail = email.trim();
      const cleanNote = note.trim() || 'Customer requested live customer support.';
      const sid = guestSessionIdRef.current;

      setIsHandoverConnecting(true);
      setGuestIsQueued(true);
      setGuestAwaitingContactInfo(false);

      try {
        const guestUid = `guest_${sid}`;
        const ticketId = makeClientId('gtkt');
        const confirmedCountry = readConfirmedSignupCountry();
        const nowMs = Date.now();
        const queueText = buildCombinedQueueNotificationText(1);

        await setDoc(
          doc(db, 'support_tickets', ticketId),
          sanitizeFirestoreData({
            userId: guestUid,
            publicId: guestUid,
            name: cleanName,
            username: cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'guest',
            email: cleanEmail,
            country: confirmedCountry?.countryName || 'Guest Visitor',
            subject: 'Guest Live Support Request',
            message: validateSupportMessageText(cleanNote, 4000),
            category: 'live_support',
            source: 'chatbot',
            sessionId: sid,
            status: 'queued',
            handlingMode: 'queued',
            isGuest: true,
            guestName: cleanName,
            guestEmail: cleanEmail,
            guestSessionId: sid,
            bankTransferRequest: false,
            lastMessage: cleanNote,
            lastSenderType: 'user',
            unreadForAdmin: true,
            unreadForUser: false,
            queueEntryTime: serverTimestamp(),
            created_at: serverTimestamp(),
            updated_at: serverTimestamp(),
          })
        );

        await setDoc(
          doc(db, 'support_tickets', ticketId, 'messages', makeClientId('gmsg')),
          buildSupportMessageDoc({
            ticketId,
            senderType: 'user',
            senderName: cleanName,
            guestSessionId: sid,
            text: cleanNote,
            clientTimestamp: nowMs,
            createdAtSentinel: serverTimestamp(),
          })
        );

        await setDoc(
          doc(db, 'support_tickets', ticketId, 'messages', `queue_notice_${ticketId}`),
          buildSupportMessageDoc({
            ticketId,
            senderType: 'system',
            senderName: 'CGA Support',
            guestSessionId: sid,
            text: queueText,
            metadata: { isQueueNotification: true, queuePosition: 1 },
            clientTimestamp: nowMs + 1,
            createdAtSentinel: serverTimestamp(),
          })
        );

        await setDoc(doc(db, 'support_queue', ticketId), {
          ticketId,
          ownerUid: guestUid,
          status: 'queued',
          category: 'live_support',
          isGuest: true,
          queueEntryTime: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        try {
          sessionStorage.setItem(GUEST_TICKET_KEY, ticketId);
        } catch {}

        // Show ONLY ONE faint combined queue notification
        setGuestMessages((prev) => [
          ...prev.filter((m) => !m.metadata?.isQueueNotification),
          {
            id: `queue_notice_${ticketId}`,
            ticketId: sid,
            senderType: 'system',
            senderName: 'CGA Support',
            text: queueText,
            metadata: { isQueueNotification: true, queuePosition: 1 },
            clientTimestamp: Date.now(),
          },
        ]);
      } catch (err: any) {
        console.error('Guest live support queueing failed:', err);
        setGuestIsQueued(false);
        setGuestAwaitingContactInfo(true);
        setChatError('Could not add your request to the support queue. Please try again.');
      } finally {
        setIsHandoverConnecting(false);
      }
    },
    []
  );

  const clearChatError = useCallback(() => {
    setChatError(null);
    setFailedRetryMessage(null);
    failedRetryMetaRef.current = { ticketId: null, skipUserEcho: false };
  }, []);

  const executeSendMessage = useCallback(
    async (
      rawText: string,
      options?: { skipUserEcho?: boolean; targetTicketIdOverride?: string | null }
    ) => {
      const text = rawText.trim();
      if (!text || inFlightSendRef.current || isSending || isWaitingForAgent) {
        return;
      }

      inFlightSendRef.current = true;
      setChatError(null);
      setFailedRetryMessage(null);

      // --- GUEST FLOW ---
      if (!user?.uid) {
        if (guestIsQueued) {
          inFlightSendRef.current = false;
          return;
        }

        const sid = guestSessionIdRef.current;
        const userMsg: SupportChatMessage = {
          id: makeClientId('gmsg'),
          ticketId: sid,
          senderType: 'user',
          senderName: 'Guest',
          text,
          clientTimestamp: Date.now(),
        };
        const updatedHistory = options?.skipUserEcho
          ? guestMessages
          : [...guestMessages, userMsg];
        if (!options?.skipUserEcho) {
          setGuestMessages(updatedHistory);
        }

        if (guestAwaitingContactInfo) {
          const parsedContact = parseGuestContactInput(text);
          if (parsedContact) {
            await queueGuestTicketInChat(parsedContact.name, parsedContact.email, text);
            inFlightSendRef.current = false;
            return;
          }
          setGuestMessages((prev) => [
            ...prev,
            {
              id: makeClientId('gai'),
              ticketId: sid,
              senderType: 'ai',
              senderName: 'CGA AI Support',
              text: 'Please include your valid email address and full name in one message (for example: Jane Doe, jane@example.com) so we can place you in the live support queue.',
              clientTimestamp: Date.now(),
            },
          ]);
          inFlightSendRef.current = false;
          return;
        }

        if (detectHumanAgentIntent(text)) {
          setGuestAwaitingContactInfo(true);
          setGuestMessages((prev) => [
            ...prev,
            {
              id: makeClientId('gai'),
              ticketId: sid,
              senderType: 'ai',
              senderName: 'CGA AI Support',
              text: 'Certainly! Please share your Full Name and Email Address here in the chat (for example: Jane Doe, jane@example.com) so our team can connect you to our live support queue.',
              topicCategory: 'live_support',
              clientTimestamp: Date.now(),
            },
          ]);
          inFlightSendRef.current = false;
          return;
        }

        try {
          const match = await resolveAutomatedSupportReply(text);
          if (match.requestHumanAgent) {
            setGuestAwaitingContactInfo(true);
            setGuestMessages((prev) => [
              ...prev,
              {
                id: makeClientId('gai'),
                ticketId: sid,
                senderType: 'ai',
                senderName: 'CGA AI Support',
                text: 'Please share your Full Name and Email Address here in the chat (for example: Jane Doe, jane@example.com) so we can connect you to our live support queue.',
                topicCategory: 'live_support',
                clientTimestamp: Date.now(),
              },
            ]);
          } else {
            const replyText = validateSupportMessageText(match.text || UNMATCHED_FALLBACK_MESSAGE);
            setGuestMessages((prev) => [
              ...prev,
              {
                id: makeClientId('gai'),
                ticketId: sid,
                senderType: 'ai',
                senderName: 'CGA AI Support',
                text: replyText,
                topicCategory: match.topicCategory,
                metadata: match.unmatched ? { isUnmatchedFallback: true } : { kbEntryId: match.entryId },
                clientTimestamp: Date.now(),
              },
            ]);
            if (match.unmatched) {
              void recordUnansweredQuestion(text);
            }
          }
        } catch (err: any) {
          setChatError(err?.message || 'Unable to process your support question right now.');
          setFailedRetryMessage(text);
          failedRetryMetaRef.current = { ticketId: null, skipUserEcho: true };
        } finally {
          inFlightSendRef.current = false;
        }
        return;
      }

      // --- AUTHENTICATED USER FLOW ---
      setIsSending(true);
      let resolvedTicketId = options?.targetTicketIdOverride ?? activeTicket?.id ?? null;
      let userMessageSaved = Boolean(options?.skipUserEcho && resolvedTicketId);

      try {
        const targetTicket = resolvedTicketId
          ? ticketHistory.find((t) => t.id === resolvedTicketId) || activeTicket
          : activeTicket;

        if (!targetTicket && !resolvedTicketId) {
          isDraftNewChatRef.current = false;
          const newId = await createAuthenticatedTicket({
            subject: text.length > 60 ? `${text.slice(0, 57)}...` : text,
            initialMessage: text,
            category: 'general',
            source: 'chatbot',
            handlingMode: 'ai',
            status: 'open',
          });
          resolvedTicketId = newId;
          userMessageSaved = true;
          setIsSending(false);

          if (detectHumanAgentIntent(text)) {
            await performAuthenticatedHandover(newId, 'live_support');
            return;
          }

          const match = await resolveAutomatedSupportReply(text);
          if (match.requestHumanAgent) {
            await performAuthenticatedHandover(newId, match.topicCategory || 'live_support');
            return;
          }

          const replyText = validateSupportMessageText(match.text || UNMATCHED_FALLBACK_MESSAGE);
          await appendAuthenticatedMessage(newId, {
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: replyText,
            topicCategory: match.topicCategory,
            metadata: match.unmatched
              ? { isUnmatchedFallback: true }
              : match.entryId
              ? { kbEntryId: match.entryId }
              : undefined,
            markUnreadForAdmin: false,
          });

          if (match.unmatched) {
            void recordUnansweredQuestion(text, newId);
          }
          return;
        }

        const ticketIdToUse = targetTicket?.id || resolvedTicketId!;
        if (targetTicket && isTicketClosedOrExpired(targetTicket)) {
          setChatError('This support conversation is closed. Start a new conversation to continue.');
          setIsSending(false);
          return;
        }
        const isResolved = targetTicket?.status === 'resolved';
        const isAssignedLiveAgent =
          !isResolved &&
          targetTicket?.status === 'assigned' &&
          targetTicket?.handlingMode === 'human' &&
          Boolean(targetTicket?.assignedAgentUid);
        const isTicketStillQueued =
          !isResolved &&
          !isAssignedLiveAgent &&
          (targetTicket?.handlingMode === 'queued' || targetTicket?.status === 'queued');

        if (isTicketStillQueued) {
          setIsSending(false);
          return;
        }

        if (!options?.skipUserEcho) {
          const senderName =
            profile?.name || user.displayName || profile?.username || 'Customer';

          await appendAuthenticatedMessage(ticketIdToUse, {
            senderType: 'user',
            senderName,
            text,
            markUnreadForAdmin: true,
            reopenIfResolved: isResolved,
          });
          userMessageSaved = true;
        }

        setIsSending(false);

        if (isAssignedLiveAgent) {
          return;
        }

        if (detectHumanAgentIntent(text)) {
          await performAuthenticatedHandover(ticketIdToUse, 'live_support');
          return;
        }

        const match = await resolveAutomatedSupportReply(text);
        if (match.requestHumanAgent) {
          await performAuthenticatedHandover(ticketIdToUse, match.topicCategory || 'live_support');
          return;
        }

        const replyText = validateSupportMessageText(match.text || UNMATCHED_FALLBACK_MESSAGE);
        await appendAuthenticatedMessage(ticketIdToUse, {
          senderType: 'ai',
          senderName: 'CGA AI Support',
          text: replyText,
          topicCategory: match.topicCategory,
          metadata: match.unmatched
            ? { isUnmatchedFallback: true }
            : match.entryId
            ? { kbEntryId: match.entryId }
            : undefined,
          markUnreadForAdmin: false,
        });

        if (match.unmatched) {
          void recordUnansweredQuestion(text, ticketIdToUse);
        }
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'support_tickets');
        } catch {}
        setChatError('Could not save or send your message. Please tap Retry or request a live agent.');
        setFailedRetryMessage(text);
        failedRetryMetaRef.current = {
          ticketId: resolvedTicketId,
          skipUserEcho: userMessageSaved,
        };
      } finally {
        setIsSending(false);
        inFlightSendRef.current = false;
      }
    },
    [
      user,
      profile,
      isSending,
      isWaitingForAgent,
      guestIsQueued,
      guestAwaitingContactInfo,
      guestMessages,
      activeTicket,
      ticketHistory,
      resolveAutomatedSupportReply,
      recordUnansweredQuestion,
      createAuthenticatedTicket,
      appendAuthenticatedMessage,
      performAuthenticatedHandover,
      queueGuestTicketInChat,
    ]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      await executeSendMessage(rawText);
    },
    [executeSendMessage]
  );

  const retryLastMessage = useCallback(async () => {
    if (!failedRetryMessage) return;
    const textToRetry = failedRetryMessage;
    const meta = failedRetryMetaRef.current;
    await executeSendMessage(textToRetry, {
      skipUserEcho: meta.skipUserEcho,
      targetTicketIdOverride: meta.ticketId,
    });
  }, [failedRetryMessage, executeSendMessage]);

  const requestLiveAgent = useCallback(
    async (reasonNote?: string) => {
      if (isWaitingForAgent || isSending) return;

      if (!user?.uid) {
        const sid = guestSessionIdRef.current;
        setGuestAwaitingContactInfo(true);
        setGuestMessages((prev) => [
          ...prev,
          {
            id: makeClientId('gai'),
            ticketId: sid,
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: 'Please type your Full Name and Email Address in this chat (for example: Jane Doe, jane@example.com) so we can add you to our live support queue.',
            topicCategory: 'live_support',
            clientTimestamp: Date.now(),
          },
        ]);
        return;
      }

      if (activeTicket && isTicketClosedOrExpired(activeTicket)) {
        setChatError('This support conversation is closed. Start a new conversation to speak with support.');
        return;
      }
      if (activeTicket && queueStatus.isAssigned) return;
      if (activeTicket && queueStatus.isQueued) return;

      setIsSending(true);
      try {
        const initMsg =
          reasonNote?.trim() || 'I would like to speak with customer support.';

        if (!activeTicket) {
          const newId = await createAuthenticatedTicket({
            subject: 'Live Support Agent Request',
            initialMessage: initMsg,
            category: 'live_support',
            source: 'chatbot',
            handlingMode: 'ai',
            status: 'open',
          });
          setIsSending(false);
          await performAuthenticatedHandover(newId, 'live_support');
          return;
        }

        if (reasonNote?.trim()) {
          await appendAuthenticatedMessage(activeTicket.id, {
            senderType: 'user',
            senderName: profile?.name || user.displayName || 'Customer',
            text: reasonNote.trim(),
            markUnreadForAdmin: true,
          });
        }
        setIsSending(false);
        await performAuthenticatedHandover(
          activeTicket.id,
          activeTicket.category || 'live_support'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'support_tickets');
      } finally {
        setIsSending(false);
      }
    },
    [
      isWaitingForAgent,
      isSending,
      user,
      profile,
      activeTicket,
      queueStatus,
      createAuthenticatedTicket,
      appendAuthenticatedMessage,
      performAuthenticatedHandover,
    ]
  );

  const openBankTransferSupport = useCallback(
    async (input: BankTransferSupportInput) => {
      if (location.pathname !== '/support-chat') {
        navigate('/support-chat');
      }

      const fullName =
        profile?.name || user?.displayName || profile?.username || 'CGA Investor';
      const username = profile?.username || 'investor';
      const email = profile?.email || user?.email || '';
      const phone = profile?.phone || 'Not provided';
      const country =
        profile?.country || profile?.countryName || profile?.countryCode || 'International';

      const paymentContext: BankTransferPaymentContext = {
        fullName,
        username,
        email,
        phone,
        country,
        planName: input.planName || (input.flowType === 'fund' ? 'Account Funding' : 'Investment Plan'),
        amountUsd: Number(input.amountUsd) || 0,
        currency: input.currency || 'USD',
        transactionReference: input.transactionReference || '',
        flowType: input.flowType,
      };

      const initialMessage =
        'Hello CGA Support, I would like to request bank transfer account details for my investment.';

      if (!user?.uid) {
        const sid = guestSessionIdRef.current;
        setGuestAwaitingContactInfo(true);
        setGuestMessages((prev) => [
          ...prev,
          {
            id: makeClientId('gbank'),
            ticketId: sid,
            senderType: 'user',
            senderName: 'Guest',
            text: initialMessage,
            clientTimestamp: Date.now(),
          },
          {
            id: makeClientId('gai'),
            ticketId: sid,
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: 'Certainly! Please share your Full Name and Email Address here in the chat so we can queue your bank transfer request.',
            clientTimestamp: Date.now() + 1,
          },
        ]);
        return;
      }

      const existingMatch = ticketHistory.find(
        (t) =>
          t.bankTransferRequest &&
          (t.status === 'queued' || t.status === 'assigned' || t.status === 'open') &&
          t.paymentContext?.flowType === paymentContext.flowType &&
          Number(t.paymentContext?.amountUsd || 0) === paymentContext.amountUsd &&
          (t.paymentContext?.planName || '') === (paymentContext.planName || '')
      );

      if (existingMatch) {
        setActiveTicketId(existingMatch.id);
        return;
      }

      setIsSending(true);
      setIsHandoverConnecting(true);
      try {
        const confirmationText = `BANK TRANSFER ACCOUNT DETAILS REQUEST received for $${paymentContext.amountUsd.toLocaleString()} (${paymentContext.planName}). Your request has been placed directly in the live CGA Support queue. A support agent will reply here shortly with official bank transfer details. Submitting this request does not mark your payment as completed — once you receive details and complete the transfer, return to the payment screen and submit your Transaction ID.`;

        await createAuthenticatedTicket({
          subject: 'BANK TRANSFER ACCOUNT DETAILS REQUEST',
          initialMessage,
          category: 'bank_transfer_request',
          source: 'bank_transfer_chatbot',
          handlingMode: 'queued',
          status: 'queued',
          bankTransferRequest: true,
          paymentContext,
          systemNoticeText: confirmationText,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'support_tickets');
      } finally {
        setIsSending(false);
        setIsHandoverConnecting(false);
      }
    },
    [user, profile, ticketHistory, createAuthenticatedTicket, location.pathname, navigate]
  );

  const startNewConversation = useCallback(async () => {
    clearChatError();
    setIsHandoverConnecting(false);
    setGuestAwaitingContactInfo(false);

    if (!user?.uid) {
      setGuestMessages([]);
      setGuestIsQueued(false);
      try {
        sessionStorage.removeItem(GUEST_TICKET_KEY);
        sessionStorage.removeItem(GUEST_QUEUED_KEY);
      } catch {}
      setWelcomeSessionNonce((n) => n + 1);
      return;
    }

    isDraftNewChatRef.current = true;
    manualHistorySelectionRef.current = null;
    try {
      localStorage.removeItem(`cga_active_chat_ticket_${user.uid}`);
    } catch {}
    setActiveTicketId(null);
    setAuthMessages([]);
    setWelcomeSessionNonce((n) => n + 1);
  }, [user, clearChatError]);

  const selectTicket = useCallback(
    (ticketId: string) => {
      isDraftNewChatRef.current = false;
      manualHistorySelectionRef.current = ticketId;
      clearChatError();
      setActiveTicketId(ticketId);
    },
    [clearChatError]
  );

  const reopenTicket = useCallback(
    async (ticketId: string) => {
      if (!user?.uid) return;
      const target = ticketHistory.find((t) => t.id === ticketId);
      if (target && isTicketClosedOrExpired(target)) {
        setChatError('Closed conversations cannot be reopened. Please start a new conversation.');
        return;
      }
      try {
        await updateDoc(doc(db, 'support_tickets', ticketId), {
          status: 'reopened',
          handlingMode: 'ai',
          resolvedAt: null,
          resolvedAtMs: null,
          closeAfterMs: null,
          updated_at: serverTimestamp(),
        });
        await appendAuthenticatedMessage(ticketId, {
          senderType: 'system',
          senderName: 'CGA Support',
          text: 'Conversation reopened. You can continue chatting or request a live agent.',
          markUnreadForAdmin: false,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'support_tickets');
      }
    },
    [user, ticketHistory, appendAuthenticatedMessage]
  );

  const markSessionHandled = useCallback((uid?: string | null) => {
    if (!uid) return;
    sessionHandledUidsRef.current.add(uid);
    try {
      sessionStorage.setItem(getSessionHandledKey(uid), '1');
    } catch {}
  }, []);

  const isSessionHandled = useCallback((uid?: string | null): boolean => {
    if (!uid) return false;
    if (sessionHandledUidsRef.current.has(uid)) return true;
    try {
      if (sessionStorage.getItem(getSessionHandledKey(uid)) === '1') {
        sessionHandledUidsRef.current.add(uid);
        return true;
      }
    } catch {}
    return false;
  }, []);

  const getOrPickReturningDelay = useCallback((uid: string): number => {
    const existing = sessionDelayByUidRef.current.get(uid);
    if (typeof existing === 'number' && existing >= 10000 && existing <= 15000) {
      return existing;
    }
    try {
      const stored = sessionStorage.getItem(getSessionDelayKey(uid));
      const parsed = stored ? Number(stored) : NaN;
      if (!Number.isNaN(parsed) && parsed >= 10000 && parsed <= 15000) {
        sessionDelayByUidRef.current.set(uid, parsed);
        return parsed;
      }
    } catch {}
    const picked = 10000 + Math.floor(Math.random() * 5001);
    sessionDelayByUidRef.current.set(uid, picked);
    try {
      sessionStorage.setItem(getSessionDelayKey(uid), String(picked));
    } catch {}
    return picked;
  }, []);

  const markWelcomeOnboardingCompleted = useCallback(
    async (targetUser: typeof user, currentProfile: typeof profile) => {
      const uid = targetUser?.uid;
      if (!uid) return;
      try {
        localStorage.setItem(getWelcomeDoneKey(uid), '1');
      } catch {}
      const nextWithdrawMethods = {
        ...(currentProfile?.withdraw_methods || {}),
        chatbot_onboarding_pending: false,
        chatbot_welcome_seen: true,
      };
      try {
        await updateDoc(doc(db, 'users', uid), {
          withdraw_methods: nextWithdrawMethods,
        });
      } catch {
        try {
          const token = await targetUser?.getIdToken().catch(() => undefined);
          await upsertUserDocRest(uid, { withdraw_methods: nextWithdrawMethods }, token, 4500);
        } catch {}
      }
    },
    []
  );

  const dismissOnboardingWelcomeBanner = useCallback(() => {
    setShowOnboardingWelcomeBanner(false);
  }, []);

  const isGoogleUserAccount = Boolean(
    profile?.is_google_user || user?.providerData?.some((p) => p.providerId === 'google.com')
  );
  const isVerifiedAccount = Boolean(
    user?.emailVerified || profile?.email_verified || isGoogleUserAccount
  );
  const isActiveAuthenticatedAccount = Boolean(
    user?.uid &&
      !authLoading &&
      profileLoaded &&
      profile &&
      !isCipher &&
      profile.role !== 'cipher' &&
      !profile.suspended &&
      !profile.banned &&
      isVerifiedAccount &&
      !isGoogleProfileIncomplete(user, profile)
  );
  const isEligibleAutoOpenRoute = !isExcludedAutoOpenPath(location.pathname);
  const isEligibleForAutoOpen = isActiveAuthenticatedAccount && isEligibleAutoOpenRoute && !isOpen;

  const hasCompletedWelcomeOnboarding = Boolean(
    profile?.withdraw_methods?.chatbot_welcome_seen === true ||
      (user?.uid &&
        (() => {
          try {
            return localStorage.getItem(getWelcomeDoneKey(user.uid)) === '1';
          } catch {
            return false;
          }
        })())
  );

  const creationMs = user?.metadata?.creationTime ? Date.parse(user.metadata.creationTime) : 0;
  const lastSignInMs = user?.metadata?.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : 0;
  const isFreshAccountByMetadata = Boolean(
    creationMs > 0 &&
      !Number.isNaN(creationMs) &&
      Date.now() - creationMs < 10 * 60 * 1000 &&
      (!lastSignInMs || Number.isNaN(lastSignInMs) || Math.abs(lastSignInMs - creationMs) < 120 * 1000)
  );

  const isFirstTimeNewOnboardingUser = Boolean(
    isActiveAuthenticatedAccount &&
      !hasCompletedWelcomeOnboarding &&
      (profile?.withdraw_methods?.chatbot_onboarding_pending === true || isFreshAccountByMetadata)
  );

  const latestAutoOpenStateRef = useRef({
    user,
    profile,
    isOpen,
    isEligibleForAutoOpen,
    isFirstTimeNewOnboardingUser,
  });
  latestAutoOpenStateRef.current = {
    user,
    profile,
    isOpen,
    isEligibleForAutoOpen,
    isFirstTimeNewOnboardingUser,
  };

  // Clear session state cleanly on sign-out so subsequent login gets a fresh returning-user session
  useEffect(() => {
    const uid = user?.uid || null;
    if (uid) {
      lastAuthUidRef.current = uid;
      return;
    }
    const prevUid = lastAuthUidRef.current;
    if (prevUid) {
      sessionHandledUidsRef.current.delete(prevUid);
      sessionDelayByUidRef.current.delete(prevUid);
      try {
        sessionStorage.removeItem(getSessionHandledKey(prevUid));
        sessionStorage.removeItem(getSessionDelayKey(prevUid));
      } catch {}
      lastAuthUidRef.current = null;
    }
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
      activeAutoOpenUidRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setShowOnboardingWelcomeBanner(false);
    setIsClosing(false);
  }, [user?.uid]);

  // If user opens chatbot manually or lands on /support-chat, cancel any pending auto-open timer
  useEffect(() => {
    if (isOpen && user?.uid) {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
        activeAutoOpenUidRef.current = null;
      }
      markSessionHandled(user.uid);
    }
  }, [isOpen, user?.uid, markSessionHandled]);

  // Schedule automatic chatbot appearance once per authenticated session
  useEffect(() => {
    const uid = user?.uid;
    if (!uid || !isEligibleForAutoOpen) {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
        activeAutoOpenUidRef.current = null;
      }
      return;
    }

    if (isSessionHandled(uid)) {
      return;
    }

    if (autoOpenTimerRef.current && activeAutoOpenUidRef.current === uid) {
      return;
    }

    const delayMs = isFirstTimeNewOnboardingUser ? 3000 : getOrPickReturningDelay(uid);
    activeAutoOpenUidRef.current = uid;

    autoOpenTimerRef.current = setTimeout(() => {
      autoOpenTimerRef.current = null;
      activeAutoOpenUidRef.current = null;

      const snapshot = latestAutoOpenStateRef.current;
      if (
        !snapshot.user?.uid ||
        snapshot.user.uid !== uid ||
        !snapshot.isEligibleForAutoOpen ||
        snapshot.isOpen ||
        isSessionHandled(uid)
      ) {
        return;
      }

      markSessionHandled(uid);

      if (snapshot.isFirstTimeNewOnboardingUser) {
        void markWelcomeOnboardingCompleted(snapshot.user, snapshot.profile);
        setShowOnboardingWelcomeBanner(true);
      }

      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      setIsClosing(false);
      navigate('/support-chat');
    }, delayMs);

    return () => {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
        activeAutoOpenUidRef.current = null;
      }
    };
  }, [
    user?.uid,
    isEligibleForAutoOpen,
    isFirstTimeNewOnboardingUser,
    isSessionHandled,
    markSessionHandled,
    getOrPickReturningDelay,
    markWelcomeOnboardingCompleted,
    navigate,
  ]);

  useEffect(() => {
    return () => {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
      }
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  const openChat = useCallback(() => {
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
      activeAutoOpenUidRef.current = null;
    }
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (user?.uid) {
      markSessionHandled(user.uid);
    }
    setIsClosing(false);
    if (location.pathname !== '/support-chat') {
      navigate('/support-chat');
    }
  }, [location.pathname, navigate, user?.uid, markSessionHandled]);

  const closeChat = useCallback(() => {
    if (location.pathname !== '/support-chat' || isClosing) return;
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
      activeAutoOpenUidRef.current = null;
    }
    if (user?.uid) {
      markSessionHandled(user.uid);
    }
    setShowOnboardingWelcomeBanner(false);

    const fallback = user?.uid ? '/home' : '/welcome';
    const target =
      returnPathRef.current && returnPathRef.current !== '/support-chat'
        ? returnPathRef.current
        : fallback;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setIsClosing(false);
      navigate(target);
      return;
    }

    setIsClosing(true);
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      setIsClosing(false);
      navigate(target);
    }, 290);
  }, [location.pathname, isClosing, navigate, user?.uid, markSessionHandled]);

  const toggleChat = useCallback(() => {
    if (location.pathname === '/support-chat') {
      closeChat();
    } else {
      openChat();
    }
  }, [location.pathname, openChat, closeChat]);

  const welcomeQuestions = useMemo<string[]>(() => {
    const activeFromFirestore = welcomeQuestionDocs
      .filter((q) => q.isActive === true && typeof q.questionText === 'string' && q.questionText.trim().length > 0)
      .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999))
      .map((q) => q.questionText.trim());

    if (welcomeMetaSeeded === true && welcomeSnapshotReady) {
      return activeFromFirestore;
    }
    if (activeFromFirestore.length > 0) {
      return activeFromFirestore;
    }
    return DEFAULT_WELCOME_QUESTIONS.filter((q) => q.isActive).map((q) => q.questionText);
  }, [welcomeQuestionDocs, welcomeSnapshotReady, welcomeMetaSeeded]);

  const welcomeQuestionsLoaded = welcomeSnapshotReady || welcomeMetaSeeded !== null;

  const messages = isAuthenticatedUser ? authMessages : guestMessages;

  const value: ChatbotContextValue = {
    isOpen,
    isClosing,
    showOnboardingWelcomeBanner,
    dismissOnboardingWelcomeBanner,
    isLoading,
    isAiTyping: false,
    isSending,
    isWaitingForAgent,
    isAuthenticatedUser,
    activeTicket,
    ticketHistory,
    messages,
    streamingMessage: null,
    assignedAgentTyping,
    queueStatus,
    unreadAgentCount,
    welcomeQuestions,
    welcomeQuestionsLoaded,
    welcomeSessionNonce,
    chatError,
    failedRetryMessage,
    clearChatError,
    openChat,
    closeChat,
    toggleChat,
    sendMessage,
    retryLastMessage,
    requestLiveAgent,
    openBankTransferSupport,
    startNewConversation,
    selectTicket,
    reopenTicket,
  };

  return <ChatbotContext.Provider value={value}>{children}</ChatbotContext.Provider>;
}

export function useChatbot() {
  const ctx = useContext(ChatbotContext);
  if (!ctx) {
    throw new Error('useChatbot must be used within a ChatbotProvider');
  }
  return ctx;
}
