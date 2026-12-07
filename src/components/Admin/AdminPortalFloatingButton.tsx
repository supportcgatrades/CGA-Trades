import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useChatbot } from '../../contexts/ChatbotContext';
import { cn } from '../../lib/utils';

const ALLOWED_LAUNCHER_PATHS = new Set(['/', '/home']);
const CGA_LOGO_URL = 'https://i.imgur.com/nRbbYnS.png';

export default function AdminPortalFloatingButton() {
  const { isPrimaryCipher, hasDelegatedAdminAccess } = useAuth();
  const { isDark } = useTheme();
  const { isOpen: isChatbotOpen } = useChatbot();
  const location = useLocation();
  const navigate = useNavigate();

  if (
    isPrimaryCipher ||
    !hasDelegatedAdminAccess ||
    isChatbotOpen ||
    !ALLOWED_LAUNCHER_PATHS.has(location.pathname)
  ) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        navigate('/cipher');
      }}
      data-testid="delegated-admin-floating-btn"
      title="Open Admin Portal"
      aria-label="Open Admin Portal"
      className={cn(
        'w-12 h-12 md:w-14 md:h-14 min-w-[48px] min-h-[48px] rounded-full flex items-center justify-center cursor-pointer relative touch-manipulation pointer-events-auto transition-transform duration-150 active:scale-95 hover:scale-105 border focus:outline-none focus-visible:ring-2 focus-visible:ring-[#02d147] focus-visible:ring-offset-2 focus-visible:ring-offset-transparent',
        isDark
          ? 'bg-[#0b131d]/95 border-[#02d147]/45 shadow-[0_12px_28px_-6px_rgba(2,209,71,0.35)] hover:border-[#02d147]/80'
          : 'bg-white/95 border-[#009e42]/35 shadow-[0_10px_24px_-6px_rgba(0,158,66,0.28)] hover:border-[#009e42]/70'
      )}
    >
      <img
        src={CGA_LOGO_URL}
        alt="CGA Admin Portal"
        className="w-7 h-7 md:w-8 md:h-8 object-contain pointer-events-none select-none"
      />
      <span
        aria-hidden="true"
        className="absolute -top-0.5 -right-0.5 flex h-3.5 w-3.5 pointer-events-none"
      >
        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
        <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-[#02d147] border-2 border-white" />
      </span>
    </button>
  );
}
