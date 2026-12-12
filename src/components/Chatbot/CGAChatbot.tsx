import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Send,
  Headset,
  User,
  History,
  Plus,
  Building2,
  RotateCcw,
  Loader2,
  ChevronLeft,
  AlertCircle,
  RefreshCw,
  Lock,
  WifiOff,
  Sparkles,
  Image as ImageIcon,
  Camera,
  Paperclip,
  X,
  CheckCircle2,
  ZoomIn,
  Copy,
  Check,
  FileText,
  Download,
} from 'lucide-react';
import {
  useChatbot,
  SupportChatMessage,
  isTicketClosedOrExpired,
  isTicketDeleted,
  buildCombinedQueueNotificationText,
} from '../../contexts/ChatbotContext';
import {
  formatAttachmentByteSize,
  isImageMimeType,
  validateSupportAttachmentFile,
} from '../../services/supportImageService';
import { useTheme } from '../../contexts/ThemeContext';
import {
  ASSIGNED_UNMATCHED_FALLBACK_MESSAGE,
  AUTHORITATIVE_ALL_FAQ_QUESTIONS,
  resolveAgentPhotoSrc,
  UNMATCHED_FALLBACK_MESSAGE,
} from '../../data/supportKnowledgeDefaults';
import {
  computeSuggestedFollowUps,
  detectHumanAgentIntent,
  filterFollowUpCandidates,
  getMoreTopicFollowUps,
  isKnowledgeEntryPubliclyActive,
  matchKnowledgeBaseQuestion,
} from '../../services/supportKbMatcher';
import { formatSupportChatId } from '../../utils/supportChatId';
import { cn } from '../../lib/utils';

const CGA_LOGO_LIGHT_URL = 'https://i.imgur.com/nRbbYnS.png';
const CGA_LOGO_DARK_URL = 'https://i.imgur.com/nRbbYnS.png';

const WELCOME_TITLE = 'CGA AI Support';
const WELCOME_FULL_TEXT =
  'Welcome to CGA Trades! Ask any question, we are here to assist and guide you properly.\n\nHow can we help you today?';

type WelcomeStage = 'idle' | 'waiting' | 'typing' | 'ready';

function getAgentInitials(name?: string): string {
  const clean = String(name || 'Support Agent').trim();
  if (!clean) return 'SA';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function ChatbotIdentityAvatar({
  isDark,
  isOnline,
  isAssigned,
  agentName,
  agentPhotoUrl,
  size = 'header',
}: {
  isDark: boolean;
  isOnline?: boolean;
  isAssigned?: boolean;
  agentName?: string;
  agentPhotoUrl?: string;
  size?: 'header' | 'sm';
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [agentPhotoUrl, isAssigned]);

  if (isAssigned) {
    const showPhoto = Boolean(agentPhotoUrl && !imgFailed);
    if (size === 'sm') {
      return showPhoto ? (
        <img
          src={agentPhotoUrl}
          alt={agentName || 'Support Agent'}
          onError={() => setImgFailed(true)}
          className="w-4 h-4 rounded-full object-cover border border-blue-400/50 shrink-0"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="w-4 h-4 rounded-full bg-blue-600 text-[#ffffff] text-[8px] font-black flex items-center justify-center shrink-0">
          {getAgentInitials(agentName).slice(0, 1)}
        </span>
      );
    }

    return (
      <div
        data-testid="chatbot-identity-avatar"
        className={cn(
          'w-10 h-10 rounded-full flex items-center justify-center shrink-0 relative overflow-visible',
          showPhoto
            ? isDark
              ? 'border-2 border-blue-400/60 bg-slate-900 shadow-lg shadow-blue-500/20'
              : 'border-2 border-blue-500/50 bg-white shadow-md shadow-blue-500/15'
            : 'bg-gradient-to-br from-blue-600 to-blue-700 text-[#ffffff] shadow-lg shadow-blue-500/25'
        )}
      >
        {showPhoto ? (
          <img
            src={agentPhotoUrl}
            alt={agentName || 'Support Agent'}
            onError={() => setImgFailed(true)}
            className="w-full h-full rounded-full object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span className="text-xs font-black tracking-tight text-[#ffffff]">
            {getAgentInitials(agentName)}
          </span>
        )}
        {typeof isOnline === 'boolean' && (
          <span
            className={cn(
              'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2',
              isDark ? 'border-[#07160d]' : 'border-white',
              isOnline ? 'bg-emerald-400' : 'bg-amber-400'
            )}
          />
        )}
      </div>
    );
  }

  const logoSrc = isDark ? CGA_LOGO_DARK_URL : CGA_LOGO_LIGHT_URL;
  if (size === 'sm') {
    return (
      <span
        className={cn(
          'w-4 h-4 rounded-full p-[1.5px] inline-flex items-center justify-center shrink-0 border',
          isDark
            ? 'bg-[#0b1f13] border-emerald-400/35'
            : 'bg-white border-emerald-600/25'
        )}
      >
        <img
          src={logoSrc}
          alt="CGA Trades Logo"
          className="w-full h-full object-contain"
          referrerPolicy="no-referrer"
        />
      </span>
    );
  }

  return (
    <div
      data-testid="chatbot-identity-avatar"
      className={cn(
        'w-10 h-10 rounded-2xl p-1.5 flex items-center justify-center shrink-0 relative border transition-colors',
        isDark
          ? 'bg-[#0c2316] border-emerald-400/30 shadow-lg shadow-[#009e42]/20'
          : 'bg-white border-slate-200 shadow-sm'
      )}
    >
      <img
        src={logoSrc}
        alt="CGA Trades Official Logo"
        className="w-full h-full object-contain"
        referrerPolicy="no-referrer"
      />
      {typeof isOnline === 'boolean' && (
        <span
          className={cn(
            'absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2',
            isDark ? 'border-[#07160d]' : 'border-white',
            isOnline ? 'bg-emerald-400' : 'bg-amber-400'
          )}
        />
      )}
    </div>
  );
}

function formatMessageTime(msg: SupportChatMessage): string {
  const raw = msg.created_at;
  let date: Date | null = null;
  if (raw?.toDate) {
    date = raw.toDate();
  } else if (raw?.seconds) {
    date = new Date(raw.seconds * 1000);
  } else if (msg.clientTimestamp) {
    date = new Date(msg.clientTimestamp);
  }
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatTicketDate(raw: any): string {
  if (!raw) return '';
  let ms = 0;
  if (typeof raw === 'number') ms = raw;
  else if (typeof raw?.toMillis === 'function') ms = raw.toMillis();
  else if (typeof raw?.seconds === 'number') ms = raw.seconds * 1000;
  else {
    const parsed = Date.parse(String(raw));
    if (!Number.isNaN(parsed)) ms = parsed;
  }
  if (!ms) return '';
  return new Date(ms).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPublicSenderLabel(
  msg: SupportChatMessage,
  assignedAgentName?: string
): string {
  const raw = (msg.senderName || '').trim();
  const hasCipher = raw.toLowerCase().includes('cipher');
  if (msg.senderType === 'user') return 'You';
  if (msg.senderType === 'ai') {
    if (raw && !hasCipher) return raw;
    return 'CGA AI Support';
  }
  if (msg.senderType === 'system') {
    return !raw || hasCipher ? 'CGA Support' : raw;
  }
  if (raw && !hasCipher) return raw;
  return assignedAgentName || 'Support Agent';
}

function renderInlineSegments(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((token, idx) => {
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      return (
        <strong key={idx} className="font-bold">
          {token.slice(2, -2)}
        </strong>
      );
    }
    if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-black/10 dark:bg-white/10 font-mono text-[11px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{token}</React.Fragment>;
  });
}

function renderFormattedChatText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const trimmed = line.trim();
    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    const content = headingMatch ? (
      <span className="font-bold">{renderInlineSegments(headingMatch[1])}</span>
    ) : (
      renderInlineSegments(line)
    );
    return (
      <React.Fragment key={i}>
        {content}
        {i < lines.length - 1 ? '\n' : null}
      </React.Fragment>
    );
  });
}

export default function CGAChatbot() {
  const { isDark } = useTheme();
  const {
    isOpen,
    isClosing,
    showOnboardingWelcomeBanner,
    dismissOnboardingWelcomeBanner,
    closeChat,
    isLoading,
    isAiTyping,
    isSending,
    isUploadingImage,
    uploadProgress,
    isWaitingForAgent,
    isAuthenticatedUser,
    isOnline,
    activeTicket,
    archivedClosureView,
    ticketHistory,
    messages,
    streamingMessage,
    assignedAgentTyping,
    virtualAssistantTyping,
    queueStatus,
    supportAgents,
    activeKbEntries,
    welcomeQuestions,
    welcomeSessionNonce,
    chatError,
    failedRetryMessage,
    sendMessage,
    sendImageAttachment,
    respondToResolutionPrompt,
    retryLastMessage,
    requestLiveAgent,
    startNewConversation,
    selectTicket,
    reopenTicket,
    notifyCustomerTyping,
  } = useChatbot();

  const [input, setInput] = useState('');
  const [showHistoryView, setShowHistoryView] = useState(false);
  const [welcomeStage, setWelcomeStage] = useState<WelcomeStage>('ready');
  const [typedCharCount, setTypedCharCount] = useState(WELCOME_FULL_TEXT.length);
  const [freshWelcomeSessionKey, setFreshWelcomeSessionKey] = useState<string | null>(null);
  const [freshWelcomeTicketId, setFreshWelcomeTicketId] = useState<string | null>(null);
  const [suggestionSubmittedForKey, setSuggestionSubmittedForKey] = useState<string | null>(null);
  const [isBannerRetracting, setIsBannerRetracting] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [selectedImagePreviewUrl, setSelectedImagePreviewUrl] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; fileName?: string } | null>(null);
  const [copiedChatId, setCopiedChatId] = useState<string | null>(null);
  const [extraFollowUpsByMsgId, setExtraFollowUpsByMsgId] = useState<Record<string, string[]>>({});
  const [shownFollowUpsHistoryByMsgId, setShownFollowUpsHistoryByMsgId] = useState<Record<string, string[]>>({});
  const [exhaustedFollowUpsByMsgId, setExhaustedFollowUpsByMsgId] = useState<Record<string, boolean>>({});
  const [noneClickedByMsgId, setNoneClickedByMsgId] = useState<Record<string, boolean>>({});
  const [viewportBox, setViewportBox] = useState<{
    height: number | null;
    offsetTop: number;
  }>({
    height: null,
    offsetTop: 0,
  });

  const completedSessionKeyRef = useRef<string | null>(null);
  const transcriptScrollRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef(true);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);

  const currentSessionKey = `${isAuthenticatedUser ? 'auth' : 'guest'}:${welcomeSessionNonce}`;

  // Pin support shell precisely inside the active visual viewport so opening/reopening
  // or focusing mobile inputs never scrolls, clips, or zooms the header out of frame.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncViewport = () => {
      const vv = window.visualViewport;
      if (window.scrollX !== 0 || window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
      if (vv) {
        setViewportBox({
          height: Math.round(vv.height),
          offsetTop: Math.max(0, Math.round(vv.offsetTop)),
        });
      } else {
        setViewportBox({
          height: window.innerHeight,
          offsetTop: 0,
        });
      }
    };

    syncViewport();
    const rafId = window.requestAnimationFrame(syncViewport);
    const vv = window.visualViewport;
    window.addEventListener('resize', syncViewport);
    if (vv) {
      vv.addEventListener('resize', syncViewport);
      vv.addEventListener('scroll', syncViewport);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncViewport);
      if (vv) {
        vv.removeEventListener('resize', syncViewport);
        vv.removeEventListener('scroll', syncViewport);
      }
    };
  }, [isOpen, showHistoryView, activeTicket?.id]);

  useEffect(() => {
    if (!isOpen || showHistoryView) {
      return;
    }

    if (messages.length > 0 || activeTicket) {
      if (
        activeTicket &&
        freshWelcomeSessionKey === currentSessionKey &&
        !freshWelcomeTicketId
      ) {
        setFreshWelcomeTicketId(activeTicket.id);
      } else if (
        activeTicket &&
        freshWelcomeTicketId &&
        activeTicket.id !== freshWelcomeTicketId
      ) {
        setFreshWelcomeSessionKey(null);
        setFreshWelcomeTicketId(null);
      }
      return;
    }

    setFreshWelcomeTicketId(null);
    setFreshWelcomeSessionKey(currentSessionKey);
    completedSessionKeyRef.current = currentSessionKey;
    setWelcomeStage('ready');
    setTypedCharCount(WELCOME_FULL_TEXT.length);
  }, [
    isOpen,
    showHistoryView,
    messages.length,
    activeTicket,
    currentSessionKey,
    freshWelcomeSessionKey,
    freshWelcomeTicketId,
  ]);

  useEffect(() => {
    shouldAutoScrollRef.current = true;
  }, [activeTicket?.id, showHistoryView]);

  useEffect(() => {
    if (isOpen && !showHistoryView && shouldAutoScrollRef.current) {
      const scrollToBottom = () => {
        const el = transcriptScrollRef.current;
        if (el) {
          el.scrollTop = el.scrollHeight;
        }
        messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
      };
      scrollToBottom();
      const rafId = window.requestAnimationFrame(scrollToBottom);
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [
    messages,
    streamingMessage,
    assignedAgentTyping,
    virtualAssistantTyping,
    isAiTyping,
    isSending,
    isWaitingForAgent,
    isOpen,
    showHistoryView,
    welcomeStage,
    typedCharCount,
    chatError,
    viewportBox.height,
  ]);

  useEffect(() => {
    if (!showOnboardingWelcomeBanner || !isOpen) {
      setIsBannerRetracting(false);
      return;
    }

    setIsBannerRetracting(false);
    let retractDoneTimer: ReturnType<typeof setTimeout> | null = null;

    const visibleTimer = setTimeout(() => {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        dismissOnboardingWelcomeBanner();
        return;
      }

      setIsBannerRetracting(true);
      retractDoneTimer = setTimeout(() => {
        setIsBannerRetracting(false);
        dismissOnboardingWelcomeBanner();
      }, 380);
    }, 5000);

    return () => {
      clearTimeout(visibleTimer);
      if (retractDoneTimer) clearTimeout(retractDoneTimer);
    };
  }, [showOnboardingWelcomeBanner, isOpen, dismissOnboardingWelcomeBanner]);

  const isDeletedTicket = useMemo(
    () => isTicketDeleted(activeTicket),
    [activeTicket]
  );
  const isTicketClosed = useMemo(
    () => isTicketClosedOrExpired(activeTicket),
    [activeTicket]
  );
  const isTicketResolvedOnly =
    Boolean(activeTicket) && activeTicket?.status === 'resolved' && !isTicketClosed;
  const isAssignedHumanMode = Boolean(
    queueStatus.isAssigned ||
      activeTicket?.handlingMode === 'human' ||
      (activeTicket?.status === 'assigned' && Boolean(activeTicket?.assignedAgentUid))
  );
  const isInputLocked = isWaitingForAgent || isTicketClosed || isDeletedTicket;

  useEffect(() => {
    return () => {
      if (selectedImagePreviewUrl) {
        try {
          URL.revokeObjectURL(selectedImagePreviewUrl);
        } catch {}
      }
    };
  }, [selectedImagePreviewUrl]);

  const clearSelectedImage = () => {
    if (selectedImagePreviewUrl) {
      try {
        URL.revokeObjectURL(selectedImagePreviewUrl);
      } catch {}
    }
    setSelectedImageFile(null);
    setSelectedImagePreviewUrl(null);
    setImageError(null);
  };

  const handleCopyChatId = async (chatId: string, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (!chatId) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(chatId);
      } else {
        const ta = document.createElement('textarea');
        ta.value = chatId;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedChatId(chatId);
      setTimeout(() => {
        setCopiedChatId((curr) => (curr === chatId ? null : curr));
      }, 1800);
    } catch {}
  };

  const handleImageFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setAttachMenuOpen(false);
    if (!file) return;

    const validation = validateSupportAttachmentFile(file);
    if (!validation.valid) {
      setImageError(validation.error || 'Unsupported file selected.');
      return;
    }

    if (selectedImagePreviewUrl) {
      try {
        URL.revokeObjectURL(selectedImagePreviewUrl);
      } catch {}
    }
    setImageError(null);
    setSelectedImageFile(file);
    setSelectedImagePreviewUrl(validation.kind === 'image' ? URL.createObjectURL(file) : null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isInputLocked || isSending || isUploadingImage) return;
    if (showOnboardingWelcomeBanner) {
      dismissOnboardingWelcomeBanner();
    }
    notifyCustomerTyping(false);

    if (selectedImageFile) {
      shouldAutoScrollRef.current = true;
      const caption = input.trim();
      const uploaded = await sendImageAttachment(selectedImageFile, caption);
      if (uploaded) {
        clearSelectedImage();
        if (caption) setInput('');
      }
      return;
    }

    const text = input.trim();
    if (!text) return;
    shouldAutoScrollRef.current = true;
    setSuggestionSubmittedForKey(currentSessionKey);
    setInput('');
    window.requestAnimationFrame(() => {
      const el = transcriptScrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
    await sendMessage(text);
  };

  const handleSuggestedClick = async (q: string) => {
    if (
      isSending ||
      isInputLocked ||
      suggestionSubmittedForKey === currentSessionKey
    ) {
      return;
    }
    shouldAutoScrollRef.current = true;
    setSuggestionSubmittedForKey(currentSessionKey);
    await sendMessage(q);
  };

  const handleStartFreshConversation = async () => {
    setShowHistoryView(false);
    setFreshWelcomeTicketId(null);
    setFreshWelcomeSessionKey(null);
    setSuggestionSubmittedForKey(null);
    setExtraFollowUpsByMsgId({});
    setShownFollowUpsHistoryByMsgId({});
    setExhaustedFollowUpsByMsgId({});
    setNoneClickedByMsgId({});
    await startNewConversation();
  };

  // Avoid duplicate flash if Firestore snapshot arrives just before streamingMessage clears
  const lastSavedMessage = messages[messages.length - 1];
  const activeStreamingText =
    streamingMessage &&
    streamingMessage.text.trim().length > 0 &&
    !(
      lastSavedMessage?.senderType === 'ai' &&
      lastSavedMessage.text.trim() === streamingMessage.text.trim()
    )
      ? streamingMessage.text
      : null;

  const hasAssignedAgentAvatar = Boolean(
    !showHistoryView &&
      !isDeletedTicket &&
      (queueStatus.isAssigned ||
        queueStatus.assignedAgentPhotoUrl ||
        queueStatus.assignedAgentName)
  );

  const headerTitle = showHistoryView
    ? 'Chat History'
    : isDeletedTicket
    ? 'CGA Support'
    : hasAssignedAgentAvatar && queueStatus.assignedAgentName
    ? queueStatus.assignedAgentName
    : 'CGA AI Support';

  const headerSubtitle = isDeletedTicket
    ? 'Read-Only View'
    : hasAssignedAgentAvatar
    ? queueStatus.assignedAgentRole ||
      (queueStatus.assignedAgentName
        ? `Live Support • ${queueStatus.assignedAgentName}`
        : 'Live Support Connected')
    : isWaitingForAgent
    ? queueStatus.position
      ? `Support Queue • Position #${queueStatus.position}`
      : 'Connecting to Support'
    : isTicketClosed
    ? 'Closed Conversation (Read-Only)'
    : isTicketResolvedOnly
    ? 'Resolved Conversation'
    : '24/7 Customer Support';

  const latestAiMessageId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderType === 'ai') return messages[i].id;
    }
    return null;
  }, [messages]);

  const activeChatId = useMemo(
    () => (activeTicket && !isDeletedTicket ? formatSupportChatId(activeTicket) : ''),
    [activeTicket, isDeletedTicket]
  );

  const collectAnsweredHistory = (msgs: SupportChatMessage[]) => {
    const entryIds = new Set<string>();
    const questions = new Set<string>();
    for (const m of msgs) {
      if (m.senderType === 'user' && m.text) {
        questions.add(m.text.trim());
      }
      if (m.senderType === 'ai') {
        if (m.metadata?.kbEntryId) {
          entryIds.add(String(m.metadata.kbEntryId).trim());
        }
        if (m.metadata?.matchedTitle) {
          questions.add(String(m.metadata.matchedTitle).trim());
        }
      }
    }
    return {
      entryIds: Array.from(entryIds).filter(Boolean),
      questions: Array.from(questions).filter(Boolean),
    };
  };

  const handleNoneOfTheAbove = (msg: SupportChatMessage, currentDisplayed: string[]) => {
    setNoneClickedByMsgId((prev) => ({
      ...prev,
      [msg.id]: true,
    }));
    const historyList = shownFollowUpsHistoryByMsgId[msg.id] || [];
    const seen = Array.from(new Set([...historyList, ...currentDisplayed]));
    const msgIdx = messages.findIndex((m) => m.id === msg.id);
    const msgsUpToHere = msgIdx >= 0 ? messages.slice(0, msgIdx + 1) : messages;
    const conversationHistory = collectAnsweredHistory(msgsUpToHere);
    const lastUserText =
      [...msgsUpToHere].reverse().find((m) => m.senderType === 'user')?.text ||
      msg.metadata?.matchedTitle ||
      '';
    const { questions } = getMoreTopicFollowUps({
      entryId: msg.metadata?.kbEntryId || null,
      topicCategory: msg.topicCategory,
      entries: activeKbEntries,
      excludeQuestions: Array.from(new Set([...seen, ...conversationHistory.questions])),
      excludeEntryIds: conversationHistory.entryIds,
      userText: lastUserText,
    });
    if (questions.length > 0) {
      setShownFollowUpsHistoryByMsgId((prev) => ({
        ...prev,
        [msg.id]: [...seen, ...questions],
      }));
      setExtraFollowUpsByMsgId((prev) => ({
        ...prev,
        [msg.id]: questions,
      }));
    } else {
      setShownFollowUpsHistoryByMsgId((prev) => ({
        ...prev,
        [msg.id]: seen,
      }));
      setExtraFollowUpsByMsgId((prev) => ({
        ...prev,
        [msg.id]: [],
      }));
      setExhaustedFollowUpsByMsgId((prev) => ({
        ...prev,
        [msg.id]: true,
      }));
    }
  };

  return (
    <main
      aria-label="CGA AI Customer Support"
      style={{
        top: `${viewportBox.offsetTop}px`,
        height: viewportBox.height ? `${viewportBox.height}px` : '100dvh',
      }}
      className="fixed inset-x-0 z-30 w-full flex flex-col bg-slate-50 dark:bg-[#050608] text-slate-900 dark:text-white overflow-hidden"
    >
      {showOnboardingWelcomeBanner && !isClosing && (
        <div
          role="status"
          aria-live="polite"
          data-testid="chatbot-onboarding-welcome-banner"
          className="pointer-events-none fixed top-[74px] sm:top-[76px] lg:top-2.5 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-md px-1"
        >
          <div
            className={cn(
              'pointer-events-auto flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white/95 dark:bg-[#0c1410]/95 backdrop-blur-md border border-[#009e42]/35 dark:border-[#02d147]/35 shadow-[0_12px_32px_-8px_rgba(0,158,66,0.3)] text-slate-900 dark:text-white',
              isBannerRetracting ? 'cga-welcome-banner-retract' : 'cga-welcome-banner-in'
            )}
          >
            <span
              aria-hidden="true"
              className="cga-chatbot-banner-badge w-7 h-7 rounded-xl bg-[#009e42] flex items-center justify-center shrink-0 shadow-sm shadow-[#009e42]/30"
            >
              <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4">
                <path
                  d="M6.5 5.5H17.5C18.88 5.5 20 6.62 20 8V14C20 15.38 18.88 16.5 17.5 16.5H10L6.6 19.3C6.14 19.68 5.45 19.34 5.5 18.75L5.65 16.45C4.7 16.05 4 15.1 4 14V8C4 6.62 5.12 5.5 6.5 5.5Z"
                  stroke="#ffffff"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="9.2" cy="11" r="1" fill="#ffffff" />
                <circle cx="12" cy="11" r="1" fill="#ffffff" />
                <circle cx="14.8" cy="11" r="1" fill="#ffffff" />
              </svg>
            </span>
            <p className="cga-intro-text-slide text-xs sm:text-[13px] font-medium leading-snug text-slate-800 dark:text-slate-100">
              Chat with us for guidance.
            </p>
          </div>
        </div>
      )}

      <div
        data-testid="chatbot-window-container"
        className={cn(
          'flex-1 min-h-0 w-full flex flex-col bg-white dark:bg-[#0b0e14] lg:max-w-5xl lg:mx-auto lg:my-4 lg:rounded-[28px] lg:border lg:border-slate-200 lg:dark:border-white/10 lg:shadow-2xl overflow-hidden',
          isClosing ? 'cga-chatbot-window-exit' : 'cga-chatbot-window-enter'
        )}
      >
        {/* Top Navigation & Theme-Synchronized Branding Header */}
        <header
          data-testid="chatbot-header"
          data-theme-mode={isDark ? 'dark' : 'light'}
          className={cn(
            'px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-3.5 border-b flex items-center justify-between gap-3 shrink-0 overflow-hidden transition-colors duration-200',
            isDark
              ? 'bg-gradient-to-r from-[#07160d] via-[#0c2617] to-[#07160d] text-white border-emerald-500/20'
              : 'bg-gradient-to-r from-white via-[#f3fbf6] to-slate-50 text-slate-900 border-slate-200 shadow-xs'
          )}
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                if (showHistoryView) {
                  setShowHistoryView(false);
                } else {
                  notifyCustomerTyping(false);
                  closeChat();
                }
              }}
              className={cn(
                'w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0',
                isDark
                  ? 'bg-white/10 hover:bg-white/20 text-white'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200/80'
              )}
              title={showHistoryView ? 'Back to Chat' : 'Back'}
              aria-label={showHistoryView ? 'Back to Chat' : 'Back'}
            >
              <ChevronLeft size={20} />
            </button>

            <ChatbotIdentityAvatar
              isDark={isDark}
              isOnline={isOnline}
              isAssigned={hasAssignedAgentAvatar}
              agentName={queueStatus.assignedAgentName}
              agentPhotoUrl={queueStatus.assignedAgentPhotoUrl}
              size="header"
            />

            <div className="min-w-0 flex-1">
              <h1
                data-testid="chatbot-header-title"
                className={cn(
                  'text-xs sm:text-sm font-black uppercase tracking-wider truncate',
                  isDark ? 'text-white' : 'text-slate-900'
                )}
              >
                {headerTitle}
              </h1>
              <p
                data-testid="support-header-status"
                className={cn(
                  'text-[11px] font-semibold truncate',
                  hasAssignedAgentAvatar
                    ? isDark
                      ? 'text-blue-300'
                      : 'text-blue-600'
                    : isDark
                    ? 'text-emerald-300'
                    : 'text-[#008a39]'
                )}
              >
                {showHistoryView
                  ? `${ticketHistory.length} Saved Conversation${ticketHistory.length === 1 ? '' : 's'}`
                  : !isOnline
                  ? 'Offline • Messages queued for sync'
                  : headerSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {isAuthenticatedUser && ticketHistory.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHistoryView((prev) => !prev)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                  showHistoryView
                    ? 'bg-[#009e42] text-[#ffffff]'
                    : isDark
                    ? 'text-white/80 hover:text-white bg-white/5 hover:bg-white/15'
                    : 'text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200/80'
                )}
                title="Chat History"
                aria-label="Chat History"
              >
                <History size={16} />
                <span className="hidden sm:inline">History</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleStartFreshConversation}
              disabled={isSending}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-40',
                isDark
                  ? 'text-white/85 hover:text-white bg-white/10 hover:bg-white/20'
                  : 'text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 border border-slate-200/80'
              )}
              title="New Conversation"
              aria-label="New Conversation"
            >
              <Plus size={16} />
              <span className="hidden sm:inline">New Chat</span>
            </button>
          </div>
        </header>

        {/* Subtle Offline Sync Strip */}
        {!showHistoryView && !isOnline && (
          <div
            data-testid="support-offline-banner"
            className="px-4 sm:px-6 py-1.5 bg-amber-500/12 border-b border-amber-500/25 flex items-center gap-2 text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0"
          >
            <WifiOff size={13} className="shrink-0" />
            <span>
              You are offline. Any messages sent here are saved and will deliver automatically once reconnected.
            </span>
          </div>
        )}

        {/* Investment Account Request / Bank Transfer Context Strip */}
        {!showHistoryView &&
          (activeTicket?.paymentContext ||
            activeTicket?.bankTransferRequest ||
            activeTicket?.category === 'bank_transfer_request') && (
            <div className="px-4 sm:px-6 py-2 bg-[#009e42]/10 border-b border-[#009e42]/20 flex items-center justify-between gap-2 text-xs shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Building2 size={14} className="text-[#009e42] shrink-0" />
                <span className="font-bold text-slate-900 dark:text-white truncate">
                  {activeTicket?.paymentContext
                    ? `$${Number(activeTicket.paymentContext.amountUsd || 0).toLocaleString()}${
                        activeTicket.paymentContext.planName
                          ? ` • ${activeTicket.paymentContext.planName}`
                          : ''
                      }`
                    : 'Investment Funding & Payment Desk'}
                </span>
              </div>
              <span
                data-testid="investment-account-request-badge"
                className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#009e42] text-[#ffffff] shrink-0"
              >
                INVESTMENT ACCOUNT REQUEST
              </span>
            </div>
          )}

        {/* Main Scrollable Area: Chat History Archive OR Conversation Transcript */}
        {showHistoryView ? (
          <div
            data-testid="chat-history-view"
            className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-3 bg-slate-50/70 dark:bg-[#070a0f]"
          >
            <div className="flex items-center justify-between gap-2 pb-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Select a previous conversation to review its messages, or start a fresh chat.
              </p>
              <button
                type="button"
                onClick={handleStartFreshConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-xs font-bold cursor-pointer shrink-0"
              >
                <Plus size={14} />
                <span>New Chat</span>
              </button>
            </div>

            {ticketHistory.map((ticket) => {
              const isActive = ticket.id === activeTicket?.id;
              const deletedState = isTicketDeleted(ticket);
              const closedState = isTicketClosedOrExpired(ticket);
              const displayStatus = closedState ? 'closed' : ticket.status;
              const dateLabel = formatTicketDate(ticket.updated_at || ticket.created_at);
              const ticketChatId = formatSupportChatId(ticket);
              return (
                <div
                  key={ticket.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    selectTicket(ticket.id);
                    setShowHistoryView(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectTicket(ticket.id);
                      setShowHistoryView(false);
                    }
                  }}
                  className={cn(
                    'w-full text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-1.5',
                    deletedState
                      ? isActive
                        ? 'opacity-65 bg-slate-200/70 dark:bg-white/[0.04] border-slate-300 dark:border-white/15'
                        : 'opacity-55 bg-slate-100/80 dark:bg-white/[0.015] border-slate-200/70 dark:border-white/5 text-slate-400 dark:text-slate-500'
                      : isActive
                      ? 'bg-[#009e42]/10 border-[#009e42]/50'
                      : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-[#009e42]/30'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={cn(
                        'text-sm font-bold truncate',
                        deletedState
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-slate-900 dark:text-white'
                      )}
                    >
                      {ticket.subject || 'CGA Support Conversation'}
                    </span>
                    {!deletedState && (
                      <span
                        className={cn(
                          'text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full shrink-0',
                          displayStatus === 'closed'
                            ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                            : displayStatus === 'resolved'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : displayStatus === 'assigned'
                            ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                            : displayStatus === 'queued'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                        )}
                      >
                        {displayStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {deletedState ? ' ' : ticket.lastMessage || ticket.message}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0">
                      {!deletedState && ticketChatId && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyChatId(ticketChatId, e)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-[10px] font-mono font-bold text-slate-600 dark:text-slate-300 hover:border-[#009e42]/50 cursor-pointer"
                          title="Copy Chat ID"
                        >
                          <span>{ticketChatId}</span>
                          {copiedChatId === ticketChatId ? (
                            <Check size={10} className="text-[#009e42]" />
                          ) : (
                            <Copy size={10} />
                          )}
                        </button>
                      )}
                      {dateLabel && (
                        <span className="text-[10px] text-slate-400">{dateLabel}</span>
                      )}
                    </div>
                    {!deletedState && ticket.unreadForUser && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#009e42]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#009e42]" /> New agent reply
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            ref={transcriptScrollRef}
            onScroll={(e) => {
              const el = e.currentTarget;
              shouldAutoScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
            }}
            data-testid="chat-transcript-container"
            className={cn(
              'flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-6 space-y-3.5',
              isDeletedTicket
                ? 'bg-slate-200/65 dark:bg-[#05070b] opacity-75 select-none'
                : 'bg-slate-50/70 dark:bg-[#070a0f]'
            )}
          >
            {isDeletedTicket ? (
              <div
                data-testid="soft-deleted-blank-view"
                className="h-full min-h-[180px] w-full rounded-2xl bg-slate-200/45 dark:bg-white/[0.02] border border-slate-200/60 dark:border-white/5"
                aria-hidden="true"
              />
            ) : isLoading && Boolean(activeTicket) && messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
                <Loader2 size={24} className="animate-spin text-[#009e42]" />
                <span className="text-xs font-semibold">Loading conversation...</span>
              </div>
            ) : (
              <>
                {/* Immediate Left-Aligned AI Welcome Message & Suggested Starter Questions */}
                {(messages.length === 0 && !activeTicket) ||
                (messages.length > 0 &&
                  freshWelcomeSessionKey === currentSessionKey &&
                  (!activeTicket || activeTicket.id === freshWelcomeTicketId)) ? (
                  <div
                    data-testid="ai-welcome-container"
                    className="flex flex-col items-start min-w-0 max-w-[92%] sm:max-w-[80%] mr-auto space-y-2.5"
                  >
                    <div className="p-4 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-sm leading-relaxed text-slate-700 dark:text-slate-200 shadow-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] w-full min-w-0">
                      <div className="flex items-center gap-2 mb-1.5 font-bold text-[#009e42]">
                        <ChatbotIdentityAvatar isDark={isDark} size="sm" />
                        <span>{WELCOME_TITLE}</span>
                      </div>
                      {WELCOME_FULL_TEXT}
                    </div>

                    {messages.length === 0 &&
                      !activeTicket &&
                      welcomeQuestions.length > 0 &&
                      suggestionSubmittedForKey !== currentSessionKey && (
                        <motion.div
                          data-testid="ai-suggested-questions"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.16 }}
                          className="flex flex-wrap justify-start gap-2 w-full min-w-0 pl-0.5"
                        >
                          {welcomeQuestions.map((q, idx) => (
                            <button
                              key={`${idx}_${q}`}
                              type="button"
                              disabled={isSending || isInputLocked}
                              onClick={() => handleSuggestedClick(q)}
                              className="max-w-full whitespace-normal [overflow-wrap:anywhere] text-xs font-semibold px-3.5 py-2 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left disabled:opacity-50"
                            >
                              {q}
                            </button>
                          ))}
                        </motion.div>
                      )}
                  </div>
                ) : null}

                {messages.map((msg, msgIndex) => {
                  const isCustomer = msg.senderType === 'user';
                  const isSystem = msg.senderType === 'system';
                  const isAdmin = msg.senderType === 'admin';
                  const timeLabel = formatMessageTime(msg);
                  const publicSenderName = getPublicSenderLabel(
                    msg,
                    queueStatus.assignedAgentName
                  );

                  if (isSystem) {
                    const isQueueNotice =
                      Boolean(msg.metadata?.isQueueNotification) ||
                      msg.id.startsWith('queue_notice_') ||
                      msg.text.startsWith(
                        'You are now being connected to a live support agent. You are currently in a support queue.'
                      );
                    const displaySystemText =
                      isQueueNotice &&
                      queueStatus.isQueued &&
                      typeof queueStatus.position === 'number'
                        ? buildCombinedQueueNotificationText(queueStatus.position)
                        : msg.text;

                    return (
                      <div
                        key={msg.id}
                        data-testid={
                          isQueueNotice
                            ? 'live-support-queue-notification'
                            : 'system-notification'
                        }
                        className="flex justify-center py-1 px-3"
                      >
                        <p className="text-[11px] sm:text-xs text-slate-400 dark:text-slate-500 text-center max-w-md leading-relaxed font-normal opacity-80">
                          {displaySystemText}
                        </p>
                      </div>
                    );
                  }

                  const isUnmatchedFallbackReply =
                    msg.senderType === 'ai' &&
                    (Boolean(msg.metadata?.isUnmatchedFallback) ||
                      msg.text.trim() === UNMATCHED_FALLBACK_MESSAGE ||
                      msg.text.trim() === ASSIGNED_UNMATCHED_FALLBACK_MESSAGE);

                  const isShowAllFaqsReply = Boolean(
                    msg.metadata?.showAllFaqs ||
                      (isAssignedHumanMode && isUnmatchedFallbackReply)
                  );

                  const adminAvatarProfile = isAdmin
                    ? supportAgents.find(
                        (a) =>
                          (queueStatus.assignedAgentId &&
                            a.id === queueStatus.assignedAgentId &&
                            (!queueStatus.assignedAgentName ||
                              queueStatus.assignedAgentName.trim().toLowerCase() ===
                                publicSenderName.trim().toLowerCase())) ||
                          a.displayName.trim().toLowerCase() ===
                            publicSenderName.trim().toLowerCase()
                      )
                    : undefined;

                  const isLatestAiAndShowFollowUps =
                    msg.senderType === 'ai' &&
                    msg.id === latestAiMessageId &&
                    !isWaitingForAgent &&
                    !isTicketClosed &&
                    !activeStreamingText &&
                    !virtualAssistantTyping &&
                    !isAiTyping;

                  const contextualFollowUps = (() => {
                    if (!isLatestAiAndShowFollowUps) return [];
                    if (exhaustedFollowUpsByMsgId[msg.id]) return [];

                    const priorMessages = messages.slice(0, msgIndex + 1);
                    const priorHistory = collectAnsweredHistory(priorMessages);
                    const matchedEntry = msg.metadata?.kbEntryId
                      ? activeKbEntries.find(
                          (e) =>
                            e.id === msg.metadata?.kbEntryId && isKnowledgeEntryPubliclyActive(e)
                        ) || null
                      : null;
                    const lastUserText =
                      [...priorMessages].reverse().find((m) => m.senderType === 'user')?.text ||
                      matchedEntry?.title ||
                      '';

                    if (Array.isArray(extraFollowUpsByMsgId[msg.id])) {
                      return filterFollowUpCandidates({
                        candidates: extraFollowUpsByMsgId[msg.id],
                        entries: activeKbEntries,
                        matchedEntry,
                        userText: lastUserText,
                        excludeEntryIds: priorHistory.entryIds,
                        excludeQuestions: priorHistory.questions,
                      });
                    }

                    const rawList: string[] = Array.isArray(msg.metadata?.suggestedFollowUps)
                      ? msg.metadata.suggestedFollowUps
                      : [];

                    if (isShowAllFaqsReply) {
                      const verifiedAll = rawList.filter((q) => {
                        const clean = String(q || '').trim();
                        if (!clean) return false;
                        if (detectHumanAgentIntent(clean)) return true;
                        const check = matchKnowledgeBaseQuestion(clean, activeKbEntries, undefined, undefined, {
                          skipFollowUps: true,
                        });
                        return check.matched && !check.unmatched;
                      });
                      const activeTitles = activeKbEntries
                        .filter((e) => isKnowledgeEntryPubliclyActive(e) && !e.triggersLiveSupport)
                        .map((e) => e.title.trim())
                        .filter(Boolean);
                      return Array.from(
                        new Set([
                          ...verifiedAll,
                          ...activeTitles,
                          ...AUTHORITATIVE_ALL_FAQ_QUESTIONS,
                        ])
                      );
                    }

                    const isForwardFunnelIntroEntry = Boolean(
                      matchedEntry?.id &&
                        [
                          'kb_what_is_cga_trades',
                          'kb_getting_started',
                          'kb_about_cga_trades',
                          'kb_benefits_of_cga',
                          'kb_faq_regulation',
                          'kb_nigeria_compliance_cac_sec_naicom',
                          'kb_partners',
                        ].includes(matchedEntry.id)
                    );

                    if (isForwardFunnelIntroEntry && matchedEntry) {
                      return computeSuggestedFollowUps({
                        matchedEntry,
                        entries: activeKbEntries,
                        userText: lastUserText,
                        topicCategory: msg.topicCategory,
                        excludeEntryIds: priorHistory.entryIds,
                        excludeQuestions: priorHistory.questions,
                      });
                    }

                    const filteredStored = filterFollowUpCandidates({
                      candidates: rawList,
                      entries: activeKbEntries,
                      matchedEntry,
                      userText: lastUserText,
                      excludeEntryIds: priorHistory.entryIds,
                      excludeQuestions: priorHistory.questions,
                    });

                    if (filteredStored.length >= 4) {
                      return filteredStored.slice(0, 4);
                    }

                    const backfill = computeSuggestedFollowUps({
                      matchedEntry,
                      entries: activeKbEntries,
                      userText: lastUserText,
                      topicCategory: msg.topicCategory,
                      excludeEntryIds: priorHistory.entryIds,
                      excludeQuestions: [...priorHistory.questions, ...filteredStored],
                    });
                    return [...filteredStored, ...backfill].slice(0, 4);
                  })();

                  const isImageAttachment = Boolean(
                    msg.attachment?.url &&
                      (msg.messageType === 'image' ||
                        isImageMimeType(msg.attachment?.mimeType || ''))
                  );

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex flex-col min-w-0 max-w-[88%] sm:max-w-[78%] space-y-1',
                        isCustomer ? 'ml-auto items-end' : 'mr-auto items-start'
                      )}
                    >
                      <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {isCustomer ? (
                          <>
                            <span>You</span>
                            <User size={12} />
                          </>
                        ) : isAdmin ? (
                          <>
                            <ChatbotIdentityAvatar
                              isDark={isDark}
                              isAssigned={true}
                              agentName={publicSenderName}
                              agentPhotoUrl={resolveAgentPhotoSrc(
                                adminAvatarProfile,
                                queueStatus.assignedAgentPhotoUrl
                              )}
                              size="sm"
                            />
                            <span className="text-blue-600 dark:text-blue-400">
                              {publicSenderName}
                            </span>
                          </>
                        ) : (
                          <>
                            <ChatbotIdentityAvatar
                              isDark={isDark}
                              isAssigned={hasAssignedAgentAvatar && Boolean(queueStatus.assignedAgentPhotoUrl)}
                              agentName={queueStatus.assignedAgentName}
                              agentPhotoUrl={queueStatus.assignedAgentPhotoUrl}
                              size="sm"
                            />
                            <span className="text-[#009e42]">{publicSenderName}</span>
                          </>
                        )}
                        {timeLabel && <span className="font-normal opacity-75">• {timeLabel}</span>}
                      </div>

                      <div
                        className={cn(
                          'px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full shadow-sm space-y-2',
                          isCustomer
                            ? 'bg-[#009e42] text-[#ffffff] rounded-2xl rounded-tr-sm'
                            : isAdmin
                            ? 'bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 text-slate-900 dark:text-white rounded-2xl rounded-tl-sm'
                            : 'bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-sm'
                        )}
                      >
                        {msg.attachment?.url &&
                          (isImageAttachment ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxImage({
                                  url: msg.attachment!.url,
                                  fileName: msg.attachment!.fileName,
                                })
                              }
                              className="group relative block rounded-xl overflow-hidden border border-black/10 dark:border-white/15 bg-black/20 cursor-pointer max-w-full sm:max-w-[260px]"
                              title="Open full-size image"
                            >
                              <img
                                src={msg.attachment.url}
                                alt={msg.attachment.fileName || 'Support Attachment'}
                                className="max-h-56 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                                referrerPolicy="no-referrer"
                              />
                              <span className="absolute bottom-1.5 right-1.5 px-2 py-0.5 rounded-lg bg-black/65 text-[#ffffff] text-[10px] font-bold inline-flex items-center gap-1 backdrop-blur-sm">
                                <ZoomIn size={11} />
                                <span>Inspect</span>
                              </span>
                            </button>
                          ) : (
                            <a
                              href={msg.attachment.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              download={msg.attachment.fileName}
                              className={cn(
                                'flex items-center gap-2.5 p-2.5 rounded-xl border max-w-full sm:max-w-[270px] transition-colors',
                                isCustomer
                                  ? 'bg-white/15 border-white/25 text-white hover:bg-white/20'
                                  : 'bg-slate-100 dark:bg-white/[0.06] border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-[#009e42]/50'
                              )}
                            >
                              <FileText size={18} className="shrink-0" />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold truncate">
                                  {msg.attachment.fileName || 'Support Document'}
                                </p>
                                <p className="text-[10px] opacity-80">
                                  {formatAttachmentByteSize(msg.attachment.fileSize)}
                                </p>
                              </div>
                              <Download size={14} className="shrink-0 opacity-85" />
                            </a>
                          ))}
                        {(!msg.attachment?.url ||
                          (msg.text &&
                            !msg.text.startsWith('Sent image attachment:') &&
                            !msg.text.startsWith('Sent document attachment:') &&
                            !msg.text.startsWith('Sent image:'))) && (
                          <div className="min-w-0 max-w-full break-words [overflow-wrap:anywhere]">
                            {isCustomer ? msg.text : renderFormattedChatText(msg.text)}
                          </div>
                        )}
                      </div>

                      {isUnmatchedFallbackReply &&
                        !isWaitingForAgent &&
                        !isAssignedHumanMode &&
                        !isTicketClosed && (
                          <button
                            type="button"
                            onClick={() => requestLiveAgent()}
                            disabled={isSending || isInputLocked}
                            data-testid="unmatched-request-live-agent-btn"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50 max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                          >
                            <Headset size={13} className="text-[#009e42] shrink-0" />
                            <span>Talk to Live Support</span>
                          </button>
                        )}

                      {isLatestAiAndShowFollowUps &&
                        (contextualFollowUps.length > 0 ||
                          exhaustedFollowUpsByMsgId[msg.id] ||
                          noneClickedByMsgId[msg.id]) && (
                          <motion.div
                            data-testid="ai-contextual-followups"
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.16 }}
                            className="flex flex-col items-start gap-2 pt-1 w-full min-w-0 max-w-full"
                          >
                            {isShowAllFaqsReply && contextualFollowUps.length > 0 && (
                              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-0.5">
                                All Frequently Asked Questions ({contextualFollowUps.length})
                              </span>
                            )}
                            <div
                              className={cn(
                                'flex flex-wrap justify-start gap-1.5 w-full min-w-0 max-w-full',
                                isShowAllFaqsReply && 'max-h-60 overflow-y-auto pr-1'
                              )}
                            >
                              {contextualFollowUps.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  disabled={isSending || isInputLocked}
                                  onClick={() => sendMessage(q)}
                                  className="inline-flex items-start gap-1.5 max-w-full whitespace-normal [overflow-wrap:anywhere] text-[11px] sm:text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left disabled:opacity-50 shadow-2xs"
                                >
                                  <Sparkles size={11} className="text-[#009e42] shrink-0 mt-0.5" />
                                  <span>{q}</span>
                                </button>
                              ))}

                              {!isShowAllFaqsReply &&
                                contextualFollowUps.length > 0 &&
                                !exhaustedFollowUpsByMsgId[msg.id] && (
                                  <button
                                    type="button"
                                    data-testid="followups-none-of-the-above-btn"
                                    disabled={isSending || isInputLocked}
                                    onClick={() => handleNoneOfTheAbove(msg, contextualFollowUps)}
                                    className="inline-flex items-center gap-1.5 max-w-full whitespace-normal [overflow-wrap:anywhere] text-[11px] sm:text-xs font-semibold px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-white/[0.06] border border-slate-300/80 dark:border-white/15 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-600 dark:text-slate-300 transition-colors cursor-pointer text-left disabled:opacity-50"
                                  >
                                    <span>None of the above</span>
                                  </button>
                                )}

                              {!isAssignedHumanMode &&
                                !isUnmatchedFallbackReply &&
                                (noneClickedByMsgId[msg.id] || exhaustedFollowUpsByMsgId[msg.id]) && (
                                  <button
                                    type="button"
                                    data-testid="talk-to-live-support-btn"
                                    disabled={isSending || isInputLocked}
                                    onClick={() => requestLiveAgent()}
                                    className="inline-flex items-center gap-1.5 max-w-full whitespace-normal [overflow-wrap:anywhere] text-[11px] sm:text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left disabled:opacity-50"
                                  >
                                    <Headset size={12} className="text-[#009e42] shrink-0" />
                                    <span>Talk to Live Support</span>
                                  </button>
                                )}

                              {isAssignedHumanMode &&
                                (noneClickedByMsgId[msg.id] || exhaustedFollowUpsByMsgId[msg.id]) && (
                                  <div
                                    data-testid="assigned-human-describe-issue-hint"
                                    className="w-full p-2.5 rounded-xl bg-blue-500/10 border border-blue-500/25 text-[11px] sm:text-xs text-slate-700 dark:text-slate-200 leading-relaxed [overflow-wrap:anywhere]"
                                  >
                                    You are already connected with a live support agent in this conversation. Please describe your issue in your own words below and attach a screenshot or file if helpful.
                                  </div>
                                )}
                            </div>
                          </motion.div>
                        )}
                    </div>
                  );
                })}

                {/* Live typing indicator: human agent manual/approval typing OR Virtual Assistant 5-15s typing */}
                {assignedAgentTyping ? (
                  <div
                    data-testid="agent-typing-indicator"
                    className="flex flex-col items-start space-y-1 mr-auto"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <ChatbotIdentityAvatar
                        isDark={isDark}
                        isAssigned={true}
                        agentName={assignedAgentTyping.agentName}
                        agentPhotoUrl={queueStatus.assignedAgentPhotoUrl}
                        size="sm"
                      />
                      <span className="text-blue-600 dark:text-blue-400">
                        {assignedAgentTyping.agentName} is typing...
                      </span>
                    </div>
                    <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 flex items-center gap-1.5 shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.2s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.1s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" />
                    </div>
                  </div>
                ) : activeStreamingText ? (
                  <div
                    data-testid="ai-streaming-message"
                    className="flex flex-col min-w-0 max-w-[88%] sm:max-w-[78%] space-y-1 mr-auto items-start"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <ChatbotIdentityAvatar
                        isDark={isDark}
                        isAssigned={hasAssignedAgentAvatar && Boolean(queueStatus.assignedAgentPhotoUrl)}
                        agentName={queueStatus.assignedAgentName}
                        agentPhotoUrl={queueStatus.assignedAgentPhotoUrl}
                        size="sm"
                      />
                      <span className="text-[#009e42]">
                        {virtualAssistantTyping?.displayName || 'CGA AI Support'}
                      </span>
                    </div>
                    <div className="px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] min-w-0 max-w-full shadow-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-sm">
                      {renderFormattedChatText(activeStreamingText)}
                      <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-[#009e42] animate-pulse" />
                    </div>
                  </div>
                ) : virtualAssistantTyping || isAiTyping ? (
                  <div
                    data-testid="ai-typing-indicator"
                    className="flex flex-col items-start space-y-1 mr-auto"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <ChatbotIdentityAvatar
                        isDark={isDark}
                        isAssigned={hasAssignedAgentAvatar && Boolean(queueStatus.assignedAgentPhotoUrl)}
                        agentName={queueStatus.assignedAgentName}
                        agentPhotoUrl={queueStatus.assignedAgentPhotoUrl}
                        size="sm"
                      />
                      <span className="text-[#009e42]">
                        {virtualAssistantTyping?.displayName || 'CGA AI Support'} is typing...
                      </span>
                    </div>
                    <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 flex items-center gap-1.5 shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.2s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.1s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce" />
                    </div>
                  </div>
                ) : null}

                {chatError && (
                  <div className="p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-200 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-500" />
                      <span className="leading-relaxed">{chatError}</span>
                    </div>
                    {failedRetryMessage && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => retryLastMessage()}
                          disabled={isSending || isAiTyping || isInputLocked}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw size={12} />
                          <span>Retry</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </>
            )}
          </div>
        )}

        {/* Footer Controls & Message Composer */}
        {!showHistoryView && !isDeletedTicket && (
          <footer className="p-2.5 sm:p-4 bg-white dark:bg-[#0b0e14] border-t border-slate-200 dark:border-white/10 space-y-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom,0px))] max-w-full overflow-visible shrink-0 relative z-20">
            {/* Resolution Confirmation Bar (YES / NO) */}
            {!archivedClosureView &&
              activeTicket?.resolutionPromptPending === true &&
              !isTicketClosed && (
                <div
                  data-testid="resolution-confirmation-bar"
                  className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-2.5"
                >
                  <div className="flex items-start gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    <CheckCircle2 size={16} className="text-[#009e42] shrink-0 mt-0.5" />
                    <span>
                      Has your issue been resolved? Is there anything else we can assist you with?
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => respondToResolutionPrompt(true)}
                      data-testid="resolution-yes-btn"
                      className="flex-1 min-w-[170px] px-3.5 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-[11px] font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                    >
                      YES, I NEED MORE ASSISTANCE
                    </button>
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => respondToResolutionPrompt(false)}
                      data-testid="resolution-no-btn"
                      className="flex-1 min-w-[140px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 dark:bg-white/10 dark:hover:bg-white/20 text-[#ffffff] text-[11px] font-black uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                    >
                      NO, THANK YOU
                    </button>
                  </div>
                </div>
              )}

            {isTicketClosed ? (
              <div
                data-testid="closed-session-banner"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                    <Lock size={15} className="text-slate-400 shrink-0" />
                    <span>
                      {activeTicket?.resolutionReason === 'inactivity_timeout' && !activeTicket?.isArchived
                        ? 'This support conversation has been closed due to inactivity. Start a new conversation for further assistance.'
                        : 'This support conversation has been resolved and archived. Start a new conversation for further assistance.'}
                    </span>
                  </div>
                  {activeChatId && (
                    <button
                      type="button"
                      onClick={(e) => handleCopyChatId(activeChatId, e)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-white/[0.06] border border-slate-200 dark:border-white/10 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 hover:border-[#009e42]/50 cursor-pointer"
                      title="Copy Chat ID"
                    >
                      <span>Chat ID: {activeChatId}</span>
                      {copiedChatId === activeChatId ? (
                        <Check size={11} className="text-[#009e42]" />
                      ) : (
                        <Copy size={11} />
                      )}
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleStartFreshConversation}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-[#ffffff] text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  <span>Start New Conversation</span>
                </button>
              </div>
            ) : (
              <>
                {(isTicketResolvedOnly || (activeTicket && activeChatId)) &&
                  activeTicket?.resolutionPromptPending !== true && (
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      {isTicketResolvedOnly && activeTicket && (
                        <button
                          type="button"
                          onClick={() => reopenTicket(activeTicket.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/25 transition-colors cursor-pointer"
                        >
                          <RotateCcw size={13} />
                          <span>Reopen Conversation</span>
                        </button>
                      )}

                      {activeTicket && activeChatId && (
                        <button
                          type="button"
                          onClick={(e) => handleCopyChatId(activeChatId, e)}
                          data-testid="active-chat-id-badge"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-[11px] font-mono font-bold text-slate-600 dark:text-slate-300 hover:border-[#009e42]/50 ml-auto cursor-pointer"
                          title="Copy Chat ID"
                        >
                          <span>Chat ID: {activeChatId}</span>
                          {copiedChatId === activeChatId ? (
                            <>
                              <Check size={11} className="text-[#009e42]" />
                              <span className="text-[#009e42] font-sans">Copied</span>
                            </>
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      )}
                    </div>
                  )}

                {imageError && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-300">
                    <span className="flex items-center gap-1.5">
                      <AlertCircle size={14} className="shrink-0" />
                      <span>{imageError}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setImageError(null)}
                      className="text-rose-500 hover:text-rose-700 dark:hover:text-rose-200 cursor-pointer"
                    >
                      <X size={14} />
                    </button>
                  </div>
                )}

                {selectedImageFile && (
                  <div
                    data-testid="image-attachment-preview"
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {selectedImagePreviewUrl ? (
                        <img
                          src={selectedImagePreviewUrl}
                          alt={selectedImageFile.name}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-300 dark:border-white/15 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[#009e42]/15 border border-[#009e42]/30 flex items-center justify-center text-[#009e42] shrink-0">
                          <FileText size={20} />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {selectedImageFile.name}
                        </p>
                        <p className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatAttachmentByteSize(selectedImageFile.size)} •{' '}
                          {isUploadingImage && uploadProgress !== null
                            ? `Uploading ${uploadProgress}%...`
                            : 'Ready to send'}
                        </p>
                        {isUploadingImage && uploadProgress !== null && (
                          <div className="w-40 max-w-full h-1.5 bg-slate-200 dark:bg-white/10 rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full bg-[#009e42] transition-all duration-150"
                              style={{ width: `${uploadProgress}%` }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                    {!isUploadingImage && (
                      <button
                        type="button"
                        onClick={clearSelectedImage}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer shrink-0"
                        title="Remove selected attachment"
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="relative flex items-center gap-1.5 sm:gap-2 w-full max-w-full">
                  {/* Attachment menu button */}
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      disabled={isInputLocked || isUploadingImage}
                      onClick={() => setAttachMenuOpen((prev) => !prev)}
                      data-testid="chat-attach-image-btn"
                      className={cn(
                        'w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl border flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40',
                        attachMenuOpen
                          ? 'bg-[#009e42] text-[#ffffff] border-[#009e42]'
                          : 'bg-slate-100 dark:bg-white/[0.05] border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:border-[#009e42] hover:text-[#009e42]'
                      )}
                      title="Attach photo, payment receipt, or document"
                      aria-label="Attach photo, payment receipt, or document"
                    >
                      <Paperclip size={16} />
                    </button>

                    {attachMenuOpen && (
                      <>
                        <div
                          className="fixed inset-0 z-30"
                          onClick={() => setAttachMenuOpen(false)}
                        />
                        <div className="absolute left-0 bottom-full mb-2 z-40 w-60 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-[#111722] border border-slate-200 dark:border-white/10 shadow-2xl p-1.5 space-y-1">
                          <button
                            type="button"
                            onClick={() => galleryInputRef.current?.click()}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer text-left"
                          >
                            <ImageIcon size={15} className="text-[#009e42] shrink-0" />
                            <span>Photo / Receipt</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => cameraInputRef.current?.click()}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer text-left"
                          >
                            <Camera size={15} className="text-blue-500 shrink-0" />
                            <span>Take Photo (Camera)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => documentInputRef.current?.click()}
                            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer text-left"
                          >
                            <FileText size={15} className="text-amber-500 shrink-0" />
                            <span>Document (PDF, DOC, TXT)</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/*,application/pdf,.jpg,.jpeg,.png,.webp,.gif,.pdf,.txt,.doc,.docx"
                    className="hidden"
                    onChange={handleImageFileSelected}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleImageFileSelected}
                  />
                  <input
                    ref={documentInputRef}
                    type="file"
                    accept=".pdf,.txt,.doc,.docx,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    className="hidden"
                    onChange={handleImageFileSelected}
                  />

                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => {
                      const next = e.target.value;
                      setInput(next);
                      notifyCustomerTyping(Boolean(next.trim()));
                    }}
                    onFocus={() => {
                      shouldAutoScrollRef.current = true;
                      window.setTimeout(() => {
                        const el = transcriptScrollRef.current;
                        if (el) {
                          el.scrollTop = el.scrollHeight;
                        }
                      }, 120);
                    }}
                    onBlur={() => notifyCustomerTyping(false)}
                    disabled={isInputLocked || isUploadingImage}
                    placeholder="Message"
                    className={cn(
                      'flex-1 min-w-0 w-0 bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 rounded-xl sm:rounded-2xl px-3 sm:px-4 py-2 sm:py-3 text-[16px] lg:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/35 outline-none focus:border-[#009e42] transition-colors',
                      (isInputLocked || isUploadingImage) && 'opacity-60 cursor-not-allowed'
                    )}
                  />
                  <button
                    type="submit"
                    disabled={
                      isInputLocked ||
                      (!input.trim() && !selectedImageFile) ||
                      isSending ||
                      isUploadingImage
                    }
                    className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-35 disabled:cursor-not-allowed text-[#ffffff] flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-md shadow-[#009e42]/20"
                    aria-label={selectedImageFile ? 'Send image attachment' : 'Send message'}
                  >
                    {isSending || isUploadingImage ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Send size={16} />
                    )}
                  </button>
                </form>
              </>
            )}
          </footer>
        )}
      </div>

      {/* Full-size Image Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[4000] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl w-full flex flex-col items-center space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white px-2">
              <span className="text-xs font-bold truncate">
                {lightboxImage.fileName || 'Support Image Attachment'}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                aria-label="Close image preview"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.fileName || 'Support Attachment'}
              className="max-h-[82vh] max-w-full rounded-2xl object-contain border border-white/15 shadow-2xl"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </main>
  );
}
