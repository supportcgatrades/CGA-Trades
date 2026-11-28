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
import { db } from '../lib/firebase';
import { useAuth, handleFirestoreError, OperationType } from './AuthContext';
import { useMode } from './ModeContext';
import {
  buildSafeUserContext,
  detectHumanAgentIntent,
} from '../data/cgaKnowledgeBase';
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

interface ChatbotContextValue {
  isOpen: boolean;
  isLoading: boolean;
  isAiTyping: boolean;
  isSending: boolean;
  isWaitingForAgent: boolean;
  isAuthenticatedUser: boolean;
  activeTicket: SupportConversationTicket | null;
  ticketHistory: SupportConversationTicket[];
  messages: SupportChatMessage[];
  streamingMessage: StreamingSupportMessage | null;
  queueStatus: QueueStatusSummary;
  unreadAgentCount: number;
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

const HANDOVER_CONNECTING_TEXT =
  'Your request has been received. You are now being connected to a live support agent. Kindly hold on while we arrange assistance for you.';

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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const ChatbotContext = createContext<ChatbotContextValue | undefined>(undefined);

export function ChatbotProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const { mode } = useMode();
  const location = useLocation();
  const navigate = useNavigate();

  const isOpen = location.pathname === '/support-chat';
  const returnPathRef = useRef<string>('/welcome');
  const manualHistorySelectionRef = useRef<string | null>(null);

  useEffect(() => {
    if (location.pathname !== '/support-chat') {
      returnPathRef.current = `${location.pathname}${location.search}${location.hash}`;
    }
  }, [location.pathname, location.search, location.hash]);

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
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isHandoverConnecting, setIsHandoverConnecting] = useState(false);
  const [streamingMessage, setStreamingMessage] = useState<StreamingSupportMessage | null>(null);
  const [welcomeSessionNonce, setWelcomeSessionNonce] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);
  const [failedRetryMessage, setFailedRetryMessage] = useState<string | null>(null);

  const guestSessionIdRef = useRef<string>(getOrCreateGuestSessionId());
  const isDraftNewChatRef = useRef(false);
  const inFlightSendRef = useRef(false);
  const failedRetryMetaRef = useRef<{ ticketId: string | null; skipUserEcho: boolean }>({
    ticketId: null,
    skipUserEcho: false,
  });
  const isAuthenticatedUser = Boolean(user?.uid);

  const activeTicket = useMemo(
    () => ticketHistory.find((t) => t.id === activeTicketId) || null,
    [ticketHistory, activeTicketId]
  );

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

  const animateBufferedReply = useCallback(
    async (fullText: string, onDelta: (partial: string) => void) => {
      const length = fullText.length;
      if (length <= 16) {
        onDelta(fullText);
        await sleep(80);
        return;
      }
      const stepSize = Math.max(4, Math.min(18, Math.ceil(length / 45)));
      for (let cursor = stepSize; cursor < length; cursor += stepSize) {
        onDelta(fullText.slice(0, cursor));
        await sleep(18);
      }
      onDelta(fullText);
    },
    []
  );

  const callAiEndpoint = useCallback(
    async (
      userText: string,
      historyList: SupportChatMessage[],
      onStreamDelta?: (accumulatedText: string) => void
    ) => {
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

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream, application/json',
      };
      if (user) {
        try {
          const token = await user.getIdToken();
          if (token) headers.Authorization = `Bearer ${token}`;
        } catch {}
      }

      const requestPayloadObj = {
        message: userText,
        userName: profile?.name || user?.displayName || undefined,
        interfaceMode: mode,
        browserTimeZone,
        userContext: safeContext,
        stream: true,
        history: historyList
          .filter((m) => m && typeof m.text === 'string' && m.text.trim().length > 0)
          .slice(-14)
          .map((m) => ({
            senderType: m.senderType,
            text: m.text.trim(),
          })),
      };

      const fetchNonStreamFallback = async () => {
        const nonStreamBody = JSON.stringify({ ...requestPayloadObj, stream: false });
        const jsonHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(headers.Authorization ? { Authorization: headers.Authorization } : {}),
        };
        let res = await fetch('/api/ai/chat', {
          method: 'POST',
          headers: jsonHeaders,
          body: nonStreamBody,
        });
        const ct = res.headers.get('content-type') || '';
        if (
          !res.ok &&
          (res.status === 404 || ct.includes('text/html') || !ct.includes('application/json'))
        ) {
          res = await fetch('/.netlify/functions/ai-chat', {
            method: 'POST',
            headers: jsonHeaders,
            body: nonStreamBody,
          });
        }
        return res;
      };

      let response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers,
        body: JSON.stringify(requestPayloadObj),
      });

      const initialContentType = response.headers.get('content-type') || '';
      if (
        !response.ok &&
        (response.status === 404 ||
          initialContentType.includes('text/html') ||
          (!initialContentType.includes('application/json') &&
            !initialContentType.includes('text/event-stream')))
      ) {
        const nonStreamPayload = JSON.stringify({
          ...requestPayloadObj,
          stream: false,
        });
        response = await fetch('/.netlify/functions/ai-chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(headers.Authorization ? { Authorization: headers.Authorization } : {}),
          },
          body: nonStreamPayload,
        });
      }

      const contentType = response.headers.get('content-type') || '';
      if (response.ok && contentType.includes('text/event-stream') && response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let accumulated = '';
        let streamTransientError: { status?: number; message?: string } | null = null;
        let doneResult: {
          text: string;
          reply: string;
          requestHumanAgent: boolean;
          topicCategory: string;
        } | null = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() || '';

          for (const frame of frames) {
            const lines = frame
              .split('\n')
              .map((line) => line.trim())
              .filter((line) => line.startsWith('data:'));

            for (const line of lines) {
              const jsonStr = line.slice(5).trim();
              if (!jsonStr) continue;
              let evt: any;
              try {
                evt = JSON.parse(jsonStr);
              } catch {
                continue;
              }
              if (evt.type === 'delta' && typeof evt.text === 'string' && evt.text) {
                accumulated += evt.text;
                onStreamDelta?.(accumulated);
              } else if (evt.type === 'error') {
                const evtStatus = Number(evt.status || 500);
                if (
                  !accumulated.trim() &&
                  (evtStatus === 502 || evtStatus === 503 || evtStatus === 504)
                ) {
                  streamTransientError = { status: evtStatus, message: evt.message };
                  break;
                }
                throw new Error(evt.message || 'CGA AI Support failed to generate a reply.');
              } else if (evt.type === 'done') {
                const finalText = validateSupportMessageText(
                  evt.text ?? evt.reply ?? accumulated
                );
                doneResult = {
                  text: finalText,
                  reply: finalText,
                  requestHumanAgent: Boolean(evt.requestHumanAgent),
                  topicCategory:
                    typeof evt.topicCategory === 'string' && evt.topicCategory.trim()
                      ? evt.topicCategory.trim()
                      : 'general',
                };
              }
            }
            if (streamTransientError) break;
          }
          if (streamTransientError) break;
        }

        if (doneResult) {
          return doneResult;
        }
        if (accumulated.trim()) {
          const finalText = validateSupportMessageText(accumulated);
          return {
            text: finalText,
            reply: finalText,
            requestHumanAgent: detectHumanAgentIntent(userText),
            topicCategory: 'general',
          };
        }

        // One-shot non-stream recovery if stream failed transiently before delivering text
        if (streamTransientError) {
          response = await fetchNonStreamFallback();
        } else {
          response = await fetchNonStreamFallback();
        }
      }

      if (!response.ok) {
        const rawErrText = await response.text().catch(() => '');
        let errPayload: any = {};
        try {
          errPayload = rawErrText ? JSON.parse(rawErrText) : {};
        } catch {
          errPayload = {};
        }
        const errCat = String(errPayload?.errorCategory || '');
        const isTransientHttp =
          (response.status === 502 || response.status === 503 || response.status === 504) &&
          errCat !== 'MISSING_API_KEY' &&
          errCat !== 'INVALID_API_KEY' &&
          errCat !== 'API_KEY_PERMISSION_DENIED';

        if (isTransientHttp) {
          const retryResp = await fetchNonStreamFallback();
          if (retryResp.ok) {
            response = retryResp;
          } else {
            const retryErrText = await retryResp.text().catch(() => '');
            let retryPayload: any = {};
            try {
              retryPayload = retryErrText ? JSON.parse(retryErrText) : {};
            } catch {
              retryPayload = {};
            }
            throw new Error(
              retryPayload?.message ||
                retryPayload?.error ||
                errPayload?.message ||
                errPayload?.error ||
                `AI service unavailable (HTTP ${retryResp.status}). Please try again.`
            );
          }
        } else {
          throw new Error(
            errPayload?.message ||
              errPayload?.error ||
              `AI service unavailable (HTTP ${response.status}). Please try again.`
          );
        }
      }

      const data = await response.json().catch(() => ({}));
      const resolvedText = validateSupportMessageText(data?.text ?? data?.reply);
      if (onStreamDelta) {
        await animateBufferedReply(resolvedText, onStreamDelta);
      }

      const topicCategory =
        typeof data?.topicCategory === 'string' && data.topicCategory.trim()
          ? data.topicCategory.trim()
          : 'general';

      return {
        text: resolvedText,
        reply: resolvedText,
        requestHumanAgent: Boolean(data?.requestHumanAgent),
        topicCategory,
      };
    },
    [user, profile, mode, animateBufferedReply]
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
        const sysMsgId = makeClientId('msg');
        const sysMsgDoc = buildSupportMessageDoc({
          ticketId,
          senderType: 'system',
          senderName: 'CGA Support Queue',
          text: params.systemNoticeText,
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
      const msgId = makeClientId('msg');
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
          position: idx >= 0 ? idx + 1 : null,
          totalQueued: entries.length,
        };
      } catch (err) {
        console.warn('Could not read support_queue for live position:', err);
        return { position: null, totalQueued: 0 };
      }
    },
    []
  );

  const performAuthenticatedHandover = useCallback(
    async (ticketId: string, category: string = 'live_support') => {
      if (!user?.uid) return;
      setIsHandoverConnecting(true);
      try {
        setIsAiTyping(true);
        await sleep(650);
        setIsAiTyping(false);

        await appendAuthenticatedMessage(ticketId, {
          senderType: 'ai',
          senderName: 'CGA AI Support',
          text: HANDOVER_CONNECTING_TEXT,
          topicCategory: 'live_support',
          markUnreadForAdmin: true,
        });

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

        const { position, totalQueued } = await fetchRealQueuePosition(ticketId);
        const queueText =
          typeof position === 'number' && position >= 1
            ? `You are currently in the support queue. Your position is #${position}${totalQueued > 1 ? ` of ${totalQueued}` : ''}. An agent will join this conversation as soon as one is available.`
            : 'You are currently in the support queue. A support agent will connect with you as soon as one becomes available.';

        await appendAuthenticatedMessage(ticketId, {
          senderType: 'system',
          senderName: 'CGA Support',
          text: queueText,
          markUnreadForAdmin: true,
        });
      } finally {
        setIsAiTyping(false);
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
        setIsAiTyping(true);
        await sleep(650);
        setIsAiTyping(false);

        setGuestMessages((prev) => [
          ...prev,
          {
            id: makeClientId('gai'),
            ticketId: sid,
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: HANDOVER_CONNECTING_TEXT,
            topicCategory: 'live_support',
            clientTimestamp: Date.now(),
          },
        ]);

        const guestUid = `guest_${sid}`;
        const ticketId = makeClientId('gtkt');
        const confirmedCountry = readConfirmedSignupCountry();
        const nowMs = Date.now();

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
          doc(db, 'support_tickets', ticketId, 'messages', makeClientId('gsys')),
          buildSupportMessageDoc({
            ticketId,
            senderType: 'system',
            senderName: 'CGA Support Queue',
            guestSessionId: sid,
            text: HANDOVER_CONNECTING_TEXT,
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

        setGuestMessages((prev) => [
          ...prev,
          {
            id: makeClientId('gsys'),
            ticketId: sid,
            senderType: 'system',
            senderName: 'CGA Support Queue',
            text: `You have successfully been added to our live customer support queue (Ref: ${ticketId.slice(0, 12)}). Our team will review your request and follow up at ${cleanEmail} — or sign in to continue chatting live with an agent.`,
            clientTimestamp: Date.now(),
          },
        ]);
      } catch (err: any) {
        console.error('Guest live support queueing failed:', err);
        setGuestIsQueued(false);
        setGuestAwaitingContactInfo(true);
        setChatError('Could not add your request to the support queue. Please try again.');
      } finally {
        setIsAiTyping(false);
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
    async (rawText: string, options?: { skipUserEcho?: boolean; targetTicketIdOverride?: string | null }) => {
      const text = rawText.trim();
      if (!text || inFlightSendRef.current || isSending || isAiTyping || isWaitingForAgent) {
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
          setIsAiTyping(true);
          await sleep(400);
          setIsAiTyping(false);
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
          setIsAiTyping(true);
          await sleep(550);
          setIsAiTyping(false);
          setGuestAwaitingContactInfo(true);
          setGuestMessages((prev) => [
            ...prev,
            {
              id: makeClientId('gai'),
              ticketId: sid,
              senderType: 'ai',
              senderName: 'CGA AI Support',
              text: 'Certainly! I am now connecting you to our live customer support team. Please share your Full Name and Email Address here in the chat (for example: Jane Doe, jane@example.com) so our agents can open your live queue ticket.',
              topicCategory: 'live_support',
              clientTimestamp: Date.now(),
            },
          ]);
          inFlightSendRef.current = false;
          return;
        }

        setIsAiTyping(true);
        try {
          const aiRes = await callAiEndpoint(text, updatedHistory, (partialText) => {
            setStreamingMessage({ ticketId: sid, text: partialText });
          });
          const aiReplyText = validateSupportMessageText(aiRes.text || aiRes.reply);
          const aiMsg: SupportChatMessage = {
            id: makeClientId('gai'),
            ticketId: sid,
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: aiReplyText,
            topicCategory: aiRes.topicCategory,
            clientTimestamp: Date.now(),
          };
          setGuestMessages((prev) => [...prev, aiMsg]);
          setStreamingMessage(null);

          if (aiRes.requestHumanAgent) {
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
          }
        } catch (err: any) {
          setStreamingMessage(null);
          const friendlyMsg =
            err?.message || 'Unable to reach CGA AI Support right now.';
          setChatError(friendlyMsg);
          setFailedRetryMessage(text);
          failedRetryMetaRef.current = { ticketId: null, skipUserEcho: true };
        } finally {
          setStreamingMessage(null);
          setIsAiTyping(false);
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

          setIsAiTyping(true);
          try {
            const aiRes = await callAiEndpoint(text, [], (partialText) => {
              setStreamingMessage({ ticketId: newId, text: partialText });
            });
            const aiReplyText = validateSupportMessageText(aiRes.text || aiRes.reply);
            await appendAuthenticatedMessage(newId, {
              senderType: 'ai',
              senderName: 'CGA AI Support',
              text: aiReplyText,
              topicCategory: aiRes.topicCategory,
              markUnreadForAdmin: false,
            });
            setStreamingMessage(null);
            if (aiRes.requestHumanAgent) {
              await performAuthenticatedHandover(
                newId,
                aiRes.topicCategory || 'live_support'
              );
            }
          } catch (err: any) {
            setStreamingMessage(null);
            const friendlyMsg =
              err?.message || 'CGA AI Support could not reply right now.';
            setChatError(friendlyMsg);
            setFailedRetryMessage(text);
            failedRetryMetaRef.current = { ticketId: newId, skipUserEcho: true };
          } finally {
            setStreamingMessage(null);
            setIsAiTyping(false);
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

        // Strict guard: never allow sending messages into a queued conversation before an agent accepts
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

        setIsAiTyping(true);
        try {
          const aiRes = await callAiEndpoint(text, authMessages, (partialText) => {
            setStreamingMessage({ ticketId: ticketIdToUse, text: partialText });
          });
          const aiReplyText = validateSupportMessageText(aiRes.text || aiRes.reply);
          await appendAuthenticatedMessage(ticketIdToUse, {
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: aiReplyText,
            topicCategory: aiRes.topicCategory,
            markUnreadForAdmin: false,
          });
          setStreamingMessage(null);
          if (aiRes.requestHumanAgent) {
            await performAuthenticatedHandover(
              ticketIdToUse,
              aiRes.topicCategory || 'live_support'
            );
          }
        } catch (err: any) {
          setStreamingMessage(null);
          const friendlyMsg =
            err?.message || 'CGA AI Support could not respond right now.';
          setChatError(friendlyMsg);
          setFailedRetryMessage(text);
          failedRetryMetaRef.current = {
            ticketId: ticketIdToUse,
            skipUserEcho: true,
          };
        } finally {
          setStreamingMessage(null);
          setIsAiTyping(false);
        }
      } catch (err: any) {
        try {
          handleFirestoreError(err, OperationType.WRITE, 'support_tickets');
        } catch {}
        const friendlyMsg =
          'Could not save or send your message. Please tap Retry or request a live agent.';
        setChatError(friendlyMsg);
        setFailedRetryMessage(text);
        failedRetryMetaRef.current = {
          ticketId: resolvedTicketId,
          skipUserEcho: userMessageSaved,
        };
      } finally {
        setIsSending(false);
        setIsAiTyping(false);
        setStreamingMessage(null);
        inFlightSendRef.current = false;
      }
    },
    [
      user,
      profile,
      isSending,
      isAiTyping,
      isWaitingForAgent,
      guestIsQueued,
      guestAwaitingContactInfo,
      guestMessages,
      activeTicket,
      ticketHistory,
      authMessages,
      callAiEndpoint,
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
      if (isWaitingForAgent || isSending || isAiTyping) return;

      if (!user?.uid) {
        const sid = guestSessionIdRef.current;
        setIsAiTyping(true);
        await sleep(550);
        setIsAiTyping(false);
        setGuestAwaitingContactInfo(true);
        setGuestMessages((prev) => [
          ...prev,
          {
            id: makeClientId('gai'),
            ticketId: sid,
            senderType: 'ai',
            senderName: 'CGA AI Support',
            text: 'Certainly! I am now connecting you to our live customer support team. Please type your Full Name and Email Address in this chat (for example: Jane Doe, jane@example.com) so we can add you to our live support queue.',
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
      isAiTyping,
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
            text: 'Certainly! I am connecting you to our live customer support team for bank transfer details. Please share your Full Name and Email Address here in the chat so we can queue your request.',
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
    setStreamingMessage(null);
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
      setStreamingMessage(null);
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
          text: 'Conversation reopened. You can continue chatting with CGA AI Support or request a live agent.',
          markUnreadForAdmin: false,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'support_tickets');
      }
    },
    [user, ticketHistory, appendAuthenticatedMessage]
  );

  const openChat = useCallback(() => {
    if (location.pathname !== '/support-chat') {
      navigate('/support-chat');
    }
  }, [location.pathname, navigate]);

  const closeChat = useCallback(() => {
    if (location.pathname !== '/support-chat') return;
    const fallback = user?.uid ? '/home' : '/welcome';
    const target =
      returnPathRef.current && returnPathRef.current !== '/support-chat'
        ? returnPathRef.current
        : fallback;
    navigate(target);
  }, [location.pathname, navigate, user?.uid]);

  const toggleChat = useCallback(() => {
    if (location.pathname === '/support-chat') {
      closeChat();
    } else {
      openChat();
    }
  }, [location.pathname, openChat, closeChat]);

  const messages = isAuthenticatedUser ? authMessages : guestMessages;

  const value: ChatbotContextValue = {
    isOpen,
    isLoading,
    isAiTyping,
    isSending,
    isWaitingForAgent,
    isAuthenticatedUser,
    activeTicket,
    ticketHistory,
    messages,
    streamingMessage,
    queueStatus,
    unreadAgentCount,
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
