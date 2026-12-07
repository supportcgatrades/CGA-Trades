import type {
  AdminAction,
  AdminActorContext,
  AdminAssignmentRecord,
  AdminAssignmentStatus,
  AdminDurationPreset,
  AdminModuleKey,
  AdminNavGroupKey,
  AdminPermissionsMap,
  SupportConversationScope,
} from '../types/adminAccess';

export interface AdminModuleDefinition {
  key: AdminModuleKey;
  label: string;
  group: AdminNavGroupKey;
  groupLabel: string;
  description: string;
  actions: AdminAction[];
}

export const ALL_ADMIN_ACTIONS: AdminAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'reject',
  'manage',
];

export const ADMIN_ACTION_LABELS: Record<AdminAction, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  delete: 'Delete',
  approve: 'Approve',
  reject: 'Reject',
  manage: 'Manage',
};

export const ADMIN_MODULE_CATALOG: AdminModuleDefinition[] = [
  {
    key: 'canalytics',
    label: 'Analytics',
    group: 'core',
    groupLabel: 'Analytics, Security & Settings',
    description: 'Dashboard metrics, asset summaries, and platform overview',
    actions: ['view'],
  },
  {
    key: 'csecurity',
    label: 'Security',
    group: 'core',
    groupLabel: 'Analytics, Security & Settings',
    description: 'Security handshake status and system-wide audit logs',
    actions: ['view'],
  },
  {
    key: 'csettings',
    label: 'Settings',
    group: 'core',
    groupLabel: 'Analytics, Security & Settings',
    description: 'General exchange rate, maintenance mode, and withdrawal controls (Administration Portal stays Primary-only)',
    actions: ['view', 'edit', 'manage'],
  },
  {
    key: 'cdeposits',
    label: 'Deposits',
    group: 'finance',
    groupLabel: 'Financial Operations',
    description: 'Review user funding deposits and approve or decline requests',
    actions: ['view', 'approve', 'reject'],
  },
  {
    key: 'cwithdrawals',
    label: 'Withdrawals',
    group: 'finance',
    groupLabel: 'Financial Operations',
    description: 'Review user payout requests and approve or decline disbursements',
    actions: ['view', 'approve', 'reject'],
  },
  {
    key: 'cinvestments',
    label: 'Investments',
    group: 'finance',
    groupLabel: 'Financial Operations',
    description: 'Manage investment requests, approve nodes, or emergency stop active nodes',
    actions: ['view', 'approve', 'reject', 'manage'],
  },
  {
    key: 'ctransactions',
    label: 'Transactions',
    group: 'finance',
    groupLabel: 'Financial Operations',
    description: 'Inspect platform transaction ledger entries',
    actions: ['view'],
  },
  {
    key: 'cplans',
    label: 'ROI Plans',
    group: 'finance',
    groupLabel: 'Financial Operations',
    description: 'Configure investment plan tiers, yields, and cycle settings',
    actions: ['view', 'edit', 'manage'],
  },
  {
    key: 'cuser',
    label: 'Users Control Panel',
    group: 'users',
    groupLabel: 'Users & Accounts',
    description: 'User directory, new registrations, activity timelines, balances, and ROI engine overrides',
    actions: ['view', 'edit', 'manage'],
  },
  {
    key: 'cinactiveusers',
    label: 'Inactive Users',
    group: 'users',
    groupLabel: 'Users & Accounts',
    description: 'Review inactive user accounts and inspect account state',
    actions: ['view', 'edit'],
  },
  {
    key: 'ckycs',
    label: 'KYC Control',
    group: 'users',
    groupLabel: 'Users & Accounts',
    description: 'Identity verification status and compliance review',
    actions: ['view', 'approve', 'reject'],
  },
  {
    key: 'cretirement',
    label: '401(k) Details',
    group: 'users',
    groupLabel: 'Users & Accounts',
    description: 'Manage retirement 401(k) accounts and status audits',
    actions: ['view', 'edit', 'manage'],
  },
  {
    key: 'cloans',
    label: 'Loans Management',
    group: 'users',
    groupLabel: 'Users & Accounts',
    description: 'Review, approve, reject, and disburse user loans',
    actions: ['view', 'approve', 'reject', 'edit', 'manage'],
  },
  {
    key: 'csecurities',
    label: 'Securities & Markets',
    group: 'markets',
    groupLabel: 'Markets & Assets',
    description: 'Securities orders, holdings reports, and order settlement',
    actions: ['view', 'approve', 'reject', 'edit'],
  },
  {
    key: 'caimarketplace',
    label: 'AI Marketplace',
    group: 'markets',
    groupLabel: 'Markets & Assets',
    description: 'AI robot upgrades approval and marketplace payment controls',
    actions: ['view', 'approve', 'reject', 'edit'],
  },
  {
    key: 'cmining',
    label: 'Mining',
    group: 'markets',
    groupLabel: 'Markets & Assets',
    description: 'Review and approve ASIC mining upgrade purchases',
    actions: ['view', 'approve', 'reject'],
  },
  {
    key: 'ctwn_token',
    label: 'TWN Token',
    group: 'markets',
    groupLabel: 'Markets & Assets',
    description: 'Review TWN token purchases and withdrawal requests',
    actions: ['view', 'approve', 'reject'],
  },
  {
    key: 'cadverts',
    label: 'Adverts',
    group: 'engagement',
    groupLabel: 'Engagement & UI',
    description: 'Create, edit, pause, and delete global announcement adverts',
    actions: ['view', 'create', 'edit', 'delete', 'manage'],
  },
  {
    key: 'cnewsletter',
    label: 'Newsletter',
    group: 'engagement',
    groupLabel: 'Engagement & UI',
    description: 'View newsletter subscribers and email registrations',
    actions: ['view'],
  },
  {
    key: 'cnotifications',
    label: 'Notifications',
    group: 'engagement',
    groupLabel: 'Engagement & UI',
    description: 'Send targeted or global platform notifications',
    actions: ['view', 'create'],
  },
  {
    key: 'cui_editor',
    label: 'UI Studio',
    group: 'engagement',
    groupLabel: 'Engagement & UI',
    description: 'Manage global UI config snapshots and live deployment',
    actions: ['view', 'create', 'edit', 'manage'],
  },
  {
    key: 'csupport_tickets',
    label: 'Customer Support',
    group: 'support',
    groupLabel: 'Customer Support',
    description: 'Live chat, support tickets, knowledge base, welcome questions, and support agents',
    actions: ['view', 'create', 'edit', 'delete', 'manage'],
  },
];

export const ADMIN_MODULE_BY_KEY: Record<AdminModuleKey, AdminModuleDefinition> =
  ADMIN_MODULE_CATALOG.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<AdminModuleKey, AdminModuleDefinition>);

export const DURATION_PRESET_OPTIONS: Array<{
  value: AdminDurationPreset;
  label: string;
  shortLabel: string;
  durationMs: number | null;
}> = [
  { value: '3h', label: '3 Hours', shortLabel: '3h', durationMs: 3 * 60 * 60 * 1000 },
  { value: '24h', label: '24 Hours', shortLabel: '24h', durationMs: 24 * 60 * 60 * 1000 },
  { value: '48h', label: '48 Hours', shortLabel: '48h', durationMs: 48 * 60 * 60 * 1000 },
  { value: '1w', label: '1 Week', shortLabel: '1w', durationMs: 7 * 24 * 60 * 60 * 1000 },
  { value: '1m', label: '1 Month (30 Days)', shortLabel: '1m', durationMs: 30 * 24 * 60 * 60 * 1000 },
  { value: 'custom', label: 'Custom Duration', shortLabel: 'Custom', durationMs: null },
  { value: 'unlimited', label: 'Unlimited', shortLabel: 'Unlimited', durationMs: null },
];

export function resolveTimestampMs(val: any): number | null {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof val === 'object') {
    if (typeof val.toMillis === 'function') {
      return val.toMillis();
    }
    if (typeof val.seconds === 'number') {
      const nanos = typeof val.nanoseconds === 'number' ? val.nanoseconds : 0;
      return val.seconds * 1000 + Math.floor(nanos / 1_000_000);
    }
  }
  return null;
}

export function computeExpiryFromPreset(
  preset: AdminDurationPreset,
  baseMs: number,
  customExpiresAtMs?: number | null
): {
  isUnlimited: boolean;
  expiresAtMs: number | null;
  durationLabel: string;
} {
  if (preset === 'unlimited') {
    return {
      isUnlimited: true,
      expiresAtMs: null,
      durationLabel: 'Unlimited',
    };
  }
  if (preset === 'custom') {
    const validCustom =
      typeof customExpiresAtMs === 'number' && Number.isFinite(customExpiresAtMs)
        ? customExpiresAtMs
        : baseMs + 24 * 60 * 60 * 1000;
    return {
      isUnlimited: false,
      expiresAtMs: validCustom,
      durationLabel: 'Custom',
    };
  }
  const found = DURATION_PRESET_OPTIONS.find((o) => o.value === preset);
  const delta = found?.durationMs ?? 24 * 60 * 60 * 1000;
  return {
    isUnlimited: false,
    expiresAtMs: baseMs + delta,
    durationLabel: found?.label || preset,
  };
}

export function computeEffectiveAdminStatus(
  assignment: AdminAssignmentRecord | null | undefined,
  nowMs: number = Date.now()
): AdminAssignmentStatus | 'none' {
  if (!assignment) return 'none';
  if (assignment.status === 'deactivated') return 'deactivated';
  if (assignment.status === 'terminated') return 'terminated';
  if (assignment.status === 'expired') return 'expired';

  if (assignment.isUnlimited === true) {
    return 'active';
  }

  const expiresMs =
    typeof assignment.expiresAtMs === 'number'
      ? assignment.expiresAtMs
      : resolveTimestampMs(assignment.expiresAt);

  if (!expiresMs || nowMs >= expiresMs) {
    return 'expired';
  }

  return 'active';
}

export function isDelegatedAdminActive(
  assignment: AdminAssignmentRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  return computeEffectiveAdminStatus(assignment, nowMs) === 'active';
}

export function hasModulePermission(
  actor: AdminActorContext,
  moduleKey: AdminModuleKey,
  action: AdminAction = 'view'
): boolean {
  if (actor.isPrimaryCipher) return true;
  const assignment = actor.delegatedAdmin;
  if (!assignment) return false;
  if (!isDelegatedAdminActive(assignment, actor.nowMs ?? Date.now())) {
    return false;
  }

  if (assignment.fullAccess === true) {
    return true;
  }

  const modPerm = assignment.permissions?.[moduleKey];
  if (!modPerm || modPerm.enabled !== true) {
    return false;
  }

  if (action === 'view') {
    return modPerm.actions?.view !== false;
  }

  return modPerm.actions?.[action] === true;
}

export function getAllowedAdminModules(actor: AdminActorContext): AdminModuleKey[] {
  if (actor.isPrimaryCipher) {
    return ADMIN_MODULE_CATALOG.map((m) => m.key);
  }
  return ADMIN_MODULE_CATALOG
    .filter((m) => hasModulePermission(actor, m.key, 'view'))
    .map((m) => m.key);
}

export function getFirstAllowedAdminTab(actor: AdminActorContext): AdminModuleKey | null {
  const allowed = getAllowedAdminModules(actor);
  return allowed.length > 0 ? allowed[0] : null;
}

export function canAccessSupportTicket(
  actor: AdminActorContext,
  ticketId: string | null | undefined,
  action: AdminAction = 'view'
): boolean {
  if (actor.isPrimaryCipher) return true;
  if (!hasModulePermission(actor, 'csupport_tickets', action)) return false;

  const assignment = actor.delegatedAdmin;
  if (!assignment) return false;

  if (assignment.fullAccess === true) return true;

  const scope: SupportConversationScope = assignment.supportScope || 'none';
  if (scope === 'all') return true;
  if (scope === 'selected') {
    if (!ticketId) return false;
    return Array.isArray(assignment.allowedSupportTicketIds)
      ? assignment.allowedSupportTicketIds.includes(ticketId)
      : false;
  }
  return false;
}

export function createEmptyPermissionsMap(): AdminPermissionsMap {
  const map: AdminPermissionsMap = {};
  for (const mod of ADMIN_MODULE_CATALOG) {
    const actions: Record<string, boolean> = {};
    for (const act of mod.actions) {
      actions[act] = false;
    }
    map[mod.key] = {
      enabled: false,
      actions,
    };
  }
  return map;
}

export function createFullPermissionsMap(): AdminPermissionsMap {
  const map: AdminPermissionsMap = {};
  for (const mod of ADMIN_MODULE_CATALOG) {
    const actions: Record<string, boolean> = {};
    for (const act of mod.actions) {
      actions[act] = true;
    }
    map[mod.key] = {
      enabled: true,
      actions,
    };
  }
  return map;
}

export function summarizePermissions(assignment: AdminAssignmentRecord): string {
  if (assignment.fullAccess) {
    return 'Full Admin Access';
  }
  const enabledKeys = ADMIN_MODULE_CATALOG.filter(
    (m) => assignment.permissions?.[m.key]?.enabled === true
  ).map((m) => m.label);

  if (enabledKeys.length === 0) {
    return 'No modules enabled';
  }

  if (enabledKeys.length <= 3) {
    return enabledKeys.join(', ');
  }

  return `${enabledKeys.slice(0, 3).join(', ')} +${enabledKeys.length - 3} more`;
}

export function formatRemainingTime(expiresAtMs: number | null, isUnlimited: boolean, nowMs: number = Date.now()): string {
  if (isUnlimited) return 'Unlimited';
  if (!expiresAtMs) return 'Expired';
  const diff = expiresAtMs - nowMs;
  if (diff <= 0) return 'Expired';

  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const mins = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${mins}m left`;
  return `${Math.max(1, mins)}m left`;
}
