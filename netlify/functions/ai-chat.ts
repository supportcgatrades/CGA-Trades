import {
  getGeminiHealthStatus,
  processAiChatRequest,
} from '../../src/services/aiChatCore';

interface NetlifyFunctionEvent {
  httpMethod?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
  isBase64Encoded?: boolean;
}

interface NetlifyFunctionResponse {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

function buildCorsHeaders(reqHeaders?: Record<string, string | undefined>): Record<string, string> {
  const origin = reqHeaders?.origin || reqHeaders?.Origin || '*';
  return {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
}

export const handler = async (
  event: NetlifyFunctionEvent
): Promise<NetlifyFunctionResponse> => {
  const headers = buildCorsHeaders(event.headers);
  const method = (event.httpMethod || 'GET').toUpperCase();

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers,
      body: '',
    };
  }

  const runtimeGeminiApiKey =
    typeof process !== 'undefined' && process.env ? process.env.GEMINI_API_KEY : undefined;

  if (method === 'GET') {
    const health = getGeminiHealthStatus('netlify-function', runtimeGeminiApiKey);
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(health),
    };
  }

  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({
        error: 'Method not allowed',
        message: 'Only GET health checks and POST chat requests are supported.',
      }),
    };
  }

  let parsedBody: Record<string, unknown> = {};
  if (event.body) {
    try {
      const rawBody = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body;
      parsedBody = JSON.parse(rawBody || '{}');
    } catch {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'Invalid JSON body',
          message: 'Request payload must be valid JSON.',
          errorCategory: 'INVALID_REQUEST',
        }),
      };
    }
  }

  try {
    const result = await processAiChatRequest(parsedBody, undefined, runtimeGeminiApiKey);
    return {
      statusCode: result.status,
      headers,
      body: JSON.stringify(result.body),
    };
  } catch (err: any) {
    console.error('[CGA AI Netlify Function] Unexpected failure:', err?.message || err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: 'AI processing failed',
        message: 'Unexpected server error while processing your message.',
        errorCategory: 'BACKEND_ERROR',
      }),
    };
  }
};
