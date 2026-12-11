import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Globe, Search, X } from 'lucide-react';
import { Country, filterCountries } from '../constants/countries';
import { useTheme } from '../contexts/ThemeContext';
import { cn } from '../lib/utils';

interface CountrySelectorPanelProps {
  onSelect: (country: Country) => void;
  selectedCode?: string | null;
  onClose?: () => void;
  searchTerm?: string;
  onSearchTermChange?: (value: string) => void;
  showHandle?: boolean;
  autoFocusSearch?: boolean;
  className?: string;
  listClassName?: string;
  onTitleOrHandleClick?: () => void;
}

export function CountrySelectorPanel({
  onSelect,
  selectedCode,
  onClose,
  searchTerm: controlledSearch,
  onSearchTermChange,
  showHandle = true,
  autoFocusSearch = false,
  className,
  listClassName,
  onTitleOrHandleClick,
}: CountrySelectorPanelProps) {
  const [internalSearch, setInternalSearch] = useState('');
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark';

  const searchValue = controlledSearch !== undefined ? controlledSearch : internalSearch;
  const setSearchValue = (value: string) => {
    if (onSearchTermChange) {
      onSearchTermChange(value);
    }
    if (controlledSearch === undefined) {
      setInternalSearch(value);
    }
  };

  const filteredCountries = useMemo(() => filterCountries(searchValue), [searchValue]);
  const normalizedSelectedCode = selectedCode?.trim().toUpperCase() || '';

  return (
    <div
      className={cn(
        'relative flex flex-col w-full rounded-[26px] border shadow-2xl overflow-hidden transition-colors duration-200',
        isDark
          ? 'bg-[#11141b] border-white/10 text-white shadow-black/60'
          : 'bg-white border-slate-200/90 text-slate-900 shadow-slate-900/15',
        className
      )}
    >
      {/* Top Drag Handle & Header */}
      <div className="relative px-4 sm:px-6 pt-3 pb-3 sm:pt-3.5 sm:pb-4 shrink-0">
        {showHandle && (
          <div className="flex justify-center mb-3">
            <div
              onClick={onTitleOrHandleClick}
              className={cn(
                'w-9 h-1 rounded-full transition-colors',
                isDark ? 'bg-white/20' : 'bg-slate-200',
                onTitleOrHandleClick && 'cursor-pointer'
              )}
            />
          </div>
        )}

        <div className="relative flex items-center justify-center min-h-[28px]">
          <h2
            onClick={onTitleOrHandleClick}
            className={cn(
              'text-lg sm:text-xl font-bold tracking-tight text-center select-none',
              isDark ? 'text-white' : 'text-slate-900',
              onTitleOrHandleClick && 'cursor-pointer'
            )}
          >
            Select Country
          </h2>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close country selector"
              className={cn(
                'absolute right-0 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center transition-colors cursor-pointer',
                isDark
                  ? 'text-white/60 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              )}
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Search Input */}
        <div className="relative mt-4">
          <Search
            size={18}
            aria-hidden="true"
            className={cn(
              'absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors',
              isDark ? 'text-white/40' : 'text-slate-400'
            )}
          />
          <input
            type="text"
            value={searchValue}
            onChange={(e) => setSearchValue(e.target.value)}
            placeholder="Search for Country"
            aria-label="Search for Country"
            autoFocus={autoFocusSearch}
            className={cn(
              'w-full h-12 pl-11 pr-10 rounded-xl border text-sm font-medium outline-none transition-all duration-150',
              isDark
                ? 'bg-white/[0.04] border-white/10 text-white placeholder:text-white/35 focus:border-[#009e42]/70 focus:bg-white/[0.07] focus:ring-2 focus:ring-[#009e42]/20'
                : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-[#009e42] focus:ring-2 focus:ring-[#009e42]/15'
            )}
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => setSearchValue('')}
              aria-label="Clear country search"
              className={cn(
                'absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer',
                isDark
                  ? 'text-white/45 hover:text-white hover:bg-white/10'
                  : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
              )}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable 3-Column Country Grid */}
      <div
        className={cn(
          'flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 pb-5 sm:pb-6 pt-1 scroll-smooth',
          listClassName
        )}
      >
        {filteredCountries.length > 0 ? (
          <div className="grid grid-cols-2 min-[340px]:grid-cols-3 gap-2.5 sm:gap-3">
            {filteredCountries.map((country) => {
              const isSelected = normalizedSelectedCode === country.code.toUpperCase();
              return (
                <button
                  key={country.code}
                  type="button"
                  onClick={() => onSelect(country)}
                  title={country.name}
                  aria-label={`${country.name} (${country.displayCode})`}
                  aria-pressed={isSelected}
                  className={cn(
                    'group flex items-center justify-center gap-2 min-h-[46px] sm:min-h-[50px] px-2.5 py-2.5 sm:px-3 sm:py-3 rounded-xl border transition-all duration-150 select-none cursor-pointer touch-manipulation active:scale-[0.97]',
                    isSelected
                      ? isDark
                        ? 'bg-[#009e42]/15 border-[#009e42] text-white ring-1 ring-[#009e42]/40'
                        : 'bg-[#009e42]/10 border-[#009e42] text-slate-900 ring-1 ring-[#009e42]/30'
                      : isDark
                        ? 'bg-white/[0.04] border-white/[0.06] text-white/90 hover:bg-white/[0.09] hover:border-white/20'
                        : 'bg-[#f4f5f8] border-transparent text-slate-800 hover:bg-[#e9ecf2] hover:border-slate-200/80'
                  )}
                >
                  <span
                    className="text-lg sm:text-xl leading-none shrink-0 select-none"
                    role="img"
                    aria-hidden="true"
                  >
                    {country.flag}
                  </span>
                  <span className="text-xs sm:text-sm font-semibold tracking-wide whitespace-nowrap">
                    {country.displayCode}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div
            className={cn(
              'py-12 px-4 text-center rounded-2xl border flex flex-col items-center justify-center gap-2.5',
              isDark
                ? 'bg-white/[0.02] border-white/10 text-white/60'
                : 'bg-slate-50 border-slate-200/80 text-slate-500'
            )}
          >
            <div
              className={cn(
                'w-11 h-11 rounded-full flex items-center justify-center',
                isDark ? 'bg-white/5 text-white/60' : 'bg-white text-slate-400 border border-slate-200'
              )}
            >
              <Globe size={20} />
            </div>
            <div className={cn('text-sm font-bold', isDark ? 'text-white' : 'text-slate-900')}>
              No countries found
            </div>
            <p className="text-xs max-w-xs opacity-80">
              No countries matched &ldquo;{searchValue.trim()}&rdquo;.
            </p>
            <button
              type="button"
              onClick={() => setSearchValue('')}
              className="mt-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-[#009e42] hover:bg-[#009e42]/10 transition-colors cursor-pointer"
            >
              Clear search
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface CountrySelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (country: Country) => void;
  selectedCode?: string | null;
  zIndexClassName?: string;
}

export function CountrySelectorModal({
  isOpen,
  onClose,
  onSelect,
  selectedCode,
  zIndexClassName = 'z-[1200]',
}: CountrySelectorModalProps) {
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setSearchTerm('');
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className={cn(
            'fixed inset-0 flex items-end sm:items-center justify-center p-0 sm:p-4',
            zIndexClassName
          )}
          role="dialog"
          aria-modal="true"
          aria-label="Select Country"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full sm:max-w-[480px]"
          >
            <CountrySelectorPanel
              selectedCode={selectedCode}
              searchTerm={searchTerm}
              onSearchTermChange={setSearchTerm}
              onClose={onClose}
              onSelect={(country) => {
                setSearchTerm('');
                onSelect(country);
              }}
              className="rounded-b-none sm:rounded-b-[26px] max-h-[85dvh] sm:max-h-[82vh]"
              listClassName="max-h-[64dvh] sm:max-h-[58vh]"
            />
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
