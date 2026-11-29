export const SUPPORT_KB_CATEGORIES = [
  'About CGA Trades',
  'What is CGA Trades?',
  'Benefits of CGA Trades',
  'Investment plans',
  'Investment limits',
  'How to invest',
  'How to make deposits',
  'Deposit payment methods',
  'How to make withdrawals',
  'Withdrawal requirements',
  'Account verification',
  'Referral programme',
  'Referral benefits',
  'Account registration',
  'Account management',
  'Payment instructions',
  'Transaction history',
  'Investment enquiries',
  'Frequently asked questions',
  'Contacting customer support',
  'Requesting a live support agent',
] as const;

export type SupportKbCategory = (typeof SUPPORT_KB_CATEGORIES)[number];

export type SupportDynamicContextType =
  | 'none'
  | 'regional_limits'
  | 'regional_deposits'
  | 'regional_withdrawal_schedule'
  | 'account_verification';

export type SupportKnowledgePublicationStatus =
  | 'draft'
  | 'published'
  | 'unpublished'
  | 'archived';

export interface SupportKnowledgeEntry {
  id: string;
  title: string;
  alternativeQuestions: string[];
  answer: string;
  category: string;
  keywords: string[];
  isActive: boolean;
  publicationStatus?: SupportKnowledgePublicationStatus;
  triggersLiveSupport?: boolean;
  dynamicContextType?: SupportDynamicContextType;
  sortOrder?: number;
  createdByName?: string;
  updatedByName?: string;
  createdAt?: any;
  updatedAt?: any;
}

export type SupportUnansweredQuestionStatus =
  | 'new'
  | 'under_review'
  | 'answer_drafted'
  | 'published'
  | 'archived'
  | 'unanswered'
  | 'resolved'
  | 'dismissed';

export interface SupportUnansweredQuestion {
  id: string;
  questionText: string;
  normalizedQuestion: string;
  canonicalKey?: string;
  suggestedCategory?: string;
  occurrenceCount?: number;
  alternativePhrasings?: string[];
  userId: string;
  userName?: string;
  ticketId?: string;
  isGuest: boolean;
  guestSessionId?: string;
  status: SupportUnansweredQuestionStatus;
  draftTitle?: string;
  draftAnswer?: string;
  draftCategory?: string;
  draftAlternativeQuestions?: string[];
  draftKeywords?: string[];
  linkedEntryId?: string;
  resolvedByName?: string;
  lastAskedAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface SupportWelcomeQuestion {
  id: string;
  questionText: string;
  isActive: boolean;
  displayOrder: number;
  category?: string;
  linkedEntryId?: string;
  updatedByName?: string;
  createdAt?: any;
  updatedAt?: any;
}

export const DEFAULT_WELCOME_QUESTIONS: Array<{
  id: string;
  questionText: string;
  isActive: boolean;
  displayOrder: number;
  category: SupportKbCategory;
  linkedEntryId: string;
}> = [
  {
    id: 'wq_deposit',
    questionText: 'How do I deposit?',
    isActive: true,
    displayOrder: 0,
    category: 'How to make deposits',
    linkedEntryId: 'kb_how_to_deposit',
  },
  {
    id: 'wq_invest',
    questionText: 'How do I invest?',
    isActive: true,
    displayOrder: 1,
    category: 'How to invest',
    linkedEntryId: 'kb_how_to_invest',
  },
  {
    id: 'wq_live_support',
    questionText: 'I want to talk with customer support.',
    isActive: true,
    displayOrder: 2,
    category: 'Requesting a live support agent',
    linkedEntryId: 'kb_request_live_agent',
  },
  {
    id: 'wq_how_cga_works',
    questionText: 'How does CGA Trades work?',
    isActive: true,
    displayOrder: 3,
    category: 'What is CGA Trades?',
    linkedEntryId: 'kb_what_is_cga_trades',
  },
  {
    id: 'wq_benefits',
    questionText: 'What are the benefits of CGA Trades?',
    isActive: true,
    displayOrder: 4,
    category: 'Benefits of CGA Trades',
    linkedEntryId: 'kb_benefits_of_cga',
  },
];

export const UNMATCHED_FALLBACK_MESSAGE =
  "Thank you for contacting CGA Trades. I couldn't find a verified answer to your question. You can request a live customer support agent for further assistance.";

export interface DefaultSeedEntryInput {
  id: string;
  title: string;
  alternativeQuestions: string[];
  answer: string;
  category: SupportKbCategory;
  keywords: string[];
  isActive: boolean;
  publicationStatus?: SupportKnowledgePublicationStatus;
  triggersLiveSupport?: boolean;
  dynamicContextType?: SupportDynamicContextType;
  sortOrder: number;
}

export const DEFAULT_SUPPORT_KB_ENTRIES: DefaultSeedEntryInput[] = [
  {
    id: 'kb_what_is_cga_trades',
    title: 'What is CGA Trades?',
    alternativeQuestions: [
      'What is Capital Growth Alliance?',
      'How does CGA Trade work?',
      'How does CGA Trades work?',
      'How does CGA work?',
      'Tell me about CGA',
      'What does CGA Trades do?',
    ],
    answer:
      'Capital Growth Alliance (CGA / CGA Trades) is a professionally managed digital investment and asset-management platform powered by quantitative and algorithmic trading strategies across Forex, cryptocurrency markets, commodities, and global financial instruments.\n\n' +
      'CGA brings together structured 24-hour investment plans (Regular, Premium, and Elite), AI trading bots, CGA Token (TWN), Cloud Mining, Markets & Securities (Stocks, Bonds, Mutual Funds), CGA 401(k) Retirement, and CGA Loans in one unified account.\n\n' +
      'You can also switch between CGA Lite (streamlined classic portal) and CGA Beta (interactive workspace with customizable dashboard blocks) in real time.',
    category: 'What is CGA Trades?',
    keywords: [
      'cga',
      'cga trades',
      'capital growth alliance',
      'what is cga',
      'how cga works',
      'how does cga trade work',
      'platform overview',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 1,
  },
  {
    id: 'kb_about_cga_trades',
    title: 'About CGA Trades, Leadership & Security',
    alternativeQuestions: [
      'About CGA Trades',
      'Who founded CGA Trades?',
      'Who is Anthony Willis?',
      'Is CGA Trades regulated?',
      'Is my investment safe with CGA?',
    ],
    answer:
      'CGA Trades (Capital Growth Alliance) was founded by Anthony Willis with the mission: "To simplify investing while maintaining the professional standards typically reserved for institutional investors."\n\n' +
      '• Investment Philosophy: You Invest • We Manage • You Earn — built on sustainable performance, strategic diversification, long-term value creation, and responsible capital management.\n' +
      '• Regulatory Standing: CGA Trades operates in compliance with regulatory frameworks across the USA, Canada, United Kingdom, Australia, United Arab Emirates, Spain, and Kuwait.\n' +
      '• Security Architecture: Multi-signature cold storage for digital assets, bank-grade SSL encryption, real-time dashboard monitoring, and Transaction PIN protection.',
    category: 'About CGA Trades',
    keywords: [
      'about cga',
      'founder',
      'anthony willis',
      'regulated',
      'regulation',
      'security',
      'safe',
      'trust',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 2,
  },
  {
    id: 'kb_benefits_of_cga',
    title: 'What are the benefits of CGA Trades?',
    alternativeQuestions: [
      'What are the benefits?',
      'Benefits of CGA Trades',
      'Why choose CGA Trades?',
      'Why should I invest with CGA?',
      'What advantages does CGA offer?',
    ],
    answer:
      'Key benefits of investing with CGA Trades include:\n\n' +
      '• Precision Daily ROI Cycles: Earn structured 24-hour returns across Regular, Premium, and Elite plans with automated or customizable AI Bot execution.\n' +
      '• Sovereign Security: Multi-signature cold storage, encrypted transactions, Transaction PIN protection, and unrecognized device alerts.\n' +
      '• Generous Bonuses: Receive a $10 Welcome Bonus upon registration and verification (automatically covering your $10 AI Bot Activation fee on your first investment), a 300% (3x) Investment Bonus asset multiplier upon activation approval, a 2.00% claimable investment reward, and a 5% Referral Bonus.\n' +
      '• Global Reach & Flexible Modes: Available internationally with localized regional deposit/withdrawal support and instant switching between CGA Lite and CGA Beta.\n' +
      '• Multi-Asset Ecosystem & 24/7 Support: Access TWN Tokens, Cloud Mining, Daily Points, Spin & Win, Markets & Securities, 401(k) Retirement, Loans, and 24/7 Customer Support.',
    category: 'Benefits of CGA Trades',
    keywords: [
      'benefits',
      'advantage',
      'advantages',
      'why choose cga',
      'why cga',
      'features',
      '300%',
      'bonus',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 3,
  },
  {
    id: 'kb_account_registration',
    title: 'How do I register on CGA Trades?',
    alternativeQuestions: [
      'How do I register?',
      'How to register an account',
      'How do I create a CGA account?',
      'How do I sign up?',
      'Account registration steps',
    ],
    answer:
      'You can create a CGA Trades account in a few simple steps:\n\n' +
      '1. Go to the Sign Up page and choose either Email & Password registration or Google Sign-In.\n' +
      '2. Enter your full name, username, email address, phone number, and accurately select your Country of residence (regional investment limits and payment options follow your registered account country).\n' +
      '3. If you were invited by a partner, ensure their referral code is entered during registration.\n' +
      '4. Verify your email address (or complete your Google profile phone/country details) to unlock full dashboard features and qualify for your $10 Welcome Bonus.',
    category: 'Account registration',
    keywords: [
      'register',
      'registration',
      'sign up',
      'signup',
      'create account',
      'open account',
      'join cga',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 4,
  },
  {
    id: 'kb_account_verification',
    title: 'How do I verify my account?',
    alternativeQuestions: [
      'Account verification',
      'How do I complete email verification?',
      'Why is my account not verified?',
      'Google profile completion',
      'How to verify CGA account',
    ],
    answer:
      'To verify your CGA Trades account:\n\n' +
      '1. Email Verification: After registering with email and password, enter the verification code or click the verification link sent to your registered email address.\n' +
      '2. Google Accounts: If you signed in with Google, complete your profile by confirming your phone number and registered country when prompted.\n' +
      '3. Security Setup: Once verified, visit Settings (/settings) to configure your 6-digit Transaction PIN for withdrawals and transfers, and authorize any new device login alerts.\n\n' +
      'Note: CGA Support will never ask you for your password, Transaction PIN, OTP, or wallet recovery phrase.',
    category: 'Account verification',
    keywords: [
      'verify',
      'verification',
      'kyc',
      'email verification',
      'verify account',
      'confirm email',
      'google profile',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'account_verification',
    sortOrder: 5,
  },
  {
    id: 'kb_investment_plans',
    title: 'What are the available investment plans?',
    alternativeQuestions: [
      'Investment plans',
      'Tell me about CGA investment plans',
      'What are Regular, Premium, and Elite plans?',
      'What are the ROI rates?',
    ],
    answer:
      'CGA Trades offers three 24-hour investment plans designed for different portfolio levels:\n\n' +
      '• Regular Plan: Entry-level tier. Base ROI: 2.0% daily (weekday) / 1.0% (weekend). Minimum withdrawal: $3.\n' +
      '• Premium Plan: Mid-level accelerated tier. Base ROI: 2.5% daily (weekday) / 1.5% (weekend). Minimum withdrawal: $15,000.\n' +
      '• Elite Plan: Institutional-grade tier. Base ROI: 3.0% daily (weekday) / 1.5% (weekend). Minimum withdrawal: $30,000.\n\n' +
      'Each harvest cycle runs every 24 hours. Active AI Bots or individual admin ROI settings determine your live effective daily rate.',
    category: 'Investment plans',
    keywords: [
      'investment plans',
      'plans',
      'regular plan',
      'premium plan',
      'elite plan',
      'roi',
      'returns',
      'daily roi',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_limits',
    sortOrder: 6,
  },
  {
    id: 'kb_investment_limits',
    title: 'What are the investment plan limits?',
    alternativeQuestions: [
      'Investment limits',
      'What is the minimum and maximum investment?',
      'Minimum investment amount',
      'Plan limits',
    ],
    answer:
      'CGA Trades investment plan limits depend on your registered account country:\n\n' +
      '• Nigeria Registered Accounts: Regular Plan $10 – $90,000 ($10 minimum in Nigeria CGA Lite; $100 minimum threshold in Nigeria CGA Beta) | Premium Plan $100,000 – $900,000 | Elite Plan $1,000,000 – $50,000,000.\n' +
      '• International (Outside Nigeria) Accounts: Regular Plan $100 – $90,000 | Premium Plan $100,000 – $900,000 | Elite Plan $1,000,000 – $50,000,000.\n\n' +
      'Minimum plan withdrawal thresholds are: Regular $3, Premium $15,000, and Elite $30,000.',
    category: 'Investment limits',
    keywords: [
      'limit',
      'limits',
      'minimum investment',
      'maximum investment',
      'minimum',
      'maximum',
      'threshold',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_limits',
    sortOrder: 7,
  },
  {
    id: 'kb_how_to_invest',
    title: 'How do I invest on CGA Trades?',
    alternativeQuestions: [
      'How do I invest?',
      'How to invest',
      'How do I start investing?',
      'How do I activate an investment plan?',
    ],
    answer:
      'To start investing on CGA Trades:\n\n' +
      '1. Deposit Funds: Open Fund / Deposit (/fund/deposit) and fund your Funding Balance using an eligible payment method for your country.\n' +
      '2. Choose a Plan: Navigate to Invest (/invest) and select Regular, Premium, or Elite within your eligible investment range.\n' +
      '3. Activate Investment: Enter your investment amount and submit. Note that deposited funds sitting in your Funding Balance do not earn ROI until committed to an active investment plan.\n' +
      '4. First-Time Bot Activation: On your first verified investment activation, your $10 Welcome Bonus automatically covers the $10 AI Bot Activation fee.\n' +
      '5. Monitor Returns: Track your 24-hour ROI countdown and harvestable earnings directly on your Dashboard (/dashboard).',
    category: 'How to invest',
    keywords: [
      'how to invest',
      'invest',
      'start investing',
      'activate investment',
      'activate plan',
      'funding balance',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_limits',
    sortOrder: 8,
  },
  {
    id: 'kb_investment_enquiries',
    title: 'Investment enquiries: multiple plans, compounding & unactivated funds',
    alternativeQuestions: [
      'Can I have multiple active investment plans?',
      'How does compounding work?',
      'What happens if I forget to activate my investment?',
      'Can I turn on auto-compound?',
    ],
    answer:
      'Frequently asked investment questions:\n\n' +
      '• Multiple Active Plans: Yes — you can run multiple Regular, Premium, or Elite plans simultaneously under a single verified account.\n' +
      '• Unactivated Deposits: Funds approved into your Funding Balance remain safely stored there, but ROI is only generated once you activate an investment plan on the Invest (/invest) page.\n' +
      '• Compounding & Auto-Compound: You can reinvest Available Balance back into your active Investment Assets to increase future 24-hour yield, or enable Auto-Compound in your dashboard settings.',
    category: 'Investment enquiries',
    keywords: [
      'multiple plans',
      'compound',
      'compounding',
      'auto compound',
      'forgot to activate',
      'investment enquiry',
      'enquiries',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 9,
  },
  {
    id: 'kb_how_to_deposit',
    title: 'How do I make a deposit?',
    alternativeQuestions: [
      'How do I deposit?',
      'How to make deposits',
      'How do I put money into my CGA account?',
      'How do I fund my account?',
      'How long does a deposit take?',
    ],
    answer:
      'Follow these steps to deposit funds into your CGA Trades account:\n\n' +
      '1. Open Fund / Deposit (/fund/deposit) from your dashboard.\n' +
      '2. Choose an eligible payment method based on your registered account country (Nigeria accounts: OPay Bank Transfer or BTC/USDT TRC20; International accounts: BTC/USDT TRC20 or requesting bank transfer account details via CGA Support).\n' +
      '3. Send the exact amount using the displayed wallet address or approved bank details.\n' +
      '4. Enter your Transaction ID / payment reference and submit your deposit for verification.\n\n' +
      'Digital asset deposits typically reflect within 10–30 minutes after blockchain confirmation and admin verification.',
    category: 'How to make deposits',
    keywords: [
      'deposit',
      'deposits',
      'fund account',
      'add funds',
      'add money',
      'put money',
      'how to deposit',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    sortOrder: 10,
  },
  {
    id: 'kb_deposit_payment_methods',
    title: 'What deposit payment methods are supported?',
    alternativeQuestions: [
      'Deposit payment methods',
      'What payment methods are accepted?',
      'Can I pay with bank transfer or crypto?',
      'Does CGA accept USDT TRC20 or ERC20?',
    ],
    answer:
      'Supported payment methods depend strictly on your registered account country:\n\n' +
      '• Nigeria Registered Accounts: OPay Bank Transfer ONLY (converted at the live platform NGN/USD rate) + Crypto (Bitcoin Native and USDT TRON TRC20). No other Nigerian bank transfer provider is supported.\n' +
      '• International (Non-Nigeria) Accounts: Crypto (Bitcoin Native and USDT TRON TRC20) AND Bank Transfer Account Details Request via CGA Support Chat or email (support.cgatrades@gmail.com).\n\n' +
      'Important: USDT ERC20 is strictly NOT supported. Always verify you are using TRON (TRC20) for USDT or the Native Bitcoin network for BTC.',
    category: 'Deposit payment methods',
    keywords: [
      'payment method',
      'payment methods',
      'opay',
      'bank transfer',
      'crypto',
      'bitcoin',
      'btc',
      'usdt',
      'trc20',
      'erc20',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    sortOrder: 11,
  },
  {
    id: 'kb_payment_instructions',
    title: 'Official Crypto & Bank Payment Instructions',
    alternativeQuestions: [
      'Payment instructions',
      'What is the BTC or USDT deposit address?',
      'What is the OPay account number?',
      'How do international users request bank transfer details?',
    ],
    answer:
      'Official CGA Trades deposit payment instructions:\n\n' +
      '• Bitcoin (BTC Native Network): bc1p2mw24svf4yg5d6v4lxk5309jlcgcqjdagaefuc0adac9z4ys2p5qfq9t8t\n' +
      '• USDT (TRON TRC20 Network ONLY): TJTym5Qs77hBEr2kEiJPVEQwR4kM2AosSG (Do NOT send via ERC20 or other networks.)\n' +
      '• Nigeria OPay Bank Transfer ONLY: Bank: OPay | Account Number: 6550002094 | Account Name: TAVARI WAVE NETWORK/CGA TRADES\n' +
      '• International Bank Transfers: Submit a Bank Transfer Account Details Request through CGA Support Chat or email support.cgatrades@gmail.com. After completing your transfer, return to the payment screen and submit your Transaction ID.',
    category: 'Payment instructions',
    keywords: [
      'wallet address',
      'deposit address',
      'account number',
      '6550002094',
      'payment instructions',
      'opay details',
      'btc address',
      'usdt address',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    sortOrder: 12,
  },
  {
    id: 'kb_how_to_withdraw',
    title: 'How do I withdraw my funds?',
    alternativeQuestions: [
      'How do I withdraw?',
      'How to make withdrawals',
      'How can I withdraw my money?',
      'What is the withdrawal process?',
      'How do I cash out?',
    ],
    answer:
      'To withdraw earnings from your CGA Trades account:\n\n' +
      '1. Ensure the Withdrawal Portal is open (official window: Monday 9:00 AM – Friday 4:00 PM GMT+1; closed weekends).\n' +
      '2. Make sure your payout wallet or withdrawal destination is configured in your account settings.\n' +
      '3. Open Fund / Withdraw (/fund/withdraw), enter your withdrawal amount, and confirm with your 6-digit Transaction PIN if enabled.\n' +
      '4. Standard Available Balance withdrawals carry a 20% platform withdrawal fee.\n' +
      '5. Rewards Cashback Balance on the Rewards page (/rewards) can be withdrawn separately once it reaches the $10.00 minimum threshold.',
    category: 'How to make withdrawals',
    keywords: [
      'withdraw',
      'withdrawal',
      'withdrawals',
      'cash out',
      'cashout',
      'payout',
      'withdraw money',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_withdrawal_schedule',
    sortOrder: 13,
  },
  {
    id: 'kb_withdrawal_requirements',
    title: 'Withdrawal Requirements, Schedule & Fees',
    alternativeQuestions: [
      'Withdrawal requirements',
      'What are the withdrawal hours or schedule?',
      'What is the withdrawal fee?',
      'Why is the withdrawal portal closed?',
    ],
    answer:
      'CGA Trades withdrawal rules and requirements:\n\n' +
      '• Withdrawal Hours: Monday 9:00 AM through Friday 4:00 PM GMT+1 (WAT). The withdrawal portal is closed on Saturdays and Sundays.\n' +
      '• Withdrawal Fee: 20% fee applies to standard Available Balance withdrawals.\n' +
      '• Minimum Withdrawal Thresholds: Regular Plan $3, Premium Plan $15,000, Elite Plan $30,000; Rewards Cashback Balance $10.00 minimum.\n' +
      '• Security Requirements: A saved withdrawal destination/wallet address and Transaction PIN verification (when configured) are required, and withdrawals must not be frozen on the account.',
    category: 'Withdrawal requirements',
    keywords: [
      'withdrawal fee',
      'withdrawal schedule',
      'withdrawal hours',
      'withdrawal portal',
      'withdrawal requirements',
      'minimum withdrawal',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_withdrawal_schedule',
    sortOrder: 14,
  },
  {
    id: 'kb_referral_programme',
    title: 'How does the CGA referral programme work?',
    alternativeQuestions: [
      'Referral programme',
      'Referral program',
      'How do I invite friends?',
      'Where do I find my referral link?',
    ],
    answer:
      'The CGA Trades Referral Programme lets you invite partners using your personal referral link or referral code available on the Referrals page (/referrals).\n\n' +
      '1. Copy your unique referral link or code from /referrals.\n' +
      '2. Share it with new users so they register using your code.\n' +
      '3. Once your referred partner completes registration and activates their first investment plan, your referral reward becomes eligible to claim.',
    category: 'Referral programme',
    keywords: [
      'referral programme',
      'referral program',
      'referral link',
      'referral code',
      'invite friends',
      'refer',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 15,
  },
  {
    id: 'kb_referral_benefits',
    title: 'What are the referral benefits and bonuses?',
    alternativeQuestions: [
      'What are the referral benefits?',
      'Referral benefits',
      'Referral bonus',
      'How much is the referral bonus?',
      'Tell me about bonuses and rewards',
    ],
    answer:
      'CGA Trades offers multiple verified bonus and referral benefits:\n\n' +
      '• 5% Referral Bonus: Earn 5% of your referred partner’s first activated investment amount, claimable directly from the Referrals (/referrals) or Rewards (/rewards) page.\n' +
      '• $10 Welcome Bonus: Credited to new users upon registration and verification, automatically covering your $10 AI Bot Activation fee on your first investment activation.\n' +
      '• 300% Investment Bonus Multiplier & 2% Cashback Reward: Eligible activated investments receive the 3x asset multiplier on approval plus a 2.00% claimable investment cashback reward on /rewards.',
    category: 'Referral benefits',
    keywords: [
      'referral benefits',
      'referral bonus',
      '5% bonus',
      'welcome bonus',
      'investment bonus',
      'rewards',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 16,
  },
  {
    id: 'kb_account_management',
    title: 'Account Management, CGA Lite vs Beta, PIN & Transfers',
    alternativeQuestions: [
      'Account management',
      'How do I switch between CGA Lite and CGA Beta?',
      'How do I set or change my Transaction PIN?',
      'How does P2P Quick Transfer work?',
    ],
    answer:
      'Manage your CGA account from your Dashboard (/dashboard) and Settings (/settings):\n\n' +
      '• CGA Lite & CGA Beta: All balances and positions sync in real time across both interfaces. On mobile, pull down from the top of the screen to switch between CGA Lite and CGA Beta.\n' +
      '• Transaction PIN & Device Security: Set or update your 6-digit Transaction PIN, toggle notifications, switch language/theme, and authorize devices in Settings (/settings).\n' +
      '• P2P Quick Transfer: Send internal funds to another verified CGA user by username, email, or public ID, protected by your Transaction PIN.',
    category: 'Account management',
    keywords: [
      'account management',
      'settings',
      'transaction pin',
      'pin',
      'cga lite',
      'cga beta',
      'quick transfer',
      'p2p',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 17,
  },
  {
    id: 'kb_transaction_history',
    title: 'Where can I view my transaction history?',
    alternativeQuestions: [
      'Transaction history',
      'How do I check my deposit or withdrawal status?',
      'Where are my past transactions?',
    ],
    answer:
      'All deposits, withdrawals, investment activations, 24-hour ROI harvests, compounding entries, bonuses, and P2P transfers are recorded with live status badges in your Dashboard Transaction History and on the Transactions page (/transactions).\n\n' +
      'If a submitted deposit or withdrawal shows Pending, administration reviews and updates its status once verification completes.',
    category: 'Transaction history',
    keywords: [
      'transaction history',
      'transactions',
      'history',
      'pending deposit',
      'status',
      'ledger',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 18,
  },
  {
    id: 'kb_frequently_asked_questions',
    title: 'Frequently Asked Questions (TWN Token, Points, Spin, Markets, 401k, Loans)',
    alternativeQuestions: [
      'Frequently asked questions',
      'What is TWN token?',
      'How do Daily Points work?',
      'How does Spin and Win work?',
      'Does CGA offer loans, stocks, or 401k retirement?',
    ],
    answer:
      'Additional CGA Trades ecosystem features:\n\n' +
      '• Daily Points Hub (/daily-points): Check in daily to earn +1 PTS. Minimum 10 PTS required to convert at 1 PTS = 10 CGA Tokens (TWN).\n' +
      '• Spin & Win (/spin): $1.00 per spin from Available Balance (or Reward Balance if Available is under $1).\n' +
      '• CGA Token (/token) & Cloud Mining (/mining): Manage TWN holdings and cloud hash-rate mining tiers.\n' +
      '• AI Marketplace (/ai-marketplace): Unlock AI trading bots (Free AI Bot, AI 1.8, AI 2.0, AI 2.5, AI 3.0).\n' +
      '• Markets & Securities (/markets), CGA 401(k) Retirement (/retirement — 20% annual CGA bonus after 12 months), and CGA Loans (/loans).',
    category: 'Frequently asked questions',
    keywords: [
      'faq',
      'frequently asked',
      'twn',
      'token',
      'daily points',
      'spin',
      'mining',
      'ai bot',
      'markets',
      'stocks',
      'bonds',
      'retirement',
      '401k',
      'loans',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 19,
  },
  {
    id: 'kb_contacting_support',
    title: 'How to Contact CGA Customer Support',
    alternativeQuestions: [
      'Contacting customer support',
      'How do I contact customer support?',
      'What is the CGA support email?',
      'How can I submit a support ticket?',
    ],
    answer:
      'You can reach CGA Trades Customer Support 24/7 through any of these official channels:\n\n' +
      '• In-App Live Chat: Ask here to speak with a live support agent at any time.\n' +
      '• Support Portal (/help): Submit support tickets with file attachments (up to 3 MB total) and track ticket history.\n' +
      '• Official Support Emails: Operations Desk (capitalgrowthalliance@gmail.com) and Executive Support Desk (support.cgatrades@gmail.com).',
    category: 'Contacting customer support',
    keywords: [
      'contact support',
      'support email',
      'help center',
      'support ticket',
      'customer service',
      'whatsapp',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 20,
  },
  {
    id: 'kb_request_live_agent',
    title: 'Speak to a Live Customer Support Agent',
    alternativeQuestions: [
      'I want to speak to customer support.',
      'I want to speak with customer support.',
      'I want to talk with customer support.',
      'Request a live support agent',
      'Connect me to a human agent',
    ],
    answer: 'Connecting you to our live customer support queue.',
    category: 'Requesting a live support agent',
    keywords: [
      'live agent',
      'human agent',
      'speak to customer support',
      'talk to support',
      'real person',
      'representative',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: true,
    dynamicContextType: 'none',
    sortOrder: 21,
  },
];
