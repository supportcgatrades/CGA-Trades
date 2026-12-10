import admin from 'firebase-admin';
import {
  CIPHER_ADMIN_EMAILS,
  CIPHER_ADMIN_UIDS,
  loadFirebaseRuntimeConfig,
} from '../../src/services/supportClosureCore';

interface NetlifyFunctionEvent {
  path?: string;
  rawUrl?: string;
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
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Mime-Type, X-Advert-Id, X-File-Name',
    Vary: 'Origin',
  };
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h === '0.0.0.0' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a >= 224) return true;
  }
  if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) {
    return true;
  }
  return false;
}

export const handler = async (
  event: NetlifyFunctionEvent
): Promise<NetlifyFunctionResponse> => {
  const headers = buildCorsHeaders(event.headers);
  const method = (event.httpMethod || 'GET').toUpperCase();
  const reqPath = String(event.path || event.rawUrl || '').toLowerCase();

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  if (reqPath.includes('/image/')) {
    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({
        error:
          'Server-disk advert image is unavailable on static/serverless hosting. Re-upload this banner once Firebase Storage is provisioned.',
      }),
    };
  }

  const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: 'Unauthorized: Missing authentication token.' }),
    };
  }

  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: 'Unauthorized: Empty authentication token.' }),
    };
  }

  const cfg = loadFirebaseRuntimeConfig();
  try {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: cfg.projectId });
    }
    const decoded = await admin.auth().verifyIdToken(idToken);
    if (!decoded?.uid) {
      return {
        statusCode: 401,
        headers,
        body: JSON.stringify({ error: 'Unauthorized: Invalid authentication identity.' }),
      };
    }

    const email = String(decoded.email || '').toLowerCase().trim();
    const isCipher = CIPHER_ADMIN_UIDS.has(decoded.uid) || CIPHER_ADMIN_EMAILS.has(email);

    if (reqPath.includes('upload-image')) {
      const storageBucket = `${cfg.projectId}.firebasestorage.app`;
      return {
        statusCode: 503,
        headers,
        body: JSON.stringify({
          error: `Firebase Storage bucket "${storageBucket}" is unavailable from the browser and the Express disk fallback is disabled on serverless hosting. Enable Firebase Storage, deploy storage.rules, and configure Storage CORS for this domain.`,
        }),
      };
    }

    if (reqPath.includes('resolve-image-url') && method === 'POST') {
      if (!isCipher) {
        // Verify active role/assignment via Firestore REST using caller token
        const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/users/${encodeURIComponent(decoded.uid)}`;
        const userRes = await fetch(docUrl, { headers: { Authorization: `Bearer ${idToken}` } }).catch(() => null);
        const userJson: any = userRes && userRes.ok ? await userRes.json().catch(() => null) : null;
        const roleVal = String(userJson?.fields?.role?.stringValue || '').toLowerCase();
        if (roleVal !== 'cipher') {
          const assignUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/admin_assignments/${encodeURIComponent(decoded.uid)}`;
          const assignRes = await fetch(assignUrl, { headers: { Authorization: `Bearer ${idToken}` } }).catch(() => null);
          const assignJson: any = assignRes && assignRes.ok ? await assignRes.json().catch(() => null) : null;
          const statusVal = String(assignJson?.fields?.status?.stringValue || '').toLowerCase();
          if (statusVal !== 'active') {
            return {
              statusCode: 403,
              headers,
              body: JSON.stringify({ error: 'Permission denied.' }),
            };
          }
        }
      }

      const parsedBody = event.body ? JSON.parse(event.body) : {};
      const rawUrl = String(parsedBody?.url || '').trim();
      let parsedUrl: URL;
      try {
        parsedUrl = new URL(rawUrl);
      } catch {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: 'Invalid image URL format.' }),
        };
      }
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: 'Only http(s) URLs are supported.' }),
        };
      }
      if (isPrivateOrLocalHostname(parsedUrl.hostname)) {
        return {
          statusCode: 400,
          headers,
          body: JSON.stringify({ error: 'Private or local network URLs are not allowed.' }),
        };
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      try {
        const response = await fetch(parsedUrl.toString(), {
          method: 'GET',
          redirect: 'follow',
          signal: controller.signal,
          headers: {
            'User-Agent': 'CGATrades-MediaCheck/1.0',
            Accept: 'image/*,text/html;q=0.8',
          },
        });
        clearTimeout(timeout);
        if (!response.ok) {
          return {
            statusCode: 422,
            headers,
            body: JSON.stringify({ error: `Remote host returned status ${response.status}.` }),
          };
        }
        const contentType = String(response.headers.get('content-type') || '').toLowerCase();
        if (contentType.startsWith('image/')) {
          return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ resolvedUrl: response.url || parsedUrl.toString(), contentType }),
          };
        }
        if (contentType.includes('text/html')) {
          const html = (await response.text()).slice(0, 65536);
          const ogMatch =
            html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
            html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
          if (ogMatch?.[1]) {
            const resolved = new URL(ogMatch[1], response.url || parsedUrl.toString()).toString();
            return {
              statusCode: 200,
              headers,
              body: JSON.stringify({ resolvedUrl: resolved, contentType: 'image/resolved' }),
            };
          }
          return {
            statusCode: 422,
            headers,
            body: JSON.stringify({
              error:
                'That link points to a webpage instead of a direct image file. Paste a direct PNG/JPG/WebP image URL or upload the image file.',
            }),
          };
        }
        return {
          statusCode: 422,
          headers,
          body: JSON.stringify({
            error: `URL returned unsupported content type (${contentType || 'unknown'}).`,
          }),
        };
      } catch {
        clearTimeout(timeout);
        return {
          statusCode: 422,
          headers,
          body: JSON.stringify({
            error: 'Could not reach the remote image URL. Check the link or upload the image directly.',
          }),
        };
      }
    }

    return {
      statusCode: 404,
      headers,
      body: JSON.stringify({ error: 'Advert media endpoint not found.' }),
    };
  } catch (err: any) {
    return {
      statusCode: 401,
      headers,
      body: JSON.stringify({ error: err?.message || 'Unauthorized' }),
    };
  }
};
