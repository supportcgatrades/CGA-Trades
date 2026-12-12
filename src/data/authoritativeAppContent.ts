/**
 * Authoritative CGA Trades Application Content
 *
 * Pure TypeScript constants mirroring the exact verified copy, figures, partners,
 * strategies, mining specifications, transfer flows, 401(k) details, and FAQs
 * defined in the CGA Trades frontend application pages.
 *
 * No external APIs or browser-only dependencies so both React components and
 * server/function handlers share one single authoritative source of truth.
 */

export interface AuthoritativePartnerSpec {
  name: string;
  category: string;
  established: string;
  partneredSince: string;
  description: string;
  highlights: string[];
}

export const ABOUT_CGA_AUTHORITATIVE = {
  founder: 'Anthony Willis',
  heroLead:
    'CGA Trades is a modern digital investment and asset management platform founded by Anthony Willis, created to provide individuals with access to professionally managed financial opportunities across global markets.',
  heroSub:
    'Built with a vision of combining innovation, accessibility, and institutional-grade financial management, CGA Trades empowers users to participate confidently in modern investment ecosystems through secure and structured investment solutions.',
  visionQuote:
    '"To simplify investing while maintaining the professional standards typically reserved for institutional investors."',
  visionDetail:
    'With a deep interest in global financial markets and emerging digital assets, Anthony recognized early the growing demand for a platform capable of combining strategic trading, technology, and accessibility for everyday investors. His goal was to build a financial ecosystem where users could participate in professionally managed investment opportunities without requiring advanced trading knowledge or institutional capital.',
  earlyFoundation: [
    'The foundation of CGA Trades was heavily influenced by the transformation of global financial markets, especially the rise of digital assets alongside traditional instruments such as forex and commodities.',
    'This strategic positioning enabled the platform to adopt a hybrid investment structure capable of leveraging both established and emerging financial opportunities across multiple sectors.',
    'As financial technology evolved, CGA Trades continued refining its systems to align with modern market dynamics while maintaining stability, transparency, and long-term sustainability.',
  ],
  philosophyTagline: 'You Invest • We Manage • You Earn',
  philosophyPillars: [
    { title: 'Sustainable performance', desc: 'Long-term growth focus' },
    { title: 'Strategic diversification', desc: 'Multi-market presence' },
    { title: 'Long-term value creation', desc: 'Wealth accumulation' },
    { title: 'Responsible capital management', desc: 'Risk control first' },
  ],
  marketsSummary:
    'CGA Trades maintains a diversified investment approach across several global financial sectors, including Foreign Exchange (Forex), Cryptocurrencies, Commodities, and Global Financial Instruments.',
  marketTags: ['Forex', 'Crypto', 'Commodities', 'Global Stocks'],
  securitySummary:
    'Security and transparency remain fundamental pillars. Our infrastructure integrates secure authentication, encrypted data, and real-time dashboard monitoring.',
  securityPillars: [
    'Secure authentication systems',
    'Encrypted data processing',
    'Real-time dashboard monitoring',
    'Transparent investment tracking',
    'Secure wallet management protocols',
  ],
  executionSummary:
    'Our team combines years of market experience across trading, analytics, and financial operations. We focus heavily on strategic trade execution and risk-controlled investment systems.',
  executionPillars: [
    'Strategic trade execution',
    'Risk-controlled investment systems',
    'Continuous market monitoring',
    'Adaptive financial strategies',
    'Portfolio optimization techniques',
  ],
  globalCommunity:
    'CGA Trades continues expanding its presence across a growing international user base. Our commitment to transparency, operational reliability, and user satisfaction has positioned CGA Trades as a trusted platform.',
  innovationAndGrowth:
    'Under the leadership of Anthony Willis, CGA Trades remains focused on financial innovation, technological advancement, and strategic adaptability. As global financial markets continue evolving, we remain committed to integrating emerging technologies and refining operational strategies.',
  missionStatement:
    'To provide a secure, transparent, and efficient pathway for financial growth in today’s evolving global economy.',
  missionDetail:
    'CGA Trades is committed to helping individuals access modern financial opportunities through professionally managed investment systems built on trust, security, and long-term sustainability.',
};

export const RETIREMENT_401K_AUTHORITATIVE = {
  title: '401(k) Account',
  subtitle: 'Set up your account to start building your retirement investment.',
  highlights: [
    'Isolated 401(k) Balance',
    '20% Annual CGA Bonus',
    'Institutional Custody',
  ],
  steps: [
    {
      step: 'Step 1',
      title: 'Open Your Account',
      desc: 'Create your CGA Retirement Account and complete the required account information. Your retirement profile is securely connected to your CGA account with isolated ledger accounting.',
    },
    {
      step: 'Step 2',
      title: 'Fund Your Account',
      desc: 'Add funds according to the applicable contribution and account rules. Your retirement balance is tracked separately from your regular CGA wallet.',
    },
    {
      step: 'Step 3',
      title: 'Choose Your Investment',
      desc: 'Select an eligible retirement investment option available through the plan. Your investment activity and retirement balance are displayed in one place.',
    },
    {
      step: 'Step 4',
      title: 'Your Investment Works Over Time',
      desc: 'Your retirement funds remain invested according to the selected investment strategy. Investment values can change depending on underlying investment performance.',
    },
    {
      step: 'Step 5',
      title: 'Receive Eligible CGA Bonus Benefits',
      desc: 'Eligible CGA Retirement investments can qualify for an additional annual bonus of up to 20% of the eligible investment amount, subject to applicable CGA retirement terms and 12-month eligibility cycles.',
    },
  ],
  bonusSummary:
    'Eligible CGA Retirement investments can qualify for an additional annual bonus of up to 20% of the eligible investment amount, subject to the applicable CGA retirement terms and a 12-month holding requirement.',
  examples: [
    { label: 'Example A', principal: '$5,000 eligible investment', bonus: '+$1,000 bonus', total: '$6,000' },
    { label: 'Example B', principal: '$25,000 eligible investment', bonus: '+$5,000 bonus', total: '$30,000' },
  ],
  importantDistinction:
    'This bonus is a separate CGA benefit and should not be presented as the underlying investment\'s market return or guaranteed investment performance. It is an isolated incentive reward recorded in your dedicated Retirement Bonus Ledger.',
  importantDisclosure:
    'Retirement account eligibility, tax treatment, contribution limits, withdrawals, and applicable benefits depend on the plan structure, jurisdiction, and applicable laws. CGA provides retirement-focused investment accounts designed to help users build long-term wealth with isolated ledger protection and dedicated annual platform bonuses.',
  strategies: [
    {
      name: 'CGA Horizon 2050 Growth Fund',
      strategy: 'Target-Date Long-Term Growth',
      riskLevel: 'Moderate',
      recommendedHorizon: '10–25 Years',
      assetMix: '70% Global Equities & Index Nodes, 20% Fixed Income, 10% Reserve Liquidity',
    },
    {
      name: 'Balanced Wealth 401(k) Strategy',
      strategy: 'Balanced Core Portfolio',
      riskLevel: 'Conservative',
      recommendedHorizon: '5–15 Years',
      assetMix: '50% Sovereign Yield Assets, 40% Large-Cap Equities, 10% Gold & Digital Commodities',
    },
    {
      name: 'Capital Preservation & Treasury Shield',
      strategy: 'Ultra-Defensive Capital Shield',
      riskLevel: 'Conservative',
      recommendedHorizon: '3–10 Years',
      assetMix: '85% US Treasury & Short-Duration Yields, 15% High-Grade Corporate Debt',
    },
    {
      name: 'Global Innovation & Clean Infrastructure',
      strategy: 'Thematic Growth & Technological Nodes',
      riskLevel: 'Aggressive Growth',
      recommendedHorizon: '7–20 Years',
      assetMix: '80% Technological Infrastructure & Clean Energy, 20% Hedged Fixed Income',
    },
  ],
};

export const TRANSFERS_AUTHORITATIVE = {
  internalTransfer: {
    label: 'Internal Transfer',
    subtitle: 'Move Funds between Your Own Wallet',
    wallets: ['Funding Wallet', 'Available Balance', 'Referral Earnings', 'Reward Wallet'],
    auth: 'Confirmed with your Transfer PIN (source and destination wallets must be different).',
  },
  userTransfer: {
    label: 'User Transfer',
    subtitle: 'Send Funds between InvestPro Users',
    requiredId: 'Recipient 8-digit Public ID',
    senderWallets: ['Funding Wallet', 'Available Balance', 'Referral Earnings', 'Reward Wallet'],
    recipientWallets: ['Funding Wallet', 'Available Balance', 'Assets'],
    auth: 'Confirmed with your Transfer PIN after the system verifies the recipient from their 8-digit Public ID.',
  },
};

export const CGA_TOKEN_AUTHORITATIVE = {
  name: 'CGA Token',
  symbol: 'TWN',
  tagline:
    'Powering the future of a decentralized economy. Built for the CGA. Multi-layered utility orchestration, governance-backed node networks, and elite financial optimization engines.',
  totalSupply: '1,000,000,000 TWN',
  protocolType: 'ZWA-20 HyperLink',
  peakStakingYield: '18.5% APR',
  referencePriceUsd: '$0.00446 USD',
  conversionRates: '1 USD/USDT = 224.22 TWN • 1 BTC = 15,500,000 TWN • 1 ETH = 762,500 TWN • 1 BNB = 148,000 TWN • 1 SOL = 42,600 TWN',
  buyMethods: [
    'Direct Deposit via USDT (TRC20) or BTC (Native)',
    'Use Balance: Instant conversion from Available Balance, Funding Balance, or Reward Balance',
  ],
  sendMethod: 'Send TWN to another user using their 8-digit Public ID and your Transfer PIN.',
  otherPaths: 'Convert Daily Points on /daily-points (1 PTS = 10 TWN, minimum 10 PTS) or earn TWN through the Cloud Mining Portal (/mining).',
};

export const MINING_AUTHORITATIVE = {
  freeMiner: {
    name: 'Free Mining Machine',
    model: 'MD-FREE-V4',
    hashrate: '1.0 TH/s',
    cycleReward: '20 TWN per 1 Hour cycle',
  },
  premiumCycle: '24-hour cycles (claimed upon cycle completion)',
  premiumMachines: [
    { name: 'Antminer S23 Hyd 3U', hashrate: '320 TH/s', efficiency: '16 J/TH', hourlyRate: '45 TWN/hr', dailyOutput: '1,080 TWN/day', price: '$7.02' },
    { name: 'Antminer S21 XP Hydro', hashrate: '473 TH/s', efficiency: '12.5 J/TH', hourlyRate: '70 TWN/hr', dailyOutput: '1,680 TWN/day', price: '$10.34' },
    { name: 'WhatsMiner M63S Hydro', hashrate: '602 TH/s', efficiency: '18.5 J/TH', hourlyRate: '95 TWN/hr', dailyOutput: '2,280 TWN/day', price: '$14.62' },
    { name: 'Antminer S21 Pro', hashrate: '815 TH/s', efficiency: '14.2 J/TH', hourlyRate: '125 TWN/hr', dailyOutput: '3,000 TWN/day', price: '$21.80' },
    { name: 'WhatsMiner M60S', hashrate: '1.1 PH/s', efficiency: '13.8 J/TH', hourlyRate: '170 TWN/hr', dailyOutput: '4,080 TWN/day', price: '$34.98' },
    { name: 'Avalon A1566', hashrate: '1.6 PH/s', efficiency: '11.2 J/TH', hourlyRate: '200 TWN/hr', dailyOutput: '4,800 TWN/day', price: '$55.17' },
  ],
};

export const PARTNERS_AUTHORITATIVE: AuthoritativePartnerSpec[] = [
  {
    name: 'Binance',
    category: 'Crypto Exchange',
    established: '2017',
    partneredSince: '2018',
    description:
      "Binance is the world's leading cryptocurrency exchange by trading volume, providing a robust ecosystem for digital asset trading, decentralized finance (DeFi), and blockchain innovation.",
    highlights: ['Deepest global liquidity pools', 'Advanced API integrations', 'Institutional-grade security infrastructure'],
  },
  {
    name: 'TradingView',
    category: 'Financial Charting & Analysis',
    established: '2011',
    partneredSince: '2012',
    description:
      'TradingView is a globally renowned charting platform and social network used by millions of traders and investors to spot opportunities across global markets.',
    highlights: ['Advanced technical analysis tools', 'Real-time global market data', 'Custom Pine Script indicators'],
  },
  {
    name: 'Headway',
    category: 'Forex Broker',
    established: '2023',
    partneredSince: '2024',
    description:
      'Headway is an innovative international broker offering seamless access to global financial markets with a focus on transparency, low latency, and client-centric conditions.',
    highlights: ['Ultra-fast execution speeds', 'Diverse asset classes', 'Robust regulatory compliance'],
  },
  {
    name: 'Exness',
    category: 'Multi-Asset Broker',
    established: '2008',
    partneredSince: '2009',
    description:
      'Exness is a premier multi-asset broker known for its scientific approach to trading, offering some of the most stable and reliable trading conditions in the industry.',
    highlights: ['Proprietary algorithmic pricing', 'Instant automated withdrawals', 'Transparent historical tick data'],
  },
  {
    name: 'OANDA',
    category: 'Forex Broker & Data Provider',
    established: '1996',
    partneredSince: '1997',
    description:
      'OANDA is a trusted global leader in online multi-asset trading services, currency data, and analytics, serving retail and corporate clients worldwide.',
    highlights: ['Institutional-grade execution', 'Award-winning trading platforms', 'Precise currency data APIs'],
  },
  {
    name: 'Coinbase',
    category: 'Crypto Exchange',
    established: '2012',
    partneredSince: '2013',
    description:
      'Coinbase is a secure, publicly traded platform that makes it easy to buy, sell, and store cryptocurrency, serving as a primary gateway for institutional adoption.',
    highlights: ['Strict regulatory compliance', 'Coinbase Prime for institutions', 'Secure cold storage infrastructure'],
  },
  {
    name: 'KuCoin',
    category: 'Crypto Exchange',
    established: '2017',
    partneredSince: '2018',
    description:
      'Known as the "People\'s Exchange," KuCoin is a global cryptocurrency exchange that provides a wide array of digital assets, advanced trading features, and community-driven growth.',
    highlights: ['Extensive altcoin selection', 'High-performance matching engine', 'Robust security protocols'],
  },
  {
    name: 'OKX',
    category: 'Crypto Exchange & Web3',
    established: '2017',
    partneredSince: '2018',
    description:
      'OKX is a leading global cryptocurrency spot and derivatives exchange and Web3 ecosystem, offering advanced financial services to traders globally.',
    highlights: ['Comprehensive derivatives market', 'Advanced Web3 wallet integration', 'Deep cross-pair liquidity'],
  },
  {
    name: 'IC Markets',
    category: 'Forex CFD Provider',
    established: '2007',
    partneredSince: '2008',
    description:
      "IC Markets is one of the world's largest True ECN forex brokers, providing trading solutions for active day traders and scalpers as well as novices.",
    highlights: ['Raw spread connectivity', 'Enterprise-grade hardware', 'Minimal latency routing'],
  },
  {
    name: 'OctaFX',
    category: 'Forex Broker',
    established: '2011',
    partneredSince: '2012',
    description:
      'OctaFX is a globally recognized forex broker providing state-of-the-art trading platforms, tight spreads, and a commitment to helping traders achieve goals.',
    highlights: ['No-dealing desk execution', 'Comprehensive educational resources', 'Localized global support'],
  },
  {
    name: 'OPay',
    category: 'Payment & Fintech Partner',
    established: '2018',
    partneredSince: '2022',
    description:
      'OPay is a premier digital banking and mobile payment institution powering fast, reliable Naira bank transfers, instant settlements, and seamless localized deposits for CGA Trades users across Nigeria.',
    highlights: ['Instant local NGN bank transfer processing', 'Verified Nigerian settlement rail', 'Bank-grade encrypted payment gateway'],
  },
];

export const PARTNERS_ROUTING_STATEMENT =
  '"We trade with No-Dealing Desk (NDD) brokers: Straight Through Processing (STP). STP brokers route their clients\' orders directly to liquidity providers and we also are solidified by our liquidity pool on https://www.binance.com/en/swap/pool web3 built on coinbase, kucoin.com and okx.com"';

export const OFFICIAL_BUSINESS_OVERVIEW = {
  companyName: 'Capital Growth Alliance (CGA Trades)',
  website: 'https://www.cgatrades.com',
  slogan: 'You Invest, We Trade, You Earn.',
  oversightLabel: '24/7 Human Oversight (0.0% unmonitored trading)',
  securityProtocol: 'CGA_SECURED_ENDPOINT_1024',
  supportEmail: 'support.cgatrades@gmail.com',
  operationsEmail: 'capitalgrowthalliance@gmail.com',
  riskDisclosure:
    'All financial market investments involve market risk and return variability. Plan structures reflect configured 24-hour trading cycle targets and are not fixed guaranteed returns.',
};

export const REFERRAL_MILESTONE_BONUSES = [
  { referrals: 15, bonusUsd: 20 },
  { referrals: 30, bonusUsd: 45 },
  { referrals: 50, bonusUsd: 90 },
  { referrals: 100, bonusUsd: 240 },
  { referrals: 250, bonusUsd: 500 },
  { referrals: 500, bonusUsd: 1500 },
] as const;

export const NIGERIA_COMPLIANCE_AUTHORITATIVE = {
  country: 'Nigeria',
  cacSummary:
    'Corporate Affairs Commission (CAC) — CGA Trades maintains corporate entity registration confirming legal corporate standing. Note: Corporate registration with CAC is distinct from sector-specific financial or capital-markets licensing.',
  secNigeriaSummary:
    'Securities and Exchange Commission (SEC Nigeria) — Reference framework for capital markets, collective investment schemes, and digital securities oversight in Nigeria.',
  naicomSummary:
    'National Insurance Commission (NAICOM) — Reference oversight authority governing insurance, risk-indemnity, and institutional policyholder protection standards in Nigeria.',
  investorProtection:
    'CGA Trades prioritizes client fund segregation principles, transaction verification workflows, Transaction PIN authorization, AES-256 / SSL encryption, and transparent risk disclosures across all user accounts.',
  independentVerification:
    'Corporate registration certificates and compliance reference records are maintained for due diligence and independent verification upon legitimate request.',
  corporateAssurance:
    'Our operations combine 24/7 Human Oversight (0.0% unmonitored trading), NDD/STP liquidity routing, and structured AML/KYC internal controls to safeguard long-term platform integrity.',
};

export interface AuthoritativeFaqPlainItem {
  id: string;
  question: string;
  answerPlain: string;
}

export const FAQ_ITEMS_AUTHORITATIVE: AuthoritativeFaqPlainItem[] = [
  {
    id: 'how-it-works',
    question: 'How does CGA work?',
    answerPlain:
      'CGA is a professional managed assets management/trading platform powered by AI under the slogan "You Invest, We Trade, You Earn." Our expert systems and trading teams operate with 24/7 Human Oversight (0.0% unmonitored trading) across Forex, cryptocurrency markets, and commodities via No-Dealing Desk (NDD) Straight Through Processing (STP) liquidity partners, executing institutional-grade trades and distributing cycle yields according to each active investment tier.',
  },
  {
    id: 'investment-plans',
    question: 'What are the available investment plans?',
    answerPlain:
      'We offer three specialized 24-hour cycle investment tiers designed for different financial goals and capacities: Regular Plan ($100–$90,000, or $10 minimum in Nigeria CGA Lite) — Entry-level tier for new and growing investors; Premium Plan ($100,000–$900,000) — Mid-level tier designed for accelerated wealth accumulation; Elite Plan ($1,000,000–$50,000,000) — Institutional-grade tier tailored for high-net-worth investors. Plan cycle returns depend on active market performance and are not guaranteed profits.',
  },
  {
    id: 'deposit-process',
    question: 'How do I deposit funds and begin investing?',
    answerPlain:
      'Deposits can be initiated securely through your dashboard using our supported payment methods (Crypto BTC Native / USDT TRC20, OPay Bank Transfer for Nigeria accounts, or International Bank Transfer Request). After funding your account, you must manually navigate to the Investments section and activate your preferred investment plan. Cycle returns are generated only from active investment deployments.',
  },
  {
    id: 'withdrawal-process',
    question: 'What is the withdrawal process?',
    answerPlain:
      'Withdrawals operate Monday 9:00 AM to Friday 4:00 PM GMT+1 (closed on weekends), displayed in your local regional timezone inside the app. Standard Available Balance withdrawals require a $200 minimum threshold (subject to a 20% withdrawal fee and Transaction PIN verification), while Rewards Cashback on /rewards has a separate $10.00 minimum. Once eligible, request a transfer directly to your verified crypto wallet or registered Nigeria bank account.',
  },
  {
    id: 'security',
    question: 'Is my investment secure with CGA?',
    answerPlain:
      'Security remains a core foundation of CGA Trades. We implement: CGA_SECURED_ENDPOINT_1024 endpoint protection, AES-256 and bank-grade SSL encryption, Multi-signature cold storage systems for digital assets, Two-Factor Authentication (2FA) & Transaction PIN authorization, 24/7 Human Oversight (0.0% unmonitored trading), Portfolio Monitoring, and internal reserve protocols designed to mitigate market volatility exposure.',
  },
  {
    id: 'multiple-plans',
    question: 'Can I maintain multiple active investment plans simultaneously?',
    answerPlain:
      'Yes. Investors are encouraged to diversify their portfolio allocations by operating multiple investment plans simultaneously. You may run any combination of Regular Plans, Premium Plans, and Elite Plans under a single verified account.',
  },
  {
    id: 'deposit-timeframe',
    question: 'How long does it take for my deposit to reflect?',
    answerPlain:
      'Digital asset deposits are typically confirmed within 10–30 minutes, depending on blockchain network congestion (typically 15–45 minutes for end-to-end payment proof review). Traditional bank transfers and OPay NGN deposits are verified against your submitted Transaction ID and sender details, and your dashboard updates automatically once verified.',
  },
  {
    id: 'forgot-to-activate',
    question: 'What happens if I forget to activate my investment after depositing?',
    answerPlain:
      'Funds deposited but not assigned to an active investment plan remain safely stored inside your Funding / Wallet Balance. However, ROI generation does not begin until funds are committed to an active investment cycle on /invest.',
  },
  {
    id: 'contact-support',
    question: 'How do I contact professional support?',
    answerPlain:
      'Our support infrastructure operates 24/7. You can reach our dedicated support team through: The in-app Support Portal (/help); CGA Live Support Chat; or Direct Email assistance (support.cgatrades@gmail.com / capitalgrowthalliance@gmail.com). For priority technical assistance, contact: support.cgatrades@gmail.com.',
  },
  {
    id: 'regulation',
    question: 'Is CGA Trades regulated in my country?',
    answerPlain:
      'Yes, CGA Trades operates with corporate registrations and compliance governance across multiple international jurisdictions including the United States (SEC/FINRA frameworks), United Kingdom (FCA), UAE (SCA/DFSA/FSRA), Canada (CSA), Australia (ASIC), Singapore (MAS), Switzerland (FINMA), Spain (CNMV), Italy (CONSOB), Portugal (CMVM), Kuwait (CMA), and Nigeria (CAC corporate registration alongside SEC Nigeria & NAICOM regulatory reference oversight). Note: Corporate registration establishes legal entity standing and is distinct from specific financial-services licensing.',
  },
  {
    id: 'referral-milestones',
    question: 'What is the difference between the 5% Referral Bonus and Referral Milestone Bonuses?',
    answerPlain:
      'The 5% Referral Commission rewards you with 5% when an invited partner registers with your link and activates their first investment. Separately, Tiered Referral Milestone Bonuses unlock additional fixed rewards as your active referral count grows: 15 referrals ($20), 30 referrals ($45), 50 referrals ($90), 100 referrals ($240), 250 referrals ($500), and 500 referrals ($1,500).',
  },
  {
    id: 'cga-points-vs-token',
    question: 'What is the difference between CGA Points and CGA Token (TWN)?',
    answerPlain:
      'CGA Points (PTS) are loyalty points earned through Daily Check-In on the app, which can be converted to USD Reward Balance ($0.10/PTS on /rewards) or swapped into TWN (1 PTS = 10 TWN, minimum 10 PTS on /daily-points) and align with future ecosystem token conversion incentives. CGA Token (TWN) is the platform digital utility token (1,000,000,000 supply, ZWA-20 HyperLink) traded, staked, and mined on /token and /mining.',
  },
];

