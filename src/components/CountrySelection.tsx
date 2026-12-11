import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Country } from '../constants/countries';
import { CountrySelectorPanel } from './CountrySelectorPanel';
import Footer from './Footer';
import { useTheme } from '../contexts/ThemeContext';
import { cn } from '../lib/utils';

export default function CountrySelection() {
  const navigate = useNavigate();
  const location = useLocation();
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark';

  // Extract referral code if present in the URL
  const queryParams = new URLSearchParams(location.search);
  const refCode = queryParams.get('ref');

  const storedCode = (() => {
    try {
      const raw = localStorage.getItem('cga_signup_country') || sessionStorage.getItem('cga_signup_country');
      if (raw) {
        const parsed = JSON.parse(raw);
        return parsed?.countryCode || parsed?.code || null;
      }
    } catch {
      return null;
    }
    return null;
  })();

  const handleSelectCountry = (country: Country) => {
    const signupContext = {
      countryName: country.name,
      countryCode: country.code,
      countryFlag: country.flag,
      displayCode: country.displayCode,
      name: country.name,
      code: country.code,
      flag: country.flag,
    };

    try {
      localStorage.setItem('cga_signup_country', JSON.stringify(signupContext));
      sessionStorage.setItem('cga_signup_country', JSON.stringify(signupContext));
      sessionStorage.setItem('cga_country_confirmed_session', 'true');
    } catch (e) {
      console.warn('Storage quota / error saving selected country:', e);
    }

    // Immediately navigate to the existing CGA signup form, preserving referral code if present
    if (refCode) {
      navigate(`/signup?ref=${encodeURIComponent(refCode)}`);
    } else {
      navigate('/signup');
    }
  };

  return (
    <div
      className={cn(
        'min-h-[100dvh] flex flex-col justify-between transition-colors duration-300',
        isDark ? 'bg-[#050608] text-white' : 'bg-slate-50 text-slate-900'
      )}
    >
      {/* Background ambient lighting */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <div
          className={cn(
            'absolute -top-32 left-1/2 -translate-x-1/2 w-[700px] h-[350px] rounded-full blur-[140px] opacity-30',
            isDark ? 'bg-primary/20' : 'bg-primary/10'
          )}
        />
        <div
          className={cn(
            'absolute top-1/3 right-10 w-[450px] h-[450px] rounded-full blur-[160px] opacity-20',
            isDark ? 'bg-secondary/15' : 'bg-secondary/10'
          )}
        />
      </div>

      {/* Main Content Area - No Navigation Bar */}
      <main className="relative z-10 flex-1 w-full max-w-[520px] mx-auto px-4 sm:px-6 pt-8 sm:pt-12 pb-14 flex flex-col items-center justify-center">
        {/* Minimal CGA Branding */}
        <div
          className="mb-5 sm:mb-6 group cursor-pointer"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <img
            src="https://i.imgur.com/nRbbYnS.png"
            alt="CGA Logo"
            className="h-12 sm:h-14 w-auto object-contain drop-shadow-[0_4px_20px_rgba(0,158,66,0.25)] transition-transform duration-300 group-hover:scale-105"
          />
        </div>

        <CountrySelectorPanel
          selectedCode={storedCode}
          onSelect={handleSelectCountry}
          className="max-h-[72dvh] sm:max-h-[74vh]"
          listClassName="max-h-[54dvh] sm:max-h-[56vh]"
        />
      </main>

      {/* Existing CGA Footer */}
      <Footer />
    </div>
  );
}
