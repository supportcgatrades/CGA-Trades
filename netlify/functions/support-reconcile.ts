import admin from 'firebase-admin';
import {
  loadFirebaseRuntimeConfig,
  reconcileResolvedSupportTicketsWithToken,
} from '../../src/services/supportClosureCore';

interface NetlifyFunctionEvent {
  httpMethod?: string;
  headers?: Record<string, string | undefined>;
  body?: string | null;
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
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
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
    return { statusCode: 204, headers, body: '' };
  }

  if (method !== 'POST') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: 'Unauthorized: Missing Bearer token' }),
    };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: 'Unauthorized: Empty Bearer token' }),
    };
  }

  try {
    const cfg = loadFirebaseRuntimeConfig();
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: cfg.projectId });
    }
    const decoded = await admin.auth().verifyIdToken(idToken);
    const uid = decoded?.uid || '';
    if (!uid) {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({ error: 'Unauthorized: Invalid token identity' }),
      };
    }

    const result = await reconcileResolvedSupportTicketsWithToken({
      idToken,
      uid,
      email: decoded.email || undefined,
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, ...result }),
    };
  } catch (err: any) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({
        error: 'Support closure reconciliation failed',
        message: err?.message || 'Unable to verify token or reconcile tickets',
      }),
    };
  }
};
