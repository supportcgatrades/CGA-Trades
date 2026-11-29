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
  score: number;
  unmatched: boolean;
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
  funded: 'deposit',
  funding: 'deposit',
  topup: 'deposit',
  pay: 'payment',
  paying: 'payment',
  payments: 'payment',
  withdrawing: 'withdraw',
  withdrawals: 'withdraw',
  withdrawal: 'withdraw',
  cashout: 'withdraw',
  payout: 'withdraw',
  payouts: 'withdraw',
  investing: 'invest',
  investments: 'invest',
  investment: 'invest',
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
  maximums: 'maximum',
  benefits: 'benefit',
  advantages: 'benefit',
  advantage: 'benefit',
  fees: 'fee',
  hours: 'schedule',
  timing: 'schedule',
  tokens: 'token',
  loans: 'loan',
  borrow: 'loan',
  borrowing: 'loan',
  mine: 'mining',
  mines: 'mining',
  miner: 'mining',
  stocks: 'stock',
  bonds: 'bond',
  retire: 'retirement',
  points: 'point',
  transactions: 'transaction',
  bonuses: 'bonus',
  rewards: 'reward',
  questions: 'question',
  methods: 'method',
  instructions: 'instruction',
  agents: 'agent',
  representatives: 'representative',
  earnings: 'earning',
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
};

export function normalizeQueryText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9%\s/-]+/g, ' ')
    .replace(/[-/]+/g, ' ')
    .replace(/\b(put|add)\s+money\b/g, 'deposit')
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

  // Also reject pure greeting/thanks combos like "hi there", "hello cga", "thank you so much"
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
  if (/\b(pin|password|login|beta|lite|p2p|transfer|setting)\b/.test(norm)) {
    return 'Account management';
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

  const extraPatterns = [
    /\b(speak|talk|connect|chat)\s+(to|with)\s+(a\s+)?(live\s+|human\s+)?(customer\s+)?(support|care|service)\b/,
    /\btransfer\s+(me\s+)?to\s+(a\s+)?(live\s+)?(support|agent|human|admin)\b/,
    /\blive\s+(customer\s+)?support\b/,
  ];

  // Do not accidentally treat "How do I contact customer support?" or "What is support email?" as handover
  const isInformationalQuestion =
    /^(how do i|how to|what is|where is|can i find)\s+(contact|reach|email|find)\b/.test(
      normalized
    ) || /\bemail\b/.test(normalized);

  if (isInformationalQuestion) return false;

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

    // 1. Exact normalized text match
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

    // 2. Canonical token sequence match
    if (candCanonicalStr && candCanonicalStr === queryCanonicalStr) {
      return {
        score: i === 0 ? 920 : 880,
        matchedSpecificTokens: Math.max(1, queryTokens.filter(isDomainSpecificToken).length),
        bestCandSpecificCount: candTokens.filter(isDomainSpecificToken).length,
        bestPhraseScore: 900,
      };
    }

    // 3. Phrase containment check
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

    // 4. Token similarity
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

  // 5. Keywords matching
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

  // 6. Category token match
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

  // Combine without double-counting runaway noise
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
  safeContext?: ReturnType<typeof buildSafeUserContext> | null
): KbMatchResult {
  const trimmed = String(rawQuery || '').trim();
  const normalizedQuery = normalizeQueryText(trimmed);

  if (!trimmed || !normalizedQuery) {
    return {
      matched: false,
      text: UNMATCHED_FALLBACK_MESSAGE,
      requestHumanAgent: false,
      topicCategory: 'unmatched',
      entryId: null,
      score: 0,
      unmatched: true,
    };
  }

  // Explicit human agent escalation always works immediately
  if (detectHumanAgentIntent(trimmed)) {
    return {
      matched: true,
      text: 'Connecting you to a live customer support agent.',
      requestHumanAgent: true,
      topicCategory: 'live_support',
      entryId: null,
      score: 1200,
      unmatched: false,
    };
  }

  const activeEntries = (entries || []).filter((e) => isKnowledgeEntryPubliclyActive(e));
  const queryTokens = extractMeaningfulTokens(trimmed);
  const querySpecificTokens = queryTokens.filter(isDomainSpecificToken);

  let bestEntry: SupportKnowledgeEntry | null = null;
  let bestScore = 0;
  let bestSpecificMatches = 0;
  let bestCandSpecificCount = 0;
  let bestPhraseScore = 0;

  for (const entry of activeEntries) {
    const res = scoreEntry(normalizedQuery, queryTokens, entry);
    if (res.score > bestScore) {
      bestScore = res.score;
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
      // Exact normalized or canonical sequence match
      isConfident = true;
    } else if (querySpecificCount === 0) {
      // Platform-generic query (e.g. "Explain CGA Trades") only matches platform-overview entries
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
    };
  }

  if (bestEntry.triggersLiveSupport) {
    return {
      matched: true,
      text: bestEntry.answer.trim(),
      requestHumanAgent: true,
      topicCategory: bestEntry.category || 'live_support',
      entryId: bestEntry.id,
      score: bestScore,
      unmatched: false,
    };
  }

  const dynamicNote = formatDynamicContextNote(bestEntry, safeContext);
  const finalAnswer = `${bestEntry.answer.trim()}${dynamicNote}`;

  return {
    matched: true,
    text: finalAnswer,
    requestHumanAgent: false,
    topicCategory: bestEntry.category || 'general',
    entryId: bestEntry.id,
    score: bestScore,
    unmatched: false,
  };
}
