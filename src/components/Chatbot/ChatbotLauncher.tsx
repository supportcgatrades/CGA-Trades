import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { useChatbot } from '../../contexts/ChatbotContext';
import { useTheme } from '../../contexts/ThemeContext';
import { cn } from '../../lib/utils';

interface ChatbotLauncherProps {
  id?: string;
  className?: string;
}

const ALLOWED_LAUNCHER_PATHS = new Set(['/', '/home', '/welcome']);

export default function ChatbotLauncher({ id, className }: ChatbotLauncherProps) {
  const {
    isOpen,
    openChat,
    unreadAgentCount,
    queueStatus,
    showHomeIntroPopup,
    dismissHomeIntroPopup,
  } = useChatbot();
  const { isDark } = useTheme();
  const location = useLocation();
  const [isPopupExiting, setIsPopupExiting] = useState(false);
  const dismissExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (dismissExitTimerRef.current) {
        clearTimeout(dismissExitTimerRef.current);
        dismissExitTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!showHomeIntroPopup || isOpen) {
      setIsPopupExiting(false);
      return;
    }

    setIsPopupExiting(false);
    let hideDoneTimer: ReturnType<typeof setTimeout> | null = null;

    const autoHideTimer = setTimeout(() => {
      const prefersReducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (prefersReducedMotion) {
        dismissHomeIntroPopup();
        return;
      }

      setIsPopupExiting(true);
      hideDoneTimer = setTimeout(() => {
        setIsPopupExiting(false);
        dismissHomeIntroPopup();
      }, 280);
    }, 5500);

    return () => {
      clearTimeout(autoHideTimer);
      if (hideDoneTimer) clearTimeout(hideDoneTimer);
    };
  }, [showHomeIntroPopup, isOpen, dismissHomeIntroPopup]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    dismissHomeIntroPopup();
    openChat();
  };

  const handlePopupClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dismissHomeIntroPopup();
    openChat();
  };

  const handleDismissPopup = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setIsPopupExiting(true);
    if (dismissExitTimerRef.current) {
      clearTimeout(dismissExitTimerRef.current);
    }
    dismissExitTimerRef.current = setTimeout(() => {
      dismissExitTimerRef.current = null;
      setIsPopupExiting(false);
      dismissHomeIntroPopup();
    }, 240);
  };

  const handleTouch = (e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
  };

  if (isOpen || !ALLOWED_LAUNCHER_PATHS.has(location.pathname)) {
    return null;
  }

  const hasAttentionDot = unreadAgentCount > 0 || queueStatus.isAssigned;

  return (
    <div
      id={id}
      className={cn(
        'relative select-none flex items-center justify-end pointer-events-auto',
        showHomeIntroPopup && 'cga-chatbot-popup-enter',
        className
      )}
    >
      {showHomeIntroPopup && (
        <div
          role="dialog"
          aria-label="CGA Support Introduction"
          data-testid="chatbot-home-intro-popup"
          onClick={handlePopupClick}
          className={cn(
            'absolute right-[calc(100%+10px)] top-1/2 -translate-y-1/2 w-max max-w-[calc(100vw-5.75rem)] rounded-2xl px-3.5 py-2 cursor-pointer border backdrop-blur-md transition-colors z-20 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.28)] flex items-center gap-2',
            isDark
              ? 'bg-[#0b1510]/95 border-[#02d147]/35 text-white'
              : 'bg-white/95 border-[#009e42]/30 text-slate-900',
            isPopupExiting ? 'cga-chatbot-popup-exit' : 'cga-intro-text-slide'
          )}
        >
          <span
            className={cn(
              'text-[11.5px] sm:text-xs font-semibold leading-tight whitespace-nowrap truncate',
              isDark ? 'text-slate-100' : 'text-slate-800'
            )}
          >
            Chat with us for guidance.
          </span>
          <button
            type="button"
            onClick={handleDismissPopup}
            aria-label="Dismiss support message"
            className="p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <X size={13} />
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={handleClick}
        onTouchStart={handleTouch}
        onTouchMove={handleTouch}
        onTouchEnd={handleTouch}
        data-testid="chatbot-launcher-btn"
        className="cga-chatbot-launcher-btn w-12 h-12 md:w-14 md:h-14 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center cursor-pointer relative touch-manipulation z-10 pointer-events-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-[#02d147] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent"
        title="Open CGA Customer Support"
        aria-label="Open CGA customer support chat"
      >
        <svg
          viewBox="0 0 32 32"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          focusable="false"
          className="w-7 h-7 md:w-[30px] md:h-[30px] pointer-events-none select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)]"
        >
          <path
            d="M7.5 6.5H24.5C26.433 6.5 28 8.067 28 10V18.5C28 20.433 26.433 22 24.5 22H12.4C11.95 22 11.52 22.16 11.18 22.45L7.45 25.65C6.78 26.22 5.75 25.7 5.82 24.82L6.05 21.82C4.84 21.25 4 20.02 4 18.5V10C4 8.067 5.567 6.5 7.5 6.5Z"
            fill="rgba(255, 255, 255, 0.14)"
            stroke="#ffffff"
            strokeWidth="1.95"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle
            cx="11.2"
            cy="14.25"
            r="1.65"
            fill="#ffffff"
            className="cga-chat-dot cga-chat-dot-1"
          />
          <circle
            cx="16"
            cy="14.25"
            r="1.65"
            fill="#ffffff"
            className="cga-chat-dot cga-chat-dot-2"
          />
          <circle
            cx="20.8"
            cy="14.25"
            r="1.65"
            fill="#ffffff"
            className="cga-chat-dot cga-chat-dot-3"
          />
        </svg>

        {hasAttentionDot && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 pointer-events-none"
          >
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80" />
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#02d147] border-2 border-white" />
          </span>
        )}
      </button>
    </div>
  );
}
