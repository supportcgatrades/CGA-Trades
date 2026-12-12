import {
  ABOUT_CGA_AUTHORITATIVE,
  CGA_TOKEN_AUTHORITATIVE,
  FAQ_ITEMS_AUTHORITATIVE,
  MINING_AUTHORITATIVE,
  NIGERIA_COMPLIANCE_AUTHORITATIVE,
  OFFICIAL_BUSINESS_OVERVIEW,
  PARTNERS_AUTHORITATIVE,
  PARTNERS_ROUTING_STATEMENT,
  REFERRAL_MILESTONE_BONUSES,
  RETIREMENT_401K_AUTHORITATIVE,
  TRANSFERS_AUTHORITATIVE,
} from './authoritativeAppContent';

export const AUTHORITATIVE_KB_VERSION = '2026.12.12.2';

export const SUPPORT_KB_CATEGORIES = [
  'General Information',
  'Getting Started',
  'Investment',
  'Investment plans',
  'Investment limits',
  'How to invest',
  'Deposit',
  'How to make deposits',
  'Deposit payment methods',
  'Payment instructions',
  'Wallet and Balances',
  'Withdrawal',
  'How to make withdrawals',
  'Withdrawal requirements',
  'Internal Transfer',
  'Rewards',
  'Referral programme',
  'Referral benefits',
  'CGA Token',
  'Mining',
  'Marketplace',
  'Markets & Securities',
  'Loans & Retirement',
  'Security',
  'Account verification',
  'Account registration',
  'Account management',
  'Transaction history',
  'Investment enquiries',
  'About CGA Trades',
  'What is CGA Trades?',
  'Benefits of CGA Trades',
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

export interface SupportKbCategoryItem {
  id: string;
  name: string;
  description?: string;
  displayOrder: number;
  isActive: boolean;
  updatedByName?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface SupportAgentProfile {
  id: string;
  displayName: string;
  gender: 'female' | 'male' | 'neutral';
  roleTitle?: string;
  photoUrl?: string;
  photoDataUrl?: string;
  photoMimeType?: 'image/webp' | 'image/jpeg' | 'image/png';
  photoWidth?: number;
  photoHeight?: number;
  photoByteSize?: number;
  photoUpdatedAt?: any;
  storagePath?: string;
  isActive: boolean;
  updatedByName?: string;
  createdAt?: any;
  updatedAt?: any;
}

export function resolveAgentPhotoSrc(
  agent?: Pick<SupportAgentProfile, 'photoDataUrl' | 'photoUrl'> | null,
  fallbackUrl?: string | null
): string | undefined {
  const candidate =
    String(agent?.photoDataUrl || '').trim() ||
    String(agent?.photoUrl || '').trim() ||
    String(fallbackUrl || '').trim();
  return candidate || undefined;
}

export const DEFAULT_SUPPORT_AGENT_PROFILES: Array<{
  id: string;
  displayName: string;
  gender: 'female' | 'male';
  roleTitle: string;
}> = [
  { id: 'agent_sarah', displayName: 'Sarah', gender: 'female', roleTitle: 'Senior Support Specialist' },
  { id: 'agent_julie', displayName: 'Julie', gender: 'female', roleTitle: 'Client Experience Specialist' },
  { id: 'agent_olivia', displayName: 'Olivia', gender: 'female', roleTitle: 'Senior Support Specialist' },
  { id: 'agent_sophia', displayName: 'Sophia', gender: 'female', roleTitle: 'Client Onboarding Specialist' },
  { id: 'agent_amelia', displayName: 'Amelia', gender: 'female', roleTitle: 'Accounts & Transfers Specialist' },
  { id: 'agent_chloe', displayName: 'Chloe', gender: 'female', roleTitle: 'Customer Experience Specialist' },
  { id: 'agent_lucas', displayName: 'Lucas', gender: 'male', roleTitle: 'Technical Support Specialist' },
  { id: 'agent_james', displayName: 'James', gender: 'male', roleTitle: 'Settlement & Withdrawals Specialist' },
  { id: 'agent_noah', displayName: 'Noah', gender: 'male', roleTitle: 'Portfolio Operations Specialist' },
  { id: 'agent_daniel', displayName: 'Daniel', gender: 'male', roleTitle: 'Compliance & Security Specialist' },
];

export interface SupportKnowledgeEntry {
  id: string;
  title: string;
  alternativeQuestions: string[];
  answer: string;
  category: string;
  keywords: string[];
  followUpEntryIds?: string[];
  followUpQuestions?: string[];
  isActive: boolean;
  publicationStatus?: SupportKnowledgePublicationStatus;
  triggersLiveSupport?: boolean;
  dynamicContextType?: SupportDynamicContextType;
  sortOrder?: number;
  authoritativeVersion?: string;
  adminManualEdit?: boolean;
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
  category: string;
  linkedEntryId: string;
}> = [
  {
    id: 'wq_how_cga_works',
    questionText: 'How does CGA Trades work?',
    isActive: true,
    displayOrder: 0,
    category: 'What is CGA Trades?',
    linkedEntryId: 'kb_what_is_cga_trades',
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
    id: 'wq_deposit',
    questionText: 'How do I deposit?',
    isActive: true,
    displayOrder: 2,
    category: 'How to make deposits',
    linkedEntryId: 'kb_how_to_deposit',
  },
  {
    id: 'wq_withdraw',
    questionText: 'How do withdrawals work?',
    isActive: true,
    displayOrder: 3,
    category: 'How to make withdrawals',
    linkedEntryId: 'kb_how_to_withdraw',
  },
  {
    id: 'wq_live_support',
    questionText: 'I want to talk with customer support.',
    isActive: true,
    displayOrder: 4,
    category: 'Requesting a live support agent',
    linkedEntryId: 'kb_request_live_agent',
  },
];

export const UNMATCHED_FALLBACK_MESSAGE =
  "I'm sorry, I don't clearly understand what you mean, and that question isn't within my verified CGA Trades knowledge base yet. Please write your message a bit more clearly, or tap **Talk to Live Support** below so I can connect you to a live customer support agent.";

export const ASSIGNED_UNMATCHED_FALLBACK_MESSAGE =
  "I'm sorry, I don't clearly understand what you mean — that specific question is not in our verified database or within the scope of my virtual assistant knowledge. Your live customer support agent is already connected in this chat to assist you directly. In the meantime, please clarify your message or explore all Frequently Asked Questions below:";

export interface DefaultSeedEntryInput {
  id: string;
  title: string;
  alternativeQuestions: string[];
  answer: string;
  category: string;
  keywords: string[];
  followUpEntryIds?: string[];
  followUpQuestions?: string[];
  isActive: boolean;
  publicationStatus?: SupportKnowledgePublicationStatus;
  triggersLiveSupport?: boolean;
  dynamicContextType?: SupportDynamicContextType;
  authoritativeVersion?: string;
  adminManualEdit?: boolean;
  sortOrder: number;
}

export const DEFAULT_SUPPORT_KB_ENTRIES: DefaultSeedEntryInput[] = [
  {
    id: 'kb_what_is_cga_trades',
    title: 'How does CGA Trades work?',
    alternativeQuestions: [
      'How does CGA Trade work?',
      'How does CGA work?',
      'Explain how CGA Trades works',
      'How does the platform work?',
    ],
    answer:
      `${FAQ_ITEMS_AUTHORITATIVE[0].answerPlain}\n\n` +
      `• **Official Platform & Slogan:** ${OFFICIAL_BUSINESS_OVERVIEW.website} — *"${OFFICIAL_BUSINESS_OVERVIEW.slogan}"* with **${OFFICIAL_BUSINESS_OVERVIEW.oversightLabel}**.\n` +
      'Getting started inside your account:\n' +
      '1. **Register & Verify:** Sign up using Email or Google and confirm your country of residence.\n' +
      '2. **Deposit into Funding Balance:** Fund your account via Crypto (**USDT TRC20** or **BTC Native**) or regional Bank Transfer (**OPay** in Nigeria, or Bank Details Request internationally).\n' +
      '3. **Activate an Investment Plan:** Choose **Regular**, **Premium**, or **Elite** on the Invest (`/invest`) page. Returns are generated only from active investment deployments across 24-hour cycles.\n' +
      '4. **Track & Withdraw:** Monitor your **Total Assets**, **Funding Balance**, and **Available Balance** on `/dashboard` and withdraw available profits Monday 9:00 AM – Friday 4:00 PM GMT+1.',
    category: 'What is CGA Trades?',
    keywords: [
      'how cga works',
      'how does cga trade work',
      'how does cga work',
      'how does cga trades work',
      'platform overview',
      'managed assets',
    ],
    followUpEntryIds: [
      'kb_how_to_deposit',
      'kb_how_to_invest',
      'kb_ai_marketplace',
      'kb_how_to_withdraw',
      'kb_investment_plans',
    ],
    followUpQuestions: [
      'How do I deposit?',
      'How do I invest on CGA Trades?',
      'What is the AI Marketplace and how do AI bots work?',
      'How do I withdraw my funds?',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 1,
  },
  {
    id: 'kb_getting_started',
    title: 'How do I get started on CGA Trades?',
    alternativeQuestions: [
      'How can I get started with CGA Trades?',
      'How do I get started?',
      'How do I start investing?',
      "I'm new here, how do I begin?",
      'What steps do I follow to invest?',
      'How do I make my first investment?',
      'Getting started guide',
      'New user guide',
      'Where do I begin on CGA?',
      'How do I begin?',
    ],
    answer:
      'Getting started with your investment on CGA Trades takes these clear in-app steps:\n\n' +
      '1. **Open Invest (`/invest`):** Select **Invest** from your main dashboard.\n' +
      '2. **Choose Your Plan & Amount:** Pick **Regular** (`$100–$90,000`, or `$10–$90,000` in Nigeria CGA Lite), **Premium** (`$100,000–$900,000`), or **Elite** (`$1,000,000–$50,000,000`), enter your amount, and click **Confirm**.\n' +
      '3. **Review Summary & Accept Terms:** Check the **Investment Summary**, tick the **CGA Trades Investment Terms** checkbox, and click **Proceed to Payment**.\n' +
      '4. **Complete Payment & Submit Proof:** Pay via an eligible method shown inside the official payment screen, submit your **Transaction ID / Hash** (or sender details), and tap **"I\'ve paid"**. Verification typically takes **15–45 minutes**.',
    category: 'Getting Started',
    keywords: [
      'getting started',
      'get started',
      'begin',
      'new here',
      'new user',
      'onboarding',
      'first steps',
      'first investment',
      'steps to follow',
      'start investing',
    ],
    followUpEntryIds: [
      'kb_how_to_deposit',
      'kb_how_to_invest',
      'kb_ai_marketplace',
      'kb_how_to_withdraw',
      'kb_investment_plans',
    ],
    followUpQuestions: [
      'How do I deposit?',
      'How do I invest on CGA Trades?',
      'What is the AI Marketplace and how do AI bots work?',
      'How do I withdraw my funds?',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 2,
  },
  {
    id: 'kb_about_cga_trades',
    title: 'What is CGA Trades?',
    alternativeQuestions: [
      'Tell me about CGA Trades',
      'Tell me about CGA',
      'About CGA Trades',
      'About Us',
      'Who founded CGA Trades?',
      'Who is the founder of CGA Trades?',
      'Who is Anthony Willis?',
      'Who founded CGA Trades and what is its vision?',
      "What is CGA Trades' investment philosophy?",
      'What is CGA investment philosophy?',
      'What is CGA vision and mission?',
    ],
    answer:
      `${ABOUT_CGA_AUTHORITATIVE.heroLead} Official website: **${OFFICIAL_BUSINESS_OVERVIEW.website}** • Brand Slogan: **"${OFFICIAL_BUSINESS_OVERVIEW.slogan}"**\n\n` +
      `${ABOUT_CGA_AUTHORITATIVE.heroSub}\n\n` +
      `• **Founder & Vision (${ABOUT_CGA_AUTHORITATIVE.founder}):** Anthony Willis founded CGA Trades with a clear and ambitious vision: ${ABOUT_CGA_AUTHORITATIVE.visionQuote} ${ABOUT_CGA_AUTHORITATIVE.visionDetail}\n` +
      `• **Our Investment Philosophy — ${ABOUT_CGA_AUTHORITATIVE.philosophyTagline}:** Built on four pillars: **Sustainable performance** (Long-term growth focus), **Strategic diversification** (Multi-market presence), **Long-term value creation** (Wealth accumulation), and **Responsible capital management** (Risk control first).\n` +
      `• **Operating Model & Execution:** Active individual client accounts paired with institutional-grade execution routed via No-Dealing Desk (NDD) Straight Through Processing (STP) liquidity partners, backed by **${OFFICIAL_BUSINESS_OVERVIEW.oversightLabel}**.\n` +
      `• **Markets We Operate In:** ${ABOUT_CGA_AUTHORITATIVE.marketsSummary} (${ABOUT_CGA_AUTHORITATIVE.marketTags.join(', ')}).\n` +
      `• **Security & Protection:** ${ABOUT_CGA_AUTHORITATIVE.securitySummary} (**${OFFICIAL_BUSINESS_OVERVIEW.securityProtocol}**, AES-256 & SSL encryption, 2FA/PIN, multi-signature cold storage, Portfolio Monitoring).\n` +
      `• **Our Mission:** "${ABOUT_CGA_AUTHORITATIVE.missionStatement}" ${ABOUT_CGA_AUTHORITATIVE.missionDetail}`,
    category: 'About CGA Trades',
    keywords: [
      'what is cga trades',
      'tell me about cga trades',
      'about cga',
      'about us',
      'founder',
      'founded',
      'anthony willis',
      'vision',
      'mission',
      'philosophy',
      'investment philosophy',
      'you invest we manage you earn',
    ],
    followUpEntryIds: [
      'kb_how_to_deposit',
      'kb_how_to_invest',
      'kb_investment_plans',
      'kb_ai_marketplace',
      'kb_how_to_withdraw',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 3,
  },
  {
    id: 'kb_benefits_of_cga',
    title: 'What are the benefits of CGA Trades?',
    alternativeQuestions: [
      'What are the benefits of CGA?',
      'What are the benefits?',
      'Benefits of CGA Trades',
      'Benefits of CGA',
      'Why choose CGA Trades?',
      'Why should I invest with CGA?',
      'What advantages does CGA offer?',
      'What perks does CGA offer?',
    ],
    answer:
      'Here are the core benefits offered on CGA Trades:\n\n' +
      '• **5% Referral Commission:** Earn **5%** when someone registers using your referral link/code and activates their investment.\n' +
      '• **Tiered Referral Milestone Bonuses:** Separate fixed rewards as your active referrals reach **15 ($20)**, **30 ($45)**, **50 ($90)**, **100 ($240)**, **250 ($500)**, and **500 ($1,500)**.\n' +
      '• **$10 Welcome Bonus:** Receive a **$10 Welcome Bonus** upon registration and account verification.\n' +
      '• **2% Investment Activation Bonus:** Claim a **2% bonus** on eligible investment activations.\n' +
      '• **300% Investment Bonus:** Eligible approved investments receive the **300% investment multiplier**.\n' +
      '• **Daily Check-In CGA Points (`PTS`) & CGA Token (`TWN`):** Earn daily check-in **CGA Points** (distinct from `TWN` tokens) that can be converted on `/rewards` or `/daily-points`.',
    category: 'Benefits of CGA Trades',
    keywords: [
      'benefits',
      'benefit',
      'advantage',
      'advantages',
      'perks',
      'why choose cga',
      'why cga',
      '5% referral',
      'welcome bonus',
      '300% investment bonus',
      'cga points',
    ],
    followUpEntryIds: [
      'kb_how_to_deposit',
      'kb_how_to_invest',
      'kb_ai_marketplace',
      'kb_how_to_withdraw',
      'kb_investment_plans',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 4,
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
      '1. Go to the **Sign Up** screen and select **Email & Password** or **Google Sign-In**.\n' +
      '2. Provide your full name, username, email, phone number, and accurately select your **Country of residence** (regional limits and bank deposit channels depend strictly on your registered account country).\n' +
      '3. Add a partner’s **Referral Code** if you were invited.\n' +
      '4. Complete email verification (or Google profile completion) to unlock full functionality and your **$10 Welcome Bonus**.',
    category: 'Account registration',
    keywords: ['register', 'registration', 'sign up', 'signup', 'create account', 'open account'],
    followUpEntryIds: [
      'kb_account_verification',
      'kb_how_to_deposit',
      'kb_how_to_invest',
      'kb_ai_marketplace',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 5,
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
      'To complete account verification:\n\n' +
      '1. **Email Verification:** After registering with email and password, enter the verification code or click the link sent to your registered email.\n' +
      '2. **Google Sign-In Users:** Confirm your **phone number** and **country** when prompted so regional rules sync properly.\n' +
      '3. **Transaction Security:** Open **Settings (`/settings`)** to set your **Transaction PIN** and authorize any unrecognized device prompts.\n\n' +
      'CGA Support will never ask you for your password, Transaction PIN, OTP, or recovery phrase.',
    category: 'Account verification',
    keywords: ['verify', 'verification', 'kyc', 'email verification', 'google profile', 'confirm email'],
    followUpEntryIds: [
      'kb_how_to_deposit',
      'kb_how_to_invest',
      'kb_ai_marketplace',
      'kb_how_to_withdraw',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'account_verification',
    sortOrder: 6,
  },
  {
    id: 'kb_investment_plans',
    title: 'What are the available investment plans?',
    alternativeQuestions: [
      'What investment plans are available?',
      'Investment plans',
      'Tell me about CGA investment plans',
      'What are Regular, Premium, and Elite plans?',
      'What are the Regular, Premium, and Elite limits and returns?',
      'What are the ROI rates?',
    ],
    answer:
      'CGA Trades offers three 24-hour investment plans:\n\n' +
      '• **Regular Plan:** `$100–$90,000` (Configured cycle ROI **2.0% daily Weekday** / **1.0% Weekend**; `$10` minimum for Nigeria accounts on CGA Lite)\n' +
      '• **Premium Plan:** `$100,000–$900,000` (Configured cycle ROI **2.5% daily Weekday** / **1.5% Weekend**)\n' +
      '• **Elite Plan:** `$1,000,000–$50,000,000` (Configured cycle ROI **3.0% daily Weekday** / **1.5% Weekend**)\n\n' +
      'Each plan runs on a **24-hour harvest cycle**. *Note: Configured rates reflect plan structure targets subject to market performance and active AI bot settings; CGA Trades does not guarantee fixed profits.*',
    category: 'Investment plans',
    keywords: ['investment plans', 'plans', 'regular plan', 'premium plan', 'elite plan', 'roi', 'daily roi', 'limits and returns', 'tiers', 'packages'],
    followUpEntryIds: [
      'kb_investment_limits',
      'kb_how_to_invest',
      'kb_investment_calculator_roi',
      'kb_investment_enquiries',
    ],
    followUpQuestions: [
      'What are the investment plan limits?',
      'How do I invest?',
      'How much can I earn daily and weekly?',
      'How does compounding and auto-compound work?',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_limits',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 7,
  },
  {
    id: 'kb_investment_limits',
    title: 'What are the investment plan limits?',
    alternativeQuestions: [
      'Investment limits',
      'What are the Regular, Premium, and Elite limits?',
      'What is the minimum and maximum investment?',
      'What is the minimum investment?',
      'What is the maximum investment?',
      'Minimum investment amount',
      'Plan limits',
    ],
    answer:
      'Here are the current investment plan ranges on CGA Trades:\n\n' +
      '• **Regular Plan:** `$100–$90,000` (`$10` minimum for Nigeria users in **CGA Lite** mode; `$100` in **CGA Beta** and International accounts)\n' +
      '• **Premium Plan:** `$100,000–$900,000`\n' +
      '• **Elite Plan:** `$1,000,000–$50,000,000`',
    category: 'Investment limits',
    keywords: ['limit', 'limits', 'minimum investment', 'maximum investment', 'minimum', 'maximum', 'threshold'],
    followUpEntryIds: [
      'kb_investment_plans',
      'kb_how_to_invest',
      'kb_investment_calculator_roi',
      'kb_investment_enquiries',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_limits',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 8,
  },
  {
    id: 'kb_how_to_invest',
    title: 'How do I invest on CGA Trades?',
    alternativeQuestions: [
      'How do I invest?',
      'How can I invest?',
      'How do I invest on CGA?',
      'How do I invest with CGA?',
      'How to invest',
      'I want to start investing',
      'I want to invest',
      'How can I get started investing?',
      'What is the investment process?',
      'What steps do I follow to invest?',
      'How do I make my first investment?',
      'How do I activate an investment plan?',
    ],
    answer:
      'Follow these exact steps to invest on CGA Trades:\n\n' +
      '1. **Open Invest (`/invest`):** Click **Invest** from your dashboard.\n' +
      '2. **Select Plan & Enter Amount:** Choose **Regular** (`$100–$90,000`, or `$10–$90,000` in Nigeria CGA Lite), **Premium** (`$100,000–$900,000`), or **Elite** (`$1,000,000–$50,000,000`), enter your amount, and click **Confirm**.\n' +
      '3. **Review Investment Summary:** Check your plan, daily yield rate, and trading engine details.\n' +
      '4. **Agree to Terms:** Tick the **CGA Trades Investment Terms** checkbox and click **Proceed to Payment**.\n' +
      '5. **Select Payment Method:** Choose an eligible method for your registered country (**Nigeria**: OPay Bank Transfer or Crypto [`BTC Native` / `USDT TRC20`]; **International**: Crypto [`BTC Native` / `USDT TRC20`] or **Request Bank Transfer Details**; or your eligible Wallet Balance).\n' +
      '6. **Complete Payment:** Use ONLY the verified payment details shown inside the official app payment screen (never send money to unverified personal accounts).\n' +
      '7. **Submit Proof:** Enter your **Transaction ID / Hash** (and sender details if paying by bank) and tap **"I\'ve paid"**. Verification typically takes **15–45 minutes**.',
    category: 'How to invest',
    keywords: ['how to invest', 'invest', 'start investing', 'activate investment', 'activate plan', 'investment process', 'first investment'],
    followUpEntryIds: [
      'kb_investment_plans',
      'kb_investment_limits',
      'kb_investment_calculator_roi',
      'kb_investment_enquiries',
    ],
    followUpQuestions: [
      'What are the available investment plans?',
      'What are the investment plan limits?',
      'How much can I earn daily and weekly?',
      'How does compounding and auto-compound work?',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 9,
  },
  {
    id: 'kb_investment_calculator_roi',
    title: 'How much can I earn daily and weekly?',
    alternativeQuestions: [
      'How much will I earn?',
      'How does ROI work?',
      'What is my daily return?',
      'What is my weekly return?',
      'What is my total return?',
      'How does the 300% multiplier work?',
      'Calculate my investment return',
    ],
    answer:
      'Your returns follow the live CGA ROI engine (which truncates yields downward to 2 decimals, never rounding upward):\n\n' +
      '• **Regular (`$100–$90,000`):** **2.0%** per weekday (`$2.00` per `$100`) and **1.0%** per weekend day (`$1.00` per `$100`). Across 5 weekdays + 2 weekend days = **12.0% weekly** (`$12.00` per `$100`).\n' +
      '• **Premium (`$100,000–$900,000`):** **2.5%** per weekday / **1.5%** per weekend day (**15.5% weekly**).\n' +
      '• **Elite (`$1,000,000–$50,000,000`):** **3.0%** per weekday / **1.5%** per weekend day (**18.0% weekly**).\n\n' +
      '**Important Engine Rules:** Active AI Bots (**AI 1.8 / Free Bot = 0.5%**, **AI 2.0 = 2.0%**, **AI 2.5 = 2.5%**, **AI 3.0 = 3.0%**) or admin rate overrides determine your exact live rate. When an investment is approved with the **300% (3x) Investment Bonus**, your earning **Total Assets** base multiplies by 3x. Ask me with any specific dollar amount (e.g., `"How much will I earn if I invest $500?"`) for an exact calculation!',
    category: 'Investment',
    keywords: ['earn', 'daily return', 'weekly return', 'total return', 'roi work', 'calculate', 'profit', '300%'],
    followUpEntryIds: [
      'kb_investment_enquiries',
      'kb_investment_plans',
      'kb_investment_limits',
      'kb_ai_marketplace',
    ],
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_limits',
    sortOrder: 10,
  },
  {
    id: 'kb_investment_enquiries',
    title: 'How does compounding and auto-compound work?',
    alternativeQuestions: [
      'How does compounding work?',
      'Can I turn on auto-compound?',
      'What are the auto-compound durations?',
    ],
    answer:
      'Key details on compounding and auto-compound on your **Dashboard (`/dashboard`)**:\n\n' +
      '• **Manual Compounding:** Reinvest your **Available Balance** directly into your **Total Assets** to grow future 24-hour payouts.\n' +
      '• **Auto-Compound Schedules:** Toggle **Auto-Compound** on `/dashboard` for scheduled compounding durations of **15, 30, 90, 180, or 365 days**, automatically reinvesting daily harvests until your chosen duration ends.',
    category: 'Investment enquiries',
    keywords: ['compound', 'compounding', 'auto compound', 'duration', '15', '30', '90', '180', '365'],
    followUpEntryIds: [
      'kb_multiple_investment_plans',
      'kb_investment_calculator_roi',
      'kb_wallet_balances_overview',
      'kb_how_to_invest',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 11,
  },
  {
    id: 'kb_multiple_investment_plans',
    title: 'Can I maintain multiple active investment plans simultaneously?',
    alternativeQuestions: [
      'Can I run multiple investment plans?',
      'Can I run multiple investment plans at the same time?',
      'Can I have multiple active investment plans?',
      'Can I open more than one investment plan at once?',
      'Multiple investment plans',
    ],
    answer: FAQ_ITEMS_AUTHORITATIVE[5].answerPlain,
    category: 'Frequently asked questions',
    keywords: ['multiple', 'multiple plans', 'simultaneously', 'run multiple', 'several plans', 'combination', 'same time'],
    followUpEntryIds: ['kb_investment_plans', 'kb_how_to_invest', 'kb_investment_enquiries'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 11.2,
  },
  {
    id: 'kb_forgot_activate_investment',
    title: 'What happens if I forget to activate my investment after depositing?',
    alternativeQuestions: [
      'What happens if I forget to activate my investment?',
      'What happens if I deposit and forget to activate an investment?',
      'Why is my deposit not earning ROI yet?',
      'Forgot to activate investment after depositing',
    ],
    answer:
      `${FAQ_ITEMS_AUTHORITATIVE[7].answerPlain}\n\n` +
      'Approved deposits sit inside your **Funding Balance** on your Dashboard until you visit **Invest (`/invest`)** and activate your preferred investment plan.',
    category: 'Frequently asked questions',
    keywords: ['forget', 'forgot', 'activate', 'unactivated', 'depositing', 'wallet balance', 'roi generation'],
    followUpEntryIds: ['kb_how_to_invest', 'kb_wallet_balances_overview', 'kb_post_deposit_status'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 11.4,
  },
  {
    id: 'kb_how_to_deposit',
    title: 'How do I deposit?',
    alternativeQuestions: [
      'How can I deposit?',
      'How do I make a deposit?',
      'How do deposits work?',
      'Deposit',
      'How to make deposits',
      'What is the minimum deposit?',
      'Minimum deposit',
      'Minimum deposit limit',
      'How can I fund my account?',
      'I want to add money',
      'How do I fund my wallet?',
      'I want to put money into my account',
      'How do I add funds?',
    ],
    answer:
      'Follow these steps to deposit funds into your CGA Trades **Funding Balance**:\n\n' +
      '1. Open **Fund / Deposit (`/fund/deposit`)**, enter your USD amount (**`$10` minimum** in Nigeria **CGA Lite** mode; **`$100` minimum** in Nigeria **CGA Beta** mode and all International accounts), and tap **Proceed to fund**.\n' +
      '2. Choose a payment method eligible for your **registered account country**:\n' +
      '   • **Nigeria:** **OPay Bank Transfer ONLY** or **Crypto (`USDT TRC20` / `BTC Native`)**. Always pay strictly using the official details shown inside the deposit screen — never send funds to any unverified or personal bank account.\n' +
      '   • **International:** **Crypto (`USDT TRC20` / `BTC Native`)** or **Request Bank Transfer Details** via CGA Support Chat / Email (`support.cgatrades@gmail.com`).\n' +
      '3. Complete the transfer using the official details shown on the deposit payment screen.\n' +
      '4. Submit your **Transaction ID / Hash** and tap **"I\'ve paid"**. Verified deposits credit your **Funding Balance** (open **Invest (`/invest`)** afterward to activate a plan and start earning ROI).',
    category: 'How to make deposits',
    keywords: ['deposit', 'deposits', 'minimum deposit', 'min deposit', 'fund account', 'fund wallet', 'add funds', 'add money', 'put money'],
    followUpEntryIds: [
      'kb_post_deposit_status',
      'kb_deposit_payment_methods',
      'kb_payment_instructions',
      'kb_wallet_balances_overview',
      'kb_internal_transfers',
      'kb_cga_token_twn',
    ],
    followUpQuestions: [
      'What happens after I deposit?',
      'What deposit payment methods are supported?',
      'How do the three account balances work?',
      'How does Internal Transfer work?',
      'What is CGA Token (TWN) and how do I buy it?',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 12,
  },
  {
    id: 'kb_post_deposit_status',
    title: 'How long does it take for my deposit to reflect?',
    alternativeQuestions: [
      'How long does a deposit take?',
      'What happens after I deposit?',
      'What happens afterwards after deposit?',
      'My deposit is pending',
      'Why is my deposit pending or failed?',
      'Where do deposited funds go?',
    ],
    answer:
      `${FAQ_ITEMS_AUTHORITATIVE[6].answerPlain}\n\n` +
      'Here is what happens right after you submit a deposit:\n' +
      '1. **Pending Verification:** Submitting your Transaction ID creates a **Pending** deposit record on **Transactions (`/transactions`)** while administration verifies your blockchain hash or bank transfer reference.\n' +
      '2. **Credited to Funding Balance:** Once verified, funds enter your **Funding Balance** (NOT directly into active investments). To start earning daily ROI, open **Invest (`/invest`)** and activate a plan.\n' +
      '3. **Wrong Network Warning:** Requesting international bank details does not complete payment until you pay and submit your Transaction ID; wrong-network transfers (such as USDT ERC20) cannot be credited.',
    category: 'Deposit',
    keywords: ['how long deposit', 'deposit reflect', 'timeframe', '10 30 minutes', 'after deposit', 'pending deposit', 'failed deposit', 'credited'],
    followUpEntryIds: [
      'kb_how_to_invest',
      'kb_forgot_activate_investment',
      'kb_wallet_balances_overview',
      'kb_payment_instructions',
      'kb_request_live_agent',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 13,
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
      '• **Nigeria Accounts:** **OPay Bank Transfer ONLY** (converted at the live platform NGN/USD rate) + Crypto (**Bitcoin Native** and **USDT TRON TRC20**). No other Nigerian bank provider is supported.\n' +
      '• **International (Non-Nigeria) Accounts:** Crypto (**Bitcoin Native** and **USDT TRON TRC20**) + **Bank Transfer Account Details Request** via CGA Support Chat or `support.cgatrades@gmail.com`.\n\n' +
      '**Important:** **USDT ERC20 is strictly NOT supported.** Always send USDT exclusively on **TRON (TRC20)** and Bitcoin on the **Native BTC** network.',
    category: 'Deposit payment methods',
    keywords: ['payment method', 'payment methods', 'opay', 'bank transfer', 'crypto', 'btc', 'usdt', 'trc20', 'erc20'],
    followUpEntryIds: [
      'kb_payment_instructions',
      'kb_how_to_deposit',
      'kb_post_deposit_status',
      'kb_how_to_invest',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    sortOrder: 14,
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
      'To view official, up-to-date CGA Trades payment details safely:\n\n' +
      '1. Open **Fund / Deposit (`/fund/deposit`)** (for wallet funding) or **Invest (`/invest`) -> Proceed to Payment** (for direct plan activation).\n' +
      '2. Select your preferred supported option based on your registered country:\n' +
      '   • **Crypto (`Bitcoin BTC Native` or `USDT TRON TRC20 ONLY`):** Copy the live wallet address directly from the official in-app payment screen. *(Never send USDT on ERC20 or BEP20.)*\n' +
      '   • **Nigeria Bank Transfer (`OPay ONLY`):** View the official OPay transfer details inside the payment screen — **never** send funds to unverified personal accounts.\n' +
      '   • **International Bank Transfers:** Tap **Request Bank Transfer Details** inside the payment screen to open a priority ticket in CGA Support Chat (or email `support.cgatrades@gmail.com`).\n\n' +
      'After completing your transfer, return to the payment screen, submit your **Transaction ID / Hash**, and tap **"I\'ve paid"**. For account safety, raw wallet addresses and bank account numbers are never sent directly in chatbot replies.',
    category: 'Payment instructions',
    keywords: ['wallet address', 'deposit address', 'account number', 'opay details', 'btc address', 'usdt address', 'payment details'],
    followUpEntryIds: [
      'kb_post_deposit_status',
      'kb_how_to_deposit',
      'kb_deposit_payment_methods',
      'kb_how_to_invest',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_deposits',
    sortOrder: 15,
  },
  {
    id: 'kb_wallet_balances_overview',
    title: 'How do the three account balances work?',
    alternativeQuestions: [
      'Where can I see my funding balance?',
      'What is Total Asset, Funding Balance, and Available Balance?',
      'Difference between Total Asset, Funding Balance, and Available Balance',
      'Explain my dashboard balances',
      'Where is my available balance?',
    ],
    answer:
      'Your CGA Trades Dashboard displays **three distinct wallet balances** — each with a specific role:\n\n' +
      '1. **Total Assets (`Total Invested`):** The total investment capital actively deployed in your investment plans (including any approved **300% 3x multiplier**). This balance generates your 24-hour daily ROI and is **NOT directly withdrawable** as cash.\n' +
      '2. **Funding Balance:** Your liquid deposit wallet holding approved deposits and incoming funding transfers. Use it on **Invest (`/invest`)** to activate plans, purchase **CGA Tokens (`/token`)**, unlock AI bots, or send **internal P2P transfers**.\n' +
      '3. **Available Balance:** Your realized, harvested ROI earnings and credited profits. This is the balance eligible for **Withdrawals (`/fund/withdraw`)**, compounding into Total Assets, or P2P transfers.',
    category: 'Wallet and Balances',
    keywords: ['total asset', 'total assets', 'funding balance', 'available balance', 'three balances', 'wallets', 'balances'],
    followUpEntryIds: [
      'kb_total_asset_balance',
      'kb_how_to_invest',
      'kb_how_to_withdraw',
      'kb_internal_transfers',
      'kb_investment_enquiries',
    ],
    followUpQuestions: [
      'Can I withdraw my Total Asset?',
      'How do I invest?',
      'How do I withdraw my funds?',
      'How do I transfer funds internally to another user?',
      'How does compounding work?',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 16,
  },
  {
    id: 'kb_total_asset_balance',
    title: 'Can I withdraw my Total Asset?',
    alternativeQuestions: [
      'Can I withdraw total asset?',
      'Why can I not withdraw my Total Assets?',
      'Difference between Total Asset and Available Balance',
      'How is Total Asset calculated?',
    ],
    answer:
      '**No — Total Assets cannot be withdrawn directly.** Here is why:\n\n' +
      '• **Total Assets** represents capital actively locked inside your running investment contracts (plus any approved 300% multiplier capacity or compounded capital) that generates your 24-hour daily ROI.\n' +
      '• Every 24 hours, your **daily ROI earnings** flow into your **Available Balance** (or auto-compound back into Total Assets if Auto-Compound is switched on).\n' +
      '• When you submit a cashout on **Fund / Withdraw (`/fund/withdraw`)**, payouts are drawn exclusively from your **Available Balance** (minimum `$200`, subject to the 20% withdrawal fee and Monday–Friday GMT+1 schedule).',
    category: 'Wallet and Balances',
    keywords: ['withdraw total asset', 'withdraw assets', 'total invested', 'cannot withdraw asset', 'available vs asset'],
    followUpEntryIds: [
      'kb_wallet_balances_overview',
      'kb_how_to_withdraw',
      'kb_investment_calculator_roi',
      'kb_investment_enquiries',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 17,
  },
  {
    id: 'kb_how_to_withdraw',
    title: 'How do I withdraw my funds?',
    alternativeQuestions: [
      'How do I withdraw?',
      'How to make withdrawals',
      'How can I withdraw my money?',
      'I want to make a new withdrawal',
      'How do I request a withdrawal?',
      'How do I cash out?',
    ],
    answer:
      'To request a new withdrawal from your **Available Balance**:\n\n' +
      '1. Confirm the **Withdrawal Portal** is open (**Monday 9:00 AM – Friday 4:00 PM GMT+1**; closed on weekends).\n' +
      '2. Ensure your **Available Balance** meets the **`$200` minimum withdrawal threshold** (`$10.00` separately on **Rewards (`/rewards`)** for cashback rewards).\n' +
      '3. Open **Fund / Withdraw (`/fund/withdraw`)**, enter the USD amount (note: a **20% withdrawal fee** applies to standard withdrawals), and select **Crypto (`USDT TRC20` or `BTC Native`)** or **Nigerian Bank Transfer** (Nigeria accounts).\n' +
      '4. Verify your payout address/bank details and confirm with your **Transaction PIN**.\n\n' +
      'Submitted requests appear in **Transactions (`/transactions`)** while processed by administration.',
    category: 'How to make withdrawals',
    keywords: ['request withdrawal', 'new withdrawal', 'how to withdraw', 'cash out', 'cashout', 'payout'],
    followUpEntryIds: [
      'kb_withdrawal_requirements',
      'kb_withdrawal_pending',
      'kb_withdrawal_rejected_failed',
      'kb_wallet_balances_overview',
      'kb_request_live_agent',
    ],
    followUpQuestions: [
      'What are the withdrawal schedule, fees, and limits?',
      'Why is my withdrawal pending?',
      'Why was my withdrawal rejected or unavailable?',
      'Can I withdraw my Total Asset?',
      'I want to talk with customer support.',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_withdrawal_schedule',
    sortOrder: 18,
  },
  {
    id: 'kb_withdrawal_requirements',
    title: 'What are the withdrawal schedule, fees, and limits?',
    alternativeQuestions: [
      'What is the withdrawal window?',
      'When can I withdraw?',
      'Can I withdraw on Saturday or Sunday?',
      'Can I withdraw on weekends?',
      'What time do withdrawals close on Friday?',
      'When can I withdraw and what time do withdrawals close on Friday?',
      'What time do withdrawals open on Monday?',
      'Withdrawal requirements',
      'What is the withdrawal fee?',
      'What happens with withdrawals on weekends?',
      'Withdrawal schedule',
    ],
    answer:
      'Official CGA Trades withdrawal schedule and rules:\n\n' +
      '• **Operational Window:** **Monday 9:00 AM – Friday 4:00 PM GMT+1 (WAT)**.\n' +
      '• **Weekend & Closing Rule:** Withdrawals are **closed on Saturdays and Sundays** and close **Friday at 4:00 PM GMT+1**, reopening **Monday at 9:00 AM GMT+1**.\n' +
      '• **Standard Minimum Withdrawal (`/fund/withdraw`):** **`$200`** from Available Balance (Rewards Cashback withdrawals on `/rewards` have a separate **`$10.00`** minimum threshold).\n' +
      '• **Withdrawal Fee:** **`20%`** platform fee deducted from the requested withdrawal amount on `/fund/withdraw`.\n' +
      '• **Destination & Verification:** Requires a valid Crypto (`USDT TRC20` or `BTC`) or eligible Nigeria Bank destination and Transaction PIN confirmation when set (unless withdrawals are restricted/frozen on the account).',
    category: 'Withdrawal requirements',
    keywords: [
      'withdrawal schedule',
      'withdrawal window',
      'when can i withdraw',
      'weekend',
      'weekends',
      'saturday',
      'sunday',
      'friday',
      'monday',
      'close',
      'closing',
      '4:00 pm',
      '9:00 am',
      'withdrawal fee',
      '20%',
      '$200',
      'hours',
    ],
    followUpEntryIds: [
      'kb_how_to_withdraw',
      'kb_withdrawal_pending',
      'kb_withdrawal_rejected_failed',
      'kb_wallet_balances_overview',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_withdrawal_schedule',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 19,
  },
  {
    id: 'kb_withdrawal_pending',
    title: 'Why is my withdrawal pending?',
    alternativeQuestions: [
      'Check a pending withdrawal',
      'My withdrawal is pending',
      'My withdrawal has not been approved',
      'Why is my withdrawal delayed?',
      'Pending withdrawal status',
    ],
    answer:
      'When a withdrawal shows **Pending** in **Transactions (`/transactions`)**:\n\n' +
      '• Every withdrawal goes through security and ledger verification by administration before settlement dispatch.\n' +
      '• Pending status means your request has been queued cleanly — please avoid submitting duplicate requests for the same funds.\n' +
      '• Requests submitted near Friday 4:00 PM GMT+1 closing or during high-volume cycles may carry into the next weekday operational window.\n\n' +
      'If your withdrawal has been pending for an unusually long period or you need an agent to review your Transaction ID, select **Request Live Support Agent** below.',
    category: 'Withdrawal',
    keywords: ['pending withdrawal', 'withdrawal pending', 'not approved', 'delayed withdrawal', 'withdrawal delay'],
    followUpEntryIds: [
      'kb_withdrawal_requirements',
      'kb_withdrawal_rejected_failed',
      'kb_transaction_history',
      'kb_request_live_agent',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_withdrawal_schedule',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 20,
  },
  {
    id: 'kb_withdrawal_rejected_failed',
    title: 'Why was my withdrawal rejected or unavailable?',
    alternativeQuestions: [
      'Resolve a rejected withdrawal',
      'Why was my withdrawal rejected?',
      'Failed withdrawal',
      'I cannot withdraw',
      'Why is the withdrawal portal locked?',
      'Withdrawals are frozen or disabled',
    ],
    answer:
      'Common reasons a withdrawal cannot proceed or is rejected:\n\n' +
      '1. **Outside Operational Hours:** Withdrawals are closed on Saturdays & Sundays and outside **Monday 9:00 AM – Friday 4:00 PM GMT+1**.\n' +
      '2. **Below `$200` Minimum or Insufficient Available Balance:** Ensure you are withdrawing from **Available Balance** (not **Total Assets** or **Funding Balance**) and meet the `$200` threshold.\n' +
      '3. **Incorrect Destination or Wrong Network:** Using an unsupported network (e.g., ERC20 instead of TRC20) or mismatched bank account details causes rejection so funds can be protected.\n' +
      '4. **Account Restriction / PIN Mismatch:** Security holds (`withdrawals_frozen`) or unverified Transaction PIN entries pause withdrawals.\n\n' +
      'If a rejected withdrawal needs manual resolution, connect with a live support agent below.',
    category: 'Withdrawal',
    keywords: ['rejected withdrawal', 'failed withdrawal', 'cannot withdraw', 'portal closed', 'frozen withdrawal', 'declined'],
    followUpEntryIds: [
      'kb_withdrawal_requirements',
      'kb_how_to_withdraw',
      'kb_total_asset_balance',
      'kb_request_live_agent',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'regional_withdrawal_schedule',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 21,
  },
  {
    id: 'kb_internal_transfers',
    title: 'How does Internal Transfer work?',
    alternativeQuestions: [
      'Internal Transfer',
      'How do I move funds between my own wallets?',
      'Move funds between my wallets',
      'How do internal transfers work?',
      'How do I transfer funds?',
    ],
    answer:
      `**${TRANSFERS_AUTHORITATIVE.internalTransfer.label}** (*"${TRANSFERS_AUTHORITATIVE.internalTransfer.subtitle}"*) lets you move funds between your own wallets inside the **Transfer** modal:\n\n` +
      `• **Selectable Wallets:** ${TRANSFERS_AUTHORITATIVE.internalTransfer.wallets.map((w) => `**${w}**`).join(', ')}.\n` +
      '• **Rule:** Choose a source wallet and a different destination wallet, enter the amount, and authorize with your **Transfer PIN**.\n\n' +
      `If you want to send funds to another platform user instead, select **${TRANSFERS_AUTHORITATIVE.userTransfer.label}** (*"${TRANSFERS_AUTHORITATIVE.userTransfer.subtitle}"*) using their **8-digit Public ID**.`,
    category: 'Internal Transfer',
    keywords: ['internal transfer', 'own wallet', 'move funds', 'funding wallet', 'available balance', 'referral earnings', 'reward wallet'],
    followUpEntryIds: [
      'kb_user_transfer',
      'kb_wallet_balances_overview',
      'kb_security_protection',
      'kb_transaction_history',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 22,
  },
  {
    id: 'kb_user_transfer',
    title: 'How does User Transfer work?',
    alternativeQuestions: [
      'User Transfer',
      'How do I transfer funds internally to another user?',
      'How do I send money to another user?',
      'What ID do I need for User Transfer?',
      'What user ID do I need for transfer?',
      'How does P2P transfer work?',
      'What is the 8-digit Public ID?',
    ],
    answer:
      `**${TRANSFERS_AUTHORITATIVE.userTransfer.label}** (*"${TRANSFERS_AUTHORITATIVE.userTransfer.subtitle}"*) allows you to send funds directly to another user:\n\n` +
      `1. **Required Recipient ID:** Enter the recipient's **${TRANSFERS_AUTHORITATIVE.userTransfer.requiredId}**. The Transfer modal automatically verifies and displays the recipient account.\n` +
      `2. **Select Source & Destination Wallets:** Pick your source wallet (${TRANSFERS_AUTHORITATIVE.userTransfer.senderWallets.map((w) => `**${w}**`).join(', ')}) and the recipient's destination wallet (${TRANSFERS_AUTHORITATIVE.userTransfer.recipientWallets.map((w) => `**${w}**`).join(', ')}).\n` +
      `3. **Authorization:** ${TRANSFERS_AUTHORITATIVE.userTransfer.auth}`,
    category: 'Internal Transfer',
    keywords: [
      'user transfer',
      'another user',
      'send money',
      'public id',
      '8-digit',
      '8 digit',
      'transfer id',
      'what id',
      'recipient',
      'transfer pin',
    ],
    followUpEntryIds: [
      'kb_internal_transfers',
      'kb_wallet_balances_overview',
      'kb_security_protection',
      'kb_transaction_history',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 22.5,
  },
  {
    id: 'kb_rewards_system',
    title: 'How do I earn and use rewards?',
    alternativeQuestions: [
      'How do I earn rewards?',
      'How do rewards work?',
      'How do Daily Points work?',
      'How does Spin and Win work?',
      'What is the $10 Welcome Bonus?',
      'What is the 2% cashback multiplier?',
    ],
    answer:
      'CGA Trades includes verified reward programs accessible on **Rewards (`/rewards`)** and **Daily Points (`/daily-points`)**:\n\n' +
      '• **$10 Welcome Bonus:** Credited on signup/verification; automatically covers your initial AI Bot activation eligibility.\n' +
      '• **2% Investment Activation Bonus:** Claimable on `/rewards` when your investment activates.\n' +
      '• **Daily Check-In Points (`CGA Points`):** Claim daily check-in **CGA Points**, which are intended to be converted into **CGA Tokens** in the future upon token launch.\n' +
      '• **300% Investment Bonus:** Approved investments receive the 300% investment multiplier.',
    category: 'Rewards',
    keywords: ['rewards', 'reward', 'daily points', 'pts', 'cga points', 'cashback', '2%', 'welcome bonus', '$10'],
    followUpEntryIds: [
      'kb_referral_benefits',
      'kb_benefits_of_cga',
      'kb_cga_token_twn',
      'kb_how_to_invest',
    ],
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 23,
  },
  {
    id: 'kb_referral_programme',
    title: 'How does the CGA referral programme work?',
    alternativeQuestions: [
      'Referral programme',
      'Referral program',
      'How do I invite friends?',
      'Where do I find my referral link?',
      'How do referrals work?',
    ],
    answer:
      'The CGA Trades Referral Programme rewards you when partners join and invest using your link:\n\n' +
      '1. Visit **Referrals (`/referrals`)** to copy your personal **Referral Link** or **Referral Code**.\n' +
      '2. Share it with friends or partners so they register with your code attached.\n' +
      '3. When a referred user creates an account and **activates their first investment**, your **5% Referral Bonus** unlocks for claiming on `/referrals` or `/rewards`.',
    category: 'Referral programme',
    keywords: ['referral programme', 'referral program', 'referral link', 'referral code', 'invite friends', 'referrals'],
    followUpEntryIds: ['kb_referral_benefits', 'kb_rewards_system', 'kb_how_to_invest'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 24,
  },
  {
    id: 'kb_referral_benefits',
    title: 'What are the referral benefits and bonuses?',
    alternativeQuestions: [
      'What are the referral benefits?',
      'Referral benefits',
      'Referral bonus',
      'How much is the referral bonus?',
      'What bonuses are available?',
      'What are the Referral Milestone Bonuses?',
      'What is the difference between the 5% Referral Bonus and Referral Milestone Bonuses?',
    ],
    answer:
      'Verified CGA referral & investment bonuses (note that the 5% commission and milestone bonuses are two separate programs):\n\n' +
      '• **5% Referral Commission (Per-Partner):** Earn **5%** of your referred partner’s **first activated investment amount**, claimable from **Referrals (`/referrals`)** or **Rewards (`/rewards`)**.\n' +
      '• **Tiered Referral Milestone Bonuses (Separate Fixed Threshold Rewards):**\n' +
      REFERRAL_MILESTONE_BONUSES.map(
        (m) => `  – **${m.referrals} active referrals** → **$${m.bonusUsd.toLocaleString()}** bonus`
      ).join('\n') +
      '\n• **300% (3x) Investment Multiplier:** Eligible approved investment plans scale to 3x earning assets (`amount × 3`).\n' +
      '• **2.00% Cashback Bonus & $10 Welcome Bonus:** Instant 2% reward claim on investment activation plus $10 signup bonus covering your initial AI bot activation fee.',
    category: 'Referral benefits',
    keywords: [
      'referral benefits',
      'referral bonus',
      '5%',
      'bonuses',
      '300%',
      'commission',
      'milestone',
      'milestones',
      '15 referrals',
      '30 referrals',
      '50 referrals',
      '100 referrals',
      '250 referrals',
      '500 referrals',
    ],
    followUpEntryIds: ['kb_referral_programme', 'kb_rewards_system', 'kb_cga_points_vs_token', 'kb_investment_calculator_roi'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 25,
  },
  {
    id: 'kb_cga_points_vs_token',
    title: 'What is the difference between CGA Points and CGA Token (TWN)?',
    alternativeQuestions: [
      'Difference between CGA Points and CGA Token',
      'What are CGA Points?',
      'How do Daily Check-In points convert?',
      'Are CGA Points the same as TWN tokens?',
    ],
    answer:
      `${FAQ_ITEMS_AUTHORITATIVE[11].answerPlain}\n\n` +
      '• **CGA Points (`PTS`):** Earned via Daily Check-In (`+1 PTS` per 24 hours). Redeemable on `/rewards` at `$0.10/PTS` (min `$10.00` reward balance) or convertible on `/daily-points` at `1 PTS = 10 TWN` (minimum `10 PTS`), supporting future ecosystem token launch conversions.\n' +
      '• **CGA Token (`TWN`):** Platform utility token (**1,000,000,000 total supply**, `ZWA-20 HyperLink` protocol, reference price `$0.00446 USD`) managed on `/token` and earned via Cloud Mining on `/mining`.',
    category: 'CGA Token',
    keywords: ['cga points', 'pts', 'daily check-in', 'difference', 'twn', 'cga token', 'convert points'],
    followUpEntryIds: ['kb_cga_token_twn', 'kb_rewards_system', 'kb_mining_portal'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 25.5,
  },
  {
    id: 'kb_cga_token_twn',
    title: 'What is CGA Token (TWN) and how do I buy it?',
    alternativeQuestions: [
      'What is CGA Token?',
      'How do I purchase CGA tokens?',
      'What is TWN token?',
      'How does CGA Token work?',
      'How do I buy TWN?',
      'CGA Token portal',
      'What is the total supply and current reference price of CGA Token (TWN)?',
      'What is the total supply and price of CGA Token?',
      'How many TWN tokens equal 1 USD or USDT?',
      'What are the TWN conversion rates?',
    ],
    answer:
      `**${CGA_TOKEN_AUTHORITATIVE.name} (\`${CGA_TOKEN_AUTHORITATIVE.symbol}\`)** — ${CGA_TOKEN_AUTHORITATIVE.tagline}\n\n` +
      `• **Token Specifications (\`/token\`):** Total Supply: **${CGA_TOKEN_AUTHORITATIVE.totalSupply}** • Protocol Type: **${CGA_TOKEN_AUTHORITATIVE.protocolType}** • Reference Price: **${CGA_TOKEN_AUTHORITATIVE.referencePriceUsd}** • Peak Staking Yield: **${CGA_TOKEN_AUTHORITATIVE.peakStakingYield}**.\n` +
      `• **Conversion Rates:** ${CGA_TOKEN_AUTHORITATIVE.conversionRates}.\n` +
      `• **How to Buy:** ${CGA_TOKEN_AUTHORITATIVE.buyMethods.join(' or ')}.\n` +
      `• **Send & Earn:** ${CGA_TOKEN_AUTHORITATIVE.sendMethod} ${CGA_TOKEN_AUTHORITATIVE.otherPaths}`,
    category: 'CGA Token',
    keywords: [
      'cga token',
      'twn',
      'token',
      'zwa-20',
      'buy token',
      'purchase token',
      '1,000,000,000',
      'total supply',
      'reference price',
      'conversion rate',
      'usd',
      'usdt',
      'equal',
      '0.00446',
      '224.22',
    ],
    followUpEntryIds: [
      'kb_mining_portal',
      'kb_user_transfer',
      'kb_wallet_balances_overview',
      'kb_rewards_system',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 26,
  },
  {
    id: 'kb_mining_portal',
    title: 'How does Cloud Mining work on CGA Trades?',
    alternativeQuestions: [
      'Tell me about Mining',
      'How does mining work?',
      'Mining portal',
      'How do I start mining?',
      'What mining machines are available?',
      'How does the Free Mining Machine work?',
      'What paid mining machines are available?',
    ],
    answer:
      'The **Mining Portal (`/mining`)** allows you to mine **TWN** through the starter Free Mining Machine and six Premium ASIC miners:\n\n' +
      `• **${MINING_AUTHORITATIVE.freeMiner.name} (\`${MINING_AUTHORITATIVE.freeMiner.model}\`):** \`${MINING_AUTHORITATIVE.freeMiner.hashrate}\` • Generates **${MINING_AUTHORITATIVE.freeMiner.cycleReward}**.\n` +
      `• **Premium ASIC Machines (${MINING_AUTHORITATIVE.premiumCycle}):**\n` +
      MINING_AUTHORITATIVE.premiumMachines
        .map(
          (m) =>
            `  – **${m.name}:** \`${m.hashrate}\` (${m.efficiency}) • **${m.hourlyRate}** (\`${m.dailyOutput}\`) • Price: **${m.price}**`
        )
        .join('\n') +
      '\n\nYou can activate the Free Mining Machine directly or subscribe to Premium miners using balance or crypto and claim harvested TWN in the portal.',
    category: 'Mining',
    keywords: ['mining', 'mine', 'miner', 'free mining', 'md-free-v4', 'antminer', 'whatsminer', 'avalon', 'hashrate', 'cloud mining'],
    followUpEntryIds: ['kb_cga_token_twn', 'kb_how_to_deposit', 'kb_ai_marketplace', 'kb_how_to_invest'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 27,
  },
  {
    id: 'kb_ai_marketplace',
    title: 'What is the AI Marketplace and how do AI bots work?',
    alternativeQuestions: [
      'How does the AI Marketplace work?',
      'What are AI trading bots?',
      'How much do AI bots cost?',
      'AI 2.0 AI 2.5 AI 3.0 bots',
    ],
    answer:
      'The **AI Marketplace (`/ai-marketplace`)** provides automated trading bots that set or enhance your daily ROI execution rate:\n\n' +
      '• **Free AI Bot / AI 1.8:** Default entry execution (`0.5%` baseline daily ROI).\n' +
      '• **AI 2.0 (`$50` upgrade, or unlocked with Regular Plan):** **`2.0%`** daily ROI rate.\n' +
      '• **AI 2.5 (`$200` upgrade, or unlocked with Premium Plan):** **`2.5%`** daily ROI rate.\n' +
      '• **AI 3.0 (`$500` upgrade, or unlocked with Elite Plan):** **`3.0%`** daily ROI rate.\n\n' +
      'Once unlocked, you can activate any owned robot from your AI Marketplace or Dashboard.',
    category: 'Marketplace',
    keywords: ['marketplace', 'ai marketplace', 'ai bot', 'robot', 'ai 2.0', 'ai 2.5', 'ai 3.0', 'bot upgrade'],
    followUpEntryIds: [
      'kb_investment_calculator_roi',
      'kb_investment_plans',
      'kb_how_to_deposit',
      'kb_how_to_invest',
    ],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 28,
  },
  {
    id: 'kb_markets_securities',
    title: 'How do Markets & Securities (Stocks, Bonds, Mutual Funds) work?',
    alternativeQuestions: [
      'Does CGA offer stocks, bonds, or mutual funds?',
      'How does the Markets section work?',
      'Securities trading on CGA',
    ],
    answer:
      'In **CGA Beta**, the **Markets & Securities (`/markets`)** section gives access to traditional and institutional asset classes:\n\n' +
      '• **Asset Categories:** Trade **Stocks (`/markets/stocks`)**, **Bonds (`/markets/bonds`)**, and **Mutual Funds (`/markets/mutual-funds`)**.\n' +
      '• **Order Types & Tracking:** Submit **Market**, **Limit**, **Stop**, or **Stop-Limit** buy/sell orders, manage a custom **Watchlist (`/markets/watchlist`)**, and monitor real-time holdings and unrealized gains in **Securities Portfolio (`/markets/portfolio`)** and **Orders (`/markets/orders`)**.',
    category: 'Markets & Securities',
    keywords: ['markets', 'securities', 'stocks', 'bonds', 'mutual funds', 'watchlist', 'limit order'],
    followUpEntryIds: ['kb_401k_retirement', 'kb_retirement_loans', 'kb_account_management', 'kb_how_to_deposit'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 29,
  },
  {
    id: 'kb_401k_retirement',
    title: 'How does the CGA 401(k) Retirement Account work?',
    alternativeQuestions: [
      'Tell me about 401K',
      'Tell me about 401(k)',
      'What is the 401k account?',
      'How does the 20% 401K bonus work?',
      'How does CGA 401k retirement work?',
      'How does the 20% annual CGA retirement bonus work?',
    ],
    answer:
      `**CGA ${RETIREMENT_401K_AUTHORITATIVE.title} (\`/retirement\`)** provides an **${RETIREMENT_401K_AUTHORITATIVE.highlights.join(' • ')}** dedicated to long-term retirement investing:\n\n` +
      '**How CGA Retirement Works (5 Steps):**\n' +
      RETIREMENT_401K_AUTHORITATIVE.steps
        .map((s) => `• **${s.step} — ${s.title}:** ${s.desc}`)
        .join('\n') +
      `\n\n**20% Annual CGA Retirement Bonus (12-Month Eligibility Cycle):**\n` +
      `${RETIREMENT_401K_AUTHORITATIVE.bonusSummary}\n` +
      RETIREMENT_401K_AUTHORITATIVE.examples
        .map((ex) => `• **${ex.label}:** ${ex.principal} → **${ex.bonus}** (Total After Bonus: **${ex.total}**)`)
        .join('\n') +
      `\n\n**Available Investment Options:** ${RETIREMENT_401K_AUTHORITATIVE.strategies.map((st) => `**${st.name}** (${st.strategy})`).join(', ')}.\n\n` +
      `**Important Distinction:** ${RETIREMENT_401K_AUTHORITATIVE.importantDistinction}`,
    category: 'Loans & Retirement',
    keywords: ['401k', '401(k)', 'retirement', '20% retirement bonus', '20% bonus', 'cga horizon 2050', 'balanced wealth'],
    followUpEntryIds: ['kb_retirement_loans', 'kb_markets_securities', 'kb_account_management'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 30,
  },
  {
    id: 'kb_retirement_loans',
    title: 'How do CGA Loans work?',
    alternativeQuestions: [
      'Does CGA offer loans?',
      'How do CGA Loans work?',
      'What loan products are available?',
      'Does CGA offer loans or 401k retirement?',
    ],
    answer:
      'In **CGA Beta**, the **CGA Loans (`/loans`)** module offers structured credit products:\n\n' +
      '• **Available Loan Categories:** **Personal Loans (`$1,000–$100,000`, `5.9%` base APR, 12–60 mos)**, **Business Loans (`$10,000–$500,000`, `6.4%` base APR, 12–84 mos)**, **Auto Loans (`$5,000–$150,000`, `4.8%` base APR)**, and property/specialized credit with application status tracking, offer acceptance, and repayment history.\n' +
      '• **401(k) Retirement:** For retirement investing and the 20% annual bonus, visit **401(k) Account (`/retirement`)**.',
    category: 'Loans & Retirement',
    keywords: ['loan', 'loans', 'borrow', 'credit', 'personal loan', 'business loan', 'auto loan'],
    followUpEntryIds: ['kb_401k_retirement', 'kb_account_management', 'kb_markets_securities', 'kb_request_live_agent'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 30.5,
  },
  {
    id: 'kb_security_protection',
    title: 'How do I protect my account, Transaction PIN & password?',
    alternativeQuestions: [
      'Security settings',
      'How do I set or change my Transaction PIN?',
      'How do I change or reset my password?',
      'How is my CGA account protected?',
      'Is my investment secure with CGA?',
      'What security infrastructure and encryption does CGA Trades use?',
    ],
    answer:
      `${FAQ_ITEMS_AUTHORITATIVE[4].answerPlain}\n\n` +
      `• **Endpoint & Encryption Standards:** Protected by **\`${OFFICIAL_BUSINESS_OVERVIEW.securityProtocol}\`**, **AES-256**, and bank-grade SSL encryption across all requests.\n` +
      `• **Asset & Account Safeguards:** Multi-signature cold storage, Two-Factor Authentication (**2FA**), **Transaction / Transfer PIN** on \`/settings\`, **Portfolio Monitoring**, and **${OFFICIAL_BUSINESS_OVERVIEW.oversightLabel}**.\n` +
      '• **Password & Device Security:** Trigger a Password Reset Email anytime, authorize unrecognized logins, and manage active sessions in `/settings/security`.\n' +
      'Remember: CGA Trades staff and this assistant will **never** request your password, PIN, OTP, or wallet recovery phrase.',
    category: 'Security',
    keywords: [
      'security',
      'secure',
      'transaction pin',
      'transfer pin',
      'pin',
      'password',
      '2fa',
      'two factor',
      'reset password',
      'cold storage',
      'ssl',
      'aes-256',
      'aes256',
      'cga_secured_endpoint_1024',
      'endpoint',
      '1024',
      'human oversight',
      'unmonitored',
      'portfolio monitoring',
    ],
    followUpEntryIds: ['kb_human_oversight_monitoring', 'kb_account_verification', 'kb_internal_transfers', 'kb_how_to_withdraw'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 31,
  },
  {
    id: 'kb_human_oversight_monitoring',
    title: 'How do 24/7 Human Oversight and Portfolio Monitoring work?',
    alternativeQuestions: [
      'What is 24/7 human oversight?',
      'Does CGA have unmonitored trading?',
      'How does portfolio monitoring work?',
      'What is 0.0% unmonitored trading?',
    ],
    answer:
      `CGA Trades operates on a continuous risk-supervision model:\n\n` +
      `• **${OFFICIAL_BUSINESS_OVERVIEW.oversightLabel}:** Automated AI trading algorithms never execute blindly in isolation — dedicated trading and risk analysts supervise market exposure continuously across all 24-hour trading sessions.\n` +
      `• **Real-Time Portfolio Monitoring:** Every active plan node, ROI cycle, collateral reserve, and security event is tracked live inside your Dashboard (\`/dashboard\`) and monitored internally against volatility spikes.`,
    category: 'Security',
    keywords: ['human oversight', 'oversight', 'unmonitored', '0.0%', 'portfolio monitoring', 'monitoring', 'risk control'],
    followUpEntryIds: ['kb_how_to_deposit', 'kb_how_to_invest', 'kb_ai_marketplace', 'kb_how_to_withdraw'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 31.2,
  },
  {
    id: 'kb_profit_guarantee_risk_disclosure',
    title: 'Are profits or daily returns guaranteed on CGA Trades?',
    alternativeQuestions: [
      'Are profits guaranteed?',
      'Does CGA guarantee profits?',
      'Is return guaranteed?',
      'What are the investment risks?',
    ],
    answer:
      `**No — financial market investments do not carry guaranteed profits.**\n\n` +
      `• **Configured Cycle Rates vs. Risk:** ${OFFICIAL_BUSINESS_OVERVIEW.riskDisclosure}\n` +
      `• **Risk Mitigation:** CGA Trades applies diversification across Forex, Crypto, Commodities, and Stocks alongside NDD/STP routing, internal reserve protocols, and **${OFFICIAL_BUSINESS_OVERVIEW.oversightLabel}**, while always being transparent about market risk.`,
    category: 'Investment enquiries',
    keywords: ['guarantee', 'guaranteed', 'guaranteed profit', 'risk', 'risks', 'lose money', 'fixed return'],
    followUpEntryIds: ['kb_investment_plans', 'kb_how_to_invest', 'kb_ai_marketplace', 'kb_how_to_withdraw'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 31.4,
  },
  {
    id: 'kb_account_management',
    title: 'How do I switch between CGA Lite and CGA Beta?',
    alternativeQuestions: [
      'Account management',
      'What is the difference between CGA Lite and CGA Beta?',
      'How do I switch modes?',
      'How do I use CGA Beta or CGA Lite?',
    ],
    answer:
      'CGA Trades offers two synced interface experiences:\n\n' +
      '• **CGA Lite:** Classic, streamlined view focused on core deposits, investments, daily ROI, rewards, and withdrawals.\n' +
      '• **CGA Beta:** Full workspace adding customizable dashboard widgets, **CGA Token (`TWN`)**, **Internal/User Transfers**, **Markets & Securities**, **401(k) Retirement**, and **CGA Loans**.\n' +
      '• **How to Switch:** Use the **Switch to CGA Beta / CGA Lite** control (or pull down from the top on mobile). All balances and investments remain synced automatically.',
    category: 'Account management',
    keywords: ['account management', 'cga lite', 'cga beta', 'switch mode', 'lite', 'beta', 'settings'],
    followUpEntryIds: ['kb_internal_transfers', 'kb_wallet_balances_overview', 'kb_cga_token_twn', 'kb_security_protection'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 32,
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
      'All deposits, withdrawals, investment activations, 24-hour ROI harvests, compounding entries, bonuses, and P2P transfers appear with live status badges on your **Dashboard (`/dashboard`)** and **Transactions (`/transactions`)** page.\n\n' +
      'You can filter by type or status (`Pending`, `Approved`, `Completed`, `Rejected`) and inspect transaction receipts anytime.',
    category: 'Transaction history',
    keywords: ['transaction history', 'transactions', 'history', 'status', 'ledger', 'receipt'],
    followUpEntryIds: ['kb_post_deposit_status', 'kb_withdrawal_pending', 'kb_wallet_balances_overview', 'kb_request_live_agent'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 33,
  },
  {
    id: 'kb_partners',
    title: "Who are CGA Trades' partners?",
    alternativeQuestions: [
      'Who are CGA Trades partners?',
      'Partners',
      'Who does CGA partner with?',
      'CGA institutional partners',
      'Tell me about CGA partners',
      'Does CGA Trades operate with NDD or STP liquidity?',
      'Does CGA use NDD or STP routing?',
      'Is OPay a partner of CGA Trades?',
    ],
    answer:
      `CGA Trades collaborates with these **${PARTNERS_AUTHORITATIVE.length} official financial, brokerage, fintech payment, exchange, and charting partners** listed on **Partners (\`/partners\`)**:\n\n` +
      PARTNERS_AUTHORITATIVE.map(
        (p, idx) =>
          `${idx + 1}. **${p.name}** (*${p.category}*, Est. ${p.established} • Partner since ${p.partneredSince}) — ${p.highlights.join('; ')}.`
      ).join('\n') +
      `\n\n**Routing & Liquidity Statement:** ${PARTNERS_ROUTING_STATEMENT}`,
    category: 'Frequently asked questions',
    keywords: [
      'partner',
      'partners',
      'partnerships',
      'binance',
      'tradingview',
      'headway',
      'exness',
      'oanda',
      'coinbase',
      'kucoin',
      'okx',
      'ic markets',
      'octafx',
      'opay',
      'ndd',
      'stp',
      'liquidity',
      'no-dealing desk',
      'straight through processing',
    ],
    followUpEntryIds: ['kb_how_to_deposit', 'kb_how_to_invest', 'kb_ai_marketplace', 'kb_how_to_withdraw'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 34,
  },
  {
    id: 'kb_faq_regulation',
    title: 'Is CGA Trades regulated in my country?',
    alternativeQuestions: [
      'Is CGA Trades regulated in my country or region?',
      'Is CGA Trades regulated?',
      'Is CGA Trades registered or regulated?',
      'Where is CGA Trades registered?',
      'CGA regulation and compliance',
      'Corporate regulatory compliance and investor protection',
    ],
    answer:
      `${FAQ_ITEMS_AUTHORITATIVE[9].answerPlain}\n\n` +
      `• **Global Corporate Compliance & Investor Assurance (\`/regulatory-compliance\`):** Maintained across the USA, UK, UAE, Canada, Australia, Singapore, Switzerland, Spain, Italy, Portugal, Kuwait, and Nigeria.\n` +
      `• **Nigeria Oversight & Distinction:** ${NIGERIA_COMPLIANCE_AUTHORITATIVE.cacSummary} Alongside oversight frameworks from **SEC Nigeria** and **NAICOM**.`,
    category: 'Frequently asked questions',
    keywords: ['regulated', 'regulation', 'registered', 'compliance', 'region', 'usa', 'canada', 'uk', 'australia', 'uae', 'spain', 'kuwait', 'nigeria', 'investor protection', 'corporate assurance'],
    followUpEntryIds: ['kb_how_to_deposit', 'kb_how_to_invest', 'kb_ai_marketplace', 'kb_how_to_withdraw', 'kb_investment_plans'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 34.5,
  },
  {
    id: 'kb_nigeria_compliance_cac_sec_naicom',
    title: 'How are CAC, SEC Nigeria, and NAICOM covered in CGA Trades compliance?',
    alternativeQuestions: [
      'Is CGA registered with CAC in Nigeria?',
      'What does CAC registration mean for CGA Trades?',
      'How do SEC Nigeria and NAICOM apply to CGA Trades?',
      'Tell me about independent verification and corporate assurance',
    ],
    answer:
      `**Corporate Regulatory Compliance, Investor Protection & Institutional Assurance (Nigeria & Global — \`/regulatory-compliance\`):**\n\n` +
      `• **CAC (Corporate Affairs Commission):** ${NIGERIA_COMPLIANCE_AUTHORITATIVE.cacSummary}\n` +
      `• **SEC Nigeria:** ${NIGERIA_COMPLIANCE_AUTHORITATIVE.secNigeriaSummary}\n` +
      `• **NAICOM:** ${NIGERIA_COMPLIANCE_AUTHORITATIVE.naicomSummary}\n` +
      `• **Customer & Investor Protection:** ${NIGERIA_COMPLIANCE_AUTHORITATIVE.investorProtection}\n` +
      `• **Independent Verification & Corporate Assurance:** ${NIGERIA_COMPLIANCE_AUTHORITATIVE.independentVerification} ${NIGERIA_COMPLIANCE_AUTHORITATIVE.corporateAssurance}`,
    category: 'Frequently asked questions',
    keywords: ['cac', 'sec nigeria', 'naicom', 'corporate affairs commission', 'national insurance commission', 'independent verification', 'corporate assurance', 'investor protection', 'registration vs license'],
    followUpEntryIds: ['kb_how_to_deposit', 'kb_how_to_invest', 'kb_ai_marketplace', 'kb_how_to_withdraw'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 34.7,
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
      'You can reach CGA Trades Customer Support 24/7 through these official channels:\n\n' +
      '• **In-App Live Chat:** Ask right here to be connected with a live customer support agent.\n' +
      '• **Help Center (`/help`):** Submit formal tickets with image/document attachments (up to 3 MB total) and review past ticket threads.\n' +
      '• **Official Emails:** Operations Desk (`capitalgrowthalliance@gmail.com`) and Executive Support (`support.cgatrades@gmail.com`).',
    category: 'Contacting customer support',
    keywords: ['contact support', 'support email', 'help center', 'support ticket', 'whatsapp', 'email'],
    followUpEntryIds: ['kb_request_live_agent', 'kb_post_deposit_status', 'kb_withdrawal_pending'],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: false,
    dynamicContextType: 'none',
    sortOrder: 35,
  },
  {
    id: 'kb_request_live_agent',
    title: 'Speak to a Live Customer Support Agent',
    alternativeQuestions: [
      'Connect me to live support',
      'Can someone attend to me?',
      'I want to speak with an agent',
      'I need a human agent',
      'Support personnel, please',
      'Connect me to a customer service personnel',
      'Can I chat with support?',
      'I need help from a real person',
      'I want to talk with customer support.',
      'I want to speak to customer support.',
      'I want to talk to live support.',
      'I want to speak to customer service.',
      'Connect me to an agent.',
      'I need a human assistant.',
      'I want to chat with a real person.',
      'I need customer assistance.',
      'Live support.',
      'Live chat.',
      'Can someone help me?',
      'I want to speak with a support representative.',
      'Connect me to customer care.',
    ],
    answer: 'Your request has been received. Connecting you to our live customer support team.',
    category: 'Requesting a live support agent',
    keywords: [
      'live agent',
      'human agent',
      'speak to customer support',
      'talk to support',
      'real person',
      'representative',
      'customer care',
      'support personnel',
      'customer service personnel',
      'attend to me',
      'live chat',
      'live support',
    ],
    followUpEntryIds: [],
    isActive: true,
    publicationStatus: 'published',
    triggersLiveSupport: true,
    dynamicContextType: 'none',
    authoritativeVersion: AUTHORITATIVE_KB_VERSION,
    sortOrder: 36,
  },
];

export const AUTHORITATIVE_ALL_FAQ_QUESTIONS: string[] = DEFAULT_SUPPORT_KB_ENTRIES.filter(
  (e) => e.isActive && !e.triggersLiveSupport
).map((e) => e.title);

const NEWLY_ADDED_AUTHORITATIVE_IDS = new Set([
  'kb_401k_retirement',
  'kb_user_transfer',
  'kb_multiple_investment_plans',
  'kb_forgot_activate_investment',
  'kb_faq_regulation',
  'kb_cga_points_vs_token',
  'kb_human_oversight_monitoring',
  'kb_profit_guarantee_risk_disclosure',
  'kb_nigeria_compliance_cac_sec_naicom',
]);

function isEntryPubliclyActive(entry: Partial<SupportKnowledgeEntry> | null | undefined): boolean {
  if (!entry || entry.isActive !== true) return false;
  if (!entry.publicationStatus) return true;
  return entry.publicationStatus === 'published';
}

/**
 * Reconciles Firestore KB docs with current authoritative codebase defaults so stale
 * previously-seeded docs automatically reflect verified app changes while honoring
 * genuine custom Admin edits (`adminManualEdit === true`) and admin custom entries.
 */
export function reconcileKnowledgeBaseEntries(
  firestoreEntries: SupportKnowledgeEntry[],
  seeded: boolean
): SupportKnowledgeEntry[] {
  const safeFirestore = Array.isArray(firestoreEntries) ? firestoreEntries : [];
  if (safeFirestore.length === 0 && !seeded) {
    return DEFAULT_SUPPORT_KB_ENTRIES.map((e) => ({ ...e }));
  }

  const defaultById = new Map<string, DefaultSeedEntryInput>(
    DEFAULT_SUPPORT_KB_ENTRIES.map((d) => [d.id, d])
  );
  const seenIds = new Set<string>();
  const merged: SupportKnowledgeEntry[] = [];

  for (const fsDoc of safeFirestore) {
    if (!fsDoc?.id) continue;
    seenIds.add(fsDoc.id);
    if (!isEntryPubliclyActive(fsDoc)) continue;

    const authoritativeDef = defaultById.get(fsDoc.id);
    if (!authoritativeDef) {
      merged.push(fsDoc);
      continue;
    }

    const isCustomAdminEdited =
      fsDoc.adminManualEdit === true ||
      fsDoc.authoritativeVersion === AUTHORITATIVE_KB_VERSION;

    if (isCustomAdminEdited) {
      merged.push(fsDoc);
    } else {
      merged.push({
        ...fsDoc,
        title: authoritativeDef.title,
        alternativeQuestions: authoritativeDef.alternativeQuestions,
        answer: authoritativeDef.answer,
        category: authoritativeDef.category,
        keywords: authoritativeDef.keywords,
        followUpEntryIds: authoritativeDef.followUpEntryIds ?? fsDoc.followUpEntryIds,
        followUpQuestions: authoritativeDef.followUpQuestions ?? [],
        triggersLiveSupport: Boolean(authoritativeDef.triggersLiveSupport),
        dynamicContextType: authoritativeDef.dynamicContextType || 'none',
        sortOrder: authoritativeDef.sortOrder,
        authoritativeVersion: AUTHORITATIVE_KB_VERSION,
      });
    }
  }

  for (const def of DEFAULT_SUPPORT_KB_ENTRIES) {
    if (!seenIds.has(def.id) && (!seeded || NEWLY_ADDED_AUTHORITATIVE_IDS.has(def.id))) {
      merged.push({ ...def });
    }
  }

  merged.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
  return merged;
}
