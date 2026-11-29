import fs from 'fs';
import path from 'path';
import firebaseConfigJson from '../../firebase-applet-config.json';
import { buildSafeUserContext } from '../data/cgaKnowledgeBase';
import {
  DEFAULT_SUPPORT_KB_ENTRIES,
  SupportKnowledgeEntry,
} from '../data/supportKnowledgeDefaults';
import {
  isKnowledgeEntryPubliclyActive,
  matchKnowledgeBaseQuestion,
} from './supportKbMatcher';

export interface SupportChatRequestPayload {
  message?: unknown;
  userName?: unknown;
  history?: unknown;
  userContext?: unknown;
  browserTimeZone?: unknown;
  interfaceMode?: unknown;
}

export interface SupportChatSuccessBody {
  text: string;
  reply: string;
  matched: boolean;
  unmatched: boolean;
  entryId: string | null;
  requestHumanAgent: boolean;
  topicCategory: string;
  source: 'firestore-knowledge-base' | 'default-seed-knowledge-base' | 'live-support-intent';
  correlationId?: string;
}

export interface SupportChatErrorBody {
  error: string;
  message: string;
  errorCategory?: 'INVALID_REQUEST' | 'BACKEND_ERROR';
  correlationId?: string;
}

export interface SupportChatResult {
  status: number;
  body: SupportChatSuccessBody | SupportChatErrorBody;
}

export const SUPPORT_ENGINE_BUILD_VERSION = 'cga-firestore-support-2026-11-29-v1';

function makeCorrelationId(): string {
  return `sup_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

interface FirestoreRuntimeTarget {
  projectId: string;
  databaseId: string;
  apiKey: string;
}

function getFirestoreRuntimeTarget(): FirestoreRuntimeTarget {
  let projectId =
    (typeof process !== 'undefined' &&
      (process.env?.FIREBASE_PROJECT_ID || process.env?.VITE_FIREBASE_PROJECT_ID)) ||
    firebaseConfigJson.projectId ||
    '';
  let databaseId =
    (typeof process !== 'undefined' &&
      (process.env?.FIRESTORE_DATABASE_ID || process.env?.VITE_FIREBASE_DATABASE_ID)) ||
    firebaseConfigJson.firestoreDatabaseId ||
    '(default)';
  let apiKey =
    (typeof process !== 'undefined' &&
      (process.env?.FIREBASE_API_KEY || process.env?.VITE_FIREBASE_API_KEY)) ||
    firebaseConfigJson.apiKey ||
    '';

  try {
    const candidate = path.join(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(candidate)) {
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (!projectId && parsed?.projectId) projectId = String(parsed.projectId);
      if (parsed?.firestoreDatabaseId) databaseId = String(parsed.firestoreDatabaseId);
      if (!apiKey && parsed?.apiKey) apiKey = String(parsed.apiKey);
    }
  } catch {
    // Ignore file system fallback error in serverless environments
  }

  return { projectId, databaseId, apiKey };
}

function fromRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map(fromRestValue) : [];
  }
  if ('mapValue' in val) {
    return fromRestFields(val.mapValue?.fields);
  }
  return undefined;
}

function fromRestFields(fields: Record<string, any> | undefined): Record<string, any> {
  if (!fields || typeof fields !== 'object') return {};
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromRestValue(v);
  }
  return out;
}

export async function fetchActiveKnowledgeBaseRest(
  timeoutMs = 5000
): Promise<{ entries: SupportKnowledgeEntry[]; seeded: boolean; loadedFromFirestore: boolean }> {
  const { projectId, databaseId, apiKey } = getFirestoreRuntimeTarget();
  if (!projectId) {
    return {
      entries: DEFAULT_SUPPORT_KB_ENTRIES.map((e) => ({ ...e })),
      seeded: false,
      loadedFromFirestore: false,
    };
  }

  const baseRoot = `projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(
    databaseId
  )}/documents`;
  const keySuffix = apiKey ? `?key=${encodeURIComponent(apiKey)}` : '';
  const metaUrl = `https://firestore.googleapis.com/v1/${baseRoot}/settings/support_kb_meta${keySuffix}`;
  const runQueryUrl = `https://firestore.googleapis.com/v1/${baseRoot}:runQuery${keySuffix}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const [metaRes, queryRes] = await Promise.all([
      fetch(metaUrl, { signal: controller.signal }).catch(() => null),
      fetch(runQueryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          structuredQuery: {
            from: [{ collectionId: 'support_knowledge_base' }],
            where: {
              fieldFilter: {
                field: { fieldPath: 'isActive' },
                op: 'EQUAL',
                value: { booleanValue: true },
              },
            },
            limit: 500,
          },
        }),
      }),
    ]);

    let seeded = false;
    if (metaRes && metaRes.ok) {
      const metaJson: any = await metaRes.json().catch(() => null);
      const parsedMeta = fromRestFields(metaJson?.fields);
      seeded = parsedMeta?.seeded === true;
    }

    if (!queryRes.ok) {
      return {
        entries: seeded ? [] : DEFAULT_SUPPORT_KB_ENTRIES.map((e) => ({ ...e })),
        seeded,
        loadedFromFirestore: false,
      };
    }

    const rows: any[] = await queryRes.json().catch(() => []);
    const entries: SupportKnowledgeEntry[] = [];

    for (const row of rows) {
      const docObj = row?.document;
      if (!docObj?.fields) continue;
      const fields = fromRestFields(docObj.fields);
      const parts = String(docObj.name || '').split('/');
      const docId = parts[parts.length - 1] || String(fields.id || '');
      if (!docId || fields.isActive !== true) continue;

      const candidateEntry: SupportKnowledgeEntry = {
        id: String(fields.id || docId),
        title: String(fields.title || ''),
        alternativeQuestions: Array.isArray(fields.alternativeQuestions)
          ? fields.alternativeQuestions.map(String)
          : [],
        answer: String(fields.answer || ''),
        category: String(fields.category || 'Frequently asked questions'),
        keywords: Array.isArray(fields.keywords) ? fields.keywords.map(String) : [],
        isActive: fields.isActive === true,
        publicationStatus: fields.publicationStatus || undefined,
        triggersLiveSupport: Boolean(fields.triggersLiveSupport),
        dynamicContextType: fields.dynamicContextType || 'none',
        sortOrder: typeof fields.sortOrder === 'number' ? fields.sortOrder : 999,
      };
      if (!isKnowledgeEntryPubliclyActive(candidateEntry)) continue;
      entries.push(candidateEntry);
    }

    if (entries.length === 0 && !seeded) {
      return {
        entries: DEFAULT_SUPPORT_KB_ENTRIES.map((e) => ({ ...e })),
        seeded: false,
        loadedFromFirestore: true,
      };
    }

    entries.sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999));
    return { entries, seeded, loadedFromFirestore: true };
  } catch {
    return {
      entries: DEFAULT_SUPPORT_KB_ENTRIES.map((e) => ({ ...e })),
      seeded: false,
      loadedFromFirestore: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function getSupportEngineHealthStatus(backend: string) {
  return {
    ok: true,
    service: 'cga-firestore-support',
    mode: 'firestore-rule-based-support',
    backend,
    runtime: backend,
    geminiRequired: false,
    geminiDisconnected: true,
    buildVersion: SUPPORT_ENGINE_BUILD_VERSION,
    nodeVersion: typeof process !== 'undefined' ? process.version : 'unknown',
    timestamp: new Date().toISOString(),
  };
}

export async function processRuleBasedSupportRequest(
  payload: SupportChatRequestPayload | null | undefined,
  verifiedUid?: string
): Promise<SupportChatResult> {
  const correlationId = makeCorrelationId();
  const body = payload && typeof payload === 'object' ? payload : {};
  const trimmedMessage = typeof body.message === 'string' ? body.message.trim() : '';

  if (!trimmedMessage) {
    return {
      status: 400,
      body: {
        error: 'Message is required',
        message: 'Please enter a valid non-empty message.',
        errorCategory: 'INVALID_REQUEST',
        correlationId,
      },
    };
  }

  const incomingCtx =
    body.userContext && typeof body.userContext === 'object'
      ? (body.userContext as Record<string, any>)
      : null;
  const safeUserName = typeof body.userName === 'string' ? body.userName.trim() : undefined;

  const safeContext = buildSafeUserContext({
    isAuthenticated: Boolean(verifiedUid || incomingCtx?.isAuthenticated),
    uid: verifiedUid || incomingCtx?.uid,
    profile: incomingCtx
      ? {
          ...(incomingCtx.profile || {}),
          name: incomingCtx.name || safeUserName,
          username: incomingCtx.username,
          public_id: incomingCtx.publicId,
          country: incomingCtx.country,
          countryCode: incomingCtx.countryCode,
          email_verified: incomingCtx.emailVerified,
          bonus_credited: incomingCtx.bonusCredited,
          signup_bonus_credited: incomingCtx.signupBonusCredited,
          welcome_bonus_deducted: incomingCtx.welcomeBonusDeducted,
          active_robot: incomingCtx.activeBot,
          available_balance: incomingCtx.balances?.availableBalance,
          funding_balance: incomingCtx.balances?.fundingBalance,
          total_invested: incomingCtx.balances?.totalInvested,
          total_earnings: incomingCtx.balances?.totalEarnings,
          referral_earnings: incomingCtx.balances?.referralEarnings,
          active_referrals: incomingCtx.balances?.activeReferrals,
          referrals_count: incomingCtx.balances?.referralsCount,
          twn_balance: incomingCtx.balances?.twnBalance,
          points_balance: incomingCtx.balances?.pointsBalance,
          reward_dollar_balance: incomingCtx.balances?.rewardDollarBalance,
        }
      : safeUserName
      ? { name: safeUserName }
      : null,
    activeInvestments: Array.from({
      length: Math.max(0, Math.min(200, Number(incomingCtx?.activeInvestmentsCount || 0) || 0)),
    }),
    interfaceMode:
      incomingCtx?.interfaceMode === 'beta' || body.interfaceMode === 'beta'
        ? 'beta'
        : 'lite',
    browserTimeZone:
      typeof body.browserTimeZone === 'string'
        ? body.browserTimeZone
        : typeof incomingCtx?.browserTimeZone === 'string'
        ? incomingCtx.browserTimeZone
        : undefined,
  });

  const kbSnapshot = await fetchActiveKnowledgeBaseRest();
  const match = matchKnowledgeBaseQuestion(trimmedMessage, kbSnapshot.entries, safeContext);

  return {
    status: 200,
    body: {
      text: match.text,
      reply: match.text,
      matched: match.matched,
      unmatched: match.unmatched,
      entryId: match.entryId,
      requestHumanAgent: match.requestHumanAgent,
      topicCategory: match.topicCategory,
      source: match.requestHumanAgent
        ? 'live-support-intent'
        : kbSnapshot.loadedFromFirestore && (kbSnapshot.seeded || kbSnapshot.entries.length > 0)
        ? 'firestore-knowledge-base'
        : 'default-seed-knowledge-base',
      correlationId,
    },
  };
}
