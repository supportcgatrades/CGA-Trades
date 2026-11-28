import fs from 'fs';
import path from 'path';

export const ONE_HOUR_MS = 60 * 60 * 1000;

export const CIPHER_ADMIN_UIDS = new Set<string>(['3yV3rfcUzob5v9ltfVcMw0PL6tQ2']);
export const CIPHER_ADMIN_EMAILS = new Set<string>([
  'support@tavariwave.network',
  'contact.cga.usa@gmail.com',
  'tavariwavenetwork@gmail.com',
  'unusualactivitiesteam@gmail.com',
]);

export interface FirebaseRuntimeConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey?: string;
}

export function loadFirebaseRuntimeConfig(): FirebaseRuntimeConfig {
  let projectId = process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
  let firestoreDatabaseId =
    process.env.FIRESTORE_DATABASE_ID || process.env.VITE_FIRESTORE_DATABASE_ID || '(default)';
  let apiKey = process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '';

  const candidates = [
    path.join(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(process.cwd(), '../firebase-applet-config.json'),
  ];

  for (const configPath of candidates) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        if (!projectId && parsed?.projectId) projectId = String(parsed.projectId);
        if (parsed?.firestoreDatabaseId) {
          firestoreDatabaseId = String(parsed.firestoreDatabaseId);
        }
        if (!apiKey && parsed?.apiKey) apiKey = String(parsed.apiKey);
        break;
      }
    } catch {
      // Ignore invalid or inaccessible candidate path
    }
  }

  return {
    projectId: projectId || 'gen-lang-client-0709058371',
    firestoreDatabaseId: firestoreDatabaseId || '(default)',
    apiKey,
  };
}

export function isKnownCipherIdentity(uid?: string | null, email?: string | null): boolean {
  const cleanUid = (uid || '').trim();
  const cleanEmail = (email || '').trim().toLowerCase();
  if (cleanUid && CIPHER_ADMIN_UIDS.has(cleanUid)) return true;
  if (cleanEmail && CIPHER_ADMIN_EMAILS.has(cleanEmail)) return true;
  return false;
}

function readFirestoreInt(field: any): number {
  if (!field || typeof field !== 'object') return 0;
  if (field.integerValue !== undefined) {
    const n = Number(field.integerValue);
    return Number.isFinite(n) ? n : 0;
  }
  if (field.doubleValue !== undefined) {
    const n = Number(field.doubleValue);
    return Number.isFinite(n) ? Math.floor(n) : 0;
  }
  if (typeof field.timestampValue === 'string') {
    const ms = Date.parse(field.timestampValue);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function readFirestoreString(field: any): string {
  if (!field || typeof field !== 'object') return '';
  return typeof field.stringValue === 'string' ? field.stringValue : '';
}

export function evaluateTicketClosureEligibility(
  ticket: {
    status?: unknown;
    resolvedAtMs?: unknown;
    resolvedAt?: unknown;
    closeAfterMs?: unknown;
  },
  nowMs: number = Date.now()
): { shouldClose: boolean; resolvedAtMs: number; closeAfterMs: number } {
  const status = String(ticket.status || '').trim().toLowerCase();
  if (status !== 'resolved') {
    return { shouldClose: false, resolvedAtMs: 0, closeAfterMs: 0 };
  }

  const rawResolvedAtMs = Number(ticket.resolvedAtMs || 0);
  let resolvedAtMs = Number.isFinite(rawResolvedAtMs) && rawResolvedAtMs > 0 ? rawResolvedAtMs : 0;
  if (!resolvedAtMs && ticket.resolvedAt) {
    if (typeof (ticket.resolvedAt as any)?.toMillis === 'function') {
      resolvedAtMs = (ticket.resolvedAt as any).toMillis();
    } else if (typeof (ticket.resolvedAt as any)?.seconds === 'number') {
      resolvedAtMs = (ticket.resolvedAt as any).seconds * 1000;
    } else if (typeof ticket.resolvedAt === 'string') {
      const parsed = Date.parse(ticket.resolvedAt);
      if (Number.isFinite(parsed)) resolvedAtMs = parsed;
    }
  }

  if (resolvedAtMs <= 0) {
    // Strictly require completion timestamp; never fall back to ticket creation time.
    return { shouldClose: false, resolvedAtMs: 0, closeAfterMs: 0 };
  }

  const rawCloseAfterMs = Number(ticket.closeAfterMs || 0);
  const closeAfterMs =
    Number.isFinite(rawCloseAfterMs) && rawCloseAfterMs >= resolvedAtMs + ONE_HOUR_MS
      ? rawCloseAfterMs
      : resolvedAtMs + ONE_HOUR_MS;

  return {
    shouldClose: nowMs >= closeAfterMs,
    resolvedAtMs,
    closeAfterMs,
  };
}

export interface ReconcileClosuresResult {
  checkedCount: number;
  closedTicketIds: string[];
  skippedCount: number;
}

export async function reconcileResolvedSupportTicketsWithToken(params: {
  idToken: string;
  uid: string;
  email?: string;
}): Promise<ReconcileClosuresResult> {
  const { idToken, uid, email } = params;
  const config = loadFirebaseRuntimeConfig();
  const baseDocRoot = `projects/${config.projectId}/databases/${config.firestoreDatabaseId}/documents`;
  const runQueryUrl = `https://firestore.googleapis.com/v1/${baseDocRoot}:runQuery${
    config.apiKey ? `?key=${encodeURIComponent(config.apiKey)}` : ''
  }`;

  let callerIsCipher = isKnownCipherIdentity(uid, email);

  if (!callerIsCipher && uid) {
    try {
      const userDocUrl = `https://firestore.googleapis.com/v1/${baseDocRoot}/users/${encodeURIComponent(
        uid
      )}${config.apiKey ? `?key=${encodeURIComponent(config.apiKey)}` : ''}`;
      const userRes = await fetch(userDocUrl, {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (userRes.ok) {
        const userJson: any = await userRes.json();
        if (readFirestoreString(userJson?.fields?.role) === 'cipher') {
          callerIsCipher = true;
        }
      }
    } catch {
      // Ignore profile lookup error; fall back to owner-scoped query
    }
  }

  const structuredQuery = callerIsCipher
    ? {
        from: [{ collectionId: 'support_tickets' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'EQUAL',
            value: { stringValue: 'resolved' },
          },
        },
        limit: 200,
      }
    : {
        from: [{ collectionId: 'support_tickets' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'userId' },
            op: 'EQUAL',
            value: { stringValue: uid },
          },
        },
        limit: 100,
      };

  const queryRes = await fetch(runQueryUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ structuredQuery }),
  });

  if (!queryRes.ok) {
    const errText = await queryRes.text().catch(() => '');
    throw new Error(`Support reconciliation query failed (${queryRes.status}): ${errText}`);
  }

  const rows: any[] = await queryRes.json().catch(() => []);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let checkedCount = 0;
  let skippedCount = 0;
  const closedTicketIds: string[] = [];

  for (const row of rows) {
    const docObj = row?.document;
    if (!docObj?.name || !docObj?.fields) continue;
    checkedCount += 1;

    const fields = docObj.fields;
    const status = readFirestoreString(fields.status);
    const resolvedAtMs =
      readFirestoreInt(fields.resolvedAtMs) || readFirestoreInt(fields.resolvedAt);
    const closeAfterMs = readFirestoreInt(fields.closeAfterMs);

    const check = evaluateTicketClosureEligibility(
      {
        status,
        resolvedAtMs,
        closeAfterMs,
      },
      nowMs
    );

    if (!check.shouldClose) {
      skippedCount += 1;
      continue;
    }

    const docNameParts = String(docObj.name).split('/');
    const ticketId = docNameParts[docNameParts.length - 1];
    if (!ticketId) continue;

    const patchUrl =
      `https://firestore.googleapis.com/v1/${docObj.name}` +
      `?updateMask.fieldPaths=status` +
      `&updateMask.fieldPaths=autoClosedAt` +
      `&updateMask.fieldPaths=autoClosedAtMs` +
      `&updateMask.fieldPaths=updated_at` +
      (config.apiKey ? `&key=${encodeURIComponent(config.apiKey)}` : '');

    const patchRes = await fetch(patchUrl, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        fields: {
          status: { stringValue: 'closed' },
          autoClosedAt: { timestampValue: nowIso },
          autoClosedAtMs: { integerValue: String(nowMs) },
          updated_at: { timestampValue: nowIso },
        },
      }),
    });

    if (patchRes.ok) {
      closedTicketIds.push(ticketId);
    } else {
      skippedCount += 1;
    }
  }

  return {
    checkedCount,
    closedTicketIds,
    skippedCount,
  };
}

export async function reconcileResolvedSupportTicketsViaAdminDb(
  adminDb: any
): Promise<ReconcileClosuresResult> {
  if (!adminDb) {
    return { checkedCount: 0, closedTicketIds: [], skippedCount: 0 };
  }

  const snap = await adminDb
    .collection('support_tickets')
    .where('status', '==', 'resolved')
    .limit(200)
    .get();

  const nowMs = Date.now();
  const closedTicketIds: string[] = [];
  let checkedCount = 0;
  let skippedCount = 0;

  for (const docSnap of snap.docs) {
    checkedCount += 1;
    const data = docSnap.data() || {};
    const check = evaluateTicketClosureEligibility(data, nowMs);
    if (!check.shouldClose) {
      skippedCount += 1;
      continue;
    }

    await docSnap.ref.update({
      status: 'closed',
      autoClosedAt: new Date(nowMs),
      autoClosedAtMs: nowMs,
      updated_at: new Date(nowMs),
    });
    closedTicketIds.push(docSnap.id);
  }

  return { checkedCount, closedTicketIds, skippedCount };
}
