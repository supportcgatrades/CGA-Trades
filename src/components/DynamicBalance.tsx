import React from 'react';
import { cn } from '../lib/utils';

interface DynamicBalanceProps {
  value: string;
  className?: string;
  baseSizeMobile?: string;
  baseSizeDesktop?: string;
  containerClassName?: string;
}

type SizeTier = 'hero' | 'lg' | 'md' | 'sm';

function inferSizeTier(baseSizeMobile?: string, baseSizeDesktop?: string): SizeTier {
  const combined = `${baseSizeMobile || ''} ${baseSizeDesktop || ''}`.toLowerCase();
  if (
    combined.includes('32px') ||
    combined.includes('38px') ||
    combined.includes('text-4xl') ||
    combined.includes('text-5xl')
  ) {
    return 'hero';
  }
  if (combined.includes('text-3xl') || combined.includes('lg:text-4xl')) {
    return 'lg';
  }
  if (combined.includes('text-xl') || combined.includes('lg:text-2xl')) {
    return 'md';
  }
  return 'sm';
}

export function resolveDynamicBalanceClasses(
  value: string,
  baseSizeMobile?: string,
  baseSizeDesktop?: string
): { mobileClass: string; desktopClass: string } {
  const charCount = String(value || '').length;
  const tier = inferSizeTier(baseSizeMobile, baseSizeDesktop);

  if (tier === 'hero') {
    if (charCount <= 10) {
      return { mobileClass: 'text-[30px] sm:text-[34px]', desktopClass: 'lg:text-[38px]' };
    }
    if (charCount <= 12) {
      return { mobileClass: 'text-[26px] sm:text-[30px]', desktopClass: 'lg:text-[34px]' };
    }
    if (charCount <= 14) {
      return { mobileClass: 'text-[22px] sm:text-[26px]', desktopClass: 'lg:text-[30px]' };
    }
    if (charCount <= 17) {
      return { mobileClass: 'text-[18px] sm:text-[22px]', desktopClass: 'lg:text-[25px]' };
    }
    return { mobileClass: 'text-[15px] sm:text-[18px]', desktopClass: 'lg:text-[21px]' };
  }

  if (tier === 'lg') {
    if (charCount <= 10) {
      return { mobileClass: baseSizeMobile || 'text-2xl', desktopClass: baseSizeDesktop || 'lg:text-4xl' };
    }
    if (charCount <= 13) {
      return { mobileClass: 'text-xl', desktopClass: 'lg:text-3xl' };
    }
    if (charCount <= 16) {
      return { mobileClass: 'text-lg', desktopClass: 'lg:text-2xl' };
    }
    if (charCount <= 19) {
      return { mobileClass: 'text-base', desktopClass: 'lg:text-xl' };
    }
    return { mobileClass: 'text-sm', desktopClass: 'lg:text-lg' };
  }

  if (tier === 'md') {
    if (charCount <= 10) {
      return { mobileClass: baseSizeMobile || 'text-xl', desktopClass: baseSizeDesktop || 'lg:text-2xl' };
    }
    if (charCount <= 13) {
      return { mobileClass: 'text-lg', desktopClass: 'lg:text-xl' };
    }
    if (charCount <= 16) {
      return { mobileClass: 'text-base', desktopClass: 'lg:text-lg' };
    }
    return { mobileClass: 'text-sm', desktopClass: 'lg:text-base' };
  }

  // 'sm' default card tier
  if (charCount <= 10) {
    return { mobileClass: baseSizeMobile || 'text-lg', desktopClass: baseSizeDesktop || 'lg:text-2xl' };
  }
  if (charCount <= 13) {
    return { mobileClass: 'text-base', desktopClass: 'lg:text-xl' };
  }
  if (charCount <= 16) {
    return { mobileClass: 'text-sm', desktopClass: 'lg:text-lg' };
  }
  return { mobileClass: 'text-xs', desktopClass: 'lg:text-base' };
}

export const DynamicBalance: React.FC<DynamicBalanceProps> = ({
  value,
  className,
  baseSizeMobile,
  baseSizeDesktop,
  containerClassName,
}) => {
  const { mobileClass, desktopClass } = resolveDynamicBalanceClasses(
    value,
    baseSizeMobile,
    baseSizeDesktop
  );

  return (
    <div
      className={cn(
        'w-full max-w-full flex items-center justify-center overflow-visible min-h-[1.35em]',
        containerClassName
      )}
    >
      <p
        className={cn(
          'font-black tracking-tighter italic font-serif leading-none whitespace-nowrap tabular-nums transition-all duration-300',
          mobileClass,
          desktopClass,
          className
        )}
      >
        {value}
      </p>
    </div>
  );
};
