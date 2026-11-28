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

export interface AiChatSuccessBody {
  text: string;
  reply: string;
  requestHumanAgent: boolean;
  topicCategory: string;
}

export interface AiChatErrorBody {
  error: string;
  message: string;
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

function cleanApiError(error: any): { status: number; message: string } {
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

  const status =
    typeof error?.status === 'number' && error.status >= 400 && error.status < 600
      ? error.status
      : candidate.includes('RESOURCE_EXHAUSTED') || candidate.includes('quota')
      ? 429
      : 500;

  if (status === 429) {
    return {
      status: 429,
      message:
        'CGA AI Support is temporarily at its API quota limit. Please check your Gemini API key quota or request a live customer support agent below.',
    };
  }
  if (status === 401 || status === 403) {
    return {
      status,
      message:
        'Gemini API authorization failed. Please verify GEMINI_API_KEY in your server environment.',
    };
  }

  return {
    status,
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
  const msg = String(err?.message || '');
  const code = Number(err?.status || 0);
  return (
    code === 503 ||
    code === 504 ||
    msg.includes('"code":503') ||
    msg.includes('UNAVAILABLE')
  );
}

export type PreparedAiChatResult =
  | { error: { status: number; body: AiChatErrorBody }; ready?: undefined }
  | {
      error?: undefined;
      ready: {
        apiKey: string;
        trimmedMessage: string;
        systemInstruction: string;
        contents: Array<{ role: string; parts: Array<{ text: string }> }>;
        ai: GoogleGenAI;
      };
    };

export function prepareAiChatInputs(
  payload: AiChatRequestPayload | null | undefined,
  verifiedUid?: string
): PreparedAiChatResult {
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
        },
      },
    };
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      error: {
        status: 503,
        body: {
          error: 'AI service configuration missing',
          message: 'GEMINI_API_KEY is not configured on the server.',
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

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
      timeout: 25000,
    },
  });

  return {
    ready: {
      apiKey,
      trimmedMessage,
      systemInstruction,
      contents,
      ai,
    },
  };
}

export async function processAiChatRequest(
  payload: AiChatRequestPayload | null | undefined,
  verifiedUid?: string
): Promise<AiChatResult> {
  try {
    const prep = prepareAiChatInputs(payload, verifiedUid);
    if (prep.error || !prep.ready) {
      return {
        status: prep.error?.status || 400,
        body: prep.error?.body || {
          error: 'Invalid request',
          message: 'Invalid AI request payload.',
        },
      };
    }

    const { ai, contents, systemInstruction, trimmedMessage } = prep.ready;

    const modelsToTry: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    ];

    let response: any;
    let lastError: any;
    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const { model, thinkingLevel } = modelsToTry[mIdx];
      let modelQuotaHit = false;

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          response = await ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel },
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
          });
          lastError = null;
          break;
        } catch (err: any) {
          lastError = err;
          if (isQuotaExhaustedError(err) && mIdx === 0) {
            modelQuotaHit = true;
            break;
          }
          if (!isTransientRetryableError(err) || attempt === 1) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 400));
        }
      }

      if (!lastError || !modelQuotaHit) {
        break;
      }
    }
    if (lastError) throw lastError;

    const blockReason = (response as any)?.promptFeedback?.blockReason;
    const finishReason = (response as any)?.candidates?.[0]?.finishReason;
    const rawText = extractRawResponseText(response);
    const extracted = extractReplyFromModelOutput(rawText);

    if (!extracted.reply) {
      console.error('Gemini returned empty or unparseable response', {
        blockReason,
        finishReason,
        hasRawText: Boolean(rawText),
      });
      return {
        status: 502,
        body: {
          error: 'Empty AI response',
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

    return {
      status: 200,
      body: {
        text: extracted.reply,
        reply: extracted.reply,
        requestHumanAgent,
        topicCategory: extracted.topicCategory || inferTopicCategory(trimmedMessage),
      },
    };
  } catch (error: any) {
    console.error('AI Chat Core Error:', error);
    const cleaned = cleanApiError(error);
    return {
      status: cleaned.status,
      body: {
        error: 'AI processing failed',
        message: cleaned.message,
      },
    };
  }
}

export async function streamAiChatRequest(
  payload: AiChatRequestPayload | null | undefined,
  verifiedUid: string | undefined,
  handlers: AiStreamHandlers
): Promise<void> {
  try {
    const prep = prepareAiChatInputs(payload, verifiedUid);
    if (prep.error || !prep.ready) {
      handlers.onError(
        prep.error?.status || 400,
        prep.error?.body?.message || 'Invalid AI request payload.'
      );
      return;
    }

    const { ai, contents, systemInstruction, trimmedMessage } = prep.ready;
    const streamingInstruction =
      `${systemInstruction}\n\n` +
      `RESPONSE STREAMING FORMAT RULE: Output ONLY the helpful customer-facing response in clear, natural plain text with simple line breaks and bullet points (- or •). ` +
      `Do NOT return JSON, code fences, or ### markdown headings.`;

    const modelsToTry: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
      { model: 'gemini-3.1-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
    ];

    let fullText = '';
    let lastError: any;

    for (let mIdx = 0; mIdx < modelsToTry.length; mIdx++) {
      const { model, thinkingLevel } = modelsToTry[mIdx];
      let modelQuotaHit = false;

      for (let attempt = 0; attempt < 2; attempt++) {
        if (handlers.signal?.aborted) return;
        try {
          const stream = await ai.models.generateContentStream({
            model,
            contents,
            config: {
              systemInstruction: streamingInstruction,
              thinkingConfig: { thinkingLevel },
            },
          });

          for await (const chunk of stream) {
            if (handlers.signal?.aborted) return;
            const piece = typeof chunk?.text === 'string' ? chunk.text : '';
            if (piece) {
              fullText += piece;
              handlers.onDelta(piece);
            }
          }
          lastError = null;
          break;
        } catch (err: any) {
          lastError = err;
          if (fullText.length === 0 && isQuotaExhaustedError(err) && mIdx === 0) {
            modelQuotaHit = true;
            break;
          }
          if (fullText.length > 0 || !isTransientRetryableError(err) || attempt === 1) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 400));
        }
      }

      if (!lastError || !modelQuotaHit) {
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

    const requestHumanAgent = detectHumanAgentIntent(trimmedMessage);
    handlers.onDone({
      text: trimmedFinal,
      reply: trimmedFinal,
      requestHumanAgent,
      topicCategory: inferTopicCategory(trimmedMessage),
    });
  } catch (error: any) {
    if (handlers.signal?.aborted) return;
    console.error('AI Stream Core Error:', error);
    const cleaned = cleanApiError(error);
    handlers.onError(cleaned.status, cleaned.message);
  }
}
