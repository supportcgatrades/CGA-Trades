import fs from 'fs';
import path from 'path';

export const ONE_HOUR_MS = 60 * 60 * 1000;
export const INACTIVITY_SEQUENCE_VERSION = 2;
export const DEFAULT_INACTIVITY_REMINDER_MINUTES = 5;
export const DEFAULT_INACTIVITY_CLOSE_AFTER_REMINDER_MINUTES = 10;
export const DEFAULT_INACTIVITY_TIMEOUT_MINUTES =
  DEFAULT_INACTIVITY_REMINDER_MINUTES + DEFAULT_INACTIVITY_CLOSE_AFTER_REMINDER_MINUTES;
export const DEFAULT_WARNING_LEAD_MINUTES = DEFAULT_INACTIVITY_CLOSE_AFTER_REMINDER_MINUTES;

export const INACTIVITY_WARNING_MESSAGE =
  'Are you still there? If you are still there, respond. Otherwise I will close this conversation.';

export const INACTIVITY_CLOSE_MESSAGE =
  'It seems you are not available. I am now closing the chat.';

export const INACTIVITY_ARCHIVE_MESSAGE = INACTIVITY_CLOSE_MESSAGE;

export const POST_RESOLUTION_ARCHIVE_MESSAGE =
  'Thank you for contacting CGA Trades Support. Your conversation has been resolved. We appreciate your time.';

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

export interface SupportInactivityConfig {
  enabled: boolean;
  sequenceVersion: number;
  reminderMinutes: number;
  closeAfterReminderMinutes: number;
  inactivityTimeoutMinutes: number;
  warningLeadMinutes: number;
}

export function normalizeInactivityConfig(
  raw?: Partial<SupportInactivityConfig> | null
): SupportInactivityConfig {
  const version = Number((raw as any)?.sequenceVersion || 0);
  const hasV2 = Number.isFinite(version) && version >= INACTIVITY_SEQUENCE_VERSION;

  const rawReminder = hasV2 ? Number((raw as any)?.reminderMinutes) : NaN;
  const reminderMinutes =
    Number.isFinite(rawReminder) && rawReminder >= 1 && rawReminder <= 120
      ? Math.round(rawReminder)
      : DEFAULT_INACTIVITY_REMINDER_MINUTES;

  const rawCloseAfter = hasV2 ? Number((raw as any)?.closeAfterReminderMinutes) : NaN;
  const closeAfterReminderMinutes =
    Number.isFinite(rawCloseAfter) && rawCloseAfter >= 1 && rawCloseAfter <= 120
      ? Math.round(rawCloseAfter)
      : DEFAULT_INACTIVITY_CLOSE_AFTER_REMINDER_MINUTES;

  const rawEnabled =
    raw?.enabled !== undefined ? raw.enabled : (raw as any)?.autoArchiveEnabled;

  return {
    enabled: rawEnabled !== false,
    sequenceVersion: INACTIVITY_SEQUENCE_VERSION,
    reminderMinutes,
    closeAfterReminderMinutes,
    inactivityTimeoutMinutes: reminderMinutes + closeAfterReminderMinutes,
    warningLeadMinutes: closeAfterReminderMinutes,
  };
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

function readFirestoreBool(field: any): boolean {
  if (!field || typeof field !== 'object') return false;
  return field.booleanValue === true;
}

function readFirestoreString(field: any): string {
  if (!field || typeof field !== 'object') return '';
  return typeof field.stringValue === 'string' ? field.stringValue : '';
}

function parseTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof (value as any)?.toMillis === 'function') {
    return (value as any).toMillis();
  }
  if (typeof (value as any)?.seconds === 'number') {
    return (value as any).seconds * 1000;
  }
  return 0;
}

export function evaluateTicketClosureEligibility(
  ticket: {
    status?: unknown;
    isDeleted?: unknown;
    resolvedAtMs?: unknown;
    resolvedAt?: unknown;
    closeAfterMs?: unknown;
    isArchived?: unknown;
    awaitingPaymentVerification?: unknown;
    bankTransferRequest?: unknown;
    bankDetailsProvidedAtMs?: unknown;
  },
  nowMs: number = Date.now()
): { shouldClose: boolean; resolvedAtMs: number; closeAfterMs: number } {
  const status = String(ticket.status || '').trim().toLowerCase();
  if (status === 'deleted' || ticket.isDeleted === true) {
    return { shouldClose: false, resolvedAtMs: 0, closeAfterMs: 0 };
  }
  if (status !== 'resolved' || ticket.isArchived === true) {
    return { shouldClose: false, resolvedAtMs: 0, closeAfterMs: 0 };
  }

  // Exempt if awaiting payment verification or bank details
  if (ticket.awaitingPaymentVerification === true) {
    return { shouldClose: false, resolvedAtMs: 0, closeAfterMs: 0 };
  }
  if (ticket.bankTransferRequest === true && !(Number(ticket.bankDetailsProvidedAtMs || 0) > 0)) {
    return { shouldClose: false, resolvedAtMs: 0, closeAfterMs: 0 };
  }

  const rawResolvedAtMs = Number(ticket.resolvedAtMs || 0);
  let resolvedAtMs = Number.isFinite(rawResolvedAtMs) && rawResolvedAtMs > 0 ? rawResolvedAtMs : 0;
  if (!resolvedAtMs && ticket.resolvedAt) {
    resolvedAtMs = parseTimestampMs(ticket.resolvedAt);
  }

  if (resolvedAtMs <= 0) {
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

export interface InactivityEvaluationResult {
  action: 'none' | 'send_warning' | 'close';
  reason: string;
  anchorMs: number;
  warningThresholdMs: number;
  closeThresholdMs: number;
}

export function evaluateInactivityTimeoutEligibility(
  ticket: {
    status?: unknown;
    isArchived?: unknown;
    isDeleted?: unknown;
    bankTransferRequest?: unknown;
    bankDetailsProvidedAtMs?: unknown;
    awaitingPaymentVerification?: unknown;
    resolutionPromptPending?: unknown;
    lastSenderType?: unknown;
    lastAgentActivityAtMs?: unknown;
    lastCustomerActivityAtMs?: unknown;
    updatedAtMs?: unknown;
    createdAtMs?: unknown;
    updated_at?: unknown;
    created_at?: unknown;
    inactivityWarningSentAtMs?: unknown;
    inactivityWarningSentForActivityMs?: unknown;
  },
  rawConfig?: Partial<SupportInactivityConfig> | null,
  nowMs: number = Date.now()
): InactivityEvaluationResult {
  const cfg = normalizeInactivityConfig(rawConfig);
  if (!cfg.enabled) {
    return { action: 'none', reason: 'inactivity_disabled', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }

  const status = String(ticket.status || '').trim().toLowerCase();
  if (status === 'deleted' || ticket.isDeleted === true) {
    return { action: 'none', reason: 'ticket_deleted', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }
  if (ticket.isArchived === true || ['archived', 'closed', 'pending', 'queued', 'resolved'].includes(status)) {
    return { action: 'none', reason: `status_exempt_${status || 'archived'}`, anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }

  if (ticket.resolutionPromptPending === true) {
    return { action: 'none', reason: 'resolution_prompt_pending', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }

  // Exempt conversations awaiting bank details or payment verification
  if (ticket.bankTransferRequest === true && !(Number(ticket.bankDetailsProvidedAtMs || 0) > 0)) {
    return { action: 'none', reason: 'awaiting_bank_details', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }
  if (ticket.awaitingPaymentVerification === true) {
    return { action: 'none', reason: 'awaiting_payment_verification', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }

  // Exempt conversations awaiting admin action (last message came from customer)
  const lastSenderType = String(ticket.lastSenderType || '').trim().toLowerCase();
  if (lastSenderType === 'user') {
    return { action: 'none', reason: 'awaiting_admin_action', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }

  const anchorMs =
    Number(ticket.lastAgentActivityAtMs || 0) ||
    Number(ticket.updatedAtMs || 0) ||
    parseTimestampMs(ticket.updated_at) ||
    Number(ticket.createdAtMs || 0) ||
    parseTimestampMs(ticket.created_at);

  if (!Number.isFinite(anchorMs) || anchorMs <= 0) {
    return { action: 'none', reason: 'no_agent_activity_timestamp', anchorMs: 0, warningThresholdMs: 0, closeThresholdMs: 0 };
  }

  const reminderMs = cfg.reminderMinutes * 60_000;
  const closeAfterReminderMs = cfg.closeAfterReminderMinutes * 60_000;
  const warningThresholdMs = anchorMs + reminderMs;

  const warnedForMs = Number(ticket.inactivityWarningSentForActivityMs || 0);
  const warnedAtMs = Number(ticket.inactivityWarningSentAtMs || 0);

  // Stage 2: Reminder was already sent for this agent reply cycle -> check 10-minute post-reminder closure
  if (warnedForMs === anchorMs && warnedAtMs > 0) {
    const closeThresholdMs = warnedAtMs + closeAfterReminderMs;
    if (lastSenderType !== 'system' && lastSenderType !== 'admin') {
      return {
        action: 'none',
        reason: 'not_waiting_on_customer_after_warning',
        anchorMs,
        warningThresholdMs,
        closeThresholdMs,
      };
    }
    if (nowMs >= closeThresholdMs) {
      return {
        action: 'close',
        reason: 'inactivity_timeout_expired',
        anchorMs,
        warningThresholdMs,
        closeThresholdMs,
      };
    }
    return {
      action: 'none',
      reason: 'inactivity_grace_period',
      anchorMs,
      warningThresholdMs,
      closeThresholdMs,
    };
  }

  // Stage 1: Only initiate inactivity reminder after an admin/agent reply (not pure AI/system chatter)
  if (lastSenderType !== 'admin') {
    return {
      action: 'none',
      reason: 'not_waiting_after_agent_reply',
      anchorMs: 0,
      warningThresholdMs: 0,
      closeThresholdMs: 0,
    };
  }

  const projectedCloseThresholdMs = warningThresholdMs + closeAfterReminderMs;
  if (nowMs < warningThresholdMs) {
    return {
      action: 'none',
      reason: 'customer_still_active',
      anchorMs,
      warningThresholdMs,
      closeThresholdMs: projectedCloseThresholdMs,
    };
  }

  return {
    action: 'send_warning',
    reason: 'inactivity_warning_due',
    anchorMs,
    warningThresholdMs,
    closeThresholdMs: nowMs + closeAfterReminderMs,
  };
}

export interface ReconcileClosuresResult {
  checkedCount: number;
  closedTicketIds: string[];
  archivedTicketIds: string[];
  warnedTicketIds: string[];
  skippedCount: number;
  inactivityTimeoutMinutes: number;
}

async function fetchInactivityConfigWithToken(
  baseDocRoot: string,
  idToken: string,
  apiKey?: string
): Promise<SupportInactivityConfig> {
  try {
    const url = `https://firestore.googleapis.com/v1/${baseDocRoot}/settings/support_inactivity_config${
      apiKey ? `?key=${encodeURIComponent(apiKey)}` : ''
    }`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return normalizeInactivityConfig(null);
    const json: any = await res.json();
    const fields = json?.fields || {};
    const enabledField = fields.enabled ?? fields.autoArchiveEnabled;
    return normalizeInactivityConfig({
      enabled: enabledField ? enabledField.booleanValue !== false : true,
      sequenceVersion: readFirestoreInt(fields.sequenceVersion),
      reminderMinutes: readFirestoreInt(fields.reminderMinutes) || undefined,
      closeAfterReminderMinutes: readFirestoreInt(fields.closeAfterReminderMinutes) || undefined,
    });
  } catch {
    return normalizeInactivityConfig(null);
  }
}

async function writeSystemMessageWithToken(params: {
  baseDocRoot: string;
  ticketId: string;
  msgId: string;
  text: string;
  senderName: string;
  nowMs: number;
  nowIso: string;
  idToken: string;
  apiKey?: string;
  metadata?: Record<string, string>;
  createOnly?: boolean;
}): Promise<{ ok: boolean; alreadyExists?: boolean }> {
  const { baseDocRoot, ticketId, msgId, text, senderName, nowMs, nowIso, idToken, apiKey, metadata, createOnly } = params;
  const queryParts: string[] = [];
  if (createOnly) queryParts.push('currentDocument.exists=false');
  if (apiKey) queryParts.push(`key=${encodeURIComponent(apiKey)}`);
  const querySuffix = queryParts.length > 0 ? `?${queryParts.join('&')}` : '';

  const docUrl = `https://firestore.googleapis.com/v1/${baseDocRoot}/support_tickets/${encodeURIComponent(
    ticketId
  )}/messages/${encodeURIComponent(msgId)}${querySuffix}`;

  const fields: Record<string, any> = {
    ticketId: { stringValue: ticketId },
    senderType: { stringValue: 'system' },
    senderName: { stringValue: senderName },
    messageType: { stringValue: 'text' },
    text: { stringValue: text },
    clientTimestamp: { integerValue: String(nowMs) },
    created_at: { timestampValue: nowIso },
  };
  if (metadata && Object.keys(metadata).length > 0) {
    const mapFields: Record<string, any> = {};
    for (const [k, v] of Object.entries(metadata)) {
      mapFields[k] = { stringValue: String(v) };
    }
    fields.metadata = { mapValue: { fields: mapFields } };
  }

  const res = await fetch(docUrl, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ fields }),
  });

  if (res.status === 409) {
    return { ok: false, alreadyExists: true };
  }
  return { ok: res.ok };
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

  const inactivityConfig = await fetchInactivityConfigWithToken(baseDocRoot, idToken, config.apiKey);

  // Security note: Only authorized Cipher admins may transition tickets to closed/archived via REST token.
  const structuredQuery = callerIsCipher
    ? {
        from: [{ collectionId: 'support_tickets' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'status' },
            op: 'IN',
            value: {
              arrayValue: {
                values: [
                  { stringValue: 'open' },
                  { stringValue: 'assigned' },
                  { stringValue: 'reopened' },
                  { stringValue: 'in-progress' },
                  { stringValue: 'resolved' },
                ],
              },
            },
          },
        },
        limit: 250,
      }
    : {
        from: [{ collectionId: 'support_tickets' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'userId' },
                  op: 'EQUAL',
                  value: { stringValue: uid },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'IN',
                  value: {
                    arrayValue: {
                      values: [
                        { stringValue: 'open' },
                        { stringValue: 'assigned' },
                        { stringValue: 'reopened' },
                        { stringValue: 'in-progress' },
                        { stringValue: 'resolved' },
                      ],
                    },
                  },
                },
              },
            ],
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
  const archivedTicketIds: string[] = [];
  const warnedTicketIds: string[] = [];

  for (const row of rows) {
    const docObj = row?.document;
    if (!docObj?.name || !docObj?.fields) continue;
    checkedCount += 1;

    const fields = docObj.fields;
    const status = readFirestoreString(fields.status);
    const isArchived = readFirestoreBool(fields.isArchived);
    const isDeleted = readFirestoreBool(fields.isDeleted);
    const docNameParts = String(docObj.name).split('/');
    const ticketId = docNameParts[docNameParts.length - 1];
    if (!ticketId || !callerIsCipher || status.toLowerCase() === 'deleted' || isDeleted) {
      skippedCount += 1;
      continue;
    }

    const resolvedAtMs =
      readFirestoreInt(fields.resolvedAtMs) || readFirestoreInt(fields.resolvedAt);
    const closeAfterMs = readFirestoreInt(fields.closeAfterMs);
    const awaitingPaymentVerification = readFirestoreBool(fields.awaitingPaymentVerification);
    const bankTransferRequest = readFirestoreBool(fields.bankTransferRequest);
    const bankDetailsProvidedAtMs = readFirestoreInt(fields.bankDetailsProvidedAtMs);

    // 1. Check post-resolution 1-hour expiry -> move to admin-only archive
    const closureCheck = evaluateTicketClosureEligibility(
      {
        status,
        isArchived,
        isDeleted,
        resolvedAtMs,
        closeAfterMs,
        awaitingPaymentVerification,
        bankTransferRequest,
        bankDetailsProvidedAtMs,
      },
      nowMs
    );

    if (closureCheck.shouldClose) {
      const patchUrl =
        `https://firestore.googleapis.com/v1/${docObj.name}` +
        `?updateMask.fieldPaths=status` +
        `&updateMask.fieldPaths=isArchived` +
        `&updateMask.fieldPaths=resolutionPromptPending` +
        `&updateMask.fieldPaths=resolutionReason` +
        `&updateMask.fieldPaths=archivedAt` +
        `&updateMask.fieldPaths=archivedAtMs` +
        `&updateMask.fieldPaths=archivedByRole` +
        `&updateMask.fieldPaths=archivedByName` +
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
            status: { stringValue: 'archived' },
            isArchived: { booleanValue: true },
            resolutionPromptPending: { booleanValue: false },
            resolutionReason: { stringValue: 'post_resolution_timeout' },
            archivedAt: { timestampValue: nowIso },
            archivedAtMs: { integerValue: String(nowMs) },
            archivedByRole: { stringValue: 'system' },
            archivedByName: { stringValue: 'Post-Resolution Policy' },
            autoClosedAt: { timestampValue: nowIso },
            autoClosedAtMs: { integerValue: String(nowMs) },
            updated_at: { timestampValue: nowIso },
          },
        }),
      });

      if (patchRes.ok) {
        await writeSystemMessageWithToken({
          baseDocRoot,
          ticketId,
          msgId: `archive_post_res_${nowMs}`,
          text: POST_RESOLUTION_ARCHIVE_MESSAGE,
          senderName: 'CGA Support Desk',
          nowMs,
          nowIso,
          idToken,
          apiKey: config.apiKey,
          metadata: { action: 'post_resolution_archived' },
          createOnly: true,
        }).catch(() => {});
        closedTicketIds.push(ticketId);
        archivedTicketIds.push(ticketId);
      } else {
        skippedCount += 1;
      }
      continue;
    }

    // 2. Check customer inactivity lifecycle (5m reminder -> +10m closure)
    const inactivityCheck = evaluateInactivityTimeoutEligibility(
      {
        status,
        isArchived,
        isDeleted,
        bankTransferRequest,
        bankDetailsProvidedAtMs,
        awaitingPaymentVerification,
        resolutionPromptPending: readFirestoreBool(fields.resolutionPromptPending),
        lastSenderType: readFirestoreString(fields.lastSenderType),
        lastAgentActivityAtMs: readFirestoreInt(fields.lastAgentActivityAtMs),
        lastCustomerActivityAtMs: readFirestoreInt(fields.lastCustomerActivityAtMs),
        updatedAtMs: readFirestoreInt(fields.updated_at),
        createdAtMs: readFirestoreInt(fields.created_at),
        inactivityWarningSentAtMs: readFirestoreInt(fields.inactivityWarningSentAtMs),
        inactivityWarningSentForActivityMs: readFirestoreInt(fields.inactivityWarningSentForActivityMs),
      },
      inactivityConfig,
      nowMs
    );

    if (inactivityCheck.action === 'send_warning') {
      const msgRes = await writeSystemMessageWithToken({
        baseDocRoot,
        ticketId,
        msgId: `inactivity_warn_${inactivityCheck.anchorMs}`,
        text: INACTIVITY_WARNING_MESSAGE,
        senderName: 'CGA Support Desk',
        nowMs,
        nowIso,
        idToken,
        apiKey: config.apiKey,
        metadata: { action: 'inactivity_warning' },
        createOnly: true,
      });

      if (msgRes.ok || msgRes.alreadyExists) {
        const patchUrl =
          `https://firestore.googleapis.com/v1/${docObj.name}` +
          `?updateMask.fieldPaths=lastAgentActivityAtMs` +
          `&updateMask.fieldPaths=inactivityWarningSentAtMs` +
          `&updateMask.fieldPaths=inactivityWarningSentForActivityMs` +
          `&updateMask.fieldPaths=lastSenderType` +
          `&updateMask.fieldPaths=lastMessage` +
          `&updateMask.fieldPaths=unreadForUser` +
          `&updateMask.fieldPaths=updated_at` +
          (config.apiKey ? `&key=${encodeURIComponent(config.apiKey)}` : '');

        await fetch(patchUrl, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            fields: {
              lastAgentActivityAtMs: { integerValue: String(inactivityCheck.anchorMs) },
              inactivityWarningSentAtMs: { integerValue: String(nowMs) },
              inactivityWarningSentForActivityMs: { integerValue: String(inactivityCheck.anchorMs) },
              lastSenderType: { stringValue: 'system' },
              lastMessage: { stringValue: INACTIVITY_WARNING_MESSAGE },
              unreadForUser: { booleanValue: true },
              updated_at: { timestampValue: nowIso },
            },
          }),
        });
        if (msgRes.ok) warnedTicketIds.push(ticketId);
      } else {
        skippedCount += 1;
      }
      continue;
    }

    if (inactivityCheck.action === 'close') {
      const msgRes = await writeSystemMessageWithToken({
        baseDocRoot,
        ticketId,
        msgId: `inactivity_closed_${inactivityCheck.anchorMs}`,
        text: INACTIVITY_CLOSE_MESSAGE,
        senderName: 'CGA Support Desk',
        nowMs,
        nowIso,
        idToken,
        apiKey: config.apiKey,
        metadata: { action: 'inactivity_closed' },
        createOnly: true,
      }).catch(() => ({ ok: false }));

      const patchUrl =
        `https://firestore.googleapis.com/v1/${docObj.name}` +
        `?updateMask.fieldPaths=status` +
        `&updateMask.fieldPaths=isArchived` +
        `&updateMask.fieldPaths=resolutionPromptPending` +
        `&updateMask.fieldPaths=resolutionReason` +
        `&updateMask.fieldPaths=closedAt` +
        `&updateMask.fieldPaths=closedAtMs` +
        `&updateMask.fieldPaths=resolvedAt` +
        `&updateMask.fieldPaths=resolvedAtMs` +
        `&updateMask.fieldPaths=resolvedByRole` +
        `&updateMask.fieldPaths=resolvedByName` +
        `&updateMask.fieldPaths=autoClosedAt` +
        `&updateMask.fieldPaths=autoClosedAtMs` +
        `&updateMask.fieldPaths=lastSenderType` +
        `&updateMask.fieldPaths=lastMessage` +
        `&updateMask.fieldPaths=unreadForUser` +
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
            isArchived: { booleanValue: false },
            resolutionPromptPending: { booleanValue: false },
            resolutionReason: { stringValue: 'inactivity_timeout' },
            closedAt: { timestampValue: nowIso },
            closedAtMs: { integerValue: String(nowMs) },
            resolvedAt: { timestampValue: nowIso },
            resolvedAtMs: { integerValue: String(nowMs) },
            resolvedByRole: { stringValue: 'system' },
            resolvedByName: { stringValue: 'Inactivity Policy' },
            autoClosedAt: { timestampValue: nowIso },
            autoClosedAtMs: { integerValue: String(nowMs) },
            lastSenderType: { stringValue: 'system' },
            lastMessage: { stringValue: INACTIVITY_CLOSE_MESSAGE },
            unreadForUser: { booleanValue: true },
            updated_at: { timestampValue: nowIso },
          },
        }),
      });

      if (patchRes.ok || msgRes.ok) {
        closedTicketIds.push(ticketId);
      } else {
        skippedCount += 1;
      }
      continue;
    }

    skippedCount += 1;
  }

  return {
    checkedCount,
    closedTicketIds,
    archivedTicketIds,
    warnedTicketIds,
    skippedCount,
    inactivityTimeoutMinutes: inactivityConfig.inactivityTimeoutMinutes,
  };
}

export async function reconcileResolvedSupportTicketsViaAdminDb(
  adminDb: any
): Promise<ReconcileClosuresResult> {
  if (!adminDb) {
    return {
      checkedCount: 0,
      closedTicketIds: [],
      archivedTicketIds: [],
      warnedTicketIds: [],
      skippedCount: 0,
      inactivityTimeoutMinutes: DEFAULT_INACTIVITY_TIMEOUT_MINUTES,
    };
  }

  let inactivityConfig = normalizeInactivityConfig(null);
  try {
    const cfgSnap = await adminDb.collection('settings').doc('support_inactivity_config').get();
    if (cfgSnap.exists) {
      inactivityConfig = normalizeInactivityConfig(cfgSnap.data() || {});
    }
  } catch {
    // Fallback to default 5m reminder + 10m close sequence
  }

  const snap = await adminDb
    .collection('support_tickets')
    .where('status', 'in', ['open', 'assigned', 'reopened', 'in-progress', 'resolved'])
    .limit(250)
    .get();

  const nowMs = Date.now();
  const nowDate = new Date(nowMs);
  const closedTicketIds: string[] = [];
  const archivedTicketIds: string[] = [];
  const warnedTicketIds: string[] = [];
  let checkedCount = 0;
  let skippedCount = 0;

  for (const docSnap of snap.docs) {
    checkedCount += 1;
    const data = docSnap.data() || {};
    if (String(data.status || '').toLowerCase() === 'deleted' || data.isDeleted === true) {
      skippedCount += 1;
      continue;
    }

    const closureCheck = evaluateTicketClosureEligibility(data, nowMs);
    if (closureCheck.shouldClose) {
      await docSnap.ref.update({
        status: 'archived',
        isArchived: true,
        resolutionPromptPending: false,
        resolutionReason: 'post_resolution_timeout',
        archivedAt: nowDate,
        archivedAtMs: nowMs,
        archivedByRole: 'system',
        archivedByName: 'Post-Resolution Policy',
        autoClosedAt: nowDate,
        autoClosedAtMs: nowMs,
        updated_at: nowDate,
      });
      await docSnap.ref
        .collection('messages')
        .doc(`archive_post_res_${nowMs}`)
        .create({
          ticketId: docSnap.id,
          senderType: 'system',
          senderName: 'CGA Support Desk',
          messageType: 'text',
          text: POST_RESOLUTION_ARCHIVE_MESSAGE,
          clientTimestamp: nowMs,
          created_at: nowDate,
          metadata: { action: 'post_resolution_archived' },
        })
        .catch(() => {});
      closedTicketIds.push(docSnap.id);
      archivedTicketIds.push(docSnap.id);
      continue;
    }

    const inactivityCheck = evaluateInactivityTimeoutEligibility(data, inactivityConfig, nowMs);
    if (inactivityCheck.action === 'send_warning') {
      let created = false;
      try {
        await docSnap.ref
          .collection('messages')
          .doc(`inactivity_warn_${inactivityCheck.anchorMs}`)
          .create({
            ticketId: docSnap.id,
            senderType: 'system',
            senderName: 'CGA Support Desk',
            messageType: 'text',
            text: INACTIVITY_WARNING_MESSAGE,
            clientTimestamp: nowMs,
            created_at: nowDate,
            metadata: { action: 'inactivity_warning' },
          });
        created = true;
      } catch (err: any) {
        // Ignore ALREADY_EXISTS (code 6) so we never emit duplicate reminder
        if (err?.code !== 6 && !String(err?.message || '').includes('ALREADY_EXISTS')) {
          skippedCount += 1;
          continue;
        }
      }
      await docSnap.ref.update({
        lastAgentActivityAtMs: inactivityCheck.anchorMs,
        inactivityWarningSentAtMs: nowMs,
        inactivityWarningSentForActivityMs: inactivityCheck.anchorMs,
        lastSenderType: 'system',
        lastMessage: INACTIVITY_WARNING_MESSAGE,
        unreadForUser: true,
        updated_at: nowDate,
      });
      if (created) warnedTicketIds.push(docSnap.id);
      continue;
    }

    if (inactivityCheck.action === 'close') {
      try {
        await docSnap.ref
          .collection('messages')
          .doc(`inactivity_closed_${inactivityCheck.anchorMs}`)
          .create({
            ticketId: docSnap.id,
            senderType: 'system',
            senderName: 'CGA Support Desk',
            messageType: 'text',
            text: INACTIVITY_CLOSE_MESSAGE,
            clientTimestamp: nowMs,
            created_at: nowDate,
            metadata: { action: 'inactivity_closed' },
          });
      } catch {
        // Ignore if closing message was already written
      }
      await docSnap.ref.update({
        status: 'closed',
        isArchived: false,
        resolutionPromptPending: false,
        resolutionReason: 'inactivity_timeout',
        closedAt: nowDate,
        closedAtMs: nowMs,
        resolvedAt: nowDate,
        resolvedAtMs: nowMs,
        resolvedByRole: 'system',
        resolvedByName: 'Inactivity Policy',
        autoClosedAt: nowDate,
        autoClosedAtMs: nowMs,
        lastSenderType: 'system',
        lastMessage: INACTIVITY_CLOSE_MESSAGE,
        unreadForUser: true,
        updated_at: nowDate,
      });
      closedTicketIds.push(docSnap.id);
      continue;
    }

    skippedCount += 1;
  }

  return {
    checkedCount,
    closedTicketIds,
    archivedTicketIds,
    warnedTicketIds,
    skippedCount,
    inactivityTimeoutMinutes: inactivityConfig.inactivityTimeoutMinutes,
  };
}
