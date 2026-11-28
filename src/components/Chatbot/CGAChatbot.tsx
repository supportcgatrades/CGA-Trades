import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bot,
  X,
  Send,
  Headset,
  User,
  ShieldCheck,
  Clock,
  History,
  Plus,
  Building2,
  RotateCcw,
  Loader2,
  ChevronLeft,
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import { useChatbot, SupportChatMessage } from '../../contexts/ChatbotContext';
import { cn } from '../../lib/utils';

const SUGGESTED_QUESTIONS = [
  'How do I deposit?',
  'How do I invest?',
  'I want to talk with customer support.',
  'How does CGA Trade work?',
  'What are the benefits?',
] as const;

const WELCOME_TITLE = 'CGA AI Support';
const WELCOME_FULL_TEXT =
  'Welcome to CGA Trades! Ask any question, we are here to assist and guide you properly\n\nHow can we help you today?';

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
    queueStatus,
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

    setWelcomeStage('waiting');
    setTypedCharCount(0);

    let typeInterval: ReturnType<typeof setInterval> | null = null;
    const waitTimer = setTimeout(() => {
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
      }, 22);
    }, 1200);

    return () => {
      clearTimeout(waitTimer);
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
    isAiTyping,
    isWaitingForAgent,
    isOpen,
    showHistoryView,
    welcomeStage,
    typedCharCount,
    chatError,
  ]);

  useEffect(() => {
    if (isOpen && !showHistoryView && !isWaitingForAgent) {
      const timer = setTimeout(() => inputRef.current?.focus(), 160);
      return () => clearTimeout(timer);
    }
  }, [isOpen, showHistoryView, isWaitingForAgent]);

  const isTicketResolved =
    activeTicket?.status === 'resolved' || activeTicket?.status === 'closed';
  const isInputLocked = isWaitingForAgent;
  const showLiveAgentButton =
    !isWaitingForAgent && !queueStatus.isQueued && !queueStatus.isAssigned && !isTicketResolved;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isSending || isAiTyping || isInputLocked) return;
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

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Mobile subtle backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeChat}
            className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-[1490] sm:hidden"
          />

          <motion.aside
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            aria-label="CGA AI Customer Support"
            className={cn(
              'fixed z-[1500] flex flex-col overflow-hidden shadow-2xl border',
              'inset-x-0 bottom-0 top-10 rounded-t-[28px]',
              'sm:inset-x-auto sm:top-auto sm:right-6 sm:bottom-6 sm:w-[400px] sm:max-w-[calc(100vw-3rem)] sm:h-[600px] sm:max-h-[calc(100dvh-3rem)] sm:rounded-[28px]',
              'bg-white text-slate-900 border-slate-200 dark:bg-[#0b0e14] dark:text-white dark:border-white/10'
            )}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#07160d] via-[#0c2617] to-[#07160d] text-white px-4 py-3.5 border-b border-emerald-500/20 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                {showHistoryView ? (
                  <button
                    type="button"
                    onClick={() => setShowHistoryView(false)}
                    className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
                    aria-label="Back to chat"
                  >
                    <ChevronLeft size={18} />
                  </button>
                ) : (
                  <div className="w-10 h-10 rounded-2xl bg-[#009e42] text-white flex items-center justify-center shadow-lg shadow-[#009e42]/30 shrink-0 relative">
                    <Bot size={20} />
                    <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#07160d]" />
                  </div>
                )}

                <div className="min-w-0">
                  <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider truncate">
                    {showHistoryView ? 'Support History' : 'CGA AI Support'}
                  </h3>
                  <p className="text-[10px] font-semibold text-emerald-300 truncate">
                    {queueStatus.isAssigned
                      ? `Live Agent${queueStatus.assignedAgentName ? `: ${queueStatus.assignedAgentName}` : ' Connected'}`
                      : isWaitingForAgent
                      ? queueStatus.position
                        ? `Queued • Position #${queueStatus.position}`
                        : 'Connecting to Live Support...'
                      : '24/7 Live Support'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {isAuthenticatedUser && ticketHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowHistoryView((prev) => !prev)}
                    className={cn(
                      'p-2 rounded-xl transition-colors cursor-pointer',
                      showHistoryView
                        ? 'bg-[#009e42] text-white'
                        : 'text-white/75 hover:text-white hover:bg-white/10'
                    )}
                    title="Conversation History"
                    aria-label="Conversation History"
                  >
                    <History size={17} />
                  </button>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    setShowHistoryView(false);
                    setFreshWelcomeTicketId(null);
                    setFreshWelcomeSessionKey(null);
                    setSuggestionSubmittedForKey(null);
                    await startNewConversation();
                  }}
                  disabled={isSending}
                  className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-40"
                  title="New Conversation"
                  aria-label="New Conversation"
                >
                  <Plus size={17} />
                </button>

                <button
                  type="button"
                  onClick={closeChat}
                  className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  title="Close Support Chat"
                  aria-label="Close Support Chat"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Live Queue / Agent Status Strip */}
            {!showHistoryView && (isWaitingForAgent || queueStatus.isAssigned) && (
              <div
                className={cn(
                  'px-4 py-2 text-[11px] font-semibold flex items-center justify-between gap-2 border-b shrink-0',
                  queueStatus.isAssigned
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20'
                    : 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/20'
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {queueStatus.isAssigned ? (
                    <ShieldCheck size={14} className="shrink-0 text-[#009e42]" />
                  ) : (
                    <Clock size={14} className="shrink-0 animate-pulse" />
                  )}
                  <span className="truncate">
                    {queueStatus.isAssigned
                      ? `Live support connected${queueStatus.assignedAgentName ? ` (${queueStatus.assignedAgentName})` : ''}`
                      : queueStatus.position
                      ? `Queued (#${queueStatus.position} of ${Math.max(queueStatus.totalQueued, queueStatus.position)}) — waiting for live support agent`
                      : 'Waiting for a live customer support agent...'}
                  </span>
                </div>
              </div>
            )}

            {/* Bank Transfer Payment Context Strip */}
            {!showHistoryView && activeTicket?.paymentContext && (
              <div className="px-4 py-2 bg-[#009e42]/10 border-b border-[#009e42]/20 flex items-center justify-between gap-2 text-[11px] shrink-0">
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
                <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#009e42] text-white shrink-0">
                  Priority
                </span>
              </div>
            )}

            {/* Main Body: Either History Drawer or Active Transcript */}
            {showHistoryView ? (
              <div className="flex-1 overflow-y-auto p-4 space-y-2.5 bg-slate-50/70 dark:bg-[#070a0f]">
                {ticketHistory.map((ticket) => {
                  const isActive = ticket.id === activeTicket?.id;
                  return (
                    <button
                      key={ticket.id}
                      type="button"
                      onClick={() => {
                        selectTicket(ticket.id);
                        setShowHistoryView(false);
                      }}
                      className={cn(
                        'w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5',
                        isActive
                          ? 'bg-[#009e42]/10 border-[#009e42]/50'
                          : 'bg-white dark:bg-white/[0.03] border-slate-200 dark:border-white/10 hover:border-[#009e42]/30'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {ticket.subject || 'CGA Support Conversation'}
                        </span>
                        <span
                          className={cn(
                            'text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full shrink-0',
                            ticket.status === 'resolved' || ticket.status === 'closed'
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : ticket.status === 'assigned'
                              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                              : ticket.status === 'queued'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                          )}
                        >
                          {ticket.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                        {ticket.lastMessage || ticket.message}
                      </p>
                      {ticket.unreadForUser && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#009e42]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42]" /> New agent reply
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70 dark:bg-[#070a0f]">
                {isLoading && messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
                    <Loader2 size={22} className="animate-spin text-[#009e42]" />
                    <span className="text-xs font-semibold">Loading conversation...</span>
                  </div>
                ) : (
                  <>
                    {/* Opening typing indicator before welcome message appears */}
                    {messages.length === 0 && !activeTicket && welcomeStage === 'waiting' && (
                      <div className="flex flex-col items-start space-y-1 mr-auto">
                        <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <Bot size={11} className="text-[#009e42]" />
                          <span className="text-[#009e42]">{WELCOME_TITLE}</span>
                        </div>
                        <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 flex items-center gap-1.5 shadow-sm">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.2s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.1s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce" />
                        </div>
                      </div>
                    )}

                    {/* Left-aligned AI Welcome Message & Suggested Questions strictly on AI side */}
                    {(messages.length === 0 && !activeTicket && (welcomeStage === 'typing' || welcomeStage === 'ready')) ||
                    (messages.length > 0 &&
                      freshWelcomeSessionKey === currentSessionKey &&
                      (!activeTicket || activeTicket.id === freshWelcomeTicketId)) ? (
                      <div
                        data-testid="ai-welcome-container"
                        className="flex flex-col items-start max-w-[88%] mr-auto space-y-2"
                      >
                        <div className="p-3.5 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-xs leading-relaxed text-slate-700 dark:text-slate-200 shadow-sm whitespace-pre-wrap w-full">
                          <div className="flex items-center gap-2 mb-1.5 font-bold text-[#009e42]">
                            <Bot size={15} />
                            <span>{WELCOME_TITLE}</span>
                          </div>
                          {messages.length === 0 && !activeTicket
                            ? WELCOME_FULL_TEXT.slice(0, typedCharCount)
                            : WELCOME_FULL_TEXT}
                          {messages.length === 0 && !activeTicket && welcomeStage === 'typing' && (
                            <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-[#009e42] animate-pulse" />
                          )}
                        </div>

                        {messages.length === 0 &&
                          !activeTicket &&
                          welcomeStage === 'ready' &&
                          suggestionSubmittedForKey !== currentSessionKey && (
                            <motion.div
                              data-testid="ai-suggested-questions"
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.25 }}
                              className="flex flex-wrap justify-start gap-1.5 w-full pl-1"
                            >
                              {SUGGESTED_QUESTIONS.map((q) => (
                                <button
                                  key={q}
                                  type="button"
                                  disabled={isSending || isAiTyping || isInputLocked}
                                  onClick={() => handleSuggestedClick(q)}
                                  className="text-[11px] font-semibold px-3 py-1.5 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-[#009e42]/50 hover:text-[#009e42] text-slate-700 dark:text-slate-200 transition-colors cursor-pointer text-left disabled:opacity-50"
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

                      if (isSystem) {
                        return (
                          <div
                            key={msg.id}
                            className="flex flex-col items-start max-w-[88%] mr-auto space-y-1"
                          >
                            <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                              <Headset size={11} className="text-[#009e42]" />
                              <span className="text-[#009e42]">
                                {msg.senderName || 'CGA Support Desk'}
                              </span>
                              {timeLabel && (
                                <span className="font-normal opacity-75">• {timeLabel}</span>
                              )}
                            </div>
                            <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-[#009e42]/10 border border-[#009e42]/25 text-xs text-slate-800 dark:text-emerald-100 leading-relaxed whitespace-pre-wrap break-words shadow-sm">
                              {msg.text}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={msg.id}
                          className={cn(
                            'flex flex-col max-w-[86%] space-y-1',
                            isCustomer ? 'ml-auto items-end' : 'mr-auto items-start'
                          )}
                        >
                          <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                            {isCustomer ? (
                              <>
                                <span>You</span>
                                <User size={11} />
                              </>
                            ) : isAdmin ? (
                              <>
                                <Headset size={11} className="text-blue-500" />
                                <span className="text-blue-600 dark:text-blue-400">
                                  {msg.senderName || 'CGA Support Agent'}
                                </span>
                              </>
                            ) : (
                              <>
                                <Bot size={11} className="text-[#009e42]" />
                                <span className="text-[#009e42]">CGA AI Support</span>
                              </>
                            )}
                            {timeLabel && <span className="font-normal opacity-75">• {timeLabel}</span>}
                          </div>

                          <div
                            className={cn(
                              'px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words shadow-sm',
                              isCustomer
                                ? 'bg-[#009e42] text-white rounded-2xl rounded-tr-sm'
                                : isAdmin
                                ? 'bg-blue-600/10 dark:bg-blue-500/15 border border-blue-500/30 text-slate-900 dark:text-white rounded-2xl rounded-tl-sm'
                                : 'bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-sm'
                            )}
                          >
                            {isCustomer ? msg.text : renderFormattedChatText(msg.text)}
                          </div>
                        </div>
                      );
                    })}

                    {/* Live streaming / progressively typed AI response */}
                    {activeStreamingText ? (
                      <div
                        data-testid="ai-streaming-message"
                        className="flex flex-col max-w-[86%] space-y-1 mr-auto items-start"
                      >
                        <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <Bot size={11} className="text-[#009e42]" />
                          <span className="text-[#009e42]">CGA AI Support</span>
                        </div>
                        <div className="px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words shadow-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 rounded-2xl rounded-tl-sm">
                          {renderFormattedChatText(activeStreamingText)}
                          <span className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-[#009e42] animate-pulse" />
                        </div>
                      </div>
                    ) : isAiTyping ? (
                      <div
                        data-testid="ai-typing-indicator"
                        className="flex flex-col items-start space-y-1 mr-auto"
                      >
                        <div className="flex items-center gap-1.5 px-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                          <Bot size={11} className="text-[#009e42]" />
                          <span className="text-[#009e42]">CGA AI Support</span>
                        </div>
                        <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-white dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.2s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce [animation-delay:-0.1s]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#009e42] animate-bounce" />
                        </div>
                      </div>
                    ) : null}

                    {chatError && (
                      <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-200 space-y-2">
                        <div className="flex items-start gap-2">
                          <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-500" />
                          <span className="leading-relaxed">{chatError}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {failedRetryMessage && (
                            <button
                              type="button"
                              onClick={() => retryLastMessage()}
                              disabled={isSending || isAiTyping || isInputLocked}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#009e42] hover:bg-[#02b54d] text-white text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <RefreshCw size={12} />
                              <span>Retry</span>
                            </button>
                          )}
                          {!isInputLocked && (
                            <button
                              type="button"
                              onClick={() => requestLiveAgent()}
                              disabled={isSending || isAiTyping}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/80 dark:bg-white/10 hover:bg-white dark:hover:bg-white/20 text-slate-800 dark:text-white border border-slate-200 dark:border-white/15 text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Headset size={12} />
                              <span>Request Live Agent</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </>
                )}
              </div>
            )}

            {/* Footer Controls & Message Composer */}
            {!showHistoryView && (
              <div className="p-3 bg-white dark:bg-[#0b0e14] border-t border-slate-200 dark:border-white/10 space-y-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shrink-0">
                <div className="flex items-center justify-between gap-2">
                  {showLiveAgentButton && (
                    <button
                      type="button"
                      onClick={() => requestLiveAgent()}
                      disabled={isSending || isAiTyping}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-[#009e42]/10 hover:bg-[#009e42]/20 text-[#009e42] border border-[#009e42]/25 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Headset size={13} />
                      <span>Request Live Agent</span>
                    </button>
                  )}

                  {isTicketResolved && activeTicket && (
                    <button
                      type="button"
                      onClick={() => reopenTicket(activeTicket.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-amber-500/10 hover:bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-500/25 transition-colors cursor-pointer"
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

                <form onSubmit={handleSubmit} className="flex items-center gap-2">
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    disabled={isInputLocked}
                    placeholder={
                      isInputLocked
                        ? 'Waiting for a live support agent...'
                        : queueStatus.isAssigned
                        ? 'Send message to live support agent...'
                        : 'Ask CGA AI Support...'
                    }
                    className={cn(
                      'flex-1 bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 rounded-2xl px-4 py-2.5 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-white/35 outline-none focus:border-[#009e42] transition-colors',
                      isInputLocked && 'opacity-60 cursor-not-allowed'
                    )}
                  />
                  <button
                    type="submit"
                    disabled={isInputLocked || !input.trim() || isSending || isAiTyping}
                    className="w-10 h-10 rounded-2xl bg-[#009e42] hover:bg-[#02b54d] disabled:opacity-35 disabled:cursor-not-allowed text-white flex items-center justify-center transition-all cursor-pointer shrink-0 shadow-md shadow-[#009e42]/20"
                    aria-label="Send message"
                  >
                    {isSending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  </button>
                </form>
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
