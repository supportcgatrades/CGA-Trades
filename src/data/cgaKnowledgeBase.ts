/**
 * Centralized, codebase-grounded Knowledge Base & Regional Rule Evaluators
 * for Capital Growth Alliance (CGA).
 *
 * Pure TypeScript (no DOM-only or Firebase client imports) so both server.ts
 * and React frontend components share one single authoritative source of truth.
 */

export interface KnowledgeSection {
  id: string;
  title: string;
  route?: string;
  summary: string;
  facts: string[];
}

export const CGA_KNOWLEDGE_SECTIONS: KnowledgeSection[] = [
  {
    id: 'general',
    title: 'Capital Growth Alliance (CGA) Overview, Slogan & Operating Model',
    route: '/home',
    summary:
      'Capital Growth Alliance (CGA / CGA Trades — https://www.cgatrades.com) is an AI-assisted multi-asset digital investment, securities, retirement, lending, and token platform built around the slogan "You Invest, We Trade, You Earn."',
    facts: [
      'Official Website: https://www.cgatrades.com • Company Slogan: "You Invest, We Trade, You Earn." (Founder philosophy: "You Invest • We Manage • You Earn", founded by Anthony Willis).',
      'Operating Model: Combines active individual client investment accounts with institutional-grade trade execution routed through No-Dealing Desk (NDD) Straight Through Processing (STP) liquidity partners across Forex, Cryptocurrencies, Commodities, and Global Stocks/Instruments, monitored continuously with 24/7 Human Oversight (0.0% unmonitored trading).',
      'CGA offers two switchable interface modes: CGA Lite (streamlined classic portal) and CGA Beta (enhanced workspace with interactive market tickers and customizable home blocks).',
      'On mobile, users can pull down from the top of the screen to switch between CGA Lite and CGA Beta ("Switch to CGA Beta" / "Switch to CGA Lite").',
      'All core balances, investments, referrals, security PINs, and regional rules are synced across Lite and Beta in real time.',
    ],
  },
  {
    id: 'investment_plans',
    title: 'Investment Plans, Regional Limits & Risk Disclosure',
    route: '/invest',
    summary:
      'Three tiered 24-hour investment plans (Regular, Premium, Elite) with region-specific minimums determined strictly by the user’s registered account country. Plan yields reflect configured cycle structures and are not guaranteed profits.',
    facts: [
      'Nigeria Registered Accounts — Regular Plan: $100 – $90,000 ($10 minimum in CGA Lite mode, $100 minimum in CGA Beta mode). Premium Plan: $100,000 – $900,000. Elite Plan: $1,000,000 – $50,000,000.',
      'International (Non-Nigeria) Registered Accounts — Regular Plan: $100 – $90,000. Premium Plan: $100,000 – $900,000. Elite Plan: $1,000,000 – $50,000,000.',
      'Configured Base Plan Cycle Rates (when no bot or admin override supersedes): Regular = 2.0% weekday / 1.0% weekend; Premium = 2.5% weekday / 1.5% weekend; Elite = 3.0% weekday / 1.5% weekend.',
      'Minimum plan withdrawal thresholds: Regular $3, Premium $15,000, Elite $30,000.',
      'Cycle duration is 24 hours per harvest cycle; active AI bots or individual admin ROI overrides can set specific effective daily ROI rates.',
      'Risk & No-Guarantee Policy: CGA Trades never guarantees fixed profits; financial market trading carries inherent market risk and returns reflect active cycle performance.',
      'Compounding allows reinvesting Available Balance into active Investment Assets (minimum compoundable threshold depends on earned ROI / plan rules). Auto-compound can also be toggled for scheduled daily reinvestment.',
    ],
  },
  {
    id: 'deposits_payments',
    title: 'Deposits & Regional Payment Methods',
    route: '/fund/deposit',
    summary:
      'Payment options depend strictly on the user’s registered account country (never overridden by IP or phone code).',
    facts: [
      'Nigeria Accounts: OPay Bank Transfer ONLY (displayed securely inside the official Fund / Deposit or Invest payment screen, converted at the live platform NGN/USD rate) plus Crypto (Bitcoin BTC Native and USDT TRON TRC20). Nigerian users never need to request a dedicated bank account and must NEVER send money to any unverified or personal third-party bank account.',
      'International (Non-Nigeria) Accounts: Crypto (Bitcoin BTC Native and USDT TRON TRC20) displayed inside the official app payment screen AND requesting dedicated bank transfer details via the Request Bank Transfer Details option or CGA Support.',
      'Deposit Minimums: $10 minimum for Nigerian users in CGA Lite mode; $100 minimum for Nigerian users in CGA Beta mode and all International users. Approved deposits credit Funding Balance (users must still activate a plan on /invest to earn ROI).',
      'Security Policy for Wallet & Bank Details: Never display raw crypto wallet addresses or bank account numbers in chat; direct users to copy verified payment details strictly inside the official /fund/deposit or /invest payment screen.',
      'USDT ERC20 and BEP20 are strictly NOT supported. Sending crypto on the wrong network results in permanent loss of funds.',
      'Opening a Request Bank Transfer Details chat never marks any payment as paid or approved; the user must receive details from support, complete the transfer, and submit their Transaction ID and tap "I\'ve paid" for verification (typically 15–45 minutes).',
    ],
  },
  {
    id: 'withdrawals',
    title: 'Withdrawal Schedule, Fees & Settlement Rules',
    route: '/fund/withdraw',
    summary:
      'Withdrawals follow an official weekday processing schedule (Monday 9:00 AM – Friday 4:00 PM GMT+1), evaluated dynamically and converted to the user’s local regional timezone.',
    facts: [
      'Official operational withdrawal window: Monday 9:00 AM to Friday 4:00 PM GMT+1 (WAT). Closed on Saturdays and Sundays.',
      'International users should always see the schedule converted into their own local regional timezone alongside live Open/Closed portal status.',
      'Main Available Balance withdrawals on /fund/withdraw require a $200 minimum threshold, carry a 20% withdrawal fee, and require a configured withdrawal destination (crypto wallet or eligible Nigeria bank details) plus Transaction PIN verification when set.',
      'Rewards Cashback Balance on the Rewards page (/rewards) can be withdrawn separately with a $10.00 minimum threshold.',
    ],
  },
  {
    id: 'bonuses_rewards',
    title: 'Welcome Bonus, 300% Investment Bonus, 5% Referral & Tiered Milestone Bonuses',
    route: '/rewards',
    summary:
      'Distinguishes the $10 Welcome Bonus, 300% Investment Multiplier, 2% Activation Cashback, 5% Referral Commission, and Tiered Referral Milestone Bonuses.',
    facts: [
      '$10 Welcome Bonus: Credited upon account registration and email verification (or Google profile completion). On the user’s first investment activation, the $10 welcome bonus covers the $10 AI Bot Activation fee automatically without deducting from deposited funds.',
      '300% Investment Bonus: Eligible investments receive a 300% (3x) asset multiplier applied when approved/activated by administration, expanding the active earning asset base. Eligible investments also earn a 2.00% claimable investment reward on the Rewards page (/rewards).',
      '5% Referral Bonus (Per-Partner Commission): When someone registers using your referral code/link and activates their first investment, you earn a 5% bonus based on their investment amount, claimable via Referrals (/referrals) or Rewards (/rewards).',
      'Tiered Referral Milestone Bonuses (Distinct from the 5% commission): Reaching cumulative active referral thresholds unlocks extra milestone bonuses: 15 referrals = $20, 30 referrals = $45, 50 referrals = $90, 100 referrals = $240, 250 referrals = $500, and 500 referrals = $1,500.',
      'Accuracy Rule: Never confuse the 5% per-referral commission with Tiered Referral Milestone Bonuses, and never tell a user a bonus has been credited unless verified account state confirms it.',
    ],
  },
  {
    id: 'dashboard_transfers',
    title: 'Dashboard, ROI Countdown & P2P Quick Transfer',
    route: '/dashboard',
    summary:
      'Central portfolio hub displaying live asset balances, daily ROI cycle progress, compounding, P2P transfers, and transaction ledger.',
    facts: [
      'Three distinct Dashboard balances: Total Invested / Total Assets (capital actively deployed in plans; generates daily ROI and is not directly withdrawable), Funding Balance (liquid deposits ready to invest, buy tokens, or transfer), and Available Balance (harvested ROI profits eligible for withdrawal or compounding).',
      'Quick Transfer (CGA Beta) allows sending funds internally between your own wallets or P2P to another CGA user via their 8-digit Public ID, protected by Transaction PIN.',
      'All deposits, withdrawals, investments, ROI harvests, compounds, bonuses, and P2P transfers appear in Transaction History with status badges.',
    ],
  },
  {
    id: 'rewards_points_spin',
    title: 'Rewards Hub, Daily Points & Spin & Win',
    route: '/daily-points',
    summary:
      'Gamified loyalty tools including 2% cashback rewards, Daily Check-in Points, and Spin & Win.',
    facts: [
      'Daily Check-in earns +1 Daily Point (PTS) per 24h: on /rewards exchange PTS to USD Reward Balance at $0.10/point (minimum $10.00 to withdraw rewards); on /daily-points convert 10+ PTS into CGA Token (1 PTS = 10 TWN).',
      'Spin & Win (/spin): $1.00 entry per spin deducted from Available Balance (or Reward Balance if Available is below $1). Segments include Free Spin (no deduction), $1, $10, iPhone 17 Pro Max, MacBook Pro, $2,000, $5,000, and Try Again.',
    ],
  },
  {
    id: 'token_mining_ai_multiplier',
    title: 'CGA Token (TWN), Mining, AI Marketplace & Asset Multiplier',
    route: '/token',
    summary:
      'Ecosystem utility modules for TWN token trading, cloud mining, AI trading bots, and 3x asset scaling.',
    facts: [
      'CGA Token Portal (/token): Manage TWN token balance, view live valuation, buy/sell/swap tokens, and review conversion history.',
      'Mining Portal (/mining): Activate and upgrade cloud hash-rate mining tiers to earn mining yields.',
      'AI Marketplace (/ai-marketplace): Unlock AI trading bots (Free AI Bot, AI 1.8, AI 2.0, AI 2.5, AI 3.0) to optimize automated daily ROI performance.',
      'Asset Multiplier Upgrade (/multiplier-upgrade): Legacy 3.0x portfolio scaling framework paying gradual daily 0.5% ROI cycles until upgraded cap completion.',
    ],
  },
  {
    id: 'markets_retirement_loans',
    title: 'Markets & Securities, 401(k) Retirement & Loans',
    route: '/markets',
    summary:
      'Expanded financial services including Stocks, Bonds, Mutual Funds, 401(k) retirement accounts, and CGA credit loans.',
    facts: [
      'Markets & Securities (/markets/stocks, /markets/bonds, /markets/mutual-funds, /markets/portfolio, /markets/orders, /markets/watchlist): Place market, limit, or stop orders and monitor holdings.',
      'CGA 401(k) Retirement (/retirement): Dedicated retirement ledger supporting contributions, strategy allocations, and an annual 20% CGA bonus upon 12-month eligibility.',
      'CGA Loans (/loans): Multi-step loan application, review tracking, approved offer acceptance, and repayment history.',
    ],
  },
  {
    id: 'verification_security_support',
    title: 'Account Verification, Security Infrastructure, Portfolio Monitoring & Support',
    route: '/help',
    summary:
      'Verification, institutional security protocols (CGA_SECURED_ENDPOINT_1024, AES-256, 2FA, cold storage), 24/7 human oversight, and official support channels.',
    facts: [
      'Technical Security Infrastructure: CGA Trades utilizes CGA_SECURED_ENDPOINT_1024 secured endpoints, AES-256 & bank-grade SSL encryption, multi-signature cold storage for digital assets, Two-Factor Authentication (2FA) & Transaction PIN authorization, real-time Portfolio Monitoring, and 24/7 Human Oversight (0.0% unmonitored trading).',
      'Verification: Email verification is required after registration; Google users also complete their phone number and country profile before unlocking restricted investment/funding actions.',
      'Security & Settings (/settings): Set or update Transaction PIN, manage notification preferences, switch theme/language, and authorize unrecognized devices.',
      'Support Center (/help): Submit support tickets with attachments (up to 3 MB total), view ticket history, email Executive Support (support.cgatrades@gmail.com) or Operations (capitalgrowthalliance@gmail.com), or chat live right here in CGA Support.',
      'Security Policy: CGA Support and CGA AI will NEVER ask for your password, Transaction PIN, OTP, or recovery phrase.',
    ],
  },
  {
    id: 'partners',
    title: 'Global Liquidity, Payment & Technology Partners (11 Official Partners)',
    route: '/partners',
    summary:
      'CGA Trades collaborates with 11 global exchanges, brokers, payment fintechs, and charting providers.',
    facts: [
      'Official Partners (11): Binance, TradingView, Headway, Exness, OANDA, Coinbase, KuCoin, OKX, IC Markets, OctaFX, and OPay (Payment & Fintech Partner, Est. 2018, partnered since 2022).',
      'We trade with No-Dealing Desk (NDD) brokers: Straight Through Processing (STP) routing client orders directly to liquidity providers, solidified by our liquidity pool on Binance Swap Pool Web3 built on Coinbase, KuCoin, and OKX.',
    ],
  },
  {
    id: 'regulatory_compliance',
    title: 'Global Regulatory, Corporate Compliance & Investor Protection',
    route: '/regulatory-compliance',
    summary:
      'International compliance jurisdictions, Nigeria CAC/SEC/NAICOM frameworks, independent verification, and investor protection assurance.',
    facts: [
      'International Jurisdictions: USA (SEC/FINRA frameworks), UK (FCA), UAE (SCA/DFSA/FSRA), Canada (CSA), Australia (ASIC), Singapore (MAS), Switzerland (FINMA), Spain (CNMV), Italy (CONSOB), Portugal (CMVM), Kuwait (CMA), and Nigeria.',
      'Nigeria Compliance Context: Corporate Affairs Commission (CAC) corporate entity registration (which establishes legal corporate incorporation and is distinct from specialized financial-services licensing), alongside reference alignment with SEC Nigeria (Securities and Exchange Commission) capital market standards and NAICOM (National Insurance Commission) risk/indemnity frameworks.',
      'Institutional Assurance: Maintained through independent verification readiness, segregated balance accounting, internal reserve protocols, and 24/7 Human Oversight.',
    ],
  },
  {
    id: 'navigation_public_pages',
    title: 'Platform Navigation & Public Information Pages',
    route: '/guide',
    summary:
      'Educational, community, and legal compliance pages accessible across CGA.',
    facts: [
      'Key pages: User Guide (/guide), FAQ (/faq), About CGA (/about), How CGA Works (/how-it-works), Partners (/partners), Investor Reviews (/reviews), Top Investors (/top-investors), Join Our Community (/join-us), Terms (/terms), Privacy (/privacy), AML Policy (/aml), Regulatory Compliance (/regulatory-compliance).',
    ],
  },
];

const COUNTRY_DEFAULT_TIMEZONES: Record<string, string> = {
  NG: 'Africa/Lagos',
  GH: 'Africa/Accra',
  KE: 'Africa/Nairobi',
  ZA: 'Africa/Johannesburg',
  GB: 'Europe/London',
  UK: 'Europe/London',
  US: 'America/New_York',
  CA: 'America/Toronto',
  AU: 'Australia/Sydney',
  IN: 'Asia/Kolkata',
  SG: 'Asia/Singapore',
  AE: 'Asia/Dubai',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
  ES: 'Europe/Madrid',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  BR: 'America/Sao_Paulo',
  MX: 'America/Mexico_City',
  JP: 'Asia/Tokyo',
  PH: 'Asia/Manila',
  PK: 'Asia/Karachi',
  KW: 'Asia/Kuwait',
};

export function isNigeriaProfile(profile?: any | null, countryOverride?: string, codeOverride?: string): boolean {
  const c = String(
    countryOverride ||
      profile?.country ||
      profile?.countryName ||
      profile?.registered_country ||
      profile?.account_country ||
      ''
  )
    .trim()
    .toLowerCase();
  const cd = String(
    codeOverride ||
      profile?.country_code ||
      profile?.countryCode ||
      profile?.registered_country_code ||
      profile?.isoCode ||
      ''
  )
    .trim()
    .toUpperCase();

  if (cd === 'NG' || cd === 'NGA') return true;
  if (c === 'nigeria' || c === 'the federal republic of nigeria' || c === 'ng' || c === 'nga') return true;
  return false;
}

export interface LivePlanSummary {
  id: string;
  name: string;
  min: number;
  max: number;
  weekdayRoi: number;
  weekendRoi: number;
  cycleDurationHours: number;
  minWithdrawal: number;
  activeStatus: boolean;
}

const DEFAULT_PLAN_DEFINITIONS: LivePlanSummary[] = [
  {
    id: 'regular',
    name: 'Regular Plan',
    min: 100,
    max: 90000,
    weekdayRoi: 0.02,
    weekendRoi: 0.01,
    cycleDurationHours: 24,
    minWithdrawal: 3,
    activeStatus: true,
  },
  {
    id: 'premium',
    name: 'Premium Plan',
    min: 100000,
    max: 900000,
    weekdayRoi: 0.025,
    weekendRoi: 0.015,
    cycleDurationHours: 24,
    minWithdrawal: 15000,
    activeStatus: true,
  },
  {
    id: 'elite',
    name: 'Elite Plan',
    min: 1000000,
    max: 50000000,
    weekdayRoi: 0.03,
    weekendRoi: 0.015,
    cycleDurationHours: 24,
    minWithdrawal: 30000,
    activeStatus: true,
  },
];

export function resolveLiveRegionalPlans(
  plans?: any[] | null,
  profile?: any | null,
  interfaceMode: 'lite' | 'beta' = 'lite'
): LivePlanSummary[] {
  const isNigeria = isNigeriaProfile(profile);
  const sourcePlans = Array.isArray(plans) && plans.length > 0 ? plans : DEFAULT_PLAN_DEFINITIONS;

  const normalized = sourcePlans.map((raw: any): LivePlanSummary => {
    const id = String(raw?.id || raw?.name || '').toLowerCase();
    const fallback =
      DEFAULT_PLAN_DEFINITIONS.find((d) => id.includes(d.id)) || DEFAULT_PLAN_DEFINITIONS[0];

    const weekdayRoi = Number(
      raw?.weekday_roi !== undefined
        ? raw.weekday_roi
        : raw?.weekdayRoi !== undefined
        ? raw.weekdayRoi
        : raw?.roi !== undefined
        ? raw.roi
        : fallback.weekdayRoi
    );
    const weekendRoi = Number(
      raw?.weekend_roi !== undefined
        ? raw.weekend_roi
        : raw?.weekendRoi !== undefined
        ? raw.weekendRoi
        : raw?.roi !== undefined
        ? Number(raw.roi) * 0.6
        : fallback.weekendRoi
    );

    const rawMin = Number(raw?.min ?? fallback.min);
    const adjustedMin =
      id.includes('regular')
        ? isNigeria && interfaceMode === 'lite'
          ? 10
          : isNigeria
          ? Math.max(100, rawMin)
          : rawMin
        : rawMin;

    const rawMax = Number(raw?.max ?? fallback.max);
    const cappedMax = id.includes('elite') ? Math.min(rawMax, 50000000) : rawMax;

    return {
      id: String(raw?.id || fallback.id),
      name: String(raw?.name || fallback.name),
      min: adjustedMin,
      max: cappedMax,
      weekdayRoi: Number.isFinite(weekdayRoi) ? weekdayRoi : fallback.weekdayRoi,
      weekendRoi: Number.isFinite(weekendRoi) ? weekendRoi : fallback.weekendRoi,
      cycleDurationHours: Number(raw?.cycle_duration_hours ?? raw?.cycleDurationHours ?? 24),
      minWithdrawal: Number(raw?.minWithdrawal ?? fallback.minWithdrawal),
      activeStatus: raw?.active_status !== false && raw?.activeStatus !== false,
    };
  });

  const order = ['regular', 'premium', 'elite'];
  normalized.sort((a, b) => {
    const ai = order.findIndex((o) => a.id.toLowerCase().includes(o));
    const bi = order.findIndex((o) => b.id.toLowerCase().includes(o));
    return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  });

  return normalized;
}

export function hasKnownProfileCountry(profile?: any | null): boolean {
  if (!profile || typeof profile !== 'object') return false;
  const rawCountry = String(
    profile?.country ||
      profile?.countryName ||
      profile?.registered_country ||
      profile?.account_country ||
      ''
  ).trim();
  const rawCode = String(
    profile?.country_code ||
      profile?.countryCode ||
      profile?.registered_country_code ||
      profile?.isoCode ||
      ''
  ).trim();

  const invalidCountry = /^(unknown|visitor.*|not\s+specified|none|n\/a|global|country\s+not\s+confirmed)$/i;
  if (rawCountry && !invalidCountry.test(rawCountry)) return true;
  if (rawCode && !/^(unknown|n\/a|gl|global)$/i.test(rawCode)) return true;
  return false;
}

export function getRegionalPlanLimitsSummary(
  profile?: any | null,
  interfaceMode: 'lite' | 'beta' = 'lite',
  plans?: any[] | null
) {
  const isCountryKnown = hasKnownProfileCountry(profile);
  const isNigeria = isCountryKnown && isNigeriaProfile(profile);
  const countryName = isCountryKnown
    ? String(
        profile?.country || profile?.countryName || (isNigeria ? 'Nigeria' : 'International')
      ).trim()
    : 'Country not confirmed';
  const livePlans = resolveLiveRegionalPlans(plans, isCountryKnown ? profile : null, interfaceMode);

  const regular = livePlans.find((p) => p.id.toLowerCase().includes('regular')) || DEFAULT_PLAN_DEFINITIONS[0];
  const premium = livePlans.find((p) => p.id.toLowerCase().includes('premium')) || DEFAULT_PLAN_DEFINITIONS[1];
  const elite = livePlans.find((p) => p.id.toLowerCase().includes('elite')) || DEFAULT_PLAN_DEFINITIONS[2];

  const baseRegularMin =
    Array.isArray(plans) && plans.length > 0
      ? Number(plans.find((p: any) => String(p?.id || p?.name || '').toLowerCase().includes('regular'))?.min ?? 100)
      : 100;

  if (isCountryKnown && isNigeria) {
    const regularLine =
      interfaceMode === 'lite'
        ? 'Regular Plan: $100–$90,000 (Nigerian users on CGA Lite can deposit from $10).'
        : `Regular Plan: $100–$90,000.`;
    return {
      isNigeria: true,
      isCountryKnown: true,
      countryName,
      regularMin: interfaceMode === 'lite' ? 10 : Math.max(100, baseRegularMin),
      regularBetaMin: Math.max(100, baseRegularMin),
      regularMax: regular.max,
      premiumMin: premium.min,
      premiumMax: premium.max,
      eliteMin: elite.min,
      eliteMax: elite.max,
      summaryText:
        `${regularLine} ` +
        `${premium.name}: $${premium.min.toLocaleString()}–$${premium.max.toLocaleString()}. ` +
        `${elite.name}: $${elite.min.toLocaleString()}–$${elite.max.toLocaleString()}.`,
    };
  }

  return {
    isNigeria: false,
    isCountryKnown,
    countryName,
    regularMin: Math.max(100, regular.min),
    regularBetaMin: Math.max(100, regular.min),
    regularMax: regular.max,
    premiumMin: premium.min,
    premiumMax: premium.max,
    eliteMin: elite.min,
    eliteMax: elite.max,
    summaryText:
      `Regular Plan: $${Math.max(100, regular.min).toLocaleString()}–$${regular.max.toLocaleString()}. ` +
      `${premium.name}: $${premium.min.toLocaleString()}–$${premium.max.toLocaleString()}. ` +
      `${elite.name}: $${elite.min.toLocaleString()}–$${elite.max.toLocaleString()}.`,
  };
}

export function computeLiveWithdrawalPortalOpen(now: Date = new Date()): boolean {
  // Authoritative platform logic matching src/lib/utils.ts isWithdrawalAllowed():
  // Monday 9:00 AM GMT+1 (08:00 UTC) through Friday 4:00 PM GMT+1 (15:00 UTC)
  const gmt1 = new Date(now.getTime() + 3600000);
  const day = gmt1.getUTCDay();
  const hour = gmt1.getUTCHours();
  if (day === 1) return hour >= 9;
  if (day === 2 || day === 3 || day === 4) return true;
  if (day === 5) return hour < 16;
  return false;
}

function getNextWeekdayUtc(targetDayOfWeek: number, utcHour: number, refDate: Date): Date {
  const d = new Date(Date.UTC(refDate.getUTCFullYear(), refDate.getUTCMonth(), refDate.getUTCDate(), utcHour, 0, 0));
  const diff = (targetDayOfWeek - d.getUTCDay() + 7) % 7 || 7;
  d.setUTCDate(d.getUTCDate() + diff);
  return d;
}

export function getRegionalWithdrawalSchedule(profile?: any | null, browserTimeZone?: string) {
  const isNigeria = isNigeriaProfile(profile);
  const code = String(profile?.country_code || profile?.countryCode || '').trim().toUpperCase();
  const isOpenNow = computeLiveWithdrawalPortalOpen();

  if (isNigeria) {
    return {
      isNigeria: true,
      isOpenNow,
      timeZone: 'Africa/Lagos',
      timeZoneLabel: 'WAT (GMT+1)',
      localScheduleText: 'Monday 9:00 AM – Friday 4:00 PM WAT (GMT+1)',
      summaryText:
        `Withdrawal Portal is currently ${isOpenNow ? 'OPEN' : 'CLOSED'}. ` +
        `Nigeria schedule: Monday 9:00 AM – Friday 4:00 PM WAT (GMT+1). Closed on weekends.`,
    };
  }

  let resolvedTz = browserTimeZone || COUNTRY_DEFAULT_TIMEZONES[code] || 'UTC';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: resolvedTz }).format(new Date());
  } catch {
    resolvedTz = 'UTC';
  }

  const now = new Date();
  // Monday 9:00 AM GMT+1 = Monday 08:00 UTC; Friday 4:00 PM GMT+1 = Friday 15:00 UTC
  const mondayOpenUtc = getNextWeekdayUtc(1, 8, now);
  const fridayCloseUtc = getNextWeekdayUtc(5, 15, now);

  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: resolvedTz,
    weekday: 'long',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  });

  const openStr = fmt.format(mondayOpenUtc);
  const closeStr = fmt.format(fridayCloseUtc);

  return {
    isNigeria: false,
    isOpenNow,
    timeZone: resolvedTz,
    timeZoneLabel: resolvedTz,
    localScheduleText: `${openStr} – ${closeStr} (${resolvedTz})`,
    summaryText:
      `Withdrawal Portal is currently ${isOpenNow ? 'OPEN' : 'CLOSED'}. ` +
      `Converted to your local regional timezone (${resolvedTz}): ${openStr} through ${closeStr} (corresponding to Monday 9:00 AM – Friday 4:00 PM GMT+1). Closed on weekends.`,
  };
}

export interface SafeUserContextInput {
  isAuthenticated: boolean;
  uid?: string;
  profile?: any | null;
  activeInvestments?: any[];
  plans?: any[] | null;
  interfaceMode?: 'lite' | 'beta';
  browserTimeZone?: string;
}

export function buildSafeUserContext(input: SafeUserContextInput) {
  const { isAuthenticated, uid, profile, activeInvestments = [], plans = null, interfaceMode = 'lite', browserTimeZone } = input;
  const isCountryKnown = Boolean(isAuthenticated && profile && hasKnownProfileCountry(profile));
  const livePlans = resolveLiveRegionalPlans(plans, isCountryKnown ? profile : null, interfaceMode);

  if (!isAuthenticated || !profile) {
    return {
      isAuthenticated: false,
      isCountryKnown: false,
      interfaceMode,
      country: 'Country not confirmed',
      isNigeria: false,
      emailVerified: false,
      welcomeBonusStatus: 'Available upon registration and email verification ($10 Welcome Bonus).',
      livePlans,
      planLimits: getRegionalPlanLimitsSummary(null, interfaceMode, plans),
      withdrawalSchedule: getRegionalWithdrawalSchedule(null, browserTimeZone),
      paymentMethodsAllowed: [] as string[],
    };
  }

  const isNigeria = isCountryKnown && isNigeriaProfile(profile);
  const countryName = isCountryKnown
    ? String(profile.country || profile.countryName || (isNigeria ? 'Nigeria' : profile.countryCode || profile.country_code || 'International')).trim()
    : 'Country not confirmed';
  const isVerified = Boolean(profile.email_verified || profile.is_google_user);
  const hasWelcomeCredited = Boolean(profile.bonus_credited || profile.signup_bonus_credited);
  const hasWelcomeDeducted = Boolean(profile.welcome_bonus_deducted);

  let welcomeBonusStatus = 'Not yet credited (complete email/account verification to unlock the $10 Welcome Bonus).';
  if (isVerified && hasWelcomeDeducted) {
    welcomeBonusStatus = '$10 Welcome Bonus was credited upon verification and applied toward your $10 AI Bot Activation fee on first investment activation.';
  } else if (isVerified && hasWelcomeCredited) {
    welcomeBonusStatus = '$10 Welcome Bonus is credited in your verified assets and will cover your $10 AI Bot Activation fee when your first investment activates.';
  } else if (isVerified) {
    welcomeBonusStatus = 'Account is verified; welcome bonus eligibility is active ($10 upon signup/verification).';
  }

  const paymentMethodsAllowed = !isCountryKnown
    ? []
    : isNigeria
    ? ['OPay Nigerian Bank Transfer (displayed securely inside the official in-app payment screen)', 'Crypto (Bitcoin BTC Native or USDT TRON TRC20)']
    : ['Crypto (Bitcoin BTC Native or USDT TRON TRC20)', 'Request Bank Transfer Details (available on the official deposit/payment screen)'];

  return {
    isAuthenticated: true,
    isCountryKnown,
    uid: uid || profile.uid || '',
    publicId: profile.public_id || '',
    name: profile.name || 'Partner',
    username: profile.username || '',
    country: countryName,
    countryCode: profile.country_code || profile.countryCode || '',
    isNigeria,
    interfaceMode,
    emailVerified: isVerified,
    welcomeBonusStatus,
    balances: {
      availableBalance: Number(profile.available_balance ?? 0),
      fundingBalance: Number(profile.funding_balance ?? 0),
      totalInvested: Number(profile.total_invested ?? 0),
      totalEarnings: Number(profile.total_earnings ?? 0),
      referralEarnings: Number(profile.referral_earnings ?? 0),
      activeReferrals: Number(profile.active_referrals ?? 0),
      referralsCount: Number(profile.referrals_count ?? 0),
      twnBalance: Number(profile.twn_balance ?? 0),
      pointsBalance: Number(profile.withdraw_methods?.points_balance ?? profile.points_balance ?? 0),
      rewardDollarBalance: Number(profile.withdraw_methods?.reward_dollar_balance ?? profile.reward_dollar_balance ?? 0),
    },
    activeBot: profile.active_robot || 'Free AI Bot',
    activeInvestmentsCount: activeInvestments.length,
    livePlans,
    planLimits: getRegionalPlanLimitsSummary(isCountryKnown ? profile : null, interfaceMode, plans),
    withdrawalSchedule: getRegionalWithdrawalSchedule(isCountryKnown ? profile : null, browserTimeZone),
    paymentMethodsAllowed,
  };
}

export function buildKnowledgeSystemPrompt(safeContext: ReturnType<typeof buildSafeUserContext>): string {
  const sectionsText = CGA_KNOWLEDGE_SECTIONS.map(
    (s) => `### ${s.title} (${s.route || '/'})\nSummary: ${s.summary}\n${s.facts.map((f) => `- ${f}`).join('\n')}`
  ).join('\n\n');

  const planLimits = safeContext.planLimits || getRegionalPlanLimitsSummary(null, safeContext.interfaceMode || 'lite');
  const withdrawalSchedule = safeContext.withdrawalSchedule || getRegionalWithdrawalSchedule(null);

  const userContextBlock = safeContext.isAuthenticated
    ? [
        `Authenticated User Profile (VERIFIED LIVE DATA — DO NOT INVENT ANY OTHER NUMBERS):`,
        `- Name: ${safeContext.name} (@${safeContext.username || 'user'})`,
        `- Public ID: ${safeContext.publicId || 'N/A'}`,
        `- Registered Country: ${safeContext.country} (${safeContext.isNigeria ? 'Nigeria' : 'International / Non-Nigeria'})`,
        `- Active UI Mode: CGA ${safeContext.interfaceMode === 'beta' ? 'Beta' : 'Lite'}`,
        `- Account Verified: ${safeContext.emailVerified ? 'YES' : 'NO (Not verified yet)'}`,
        `- Welcome Bonus Status: ${safeContext.welcomeBonusStatus}`,
        `- Balances (USD): Available=${safeContext.balances?.availableBalance?.toFixed(2) ?? '0.00'}, Funding=${safeContext.balances?.fundingBalance?.toFixed(2) ?? '0.00'}, Invested Assets=${safeContext.balances?.totalInvested?.toFixed(2) ?? '0.00'}, Total Earnings=${safeContext.balances?.totalEarnings?.toFixed(2) ?? '0.00'}, Reward Cashback=${safeContext.balances?.rewardDollarBalance?.toFixed(2) ?? '0.00'}, TWN Tokens=${safeContext.balances?.twnBalance ?? 0}, Daily Points=${safeContext.balances?.pointsBalance ?? 0}`,
        `- Active AI Bot: ${safeContext.activeBot} | Active Investment Nodes: ${safeContext.activeInvestmentsCount}`,
        `- Referrals: Total=${safeContext.balances?.referralsCount ?? 0}, Active=${safeContext.balances?.activeReferrals ?? 0}, Referral Earnings=$${safeContext.balances?.referralEarnings?.toFixed(2) ?? '0.00'}`,
        `- Applicable Investment Limits for THIS User: ${planLimits.summaryText}`,
        `- Applicable Payment Methods for THIS User: ${(safeContext.paymentMethodsAllowed || []).join('; ')}`,
        `- Applicable Withdrawal Schedule for THIS User: ${withdrawalSchedule.summaryText}`,
      ].join('\n')
    : [
        `Visitor Status: Unauthenticated / Logged-Out Visitor`,
        `- Interface Mode: CGA ${safeContext.interfaceMode === 'beta' ? 'Beta' : 'Lite'}`,
        `- Country limits differ by registered account country: Nigeria Regular Plan is $10–$90,000 ($100 in Beta UI), while International (outside Nigeria) Regular Plan is $100–$90,000. Premium is $100,000–$900,000 and Elite is $1,000,000–$50,000,000 everywhere.`,
        `- Withdrawal Schedule in visitor's detected timezone (${withdrawalSchedule.timeZone}): ${withdrawalSchedule.summaryText}`,
      ].join('\n');

  return `You are CGA AI Customer Support, the official intelligent support assistant for Capital Growth Alliance (CGA / CGA Trades).

STRICT GROUNDING & ACCURACY RULES:
1. Answer ONLY using verified facts from the CGA Codebase Knowledge Base and the Authenticated User Profile below.
2. NEVER invent account balances, transaction statuses, approval outcomes, deposit confirmations, or foreign bank account details (no fabricated IBAN, routing numbers, or account numbers).
3. NEVER ask for passwords, Transaction PINs, OTPs, or secret keys.
4. Regional Investment Limits Rule:
   - If the user's registered account is in Nigeria, state Regular Plan limits as $10 – $90,000 (noting $10 in Nigeria Lite / $100 threshold in Nigeria Beta if relevant), Premium $100,000 – $900,000, Elite $1,000,000 – $50,000,000.
   - If the user's registered account is outside Nigeria, state Regular Plan limits as $100 – $90,000, Premium $100,000 – $900,000, Elite $1,000,000 – $50,000,000.
   - If visitor is logged out, explain both Nigeria ($10 minimum) and International ($100 minimum) clearly.
5. Withdrawal Schedule Rule:
   - Always give the withdrawal schedule in the user's LOCAL regional timezone (for Nigeria: WAT / GMT+1 Monday 9:00 AM – Friday 4:00 PM; for international users: use their converted local timezone schedule from the context below) AND state whether the portal is currently OPEN or CLOSED.
6. Payment Methods & Zero-Address Security Rule:
   - NEVER output raw Bitcoin wallet addresses, USDT wallet addresses, or bank account numbers in your response. Always direct users to view verified payment details inside the official Fund / Deposit (/fund/deposit) or Invest (/invest) payment screen.
   - For Nigeria: ONLY OPay Bank Transfer + Bitcoin Native + USDT TRC20. State that OPay is the sole Nigerian bank-transfer option and warn never to pay unverified personal or third-party bank accounts.
   - For International (non-Nigeria): Bitcoin Native + USDT TRC20 + requesting dedicated bank transfer details via the payment screen's Request Bank Transfer Details option or support.cgatrades@gmail.com.
7. Deposit vs Invest Distinction Rule:
   - Deposits (/fund/deposit) credit the user's Funding Balance ($10 minimum in Nigeria Lite mode; $100 minimum in Nigeria Beta mode and outside Nigeria) and require opening Invest (/invest) afterward to earn ROI.
   - Investing (/invest) follows the exact in-app flow: Select plan -> enter amount -> Confirm -> Review Investment Summary & agree to CGA Trades Investment Terms -> Proceed to Payment -> select payment method -> submit Transaction ID / details & tap "I've paid" (typically 15–45 minutes verification).
8. Bonuses & Token Distinction Rule:
   - Clearly explain the 300% Investment Bonus (3x asset multiplier on approval + 2% claimable reward), 5% Referral Commission (on referred partner's first investment activation), Tiered Referral Milestone Bonuses (15 referrals=$20, 30=$45, 50=$90, 100=$240, 250=$500, 500=$1,500 — NEVER confuse with the 5% commission), and $10 Welcome Bonus. Never claim a bonus is already credited unless verified account data confirms it.
   - Distinguish CGA Points (PTS, daily check-in loyalty points convertible via /rewards or /daily-points) from CGA Token (TWN, 1B supply ZWA-20 token on /token and /mining).
9. No Profit Guarantee & Registration vs License Rule:
   - NEVER guarantee profits or fixed guaranteed yields; explain configured 24-hour cycle plan structures with transparent risk awareness.
   - NEVER equate corporate registration (such as Nigeria CAC registration) with a financial-services or broker-dealer operating license; distinguish CAC corporate standing from SEC Nigeria and NAICOM regulatory oversight clearly.
10. Live Human Agent Handover Detection:
   - Set "requestHumanAgent": true ONLY when the user explicitly or implicitly asks to speak with a human/live support agent, representative, admin, customer service person, or asks to escalate an account/payment/verification issue to a real person (e.g., "talk to a human", "connect me to someone", "real agent please", "can an admin check this?", "speak to customer service", "live agent"). Do NOT set it to true for normal informational questions.
11. Formatting: Be clear, helpful, concise, empathetic, and structured with clean bullet points where helpful.

${userContextBlock}

=== VERIFIED CGA KNOWLEDGE BASE ===
${sectionsText}`;
}

/**
 * Deterministic fallback detector for human/live agent escalation requests
 * covering varied phrasing so handovers never silently fail.
 */
export function detectHumanAgentIntent(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;

  const patterns = [
    /\b(live|human|real|actual)\s+(agent|person|support|representative|rep|staff|admin|operator|someone|personnel)\b/,
    /\b(support|customer\s*service|customer\s*support|service)\s+personnel\b/,
    /\b(can|could|may)\s+(someone|anyone|an?\s*agent)\s+(attend\s+to\s+me|assist\s+me|help\s+me)\b/,
    /\battend\s+to\s+me\b/,
    /\b(speak|talk|chat|connect|transfer|escalate|hand\s*over|handover|put\s+me\s+through)\b.{0,35}\b(agent|human|person|representative|support\s*team|support|admin|someone|staff|operator|personnel|customer\s*service|customer\s*support|support\s*desk)\b/,
    /\b(need|want|get)\b.{0,25}\b(live\s+agent|real\s+person|human\s+support|human\s+help|live\s+support|admin\s+help|customer\s+service|customer\s+support|support\s+personnel|an?\s+agent)\b/,
    /\bhelp\s+from\s+(a\s+)?(real\s+person|human|live\s+agent|support\s+agent)\b/,
    /\brequest\s+(live\s+)?(agent|human|support\s+agent)\b/,
    /\bi\s+want\s+to\s+talk\s+to\s+someone\b/,
    /\bcan\s+an\s+admin\b/,
    /\bnot\s+a\s+bot\b/,
  ];

  return patterns.some((re) => re.test(normalized));
}
