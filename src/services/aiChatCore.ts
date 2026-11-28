import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  buildKnowledgeSystemPrompt,
  buildSafeUserContext,
  detectHumanAgentIntent,
} from '../data/cgaKnowledgeBase';

export interface AiChatRequestPayload {
  message?: unknown;
  userName?: unknown;
  history?: unknown;
  userContext?: unknown;
  browserTimeZone?: unknown;
  interfaceMode?: unknown;
  stream?: unknown;
}

export type AiErrorCategory =
  | 'MISSING_API_KEY'
  | 'INVALID_API_KEY'
  | 'API_KEY_PERMISSION_DENIED'
  | 'UNSUPPORTED_MODEL'
  | 'QUOTA_EXHAUSTED'
  | 'RATE_LIMITED'
  | 'UPSTREAM_TIMEOUT'
  | 'UPSTREAM_UNAVAILABLE'
  | 'MALFORMED_RESPONSE'
  | 'INVALID_REQUEST'
  | 'BACKEND_ERROR';

export interface AiChatSuccessBody {
  text: string;
  reply: string;
  requestHumanAgent: boolean;
  topicCategory: string;
  correlationId?: string;
}

export interface AiChatErrorBody {
  error: string;
  message: string;
  errorCategory?: AiErrorCategory;
  correlationId?: string;
  geminiKeyConfigured?: boolean;
}

export interface AiChatResult {
  status: number;
  body: AiChatSuccessBody | AiChatErrorBody;
}

export interface AiStreamHandlers {
  onDelta: (chunkText: string) => void;
  onDone: (result: AiChatSuccessBody) => void;
  onError: (status: number, message: string) => void;
  signal?: AbortSignal;
}

export const AI_CHAT_BUILD_VERSION = 'cga-ai-chat-2026-11-28-v2';

function makeCorrelationId(): string {
  return `ai_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeEnvSecret(raw?: string): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^["']+|["']+$/g, '').trim();
  if (
    !cleaned ||
    cleaned === 'YOUR_GEMINI_API_KEY' ||
    cleaned === 'undefined' ||
    cleaned === 'null'
  ) {
    return '';
  }
  return cleaned;
}

function readOptionalNetlifyEnv(varName: 'GEMINI_API_KEY' | 'GOOGLE_GEMINI_BASE_URL'): string | undefined {
  try {
    const netlifyObj = (globalThis as any)?.Netlify;
    if (netlifyObj && typeof netlifyObj.env?.get === 'function') {
      const value = netlifyObj.env.get(varName);
      if (typeof value === 'string' && value.trim()) {
        return value;
      }
    }
  } catch {
    // Standard Node / AWS Lambda Netlify Functions do not define globalThis.Netlify
  }
  return undefined;
}

export type EnvResolverMethod = 'process.env' | 'Netlify.env.get' | 'none';

export function resolveGeminiRuntimeEnv(explicitProcessApiKey?: string): {
  apiKey: string;
  resolverMethod: EnvResolverMethod;
  detectedEnvVar: 'GEMINI_API_KEY' | null;
  gatewayBaseUrl: string | undefined;
  isNetlifyRuntime: boolean;
  environment: string;
  buildVersion: string;
} {
  // Use direct literal dot-notation access so esbuild and Netlify function analyzers detect GEMINI_API_KEY.
  const processApiKey = normalizeEnvSecret(
    explicitProcessApiKey ??
      (typeof process !== 'undefined' && process.env ? process.env.GEMINI_API_KEY : undefined)
  );

  let apiKey = '';
  let resolverMethod: EnvResolverMethod = 'none';

  if (processApiKey) {
    apiKey = processApiKey;
    resolverMethod = 'process.env';
  } else {
    const netlifyEnvKey = normalizeEnvSecret(readOptionalNetlifyEnv('GEMINI_API_KEY'));
    if (netlifyEnvKey) {
      apiKey = netlifyEnvKey;
      resolverMethod = 'Netlify.env.get';
    }
  }

  const rawProcessBaseUrl =
    typeof process !== 'undefined' && process.env ? process.env.GOOGLE_GEMINI_BASE_URL : undefined;
  const gatewayBaseUrl =
    normalizeEnvSecret(rawProcessBaseUrl) ||
    normalizeEnvSecret(readOptionalNetlifyEnv('GOOGLE_GEMINI_BASE_URL')) ||
    undefined;

  const hasProcessEnv = typeof process !== 'undefined' && Boolean(process.env);
  const isNetlifyRuntime = Boolean(
    (hasProcessEnv && (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.DEPLOY_ID)) ||
      (globalThis as any)?.Netlify
  );

  const environment =
    normalizeEnvSecret(
      hasProcessEnv
        ? process.env.CONTEXT || process.env.NETLIFY_ENV || process.env.NODE_ENV
        : undefined
    ) || 'unknown';

  const deployRef = normalizeEnvSecret(
    hasProcessEnv ? process.env.DEPLOY_ID || process.env.COMMIT_REF : undefined
  );
  const buildVersion = deployRef
    ? `${AI_CHAT_BUILD_VERSION}+${deployRef.slice(0, 12)}`
    : AI_CHAT_BUILD_VERSION;

  return {
    apiKey,
    resolverMethod,
    detectedEnvVar: apiKey ? 'GEMINI_API_KEY' : null,
    gatewayBaseUrl,
    isNetlifyRuntime,
    environment,
    buildVersion,
  };
}

export function getGeminiHealthStatus(backend: string, explicitProcessApiKey?: string) {
  const env = resolveGeminiRuntimeEnv(explicitProcessApiKey);
  const geminiKeyConfigured = Boolean(env.apiKey);
  return {
    ok: true,
    service: 'cga-ai-chat',
    backend,
    runtime: backend,
    geminiKeyConfigured,
    geminiKeyNonEmpty: geminiKeyConfigured,
    resolverMethod: env.resolverMethod,
    errorCategory: geminiKeyConfigured ? null : 'MISSING_API_KEY',
    environment: env.environment,
    buildVersion: env.buildVersion,
    gatewayConfigured: Boolean(env.gatewayBaseUrl),
    nodeVersion: typeof process !== 'undefined' ? process.version : 'unknown',
    timestamp: new Date().toISOString(),
  };
}

function extractRawResponseText(response: any): string {
  if (typeof response?.text === 'string' && response.text.trim()) {
    return response.text.trim();
  }
  const parts = response?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts)) {
    const joined = parts
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n')
      .trim();
    if (joined) return joined;
  }
  return '';
}

function extractReplyFromModelOutput(rawText: string): {
  reply: string;
  requestHumanAgent: boolean;
  topicCategory: string;
} {
  const cleaned = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    return { reply: '', requestHumanAgent: false, topicCategory: 'general' };
  }

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') {
      const candidateReply =
        typeof parsed.reply === 'string'
          ? parsed.reply.trim()
          : typeof parsed.text === 'string'
          ? parsed.text.trim()
          : '';
      const topicCategory =
        typeof parsed.topicCategory === 'string' && parsed.topicCategory.trim()
          ? parsed.topicCategory.trim()
          : 'general';
      return {
        reply: candidateReply,
        requestHumanAgent: Boolean(parsed.requestHumanAgent),
        topicCategory,
      };
    }
  } catch {
    if (!cleaned.startsWith('{') && !cleaned.startsWith('[')) {
      return {
        reply: cleaned,
        requestHumanAgent: false,
        topicCategory: 'general',
      };
    }
  }

  return { reply: '', requestHumanAgent: false, topicCategory: 'general' };
}

function cleanApiError(error: any): {
  status: number;
  message: string;
  errorCategory: AiErrorCategory;
} {
  let candidate = typeof error?.message === 'string' ? error.message.trim() : '';
  for (let depth = 0; depth < 3; depth++) {
    const startIdx = candidate.indexOf('{');
    if (startIdx < 0) break;
    const maybeJson = candidate.slice(startIdx);
    try {
      const parsed = JSON.parse(maybeJson);
      const inner = parsed?.error?.message ?? parsed?.message;
      if (typeof inner === 'string' && inner.trim()) {
        candidate = inner.trim();
        continue;
      }
    } catch {}
    break;
  }

  const lower = candidate.toLowerCase();
  const rawStatus =
    typeof error?.status === 'number' && error.status >= 400 && error.status < 600
      ? error.status
      : 0;

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key')
  ) {
    return {
      status: 401,
      errorCategory: 'INVALID_API_KEY',
      message:
        'The configured server GEMINI_API_KEY was rejected as invalid. Please verify the key value (with no extra spaces or quotes) and redeploy.',
    };
  }

  if (
    rawStatus === 401 ||
    rawStatus === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('insufficient authentication')
  ) {
    return {
      status: rawStatus === 401 ? 401 : 403,
      errorCategory: 'API_KEY_PERMISSION_DENIED',
      message:
        'Gemini API access was denied for the configured key. Verify Generative Language API permissions and key restrictions for server calls.',
    };
  }

  if (
    rawStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    const isRateLimit = lower.includes('rate limit') && !lower.includes('quota');
    return {
      status: 429,
      errorCategory: isRateLimit ? 'RATE_LIMITED' : 'QUOTA_EXHAUSTED',
      message:
        'CGA AI Support is temporarily at its API quota or rate limit. Please try again shortly or ask to speak with a live support agent.',
    };
  }

  if (rawStatus === 404 || lower.includes('not_found')) {
    return {
      status: 404,
      errorCategory: 'UNSUPPORTED_MODEL',
      message:
        'The selected Gemini model is currently unavailable on the configured API key.',
    };
  }

  if (
    rawStatus === 504 ||
    lower.includes('timeout') ||
    lower.includes('etimedout') ||
    lower.includes('aborted')
  ) {
    return {
      status: 504,
      errorCategory: 'UPSTREAM_TIMEOUT',
      message: 'The AI service took too long to respond. Please try sending your message again.',
    };
  }

  if (
    rawStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand')
  ) {
    return {
      status: 503,
      errorCategory: 'UPSTREAM_UNAVAILABLE',
      message:
        'Gemini AI is experiencing temporary high demand. Please retry in a few moments.',
    };
  }

  return {
    status: rawStatus || 500,
    errorCategory: 'BACKEND_ERROR',
    message: candidate || 'Unable to process AI support request right now.',
  };
}

function inferTopicCategory(message: string): string {
  const lower = message.toLowerCase();
  if (/(deposit|fund|opay|bank transfer|btc|usdt|trc20|wallet address)/.test(lower)) {
    return 'deposits_payments';
  }
  if (/(withdraw|payout|fee|schedule|portal)/.test(lower)) {
    return 'withdrawals';
  }
  if (/(invest|plan|regular|premium|elite|roi|compound)/.test(lower)) {
    return 'investment_plans';
  }
  if (/(bonus|welcome|referral|reward|300%)/.test(lower)) {
    return 'bonuses_rewards';
  }
  if (detectHumanAgentIntent(message)) {
    return 'live_support';
  }
  return 'general';
}

function isQuotaExhaustedError(err: any): boolean {
  const msg = String(err?.message || '');
  const code = Number(err?.status || 0);
  return (
    code === 429 ||
    msg.includes('"code":429') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('quota')
  );
}

function isTransientRetryableError(err: any): boolean {
  if (isQuotaExhaustedError(err)) return false;
  const name = String(err?.name || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  const errCode = String(err?.code || '').toUpperCase();
  const status = Number(err?.status || 0);
  return (
    status === 408 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    name === 'aborterror' ||
    name === 'timeouterror' ||
    errCode === 'ETIMEDOUT' ||
    errCode === 'ECONNRESET' ||
    errCode === 'ECONNABORTED' ||
    errCode === 'UND_ERR_CONNECT_TIMEOUT' ||
    errCode === 'UND_ERR_HEADERS_TIMEOUT' ||
    errCode === 'UND_ERR_BODY_TIMEOUT' ||
    msg.includes('"code":503') ||
    msg.includes('"code":504') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('etimedout') ||
    msg.includes('aborted') ||
    msg.includes('deadline') ||
    msg.includes('fetch failed')
  );
}

function isModelOrConfigFallbackError(err: any): boolean {
  const code = Number(err?.status || 0);
  const msg = String(err?.message || '').toLowerCase();
  if (msg.includes('api_key_invalid') || msg.includes('api key not valid')) {
    return false;
  }
  return (
    code === 404 ||
    isQuotaExhaustedError(err) ||
    isTransientRetryableError(err) ||
    (code === 400 && (msg.includes('thinking') || msg.includes('model')))
  );
}

function createGeminiClient(
  apiKey: string,
  gatewayBaseUrl: string | undefined,
  timeoutMs: number
): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      ...(gatewayBaseUrl ? { baseUrl: gatewayBaseUrl } : {}),
      headers: {
        'User-Agent': 'aistudio-build',
      },
      timeout: timeoutMs,
    },
  });
}

async function withTimeoutDeadline<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string,
  externalSignal?: AbortSignal
): Promise<T> {
  if (externalSignal?.aborted) {
    const abortErr = new Error('Client request aborted');
    abortErr.name = 'ClientAbortError';
    throw abortErr;
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;

  const racePromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timeout after ${timeoutMs}ms`);
      err.name = 'TimeoutError';
      (err as any).status = 504;
      reject(err);
    }, timeoutMs);

    if (externalSignal) {
      onAbort = () => {
        const abortErr = new Error('Client request aborted');
        abortErr.name = 'ClientAbortError';
        reject(abortErr);
      };
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  });

  try {
    return await Promise.race([promise, racePromise]);
  } finally {
    if (timer) clearTimeout(timer);
    if (externalSignal && onAbort) {
      externalSignal.removeEventListener('abort', onAbort);
    }
  }
}

export type PreparedAiChatResult =
  | { error: { status: number; body: AiChatErrorBody }; ready?: undefined }
  | {
      error?: undefined;
      ready: {
        correlationId: string;
        detectedEnvVar: string;
        isNetlifyRuntime: boolean;
        apiKey: string;
        gatewayBaseUrl: string | undefined;
        trimmedMessage: string;
        systemInstruction: string;
        contents: Array<{ role: string; parts: Array<{ text: string }> }>;
      };
    };

export function prepareAiChatInputs(
  payload: AiChatRequestPayload | null | undefined,
  verifiedUid?: string,
  explicitProcessApiKey?: string
): PreparedAiChatResult {
  const correlationId = makeCorrelationId();
  const body = payload && typeof payload === 'object' ? payload : {};
  const {
    message,
    userName,
    history,
    userContext,
    browserTimeZone,
    interfaceMode,
  } = body;

  const trimmedMessage = typeof message === 'string' ? message.trim() : '';
  if (!trimmedMessage) {
    return {
      error: {
        status: 400,
        body: {
          error: 'Message is required',
          message: 'Please enter a valid non-empty message.',
          errorCategory: 'INVALID_REQUEST',
          correlationId,
        },
      },
    };
  }

  const env = resolveGeminiRuntimeEnv(explicitProcessApiKey);
  if (!env.apiKey || !env.detectedEnvVar) {
    console.error('[CGA AI]', {
      correlationId,
      runtime: env.isNetlifyRuntime ? 'netlify-function' : 'node-server',
      environment: env.environment,
      resolverMethod: env.resolverMethod,
      geminiKeyConfigured: false,
      detectedEnvVar: null,
      status: 503,
      errorCategory: 'MISSING_API_KEY',
    });
    return {
      error: {
        status: 503,
        body: {
          error: 'AI service configuration missing',
          message:
            'GEMINI_API_KEY is not configured in the server runtime environment. Confirm GEMINI_API_KEY includes Functions scope for Production in Netlify, then redeploy.',
          errorCategory: 'MISSING_API_KEY',
          correlationId,
          geminiKeyConfigured: false,
        },
      },
    };
  }

  const incomingCtx =
    userContext && typeof userContext === 'object'
      ? (userContext as Record<string, any>)
      : null;
  const safeUserName = typeof userName === 'string' ? userName.trim() : undefined;

  const safeUserContext = buildSafeUserContext({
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
      incomingCtx?.interfaceMode === 'beta' || interfaceMode === 'beta'
        ? 'beta'
        : 'lite',
    browserTimeZone:
      typeof browserTimeZone === 'string'
        ? browserTimeZone
        : typeof incomingCtx?.browserTimeZone === 'string'
        ? incomingCtx.browserTimeZone
        : undefined,
  });

  const systemInstruction = buildKnowledgeSystemPrompt(safeUserContext);

  const recentHistory = Array.isArray(history)
    ? history
        .slice(-14)
        .filter(
          (item: any) =>
            item &&
            typeof item.text === 'string' &&
            item.text.trim().length > 0 &&
            item.senderType !== 'system'
        )
        .map((item: any) => ({
          role: item.senderType === 'user' || item.role === 'user' ? 'user' : 'model',
          parts: [{ text: item.text.trim() }],
        }))
    : [];

  const contents = [
    ...recentHistory,
    {
      role: 'user',
      parts: [{ text: trimmedMessage }],
    },
  ];

  return {
    ready: {
      correlationId,
      detectedEnvVar: env.detectedEnvVar,
      isNetlifyRuntime: env.isNetlifyRuntime,
      apiKey: env.apiKey,
      gatewayBaseUrl: env.gatewayBaseUrl,
      trimmedMessage,
      systemInstruction,
      contents,
    },
  };
}

export async function processAiChatRequest(
  payload: AiChatRequestPayload | null | undefined,
  verifiedUid?: string,
  explicitProcessApiKey?: string
): Promise<AiChatResult> {
  const prep = prepareAiChatInputs(payload, verifiedUid, explicitProcessApiKey);
  if (prep.error || !prep.ready) {
    return {
      status: prep.error?.status || 400,
      body: prep.error?.body || {
        error: 'Invalid request',
        message: 'Invalid AI request payload.',
        errorCategory: 'INVALID_REQUEST',
      },
    };
  }

  const {
    apiKey,
    gatewayBaseUrl,
    contents,
    systemInstruction,
    trimmedMessage,
    correlationId,
    detectedEnvVar,
    isNetlifyRuntime,
  } = prep.ready;

  const modelsToTry: Array<{
    model: string;
    thinkingLevel?: ThinkingLevel;
    timeoutMs: number;
  }> = [
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: isNetlifyRuntime ? 4500 : 11000,
    },
    {
      model: 'gemini-3.1-flash-lite',
      thinkingLevel: ThinkingLevel.MINIMAL,
      timeoutMs: isNetlifyRuntime ? 4800 : 16000,
    },
  ];

  let modelUsed = modelsToTry[0].model;

  try {
    let response: any;
    let lastError: any;

    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const { model, thinkingLevel, timeoutMs } = modelsToTry[mIdx];
      modelUsed = model;
      let shouldFallbackModel = false;
      const ai = createGeminiClient(apiKey, gatewayBaseUrl, timeoutMs);

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await withTimeoutDeadline(
            ai.models.generateContent({
              model,
              contents,
              config: {
                systemInstruction,
                ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    reply: {
                      type: Type.STRING,
                      description:
                        'Helpful, accurate, concise response grounded strictly in CGA platform facts.',
                    },
                    requestHumanAgent: {
                      type: Type.BOOLEAN,
                      description:
                        'True only if the customer asks or needs to be transferred to a live human support agent/admin.',
                    },
                    topicCategory: {
                      type: Type.STRING,
                      description:
                        'Short topic label such as investment_plans, withdrawals, deposits_payments, bonuses, verification, general, or live_support.',
                    },
                  },
                  required: ['reply', 'requestHumanAgent', 'topicCategory'],
                },
              },
            }),
            timeoutMs,
            `generateContent(${model})`
          );
          lastError = null;
          break;
        } catch (err: any) {
          lastError = err;
          const hasNextModel = mIdx < modelsToTry.length - 1;
          if (hasNextModel && isModelOrConfigFallbackError(err)) {
            shouldFallbackModel = true;
            break;
          }
          if (!hasNextModel && isTransientRetryableError(err) && attempt === 0 && !isNetlifyRuntime) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          throw err;
        }
      }

      if (!lastError || !shouldFallbackModel) {
        break;
      }
    }
    if (lastError) throw lastError;

    const blockReason = (response as any)?.promptFeedback?.blockReason;
    const finishReason = (response as any)?.candidates?.[0]?.finishReason;
    const rawText = extractRawResponseText(response);
    const extracted = extractReplyFromModelOutput(rawText);

    if (!extracted.reply) {
      console.error('[CGA AI]', {
        correlationId,
        runtime: isNetlifyRuntime ? 'netlify-function' : 'node-server',
        geminiKeyConfigured: true,
        detectedEnvVar,
        modelUsed,
        status: 502,
        errorCategory: 'MALFORMED_RESPONSE',
        blockReason,
        finishReason,
      });
      return {
        status: 502,
        body: {
          error: 'Empty AI response',
          errorCategory: 'MALFORMED_RESPONSE',
          correlationId,
          geminiKeyConfigured: true,
          message: blockReason
            ? 'Your question could not be processed automatically. Please rephrase or request a live agent.'
            : 'CGA AI Support did not receive a valid response. Please try again.',
        },
      };
    }

    const explicitHumanIntent = detectHumanAgentIntent(trimmedMessage);
    const requestHumanAgent = Boolean(
      extracted.requestHumanAgent || explicitHumanIntent
    );

    console.info('[CGA AI]', {
      correlationId,
      runtime: isNetlifyRuntime ? 'netlify-function' : 'node-server',
      geminiKeyConfigured: true,
      detectedEnvVar,
      modelUsed,
      status: 200,
    });

    return {
      status: 200,
      body: {
        text: extracted.reply,
        reply: extracted.reply,
        requestHumanAgent,
        topicCategory: extracted.topicCategory || inferTopicCategory(trimmedMessage),
        correlationId,
      },
    };
  } catch (error: any) {
    const cleaned = cleanApiError(error);
    console.error('[CGA AI]', {
      correlationId,
      runtime: isNetlifyRuntime ? 'netlify-function' : 'node-server',
      geminiKeyConfigured: true,
      detectedEnvVar,
      modelUsed,
      status: cleaned.status,
      errorCategory: cleaned.errorCategory,
    });
    return {
      status: cleaned.status,
      body: {
        error: 'AI processing failed',
        message: cleaned.message,
        errorCategory: cleaned.errorCategory,
        correlationId,
        geminiKeyConfigured: true,
      },
    };
  }
}

export async function streamAiChatRequest(
  payload: AiChatRequestPayload | null | undefined,
  verifiedUid: string | undefined,
  handlers: AiStreamHandlers
): Promise<void> {
  const prep = prepareAiChatInputs(payload, verifiedUid);
  if (prep.error || !prep.ready) {
    handlers.onError(
      prep.error?.status || 400,
      prep.error?.body?.message || 'Invalid AI request payload.'
    );
    return;
  }

  const {
    apiKey,
    gatewayBaseUrl,
    contents,
    systemInstruction,
    trimmedMessage,
    correlationId,
    detectedEnvVar,
  } = prep.ready;

  const streamingInstruction =
    `${systemInstruction}\n\n` +
    `RESPONSE STREAMING FORMAT RULE: Output ONLY the helpful customer-facing response in clear, natural plain text with simple line breaks and bullet points (- or •). ` +
    `Do NOT return JSON, code fences, or ### markdown headings.`;

  const modelsToTry: Array<{
    model: string;
    thinkingLevel?: ThinkingLevel;
    firstChunkTimeoutMs: number;
    totalTimeoutMs: number;
  }> = [
    {
      model: 'gemini-4-hydrogen',
      thinkingLevel: ThinkingLevel.LOW,
      firstChunkTimeoutMs: 11000,
      totalTimeoutMs: 24000,
    },
    {
      model: 'gemini-3.1-flash-lite',
      thinkingLevel: ThinkingLevel.MINIMAL,
      firstChunkTimeoutMs: 14000,
      totalTimeoutMs: 24000,
    },
  ];

  let modelUsed = modelsToTry[0].model;

  try {
    let fullText = '';
    let lastError: any;

    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const { model, thinkingLevel, firstChunkTimeoutMs, totalTimeoutMs } = modelsToTry[mIdx];
      modelUsed = model;
      let shouldFallbackModel = false;
      const ai = createGeminiClient(apiKey, gatewayBaseUrl, totalTimeoutMs);

      for (let attempt = 0; attempt < 2; attempt++) {
        if (handlers.signal?.aborted) return;
        try {
          const stream = await withTimeoutDeadline(
            ai.models.generateContentStream({
              model,
              contents,
              config: {
                systemInstruction: streamingInstruction,
                ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
              },
            }),
            firstChunkTimeoutMs,
            `generateContentStream(${model})`,
            handlers.signal
          );

          const iterator = stream[Symbol.asyncIterator]();
          while (true) {
            if (handlers.signal?.aborted) return;
            const nextStep = await withTimeoutDeadline(
              iterator.next(),
              fullText.length === 0 ? firstChunkTimeoutMs : 12000,
              `streamChunk(${model})`,
              handlers.signal
            );
            if (nextStep.done) break;
            const chunk = nextStep.value;
            const piece = typeof chunk?.text === 'string' ? chunk.text : '';
            if (piece) {
              fullText += piece;
              handlers.onDelta(piece);
            }
          }
          lastError = null;
          break;
        } catch (err: any) {
          if (err?.name === 'ClientAbortError' || handlers.signal?.aborted) return;
          lastError = err;
          const hasNextModel = mIdx < modelsToTry.length - 1;
          if (fullText.length === 0 && hasNextModel && isModelOrConfigFallbackError(err)) {
            shouldFallbackModel = true;
            break;
          }
          if (
            fullText.length === 0 &&
            !hasNextModel &&
            isTransientRetryableError(err) &&
            attempt === 0
          ) {
            await new Promise((r) => setTimeout(r, 250));
            continue;
          }
          throw err;
        }
      }

      if (!lastError || !shouldFallbackModel) {
        break;
      }
    }

    if (lastError) throw lastError;
    if (handlers.signal?.aborted) return;

    const trimmedFinal = fullText.trim();
    if (!trimmedFinal) {
      handlers.onError(
        502,
        'CGA AI Support did not receive a valid response. Please try again.'
      );
      return;
    }

    console.info('[CGA AI]', {
      correlationId,
      runtime: 'node-server-stream',
      geminiKeyConfigured: true,
      detectedEnvVar,
      modelUsed,
      status: 200,
    });

    const requestHumanAgent = detectHumanAgentIntent(trimmedMessage);
    handlers.onDone({
      text: trimmedFinal,
      reply: trimmedFinal,
      requestHumanAgent,
      topicCategory: inferTopicCategory(trimmedMessage),
      correlationId,
    });
  } catch (error: any) {
    if (handlers.signal?.aborted) return;
    const cleaned = cleanApiError(error);
    console.error('[CGA AI]', {
      correlationId,
      runtime: 'node-server-stream',
      geminiKeyConfigured: true,
      detectedEnvVar,
      modelUsed,
      status: cleaned.status,
      errorCategory: cleaned.errorCategory,
    });
    handlers.onError(cleaned.status, cleaned.message);
  }
}
