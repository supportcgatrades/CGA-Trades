import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Bot,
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
} from 'lucide-react';
import {
  useChatbot,
  SupportChatMessage,
  isTicketClosedOrExpired,
  buildCombinedQueueNotificationText,
} from '../../contexts/ChatbotContext';
import { UNMATCHED_FALLBACK_MESSAGE } from '../../data/supportKnowledgeDefaults';
import { cn } from '../../lib/utils';

const WELCOME_TITLE = 'CGA AI Support';
const WELCOME_FULL_TEXT =
  'Welcome to CGA Trades! Ask any question, we are here to assist and guide you properly.\n\nHow can we help you today?';

type WelcomeStage = 'idle' | 'waiting' | 'typing' | 'ready';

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
  if (msg.senderType === 'user') return 'You';
  if (msg.senderType === 'ai') return 'CGA AI Support';
  const raw = (msg.senderName || '').trim();
  const hasCipher = raw.toLowerCase().includes('cipher');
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
  const {
    isOpen,
    isClosing,
    showOnboardingWelcomeBanner,
    dismissOnboardingWelcomeBanner,
    closeChat,
    isLoading,
    isAiTyping,
    isSending,
    isWaitingForAgent,
    isAuthenticatedUser,
    activeTicket,
    ticketHistory,
    messages,
    streamingMessage,
    assignedAgentTyping,
    queueStatus,
    welcomeQuestions,
    welcomeSessionNonce,
    chatError,
    failedRetryMessage,
    sendMessage,
    retryLastMessage,
    requestLiveAgent,
    startNewConversation,
    selectTicket,
    reopenTicket,
  } = useChatbot();

  const [input, setInput] = useState('');
  const [showHistoryView, setShowHistoryView] = useState(false);
  const [welcomeStage, setWelcomeStage] = useState<WelcomeStage>('idle');
  const [typedCharCount, setTypedCharCount] = useState(0);
  const [freshWelcomeSessionKey, setFreshWelcomeSessionKey] = useState<string | null>(null);
  const [freshWelcomeTicketId, setFreshWelcomeTicketId] = useState<string | null>(null);
  const [suggestionSubmittedForKey, setSuggestionSubmittedForKey] = useState<string | null>(null);
  const [isBannerRetracting, setIsBannerRetracting] = useState(false);

  const completedSessionKeyRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const currentSessionKey = `${isAuthenticatedUser ? 'auth' : 'guest'}:${welcomeSessionNonce}`;

  useEffect(() => {
    if (!isOpen || showHistoryView || isLoading) {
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

    if (completedSessionKeyRef.current === currentSessionKey) {
      setWelcomeStage('ready');
      setTypedCharCount(WELCOME_FULL_TEXT.length);
      return;
    }

    // Stage 1: brief clean/empty canvas (~2.2s) -> Stage 2: subtle typing indicator (~0.75s)
    // -> Stage 3: progressive welcome typing -> Stage 4: reveal 5 suggested questions
    setWelcomeStage('idle');
    setTypedCharCount(0);

    let waitTimer: ReturnType<typeof setTimeout> | null = null;
    let typeInterval: ReturnType<typeof setInterval> | null = null;

    const idleTimer = setTimeout(() => {
      setWelcomeStage('waiting');
      waitTimer = setTimeout(() => {
        setWelcomeStage('typing');
        let count = 0;
        typeInterval = setInterval(() => {
          count += 2;
          if (count >= WELCOME_FULL_TEXT.length) {
            setTypedCharCount(WELCOME_FULL_TEXT.length);
            setWelcomeStage('ready');
            completedSessionKeyRef.current = currentSessionKey;
            if (typeInterval) clearInterval(typeInterval);
          } else {
            setTypedCharCount(count);
          }
        }, 18);
      }, 750);
    }, 2200);

    return () => {
      clearTimeout(idleTimer);
      if (waitTimer) clearTimeout(waitTimer);
      if (typeInterval) clearInterval(typeInterval);
    };
  }, [
    isOpen,
    showHistoryView,
    isLoading,
    messages.length,
    activeTicket,
    currentSessionKey,
    freshWelcomeSessionKey,
    freshWelcomeTicketId,
  ]);

  useEffect(() => {
    if (isOpen && !showHistoryView) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [
    messages,
    streamingMessage,
    assignedAgentTyping,
    isAiTyping,
    isWaitingForAgent,
    isOpen,
    showHistoryView,
    welcomeStage,
    typedCharCount,
    chatError,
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

  const isTicketClosed = useMemo(
    () => isTicketClosedOrExpired(activeTicket),
    [activeTicket]
  );
  const isTicketResolvedOnly =
    Boolean(activeTicket) && activeTicket?.status === 'resolved' && !isTicketClosed;
  const isInputLocked = isWaitingForAgent || isTicketClosed;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isSending || isAiTyping || isInputLocked) return;
    if (showOnboardingWelcomeBanner) {
      dismissOnboardingWelcomeBanner();
    }
    setInput('');
    await sendMessage(text);
  };

  const handleSuggestedClick = async (q: string) => {
    if (
      isSending ||
      isAiTyping ||
      isInputLocked ||
      suggestionSubmittedForKey === currentSessionKey
    ) {
      return;
    }
    setSuggestionSubmittedForKey(currentSessionKey);
    await sendMessage(q);
  };

  const handleStartFreshConversation = async () => {
    setShowHistoryView(false);
    setFreshWelcomeTicketId(null);
    setFreshWelcomeSessionKey(null);
    setSuggestionSubmittedForKey(null);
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

  const headerSubtitle = queueStatus.isAssigned
    ? queueStatus.assignedAgentName
      ? `Connected with ${queueStatus.assignedAgentName}`
      : 'Live Support Connected'
    : isWaitingForAgent
    ? queueStatus.position
      ? `Support Queue • Position #${queueStatus.position}`
      : 'Connecting to Support'
    : isTicketClosed
    ? 'Closed Conversation (Read-Only)'
    : isTicketResolvedOnly
    ? 'Resolved Conversation'
    : '24/7 Customer Support';

  return (
    <main
      aria-label="CGA AI Customer Support"
      className="relative min-h-[100dvh] h-[100dvh] w-full flex flex-col bg-slate-50 dark:bg-[#050608] text-slate-900 dark:text-white overflow-hidden"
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
            <p className="text-xs sm:text-[13px] font-medium leading-snug text-slate-800 dark:text-slate-100">
              Hi! You&apos;re welcome to CGA Trades. Ask me anything. I&apos;m here to assist you.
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
        {/* Top Navigation & Branding Header */}
        <header className="bg-gradient-to-r from-[#07160d] via-[#0c2617] to-[#07160d] text-white px-4 sm:px-6 py-3.5 border-b border-emerald-500/20 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (showHistoryView) {
                  setShowHistoryView(false);
                } else {
                  closeChat();
                }
              }}
              className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
              title={showHistoryView ? 'Back to Chat' : 'Back'}
              aria-label={showHistoryView ? 'Back to Chat' : 'Back'}
            >
              <ChevronLeft size={20} />
            </button>

            <div className="w-10 h-10 rounded-2xl bg-[#009e42] text-white flex items-center justify-center shadow-lg shadow-[#009e42]/30 shrink-0 relative">
              <Bot size={20} />
              <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#07160d]" />
            </div>

            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-black uppercase tracking-wider truncate">
                {showHistoryView ? 'Chat History' : 'CGA AI Support'}
              </h1>
              <p
                data-testid="support-header-status"
                className="text-[11px] font-semibold text-emerald-300 truncate"
              >
                {showHistoryView
                  ? `${ticketHistory.length} Saved Conversation${ticketHistory.length === 1 ? '' : 's'}`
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
                    ? 'bg-[#009e42] text-white'
                    : 'text-white/80 hover:text-white bg-white/5 hover:bg-white/15'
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
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold text-white/85 hover:text-white bg-white/10 hover:bg-white/20 transition-colors cursor-pointer disabled:opacity-40"
              title="New Conversation"
              aria-label="New Conversation"
            >
              <Plus size={16} />
              <span className="hidden sm:inline">New Chat</span>
            </button>
          </div>
        </header>

        {/* Bank Transfer Payment Context Strip (Emerald non-queue payment summary) */}
        {!showHistoryView && activeTicket?.paymentContext && (
          <div className="px-4 sm:px-6 py-2 bg-[#009e42]/10 border-b border-[#009e42]/20 flex items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 size={14} className="text-[#009e42] shrink-0" />
              <span className="font-bold text-slate-900 dark:text-white truncate">
                Bank Transfer Request • $
                {Number(activeTicket.paymentContext.amountUsd || 0).toLocaleString()}{' '}
                {activeTicket.paymentContext.planName
                  ? `(${activeTicket.paymentContext.planName})`
                  : ''}
              </span>
            </div>
            <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#009e42] text-white shrink-0">
              Priority
            </span>
          </div>
        )}

        {/* Main Scrollable Area: Chat History Archive OR Conversation Transcript */}
        {showHistoryView ? (
          <div
            data-testid="chat-history-view"
            className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-3 bg-slate-50/70 dark:bg-[#070a0f]"
          >
            <div className="flex items-center justify-between gap-2 pb-1">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Select a previous conversation to review its messages, or start a fresh chat.
              </p>
              <button
                type="button"
                onClick={handleStartFreshConversation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-white text-xs font-bold cursor-pointer shrink-0"
              >
                <Plus size={14} />
                <span>New Chat</span>
              </button>
            </div>

            {ticketHistory.map((ticket) => {
              const isActive = ticket.id === activeTicket?.id;
              const closedState = isTicketClosedOrExpired(ticket);
              const displayStatus = closedState ? 'closed' : ticket.status;
              const dateLabel = formatTicketDate(ticket.updated_at || ticket.created_at);
              return (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    selectTicket(ticket.id);
                    setShowHistoryView(false);
                  }}
                  className={cn(
                    'w-full text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-1.5',
                    isActive
                      ? 'bg-[#009e42]/10 border-[#009e42]/50'
                      : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-[#009e42]/30'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {ticket.subject || 'CGA Support Conversation'}
                    </span>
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
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {ticket.lastMessage || ticket.message}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    {dateLabel && (
                      <span className="text-[10px] text-slate-400">{dateLabel}</span>
                    )}
                    {ticket.unreadForUser && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#009e42]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#009e42]" /> New agent reply
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            data-testid="chat-transcript-container"
            className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-3.5 bg-slate-50/70 dark:bg-[#070a0f]"
          >
            {isLoading && messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
                <Loader2 size={24} className="animate-spin text-[#009e42]" />
                <span className="text-xs font-semibold">Loading conversation...</span>
              </div>
            ) : (
              <>
                {/* Opening Stage 2 typing dots indicator before welcome message appears */}
                {messages.length === 0 && !activeTicket && welcomeStage === 'waiting' && (
                  <div
                    data-testid="welcome-typing-indicator"
                    className="flex flex-col items-start space-y-1 mr-auto"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <Bot size={12} className="text-[#009e42]" />
                      <span className="text-[#009e42]">{WELCOME_TITLE}</span>
                    </div>
                    <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 flex items-center gap-1.5 shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.2s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.1s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce" />
                    </div>
                  </div>
                )}

                {/* Stage 3 & Stage 4: Left-aligned AI Welcome Message & 5 Suggested Questions */}
                {(messages.length === 0 &&
                  !activeTicket &&
                  (welcomeStage === 'typing' || welcomeStage === 'ready')) ||
                (messages.length > 0 &&
                  freshWelcomeSessionKey === currentSessionKey &&
                  (!activeTicket || activeTicket.id === freshWelcomeTicketId)) ? (
                  <div
                    data-testid="ai-welcome-container"
                    className="flex flex-col items-start max-w-[90%] sm:max-w-[80%] mr-auto space-y-2.5"
                  >
                    <div className="p-4 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-sm leading-relaxed text-slate-700 dark:text-slate-200 shadow-sm whitespace-pre-wrap w-full">
                      <div className="flex items-center gap-2 mb-1.5 font-bold text-[#009e42]">
                        <Bot size={16} />
                        <span>{WELCOME_TITLE}</span>
                      </div>
                      {messages.length === 0 && !activeTicket
                        ? WELCOME_FULL_TEXT.slice(0, typedCharCount)
                        : WELCOME_FULL_TEXT}
                      {messages.length === 0 && !activeTicket && welcomeStage === 'typing' && (
                        <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-[#009e42] animate-pulse" />
                      )}
                    </div>

                    {messages.length === 0 &&
                      !activeTicket &&
                      welcomeStage === 'ready' &&
                      welcomeQuestions.length > 0 &&
                      suggestionSubmittedForKey !== currentSessionKey && (
                        <motion.div
                          data-testid="ai-suggested-questions"
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.25 }}
                          className="flex flex-wrap justify-start gap-2 w-full pl-0.5"
                        >
                          {welcomeQuestions.map((q, idx) => (
                            <button
                              key={`${idx}_${q}`}
                              type="button"
                              disabled={isSending || isAiTyping || isInputLocked}
                              onClick={() => handleSuggestedClick(q)}
                              className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left disabled:opacity-50"
                            >
                              {q}
                            </button>
                          ))}
                        </motion.div>
                      )}
                  </div>
                ) : null}

                {messages.map((msg) => {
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
                      msg.text.trim() === UNMATCHED_FALLBACK_MESSAGE);

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        'flex flex-col max-w-[88%] sm:max-w-[78%] space-y-1',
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
                            <Headset size={12} className="text-blue-500" />
                            <span className="text-blue-600 dark:text-blue-400">
                              {publicSenderName}
                            </span>
                          </>
                        ) : (
                          <>
                            <Bot size={12} className="text-[#009e42]" />
                            <span className="text-[#009e42]">CGA AI Support</span>
                          </>
                        )}
                        {timeLabel && <span className="font-normal opacity-75">• {timeLabel}</span>}
                      </div>

                      <div
                        className={cn(
                          'px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm',
                          isCustomer
                            ? 'bg-[#009e42] text-white rounded-2xl rounded-tr-sm'
                            : isAdmin
                            ? 'bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 text-slate-900 dark:text-white rounded-2xl rounded-tl-sm'
                            : 'bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-sm'
                        )}
                      >
                        {isCustomer ? msg.text : renderFormattedChatText(msg.text)}
                      </div>

                      {isUnmatchedFallbackReply &&
                        !isWaitingForAgent &&
                        !queueStatus.isAssigned &&
                        !isTicketClosed && (
                          <button
                            type="button"
                            onClick={() => requestLiveAgent()}
                            disabled={isSending || isInputLocked}
                            data-testid="unmatched-request-live-agent-btn"
                            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#009e42]/60 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Headset size={13} className="text-[#009e42]" />
                            <span>Request Live Support Agent</span>
                          </button>
                        )}
                    </div>
                  );
                })}

                {/* Assigned live agent ~2s typing indicator before persistent greeting arrives */}
                {assignedAgentTyping && (
                  <div
                    data-testid="agent-typing-indicator"
                    className="flex flex-col items-start space-y-1 mr-auto"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <Headset size={12} className="text-blue-500" />
                      <span className="text-blue-600 dark:text-blue-400">
                        {assignedAgentTyping.agentName}
                      </span>
                    </div>
                    <div className="px-4 py-3 rounded-2xl rounded-tl-sm bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 flex items-center gap-1.5 shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.2s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce [animation-delay:-0.1s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-bounce" />
                    </div>
                  </div>
                )}

                {/* Live streaming / progressively typed AI response */}
                {activeStreamingText ? (
                  <div
                    data-testid="ai-streaming-message"
                    className="flex flex-col max-w-[88%] sm:max-w-[78%] space-y-1 mr-auto items-start"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <Bot size={12} className="text-[#009e42]" />
                      <span className="text-[#009e42]">CGA AI Support</span>
                    </div>
                    <div className="px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words shadow-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-sm">
                      {renderFormattedChatText(activeStreamingText)}
                      <span className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-[#009e42] animate-pulse" />
                    </div>
                  </div>
                ) : isAiTyping ? (
                  <div
                    data-testid="ai-typing-indicator"
                    className="flex flex-col items-start space-y-1 mr-auto"
                  >
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      <Bot size={12} className="text-[#009e42]" />
                      <span className="text-[#009e42]">CGA AI Support</span>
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
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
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
        {!showHistoryView && (
          <footer className="p-3 sm:p-4 bg-white dark:bg-[#0b0e14] border-t border-slate-200 dark:border-white/10 space-y-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shrink-0">
            {isTicketClosed ? (
              <div
                data-testid="closed-session-banner"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10"
              >
                <div className="flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                  <Lock size={15} className="text-slate-400 shrink-0" />
                  <span>
                    This support conversation is closed. Start a new conversation for further assistance.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleStartFreshConversation}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                >
                  <Plus size={14} />
                  <span>Start New Conversation</span>
                </button>
              </div>
            ) : (
              <>
                {(isTicketResolvedOnly || activeTicket) && (
                  <div className="flex items-center justify-between gap-2">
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

                    {activeTicket && (
                      <span className="text-[10px] font-mono text-slate-400 ml-auto truncate">
                        ID: {activeTicket.id.slice(0, 10)}
                      </span>
                    )}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="flex items-center gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={isInputLocked}
                    placeholder={
                      isWaitingForAgent
                        ? 'Waiting for a support agent...'
                        : queueStatus.isAssigned
                        ? queueStatus.assignedAgentName
                          ? `Message ${queueStatus.assignedAgentName}...`
                          : 'Send message to support agent...'
                        : 'Ask CGA AI Support...'
                    }
                    className={cn(
                      'flex-1 bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 rounded-2xl px-4 py-3 text-base lg:text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/35 outline-none focus:border-[#009e42] transition-colors',
                      isInputLocked && 'opacity-60 cursor-not-allowed'
                    )}
                  />
                  <button
                    type="submit"
                    disabled={isInputLocked || !input.trim() || isSending || isAiTyping}
                    className="w-11 h-11 rounded-2xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-35 disabled:cursor-not-allowed text-white flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-md shadow-[#009e42]/20"
                    aria-label="Send message"
                  >
                    {isSending ? (
                      <Loader2 size={17} className="animate-spin" />
                    ) : (
                      <Send size={17} />
                    )}
                  </button>
                </form>
              </>
            )}
          </footer>
        )}
      </div>
    </main>
  );
}
