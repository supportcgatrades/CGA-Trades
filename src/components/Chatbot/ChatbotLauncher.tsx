import React from 'react';
import { motion } from 'motion/react';
import { Bot } from 'lucide-react';
import { useChatbot } from '../../contexts/ChatbotContext';
import { cn } from '../../lib/utils';

interface ChatbotLauncherProps {
  id?: string;
  className?: string;
}

export default function ChatbotLauncher({ id, className }: ChatbotLauncherProps) {
  const { isOpen, openChat, unreadAgentCount, queueStatus } = useChatbot();

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    openChat();
  };

  const handleTouch = (e: React.TouchEvent<HTMLButtonElement>) => {
    e.stopPropagation();
  };

  if (isOpen) return null;

  const hasAttentionDot = unreadAgentCount > 0 || queueStatus.isAssigned;

  return (
    <div id={id} className={cn('relative select-none flex justify-end pointer-events-auto', className)}>
      <button
        type="button"
        onClick={handleClick}
        onTouchStart={handleTouch}
        onTouchMove={handleTouch}
        onTouchEnd={handleTouch}
        className="w-12 h-12 md:w-14 md:h-14 min-w-[48px] min-h-[48px] rounded-full bg-[#009e42] hover:bg-[#02b54d] active:scale-95 text-white flex items-center justify-center cursor-pointer relative shadow-[0_6px_18px_rgba(0,158,66,0.45)] hover:shadow-[0_8px_24px_rgba(0,158,66,0.6)] border border-emerald-300/30 transition-all touch-manipulation z-10 pointer-events-auto"
        title="Open CGA AI Support"
        aria-label="Open CGA AI Support"
      >
        <motion.div
          animate={{ y: [0, -3, 0] }}
          transition={{
            duration: 3.5,
            repeat: Infinity,
            repeatType: 'reverse',
            ease: 'easeInOut',
          }}
          className="w-full h-full flex items-center justify-center pointer-events-none relative"
        >
          <Bot className="w-6 h-6 md:w-7 md:h-7 text-white stroke-[2.2]" />
          <span className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-white text-[#009e42] flex items-center justify-center text-[7px] font-black shadow-sm border border-[#009e42]/30">
            AI
          </span>
        </motion.div>

        {hasAttentionDot && (
          <span className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 pointer-events-none">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-80" />
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-400 border-2 border-white" />
          </span>
        )}
      </button>
    </div>
  );
}
