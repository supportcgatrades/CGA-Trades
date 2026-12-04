import React from 'react';
import { useLocation } from 'react-router-dom';
import { useChatbot } from '../../contexts/ChatbotContext';
import { cn } from '../../lib/utils';

interface ChatbotLauncherProps {
  id?: string;
  className?: string;
}

const ALLOWED_LAUNCHER_PATHS = new Set(['/', '/home', '/welcome']);

export default function ChatbotLauncher({ id, className }: ChatbotLauncherProps) {
  const { isOpen, openChat, unreadAgentCount, queueStatus } = useChatbot();
  const location = useLocation();

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    openChat();
  };

  const handleTouch = (e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
  };

  if (isOpen || !ALLOWED_LAUNCHER_PATHS.has(location.pathname)) {
    return null;
  }

  const hasAttentionDot = unreadAgentCount > 0 || queueStatus.isAssigned;

  return (
    <div id={id} className={cn('relative select-none flex justify-end pointer-events-auto', className)}>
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
