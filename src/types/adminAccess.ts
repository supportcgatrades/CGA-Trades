export type AdminDurationPreset =
  | '3h'
  | '24h'
  | '48h'
  | '1w'
  | '1m'
  | 'custom'
  | 'unlimited';

export type AdminAssignmentStatus =
  | 'active'
  | 'expired'
  | 'deactivated'
  | 'terminated';

export type AdminAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'reject'
  | 'manage';

export type AdminModuleKey =
  | 'canalytics'
  | 'cdeposits'
  | 'cwithdrawals'
  | 'cinvestments'
  | 'cmining'
  | 'caimarketplace'
  | 'cuser'
  | 'cinactiveusers'
  | 'ckycs'
  | 'csecurity'
  | 'cplans'
  | 'cretirement'
  | 'cloans'
  | 'csecurities'
  | 'cui_editor'
  | 'cnewsletter'
  | 'cnotifications'
  | 'ctransactions'
  | 'ctwn_token'
  | 'cadverts'
  | 'csupport_tickets'
  | 'csettings';

export type AdminNavGroupKey =
  | 'core'
  | 'finance'
  | 'users'
  | 'markets'
  | 'engagement'
  | 'support';

export type SupportConversationScope = 'none' | 'all' | 'selected';

export interface AdminModulePermission {
  enabled: boolean;
  actions: Partial<Record<AdminAction, boolean>>;
}

export type AdminPermissionsMap = Partial<Record<AdminModuleKey, AdminModulePermission>>;

export interface AdminAssignmentRecord {
  uid: string;
  userPublicId?: string;
  userEmail: string;
  userName: string;
  username?: string;
  photoURL?: string;
  country?: string;
  countryName?: string;
  status: AdminAssignmentStatus;
  fullAccess: boolean;
  permissions: AdminPermissionsMap;
  supportScope: SupportConversationScope;
  allowedSupportTicketIds: string[];
  durationPreset: AdminDurationPreset;
  durationLabel: string;
  isUnlimited: boolean;
  assignedAt: any;
  assignedAtMs: number;
  startsAt?: any;
  startsAtMs: number;
  expiresAt: any | null;
  expiresAtMs: number | null;
  assignedByUid: string;
  assignedByEmail: string;
  updatedAt?: any;
  updatedAtMs?: number;
  updatedByUid?: string;
  updatedByEmail?: string;
  deactivatedAt?: any | null;
  deactivatedAtMs?: number | null;
  deactivatedByEmail?: string | null;
  lastSessionStartedAtMs?: number | null;
  lastSessionTerminatedAtMs?: number | null;
  terminatedAtMs?: number | null;
  terminatedByEmail?: string | null;
  sessionVersion: number;
  notes?: string;
}

export interface AdminSessionRecord {
  uid: string;
  sessionId: string;
  sessionVersion: number;
  state: 'active' | 'ended' | 'terminated';
  startedAt?: any;
  startedAtMs: number;
  lastSeenAt?: any;
  lastSeenAtMs: number;
  endedAtMs?: number | null;
  currentTab?: string;
  userAgent?: string;
}

export interface AdminAccessAuditLog {
  id: string;
  targetUid: string;
  targetName?: string;
  targetEmail?: string;
  actorUid: string;
  actorEmail: string;
  action:
    | 'assigned'
    | 'permissions_updated'
    | 'duration_extended'
    | 'session_started'
    | 'session_ended'
    | 'session_terminated'
    | 'deactivated'
    | 'reactivated'
    | 'deleted';
  summary: string;
  metadata?: Record<string, any>;
  createdAt?: any;
  createdAtMs: number;
}

export interface AdminActorContext {
  isPrimaryCipher: boolean;
  delegatedAdmin: AdminAssignmentRecord | null;
  nowMs?: number;
}
