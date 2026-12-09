import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  MessageSquare,
  PauseCircle,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { db } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import { useTheme } from '../../contexts/ThemeContext';
import { CIPHER_ADMIN_EMAILS, CIPHER_ADMIN_UID, useAuth } from '../../contexts/AuthContext';
import { resolveUserProfilePhoto } from '../../utils/profilePhoto';
import { formatSupportChatId } from '../../utils/supportChatId';
import {
  doesUserRecordMatchIdExact,
  isCanonicalPublicId,
  parseUserIdLookupInput,
} from '../../utils/userId';
import type {
  AdminAccessAuditLog,
  AdminAction,
  AdminAssignmentRecord,
  AdminAssignmentStatus,
  AdminDurationPreset,
  AdminModuleKey,
  AdminPermissionsMap,
  AdminSessionRecord,
  SupportConversationScope,
} from '../../types/adminAccess';
import {
  ADMIN_ACTION_LABELS,
  ADMIN_MODULE_CATALOG,
  DURATION_PRESET_OPTIONS,
  computeEffectiveAdminStatus,
  computeExpiryFromPreset,
  createEmptyPermissionsMap,
  createFullPermissionsMap,
  formatRemainingTime,
  resolveTimestampMs,
  summarizePermissions,
} from '../../utils/adminPermissions';

interface AdministrationPortalProps {
  users: any[];
  supportTickets: any[];
}

type PortalViewTab = 'assign' | 'directory' | 'sessions';
type DirectoryStatusFilter = 'all' | AdminAssignmentStatus;

interface VerifiedTargetUser {
  uid: string;
  publicId?: string;
  name: string;
  username: string;
  email: string;
  photoURL?: string;
  countryName?: string;
  suspended?: boolean;
  banned?: boolean;
  role?: string;
}

function getDefaultCustomDateTimeInput(hoursAhead = 24): string {
  const dt = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

export default function AdministrationPortal({
  users,
  supportTickets,
}: AdministrationPortalProps) {
  const { user, profile, isPrimaryCipher } = useAuth();
  const { isLight } = useTheme();

  const [portalTab, setPortalTab] = useState<PortalViewTab>('assign');
  const [assignments, setAssignments] = useState<AdminAssignmentRecord[]>([]);
  const [sessions, setSessions] = useState<Record<string, AdminSessionRecord>>({});
  const [accessLogs, setAccessLogs] = useState<AdminAccessAuditLog[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Directory Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<DirectoryStatusFilter>('all');

  // Assign Admin Flow
  const [userIdInput, setUserIdInput] = useState('');
  const [isVerifyingUser, setIsVerifyingUser] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifiedUser, setVerifiedUser] = useState<VerifiedTargetUser | null>(null);

  const [durationPreset, setDurationPreset] = useState<AdminDurationPreset>('24h');
  const [customExpiresInput, setCustomExpiresInput] = useState<string>(() =>
    getDefaultCustomDateTimeInput(48)
  );
  const [fullAccess, setFullAccess] = useState<boolean>(false);
  const [permissions, setPermissions] = useState<AdminPermissionsMap>(() =>
    createEmptyPermissionsMap()
  );
  const [supportScope, setSupportScope] = useState<SupportConversationScope>('none');
  const [selectedTicketIds, setSelectedTicketIds] = useState<string[]>([]);
  const [ticketPickerSearch, setTicketPickerSearch] = useState('');
  const [isActivating, setIsActivating] = useState(false);

  // Modals: Edit / Permissions / Extend / Delete
  const [editingRecord, setEditingRecord] = useState<AdminAssignmentRecord | null>(null);
  const [modalMode, setModalMode] = useState<'permissions' | 'extend' | 'edit' | 'delete' | null>(null);
  const [modalDurationPreset, setModalDurationPreset] = useState<AdminDurationPreset>('24h');
  const [modalCustomExpires, setModalCustomExpires] = useState<string>(() =>
    getDefaultCustomDateTimeInput(48)
  );
  const [modalFullAccess, setModalFullAccess] = useState<boolean>(false);
  const [modalPermissions, setModalPermissions] = useState<AdminPermissionsMap>(() =>
    createEmptyPermissionsMap()
  );
  const [modalSupportScope, setModalSupportScope] = useState<SupportConversationScope>('none');
  const [modalTicketIds, setModalTicketIds] = useState<string[]>([]);
  const [modalTicketSearch, setModalTicketSearch] = useState('');
  const [modalNotes, setModalNotes] = useState('');
  const [isSavingModal, setIsSavingModal] = useState(false);

  const migrationTriggeredRef = React.useRef(false);

  useEffect(() => {
    if (!isPrimaryCipher) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [isPrimaryCipher]);

  useEffect(() => {
    if (!isPrimaryCipher || migrationTriggeredRef.current || !Array.isArray(users) || users.length === 0) {
      return;
    }
    const needsMigration = users.some(
      (u) => !isCanonicalPublicId(u?.public_id) || !u?.public_id_lower || !Array.isArray(u?.legacy_public_ids)
    );
    if (!needsMigration) {
      migrationTriggeredRef.current = true;
      return;
    }
    migrationTriggeredRef.current = true;
    (async () => {
      try {
        const idToken = await user?.getIdToken().catch(() => null);
        if (!idToken) return;
        await fetch('/api/admin/delegated/migrate-user-ids', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
        });
      } catch {
        // Non-blocking background sync
      }
    })();
  }, [isPrimaryCipher, users, user]);

  useEffect(() => {
    if (!isPrimaryCipher) return;
    const unsubAssignments = onSnapshot(
      collection(db, 'admin_assignments'),
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const data = d.data() as Record<string, any>;
            const expiresAtMs =
              data.isUnlimited === true
                ? null
                : typeof data.expiresAtMs === 'number'
                ? data.expiresAtMs
                : resolveTimestampMs(data.expiresAt);
            const assignedAtMs =
              typeof data.assignedAtMs === 'number'
                ? data.assignedAtMs
                : resolveTimestampMs(data.assignedAt) || 0;
            return {
              ...(data as AdminAssignmentRecord),
              uid: String(data.uid || d.id),
              assignedAtMs,
              expiresAtMs,
            };
          })
          .sort((a, b) => (b.assignedAtMs || 0) - (a.assignedAtMs || 0));
        setAssignments(list);
      },
      (err) => console.warn('Admin assignments listener:', err?.message || err)
    );

    const unsubSessions = onSnapshot(
      collection(db, 'admin_sessions'),
      (snap) => {
        const next: Record<string, AdminSessionRecord> = {};
        snap.docs.forEach((d) => {
          next[d.id] = { ...(d.data() as AdminSessionRecord), uid: d.id };
        });
        setSessions(next);
      },
      (err) => console.warn('Admin sessions listener:', err?.message || err)
    );

    const unsubLogs = onSnapshot(
      query(collection(db, 'admin_access_logs'), orderBy('createdAtMs', 'desc'), limit(40)),
      (snap) => {
        setAccessLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAccessAuditLog, 'id'>) }))
        );
      },
      (err) => console.warn('Admin access logs listener:', err?.message || err)
    );

    return () => {
      unsubAssignments();
      unsubSessions();
      unsubLogs();
    };
  }, [isPrimaryCipher]);

  const writeAdminAccessLog = async (
    targetUid: string,
    targetName: string,
    targetEmail: string,
    action: AdminAccessAuditLog['action'],
    summary: string,
    metadata?: Record<string, any>
  ) => {
    try {
      const logId = `alog_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      await setDoc(doc(db, 'admin_access_logs', logId), {
        id: logId,
        targetUid,
        targetName,
        targetEmail,
        actorUid: user?.uid || profile?.uid || 'cipher_root',
        actorEmail: user?.email || profile?.email || 'cipher_root',
        action,
        summary,
        metadata: metadata || {},
        createdAt: serverTimestamp(),
        createdAtMs: Date.now(),
      });
    } catch (err) {
      console.warn('Failed to write admin access audit log:', err);
    }
  };

  const handleVerifyUser = async () => {
    if (!isPrimaryCipher) {
      setVerifyError('Only Primary Cipher Administrators can verify user IDs.');
      return;
    }

    const parsedInput = parseUserIdLookupInput(userIdInput);
    const cleanInput = parsedInput.trimmed;
    const cleanLower = parsedInput.lower;
    const cleanUpper = parsedInput.upper;
    setVerifyError(null);
    setVerifiedUser(null);

    if (!cleanInput) {
      setVerifyError('Please enter a User ID.');
      return;
    }

    if (!parsedInput.valid) {
      setVerifyError('Invalid User ID format.');
      return;
    }

    setIsVerifyingUser(true);
    try {
      let rawUser: any = null;
      let explicitServerError: string | null = null;

      // 1. Primary-Cipher authenticated server lookup across uid, doc id, canonical public_id, public_id_lower, and legacy_public_ids
      try {
        const idToken = await user?.getIdToken().catch(() => null);
        if (idToken) {
          const resp = await fetch('/api/admin/delegated/verify-user', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ userId: cleanInput }),
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.ok && data?.user) {
            rawUser = data.user;
          } else if (resp.status === 400 || resp.status === 403) {
            explicitServerError = data?.error || null;
          }
        }
      } catch {
        // Proceed to authenticated Firestore client fallback
      }

      if (explicitServerError) {
        setVerifyError(explicitServerError);
        return;
      }

      // 2. Fallback: exact match in already-synced CipherAdmin users list (canonical + legacy + uid)
      if (!rawUser && Array.isArray(users) && users.length > 0) {
        rawUser = users.find((u) => doesUserRecordMatchIdExact(u, cleanInput)) || null;
      }

      // 3. Fallback: direct Firestore SDK queries (exact doc ID + canonical + legacy User ID fields)
      if (!rawUser) {
        const directSnap = await getDoc(doc(db, 'users', cleanInput)).catch(() => null);
        if (directSnap?.exists()) {
          rawUser = { id: directSnap.id, ...directSnap.data() };
        }
      }

      if (!rawUser) {
        const usersRef = collection(db, 'users');
        const queries = [
          getDocs(query(usersRef, where('uid', '==', cleanInput), limit(2))),
          getDocs(query(usersRef, where('public_id', '==', cleanUpper), limit(2))),
          getDocs(query(usersRef, where('public_id_lower', '==', cleanLower), limit(2))),
          getDocs(query(usersRef, where('legacy_public_ids', 'array-contains', cleanUpper), limit(2))),
          getDocs(query(usersRef, where('legacy_public_id', '==', cleanUpper), limit(2))),
          getDocs(query(usersRef, where('publicId', '==', cleanInput), limit(2))),
          getDocs(query(usersRef, where('user_id', '==', cleanInput), limit(2))),
          getDocs(query(usersRef, where('userId', '==', cleanInput), limit(2))),
        ];
        if (cleanUpper !== cleanInput) {
          queries.push(
            getDocs(query(usersRef, where('public_id', '==', cleanInput), limit(2))),
            getDocs(query(usersRef, where('legacy_public_ids', 'array-contains', cleanInput), limit(2))),
            getDocs(query(usersRef, where('publicId', '==', cleanUpper), limit(2))),
            getDocs(query(usersRef, where('user_id', '==', cleanUpper), limit(2)))
          );
        }
        if (/^\d+$/.test(cleanInput)) {
          const numericVal = Number(cleanInput);
          if (Number.isSafeInteger(numericVal)) {
            queries.push(
              getDocs(query(usersRef, where('public_id', '==', numericVal), limit(2))),
              getDocs(query(usersRef, where('publicId', '==', numericVal), limit(2)))
            );
          }
        }
        const snaps = await Promise.all(queries.map((p) => p.catch(() => null)));
        for (const s of snaps) {
          if (s && !s.empty) {
            const matchedDoc = s.docs[0];
            rawUser = { id: matchedDoc.id, ...matchedDoc.data() };
            break;
          }
        }
      }

      if (!rawUser) {
        setVerifyError('No registered user found with this User ID.');
        return;
      }

      const canonicalUid = String(rawUser.uid || rawUser.id || '').trim();
      if (!canonicalUid) {
        setVerifyError('No registered user found with this User ID.');
        return;
      }

      const emailLower = String(rawUser.email || '').toLowerCase().trim();
      const isTargetPrimary =
        canonicalUid === CIPHER_ADMIN_UID ||
        CIPHER_ADMIN_EMAILS.includes(emailLower) ||
        String(rawUser.role || '').toLowerCase() === 'cipher';

      if (isTargetPrimary) {
        setVerifyError('Primary Cipher Administrators cannot be assigned or modified here.');
        return;
      }

      const resolvedPublicId = String(
        rawUser.publicId ?? rawUser.public_id ?? rawUser.user_id ?? rawUser.userId ?? ''
      ).trim();

      setVerifiedUser({
        uid: canonicalUid,
        publicId: resolvedPublicId || undefined,
        name: rawUser.name || rawUser.displayName || 'CGA User',
        username: rawUser.username || 'member',
        email: rawUser.email || '',
        photoURL: resolveUserProfilePhoto(rawUser) || rawUser.photoURL || '',
        countryName: rawUser.countryName || rawUser.country || 'Global',
        suspended: Boolean(rawUser.suspended),
        banned: Boolean(rawUser.banned),
        role: rawUser.role || 'user',
      });
    } catch (err: any) {
      setVerifyError(err?.message || 'Unable to verify user ID right now.');
    } finally {
      setIsVerifyingUser(false);
    }
  };

  const existingAssignmentForVerified = useMemo(() => {
    if (!verifiedUser) return null;
    return assignments.find((a) => a.uid === verifiedUser.uid) || null;
  }, [verifiedUser, assignments]);

  const toggleModuleEnabled = (
    setter: React.Dispatch<React.SetStateAction<AdminPermissionsMap>>,
    moduleKey: AdminModuleKey
  ) => {
    const modDef = ADMIN_MODULE_CATALOG.find((m) => m.key === moduleKey);
    if (!modDef) return;
    setter((prev) => {
      const current = prev[moduleKey];
      const nextEnabled = !(current?.enabled === true);
      const nextActions: Partial<Record<AdminAction, boolean>> = {};
      for (const act of modDef.actions) {
        if (nextEnabled) {
          nextActions[act] = act === 'view' ? true : Boolean(current?.actions?.[act]);
        } else {
          nextActions[act] = false;
        }
      }
      return {
        ...prev,
        [moduleKey]: {
          enabled: nextEnabled,
          actions: nextActions,
        },
      };
    });
  };

  const toggleModuleAction = (
    setter: React.Dispatch<React.SetStateAction<AdminPermissionsMap>>,
    moduleKey: AdminModuleKey,
    action: AdminAction
  ) => {
    setter((prev) => {
      const current = prev[moduleKey] || { enabled: false, actions: {} };
      const currentVal = Boolean(current.actions?.[action]);
      const nextVal = !currentVal;
      const nextActions = {
        ...current.actions,
        [action]: nextVal,
      };
      if (nextVal && action !== 'view') {
        nextActions.view = true;
      }
      const anyActive = Object.values(nextActions).some(Boolean);
      return {
        ...prev,
        [moduleKey]: {
          enabled: action === 'view' && !nextVal ? false : anyActive,
          actions:
            action === 'view' && !nextVal
              ? Object.keys(nextActions).reduce((acc, k) => ({ ...acc, [k]: false }), {})
              : nextActions,
        },
      };
    });
  };

  const handleActivateAssignment = async () => {
    if (!verifiedUser) {
      toast.error('Verify a valid User ID first.');
      return;
    }
    if (existingAssignmentForVerified) {
      toast.error('This user already has an administrative record. Edit or manage it in Admin Directory.');
      return;
    }
    if (verifiedUser.banned || verifiedUser.suspended) {
      toast.error('Cannot assign administrative access to a suspended or banned user.');
      return;
    }

    const baseMs = Date.now();
    let customMs: number | null = null;
    if (durationPreset === 'custom') {
      const parsed = Date.parse(customExpiresInput);
      if (!Number.isFinite(parsed) || parsed <= baseMs + 60_000) {
        toast.error('Custom expiration must be at least 1 minute in the future.');
        return;
      }
      customMs = parsed;
    }

    const { isUnlimited, expiresAtMs, durationLabel } = computeExpiryFromPreset(
      durationPreset,
      baseMs,
      customMs
    );

    const hasAtLeastOneModule =
      fullAccess ||
      ADMIN_MODULE_CATALOG.some((m) => permissions[m.key]?.enabled === true);

    if (!hasAtLeastOneModule) {
      toast.error('Enable Full Admin Access or select at least one admin module.');
      return;
    }

    const supportEnabled = fullAccess || permissions.csupport_tickets?.enabled === true;
    const effectiveSupportScope: SupportConversationScope = fullAccess
      ? 'all'
      : supportEnabled
      ? supportScope
      : 'none';

    if (effectiveSupportScope === 'selected' && selectedTicketIds.length === 0) {
      toast.error('Select at least one support conversation or switch Support scope.');
      return;
    }

    setIsActivating(true);
    try {
      const payload: AdminAssignmentRecord = {
        uid: verifiedUser.uid,
        ...(verifiedUser.publicId ? { userPublicId: verifiedUser.publicId } : {}),
        userEmail: verifiedUser.email,
        userName: verifiedUser.name,
        username: verifiedUser.username,
        photoURL: verifiedUser.photoURL || '',
        country: verifiedUser.countryName || '',
        countryName: verifiedUser.countryName || '',
        status: 'active',
        fullAccess,
        permissions: fullAccess ? createFullPermissionsMap() : permissions,
        supportScope: effectiveSupportScope,
        allowedSupportTicketIds:
          effectiveSupportScope === 'selected' ? selectedTicketIds : [],
        durationPreset,
        durationLabel,
        isUnlimited,
        assignedAt: serverTimestamp(),
        assignedAtMs: baseMs,
        startsAt: serverTimestamp(),
        startsAtMs: baseMs,
        expiresAt: isUnlimited || !expiresAtMs ? null : Timestamp.fromMillis(expiresAtMs),
        expiresAtMs: isUnlimited ? null : expiresAtMs,
        assignedByUid: user?.uid || profile?.uid || 'cipher_root',
        assignedByEmail: user?.email || profile?.email || 'cipher_root',
        updatedAt: serverTimestamp(),
        updatedAtMs: baseMs,
        sessionVersion: 1,
      };

      await setDoc(doc(db, 'admin_assignments', verifiedUser.uid), payload);
      await writeAdminAccessLog(
        verifiedUser.uid,
        verifiedUser.name,
        verifiedUser.email,
        'assigned',
        `Assigned ${fullAccess ? 'Full Admin Access' : summarizePermissions(payload)} (${durationLabel})`,
        { durationPreset, isUnlimited, expiresAtMs }
      );

      toast.success(`Admin access activated for ${verifiedUser.name}`);
      setUserIdInput('');
      setVerifiedUser(null);
      setVerifyError(null);
      setFullAccess(false);
      setPermissions(createEmptyPermissionsMap());
      setSupportScope('none');
      setSelectedTicketIds([]);
      setPortalTab('directory');
    } catch (err: any) {
      console.error('Activate delegated admin error:', err);
      toast.error(err?.message || 'Failed to activate admin access.');
    } finally {
      setIsActivating(false);
    }
  };

  const openModalForRecord = (
    rec: AdminAssignmentRecord,
    mode: 'permissions' | 'extend' | 'edit' | 'delete'
  ) => {
    setEditingRecord(rec);
    setModalMode(mode);
    setModalDurationPreset(rec.durationPreset || '24h');
    setModalCustomExpires(
      rec.expiresAtMs && rec.expiresAtMs > Date.now()
        ? (() => {
            const dt = new Date(rec.expiresAtMs);
            const pad = (n: number) => String(n).padStart(2, '0');
            return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
          })()
        : getDefaultCustomDateTimeInput(48)
    );
    setModalFullAccess(Boolean(rec.fullAccess));
    setModalPermissions(
      rec.permissions && Object.keys(rec.permissions).length > 0
        ? rec.permissions
        : createEmptyPermissionsMap()
    );
    setModalSupportScope(rec.supportScope || 'none');
    setModalTicketIds(Array.isArray(rec.allowedSupportTicketIds) ? rec.allowedSupportTicketIds : []);
    setModalTicketSearch('');
    setModalNotes(rec.notes || '');
  };

  const closeModal = () => {
    setEditingRecord(null);
    setModalMode(null);
    setIsSavingModal(false);
  };

  const handleSavePermissionsModal = async () => {
    if (!editingRecord) return;
    const hasAtLeastOne =
      modalFullAccess ||
      ADMIN_MODULE_CATALOG.some((m) => modalPermissions[m.key]?.enabled === true);
    if (!hasAtLeastOne) {
      toast.error('Enable Full Admin Access or at least one admin module.');
      return;
    }

    const supportEnabled = modalFullAccess || modalPermissions.csupport_tickets?.enabled === true;
    const effectiveScope: SupportConversationScope = modalFullAccess
      ? 'all'
      : supportEnabled
      ? modalSupportScope
      : 'none';
    if (effectiveScope === 'selected' && modalTicketIds.length === 0) {
      toast.error('Select at least one support conversation.');
      return;
    }

    setIsSavingModal(true);
    try {
      await updateDoc(doc(db, 'admin_assignments', editingRecord.uid), {
        fullAccess: modalFullAccess,
        permissions: modalFullAccess ? createFullPermissionsMap() : modalPermissions,
        supportScope: effectiveScope,
        allowedSupportTicketIds: effectiveScope === 'selected' ? modalTicketIds : [],
        updatedAt: serverTimestamp(),
        updatedAtMs: Date.now(),
        updatedByUid: user?.uid || profile?.uid || 'cipher_root',
        updatedByEmail: user?.email || profile?.email || 'cipher_root',
      });
      await writeAdminAccessLog(
        editingRecord.uid,
        editingRecord.userName,
        editingRecord.userEmail,
        'permissions_updated',
        `Updated permissions (${modalFullAccess ? 'Full Admin Access' : 'Scoped Modules'}, Support: ${effectiveScope})`
      );
      toast.success('Permissions applied immediately.');
      closeModal();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update permissions.');
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleSaveExtendOrEditModal = async () => {
    if (!editingRecord) return;
    const baseMs = Date.now();
    let customMs: number | null = null;
    if (modalDurationPreset === 'custom') {
      const parsed = Date.parse(modalCustomExpires);
      if (!Number.isFinite(parsed) || parsed <= baseMs + 60_000) {
        toast.error('Custom expiration must be at least 1 minute in the future.');
        return;
      }
      customMs = parsed;
    }

    const startBase =
      modalMode === 'extend' &&
      !editingRecord.isUnlimited &&
      editingRecord.expiresAtMs &&
      editingRecord.expiresAtMs > baseMs &&
      modalDurationPreset !== 'custom' &&
      modalDurationPreset !== 'unlimited'
        ? editingRecord.expiresAtMs
        : baseMs;

    const { isUnlimited, expiresAtMs, durationLabel } = computeExpiryFromPreset(
      modalDurationPreset,
      startBase,
      customMs
    );

    setIsSavingModal(true);
    try {
      await updateDoc(doc(db, 'admin_assignments', editingRecord.uid), {
        status: 'active',
        durationPreset: modalDurationPreset,
        durationLabel,
        isUnlimited,
        expiresAt: isUnlimited || !expiresAtMs ? null : Timestamp.fromMillis(expiresAtMs),
        expiresAtMs: isUnlimited ? null : expiresAtMs,
        notes: modalNotes.trim(),
        updatedAt: serverTimestamp(),
        updatedAtMs: Date.now(),
        updatedByUid: user?.uid || profile?.uid || 'cipher_root',
        updatedByEmail: user?.email || profile?.email || 'cipher_root',
      });
      await writeAdminAccessLog(
        editingRecord.uid,
        editingRecord.userName,
        editingRecord.userEmail,
        modalMode === 'extend' ? 'duration_extended' : 'reactivated',
        `Updated access duration to ${durationLabel}`
      );
      toast.success(`Access duration updated (${durationLabel}).`);
      closeModal();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update access duration.');
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleTerminateSession = async (rec: AdminAssignmentRecord) => {
    try {
      const nextVersion = (rec.sessionVersion || 1) + 1;
      const now = Date.now();
      await updateDoc(doc(db, 'admin_assignments', rec.uid), {
        status: 'terminated',
        sessionVersion: nextVersion,
        lastSessionTerminatedAtMs: now,
        terminatedAtMs: now,
        terminatedByEmail: user?.email || profile?.email || 'cipher_root',
        updatedAt: serverTimestamp(),
        updatedAtMs: now,
      });
      await setDoc(
        doc(db, 'admin_sessions', rec.uid),
        {
          uid: rec.uid,
          sessionId: sessions[rec.uid]?.sessionId || 'terminated',
          sessionVersion: nextVersion,
          state: 'terminated',
          endedAtMs: now,
          lastSeenAtMs: now,
        },
        { merge: true }
      ).catch(() => {});
      await writeAdminAccessLog(
        rec.uid,
        rec.userName,
        rec.userEmail,
        'session_terminated',
        `Terminated active admin session (v${nextVersion})`
      );
      toast.success(`Session terminated for ${rec.userName}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to terminate session.');
    }
  };

  const handleDeactivateAdmin = async (rec: AdminAssignmentRecord) => {
    try {
      const nextVersion = (rec.sessionVersion || 1) + 1;
      const now = Date.now();
      await updateDoc(doc(db, 'admin_assignments', rec.uid), {
        status: 'deactivated',
        sessionVersion: nextVersion,
        deactivatedAt: serverTimestamp(),
        deactivatedAtMs: now,
        deactivatedByEmail: user?.email || profile?.email || 'cipher_root',
        updatedAt: serverTimestamp(),
        updatedAtMs: now,
      });
      await setDoc(
        doc(db, 'admin_sessions', rec.uid),
        {
          uid: rec.uid,
          sessionId: sessions[rec.uid]?.sessionId || 'deactivated',
          sessionVersion: nextVersion,
          state: 'terminated',
          endedAtMs: now,
          lastSeenAtMs: now,
        },
        { merge: true }
      ).catch(() => {});
      await writeAdminAccessLog(
        rec.uid,
        rec.userName,
        rec.userEmail,
        'deactivated',
        `Deactivated admin access for ${rec.userName}`
      );
      toast.success(`Admin access deactivated for ${rec.userName}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to deactivate admin.');
    }
  };

  const handleReactivateAdmin = async (rec: AdminAssignmentRecord) => {
    const effective = computeEffectiveAdminStatus(rec, nowMs);
    if (!rec.isUnlimited && (!rec.expiresAtMs || rec.expiresAtMs <= Date.now())) {
      openModalForRecord(rec, 'extend');
      return;
    }
    try {
      const now = Date.now();
      await updateDoc(doc(db, 'admin_assignments', rec.uid), {
        status: 'active',
        deactivatedAt: null,
        deactivatedAtMs: null,
        updatedAt: serverTimestamp(),
        updatedAtMs: now,
      });
      await writeAdminAccessLog(
        rec.uid,
        rec.userName,
        rec.userEmail,
        'reactivated',
        `Reactivated admin access (previous: ${effective})`
      );
      toast.success(`Reactivated admin access for ${rec.userName}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reactivate admin.');
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!editingRecord) return;
    setIsSavingModal(true);
    try {
      await deleteDoc(doc(db, 'admin_assignments', editingRecord.uid));
      await deleteDoc(doc(db, 'admin_sessions', editingRecord.uid)).catch(() => {});
      await writeAdminAccessLog(
        editingRecord.uid,
        editingRecord.userName,
        editingRecord.userEmail,
        'deleted',
        `Permanently deleted admin record for ${editingRecord.userName} (ordinary account preserved)`
      );
      toast.success(`Deleted admin record for ${editingRecord.userName}`);
      closeModal();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete admin record.');
    } finally {
      setIsSavingModal(false);
    }
  };

  const enrichedAssignments = useMemo(() => {
    return assignments.map((a) => {
      const effectiveStatus = computeEffectiveAdminStatus(a, nowMs);
      const sess = sessions[a.uid];
      const isLiveSession =
        effectiveStatus === 'active' &&
        sess?.state === 'active' &&
        sess?.sessionVersion === a.sessionVersion &&
        typeof sess?.lastSeenAtMs === 'number' &&
        nowMs - sess.lastSeenAtMs < 2 * 60 * 1000;
      return {
        record: a,
        effectiveStatus: (effectiveStatus === 'none' ? a.status : effectiveStatus) as AdminAssignmentStatus,
        session: sess,
        isLiveSession,
      };
    });
  }, [assignments, sessions, nowMs]);

  const counts = useMemo(() => {
    return {
      all: enrichedAssignments.length,
      active: enrichedAssignments.filter((x) => x.effectiveStatus === 'active').length,
      expired: enrichedAssignments.filter((x) => x.effectiveStatus === 'expired').length,
      deactivated: enrichedAssignments.filter((x) => x.effectiveStatus === 'deactivated').length,
      terminated: enrichedAssignments.filter((x) => x.effectiveStatus === 'terminated').length,
      liveSessions: enrichedAssignments.filter((x) => x.isLiveSession).length,
    };
  }, [enrichedAssignments]);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedAssignments.filter(({ record, effectiveStatus }) => {
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        (record.userName || '').toLowerCase().includes(q) ||
        (record.username || '').toLowerCase().includes(q) ||
        (record.userPublicId || '').toLowerCase().includes(q) ||
        (record.uid || '').toLowerCase().includes(q) ||
        (record.userEmail || '').toLowerCase().includes(q)
      );
    });
  }, [enrichedAssignments, statusFilter, searchQuery]);

  const sortedTickets = useMemo(() => {
    return [...supportTickets]
      .filter((t) => t && t.id && !t.isDeleted)
      .sort((a, b) => {
        const ta = resolveTimestampMs(a.updated_at || a.created_at) || 0;
        const tb = resolveTimestampMs(b.updated_at || b.created_at) || 0;
        return tb - ta;
      });
  }, [supportTickets]);

  const filterTicketPicker = (queryStr: string) => {
    const q = queryStr.trim().toLowerCase();
    if (!q) return sortedTickets.slice(0, 60);
    return sortedTickets
      .filter((t) => {
        const chatId = formatSupportChatId(t).toLowerCase();
        return (
          String(t.id || '').toLowerCase().includes(q) ||
          String(t.userId || '').toLowerCase().includes(q) ||
          String(t.userName || t.guestName || '').toLowerCase().includes(q) ||
          String(t.userEmail || t.guestEmail || '').toLowerCase().includes(q) ||
          chatId.includes(q)
        );
      })
      .slice(0, 60);
  };

  const renderPermissionMatrix = (
    isFull: boolean,
    setIsFull: (val: boolean) => void,
    permsMap: AdminPermissionsMap,
    setPermsMap: React.Dispatch<React.SetStateAction<AdminPermissionsMap>>,
    curSupportScope: SupportConversationScope,
    setCurSupportScope: (val: SupportConversationScope) => void,
    curTicketIds: string[],
    setCurTicketIds: React.Dispatch<React.SetStateAction<string[]>>,
    curTicketSearch: string,
    setCurTicketSearch: (val: string) => void,
    onApplySupportScope?: () => void
  ) => {
    const visibleTickets = filterTicketPicker(curTicketSearch);
    const supportModuleEnabled = isFull || permsMap.csupport_tickets?.enabled === true;

    return (
      <div className="space-y-5">
        <div
          className={cn(
            'p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3',
            isLight
              ? 'bg-emerald-50/70 border-emerald-200'
              : 'bg-aura-lime/5 border-aura-lime/25'
          )}
        >
          <div>
            <p className={cn('text-xs font-black uppercase tracking-wider', isLight ? 'text-slate-900' : 'text-white')}>
              Full Admin Access
            </p>
            <p className={cn('text-[11px]', isLight ? 'text-slate-600' : 'text-aura-muted')}>
              Grants all platform modules and actions (excluding Administration Portal authority).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                const next = !isFull;
                setIsFull(next);
                if (next) {
                  setPermsMap(createFullPermissionsMap());
                  setCurSupportScope('all');
                }
              }}
              className={cn(
                'px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap cursor-pointer',
                isFull
                  ? isLight
                    ? 'bg-[#009e42] text-white'
                    : 'bg-aura-lime text-aura-black'
                  : isLight
                  ? 'bg-white border border-slate-300 text-slate-700 hover:bg-slate-100'
                  : 'bg-white/10 border border-white/10 text-white hover:bg-white/15'
              )}
            >
              {isFull ? 'Full Access ON' : 'Full Access OFF'}
            </button>
          </div>
        </div>

        {!isFull && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={cn('text-[10px] font-black uppercase tracking-widest', isLight ? 'text-slate-600' : 'text-aura-muted')}>
                Module & Action Permissions
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setPermsMap(createFullPermissionsMap())}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                    isLight
                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                  )}
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const viewOnly: AdminPermissionsMap = {};
                    ADMIN_MODULE_CATALOG.forEach((m) => {
                      viewOnly[m.key] = {
                        enabled: true,
                        actions: { view: true },
                      };
                    });
                    setPermsMap(viewOnly);
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                    isLight
                      ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                      : 'bg-white/5 border-white/10 text-white/80 hover:bg-white/10'
                  )}
                >
                  View Only All
                </button>
                <button
                  type="button"
                  onClick={() => setPermsMap(createEmptyPermissionsMap())}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                    isLight
                      ? 'bg-white border-slate-200 text-red-600 hover:bg-red-50'
                      : 'bg-white/5 border-white/10 text-red-400 hover:bg-red-500/10'
                  )}
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[380px] overflow-y-auto pr-1">
              {ADMIN_MODULE_CATALOG.map((mod) => {
                const modState = permsMap[mod.key];
                const enabled = modState?.enabled === true;
                return (
                  <div
                    key={mod.key}
                    className={cn(
                      'p-3.5 rounded-2xl border transition-all space-y-2.5',
                      enabled
                        ? isLight
                          ? 'bg-emerald-50/50 border-emerald-300'
                          : 'bg-aura-lime/[0.06] border-aura-lime/35'
                        : isLight
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-white/[0.02] border-white/10'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={cn('text-xs font-black truncate', isLight ? 'text-slate-900' : 'text-white')}>
                          {mod.label}
                        </p>
                        <p className={cn('text-[10px] line-clamp-1', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                          {mod.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleModuleEnabled(setPermsMap, mod.key)}
                        className={cn(
                          'px-2.5 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider shrink-0 cursor-pointer transition-colors',
                          enabled
                            ? isLight
                              ? 'bg-[#009e42] text-white'
                              : 'bg-aura-lime text-aura-black'
                            : isLight
                            ? 'bg-white border border-slate-300 text-slate-600'
                            : 'bg-white/10 text-white/60'
                        )}
                      >
                        {enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {mod.actions.map((act) => {
                        const actActive = enabled && Boolean(modState?.actions?.[act]);
                        return (
                          <button
                            key={act}
                            type="button"
                            onClick={() => toggleModuleAction(setPermsMap, mod.key, act)}
                            className={cn(
                              'px-2 py-1 rounded-md text-[9px] font-bold uppercase tracking-wider border transition-all whitespace-nowrap cursor-pointer',
                              actActive
                                ? isLight
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-aura-lime/20 text-aura-lime border-aura-lime/40'
                                : isLight
                                ? 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'
                                : 'bg-black/30 text-white/50 border-white/10 hover:text-white'
                            )}
                          >
                            {ADMIN_ACTION_LABELS[act]}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {supportModuleEnabled && (
              <div
                className={cn(
                  'p-4 rounded-2xl border space-y-3',
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.03] border-white/10'
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare size={15} className={isLight ? 'text-[#009e42]' : 'text-aura-lime'} />
                    <span className={cn('text-xs font-black uppercase tracking-wider', isLight ? 'text-slate-900' : 'text-white')}>
                      Support Conversations Scope
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { key: 'all', label: 'All Conversations' },
                        { key: 'selected', label: 'Only Selected' },
                        { key: 'none', label: 'No Access' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setCurSupportScope(opt.key)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider border whitespace-nowrap cursor-pointer transition-all',
                          curSupportScope === opt.key
                            ? isLight
                              ? 'bg-[#009e42] text-white border-[#009e42]'
                              : 'bg-aura-lime text-aura-black border-aura-lime'
                            : isLight
                            ? 'bg-white border-slate-200 text-slate-700'
                            : 'bg-white/5 border-white/10 text-white/70'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {curSupportScope === 'selected' && (
                  <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative flex-1">
                        <Search
                          size={14}
                          className={cn(
                            'absolute left-3 top-1/2 -translate-y-1/2',
                            isLight ? 'text-slate-400' : 'text-white/40'
                          )}
                        />
                        <input
                          type="text"
                          value={curTicketSearch}
                          onChange={(e) => setCurTicketSearch(e.target.value)}
                          placeholder="Search by customer name, User ID, Chat ID, or Ticket ID..."
                          className={cn(
                            'w-full pl-9 pr-3 py-2 rounded-xl border text-xs outline-none',
                            isLight
                              ? 'bg-white border-slate-200 text-slate-900 focus:border-[#009e42]'
                              : 'bg-black/40 border-white/10 text-white focus:border-aura-lime'
                          )}
                        />
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className={cn('text-[10px] font-bold px-2.5 py-1 rounded-lg', isLight ? 'bg-slate-200 text-slate-800' : 'bg-white/10 text-aura-lime')}>
                          {curTicketIds.length} Selected
                        </span>
                        {onApplySupportScope && (
                          <button
                            type="button"
                            onClick={onApplySupportScope}
                            className={cn(
                              'px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap cursor-pointer',
                              isLight
                                ? 'bg-[#009e42] text-white'
                                : 'bg-aura-lime text-aura-black'
                            )}
                          >
                            Apply Access
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
                      {visibleTickets.length === 0 ? (
                        <p className={cn('text-xs text-center py-4', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                          No matching support conversations found.
                        </p>
                      ) : (
                        visibleTickets.map((t) => {
                          const isChecked = curTicketIds.includes(t.id);
                          const chatCode = formatSupportChatId(t);
                          return (
                            <label
                              key={t.id}
                              className={cn(
                                'flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition-colors',
                                isChecked
                                  ? isLight
                                    ? 'bg-emerald-50 border-emerald-300'
                                    : 'bg-aura-lime/10 border-aura-lime/40'
                                  : isLight
                                  ? 'bg-white border-slate-200 hover:bg-slate-50'
                                  : 'bg-black/25 border-white/10 hover:bg-white/[0.04]'
                              )}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={() => {
                                    setCurTicketIds((prev) =>
                                      prev.includes(t.id)
                                        ? prev.filter((id) => id !== t.id)
                                        : [...prev, t.id]
                                    );
                                  }}
                                  className="rounded accent-emerald-600 w-4 h-4 shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className={cn('text-xs font-bold truncate', isLight ? 'text-slate-900' : 'text-white')}>
                                    {t.userName || t.guestName || 'Customer'} •{' '}
                                    <span className="font-mono text-[10px] opacity-80">{chatCode}</span>
                                  </p>
                                  <p className={cn('text-[10px] font-mono truncate', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                                    UID: {t.userId || 'guest'} | Ticket: {t.id}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={cn(
                                  'text-[9px] font-black uppercase px-2 py-0.5 rounded-md shrink-0',
                                  isLight ? 'bg-slate-100 text-slate-600' : 'bg-white/10 text-white/70'
                                )}
                              >
                                {t.status || 'open'}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    );
  };

  const statusBadgeClass = (status: AdminAssignmentStatus) => {
    if (status === 'active') {
      return isLight
        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
    }
    if (status === 'expired') {
      return isLight
        ? 'bg-amber-100 text-amber-800 border-amber-300'
        : 'bg-amber-500/15 text-amber-400 border-amber-500/30';
    }
    if (status === 'terminated') {
      return isLight
        ? 'bg-orange-100 text-orange-800 border-orange-300'
        : 'bg-orange-500/15 text-orange-400 border-orange-500/30';
    }
    return isLight
      ? 'bg-red-100 text-red-700 border-red-300'
      : 'bg-red-500/15 text-red-400 border-red-500/30';
  };

  // Guard: Administration Portal is strictly Primary Cipher Admin only (placed after all hooks)
  if (!isPrimaryCipher) {
    return null;
  }

  return (
    <section
      data-testid="administration-portal"
      className={cn(
        'p-6 sm:p-8 rounded-[32px] border space-y-6 transition-colors',
        isLight
          ? 'bg-white border-slate-200 text-slate-900 shadow-sm'
          : 'bg-white/5 border-white/10 text-white'
      )}
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'p-3 rounded-2xl',
              isLight ? 'bg-emerald-50 text-[#009e42]' : 'bg-aura-lime/15 text-aura-lime'
            )}
          >
            <ShieldCheck size={22} />
          </div>
          <div>
            <h3 className={cn('text-base sm:text-lg font-black uppercase tracking-wider', isLight ? 'text-slate-900' : 'text-white')}>
              Administration Portal
            </h3>
            <p className={cn('text-[11px] font-medium', isLight ? 'text-slate-500' : 'text-aura-muted')}>
              Assign scoped admin access, durations, support conversations, and active sessions.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'assign', label: 'Assign Admin', icon: UserPlus },
              { id: 'directory', label: `Admins (${counts.all})`, icon: Shield },
              { id: 'sessions', label: `Sessions (${counts.liveSessions})`, icon: KeyRound },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = portalTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPortalTab(t.id)}
                className={cn(
                  'px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 border transition-all whitespace-nowrap cursor-pointer',
                  active
                    ? isLight
                      ? 'bg-[#009e42] text-white border-[#009e42]'
                      : 'bg-aura-lime text-aura-black border-aura-lime'
                    : isLight
                    ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    : 'bg-white/[0.04] text-white/80 border-white/10 hover:bg-white/10'
                )}
              >
                <Icon size={13} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Quick Counters */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {(
          [
            { key: 'active', label: 'Active', val: counts.active, tone: 'emerald' },
            { key: 'expired', label: 'Expired', val: counts.expired, tone: 'amber' },
            { key: 'deactivated', label: 'Deactivated', val: counts.deactivated, tone: 'red' },
            { key: 'terminated', label: 'Terminated', val: counts.terminated, tone: 'orange' },
            { key: 'sessions', label: 'Live Sessions', val: counts.liveSessions, tone: 'blue' },
          ] as const
        ).map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => {
              if (c.key === 'sessions') {
                setPortalTab('sessions');
              } else {
                setStatusFilter(c.key);
                setPortalTab('directory');
              }
            }}
            className={cn(
              'p-3 rounded-2xl border text-left transition-all cursor-pointer',
              isLight
                ? 'bg-slate-50/90 border-slate-200 hover:border-slate-300'
                : 'bg-white/[0.02] border-white/10 hover:border-white/20'
            )}
          >
            <p className={cn('text-lg font-black font-mono', isLight ? 'text-slate-900' : 'text-white')}>
              {c.val}
            </p>
            <p className={cn('text-[10px] font-bold uppercase tracking-wider', isLight ? 'text-slate-500' : 'text-aura-muted')}>
              {c.label}
            </p>
          </button>
        ))}
      </div>

      {/* TAB 1: ASSIGN ADMIN */}
      {portalTab === 'assign' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <label className={cn('text-[11px] font-black uppercase tracking-wider block', isLight ? 'text-slate-700' : 'text-white/80')}>
              User ID Lookup
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={userIdInput}
                onChange={(e) => {
                  setUserIdInput(e.target.value);
                  setVerifyError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleVerifyUser();
                }}
                placeholder="Enter registered User ID (e.g. CGA123456 or UID)..."
                className={cn(
                  'flex-1 px-4 py-3 rounded-2xl border text-xs font-mono outline-none',
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#009e42]'
                    : 'bg-black/40 border-white/10 text-white focus:border-aura-lime'
                )}
              />
              <button
                type="button"
                disabled={isVerifyingUser}
                onClick={handleVerifyUser}
                className={cn(
                  'px-5 py-3 rounded-2xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50',
                  isLight
                    ? 'bg-[#009e42] text-white hover:bg-[#008236]'
                    : 'bg-aura-lime text-aura-black hover:bg-lime-400'
                )}
              >
                {isVerifyingUser ? <RefreshCw size={14} className="animate-spin" /> : <UserCheck size={14} />}
                <span>Verify User</span>
              </button>
            </div>

            {verifyError && (
              <div
                className={cn(
                  'p-3 rounded-xl border text-xs font-semibold flex items-center gap-2',
                  isLight
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-red-500/10 border-red-500/30 text-red-400'
                )}
              >
                <ShieldAlert size={15} className="shrink-0" />
                <span>{verifyError}</span>
              </div>
            )}
          </div>

          {verifiedUser && (
            <div className="space-y-6">
              {/* Verified User Preview Card */}
              <div
                className={cn(
                  'p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4',
                  isLight
                    ? 'bg-slate-50 border-slate-200'
                    : 'bg-white/[0.03] border-white/10'
                )}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  {verifiedUser.photoURL ? (
                    <img
                      src={verifiedUser.photoURL}
                      alt={verifiedUser.name}
                      className="w-12 h-12 rounded-2xl object-cover border border-emerald-500/30 shrink-0"
                    />
                  ) : (
                    <div
                      className={cn(
                        'w-12 h-12 rounded-2xl flex items-center justify-center font-black text-base shrink-0',
                        isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-aura-lime/15 text-aura-lime'
                      )}
                    >
                      {verifiedUser.name?.[0]?.toUpperCase() || 'U'}
                    </div>
                  )}
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className={cn('text-sm font-black truncate', isLight ? 'text-slate-900' : 'text-white')}>
                        {verifiedUser.name}
                      </p>
                      <span className={cn('text-[10px] font-mono', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                        @{verifiedUser.username}
                      </span>
                      <span
                        className={cn(
                          'text-[9px] font-black uppercase px-2 py-0.5 rounded-md border',
                          verifiedUser.banned || verifiedUser.suspended
                            ? 'bg-red-500/15 text-red-500 border-red-500/30'
                            : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                        )}
                      >
                        {verifiedUser.banned
                          ? 'Banned'
                          : verifiedUser.suspended
                          ? 'Suspended'
                          : 'Verified Active'}
                      </span>
                    </div>
                    <p className={cn('text-[11px] truncate', isLight ? 'text-slate-600' : 'text-white/75')}>
                      {verifiedUser.email} • {verifiedUser.countryName}
                    </p>
                    <p className={cn('text-[10px] font-mono truncate', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                      {verifiedUser.publicId && verifiedUser.publicId !== verifiedUser.uid
                        ? `User ID: ${verifiedUser.publicId} • UID: ${verifiedUser.uid}`
                        : `UID: ${verifiedUser.uid}`}
                    </p>
                  </div>
                </div>

                {existingAssignmentForVerified && (
                  <button
                    type="button"
                    onClick={() => {
                      setPortalTab('directory');
                      setSearchQuery(verifiedUser.uid);
                    }}
                    className={cn(
                      'px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider whitespace-nowrap cursor-pointer border',
                      isLight
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                    )}
                  >
                    Manage Existing
                  </button>
                )}
              </div>

              {existingAssignmentForVerified && (
                <div
                  className={cn(
                    'p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between gap-3',
                    isLight
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  )}
                >
                  <span>
                    This user already has an administrative record ({computeEffectiveAdminStatus(existingAssignmentForVerified, nowMs)}). Edit, extend, or reactivate it in the Admins directory.
                  </span>
                </div>
              )}

              {!existingAssignmentForVerified && (
                <>
                  {/* Access Duration */}
                  <div className="space-y-3">
                    <label className={cn('text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5', isLight ? 'text-slate-700' : 'text-white/80')}>
                      <Clock size={14} /> Access Duration
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {DURATION_PRESET_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setDurationPreset(opt.value)}
                          className={cn(
                            'px-3.5 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all whitespace-nowrap cursor-pointer',
                            durationPreset === opt.value
                              ? isLight
                                ? 'bg-[#009e42] text-white border-[#009e42]'
                                : 'bg-aura-lime text-aura-black border-aura-lime'
                              : isLight
                              ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              : 'bg-white/[0.03] text-white/80 border-white/10 hover:bg-white/10'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {durationPreset === 'custom' && (
                      <input
                        type="datetime-local"
                        value={customExpiresInput}
                        onChange={(e) => setCustomExpiresInput(e.target.value)}
                        className={cn(
                          'w-full sm:w-auto px-4 py-2.5 rounded-xl border text-xs font-mono outline-none',
                          isLight
                            ? 'bg-slate-50 border-slate-200 text-slate-900'
                            : 'bg-black/40 border-white/10 text-white'
                        )}
                      />
                    )}
                  </div>

                  {/* Granular Permissions */}
                  {renderPermissionMatrix(
                    fullAccess,
                    setFullAccess,
                    permissions,
                    setPermissions,
                    supportScope,
                    setSupportScope,
                    selectedTicketIds,
                    setSelectedTicketIds,
                    ticketPickerSearch,
                    setTicketPickerSearch
                  )}

                  {/* Activate Submit */}
                  <div className="flex justify-end pt-3 border-t border-slate-200 dark:border-white/10">
                    <button
                      type="button"
                      disabled={isActivating}
                      onClick={handleActivateAssignment}
                      className={cn(
                        'px-6 py-3 rounded-2xl text-xs font-black uppercase tracking-widest flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-50',
                        isLight
                          ? 'bg-[#009e42] text-white hover:bg-[#008236]'
                          : 'bg-aura-lime text-aura-black hover:bg-lime-400'
                      )}
                    >
                      {isActivating ? <RefreshCw size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                      <span>Activate</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ADMIN DIRECTORY */}
      {portalTab === 'directory' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 justify-between">
            <div className="relative flex-1">
              <Search
                size={15}
                className={cn(
                  'absolute left-3.5 top-1/2 -translate-y-1/2',
                  isLight ? 'text-slate-400' : 'text-white/40'
                )}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search admins by Name, Username, User ID, or Email..."
                className={cn(
                  'w-full pl-10 pr-4 py-2.5 rounded-xl border text-xs outline-none',
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#009e42]'
                    : 'bg-black/40 border-white/10 text-white focus:border-aura-lime'
                )}
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active' },
                  { id: 'expired', label: 'Expired' },
                  { id: 'deactivated', label: 'Deactivated' },
                  { id: 'terminated', label: 'Terminated' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={cn(
                    'px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border whitespace-nowrap cursor-pointer transition-all',
                    statusFilter === f.id
                      ? isLight
                        ? 'bg-[#009e42] text-white border-[#009e42]'
                        : 'bg-aura-lime text-aura-black border-aura-lime'
                      : isLight
                      ? 'bg-slate-50 text-slate-700 border-slate-200'
                      : 'bg-white/[0.03] text-white/75 border-white/10'
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {filteredDirectory.length === 0 ? (
            <div
              className={cn(
                'p-10 rounded-2xl border text-center text-xs font-bold uppercase tracking-widest',
                isLight ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-white/[0.02] border-white/10 text-aura-muted'
              )}
            >
              No delegated admin records match the current filter.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDirectory.map(({ record, effectiveStatus, isLiveSession }) => (
                <div
                  key={record.uid}
                  className={cn(
                    'p-4 rounded-2xl border space-y-3 transition-colors',
                    isLight
                      ? 'bg-slate-50/80 border-slate-200'
                      : 'bg-white/[0.02] border-white/10'
                  )}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {record.photoURL ? (
                        <img
                          src={record.photoURL}
                          alt={record.userName}
                          className="w-11 h-11 rounded-xl object-cover border border-white/10 shrink-0"
                        />
                      ) : (
                        <div
                          className={cn(
                            'w-11 h-11 rounded-xl flex items-center justify-center font-black text-sm shrink-0',
                            isLight ? 'bg-emerald-100 text-emerald-700' : 'bg-aura-lime/15 text-aura-lime'
                          )}
                        >
                          {record.userName?.[0]?.toUpperCase() || 'A'}
                        </div>
                      )}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cn('text-sm font-black truncate', isLight ? 'text-slate-900' : 'text-white')}>
                            {record.userName}
                          </span>
                          <span className={cn('text-[10px] font-mono', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                            @{record.username || 'user'}
                          </span>
                          <span
                            className={cn(
                              'text-[9px] font-black uppercase px-2 py-0.5 rounded-md border',
                              statusBadgeClass(effectiveStatus)
                            )}
                          >
                            {effectiveStatus}
                          </span>
                          {isLiveSession && (
                            <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-500 border border-blue-500/30">
                              Live Session
                            </span>
                          )}
                        </div>
                        <p className={cn('text-[10px] font-mono truncate', isLight ? 'text-slate-600' : 'text-white/70')}>
                          {record.userEmail} • UID: {record.uid}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openModalForRecord(record, 'edit')}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                          isLight
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-white/5 border-white/10 text-white/85 hover:bg-white/10'
                        )}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => openModalForRecord(record, 'permissions')}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                          isLight
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-white/5 border-white/10 text-white/85 hover:bg-white/10'
                        )}
                      >
                        Permissions
                      </button>
                      <button
                        type="button"
                        onClick={() => openModalForRecord(record, 'extend')}
                        className={cn(
                          'px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                          isLight
                            ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                            : 'bg-white/5 border-white/10 text-white/85 hover:bg-white/10'
                        )}
                      >
                        Extend
                      </button>
                      {effectiveStatus === 'active' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleTerminateSession(record)}
                            className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 whitespace-nowrap cursor-pointer"
                          >
                            Terminate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeactivateAdmin(record)}
                            className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 whitespace-nowrap cursor-pointer"
                          >
                            Deactivate
                          </button>
                        </>
                      )}
                      {effectiveStatus !== 'active' && (
                        <button
                          type="button"
                          onClick={() => handleReactivateAdmin(record)}
                          className={cn(
                            'px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                            isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                          )}
                        >
                          Reactivate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openModalForRecord(record, 'delete')}
                        className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500 hover:text-white whitespace-nowrap cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-200 dark:border-white/10 text-[10px]">
                    <div>
                      <span className={isLight ? 'text-slate-500 block' : 'text-aura-muted block'}>Assigned</span>
                      <span className="font-mono font-bold">
                        {record.assignedAtMs ? new Date(record.assignedAtMs).toLocaleDateString() : 'N/A'}
                      </span>
                    </div>
                    <div>
                      <span className={isLight ? 'text-slate-500 block' : 'text-aura-muted block'}>Duration / Expiry</span>
                      <span className="font-mono font-bold">
                        {record.isUnlimited
                          ? 'Unlimited'
                          : record.expiresAtMs
                          ? `${new Date(record.expiresAtMs).toLocaleString()} (${formatRemainingTime(record.expiresAtMs, false, nowMs)})`
                          : record.durationLabel}
                      </span>
                    </div>
                    <div>
                      <span className={isLight ? 'text-slate-500 block' : 'text-aura-muted block'}>Permissions</span>
                      <span className="font-bold truncate block">{summarizePermissions(record)}</span>
                    </div>
                    <div>
                      <span className={isLight ? 'text-slate-500 block' : 'text-aura-muted block'}>Support Scope</span>
                      <span className="font-bold">
                        {record.fullAccess || record.supportScope === 'all'
                          ? 'All Conversations'
                          : record.supportScope === 'selected'
                          ? `${record.allowedSupportTicketIds?.length || 0} Selected`
                          : 'None'}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SESSION MANAGEMENT & AUDIT LOGS */}
      {portalTab === 'sessions' && (
        <div className="space-y-6">
          <div className="space-y-3">
            <h4 className={cn('text-xs font-black uppercase tracking-wider', isLight ? 'text-slate-800' : 'text-white')}>
              Active & Recent Admin Sessions
            </h4>
            {enrichedAssignments.length === 0 ? (
              <p className={cn('text-xs py-6 text-center rounded-2xl border', isLight ? 'bg-slate-50 border-slate-200 text-slate-500' : 'bg-white/[0.02] border-white/10 text-aura-muted')}>
                No delegated admin sessions recorded yet.
              </p>
            ) : (
              <div className="space-y-2">
                {enrichedAssignments.map(({ record, effectiveStatus, session, isLiveSession }) => (
                  <div
                    key={record.uid}
                    className={cn(
                      'p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3',
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.02] border-white/10'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-black">{record.userName}</span>
                        <span className={cn('text-[9px] font-black uppercase px-2 py-0.5 rounded-md border', statusBadgeClass(effectiveStatus))}>
                          {effectiveStatus}
                        </span>
                        <span
                          className={cn(
                            'text-[9px] font-black uppercase px-2 py-0.5 rounded-md',
                            isLiveSession
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : 'bg-slate-200/70 dark:bg-white/10 text-slate-600 dark:text-white/60'
                          )}
                        >
                          {isLiveSession ? 'Active Now' : session?.state || 'Idle'}
                        </span>
                        <span className="text-[10px] font-mono opacity-60">v{record.sessionVersion || 1}</span>
                      </div>
                      <p className={cn('text-[10px] font-mono mt-0.5 truncate', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                        UID: {record.uid} • Last Ping:{' '}
                        {session?.lastSeenAtMs ? new Date(session.lastSeenAtMs).toLocaleString() : 'Never entered'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {effectiveStatus === 'active' && (
                        <button
                          type="button"
                          onClick={() => handleTerminateSession(record)}
                          className="px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400 hover:bg-orange-500/20 whitespace-nowrap cursor-pointer"
                        >
                          Terminate
                        </button>
                      )}
                      {effectiveStatus === 'active' ? (
                        <button
                          type="button"
                          onClick={() => handleDeactivateAdmin(record)}
                          className="px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 whitespace-nowrap cursor-pointer"
                        >
                          Deactivate
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleReactivateAdmin(record)}
                          className={cn(
                            'px-3 py-1.5 rounded-xl text-[10px] font-black uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                            isLight
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                          )}
                        >
                          Reactivate
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h4 className={cn('text-xs font-black uppercase tracking-wider', isLight ? 'text-slate-800' : 'text-white')}>
              Recent Admin Access Logs
            </h4>
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
              {accessLogs.length === 0 ? (
                <p className={cn('text-xs py-4 text-center', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                  No access events recorded yet.
                </p>
              ) : (
                accessLogs.map((log) => (
                  <div
                    key={log.id}
                    className={cn(
                      'p-2.5 rounded-xl border text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1',
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-white/[0.02] border-white/10'
                    )}
                  >
                    <div className="min-w-0">
                      <span className="font-black uppercase mr-2">{log.action.replace(/_/g, ' ')}</span>
                      <span className={isLight ? 'text-slate-700' : 'text-white/85'}>{log.summary}</span>
                      <p className={cn('text-[10px] font-mono truncate', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                        Target: {log.targetName || log.targetUid} • By: {log.actorEmail}
                      </p>
                    </div>
                    <span className={cn('text-[10px] font-mono shrink-0', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                      {new Date(log.createdAtMs).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALS: PERMISSIONS / EXTEND / EDIT / DELETE */}
      {editingRecord && modalMode && (
        <div
          className="fixed inset-0 z-[9999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={closeModal}
        >
          <div
            className={cn(
              'w-full max-w-3xl rounded-3xl border p-6 space-y-5 my-8',
              isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-[#0b0e14] border-white/15 text-white'
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-3">
              <div>
                <h4 className="text-sm font-black uppercase tracking-wider">
                  {modalMode === 'permissions' && `Permissions — ${editingRecord.userName}`}
                  {modalMode === 'extend' && `Extend Access — ${editingRecord.userName}`}
                  {modalMode === 'edit' && `Edit Assignment — ${editingRecord.userName}`}
                  {modalMode === 'delete' && `Delete Admin Record — ${editingRecord.userName}`}
                </h4>
                <p className={cn('text-[10px] font-mono', isLight ? 'text-slate-500' : 'text-aura-muted')}>
                  UID: {editingRecord.uid} • {editingRecord.userEmail}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {modalMode === 'permissions' && (
              <>
                {renderPermissionMatrix(
                  modalFullAccess,
                  setModalFullAccess,
                  modalPermissions,
                  setModalPermissions,
                  modalSupportScope,
                  setModalSupportScope,
                  modalTicketIds,
                  setModalTicketIds,
                  modalTicketSearch,
                  setModalTicketSearch,
                  handleSavePermissionsModal
                )}
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={closeModal}
                    className={cn(
                      'px-4 py-2 rounded-xl text-xs font-bold uppercase cursor-pointer',
                      isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-white'
                    )}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingModal}
                    onClick={handleSavePermissionsModal}
                    className={cn(
                      'px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50',
                      isLight ? 'bg-[#009e42] text-white' : 'bg-aura-lime text-aura-black'
                    )}
                  >
                    {isSavingModal ? 'Saving...' : 'Apply Access'}
                  </button>
                </div>
              </>
            )}

            {(modalMode === 'extend' || modalMode === 'edit') && (
              <>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-[11px] font-black uppercase tracking-wider block">
                      Access Duration
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {DURATION_PRESET_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setModalDurationPreset(opt.value)}
                          className={cn(
                            'px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border whitespace-nowrap cursor-pointer',
                            modalDurationPreset === opt.value
                              ? isLight
                                ? 'bg-[#009e42] text-white border-[#009e42]'
                                : 'bg-aura-lime text-aura-black border-aura-lime'
                              : isLight
                              ? 'bg-slate-50 text-slate-700 border-slate-200'
                              : 'bg-white/[0.04] text-white/80 border-white/10'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {modalDurationPreset === 'custom' && (
                    <input
                      type="datetime-local"
                      value={modalCustomExpires}
                      onChange={(e) => setModalCustomExpires(e.target.value)}
                      className={cn(
                        'w-full sm:w-auto px-4 py-2.5 rounded-xl border text-xs font-mono outline-none',
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-900'
                          : 'bg-black/40 border-white/10 text-white'
                      )}
                    />
                  )}

                  <div className="space-y-1.5">
                    <label className="text-[11px] font-black uppercase tracking-wider block">
                      Internal Note (optional)
                    </label>
                    <input
                      type="text"
                      value={modalNotes}
                      onChange={(e) => setModalNotes(e.target.value)}
                      placeholder="e.g., Support shift coverage..."
                      className={cn(
                        'w-full px-3.5 py-2.5 rounded-xl border text-xs outline-none',
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-900'
                          : 'bg-black/40 border-white/10 text-white'
                      )}
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={closeModal}
                    className={cn(
                      'px-4 py-2 rounded-xl text-xs font-bold uppercase cursor-pointer',
                      isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-white'
                    )}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingModal}
                    onClick={handleSaveExtendOrEditModal}
                    className={cn(
                      'px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer disabled:opacity-50',
                      isLight ? 'bg-[#009e42] text-white' : 'bg-aura-lime text-aura-black'
                    )}
                  >
                    {isSavingModal ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </>
            )}

            {modalMode === 'delete' && (
              <>
                <div
                  className={cn(
                    'p-4 rounded-2xl border space-y-2',
                    isLight
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-red-500/10 border-red-500/30 text-red-300'
                  )}
                >
                  <p className="text-xs font-bold">
                    This permanently deletes the administrative assignment for{' '}
                    <span className="font-black">{editingRecord.userName}</span>.
                  </p>
                  <p className="text-[11px] opacity-90">
                    Their ordinary user account, wallet balance, investments, and transactions will remain intact.
                  </p>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={closeModal}
                    className={cn(
                      'px-4 py-2 rounded-xl text-xs font-bold uppercase cursor-pointer',
                      isLight ? 'bg-slate-100 text-slate-700' : 'bg-white/10 text-white'
                    )}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSavingModal}
                    onClick={handleConfirmDeleteRecord}
                    className="px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider bg-red-600 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <Trash2 size={13} />
                    <span>{isSavingModal ? 'Deleting...' : 'Delete Record'}</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
