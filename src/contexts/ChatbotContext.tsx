import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  collection,
  doc,
  getDocFromServer,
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
  ASSIGNED_UNMATCHED_FALLBACK_MESSAGE,
  DEFAULT_SUPPORT_AGENT_PROFILES,
  DEFAULT_SUPPORT_KB_ENTRIES,
  DEFAULT_WELCOME_QUESTIONS,
  reconcileKnowledgeBaseEntries,
  resolveAgentPhotoSrc,
  SupportAgentProfile,
  SupportKnowledgeEntry,
  SupportWelcomeQuestion,
  UNMATCHED_FALLBACK_MESSAGE,
} from '../data/supportKnowledgeDefaults';
import {
  computeCanonicalQuestionKey,
  ConversationContextState,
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
  SupportMessageAttachment,
  SupportMessageType,
  validateSupportMessageText,
} from '../utils/firestoreSupportUtils';
import {
  buildBankTransferRequestMessage,
  resolveInvestmentPlanByAmount,
} from '../services/paymentRouting';
import {
  prepareSupportAttachmentFile,
  uploadSupportAttachmentToStorage,
} from '../services/supportImageService';
import { generateSupportChatId } from '../utils/supportChatId';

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
  | 'closed'
  | 'archived'
  | 'deleted';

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
  messageType?: SupportMessageType;
  attachment?: SupportMessageAttachment;
  text: string;
  topicCategory?: string;
  metadata?: Record<string, any>;
  clientTimestamp: number;
  created_at?: any;
  hasPendingWrites?: boolean;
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
  bankDetailsProvidedAtMs?: number;
  awaitingPaymentVerification?: boolean;
  paymentContext?: BankTransferPaymentContext | null;
  queueEntryTime?: any;
  assignedAgentUid?: string;
  assignedAgentId?: string;
  assignedAgentName?: string;
  assignedAgentPhotoUrl?: string;
  agentTypingName?: string;
  agentTypingUntilMs?: number;
  customerTypingUntilMs?: number;
  vaTypingUntilMs?: number;
  virtualAssistantPaused?: boolean;
  aiAssistantEnabled?: boolean;
  aiAssistantUpdatedBy?: string;
  aiAssistantUpdatedAt?: any;
  greetingSentForSeq?: number;
  lastMessage?: string;
  lastSenderType?: SupportSenderType;
  lastCustomerActivityAtMs?: number;
  lastAgentActivityAtMs?: number;
  inactivityWarningSentAtMs?: number | null;
  inactivityWarningSentForActivityMs?: number | null;
  unreadForAdmin?: boolean;
  unreadForUser?: boolean;
  assignmentApprovalSeq?: number;
  resolutionPromptPending?: boolean;
  resolutionRequestedAtMs?: number;
  resolutionReason?: string;
  resolvedByRole?: string;
  resolvedByName?: string;
  resolvedAt?: any;
  resolvedAtMs?: number;
  closeAfterMs?: number;
  autoClosedAt?: any;
  autoClosedAtMs?: number;
  isArchived?: boolean;
  archivedAt?: any;
  archivedAtMs?: number;
  archivedByRole?: string;
  archivedByName?: string;
  isDeleted?: boolean;
  deletedAt?: any;
  deletedAtMs?: number;
  deletedBy?: string;
  hasAttachments?: boolean;
  chatId?: string;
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
  assignedAgentId?: string;
  assignedAgentName?: string;
  assignedAgentPhotoUrl?: string;
  assignedAgentRole?: string;
}

export interface StreamingSupportMessage {
  ticketId: string;
  text: string;
}

export interface AssignedAgentTypingState {
  ticketId: string;
  agentName: string;
}

export interface VirtualAssistantTypingState {
  ticketId: string;
  displayName: string;
}

export interface ArchivedClosureSnapshot {
  ticket: SupportConversationTicket;
  messages: SupportChatMessage[];
}

interface ChatbotContextValue {
  isOpen: boolean;
  isClosing: boolean;
  showHomeIntroPopup: boolean;
  dismissHomeIntroPopup: () => void;
  showOnboardingWelcomeBanner: boolean;
  dismissOnboardingWelcomeBanner: () => void;
  isLoading: boolean;
  isAiTyping: boolean;
  isSending: boolean;
  isUploadingImage: boolean;
  uploadProgress: number | null;
  isWaitingForAgent: boolean;
  isOnline: boolean;
  isAuthenticatedUser: boolean;
  activeTicket: SupportConversationTicket | null;
  archivedClosureView: ArchivedClosureSnapshot | null;
  ticketHistory: SupportConversationTicket[];
  messages: SupportChatMessage[];
  streamingMessage: StreamingSupportMessage | null;
  assignedAgentTyping: AssignedAgentTypingState | null;
  virtualAssistantTyping: VirtualAssistantTypingState | null;
  queueStatus: QueueStatusSummary;
  supportAgents: SupportAgentProfile[];
  activeKbEntries: SupportKnowledgeEntry[];
  unreadAgentCount: number;
  welcomeQuestions: string[];
  welcomeQuestionsLoaded: boolean;
  welcomeSessionNonce: number;
  chatError: string | null;
  failedRetryMessage: string | null;
  clearChatError: () => void;
  notifyCustomerTyping: (isTyping: boolean) => void;
  openChat: () => void;
  closeChat: () => void;
  toggleChat: () => void;
  sendMessage: (text: string) => Promise<void>;
  sendImageAttachment: (file: File, caption?: string) => Promise<boolean>;
  respondToResolutionPrompt: (needsMoreAssistance: boolean) => Promise<void>;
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

function getLastClosedAtKey(uidOrGuest: string): string {
  return `cga_chatbot_last_closed_at_${uidOrGuest}`;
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

export function isConversationAiEnabled(
  ticket?: Pick<SupportConversationTicket, 'aiAssistantEnabled' | 'virtualAssistantPaused'> | null
): boolean {
  if (!ticket) return true;
  if (ticket.aiAssistantEnabled === false) return false;
  if (ticket.virtualAssistantPaused === true) return false;
  return true;
}

export function isTicketDeleted(
  ticket?: Pick<SupportConversationTicket, 'status' | 'isDeleted'> | null
): boolean {
  if (!ticket) return false;
  return (
    String(ticket.status || '').toLowerCase() === 'deleted' ||
    ticket.isDeleted === true
  );
}

export function isTicketClosedOrExpired(ticket?: SupportConversationTicket | null): boolean {
  if (!ticket) return false;
  if (isTicketDeleted(ticket)) return true;
  const status = String(ticket.status || '').toLowerCase();
  if (status === 'closed' || status === 'archived' || ticket.isArchived === true) return true;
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
  if (!ticket || ticket.isArchived === true || isTicketDeleted(ticket)) return false;
  const status = String(ticket.status || '').toLowerCase();
  return (
    status === 'open' ||
    status === 'assigned' ||
    status === 'queued' ||
    status === 'reopened' ||
    status === 'pending' ||
    status === 'in-progress' ||
    (status === 'resolved' && ticket.resolutionPromptPending === true)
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

function computeVirtualAssistantDelayMs(_replyText: string): number {
  // Respond promptly without artificial 5s-15s idle holds
  return 0;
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
        followUpEntryIds: Array.isArray(fields.followUpEntryIds)
          ? fields.followUpEntryIds.map(String)
          : [],
        followUpQuestions: Array.isArray(fields.followUpQuestions)
          ? fields.followUpQuestions.map(String)
          : [],
        isActive: fields.isActive === true,
        publicationStatus: fields.publicationStatus || undefined,
        triggersLiveSupport: Boolean(fields.triggersLiveSupport),
        dynamicContextType: fields.dynamicContextType || 'none',
        adminManualEdit: fields.adminManualEdit === true,
        authoritativeVersion: fields.authoritativeVersion
          ? String(fields.authoritativeVersion)
          : undefined,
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
  const { user, profile, plans, loading: authLoading, profileLoaded, isCipher } = useAuth();
  const { mode } = useMode();
  const location = useLocation();
  const navigate = useNavigate();

  const isOpen = location.pathname === '/support-chat';
  const [isClosing, setIsClosing] = useState(false);
  const [showHomeIntroPopup, setShowHomeIntroPopup] = useState(false);
  const [showOnboardingWelcomeBanner, setShowOnboardingWelcomeBanner] = useState(false);
  const returnPathRef = useRef<string>('/welcome');
  const manualHistorySelectionRef = useRef<string | null>(null);
  const autoOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAutoOpenUidRef = useRef<string | null>(null);
  const lastAuthUidRef = useRef<string | null>(null);
  const sessionHandledUidsRef = useRef<Set<string>>(new Set());
  const sessionDelayByUidRef = useRef<Map<string, number>>(new Map());
  const prevIsOpenRef = useRef<boolean>(isOpen);

  useEffect(() => {
    if (location.pathname !== '/support-chat') {
      returnPathRef.current = `${location.pathname}${location.search}${location.hash}`;
      setIsClosing(false);
    }
  }, [location.pathname, location.search, location.hash]);

  const [kbEntries, setKbEntries] = useState<SupportKnowledgeEntry[]>([]);
  const [kbSnapshotReady, setKbSnapshotReady] = useState(false);
  const [kbSeeded, setKbSeeded] = useState<boolean | null>(null);

  const [supportAgents, setSupportAgents] = useState<SupportAgentProfile[]>(() =>
    DEFAULT_SUPPORT_AGENT_PROFILES.map((a) => ({ ...a, isActive: true }))
  );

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
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [archivedClosureView, setArchivedClosureView] = useState<ArchivedClosureSnapshot | null>(null);
  const [isHandoverConnecting, setIsHandoverConnecting] = useState(false);
  const [welcomeSessionNonce, setWelcomeSessionNonce] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);
  const [failedRetryMessage, setFailedRetryMessage] = useState<string | null>(null);
  const [typingClockNow, setTypingClockNow] = useState<number>(() => Date.now());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine !== false : true
  );
  const [virtualAssistantTyping, setVirtualAssistantTyping] =
    useState<VirtualAssistantTypingState | null>(null);

  const guestSessionIdRef = useRef<string>(getOrCreateGuestSessionId());
  const isDraftNewChatRef = useRef(false);
  const inFlightSendRef = useRef(false);
  const recordedUnansweredKeysRef = useRef<Set<string>>(new Set());
  const failedRetryMetaRef = useRef<{ ticketId: string | null; skipUserEcho: boolean }>({
    ticketId: null,
    skipUserEcho: false,
  });
  const latestTicketsByIdRef = useRef<Map<string, SupportConversationTicket>>(new Map());
  const pendingVaTaskRef = useRef<{
    seq: number;
    ticketId: string;
    timer: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  const vaSeqCounterRef = useRef(0);
  const customerTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCustomerTypingWriteMsRef = useRef<number>(0);
  const lastCustomerTypingTicketIdRef = useRef<string | null>(null);
  const offlinePendingVaRef = useRef<Array<{ ticketId: string; text: string; msgId: string }>>([]);
  const latestMessagesRef = useRef<SupportChatMessage[]>([]);
  const messagesUnsubRef = useRef<(() => void) | null>(null);
  const lastMatchedContextRef = useRef<Record<string, ConversationContextState>>({});
  const isAuthenticatedUser = Boolean(user?.uid);

  const recordChatbotLeaveTimestamp = useCallback(
    (forceOverwrite: boolean = true) => {
      const key = getLastClosedAtKey(user?.uid || 'guest');
      try {
        if (!forceOverwrite && localStorage.getItem(key)) {
          return;
        }
        localStorage.setItem(key, String(Date.now()));
      } catch {}
    },
    [user?.uid]
  );

  const checkAndApplyHourExpiryOnReturn = useCallback(
    (uid?: string | null, clearActiveTimerIfShortWindow: boolean = false): boolean => {
      const key = getLastClosedAtKey(uid || 'guest');
      try {
        const rawClosed = localStorage.getItem(key);
        const closedAt = rawClosed ? Number(rawClosed) : 0;
        if (!Number.isFinite(closedAt) || closedAt <= 0) {
          return false;
        }
        const elapsed = Date.now() - closedAt;
        if (elapsed >= ONE_HOUR_MS) {
          localStorage.removeItem(key);
          if (uid) {
            isDraftNewChatRef.current = true;
            manualHistorySelectionRef.current = null;
            localStorage.removeItem(`cga_active_chat_ticket_${uid}`);
            setActiveTicketId(null);
            setAuthMessages([]);
          } else {
            const wasQueued = sessionStorage.getItem(GUEST_QUEUED_KEY) === 'true';
            if (!wasQueued) {
              setGuestMessages([]);
              sessionStorage.removeItem(GUEST_MESSAGES_KEY);
            }
          }
          setArchivedClosureView(null);
          setWelcomeSessionNonce((n) => n + 1);
          return true;
        }
        if (clearActiveTimerIfShortWindow) {
          localStorage.removeItem(key);
        }
      } catch {}
      return false;
    },
    []
  );

  useEffect(() => {
    if (prevIsOpenRef.current && !isOpen) {
      recordChatbotLeaveTimestamp(true);
    } else if (!prevIsOpenRef.current && isOpen) {
      checkAndApplyHourExpiryOnReturn(user?.uid, true);
    }
    prevIsOpenRef.current = isOpen;
  }, [isOpen, user?.uid, recordChatbotLeaveTimestamp, checkAndApplyHourExpiryOnReturn]);

  useEffect(() => {
    checkAndApplyHourExpiryOnReturn(user?.uid, isOpen);
  }, [user?.uid, isOpen, checkAndApplyHourExpiryOnReturn]);

  useEffect(() => {
    const handleLeaveOrHide = () => {
      recordChatbotLeaveTimestamp(isOpen);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        recordChatbotLeaveTimestamp(isOpen);
      } else if (document.visibilityState === 'visible' && isOpen) {
        checkAndApplyHourExpiryOnReturn(user?.uid, true);
      }
    };

    window.addEventListener('pagehide', handleLeaveOrHide);
    window.addEventListener('beforeunload', handleLeaveOrHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', handleLeaveOrHide);
      window.removeEventListener('beforeunload', handleLeaveOrHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isOpen, user?.uid, recordChatbotLeaveTimestamp, checkAndApplyHourExpiryOnReturn]);

  const activeTicket = useMemo(
    () => ticketHistory.find((t) => t.id === activeTicketId) || null,
    [ticketHistory, activeTicketId]
  );

  const findExistingLiveSupportTicket = useCallback(
    (excludeTicketId?: string | null): SupportConversationTicket | undefined =>
      ticketHistory.find(
        (t) =>
          (!excludeTicketId || t.id !== excludeTicketId) &&
          !isTicketDeleted(t) &&
          !isTicketClosedOrExpired(t) &&
          t.isArchived !== true &&
          (t.status === 'queued' ||
            t.status === 'assigned' ||
            t.handlingMode === 'queued' ||
            t.handlingMode === 'human')
      ),
    [ticketHistory]
  );

  useEffect(() => {
    latestMessagesRef.current = isAuthenticatedUser ? authMessages : guestMessages;
  }, [isAuthenticatedUser, authMessages, guestMessages]);

  useEffect(() => {
    const map = new Map<string, SupportConversationTicket>();
    for (const t of ticketHistory) {
      map.set(t.id, t);
    }
    latestTicketsByIdRef.current = map;
  }, [ticketHistory]);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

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

    const agentsQuery = query(
      collection(db, 'support_agents'),
      where('isActive', '==', true)
    );
    const unsubAgents = onSnapshot(
      agentsQuery,
      (snap) => {
        if (snap.empty) {
          setSupportAgents(DEFAULT_SUPPORT_AGENT_PROFILES.map((a) => ({ ...a, isActive: true })));
          return;
        }
        const list = snap.docs.map((d) => ({
          ...(d.data() as any),
          id: d.id,
        })) as SupportAgentProfile[];
        list.sort((a, b) => a.displayName.localeCompare(b.displayName));
        setSupportAgents(list);
      },
      () => {
        // Retain defaults if offline or rules unready
      }
    );

    return () => {
      unsubKb();
      unsubMeta();
      unsubWq();
      unsubWqMeta();
      unsubAgents();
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
      where('userId', '==', user.uid),
      where('status', 'in', [
        'open',
        'pending',
        'queued',
        'assigned',
        'resolved',
        'reopened',
        'in-progress',
        'closed',
        'deleted',
      ])
    );

    const unsubscribe = onSnapshot(
      ticketsQuery,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...(d.data() as any) } as SupportConversationTicket))
          .filter(
            (t) =>
              t.status !== 'archived' &&
              t.isArchived !== true &&
              (t.source === 'chatbot' ||
                t.source === 'bank_transfer_chatbot' ||
                Boolean(t.handlingMode))
          );

        list.sort((a, b) => {
          const bTime = Math.max(toMillis(b.updated_at), toMillis(b.created_at), Number(b.deletedAtMs || 0));
          const aTime = Math.max(toMillis(a.updated_at), toMillis(a.created_at), Number(a.deletedAtMs || 0));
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
            if (
              matchedCurrent &&
              !isTicketDeleted(matchedCurrent) &&
              matchedCurrent.isArchived !== true &&
              String(matchedCurrent.status || '').toLowerCase() !== 'archived'
            ) {
              if (manualHistorySelectionRef.current === currentId) {
                return currentId;
              }
              if (!isTicketClosedOrExpired(matchedCurrent)) {
                return currentId;
              }
              if (
                matchedCurrent.status === 'closed' &&
                matchedCurrent.resolutionReason === 'inactivity_timeout'
              ) {
                return currentId;
              }
            }
            if (manualHistorySelectionRef.current === currentId) {
              manualHistorySelectionRef.current = null;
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
    const timer = setInterval(reconcileSessions, 20 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user, isOpen]);

  const isActiveTicketDeleted = isTicketDeleted(activeTicket);
  const isActiveTicketArchived = Boolean(
    activeTicket &&
      (activeTicket.isArchived === true ||
        String(activeTicket.status || '').toLowerCase() === 'archived')
  );
  const canSubscribeActiveMessages = Boolean(
    user?.uid &&
      activeTicketId &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(activeTicketId) &&
      activeTicket &&
      activeTicket.userId === user.uid &&
      !isActiveTicketDeleted &&
      !isActiveTicketArchived
  );

  // Subscribe to messages of the active ticket (with metadata changes for real-time offline pending tracking)
  useEffect(() => {
    if (!canSubscribeActiveMessages || !user?.uid || !activeTicketId) {
      setAuthMessages([]);
      return;
    }

    let cancelled = false;
    const subscribedTicketId = activeTicketId;
    const subscribedUid = user.uid;
    const messagesPath = `support_tickets/${subscribedTicketId}/messages`;
    const messagesRef = collection(db, 'support_tickets', subscribedTicketId, 'messages');
    const unsubscribe = onSnapshot(
      messagesRef,
      { includeMetadataChanges: true },
      (snapshot) => {
        if (cancelled) return;
        const dedup = new Map<string, SupportChatMessage>();
        for (const d of snapshot.docs) {
          dedup.set(d.id, {
            id: d.id,
            ...(d.data() as any),
            hasPendingWrites: d.metadata.hasPendingWrites,
          } as SupportChatMessage);
        }
        const msgs = Array.from(dedup.values());

        msgs.sort((a, b) => {
          const tA = a.clientTimestamp || toMillis(a.created_at);
          const tB = b.clientTimestamp || toMillis(b.created_at);
          return tA - tB;
        });

        setAuthMessages(msgs);
      },
      (err) => {
        if (cancelled) return;
        if (err?.code === 'permission-denied') {
          void (async () => {
            if (typeof navigator === 'undefined' || navigator.onLine !== false) {
              try {
                const ticketSnap = await getDocFromServer(
                  doc(db, 'support_tickets', subscribedTicketId)
                );
                if (cancelled) return;
                const data = ticketSnap.exists()
                  ? (ticketSnap.data() as SupportConversationTicket)
                  : null;
                const blockedByLifecycle =
                  !data ||
                  data.userId !== subscribedUid ||
                  isTicketDeleted(data) ||
                  data.isArchived === true ||
                  String(data.status || '').toLowerCase() === 'archived';
                if (blockedByLifecycle) {
                  try {
                    localStorage.removeItem(`cga_active_chat_ticket_${subscribedUid}`);
                  } catch {}
                  setAuthMessages([]);
                  setActiveTicketId((curr) => (curr === subscribedTicketId ? null : curr));
                  return;
                }
              } catch (verifyErr: any) {
                if (cancelled) return;
                if (verifyErr?.code === 'permission-denied') {
                  // Parent ticket was archived or inaccessible to customer; detach cleanly
                  try {
                    localStorage.removeItem(`cga_active_chat_ticket_${subscribedUid}`);
                  } catch {}
                  setAuthMessages([]);
                  setActiveTicketId((curr) => (curr === subscribedTicketId ? null : curr));
                  return;
                }
              }
            }
            try {
              handleFirestoreError(err, OperationType.LIST, messagesPath);
            } catch (handledErr) {
              console.error('Support messages listener error:', handledErr);
            }
          })();
          return;
        }
        console.warn('Support messages listener notice:', err?.message || err);
      }
    );

    messagesUnsubRef.current = unsubscribe;

    return () => {
      cancelled = true;
      if (messagesUnsubRef.current === unsubscribe) {
        messagesUnsubRef.current = null;
      }
      unsubscribe();
    };
  }, [canSubscribeActiveMessages, user?.uid, activeTicketId]);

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

  // Clear unreadForUser badge when viewing an active non-deleted ticket
  useEffect(() => {
    if (!isOpen || !user?.uid || !activeTicket || isTicketDeleted(activeTicket) || !activeTicket.unreadForUser) return;
    updateDoc(doc(db, 'support_tickets', activeTicket.id), {
      unreadForUser: false,
    }).catch(() => {});
  }, [isOpen, user?.uid, activeTicket]);

  // Drive bounded typing clock for both live-agent manual typing and 2s assignment greeting
  useEffect(() => {
    if (!activeTicket || isTicketClosedOrExpired(activeTicket)) {
      return;
    }
    const untilMs = Number(activeTicket.agentTypingUntilMs || 0);
    if (untilMs <= 0) return;

    const approvalSeq = Number(activeTicket.assignmentApprovalSeq || 0);
    const sentSeq = Number(activeTicket.greetingSentForSeq || 0);
    const isInitialGreeting =
      activeTicket.status === 'assigned' &&
      activeTicket.handlingMode === 'human' &&
      approvalSeq > sentSeq;

    const expiryBoundary = isInitialGreeting ? untilMs + 1500 : untilMs + 300;
    if (Date.now() >= expiryBoundary) {
      return;
    }

    setTypingClockNow(Date.now());
    const timer = setInterval(() => {
      const now = Date.now();
      setTypingClockNow(now);
      if (now >= expiryBoundary) {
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
    const untilMs = Number(activeTicket.agentTypingUntilMs || 0);
    if (untilMs <= 0) return null;

    const agentName = sanitizePublicAgentName(
      activeTicket.agentTypingName || activeTicket.assignedAgentName
    );
    if (!agentName) return null;

    const approvalSeq = Number(activeTicket.assignmentApprovalSeq || 0);
    const sentSeq = Number(activeTicket.greetingSentForSeq || 0);
    const expectedGreetingId = `greet_${activeTicket.id}_${approvalSeq}`;
    const alreadyGreeted =
      approvalSeq > 0 &&
      (sentSeq >= approvalSeq ||
        authMessages.some(
          (m) =>
            m.id === expectedGreetingId ||
            (Boolean(m.metadata?.isAssignmentGreeting) &&
              Number(m.metadata?.approvalSeq) === approvalSeq)
        ));

    const isInitialGreeting =
      activeTicket.status === 'assigned' &&
      activeTicket.handlingMode === 'human' &&
      approvalSeq > 0 &&
      !alreadyGreeted;

    const expiryBoundary = isInitialGreeting ? untilMs + 1500 : untilMs;
    if (typingClockNow < expiryBoundary) {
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
    const isDeleted = isTicketDeleted(activeTicket);
    const isResolved =
      isDeleted || activeTicket.status === 'resolved' || activeTicket.status === 'closed';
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
    const cleanAssignedName = sanitizePublicAgentName(activeTicket.assignedAgentName);
    const hasAssignedAgentIdentity =
      !isDeleted &&
      Boolean(
        activeTicket.assignedAgentUid ||
          activeTicket.assignedAgentId ||
          cleanAssignedName ||
          activeTicket.assignedAgentPhotoUrl
      );

    const matchedAgentProfile = hasAssignedAgentIdentity
      ? supportAgents.find(
          (a) =>
            (activeTicket.assignedAgentId && a.id === activeTicket.assignedAgentId) ||
            (cleanAssignedName &&
              a.displayName.trim().toLowerCase() === cleanAssignedName.toLowerCase())
        )
      : undefined;

    const resolvedAgentName =
      sanitizePublicAgentName(matchedAgentProfile?.displayName) || cleanAssignedName;
    const resolvedPhotoUrl = hasAssignedAgentIdentity
      ? resolveAgentPhotoSrc(matchedAgentProfile, activeTicket.assignedAgentPhotoUrl)
      : undefined;

    return {
      isQueued,
      isAssigned,
      position: isQueued && idx >= 0 ? idx + 1 : isQueued && waiting.length > 0 ? waiting.length : null,
      totalQueued: waiting.length,
      assignedAgentId: matchedAgentProfile?.id || activeTicket.assignedAgentId,
      assignedAgentName: resolvedAgentName,
      assignedAgentPhotoUrl: resolvedPhotoUrl,
      assignedAgentRole: hasAssignedAgentIdentity ? matchedAgentProfile?.roleTitle : undefined,
    };
  }, [activeTicket, queueEntries, isAuthenticatedUser, guestIsQueued, supportAgents]);

  // Strictly lock chat input from moment handover begins until an authorized live agent accepts the ticket
  const isWaitingForAgent = useMemo(() => {
    if (isHandoverConnecting) return true;
    if (!isAuthenticatedUser) return guestIsQueued;
    if (!activeTicket) return false;
    const isResolved =
      isTicketDeleted(activeTicket) ||
      activeTicket.status === 'resolved' ||
      activeTicket.status === 'closed';
    if (isResolved) return false;
    return !queueStatus.isAssigned && queueStatus.isQueued;
  }, [isHandoverConnecting, isAuthenticatedUser, guestIsQueued, activeTicket, queueStatus]);

  const unreadAgentCount = useMemo(
    () => ticketHistory.filter((t) => !isTicketDeleted(t) && Boolean(t.unreadForUser)).length,
    [ticketHistory]
  );

  const effectiveActiveKbEntries = useMemo<SupportKnowledgeEntry[]>(() => {
    return reconcileKnowledgeBaseEntries(kbEntries, kbSeeded === true);
  }, [kbEntries, kbSeeded]);

  // Rule-based deterministic Firestore knowledge base lookup with multi-turn context (NO external AI / Gemini)
  const resolveAutomatedSupportReply = useCallback(
    async (userText: string, sessionKey?: string, isAssignedAgent = false) => {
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
        plans,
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

      effectiveEntries = reconcileKnowledgeBaseEntries(effectiveEntries, effectiveSeeded);

      const historyMsgs = latestMessagesRef.current || [];
      let lastAiMsg: SupportChatMessage | undefined;
      for (let i = historyMsgs.length - 1; i >= 0; i--) {
        if (historyMsgs[i].senderType === 'ai') {
          lastAiMsg = historyMsgs[i];
          break;
        }
      }
      const recentUserMessages = historyMsgs
        .filter((m) => m.senderType === 'user')
        .slice(-4)
        .map((m) => m.text);

      const memKey = sessionKey || activeTicket?.id || guestSessionIdRef.current;
      const fallbackMemCtx = lastMatchedContextRef.current[memKey];

      const answeredEntryIds = Array.from(
        new Set([
          ...historyMsgs
            .filter((m) => m.senderType === 'ai' && m.metadata?.kbEntryId)
            .map((m) => String(m.metadata!.kbEntryId)),
          ...(fallbackMemCtx?.answeredEntryIds || []),
        ])
      ).filter(Boolean);

      const askedAndAnsweredQuestions = Array.from(
        new Set([
          ...historyMsgs
            .filter((m) => m.senderType === 'user' && m.text)
            .map((m) => m.text.trim()),
          ...historyMsgs
            .filter((m) => m.senderType === 'ai' && m.metadata?.matchedTitle)
            .map((m) => String(m.metadata!.matchedTitle).trim()),
          ...(fallbackMemCtx?.askedAndAnsweredQuestions || []),
          ...(fallbackMemCtx?.recentUserMessages || []),
        ])
      ).filter(Boolean);

      const contextState: ConversationContextState = {
        lastEntryId:
          lastAiMsg?.metadata?.kbEntryId || fallbackMemCtx?.lastEntryId || null,
        lastTopicCategory:
          lastAiMsg?.topicCategory || fallbackMemCtx?.lastTopicCategory || undefined,
        lastEntryTitle:
          lastAiMsg?.metadata?.matchedTitle || fallbackMemCtx?.lastEntryTitle || undefined,
        recentUserMessages,
        answeredEntryIds,
        askedAndAnsweredQuestions,
      };

      const result = matchKnowledgeBaseQuestion(
        userText,
        effectiveEntries,
        safeContext,
        contextState,
        { isAssignedAgent }
      );

      if (result.matched && !result.unmatched && !result.requestHumanAgent) {
        lastMatchedContextRef.current[memKey] = {
          lastEntryId: result.entryId,
          lastTopicCategory: result.topicCategory,
          lastEntryTitle: result.entryTitle,
          recentUserMessages: [...recentUserMessages, userText].slice(-4),
          answeredEntryIds: Array.from(
            new Set([...answeredEntryIds, ...(result.entryId ? [result.entryId] : [])])
          ),
          askedAndAnsweredQuestions: Array.from(
            new Set([
              ...askedAndAnsweredQuestions,
              userText.trim(),
              ...(result.entryTitle ? [result.entryTitle.trim()] : []),
            ])
          ).filter(Boolean),
        };
      }

      return result;
    },
    [user, profile, plans, mode, kbEntries, kbSnapshotReady, kbSeeded, activeTicket?.id]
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
        profile?.country || profile?.countryName || profile?.countryCode || '';
      const chatId = generateSupportChatId();

      const ticketDoc = sanitizeFirestoreData<Record<string, any>>({
        chatId,
        userId: user.uid,
        publicId: profile?.public_id || profile?.publicId || '',
        name: fullName,
        username,
        email: profile?.email || user.email || '',
        phone: profile?.phone || '',
        country: country || 'Not Specified',
        subject: params.subject,
        message: validateSupportMessageText(params.initialMessage, 4000),
        category: params.category || 'general',
        source: params.source || 'chatbot',
        sessionId: ticketId,
        status,
        handlingMode,
        isGuest: false,
        isArchived: false,
        bankTransferRequest: Boolean(params.bankTransferRequest),
        paymentContext: params.paymentContext || null,
        lastMessage:
          params.systemNoticeText || params.welcomeAiText || params.initialMessage,
        lastSenderType: params.systemNoticeText
          ? 'system'
          : params.welcomeAiText
          ? 'ai'
          : 'user',
        lastCustomerActivityAtMs: nowMs,
        unreadForAdmin: status === 'queued' || Boolean(params.bankTransferRequest),
        unreadForUser: false,
        created_at: serverTimestamp(),
        updated_at: serverTimestamp(),
        queueEntryTime: status === 'queued' ? serverTimestamp() : undefined,
      });

      const currentlyOffline =
        typeof navigator !== 'undefined' && navigator.onLine === false;

      const parentTicketWrite = setDoc(doc(db, 'support_tickets', ticketId), ticketDoc);
      const childWritePromises: Promise<any>[] = [];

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
        childWritePromises.push(
          setDoc(doc(db, 'support_tickets', ticketId, 'messages', welcomeId), welcomeDoc)
        );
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
        childWritePromises.push(
          setDoc(doc(db, 'support_tickets', ticketId, 'messages', userMsgId), userMsgDoc)
        );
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
        childWritePromises.push(
          setDoc(doc(db, 'support_tickets', ticketId, 'messages', sysMsgId), sysMsgDoc)
        );
      }

      if (status === 'queued') {
        childWritePromises.push(
          setDoc(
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
          )
        );
      }

      if (currentlyOffline) {
        parentTicketWrite.catch((err) =>
          console.warn('Offline new ticket write queued notice:', err)
        );
        childWritePromises.forEach((p) => {
          p.catch((err) => console.warn('Offline new ticket child write queued notice:', err));
        });
      } else {
        // Ensure parent ticket exists in Firestore before message rules call get() on it
        await parentTicketWrite;
        if (childWritePromises.length > 0) {
          await Promise.all(childWritePromises);
        }
      }

      const optimisticTicket = {
        ...ticketDoc,
        id: ticketId,
        created_at: nowMs,
        updated_at: nowMs,
      } as SupportConversationTicket;
      setTicketHistory((prev) =>
        prev.some((t) => t.id === ticketId) ? prev : [optimisticTicket, ...prev]
      );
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
        messageType?: SupportMessageType;
        attachment?: SupportMessageAttachment;
        topicCategory?: string;
        metadata?: Record<string, any>;
        markUnreadForAdmin?: boolean;
        reopenIfResolved?: boolean;
        clearCustomerTyping?: boolean;
        clearVaTyping?: boolean;
      }
    ) => {
      if (!user?.uid) return;
      const nowMs = Date.now();
      const msgId = msg.idOverride || makeClientId('msg');
      const payload = buildSupportMessageDoc({
        ticketId,
        senderType: msg.senderType,
        senderName: msg.senderName,
        senderUid: msg.senderType === 'user' ? user.uid : undefined,
        messageType: msg.messageType,
        attachment: msg.attachment,
        text: msg.text,
        topicCategory: msg.topicCategory,
        metadata: msg.metadata,
        clientTimestamp: nowMs,
        createdAtSentinel: serverTimestamp(),
      });

      const msgWritePromise = setDoc(
        doc(db, 'support_tickets', ticketId, 'messages', msgId),
        payload
      );

      const ticketUpdate = sanitizeFirestoreData<Record<string, any>>({
        lastMessage: payload.text,
        lastSenderType: msg.senderType,
        updated_at: serverTimestamp(),
        hasAttachments: msg.attachment ? true : undefined,
        lastCustomerActivityAtMs: msg.senderType === 'user' ? nowMs : undefined,
        inactivityWarningSent: msg.senderType === 'user' ? false : undefined,
        inactivityWarningSentAtMs: msg.senderType === 'user' ? null : undefined,
        inactivityWarningSentForActivityMs: msg.senderType === 'user' ? null : undefined,
        unreadForAdmin:
          msg.markUnreadForAdmin !== undefined ? msg.markUnreadForAdmin : undefined,
        status: msg.reopenIfResolved ? 'reopened' : undefined,
        handlingMode: msg.reopenIfResolved ? 'ai' : undefined,
        resolutionPromptPending: msg.reopenIfResolved ? false : undefined,
        aiAssistantEnabled: msg.reopenIfResolved ? true : undefined,
        virtualAssistantPaused: msg.reopenIfResolved ? false : undefined,
        customerTypingUntilMs: msg.clearCustomerTyping ? 0 : undefined,
        vaTypingUntilMs: msg.clearVaTyping ? 0 : undefined,
      });

      const ticketWritePromise = updateDoc(doc(db, 'support_tickets', ticketId), ticketUpdate);

      // When offline, Firestore persistentLocalCache saves both writes locally and emits
      // onSnapshot immediately with hasPendingWrites: true; awaiting network ack would block UI.
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        msgWritePromise.catch((err) =>
          console.warn('Queued offline support message write warning:', err)
        );
        ticketWritePromise.catch(() => {});
        return;
      }

      await Promise.all([msgWritePromise, ticketWritePromise]);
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
            chatId: generateSupportChatId(),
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

  const cancelPendingVirtualAssistant = useCallback(
    (targetTicketId?: string) => {
      const pending = pendingVaTaskRef.current;
      if (pending && (!targetTicketId || pending.ticketId === targetTicketId)) {
        if (pending.timer) {
          clearTimeout(pending.timer);
        }
        pendingVaTaskRef.current = null;
        setVirtualAssistantTyping(null);
        if (
          user?.uid &&
          pending.ticketId &&
          pending.ticketId !== guestSessionIdRef.current &&
          (typeof navigator === 'undefined' || navigator.onLine !== false)
        ) {
          updateDoc(doc(db, 'support_tickets', pending.ticketId), {
            vaTypingUntilMs: 0,
          }).catch(() => {});
        }
      } else if (!targetTicketId) {
        setVirtualAssistantTyping(null);
      }
    },
    [user?.uid]
  );

  // Immediately cancel any pending delayed VA reply if admin pauses Virtual Assistant or ticket closes
  useEffect(() => {
    const pending = pendingVaTaskRef.current;
    if (!pending) return;
    const latestTicket = ticketHistory.find((t) => t.id === pending.ticketId);
    if (!latestTicket) return;
    if (!isConversationAiEnabled(latestTicket) || isTicketClosedOrExpired(latestTicket)) {
      cancelPendingVirtualAssistant(pending.ticketId);
    }
  }, [ticketHistory, cancelPendingVirtualAssistant]);

  // Real-time customer typing indicator emitter (throttled & auto-expiring)
  const notifyCustomerTyping = useCallback(
    (isTyping: boolean) => {
      if (!user?.uid) return;
      const ticket = activeTicket;
      if (!ticket || isTicketClosedOrExpired(ticket) || isWaitingForAgent) {
        if (!isTyping && customerTypingTimerRef.current) {
          clearTimeout(customerTypingTimerRef.current);
          customerTypingTimerRef.current = null;
        }
        return;
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return;
      }

      if (!isTyping) {
        if (customerTypingTimerRef.current) {
          clearTimeout(customerTypingTimerRef.current);
          customerTypingTimerRef.current = null;
        }
        if (lastCustomerTypingWriteMsRef.current > 0) {
          lastCustomerTypingWriteMsRef.current = 0;
          updateDoc(doc(db, 'support_tickets', ticket.id), {
            customerTypingUntilMs: 0,
          }).catch(() => {});
        }
        return;
      }

      const now = Date.now();
      lastCustomerTypingTicketIdRef.current = ticket.id;
      if (now - lastCustomerTypingWriteMsRef.current >= 1800) {
        lastCustomerTypingWriteMsRef.current = now;
        updateDoc(doc(db, 'support_tickets', ticket.id), {
          customerTypingUntilMs: now + 4500,
        }).catch(() => {});
      }

      if (customerTypingTimerRef.current) {
        clearTimeout(customerTypingTimerRef.current);
      }
      customerTypingTimerRef.current = setTimeout(() => {
        customerTypingTimerRef.current = null;
        lastCustomerTypingWriteMsRef.current = 0;
        updateDoc(doc(db, 'support_tickets', ticket.id), {
          customerTypingUntilMs: 0,
        }).catch(() => {});
      }, 2800);
    },
    [user?.uid, activeTicket, isWaitingForAgent]
  );

  // Clear typing signal when leaving chat or unmounting
  useEffect(() => {
    if (!isOpen && lastCustomerTypingTicketIdRef.current && user?.uid) {
      const tid = lastCustomerTypingTicketIdRef.current;
      lastCustomerTypingTicketIdRef.current = null;
      lastCustomerTypingWriteMsRef.current = 0;
      if (customerTypingTimerRef.current) {
        clearTimeout(customerTypingTimerRef.current);
        customerTypingTimerRef.current = null;
      }
      updateDoc(doc(db, 'support_tickets', tid), { customerTypingUntilMs: 0 }).catch(() => {});
    }
  }, [isOpen, user?.uid]);

  useEffect(() => {
    return () => {
      if (customerTypingTimerRef.current) {
        clearTimeout(customerTypingTimerRef.current);
      }
      if (pendingVaTaskRef.current?.timer) {
        clearTimeout(pendingVaTaskRef.current.timer);
      }
    };
  }, []);

  const fetchFreshTicketControl = useCallback(
    async (ticketId: string): Promise<SupportConversationTicket | undefined> => {
      const cached = latestTicketsByIdRef.current.get(ticketId);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return cached;
      }
      try {
        const snap = await getDocFromServer(doc(db, 'support_tickets', ticketId));
        if (!snap.exists()) return cached;
        return {
          ...(snap.data() as any),
          id: snap.id,
        } as SupportConversationTicket;
      } catch {
        return cached;
      }
    },
    []
  );

  // Immediate Virtual Assistant knowledge base response (cancels cleanly if disabled/paused or superseded)
  const scheduleAuthenticatedVirtualAssistantReply = useCallback(
    async (ticketId: string, customerText: string) => {
      const latestBefore = latestTicketsByIdRef.current.get(ticketId);
      if (!isConversationAiEnabled(latestBefore) || isTicketClosedOrExpired(latestBefore)) {
        return;
      }

      const freshBefore = await fetchFreshTicketControl(ticketId);
      if (!isConversationAiEnabled(freshBefore) || isTicketClosedOrExpired(freshBefore)) {
        return;
      }

      const isAlreadyAssigned = Boolean(
        freshBefore?.status === 'assigned' &&
          freshBefore?.handlingMode === 'human' &&
          freshBefore?.assignedAgentUid
      );

      if (!isAlreadyAssigned && detectHumanAgentIntent(customerText)) {
        const existingOtherLive = findExistingLiveSupportTicket(ticketId);
        if (existingOtherLive) {
          isDraftNewChatRef.current = false;
          manualHistorySelectionRef.current = existingOtherLive.id;
          setActiveTicketId(existingOtherLive.id);
          return;
        }
        await performAuthenticatedHandover(ticketId, 'live_support');
        return;
      }

      const mySeq = ++vaSeqCounterRef.current;
      cancelPendingVirtualAssistant();
      const vaDisplayName =
        sanitizePublicAgentName(freshBefore?.assignedAgentName || latestBefore?.assignedAgentName) ||
        'CGA AI Support';

      setVirtualAssistantTyping({ ticketId, displayName: vaDisplayName });

      try {
        const match = await resolveAutomatedSupportReply(customerText, ticketId, isAlreadyAssigned);

        const latestAfterLookup = latestTicketsByIdRef.current.get(ticketId);
        if (
          vaSeqCounterRef.current !== mySeq ||
          !isConversationAiEnabled(latestAfterLookup) ||
          isTicketClosedOrExpired(latestAfterLookup)
        ) {
          return;
        }

        if (!isAlreadyAssigned && match.requestHumanAgent) {
          const existingOtherLive = findExistingLiveSupportTicket(ticketId);
          if (existingOtherLive) {
            isDraftNewChatRef.current = false;
            manualHistorySelectionRef.current = existingOtherLive.id;
            setActiveTicketId(existingOtherLive.id);
            return;
          }
          await performAuthenticatedHandover(ticketId, match.topicCategory || 'live_support');
          return;
        }

        const freshTicket = await fetchFreshTicketControl(ticketId);
        if (
          vaSeqCounterRef.current !== mySeq ||
          !isConversationAiEnabled(freshTicket) ||
          isTicketClosedOrExpired(freshTicket)
        ) {
          return;
        }

        const replyText = validateSupportMessageText(
          match.text ||
            (isAlreadyAssigned ? ASSIGNED_UNMATCHED_FALLBACK_MESSAGE : UNMATCHED_FALLBACK_MESSAGE)
        );
        const commitDisplayName =
          sanitizePublicAgentName(freshTicket?.assignedAgentName) || vaDisplayName;

        await appendAuthenticatedMessage(ticketId, {
          idOverride: makeClientId('va'),
          senderType: 'ai',
          senderName: commitDisplayName,
          text: replyText,
          topicCategory: match.topicCategory,
          metadata: match.unmatched
            ? {
                isUnmatchedFallback: true,
                showAllFaqs: Boolean(match.showAllFaqs) || isAlreadyAssigned || undefined,
                suggestedFollowUps: match.suggestedFollowUps,
              }
            : {
                kbEntryId: match.entryId || undefined,
                matchedTitle: match.entryTitle || undefined,
                suggestedFollowUps: match.suggestedFollowUps,
                isCalculation: match.isCalculation || undefined,
              },
          markUnreadForAdmin: false,
          clearVaTyping: true,
        });

        if (match.unmatched) {
          void recordUnansweredQuestion(customerText, ticketId);
        }
      } catch (err: any) {
        if (err?.code === 'permission-denied') {
          return;
        }
        console.warn('Virtual assistant reply write notice:', err);
      } finally {
        if (vaSeqCounterRef.current === mySeq) {
          setVirtualAssistantTyping((prev) =>
            prev?.ticketId === ticketId ? null : prev
          );
        }
        if (typeof navigator === 'undefined' || navigator.onLine !== false) {
          updateDoc(doc(db, 'support_tickets', ticketId), { vaTypingUntilMs: 0 }).catch(() => {});
        }
      }
    },
    [
      fetchFreshTicketControl,
      cancelPendingVirtualAssistant,
      performAuthenticatedHandover,
      findExistingLiveSupportTicket,
      resolveAutomatedSupportReply,
      appendAuthenticatedMessage,
      recordUnansweredQuestion,
    ]
  );

  // When internet reconnects, process VA evaluation for customer messages queued while offline (only if AI ASSISTANT is ON)
  useEffect(() => {
    if (!isOnline || !user?.uid || offlinePendingVaRef.current.length === 0) return;
    const queuedItems = [...offlinePendingVaRef.current];
    offlinePendingVaRef.current = [];
    const latestItem = queuedItems[queuedItems.length - 1];
    if (latestItem) {
      const freshTicket = latestTicketsByIdRef.current.get(latestItem.ticketId);
      if (isConversationAiEnabled(freshTicket) && !isTicketClosedOrExpired(freshTicket)) {
        void scheduleAuthenticatedVirtualAssistantReply(latestItem.ticketId, latestItem.text);
      }
    }
  }, [isOnline, user?.uid, scheduleAuthenticatedVirtualAssistantReply]);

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
      notifyCustomerTyping(false);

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
          cancelPendingVirtualAssistant();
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
          const match = await resolveAutomatedSupportReply(text, sid, false);
          if (match.requestHumanAgent) {
            cancelPendingVirtualAssistant();
            setGuestAwaitingContactInfo(true);
            setGuestMessages((prev) => [
              ...prev,
              {
                id: makeClientId('gai'),
                ticketId: sid,
                senderType: 'ai',
                senderName: 'CGA AI Support',
                text: 'Please share your Full Name and Email Address here in the chat (for example: Jane Doe, jane@example.com) so our team can connect you to our live support queue.',
                topicCategory: 'live_support',
                clientTimestamp: Date.now(),
              },
            ]);
            inFlightSendRef.current = false;
            return;
          }

          const replyText = validateSupportMessageText(match.text || UNMATCHED_FALLBACK_MESSAGE);
          const mySeq = ++vaSeqCounterRef.current;
          cancelPendingVirtualAssistant();
          setVirtualAssistantTyping(null);

          setGuestMessages((prev) => [
            ...prev,
            {
              id: makeClientId('gai'),
              ticketId: sid,
              senderType: 'ai',
              senderName: 'CGA AI Support',
              text: replyText,
              topicCategory: match.topicCategory,
              metadata: match.unmatched
                ? {
                    isUnmatchedFallback: true,
                    suggestedFollowUps: match.suggestedFollowUps,
                  }
                : {
                    kbEntryId: match.entryId || undefined,
                    matchedTitle: match.entryTitle || undefined,
                    suggestedFollowUps: match.suggestedFollowUps,
                    isCalculation: match.isCalculation || undefined,
                  },
              clientTimestamp: Date.now(),
            },
          ]);
          if (match.unmatched) {
            void recordUnansweredQuestion(text);
          }
        } catch (err: any) {
          setChatError(err?.message || 'Unable to process your support question right now.');
          setFailedRetryMessage(text);
          failedRetryMetaRef.current = { ticketId: null, skipUserEcho: true };
        } finally {
          setVirtualAssistantTyping(null);
          inFlightSendRef.current = false;
        }
        return;
      }

      // --- AUTHENTICATED USER FLOW ---
      const currentlyOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
      setIsSending(!currentlyOffline);
      let resolvedTicketId = options?.targetTicketIdOverride ?? activeTicket?.id ?? null;
      let userMessageSaved = Boolean(options?.skipUserEcho && resolvedTicketId);

      try {
        const targetTicket = resolvedTicketId
          ? ticketHistory.find((t) => t.id === resolvedTicketId) || activeTicket
          : activeTicket;

        if (!targetTicket && !resolvedTicketId) {
          if (detectHumanAgentIntent(text)) {
            const existingLiveTicket = findExistingLiveSupportTicket();
            if (existingLiveTicket) {
              isDraftNewChatRef.current = false;
              manualHistorySelectionRef.current = existingLiveTicket.id;
              setActiveTicketId(existingLiveTicket.id);
              if (
                existingLiveTicket.status === 'assigned' &&
                existingLiveTicket.handlingMode === 'human' &&
                existingLiveTicket.assignedAgentUid
              ) {
                const senderName =
                  profile?.name || user.displayName || profile?.username || 'Customer';
                await appendAuthenticatedMessage(existingLiveTicket.id, {
                  senderType: 'user',
                  senderName,
                  text,
                  markUnreadForAdmin: true,
                  clearCustomerTyping: true,
                });
              }
              setIsSending(false);
              return;
            }
          }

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
          inFlightSendRef.current = false;

          if (currentlyOffline) {
            offlinePendingVaRef.current.push({ ticketId: newId, text, msgId: newId });
            return;
          }

          void scheduleAuthenticatedVirtualAssistantReply(newId, text);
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

        const deterministicUserMsgId = makeClientId('msg');
        if (!options?.skipUserEcho) {
          const senderName =
            profile?.name || user.displayName || profile?.username || 'Customer';

          await appendAuthenticatedMessage(ticketIdToUse, {
            idOverride: deterministicUserMsgId,
            senderType: 'user',
            senderName,
            text,
            markUnreadForAdmin: true,
            reopenIfResolved: isResolved,
            clearCustomerTyping: true,
          });
          userMessageSaved = true;
        }

        setIsSending(false);
        inFlightSendRef.current = false;

        if (currentlyOffline) {
          offlinePendingVaRef.current.push({
            ticketId: ticketIdToUse,
            text,
            msgId: deterministicUserMsgId,
          });
          return;
        }

        // AI Assistant Coexistence:
        // Even when a human agent is assigned, AI Assistant continues responding
        // UNLESS AI ASSISTANT has been toggled OFF on this conversation.
        if (!isResolved && !isConversationAiEnabled(targetTicket)) {
          return;
        }

        void scheduleAuthenticatedVirtualAssistantReply(ticketIdToUse, text);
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
      notifyCustomerTyping,
      cancelPendingVirtualAssistant,
      resolveAutomatedSupportReply,
      recordUnansweredQuestion,
      createAuthenticatedTicket,
      appendAuthenticatedMessage,
      findExistingLiveSupportTicket,
      queueGuestTicketInChat,
      scheduleAuthenticatedVirtualAssistantReply,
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

      const existingLiveTicket = findExistingLiveSupportTicket();
      if (existingLiveTicket) {
        isDraftNewChatRef.current = false;
        manualHistorySelectionRef.current = existingLiveTicket.id;
        setActiveTicketId(existingLiveTicket.id);
        if (
          existingLiveTicket.status === 'assigned' &&
          existingLiveTicket.handlingMode === 'human' &&
          reasonNote?.trim()
        ) {
          await appendAuthenticatedMessage(existingLiveTicket.id, {
            senderType: 'user',
            senderName: profile?.name || user.displayName || 'Customer',
            text: reasonNote.trim(),
            markUnreadForAdmin: true,
          }).catch(() => {});
        }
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
      findExistingLiveSupportTicket,
      createAuthenticatedTicket,
      appendAuthenticatedMessage,
      performAuthenticatedHandover,
    ]
  );

  const sendImageAttachment = useCallback(
    async (file: File, caption?: string): Promise<boolean> => {
      if (isUploadingImage || isSending || isWaitingForAgent) return false;
      if (!user?.uid) {
        setChatError(
          'Please sign in to your CGA account to upload payment receipts or file attachments.'
        );
        return false;
      }
      if (activeTicket && isTicketClosedOrExpired(activeTicket)) {
        setChatError('This support conversation is closed. Start a new conversation to upload attachments.');
        return false;
      }

      setChatError(null);
      setIsUploadingImage(true);
      setUploadProgress(5);

      let preparedPreviewUrl: string | null = null;
      try {
        const prepared = await prepareSupportAttachmentFile(file);
        preparedPreviewUrl = prepared.previewUrl;
        setUploadProgress(15);

        let targetTicketId = activeTicket?.id || null;
        if (!targetTicketId) {
          isDraftNewChatRef.current = false;
          targetTicketId = await createAuthenticatedTicket({
            subject:
              prepared.messageType === 'image'
                ? 'Customer Support Image Attachment'
                : 'Customer Support Document Attachment',
            initialMessage:
              caption?.trim() ||
              (prepared.messageType === 'image'
                ? `Shared image attachment: ${prepared.fileName}`
                : `Shared document attachment: ${prepared.fileName}`),
            category: 'general',
            source: 'chatbot',
            handlingMode: 'ai',
            status: 'open',
          });
        }

        const msgId = makeClientId(prepared.messageType === 'image' ? 'img' : 'doc');
        const attachment = await uploadSupportAttachmentToStorage({
          ticketId: targetTicketId,
          messageId: msgId,
          senderId: user.uid,
          senderRole: 'user',
          prepared,
          onProgress: (pct) => setUploadProgress(Math.max(15, pct)),
        });

        const senderName =
          profile?.name || user.displayName || profile?.username || 'Customer';
        const cleanCaption =
          caption?.trim() ||
          (prepared.messageType === 'image'
            ? `Sent image attachment: ${attachment.fileName}`
            : `Sent document attachment: ${attachment.fileName}`);

        await appendAuthenticatedMessage(targetTicketId, {
          idOverride: msgId,
          senderType: 'user',
          senderName,
          text: cleanCaption,
          messageType: prepared.messageType,
          attachment,
          metadata: {
            hasAttachment: true,
            attachmentMimeType: attachment.mimeType,
          },
          markUnreadForAdmin: true,
          reopenIfResolved: activeTicket?.status === 'resolved',
          clearCustomerTyping: true,
        });

        setUploadProgress(100);
        return true;
      } catch (err: any) {
        setChatError(
          err?.message || 'Failed to upload your attachment. Please try again.'
        );
        return false;
      } finally {
        if (preparedPreviewUrl) {
          try {
            URL.revokeObjectURL(preparedPreviewUrl);
          } catch {}
        }
        setIsUploadingImage(false);
        setUploadProgress(null);
      }
    },
    [
      isUploadingImage,
      isSending,
      isWaitingForAgent,
      user,
      profile,
      activeTicket,
      createAuthenticatedTicket,
      appendAuthenticatedMessage,
    ]
  );

  const respondToResolutionPrompt = useCallback(
    async (needsMoreAssistance: boolean) => {
      if (!user?.uid || !activeTicket) return;
      if (isSending) return;

      setChatError(null);
      setIsSending(true);
      const senderName =
        profile?.name || user.displayName || profile?.username || 'Customer';

      try {
        if (needsMoreAssistance) {
          const restoredStatus: SupportTicketStatus = activeTicket.assignedAgentUid
            ? 'assigned'
            : 'reopened';
          const restoredMode: SupportHandlingMode = activeTicket.assignedAgentUid
            ? 'human'
            : 'ai';

          const nowMs = Date.now();
          await appendAuthenticatedMessage(activeTicket.id, {
            senderType: 'user',
            senderName,
            text: 'YES, I NEED MORE ASSISTANCE.',
            metadata: { action: 'resolution_prompt_yes' },
            markUnreadForAdmin: true,
            clearCustomerTyping: true,
          });

          await updateDoc(doc(db, 'support_tickets', activeTicket.id), {
            status: restoredStatus,
            handlingMode: restoredMode,
            resolutionPromptPending: false,
            resolvedAt: null,
            resolvedAtMs: null,
            closeAfterMs: null,
            unreadForAdmin: true,
            lastCustomerActivityAtMs: nowMs,
            inactivityWarningSentAtMs: null,
            inactivityWarningSentForActivityMs: null,
            updated_at: serverTimestamp(),
          });

          await appendAuthenticatedMessage(activeTicket.id, {
            senderType: 'system',
            senderName: 'CGA Support',
            text: 'Your conversation remains active. Please let us know what additional assistance you need.',
            metadata: { action: 'conversation_continued' },
            markUnreadForAdmin: false,
          });
        } else {
          const finalText =
            'Thank you for contacting CGA Trades Support. Your conversation has been resolved. We appreciate your time.';
          const nowMs = Date.now();
          const userMsgId = makeClientId('msg');
          const sysMsgId = makeClientId('res');

          const userMsgDoc: SupportChatMessage = {
            id: userMsgId,
            ticketId: activeTicket.id,
            senderType: 'user',
            senderName,
            senderUid: user.uid,
            messageType: 'text',
            text: 'NO, THANK YOU.',
            clientTimestamp: nowMs,
          };
          const sysMsgDoc: SupportChatMessage = {
            id: sysMsgId,
            ticketId: activeTicket.id,
            senderType: 'system',
            senderName: 'CGA Support Desk',
            messageType: 'text',
            text: finalText,
            metadata: { action: 'customer_confirmed_resolved' },
            clientTimestamp: nowMs + 1,
          };

          setArchivedClosureView({
            ticket: {
              ...activeTicket,
              status: 'archived',
              isArchived: true,
              resolutionPromptPending: false,
              resolutionReason: 'customer_confirmed_resolved',
            },
            messages: [...authMessages, userMsgDoc, sysMsgDoc],
          });

          await setDoc(
            doc(db, 'support_tickets', activeTicket.id, 'messages', userMsgId),
            buildSupportMessageDoc({
              ticketId: activeTicket.id,
              senderType: 'user',
              senderName,
              senderUid: user.uid,
              text: 'NO, THANK YOU.',
              metadata: { action: 'resolution_prompt_no' },
              clientTimestamp: nowMs,
              createdAtSentinel: serverTimestamp(),
            })
          );

          await setDoc(
            doc(db, 'support_tickets', activeTicket.id, 'messages', sysMsgId),
            buildSupportMessageDoc({
              ticketId: activeTicket.id,
              senderType: 'system',
              senderName: 'CGA Support Desk',
              text: finalText,
              metadata: { action: 'customer_confirmed_resolved' },
              clientTimestamp: nowMs + 1,
              createdAtSentinel: serverTimestamp(),
            })
          );

          // Detach active messages listener before marking ticket archived so Firestore rules do not emit permission-denied
          if (messagesUnsubRef.current) {
            messagesUnsubRef.current();
            messagesUnsubRef.current = null;
          }
          try {
            localStorage.removeItem(`cga_active_chat_ticket_${user.uid}`);
          } catch {}
          setActiveTicketId(null);

          await updateDoc(doc(db, 'support_tickets', activeTicket.id), {
            status: 'archived',
            isArchived: true,
            resolutionPromptPending: false,
            resolutionReason: 'customer_confirmed_resolved',
            archivedAt: serverTimestamp(),
            archivedAtMs: nowMs,
            archivedByRole: 'customer',
            archivedByName: senderName,
            lastMessage: finalText,
            lastSenderType: 'system',
            unreadForUser: false,
            updated_at: serverTimestamp(),
          });
        }
      } catch (err: any) {
        setArchivedClosureView(null);
        setChatError(
          err?.message || 'Unable to update conversation resolution status. Please try again.'
        );
      } finally {
        setIsSending(false);
      }
    },
    [user, profile, activeTicket, isSending, authMessages, appendAuthenticatedMessage]
  );

  const openBankTransferSupport = useCallback(
    async (input: BankTransferSupportInput) => {
      if (location.pathname !== '/support-chat') {
        navigate('/support-chat');
      }
      setArchivedClosureView(null);

      const fullName =
        profile?.name || user?.displayName || profile?.username || 'CGA Investor';
      const username = profile?.username || '';
      const email = profile?.email || user?.email || '';
      const phone = profile?.phone || 'Not provided';
      const country =
        profile?.country || profile?.countryName || profile?.countryCode || '';

      const resolvedPlanName =
        input.flowType === 'invest'
          ? resolveInvestmentPlanByAmount(input.amountUsd, input.planName)
          : input.planName || 'Account Funding';

      const paymentContext: BankTransferPaymentContext = {
        fullName,
        username: username || 'Not Assigned',
        email,
        phone,
        country: country || 'Not Specified',
        planName: resolvedPlanName,
        amountUsd: Number(input.amountUsd) || 0,
        currency: input.currency || 'USD',
        transactionReference: input.transactionReference || '',
        flowType: input.flowType,
      };

      const initialMessage = buildBankTransferRequestMessage(paymentContext.amountUsd, {
        profile,
        user,
        planName: paymentContext.planName,
        flowType: input.flowType,
        fullName,
        username,
        publicUserId: profile?.public_id || profile?.publicId || '',
        country,
      });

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
            text: 'Certainly! Please share your Full Name and Email Address here in the chat so we can queue your investment account request.',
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
        const confirmationText =
          input.flowType === 'invest'
            ? `INVESTMENT ACCOUNT REQUEST received for $${paymentContext.amountUsd.toLocaleString()} (${paymentContext.planName} Plan). Your request has been placed directly in the live CGA Support queue. A support agent will reply shortly with official bank transfer details. Submitting this request or uploading a payment receipt does not automatically activate an investment — once payment is completed, upload your receipt here or submit your Transaction ID for verification.`
            : `ACCOUNT FUNDING REQUEST received for $${paymentContext.amountUsd.toLocaleString()} (${paymentContext.planName}). Your request has been placed directly in the live CGA Support queue. A support agent will reply shortly with official bank transfer details. Once payment is completed, upload your receipt here or submit your Transaction ID for verification.`;

        await createAuthenticatedTicket({
          subject: input.flowType === 'invest' ? 'INVESTMENT ACCOUNT REQUEST' : 'ACCOUNT FUNDING REQUEST',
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
    setArchivedClosureView(null);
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
      setArchivedClosureView(null);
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
          resolutionPromptPending: false,
          resolvedAt: null,
          resolvedAtMs: null,
          closeAfterMs: null,
          lastCustomerActivityAtMs: Date.now(),
          inactivityWarningSentAtMs: null,
          inactivityWarningSentForActivityMs: null,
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
  }, []);

  const isSessionHandled = useCallback((uid?: string | null): boolean => {
    if (!uid) return false;
    return sessionHandledUidsRef.current.has(uid);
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

  const dismissHomeIntroPopup = useCallback(() => {
    setShowHomeIntroPopup(false);
    const key = user?.uid || 'guest';
    sessionHandledUidsRef.current.add(key);
  }, [user?.uid]);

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
  const isHomepagePopupPath =
    location.pathname === '/home' ||
    location.pathname === '/' ||
    location.pathname === '/welcome';
  const isEligibleAutoOpenRoute = !isExcludedAutoOpenPath(location.pathname);
  const isEligibleForAutoOpen =
    isHomepagePopupPath &&
    !isOpen &&
    !isCipher &&
    (!user?.uid || isActiveAuthenticatedAccount);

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

  const popupSessionKey = user?.uid || 'guest';

  const latestAutoOpenStateRef = useRef({
    user,
    profile,
    isOpen,
    isEligibleForAutoOpen,
    isFirstTimeNewOnboardingUser,
    isEligibleAutoOpenRoute,
  });
  latestAutoOpenStateRef.current = {
    user,
    profile,
    isOpen,
    isEligibleForAutoOpen,
    isFirstTimeNewOnboardingUser,
    isEligibleAutoOpenRoute,
  };

  // Clear session state cleanly on sign-out so subsequent login gets a fresh session pop-up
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
    setShowHomeIntroPopup(false);
    setShowOnboardingWelcomeBanner(false);
    setIsClosing(false);
  }, [user?.uid]);

  // If user opens chatbot manually or lands on /support-chat, cancel any pending auto-open timer
  useEffect(() => {
    if (isOpen) {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
        activeAutoOpenUidRef.current = null;
      }
      setShowHomeIntroPopup(false);
      markSessionHandled(popupSessionKey);
    }
  }, [isOpen, popupSessionKey, markSessionHandled]);

  // Schedule non-obstructive automatic chatbot intro pop-up ~3.5 seconds after homepage loads, once per session
  useEffect(() => {
    if (!isEligibleForAutoOpen) {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
        activeAutoOpenUidRef.current = null;
      }
      if (!isHomepagePopupPath) {
        setShowHomeIntroPopup(false);
      }
      return;
    }

    if (isSessionHandled(popupSessionKey)) {
      return;
    }

    if (autoOpenTimerRef.current && activeAutoOpenUidRef.current === popupSessionKey) {
      return;
    }

    const delayMs = 3500;
    activeAutoOpenUidRef.current = popupSessionKey;

    autoOpenTimerRef.current = setTimeout(() => {
      autoOpenTimerRef.current = null;
      activeAutoOpenUidRef.current = null;

      const snapshot = latestAutoOpenStateRef.current;
      if (
        !snapshot.isEligibleForAutoOpen ||
        snapshot.isOpen ||
        isSessionHandled(popupSessionKey)
      ) {
        return;
      }

      markSessionHandled(popupSessionKey);

      if (snapshot.isFirstTimeNewOnboardingUser && snapshot.user) {
        void markWelcomeOnboardingCompleted(snapshot.user, snapshot.profile);
      }

      setShowHomeIntroPopup(true);
    }, delayMs);

    return () => {
      if (autoOpenTimerRef.current) {
        clearTimeout(autoOpenTimerRef.current);
        autoOpenTimerRef.current = null;
        activeAutoOpenUidRef.current = null;
      }
    };
  }, [
    popupSessionKey,
    isHomepagePopupPath,
    isEligibleForAutoOpen,
    isSessionHandled,
    markSessionHandled,
    markWelcomeOnboardingCompleted,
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
    checkAndApplyHourExpiryOnReturn(user?.uid, true);
    setShowHomeIntroPopup(false);
    markSessionHandled(popupSessionKey);
    if (user?.uid) {
      markSessionHandled(user.uid);
    }
    setIsClosing(false);
    if (location.pathname !== '/support-chat') {
      navigate('/support-chat');
    }
  }, [
    location.pathname,
    navigate,
    user?.uid,
    popupSessionKey,
    markSessionHandled,
    checkAndApplyHourExpiryOnReturn,
  ]);

  const closeChat = useCallback(() => {
    if (location.pathname !== '/support-chat' || isClosing) return;
    recordChatbotLeaveTimestamp(true);
    if (autoOpenTimerRef.current) {
      clearTimeout(autoOpenTimerRef.current);
      autoOpenTimerRef.current = null;
      activeAutoOpenUidRef.current = null;
    }
    markSessionHandled(popupSessionKey);
    if (user?.uid) {
      markSessionHandled(user.uid);
    }
    setShowHomeIntroPopup(false);
    setShowOnboardingWelcomeBanner(false);
    setArchivedClosureView(null);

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
  }, [
    location.pathname,
    isClosing,
    navigate,
    user?.uid,
    popupSessionKey,
    markSessionHandled,
    recordChatbotLeaveTimestamp,
  ]);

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

  const isSelectedTicketDeleted = isTicketDeleted(
    archivedClosureView ? archivedClosureView.ticket : activeTicket
  );

  const messages = isSelectedTicketDeleted
    ? []
    : archivedClosureView
    ? archivedClosureView.messages
    : isAuthenticatedUser
    ? authMessages
    : guestMessages;

  const value: ChatbotContextValue = {
    isOpen,
    isClosing,
    showHomeIntroPopup,
    dismissHomeIntroPopup,
    showOnboardingWelcomeBanner,
    dismissOnboardingWelcomeBanner,
    isLoading,
    isAiTyping: Boolean(virtualAssistantTyping),
    isSending,
    isUploadingImage,
    uploadProgress,
    isWaitingForAgent,
    isOnline,
    isAuthenticatedUser,
    activeTicket: archivedClosureView ? archivedClosureView.ticket : activeTicket,
    archivedClosureView,
    ticketHistory,
    messages,
    streamingMessage: null,
    assignedAgentTyping,
    virtualAssistantTyping,
    queueStatus,
    supportAgents,
    activeKbEntries: effectiveActiveKbEntries,
    unreadAgentCount,
    welcomeQuestions,
    welcomeQuestionsLoaded,
    welcomeSessionNonce,
    chatError,
    failedRetryMessage,
    clearChatError,
    notifyCustomerTyping,
    openChat,
    closeChat,
    toggleChat,
    sendMessage,
    sendImageAttachment,
    respondToResolutionPrompt,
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
