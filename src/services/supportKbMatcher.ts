import {
  buildSafeUserContext,
  detectHumanAgentIntent as baseDetectHumanAgentIntent,
} from '../data/cgaKnowledgeBase';
import {
  SUPPORT_KB_CATEGORIES,
  SupportKnowledgeEntry,
  UNMATCHED_FALLBACK_MESSAGE,
} from '../data/supportKnowledgeDefaults';

export interface KbMatchResult {
  matched: boolean;
  text: string;
  requestHumanAgent: boolean;
  topicCategory: string;
  entryId: string | null;
  entryTitle?: string;
  score: number;
  unmatched: boolean;
  suggestedFollowUps: string[];
  clarificationOptions?: string[];
  isCalculation?: boolean;
}

export interface ConversationContextState {
  lastTopicCategory?: string;
  lastEntryId?: string | null;
  lastEntryTitle?: string;
  recentUserMessages?: string[];
}

const STOP_WORDS = new Set<string>([
  'the',
  'a',
  'an',
  'is',
  'are',
  'am',
  'was',
  'were',
  'be',
  'been',
  'being',
  'do',
  'does',
  'did',
  'done',
  'doing',
  'can',
  'could',
  'would',
  'should',
  'will',
  'may',
  'might',
  'must',
  'i',
  'me',
  'my',
  'we',
  'our',
  'you',
  'your',
  'they',
  'their',
  'it',
  'its',
  'this',
  'that',
  'these',
  'those',
  'to',
  'in',
  'on',
  'at',
  'of',
  'for',
  'with',
  'from',
  'by',
  'into',
  'onto',
  'over',
  'under',
  'through',
  'between',
  'about',
  'after',
  'before',
  'during',
  'while',
  'without',
  'within',
  'and',
  'or',
  'please',
  'tell',
  'know',
  'want',
  'need',
  'get',
  'have',
  'has',
  'had',
  'there',
  'here',
  'what',
  'where',
  'when',
  'why',
  'which',
  'who',
  'whom',
  'whose',
  'how',
  'make',
  'makes',
  'making',
  'made',
  'offer',
  'offers',
  'offered',
  'offering',
  'provide',
  'provides',
  'provided',
  'providing',
  'give',
  'gives',
  'giving',
  'given',
  'available',
  'allow',
  'allows',
  'allowed',
  'possible',
  'accept',
  'accepts',
  'accepted',
  'accepting',
  'explain',
  'show',
  'find',
  'see',
  'put',
  'putting',
  'add',
  'adding',
  'use',
  'uses',
  'used',
  'using',
  'way',
  'ways',
  'thing',
  'things',
  'info',
  'information',
  'detail',
  'details',
  'company',
  'website',
  'app',
  'site',
  'service',
  'services',
  'ever',
  'any',
  'some',
  'much',
  'many',
  'more',
  'most',
  'still',
  'even',
  'only',
  'just',
  'really',
  'actually',
  'also',
  'then',
  'than',
]);

// Generic platform nouns/verbs get reduced weight on their own so unrelated queries
// mentioning "CGA" or "money" cannot match an irrelevant KB entry.
const GENERIC_PLATFORM_TOKENS = new Set<string>([
  'cga',
  'trade',
  'trades',
  'capital',
  'growth',
  'alliance',
  'platform',
  'account',
  'money',
  'amount',
  'balance',
  'earning',
  'work',
  'works',
  'help',
]);

const SYNONYM_MAP: Record<string, string> = {
  signup: 'register',
  registering: 'register',
  registration: 'register',
  registered: 'register',
  create: 'register',
  joining: 'register',
  depositing: 'deposit',
  deposits: 'deposit',
  deposite: 'deposit',
  depsit: 'deposit',
  doposit: 'deposit',
  funded: 'deposit',
  funding: 'deposit',
  topup: 'deposit',
  pay: 'payment',
  paying: 'payment',
  payments: 'payment',
  withdrawing: 'withdraw',
  withdrawals: 'withdraw',
  withdrawal: 'withdraw',
  withdrawl: 'withdraw',
  withdrwal: 'withdraw',
  withdrw: 'withdraw',
  wthdraw: 'withdraw',
  withdaw: 'withdraw',
  cashout: 'withdraw',
  payout: 'withdraw',
  payouts: 'withdraw',
  depost: 'deposit',
  depst: 'deposit',
  trnsfer: 'transfer',
  investing: 'invest',
  investments: 'invest',
  investment: 'invest',
  invesment: 'invest',
  investement: 'invest',
  investng: 'invest',
  invst: 'invest',
  invets: 'invest',
  verifying: 'verify',
  verified: 'verify',
  verification: 'verify',
  confirming: 'verify',
  kyc: 'verify',
  referrals: 'referral',
  referring: 'referral',
  refer: 'referral',
  invite: 'referral',
  inviting: 'referral',
  plans: 'plan',
  tiers: 'plan',
  tier: 'plan',
  packages: 'plan',
  limits: 'limit',
  minimums: 'minimum',
  min: 'minimum',
  maximums: 'maximum',
  max: 'maximum',
  benefits: 'benefit',
  advantages: 'benefit',
  advantage: 'benefit',
  fees: 'fee',
  charges: 'fee',
  hours: 'schedule',
  timing: 'schedule',
  window: 'schedule',
  schedules: 'schedule',
  weekends: 'weekend',
  saturday: 'weekend',
  sunday: 'weekend',
  tokens: 'token',
  twn: 'token',
  loans: 'loan',
  borrow: 'loan',
  borrowing: 'loan',
  mine: 'mining',
  mines: 'mining',
  miner: 'mining',
  stocks: 'stock',
  bonds: 'bond',
  retire: 'retirement',
  '401k': 'retirement',
  points: 'point',
  pts: 'point',
  transactions: 'transaction',
  bonuses: 'bonus',
  rewards: 'reward',
  questions: 'question',
  methods: 'method',
  instructions: 'instruction',
  agents: 'agent',
  representatives: 'representative',
  earnings: 'earning',
  earn: 'earning',
  profits: 'earning',
  profit: 'earning',
  returns: 'earning',
  return: 'earning',
  calculate: 'calculate',
  calculator: 'calculate',
  compounding: 'compound',
  reinvest: 'compound',
  authentication: 'auth',
  authenticator: 'auth',
  resetting: 'reset',
  hardware: 'hardware',
  passkey: 'key',
  keys: 'key',
  crypto: 'crypto',
  cryptocurrency: 'crypto',
  btc: 'bitcoin',
  passwords: 'password',
  logins: 'login',
  signing: 'login',
  signin: 'login',
  tickets: 'ticket',
  delayed: 'delay',
  delays: 'delay',
  pending: 'pending',
  rejected: 'rejected',
  declined: 'rejected',
  failed: 'failed',
  blocked: 'rejected',
  frozen: 'rejected',
  assets: 'asset',
  transfers: 'transfer',
  transferring: 'transfer',
  p2p: 'transfer',
  bots: 'bot',
  robots: 'bot',
  robot: 'bot',
  afterwards: 'afterwards',
  afterward: 'afterwards',
  founded: 'founder',
  founders: 'founder',
  founding: 'founder',
  friday: 'schedule',
  monday: 'schedule',
  close: 'schedule',
  closing: 'schedule',
  open: 'schedule',
  run: 'multiple',
  simultaneously: 'multiple',
  forget: 'forgot',
  unactivated: 'forgot',
  reflect: 'timeframe',
  long: 'timeframe',
  duration: 'timeframe',
};

export function normalizeQueryText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9%\s/$-]+/g, ' ')
    .replace(/[-/]+/g, ' ')
    .replace(
      /\b(put|add)\s+(?:my\s+|the\s+)?money\s+(?:in|into)\s+(?:an?\s+)?invest(?:ment|ing)?\b/g,
      'invest'
    )
    .replace(
      /\b(put|add)\s+(?:my\s+|the\s+)?money(?:\s+(?:in|into)\s+(?:my\s+|the\s+)?(?:cga\s+)?(?:account|wallet))?\b/g,
      'deposit'
    )
    .replace(/\badd\s+funds?\b/g, 'deposit')
    .replace(/\bfund\s+(?:my\s+|the\s+|an?\s+)?(?:cga\s+)?(?:account|wallet)\b/g, 'deposit')
    .replace(/\bget\s+started\s+invest(?:ing)?\b/g, 'how to invest')
    .replace(/\bstart\s+investing\b/g, 'how to invest')
    .replace(/\bcash\s+out\b/g, 'withdraw')
    .replace(/\breal\s+person\b/g, 'live agent')
    .replace(/\bhuman\s+assistant\b/g, 'live agent')
    .replace(/\bsupport\s+representative\b/g, 'live agent')
    .replace(/\$+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalToken(token: string): string {
  const clean = token.trim().toLowerCase();
  if (!clean) return '';
  if (SYNONYM_MAP[clean]) return SYNONYM_MAP[clean];
  if (clean.length > 4 && clean.endsWith('s') && !clean.endsWith('ss')) {
    const singular = clean.slice(0, -1);
    if (SYNONYM_MAP[singular]) return SYNONYM_MAP[singular];
    return singular;
  }
  return clean;
}

function extractMeaningfulTokens(raw: string): string[] {
  const normalized = normalizeQueryText(raw);
  if (!normalized) return [];
  const rawTokens = normalized.split(' ').filter(Boolean);
  const out: string[] = [];
  for (const t of rawTokens) {
    if (STOP_WORDS.has(t)) continue;
    const canon = canonicalToken(t);
    if (canon && !STOP_WORDS.has(canon)) {
      out.push(canon);
    }
  }
  return Array.from(new Set(out));
}

function diceSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setB = new Set(tokensB);
  let shared = 0;
  for (const t of tokensA) {
    if (setB.has(t)) shared += 1;
  }
  return (2 * shared) / (tokensA.length + tokensB.length);
}

function isDomainSpecificToken(token: string): boolean {
  return !GENERIC_PLATFORM_TOKENS.has(token) && token.length >= 2;
}

const NON_QUESTION_PHRASES = new Set<string>([
  'hi',
  'hello',
  'hey',
  'hii',
  'heyy',
  'yo',
  'sup',
  'good morning',
  'good afternoon',
  'good evening',
  'good night',
  'greetings',
  'how are you',
  'how are u',
  'thanks',
  'thank you',
  'thank u',
  'thx',
  'ty',
  'tysm',
  'many thanks',
  'thanks a lot',
  'thank you very much',
  'ok',
  'okay',
  'k',
  'kk',
  'yes',
  'no',
  'yeah',
  'yep',
  'nope',
  'nah',
  'sure',
  'got it',
  'alright',
  'all right',
  'cool',
  'nice',
  'great',
  'awesome',
  'fine',
  'understood',
  'makes sense',
  'bye',
  'goodbye',
  'see you',
  'later',
  'lol',
  'haha',
  'hehe',
  'hmm',
  'test',
  'testing',
]);

export function isKnowledgeEntryPubliclyActive(
  entry: Partial<SupportKnowledgeEntry> | null | undefined
): boolean {
  if (!entry || entry.isActive !== true) return false;
  if (!entry.publicationStatus) return true;
  return entry.publicationStatus === 'published';
}

export function isGenuineSupportQuestion(raw: string): boolean {
  const trimmed = String(raw || '').trim();
  if (trimmed.length < 3) return false;

  const stripped = trimmed
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped || stripped.length < 3) return false;
  if (/^\d+$/.test(stripped)) return false;

  if (NON_QUESTION_PHRASES.has(stripped)) return false;

  const compactGreeting = stripped
    .replace(/\b(there|everyone|team|support|cga|trades|bot|ai|please|so much|very much|a lot)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!compactGreeting || NON_QUESTION_PHRASES.has(compactGreeting)) {
    return false;
  }

  const meaningful = extractMeaningfulTokens(trimmed);
  if (meaningful.length === 0) return false;

  return true;
}

function normalizeForGrouping(raw: string): string {
  return normalizeQueryText(raw)
    .replace(
      /\b(fund\s+(?:(?:my|the|an?|our|cga)\s+)*account|add\s+funds?|top\s*up(?:\s+(?:my|the|cga))?\s+account)\b/g,
      'deposit'
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractGroupingSpecificTokens(raw: string): string[] {
  const norm = normalizeForGrouping(raw);
  if (!norm) return [];
  const rawTokens = norm.split(' ').filter(Boolean);
  const meaningful: string[] = [];
  for (const t of rawTokens) {
    if (STOP_WORDS.has(t)) continue;
    const canon = canonicalToken(t);
    if (canon && !STOP_WORDS.has(canon)) {
      meaningful.push(canon);
    }
  }
  const uniqueMeaningful = Array.from(new Set(meaningful));
  const specific = uniqueMeaningful.filter(isDomainSpecificToken);
  return specific.length > 0 ? specific : uniqueMeaningful;
}

export function computeCanonicalQuestionKey(raw: string): string {
  const tokens = extractGroupingSpecificTokens(raw);
  if (tokens.length === 0) {
    return normalizeForGrouping(raw).replace(/\s+/g, '_').slice(0, 200) || 'general_question';
  }
  return Array.from(new Set(tokens)).sort().join('_').slice(0, 200);
}

export function areQuestionsEquivalent(qA: string, qB: string): boolean {
  const normA = normalizeForGrouping(qA);
  const normB = normalizeForGrouping(qB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const keyA = computeCanonicalQuestionKey(qA);
  const keyB = computeCanonicalQuestionKey(qB);
  if (keyA && keyB && keyA === keyB) return true;

  const tokensA = extractGroupingSpecificTokens(qA);
  const tokensB = extractGroupingSpecificTokens(qB);
  if (tokensA.length === 0 || tokensB.length === 0) return false;

  const setB = new Set(tokensB);
  let shared = 0;
  for (const t of tokensA) {
    if (setB.has(t)) shared += 1;
  }

  const dice = (2 * shared) / (tokensA.length + tokensB.length);
  return shared >= 2 && dice >= 0.65;
}

export function inferSupportCategory(raw: string): string {
  const norm = normalizeForGrouping(raw);
  if (!norm) return 'Frequently asked questions';

  if (/\b(deposit|opay|payment method|bank transfer|wallet address|trc20|erc20)\b/.test(norm)) {
    if (/\b(address|wallet|opay number|details|instructions)\b/.test(norm)) {
      return 'Payment instructions';
    }
    if (/\b(method|opay|crypto|trc20|erc20|bank transfer)\b/.test(norm)) {
      return 'Deposit payment methods';
    }
    return 'How to make deposits';
  }
  if (/\b(withdraw|withdrawal|cashout|cash out|payout)\b/.test(norm)) {
    if (/\b(fee|hour|schedule|weekend|minimum|requirement|frozen)\b/.test(norm)) {
      return 'Withdrawal requirements';
    }
    return 'How to make withdrawals';
  }
  if (/\b(limit|minimum|maximum|threshold)\b/.test(norm) && /\b(invest|plan)\b/.test(norm)) {
    return 'Investment limits';
  }
  if (/\b(plan|roi|regular|premium|elite)\b/.test(norm)) {
    return 'Investment plans';
  }
  if (/\b(invest|compound|activate plan)\b/.test(norm)) {
    return 'How to invest';
  }
  if (/\b(transfer|p2p|public id)\b/.test(norm)) {
    return 'Internal Transfer';
  }
  if (/\b(token|twn)\b/.test(norm)) {
    return 'CGA Token';
  }
  if (/\b(mining|miner|hashrate)\b/.test(norm)) {
    return 'Mining';
  }
  if (/\b(marketplace|ai bot|robot)\b/.test(norm)) {
    return 'Marketplace';
  }
  if (/\b(stock|bond|mutual fund|securities|markets)\b/.test(norm)) {
    return 'Markets & Securities';
  }
  if (/\b(loan|401k|retirement|borrow)\b/.test(norm)) {
    return 'Loans & Retirement';
  }
  if (/\b(verify|verification|kyc|2fa|two factor|hardware key|security key|authenticator)\b/.test(norm)) {
    return 'Account verification';
  }
  if (/\b(register|sign up|signup|create account)\b/.test(norm)) {
    return 'Account registration';
  }
  if (/\b(refer|referral|invite)\b/.test(norm)) {
    return /\b(bonus|reward|5%|benefit)\b/.test(norm)
      ? 'Referral benefits'
      : 'Referral programme';
  }
  if (/\b(reward|point|cashback|spin)\b/.test(norm)) {
    return 'Rewards';
  }
  if (/\b(pin|password|login|beta|lite|setting)\b/.test(norm)) {
    return 'Security';
  }
  if (/\b(transaction|history|ledger|pending)\b/.test(norm)) {
    return 'Transaction history';
  }
  if (/\b(benefit|advantage|why choose)\b/.test(norm)) {
    return 'Benefits of CGA Trades';
  }
  if (/\b(live agent|human agent|speak to support|talk to support)\b/.test(norm)) {
    return 'Requesting a live support agent';
  }
  if (/\b(support|email|contact|ticket)\b/.test(norm)) {
    return 'Contacting customer support';
  }
  return SUPPORT_KB_CATEGORIES.includes('Frequently asked questions')
    ? 'Frequently asked questions'
    : SUPPORT_KB_CATEGORIES[0];
}

export function findPotentialDuplicateKbEntries(
  title: string,
  alternativeQuestions: string[],
  entries: SupportKnowledgeEntry[],
  excludeEntryId?: string | null
): SupportKnowledgeEntry[] {
  const probes = [title, ...(alternativeQuestions || [])]
    .map((s) => String(s || '').trim())
    .filter(Boolean);
  if (probes.length === 0) return [];

  const matches: SupportKnowledgeEntry[] = [];
  for (const entry of entries || []) {
    if (!entry || (excludeEntryId && entry.id === excludeEntryId)) continue;
    const entryQuestions = [entry.title, ...(entry.alternativeQuestions || [])]
      .map((s) => String(s || '').trim())
      .filter(Boolean);
    const isDup = probes.some((probe) =>
      entryQuestions.some((eq) => areQuestionsEquivalent(probe, eq))
    );
    if (isDup) {
      matches.push(entry);
    }
  }
  return matches;
}

export function detectHumanAgentIntent(text: string): boolean {
  if (baseDetectHumanAgentIntent(text)) return true;
  const normalized = normalizeQueryText(text);
  if (!normalized) return false;

  const isInformationalQuestion =
    /^(how do i|how to|what is|where is|can i find)\s+(contact|reach|email|find)\b/.test(
      normalized
    ) || /\bemail\b/.test(normalized);

  if (isInformationalQuestion) return false;

  const extraPatterns = [
    /\b(speak|talk|connect|chat)\s+(to|with)\s+(a\s+)?(live\s+|human\s+)?(customer\s+)?(support|care|service|agent|person|representative)\b/,
    /\btransfer\s+(me\s+)?to\s+(a\s+)?(live\s+)?(support|agent|human|admin)\b/,
    /\b(i want|i need|please connect|connect me)\b.*\b(live\s+(chat|support|agent)|customer\s+(service|care|support|assistance)|human\s+assistant|real\s+person|live\s+agent)\b/,
    /^(live\s+support|live\s+chat|live\s+agent|customer\s+service|customer\s+care)$/,
    /\bcan\s+someone\s+help\s+me\b/,
  ];

  return extraPatterns.some((re) => re.test(normalized));
}

function formatDynamicContextNote(
  entry: SupportKnowledgeEntry,
  safeContext?: ReturnType<typeof buildSafeUserContext> | null
): string {
  if (!safeContext || !entry.dynamicContextType || entry.dynamicContextType === 'none') {
    return '';
  }

  switch (entry.dynamicContextType) {
    case 'regional_limits': {
      if (safeContext.planLimits?.summaryText) {
        return `\n\nCurrent Account Limits Summary:\n${safeContext.planLimits.summaryText}`;
      }
      return '';
    }
    case 'regional_deposits': {
      if (safeContext.isAuthenticated && Array.isArray(safeContext.paymentMethodsAllowed)) {
        return `\n\nEligible Payment Methods for Your Account (${safeContext.country}):\n• ${safeContext.paymentMethodsAllowed.join('\n• ')}`;
      }
      return '';
    }
    case 'regional_withdrawal_schedule': {
      if (safeContext.withdrawalSchedule?.summaryText) {
        return `\n\nLive Withdrawal Portal Status:\n${safeContext.withdrawalSchedule.summaryText}`;
      }
      return '';
    }
    case 'account_verification': {
      if (safeContext.isAuthenticated && safeContext.welcomeBonusStatus) {
        return `\n\nYour Account Verification Status: ${
          safeContext.emailVerified ? 'Verified' : 'Pending Verification'
        } — ${safeContext.welcomeBonusStatus}`;
      }
      return '';
    }
    default:
      return '';
  }
}

function resolveEntryAnswerText(
  entry: SupportKnowledgeEntry,
  safeContext?: ReturnType<typeof buildSafeUserContext> | null
): string {
  if (!entry.adminManualEdit && safeContext?.livePlans && safeContext.livePlans.length > 0) {
    if (entry.id === 'kb_investment_plans') {
      const planBullets = safeContext.livePlans.map((p) => {
        const idLower = p.id.toLowerCase();
        const botLabel = idLower.includes('elite')
          ? 'AI 3.0'
          : idLower.includes('premium')
          ? 'AI 2.5'
          : 'AI 2.0';
        const statusNote = p.activeStatus === false ? ' *(Currently Paused)*' : '';
        const isNgLite =
          idLower.includes('regular') &&
          safeContext.isNigeria &&
          safeContext.interfaceMode === 'lite';
        const rangeText = isNgLite
          ? `\`$${p.min.toLocaleString()} – $${p.max.toLocaleString()}\` *(Nigeria CGA Lite)*`
          : `\`$${p.min.toLocaleString()} – $${p.max.toLocaleString()}\``;
        return `• **${p.name}**${statusNote}: Base ROI **${(p.weekdayRoi * 100).toFixed(1)}% daily (Weekday)** / **${(
          p.weekendRoi * 100
        ).toFixed(1)}% (Weekend)** • Range: ${rangeText} • Plan minWithdrawal parameter: \`$${p.minWithdrawal.toLocaleString()}\` • Activates **${botLabel}**.`;
      });
      const limitsFooter = safeContext.planLimits?.summaryText
        ? `\n\nCurrent Account Limits Summary:\n${safeContext.planLimits.summaryText}`
        : '';
      return (
        'CGA Trades offers three 24-hour investment tiers on **Invest (`/invest`)** powered by live platform plan parameters:\n\n' +
        planBullets.join('\n') +
        '\n\nEvery investment operates on a **24-hour harvest cycle**. Standard withdrawals on `/fund/withdraw` require a **`$200`** minimum Available Balance and apply a **`20%`** withdrawal fee.' +
        limitsFooter
      );
    }

    if (entry.id === 'kb_investment_limits') {
      const reg =
        safeContext.livePlans.find((p) => p.id.toLowerCase().includes('regular')) ||
        safeContext.livePlans[0];
      const prem = safeContext.livePlans.find((p) => p.id.toLowerCase().includes('premium'));
      const elite = safeContext.livePlans.find((p) => p.id.toLowerCase().includes('elite'));
      const limitsFooter = safeContext.planLimits?.summaryText
        ? `\n\nCurrent Account Limits Summary:\n${safeContext.planLimits.summaryText}`
        : '';
      const planSummaryParts: string[] = [];
      if (reg) {
        planSummaryParts.push(
          `${reg.name} \`$${reg.min.toLocaleString()} – $${reg.max.toLocaleString()}\` (minWithdrawal \`$${reg.minWithdrawal.toLocaleString()}\`)`
        );
      }
      if (prem) {
        planSummaryParts.push(
          `${prem.name} \`$${prem.min.toLocaleString()} – $${prem.max.toLocaleString()}\` (minWithdrawal \`$${prem.minWithdrawal.toLocaleString()}\`)`
        );
      }
      if (elite) {
        planSummaryParts.push(
          `${elite.name} \`$${elite.min.toLocaleString()} – $${elite.max.toLocaleString()}\` (minWithdrawal \`$${elite.minWithdrawal.toLocaleString()}\`)`
        );
      }
      return (
        'CGA Trades investment minimums and maximums follow live platform plan settings and your registered account country and mode:\n\n' +
        `• **Live Active Plan Ranges (${safeContext.isNigeria ? 'Nigeria' : 'International'}, CGA ${
          safeContext.interfaceMode === 'beta' ? 'Beta' : 'Lite'
        }):** ${planSummaryParts.join(' | ')}.\n` +
        '• **Regional Regular Plan Rule:** Nigeria accounts have a `$10` minimum in **CGA Lite** (`$100` in **CGA Beta**), while International (outside Nigeria) accounts follow the live Regular plan minimum (`$100` default).\n\n' +
        'Standard `/fund/withdraw` portal minimum is **`$200`** with a **`20%`** withdrawal fee.' +
        limitsFooter
      );
    }
  }

  const dynamicNote = formatDynamicContextNote(entry, safeContext);
  return `${entry.answer.trim()}${dynamicNote}`;
}

/**
 * Deterministic Investment ROI & Limits Calculator backed directly by the live
 * investment plans, regionalLimits, and Math.floor(profit * 100) / 100 truncation logic
 * in src/contexts/AuthContext.tsx and src/utils/regionalLimits.ts.
 */
function tryEvaluateInvestmentCalculation(
  rawQuery: string,
  safeContext?: ReturnType<typeof buildSafeUserContext> | null
): { text: string; followUpEntryIds: string[] } | null {
  const lower = String(rawQuery || '').toLowerCase();
  const hasCalcIntent =
    /\b(invest|roi|return|returns|earn|earning|earnings|profit|profits|calculate|weekly|daily)\b/.test(
      lower
    );
  const isExcludedDomain =
    /\b(401\s*\(?k\)?|retirement|mining|miner|hashrate|antminer|whatsminer|avalon|twn|token)\b/.test(
      lower
    );
  const isTransferOrWithdraw =
    /\b(withdraw|withdrawal|deposit\s+fee|opay|transfer|p2p|loan|borrow)\b/.test(
      lower
    ) && !/\binvest\b/.test(lower);

  if (!hasCalcIntent || isExcludedDomain || isTransferOrWithdraw) return null;

  // Match dollar amount or clean number e.g. "$100", "1,500", "2500"
  // Avoid matching AI bot names like "2.0", "2.5", "3.0", "1.8" or "401k"
  const scrubbed = lower
    .replace(/\bai\s*[123]\.[058]\b/g, ' ')
    .replace(/\b401\s*\(?k\)?\b/g, ' ')
    .replace(/\b\d+\s*%\b/g, ' ');
  const numMatch = scrubbed.match(/(?:\$\s*)?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/);
  if (!numMatch) return null;

  const amount = Number(numMatch[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return null;

  const regularMinFallback =
    safeContext?.interfaceMode === 'beta'
      ? (safeContext?.planLimits?.regularBetaMin ?? 100)
      : (safeContext?.planLimits?.regularMin ?? 100);

  const livePlans = (
    safeContext?.livePlans && safeContext.livePlans.length > 0
      ? safeContext.livePlans
      : [
          {
            id: 'regular',
            name: 'Regular Plan',
            min: regularMinFallback,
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
        ]
  )
    .filter((p) => p.activeStatus !== false)
    .slice()
    .sort((a, b) => a.min - b.min);

  const firstPlan = livePlans[0];
  const lastPlan = livePlans[livePlans.length - 1];
  const truncateCents = (val: number) => Math.floor(val * 100) / 100;
  const fmt = (val: number) =>
    truncateCents(val).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  if (firstPlan && amount < firstPlan.min) {
    return {
      text:
        `An amount of **$${amount.toLocaleString()}** is below the active **${firstPlan.name} minimum of $${firstPlan.min.toLocaleString()}** for ${
          safeContext?.planLimits?.isNigeria && firstPlan.min === 10
            ? 'Nigeria (CGA Lite mode)'
            : 'your account configuration'
        }.\n\n` +
        livePlans
          .map(
            (p) =>
              `• **${p.name}:** \`$${p.min.toLocaleString()} – $${p.max.toLocaleString()}\` (${(
                p.weekdayRoi * 100
              ).toFixed(1)}% weekday / ${(p.weekendRoi * 100).toFixed(1)}% weekend)`
          )
          .join('\n'),
      followUpEntryIds: ['kb_investment_limits', 'kb_investment_plans', 'kb_how_to_invest'],
    };
  }

  const matchedPlan = livePlans.find((p) => amount >= p.min && amount <= p.max);

  if (!matchedPlan) {
    if (lastPlan && amount > lastPlan.max) {
      return {
        text:
          `An amount of **$${amount.toLocaleString()}** exceeds the **${lastPlan.name} maximum limit of $${lastPlan.max.toLocaleString()}**.\n\n` +
          `For institutional-scale capital deployments, request a live support specialist below.`,
        followUpEntryIds: ['kb_investment_limits', 'kb_investment_plans', 'kb_request_live_agent'],
      };
    }

    for (let i = 0; i < livePlans.length - 1; i++) {
      const low = livePlans[i];
      const high = livePlans[i + 1];
      if (amount > low.max && amount < high.min) {
        return {
          text:
            `An investment of **$${amount.toLocaleString()}** falls between CGA Trades plan tiers:\n\n` +
            `• **${low.name}** allows up to **$${low.max.toLocaleString()}** maximum.\n` +
            `• **${high.name}** begins at **$${high.min.toLocaleString()}** minimum (up to $${high.max.toLocaleString()}).\n\n` +
            `Choose \`$${low.max.toLocaleString()}\` or less for ${low.name}, or \`$${high.min.toLocaleString()}\` or more for ${high.name}.`,
          followUpEntryIds: ['kb_investment_limits', 'kb_investment_plans', 'kb_how_to_invest'],
        };
      }
    }
    return null;
  }

  const idLower = matchedPlan.id.toLowerCase();
  const planName = matchedPlan.name;
  const botLabel = idLower.includes('elite')
    ? 'AI 3.0'
    : idLower.includes('premium')
    ? 'AI 2.5'
    : 'AI 2.0';
  const weekdayRate = matchedPlan.weekdayRoi;
  const weekendRate = matchedPlan.weekendRoi;
  const rangeText = `$${matchedPlan.min.toLocaleString()} – $${matchedPlan.max.toLocaleString()}`;

  const weekdayRoi = truncateCents(amount * weekdayRate);
  const weekendRoi = truncateCents(amount * weekendRate);
  const weeklyTotal = truncateCents(weekdayRoi * 5 + weekendRoi * 2);
  const freeBotDaily = truncateCents(amount * 0.005);

  const multipliedBase = truncateCents(amount * 3);
  const multipliedWeekday = truncateCents(multipliedBase * weekdayRate);
  const multipliedWeekend = truncateCents(multipliedBase * weekendRate);
  const multipliedWeekly = truncateCents(multipliedWeekday * 5 + multipliedWeekend * 2);

  return {
    text:
      `Estimated ROI breakdown for **$${fmt(amount)}** on **${planName}** (${rangeText}):\n\n` +
      `• **Plan Rates (${botLabel}):** **${(weekdayRate * 100).toFixed(1)}%** per weekday / **${(
        weekendRate * 100
      ).toFixed(1)}%** per weekend day (${matchedPlan.cycleDurationHours}-hour harvest cycles, truncated to 2 decimals).\n` +
      `• **On $${fmt(amount)} Base Principal:** **$${fmt(weekdayRoi)}/weekday** • **$${fmt(
        weekendRoi
      )}/weekend day** • **$${fmt(weeklyTotal)}/week** (5 weekdays + 2 weekend days).\n` +
      `• **With Approved 300% (3x) Investment Multiplier ($${fmt(multipliedBase)} Total Assets):** **$${fmt(
        multipliedWeekday
      )}/weekday** • **$${fmt(multipliedWeekend)}/weekend day** • **$${fmt(
        multipliedWeekly
      )}/week**.\n\n` +
      `*Note:* If an account runs only on the entry **Free AI Bot (0.5%)** without plan/bot upgrade, daily baseline ROI on $${fmt(
        amount
      )} would be **$${fmt(freeBotDaily)}/day**. Platform withdrawals from Available Balance require a **$200 minimum** and carry a **20% withdrawal fee**.`,
    followUpEntryIds: [
      'kb_investment_plans',
      'kb_investment_limits',
      'kb_investment_enquiries',
      'kb_ai_marketplace',
      'kb_how_to_withdraw',
    ],
  };
}

/**
 * Resolves ambiguous/broad withdrawal queries into an interactive 4-branch clarification prompt.
 */
function tryDetectAmbiguousWithdrawalQuery(rawQuery: string): boolean {
  const norm = normalizeQueryText(rawQuery);
  if (!norm) return false;
  const words = norm.split(' ').filter(Boolean);
  const hasWithdraw = words.some((w) => canonicalToken(w) === 'withdraw');
  if (!hasWithdraw) return false;

  // Check if user specified a sub-intent
  const hasSpecificSubIntent =
    /\b(how do i|how to|how can i|want to make a new|request a|new|cash out|cashout|pending|delayed|delay|not approved|status|rejected|declined|failed|cannot|cant|unable|frozen|disabled|locked|blocked|issue resolved|schedule|window|hours|timing|when|time|open|close|closing|mondays?|tuesdays?|wednesdays?|thursdays?|fridays?|saturdays?|sundays?|weekend|weekends|fee|fees|minimum|min|limit|requirement|requirements|total asset)\b/.test(
      norm
    );

  if (hasSpecificSubIntent) return false;

  // Generic requests like "withdrawal", "withdrawals", "withdraw", "i have a withdrawal issue", "withdrawal help"
  return true;
}

const WITHDRAWAL_CLARIFICATION_OPTIONS = [
  'How do I withdraw my funds?',
  'Why is my withdrawal pending?',
  'Why was my withdrawal rejected or unavailable?',
  'What are the withdrawal schedule, fees, and limits?',
];

function resolveContextualFollowUpQuery(
  rawQuery: string,
  entries: SupportKnowledgeEntry[],
  contextState?: ConversationContextState | null
): {
  rewrittenQuery?: string;
  forcedEntryId?: string;
  clarificationText?: string;
  clarificationFollowUps?: string[];
} {
  const norm = normalizeQueryText(rawQuery);
  if (!norm) return {};

  const lastEntry = contextState?.lastEntryId
    ? entries.find((e) => e.id === contextState.lastEntryId) || null
    : null;
  const lastCat = (lastEntry?.category || contextState?.lastTopicCategory || '').toLowerCase();
  const lastTitleNorm = normalizeQueryText(lastEntry?.title || contextState?.lastEntryTitle || '');

  const isInInvestContext =
    /invest|plan|limit|roi/.test(lastCat) || /invest|plan|roi|compound/.test(lastTitleNorm);
  const isInDepositContext =
    /deposit|payment/.test(lastCat) || /deposit|payment|opay/.test(lastTitleNorm);
  const isInWithdrawContext =
    /withdraw/.test(lastCat) || /withdraw/.test(lastTitleNorm);
  const isInTransferContext =
    /transfer/.test(lastCat) || /transfer|p2p/.test(lastTitleNorm);
  const isInTokenContext = /token/.test(lastCat) || /token|twn/.test(lastTitleNorm);
  const isInRewardsContext =
    /reward|referral/.test(lastCat) || /reward|referral|bonus/.test(lastTitleNorm);

  // Numbered / short choice from withdrawal clarification
  if (isInWithdrawContext) {
    if (norm === '1' || norm === 'new withdrawal' || norm === 'make a new withdrawal') {
      return { forcedEntryId: 'kb_how_to_withdraw', rewrittenQuery: 'How do I withdraw my funds?' };
    }
    if (norm === '2' || norm === 'pending withdrawal' || norm === 'check a pending withdrawal') {
      return { forcedEntryId: 'kb_withdrawal_pending', rewrittenQuery: 'Why is my withdrawal pending?' };
    }
    if (norm === '3' || norm === 'rejected withdrawal' || norm === 'resolve a rejected withdrawal') {
      return {
        forcedEntryId: 'kb_withdrawal_rejected_failed',
        rewrittenQuery: 'Why was my withdrawal rejected or unavailable?',
      };
    }
    if (norm === '4' || norm === 'withdrawal schedule' || norm === 'understand the withdrawal schedule') {
      return {
        forcedEntryId: 'kb_withdrawal_requirements',
        rewrittenQuery: 'What are the withdrawal schedule, fees, and limits?',
      };
    }
  }

  // Short queries directly naming sub-intents like "New withdrawal", "Pending withdrawal", etc.
  if (/^(make a )?new withdrawal$/.test(norm)) {
    return { forcedEntryId: 'kb_how_to_withdraw', rewrittenQuery: 'How do I withdraw my funds?' };
  }
  if (/^(check a )?pending withdrawal$/.test(norm)) {
    return { forcedEntryId: 'kb_withdrawal_pending', rewrittenQuery: 'Why is my withdrawal pending?' };
  }
  if (/^(resolve a )?rejected withdrawal$/.test(norm)) {
    return {
      forcedEntryId: 'kb_withdrawal_rejected_failed',
      rewrittenQuery: 'Why was my withdrawal rejected or unavailable?',
    };
  }
  if (/^withdrawal schedule$/.test(norm)) {
    return {
      forcedEntryId: 'kb_withdrawal_requirements',
      rewrittenQuery: 'What are the withdrawal schedule, fees, and limits?',
    };
  }

  // Context-dependent short/elliptical questions
  const isMinimumQ =
    /^(what is |whats |what are |show |tell me )?(the )?(min|minimum|minimum amount|minimums|lowest)$/.test(
      norm
    );
  if (isMinimumQ) {
    if (isInWithdrawContext) {
      return {
        forcedEntryId: 'kb_withdrawal_requirements',
        rewrittenQuery: 'What are the withdrawal schedule, fees, and limits?',
      };
    }
    if (isInInvestContext || isInDepositContext) {
      return {
        forcedEntryId: 'kb_investment_limits',
        rewrittenQuery: 'What is the minimum investment?',
      };
    }
    return {
      clarificationText:
        'Are you asking about the minimum **investment** amount (`$10` Nigeria Lite / `$100` standard) or the minimum **withdrawal** amount (`$200`)?',
      clarificationFollowUps: [
        'What are the investment plan limits?',
        'What are the withdrawal schedule, fees, and limits?',
        'How do I invest?',
        'How do I withdraw my funds?',
      ],
    };
  }

  const isMaximumQ =
    /^(what is |whats |what are |show )?(the )?(max|maximum|maximum amount|limit|limits)$/.test(
      norm
    );
  if (isMaximumQ) {
    if (isInWithdrawContext) {
      return {
        forcedEntryId: 'kb_withdrawal_requirements',
        rewrittenQuery: 'What are the withdrawal schedule, fees, and limits?',
      };
    }
    if (isInInvestContext || isInDepositContext) {
      return {
        forcedEntryId: 'kb_investment_limits',
        rewrittenQuery: 'What is the maximum investment?',
      };
    }
    return {
      clarificationText:
        'Which limits would you like to check — **investment plan limits**, **withdrawal limits**, or **loan limits**?',
      clarificationFollowUps: [
        'What are the investment plan limits?',
        'What are the withdrawal schedule, fees, and limits?',
        'How do CGA 401(k) Retirement and CGA Loans work?',
      ],
    };
  }

  const isWeekendOrScheduleQ =
    /^(what about |how about |and )?(weekend|weekends|saturday|sunday|schedule|hours|timing|when)$/.test(
      norm
    );
  if (isWeekendOrScheduleQ) {
    if (isInWithdrawContext) {
      return {
        forcedEntryId: 'kb_withdrawal_requirements',
        rewrittenQuery: 'What happens with withdrawals on weekends?',
      };
    }
    if (isInInvestContext) {
      return {
        forcedEntryId: 'kb_investment_calculator_roi',
        rewrittenQuery: 'What are the weekend ROI rates for investments?',
      };
    }
    return {
      clarificationText:
        'Are you asking about **weekend withdrawal availability** or **weekend investment ROI rates**?',
      clarificationFollowUps: [
        'What are the withdrawal schedule, fees, and limits?',
        'What are the available investment plans?',
        'How much can I earn daily and weekly?',
      ],
    };
  }

  const isAfterwardsQ =
    /^(what happens |whats )?(afterwards|after|next|then|after that)$/.test(norm) ||
    /^what happens afterwards$/.test(norm) ||
    /^what happens next$/.test(norm);
  if (isAfterwardsQ) {
    if (isInDepositContext) {
      return {
        forcedEntryId: 'kb_post_deposit_status',
        rewrittenQuery: 'What happens after I deposit?',
      };
    }
    if (isInInvestContext) {
      return {
        forcedEntryId: 'kb_investment_calculator_roi',
        rewrittenQuery: 'How much can I earn daily and weekly?',
      };
    }
    if (isInWithdrawContext) {
      return {
        forcedEntryId: 'kb_withdrawal_pending',
        rewrittenQuery: 'Why is my withdrawal pending?',
      };
    }
    if (/register|sign/.test(lastCat) || /register|sign/.test(lastTitleNorm)) {
      return {
        forcedEntryId: 'kb_account_verification',
        rewrittenQuery: 'How do I verify my account?',
      };
    }
    return {
      clarificationText:
        'Which step are you following up on — after a **deposit**, after an **investment**, or after a **withdrawal**?',
      clarificationFollowUps: [
        'What happens after I deposit?',
        'How do I invest?',
        'Why is my withdrawal pending?',
      ],
    };
  }

  const isWhichIdQ =
    /^(what|which) (user )?id( do i need| is needed| required)?$/.test(norm) ||
    /^what id do i need$/.test(norm) ||
    /^what user id$/.test(norm);
  if (isWhichIdQ) {
    if (isInTransferContext) {
      return {
        forcedEntryId: 'kb_user_transfer',
        rewrittenQuery: 'What ID do I need for User Transfer?',
      };
    }
    if (isInDepositContext) {
      return {
        forcedEntryId: 'kb_payment_instructions',
        rewrittenQuery: 'What Transaction ID is needed after deposit?',
      };
    }
    return {
      forcedEntryId: 'kb_user_transfer',
      rewrittenQuery: 'What ID do I need for User Transfer?',
    };
  }

  const isHowLongQ = /^(how long|how soon|waiting time|duration)$/.test(norm);
  if (isHowLongQ) {
    if (isInDepositContext) {
      return { forcedEntryId: 'kb_post_deposit_status', rewrittenQuery: 'How long does a deposit take?' };
    }
    if (isInWithdrawContext) {
      return { forcedEntryId: 'kb_withdrawal_pending', rewrittenQuery: 'Why is my withdrawal pending?' };
    }
    if (isInInvestContext) {
      return {
        forcedEntryId: 'kb_investment_calculator_roi',
        rewrittenQuery: 'How does the 24-hour ROI cycle work?',
      };
    }
  }

  const isHowMuchQ = /^(how much|how much does it cost|how much can i get|what is the fee)$/.test(
    norm
  );
  if (isHowMuchQ) {
    if (isInInvestContext) {
      return {
        forcedEntryId: 'kb_investment_calculator_roi',
        rewrittenQuery: 'How much can I earn daily and weekly?',
      };
    }
    if (isInWithdrawContext) {
      return {
        forcedEntryId: 'kb_withdrawal_requirements',
        rewrittenQuery: 'What is the withdrawal fee?',
      };
    }
    if (isInRewardsContext) {
      return {
        forcedEntryId: 'kb_referral_benefits',
        rewrittenQuery: 'What are the referral benefits and bonuses?',
      };
    }
    if (isInTokenContext) {
      return {
        forcedEntryId: 'kb_cga_token_twn',
        rewrittenQuery: 'What is CGA Token (TWN) and how do I buy it?',
      };
    }
  }

  const isTellMeMoreQ =
    /^(how does it work|what about that|explain it|tell me more|more info|more details)$/.test(
      norm
    );
  if (isTellMeMoreQ) {
    if (lastEntry) {
      const nextFollowUpId = (lastEntry.followUpEntryIds || []).find((fid) =>
        entries.some((e) => e.id === fid && isKnowledgeEntryPubliclyActive(e))
      );
      if (nextFollowUpId) {
        const nextEntry = entries.find((e) => e.id === nextFollowUpId);
        if (nextEntry) {
          return {
            forcedEntryId: nextEntry.id,
            rewrittenQuery: nextEntry.title,
          };
        }
      }
      return {
        forcedEntryId: lastEntry.id,
        rewrittenQuery: lastEntry.title,
      };
    }
    return {
      clarificationText:
        'Could you share which topic you would like me to explain (e.g., **Investment Plans**, **Deposits**, **Withdrawals**, or **Wallet Balances**)?',
      clarificationFollowUps: [
        'How does CGA Trades work?',
        'How do I invest?',
        'How do I deposit?',
        'How do withdrawals work?',
      ],
    };
  }

  // Generic ambiguous stub without context -> concise 1-line clarification
  if (
    /^(how much|how long|what about fees|what are the rules)$/.test(norm) &&
    !lastEntry
  ) {
    return {
      clarificationText:
        'Could you clarify which CGA Trades feature you are asking about so I give you exact numbers?',
      clarificationFollowUps: [
        'What are the available investment plans?',
        'How much can I earn daily and weekly?',
        'What are the withdrawal schedule, fees, and limits?',
        'What are the referral benefits and bonuses?',
      ],
    };
  }

  return {};
}

export function computeSuggestedFollowUps(params: {
  matchedEntry?: SupportKnowledgeEntry | null;
  followUpEntryIdsOverride?: string[];
  entries: SupportKnowledgeEntry[];
  userText?: string;
  clarificationOptions?: string[];
  requestHumanAgent?: boolean;
}): string[] {
  const {
    matchedEntry,
    followUpEntryIdsOverride,
    entries,
    userText = '',
    clarificationOptions,
    requestHumanAgent,
  } = params;

  if (requestHumanAgent) return [];
  if (clarificationOptions && clarificationOptions.length > 0) {
    return clarificationOptions.slice(0, 6);
  }

  const activeEntries = (entries || []).filter((e) => isKnowledgeEntryPubliclyActive(e));
  if (activeEntries.length === 0) return [];

  const normUser = normalizeQueryText(userText);
  const normMatchedTitle = matchedEntry ? normalizeQueryText(matchedEntry.title) : '';
  const selected: string[] = [];
  const seenNorm = new Set<string>();

  const pushUnique = (questionText: string) => {
    const clean = String(questionText || '').trim();
    if (!clean) return;
    const norm = normalizeQueryText(clean);
    if (!norm) return;
    if (norm === normUser || (normMatchedTitle && norm === normMatchedTitle)) return;
    if (seenNorm.has(norm)) return;
    seenNorm.add(norm);
    selected.push(clean);
  };

  // 1. Prioritize configured followUpEntryIds that point to active published KB entries
  const targetIds = followUpEntryIdsOverride || matchedEntry?.followUpEntryIds || [];
  for (const fid of targetIds) {
    if (selected.length >= 6) break;
    if (matchedEntry && fid === matchedEntry.id) continue;
    const target = activeEntries.find((e) => e.id === fid);
    if (target) {
      pushUnique(target.title);
    }
  }

  // 2. Include admin-configured followUpQuestions ONLY if a matching active KB entry or live support workflow exists
  for (const fq of matchedEntry?.followUpQuestions || []) {
    if (selected.length >= 6) break;
    const clean = String(fq || '').trim();
    if (!clean) continue;
    if (detectHumanAgentIntent(clean)) {
      pushUnique(clean);
      continue;
    }
    const check = matchKnowledgeBaseQuestion(clean, activeEntries, undefined, undefined, {
      skipFollowUps: true,
    });
    if (check.matched && !check.unmatched && (!matchedEntry || check.entryId !== matchedEntry.id)) {
      pushUnique(clean);
    }
  }

  // 3. Backfill from relevant active KB entries up to 4-5 items so every answer guides forward
  if (selected.length < 4 && matchedEntry) {
    const matchedCatLower = (matchedEntry.category || '').toLowerCase();
    const sameCategory = activeEntries.filter(
      (e) =>
        e.id !== matchedEntry.id &&
        (e.category || '').toLowerCase() === matchedCatLower &&
        !e.triggersLiveSupport
    );
    for (const e of sameCategory) {
      if (selected.length >= 5) break;
      pushUnique(e.title);
    }

    // Cross-topic natural progression
    const progressionIds = [
      'kb_investment_plans',
      'kb_how_to_deposit',
      'kb_wallet_balances_overview',
      'kb_how_to_withdraw',
      'kb_rewards_system',
      'kb_what_is_cga_trades',
    ];
    for (const pid of progressionIds) {
      if (selected.length >= 5) break;
      if (pid === matchedEntry.id) continue;
      const target = activeEntries.find((e) => e.id === pid);
      if (target) pushUnique(target.title);
    }
  }

  if (selected.length < 3 && !matchedEntry) {
    const inferredCat = inferSupportCategory(userText).toLowerCase();
    const inferredMatches = activeEntries.filter(
      (e) =>
        !e.triggersLiveSupport &&
        ((e.category || '').toLowerCase() === inferredCat ||
          (e.category || '').toLowerCase().includes(inferredCat.split(' ')[0] || ''))
    );
    for (const e of inferredMatches) {
      if (selected.length >= 4) break;
      pushUnique(e.title);
    }
    const coreFallbacks = [
      'kb_what_is_cga_trades',
      'kb_how_to_invest',
      'kb_how_to_deposit',
      'kb_how_to_withdraw',
    ];
    for (const cid of coreFallbacks) {
      if (selected.length >= 4) break;
      const target = activeEntries.find((e) => e.id === cid);
      if (target) pushUnique(target.title);
    }
  }

  return selected.slice(0, 6);
}

function scoreEntry(
  normalizedQuery: string,
  queryTokens: string[],
  entry: SupportKnowledgeEntry
): {
  score: number;
  matchedSpecificTokens: number;
  bestCandSpecificCount: number;
  bestPhraseScore: number;
} {
  const candidates = [entry.title, ...(entry.alternativeQuestions || [])]
    .map((q) => String(q || '').trim())
    .filter(Boolean);

  let bestScore = 0;
  let bestPhraseScore = 0;
  let bestCandSpecificCount = 0;
  const bestCandMatchedSpecificSet = new Set<string>();
  const queryCanonicalStr = queryTokens.join(' ');

  for (let i = 0; i < candidates.length; i++) {
    const candidateRaw = candidates[i];
    const normCand = normalizeQueryText(candidateRaw);
    if (!normCand) continue;

    if (normCand === normalizedQuery) {
      return {
        score: i === 0 ? 1100 : 1020,
        matchedSpecificTokens: Math.max(1, queryTokens.filter(isDomainSpecificToken).length),
        bestCandSpecificCount: Math.max(0, queryTokens.filter(isDomainSpecificToken).length),
        bestPhraseScore: 1000,
      };
    }

    const candTokens = extractMeaningfulTokens(candidateRaw);
    const candCanonicalStr = candTokens.join(' ');

    if (candCanonicalStr && candCanonicalStr === queryCanonicalStr) {
      return {
        score: i === 0 ? 920 : 880,
        matchedSpecificTokens: Math.max(1, queryTokens.filter(isDomainSpecificToken).length),
        bestCandSpecificCount: candTokens.filter(isDomainSpecificToken).length,
        bestPhraseScore: 900,
      };
    }

    let phraseScore = 0;
    if (
      normCand.length >= 8 &&
      normalizedQuery.length >= 8 &&
      (normalizedQuery.includes(normCand) || normCand.includes(normalizedQuery))
    ) {
      const lenRatio =
        Math.min(normalizedQuery.length, normCand.length) /
        Math.max(normalizedQuery.length, normCand.length);
      if (lenRatio >= 0.45) {
        phraseScore = 360 * lenRatio;
      }
    }

    const candSet = new Set(candTokens);
    let sharedTotal = 0;
    const candMatchedSpecific: string[] = [];
    for (const qt of queryTokens) {
      if (candSet.has(qt)) {
        sharedTotal += 1;
        if (isDomainSpecificToken(qt)) candMatchedSpecific.push(qt);
      }
    }

    const dice = diceSimilarity(queryTokens, candTokens);
    const queryRecall = queryTokens.length > 0 ? sharedTotal / queryTokens.length : 0;
    const tokenScore =
      dice * 210 +
      queryRecall * 95 +
      candMatchedSpecific.length * 34 +
      (sharedTotal - candMatchedSpecific.length) * 8;

    const candidateTotal = Math.max(phraseScore, tokenScore);
    if (candidateTotal > bestScore) {
      bestScore = candidateTotal;
      bestCandSpecificCount = candTokens.filter(isDomainSpecificToken).length;
      bestCandMatchedSpecificSet.clear();
      for (const tok of candMatchedSpecific) bestCandMatchedSpecificSet.add(tok);
    }
    if (phraseScore > bestPhraseScore) {
      bestPhraseScore = phraseScore;
    }
  }

  let keywordScore = 0;
  const keywordMatchedSpecificSet = new Set<string>();
  const seenKwTokens = new Set<string>();

  for (const rawKw of entry.keywords || []) {
    const normKw = normalizeQueryText(rawKw);
    if (!normKw) continue;

    if (
      normKw.includes(' ') &&
      normKw.length >= 5 &&
      normalizedQuery.includes(normKw)
    ) {
      keywordScore += 75;
      for (const kt of extractMeaningfulTokens(normKw)) {
        if (isDomainSpecificToken(kt)) keywordMatchedSpecificSet.add(kt);
      }
      continue;
    }

    for (const kt of extractMeaningfulTokens(normKw)) {
      if (seenKwTokens.has(kt)) continue;
      if (queryTokens.includes(kt)) {
        seenKwTokens.add(kt);
        if (isDomainSpecificToken(kt)) {
          keywordScore += 32;
          keywordMatchedSpecificSet.add(kt);
        } else {
          keywordScore += 8;
        }
      }
    }
  }

  let categoryScore = 0;
  const catTokens = extractMeaningfulTokens(entry.category || '');
  const categoryMatchedSpecificSet = new Set<string>();
  for (const ct of catTokens) {
    if (queryTokens.includes(ct)) {
      if (isDomainSpecificToken(ct)) {
        categoryScore += 20;
        categoryMatchedSpecificSet.add(ct);
      } else {
        categoryScore += 5;
      }
    }
  }

  const combinedScore = bestScore + Math.min(180, keywordScore) + Math.min(45, categoryScore);
  const allMatchedSpecific = new Set<string>([
    ...bestCandMatchedSpecificSet,
    ...keywordMatchedSpecificSet,
    ...categoryMatchedSpecificSet,
  ]);
  const specificCount = allMatchedSpecific.size;

  return {
    score: combinedScore,
    matchedSpecificTokens: specificCount,
    bestCandSpecificCount,
    bestPhraseScore,
  };
}

export function matchKnowledgeBaseQuestion(
  rawQuery: string,
  entries: SupportKnowledgeEntry[],
  safeContext?: ReturnType<typeof buildSafeUserContext> | null,
  contextState?: ConversationContextState | null,
  options?: { skipFollowUps?: boolean }
): KbMatchResult {
  const skipFollowUps = Boolean(options?.skipFollowUps);
  const trimmed = String(rawQuery || '').trim();
  const normalizedQuery = normalizeQueryText(trimmed);

  const activeEntries = (entries || []).filter((e) => isKnowledgeEntryPubliclyActive(e));

  if (!trimmed || !normalizedQuery) {
    return {
      matched: false,
      text: UNMATCHED_FALLBACK_MESSAGE,
      requestHumanAgent: false,
      topicCategory: 'unmatched',
      entryId: null,
      score: 0,
      unmatched: true,
      suggestedFollowUps: skipFollowUps
        ? []
        : computeSuggestedFollowUps({ entries: activeEntries, userText: '' }),
    };
  }

  // 1. Explicit human agent escalation always works immediately
  if (detectHumanAgentIntent(trimmed)) {
    return {
      matched: true,
      text: 'Connecting you to a live customer support agent.',
      requestHumanAgent: true,
      topicCategory: 'live_support',
      entryId: null,
      score: 1200,
      unmatched: false,
      suggestedFollowUps: [],
    };
  }

  // 2. Deterministic investment amount / ROI calculator
  const calcRes = tryEvaluateInvestmentCalculation(trimmed, safeContext);
  if (calcRes) {
    const calcBaseEntry = activeEntries.find((e) => e.id === 'kb_investment_calculator_roi') || null;
    return {
      matched: true,
      text: calcRes.text,
      requestHumanAgent: false,
      topicCategory: 'Investment',
      entryId: calcBaseEntry?.id || 'kb_investment_calculator_roi',
      entryTitle: calcBaseEntry?.title || 'Investment ROI Calculation',
      score: 1050,
      unmatched: false,
      isCalculation: true,
      suggestedFollowUps: skipFollowUps
        ? []
        : computeSuggestedFollowUps({
            matchedEntry: calcBaseEntry,
            followUpEntryIdsOverride: calcRes.followUpEntryIds,
            entries: activeEntries,
            userText: trimmed,
          }),
    };
  }

  // 3. Contextual follow-up & short elliptical query resolution
  const ctxResolution = resolveContextualFollowUpQuery(trimmed, activeEntries, contextState);
  if (ctxResolution.clarificationText) {
    return {
      matched: true,
      text: ctxResolution.clarificationText,
      requestHumanAgent: false,
      topicCategory: contextState?.lastTopicCategory || 'General Information',
      entryId: contextState?.lastEntryId || null,
      score: 700,
      unmatched: false,
      clarificationOptions: ctxResolution.clarificationFollowUps,
      suggestedFollowUps: skipFollowUps
        ? []
        : ctxResolution.clarificationFollowUps ||
          computeSuggestedFollowUps({ entries: activeEntries, userText: trimmed }),
    };
  }

  if (ctxResolution.forcedEntryId) {
    const forced = activeEntries.find((e) => e.id === ctxResolution.forcedEntryId);
    if (forced) {
      return {
        matched: true,
        text: resolveEntryAnswerText(forced, safeContext),
        requestHumanAgent: Boolean(forced.triggersLiveSupport),
        topicCategory: forced.category || 'General Information',
        entryId: forced.id,
        entryTitle: forced.title,
        score: 960,
        unmatched: false,
        suggestedFollowUps: skipFollowUps
          ? []
          : computeSuggestedFollowUps({
              matchedEntry: forced,
              entries: activeEntries,
              userText: ctxResolution.rewrittenQuery || trimmed,
              requestHumanAgent: Boolean(forced.triggersLiveSupport),
            }),
      };
    }
  }

  // 4. Withdrawal sub-branching clarification for broad/ambiguous withdrawal requests
  if (tryDetectAmbiguousWithdrawalQuery(trimmed)) {
    const fallbackClarificationList = skipFollowUps
      ? []
      : (() => {
          const validWithdrawFollowUps = computeSuggestedFollowUps({
            entries: activeEntries,
            clarificationOptions: WITHDRAWAL_CLARIFICATION_OPTIONS.filter((q) => {
              return activeEntries.some(
                (e) =>
                  normalizeQueryText(e.title) === normalizeQueryText(q) ||
                  (e.alternativeQuestions || []).some(
                    (aq) => normalizeQueryText(aq) === normalizeQueryText(q)
                  )
              );
            }),
          });
          return validWithdrawFollowUps.length > 0
            ? validWithdrawFollowUps
            : computeSuggestedFollowUps({
                followUpEntryIdsOverride: [
                  'kb_how_to_withdraw',
                  'kb_withdrawal_pending',
                  'kb_withdrawal_rejected_failed',
                  'kb_withdrawal_requirements',
                ],
                entries: activeEntries,
                userText: trimmed,
              });
        })();

    return {
      matched: true,
      text:
        'I can help you with withdrawals. Are you trying to:\n\n' +
        '1. **Make a new withdrawal?**\n' +
        '2. **Check a pending withdrawal?**\n' +
        '3. **Resolve a rejected or unavailable withdrawal?**\n' +
        '4. **Understand the withdrawal schedule, fees, and limits?**\n\n' +
        'Choose an option below so I can guide you to the right steps.',
      requestHumanAgent: false,
      topicCategory: 'Withdrawal',
      entryId: 'kb_withdrawal_clarification',
      entryTitle: 'Withdrawal Assistance',
      score: 900,
      unmatched: false,
      clarificationOptions: fallbackClarificationList,
      suggestedFollowUps: fallbackClarificationList,
    };
  }

  // 5. Full semantic-free deterministic KB scoring
  const effectiveQuery = ctxResolution.rewrittenQuery || trimmed;
  const effectiveNorm = normalizeQueryText(effectiveQuery);
  const queryTokens = extractMeaningfulTokens(effectiveQuery);
  const querySpecificTokens = queryTokens.filter(isDomainSpecificToken);

  let bestEntry: SupportKnowledgeEntry | null = null;
  let bestScore = 0;
  let bestSpecificMatches = 0;
  let bestCandSpecificCount = 0;
  let bestPhraseScore = 0;

  for (const entry of activeEntries) {
    const res = scoreEntry(effectiveNorm, queryTokens, entry);
    // Slight contextual tie-breaker if continuing inside same topic category
    const contextBoost =
      contextState?.lastTopicCategory &&
      entry.category.toLowerCase() === contextState.lastTopicCategory.toLowerCase()
        ? 18
        : 0;
    const total = res.score + contextBoost;
    if (total > bestScore) {
      bestScore = total;
      bestEntry = entry;
      bestSpecificMatches = res.matchedSpecificTokens;
      bestCandSpecificCount = res.bestCandSpecificCount;
      bestPhraseScore = res.bestPhraseScore;
    }
  }

  const querySpecificCount = querySpecificTokens.length;
  const specificRecall =
    querySpecificCount > 0 ? bestSpecificMatches / querySpecificCount : 0;

  let isConfident = false;
  if (bestEntry) {
    if (bestScore >= 850) {
      isConfident = true;
    } else if (querySpecificCount === 0) {
      isConfident = bestScore >= 180 && bestCandSpecificCount === 0;
    } else if (querySpecificCount === 1) {
      isConfident = bestSpecificMatches >= 1 && bestScore >= 65;
    } else if (querySpecificCount === 2) {
      isConfident = bestSpecificMatches >= 1 && specificRecall >= 0.5 && bestScore >= 85;
    } else {
      isConfident =
        (bestSpecificMatches >= 2 && specificRecall >= 0.5 && bestScore >= 95) ||
        (bestPhraseScore >= 180 && specificRecall >= 0.5);
    }
  }

  if (!isConfident || !bestEntry) {
    return {
      matched: false,
      text: UNMATCHED_FALLBACK_MESSAGE,
      requestHumanAgent: false,
      topicCategory: 'unmatched',
      entryId: null,
      score: bestScore,
      unmatched: true,
      suggestedFollowUps: skipFollowUps
        ? []
        : computeSuggestedFollowUps({
            entries: activeEntries,
            userText: trimmed,
          }),
    };
  }

  if (bestEntry.triggersLiveSupport) {
    return {
      matched: true,
      text: bestEntry.answer.trim(),
      requestHumanAgent: true,
      topicCategory: bestEntry.category || 'live_support',
      entryId: bestEntry.id,
      entryTitle: bestEntry.title,
      score: bestScore,
      unmatched: false,
      suggestedFollowUps: [],
    };
  }

  const finalAnswer = resolveEntryAnswerText(bestEntry, safeContext);

  return {
    matched: true,
    text: finalAnswer,
    requestHumanAgent: false,
    topicCategory: bestEntry.category || 'general',
    entryId: bestEntry.id,
    entryTitle: bestEntry.title,
    score: bestScore,
    unmatched: false,
    suggestedFollowUps: skipFollowUps
      ? []
      : computeSuggestedFollowUps({
          matchedEntry: bestEntry,
          entries: activeEntries,
          userText: trimmed,
        }),
  };
}
