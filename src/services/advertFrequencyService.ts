import { collection, doc, getDocs, limit, query, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  AdvertRecord,
  computeSchedulingIntervalMs,
  sanitizeFirestoreValue,
} from '../types/advert';

export interface AdvertImpressionRecord {
  advertId: string;
  uid: string;
  lastDisplayedAtMs: number;
  nextEligibleAtMs: number;
  lastDismissedAtMs?: number;
  frequencyType: string;
  intervalMs: number;
  updatedAtMs: number;
}

const GUEST_ID_STORAGE_KEY = 'cga_adv_guest_browser_id_v1';
const IMPRESSION_CACHE_PREFIX = 'cga_adv_imp_v2';
const BROADCAST_CHANNEL_NAME = 'cga_advert_impressions_v1';

// Generated once per full browser page load; resets on F5/reload, persists across React re-renders and SPA navigation.
export const CURRENT_PAGE_LOAD_TOKEN = `load_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

// In-memory tracking for the active page load (prevents duplicate impression writes on re-renders & keeps dismissed adverts closed for current load)
const renderedInCurrentLoad = new Set<string>();
const dismissedInCurrentLoad = new Set<string>();
const inFlightFirestoreWrites = new Set<string>();

function sanitizeIdSegment(val: string): string {
  return String(val || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 120);
}

export function getOrCreateGuestBrowserId(): string {
  if (typeof window === 'undefined') return 'guest_ssr';
  try {
    const existing = window.localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (existing && /^guest_[a-zA-Z0-9_-]{8,80}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    const nextId = `guest_${rand}`;
    window.localStorage.setItem(GUEST_ID_STORAGE_KEY, nextId);
    return nextId;
  } catch {
    return `guest_${CURRENT_PAGE_LOAD_TOKEN}`;
  }
}

export function resolveAdvertActorKey(uid?: string | null): {
  isAuthenticated: boolean;
  uid: string;
  actorKey: string;
} {
  if (uid && uid.trim()) {
    return {
      isAuthenticated: true,
      uid: uid.trim(),
      actorKey: uid.trim(),
    };
  }
  const guestId = getOrCreateGuestBrowserId();
  return {
    isAuthenticated: false,
    uid: guestId,
    actorKey: guestId,
  };
}

function getCacheKey(actorKey: string, advertId: string): string {
  return `${IMPRESSION_CACHE_PREFIX}:${sanitizeIdSegment(actorKey)}:${sanitizeIdSegment(advertId)}`;
}

function getActorLoadKey(actorKey: string, advertId: string): string {
  return `${actorKey}::${advertId}`;
}

export function readCachedImpression(actorKey: string, advertId: string): AdvertImpressionRecord | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getCacheKey(actorKey, advertId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    if (String(parsed.advertId || '') !== advertId) return null;
    return {
      advertId,
      uid: String(parsed.uid || actorKey),
      lastDisplayedAtMs: Number(parsed.lastDisplayedAtMs) || 0,
      nextEligibleAtMs: Number(parsed.nextEligibleAtMs) || 0,
      lastDismissedAtMs: typeof parsed.lastDismissedAtMs === 'number' ? parsed.lastDismissedAtMs : undefined,
      frequencyType: String(parsed.frequencyType || 'every-refresh'),
      intervalMs: Number(parsed.intervalMs) || 0,
      updatedAtMs: Number(parsed.updatedAtMs) || 0,
    };
  } catch {
    return null;
  }
}

export function writeCachedImpression(actorKey: string, record: AdvertImpressionRecord): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getCacheKey(actorKey, record.advertId),
      JSON.stringify(sanitizeFirestoreValue(record))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function broadcastImpressionChange(actorKey: string, record: AdvertImpressionRecord, action: 'rendered' | 'dismissed'): void {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage({ actorKey, record, action, loadToken: CURRENT_PAGE_LOAD_TOKEN });
    channel.close();
  } catch {
    // Ignore BroadcastChannel errors in restricted contexts
  }
}

export function subscribeToImpressionUpdates(
  actorKey: string,
  onExternalUpdate: (advertId: string, record: AdvertImpressionRecord, action: 'rendered' | 'dismissed') => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  const prefix = `${IMPRESSION_CACHE_PREFIX}:${sanitizeIdSegment(actorKey)}:`;
  const handleStorage = (e: StorageEvent) => {
    if (!e.key || !e.key.startsWith(prefix) || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as AdvertImpressionRecord;
      if (parsed?.advertId) {
        onExternalUpdate(parsed.advertId, parsed, parsed.lastDismissedAtMs ? 'dismissed' : 'rendered');
      }
    } catch {
      // Ignore malformed storage event
    }
  };
  window.addEventListener('storage', handleStorage);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channel.onmessage = (evt) => {
        const msg = evt?.data;
        if (!msg || msg.actorKey !== actorKey || msg.loadToken === CURRENT_PAGE_LOAD_TOKEN) return;
        if (msg.record?.advertId) {
          onExternalUpdate(msg.record.advertId, msg.record, msg.action || 'rendered');
        }
      };
    } catch {
      channel = null;
    }
  }

  return () => {
    window.removeEventListener('storage', handleStorage);
    try {
      channel?.close();
    } catch {}
  };
}

export async function loadUserAdvertImpressions(
  uid: string
): Promise<Record<string, AdvertImpressionRecord>> {
  if (!uid || !uid.trim()) return {};
  const result: Record<string, AdvertImpressionRecord> = {};
  try {
    const q = query(collection(db, 'users', uid, 'advert_impressions'), limit(50));
    const snap = await getDocs(q);
    snap.forEach((docSnap) => {
      const data = docSnap.data();
      const advertId = String(data?.advertId || docSnap.id || '');
      if (!advertId) return;
      const rec: AdvertImpressionRecord = {
        advertId,
        uid: String(data?.uid || uid),
        lastDisplayedAtMs: Number(data?.lastDisplayedAtMs) || 0,
        nextEligibleAtMs: Number(data?.nextEligibleAtMs) || 0,
        lastDismissedAtMs: typeof data?.lastDismissedAtMs === 'number' ? data.lastDismissedAtMs : undefined,
        frequencyType: String(data?.frequencyType || 'every-refresh'),
        intervalMs: Number(data?.intervalMs) || 0,
        updatedAtMs: Number(data?.updatedAtMs) || 0,
      };
      result[advertId] = rec;
      const localCached = readCachedImpression(uid, advertId);
      if (!localCached || rec.updatedAtMs >= localCached.updatedAtMs) {
        writeCachedImpression(uid, rec);
      } else {
        result[advertId] = localCached;
      }
    });
  } catch (err) {
    console.warn('Could not load Firestore advert impressions, using local cache:', err);
  }
  return result;
}

export function isFloatingAdvertEligible(
  advert: AdvertRecord,
  actorKey: string,
  firestoreImpressions: Record<string, AdvertImpressionRecord>,
  nowMs: number = Date.now(),
  currentlyOpenAdvertId?: string | null
): boolean {
  // Never apply floating frequency gating to carousel banners
  if (advert.format === 'carousel') return true;
  if (advert.status !== 'published' || advert.active === false) return false;

  const loadKey = getActorLoadKey(actorKey, advert.id);
  // If user already dismissed this advert in the current page load, keep it hidden until next eligible cycle/refresh
  if (dismissedInCurrentLoad.has(loadKey)) return false;

  // Keep currently rendered advert open on screen until the user dismisses it or navigates/unmounts
  if (currentlyOpenAdvertId === advert.id && renderedInCurrentLoad.has(loadKey)) {
    return true;
  }

  const frequency = String(advert.scheduling?.type || 'every-refresh');

  // Every page refresh: eligible once per page load (until dismissed in this page load),
  // regardless of any previous timed interval history if admin changed frequency.
  if (frequency === 'every-refresh') {
    return true;
  }

  // Legacy 'every-login' support: treat per sessionStorage login session
  if (frequency === 'every-login') {
    if (typeof window !== 'undefined') {
      try {
        if (window.sessionStorage.getItem(`cga_adv_login_${actorKey}_${advert.id}`) === '1') {
          return false;
        }
      } catch {}
    }
    return true;
  }

  // Timed interval frequencies: 1h, 3h, 6h, 12h, 24h (once-daily), or custom-interval
  const intervalMs = computeSchedulingIntervalMs(advert.scheduling);
  if (intervalMs <= 0) return true;

  const fsRecord = firestoreImpressions[advert.id];
  const cachedRecord = readCachedImpression(actorKey, advert.id);
  const latestRecord =
    fsRecord && cachedRecord
      ? fsRecord.updatedAtMs >= cachedRecord.updatedAtMs
        ? fsRecord
        : cachedRecord
      : fsRecord || cachedRecord;

  if (!latestRecord || !latestRecord.lastDisplayedAtMs) {
    return true;
  }

  // Always compute eligibility dynamically using the latest admin-configured intervalMs
  const nextEligibleAt = latestRecord.lastDisplayedAtMs + intervalMs;
  return nowMs >= nextEligibleAt;
}

export function markAdvertDismissedLocally(advertId: string, actorKey: string): void {
  dismissedInCurrentLoad.add(getActorLoadKey(actorKey, advertId));
}

export function resetInMemoryImpressionStateForTests(): void {
  renderedInCurrentLoad.clear();
  dismissedInCurrentLoad.clear();
  inFlightFirestoreWrites.clear();
}

export async function recordAdvertRendered(
  advert: AdvertRecord,
  actor: { isAuthenticated: boolean; uid: string; actorKey: string },
  nowMs: number = Date.now()
): Promise<AdvertImpressionRecord | null> {
  if (advert.format === 'carousel') return null;

  const loadKey = getActorLoadKey(actor.actorKey, advert.id);
  // Deduplicate repeated renders / StrictMode double-effects in the same page load
  if (renderedInCurrentLoad.has(loadKey)) {
    return readCachedImpression(actor.actorKey, advert.id);
  }
  renderedInCurrentLoad.add(loadKey);

  const frequency = String(advert.scheduling?.type || 'every-refresh');
  const intervalMs = computeSchedulingIntervalMs(advert.scheduling);

  if (frequency === 'every-login' && typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`cga_adv_login_${actor.actorKey}_${advert.id}`, '1');
    } catch {}
  }

  // Check if another tab already recorded an impression very recently inside this interval
  const existingCached = readCachedImpression(actor.actorKey, advert.id);
  if (
    existingCached &&
    intervalMs > 0 &&
    existingCached.lastDisplayedAtMs > 0 &&
    nowMs - existingCached.lastDisplayedAtMs < Math.min(intervalMs, 10_000)
  ) {
    return existingCached;
  }

  const record: AdvertImpressionRecord = sanitizeFirestoreValue({
    advertId: advert.id,
    uid: actor.uid,
    lastDisplayedAtMs: nowMs,
    nextEligibleAtMs: intervalMs > 0 ? nowMs + intervalMs : nowMs,
    frequencyType: frequency,
    intervalMs,
    updatedAtMs: nowMs,
  });

  writeCachedImpression(actor.actorKey, record);
  broadcastImpressionChange(actor.actorKey, record, 'rendered');

  if (actor.isAuthenticated && /^[a-zA-Z0-9_-]{1,128}$/.test(advert.id)) {
    const writeKey = `${actor.uid}:${advert.id}:render`;
    if (!inFlightFirestoreWrites.has(writeKey)) {
      inFlightFirestoreWrites.add(writeKey);
      try {
        await setDoc(
          doc(db, 'users', actor.uid, 'advert_impressions', advert.id),
          record,
          { merge: true }
        );
      } catch (err) {
        console.warn('Could not persist advert impression to Firestore:', err);
      } finally {
        inFlightFirestoreWrites.delete(writeKey);
      }
    }
  }

  return record;
}

export async function recordAdvertDismissed(
  advert: AdvertRecord,
  actor: { isAuthenticated: boolean; uid: string; actorKey: string },
  nowMs: number = Date.now()
): Promise<AdvertImpressionRecord | null> {
  if (advert.format === 'carousel') return null;

  const loadKey = getActorLoadKey(actor.actorKey, advert.id);
  dismissedInCurrentLoad.add(loadKey);

  const frequency = String(advert.scheduling?.type || 'every-refresh');
  const intervalMs = computeSchedulingIntervalMs(advert.scheduling);
  const existing = readCachedImpression(actor.actorKey, advert.id);
  const lastDisplayedAtMs = existing?.lastDisplayedAtMs || nowMs;

  if (frequency === 'every-login' && typeof window !== 'undefined') {
    try {
      window.sessionStorage.setItem(`cga_adv_login_${actor.actorKey}_${advert.id}`, '1');
    } catch {}
  }

  const record: AdvertImpressionRecord = sanitizeFirestoreValue({
    advertId: advert.id,
    uid: actor.uid,
    lastDisplayedAtMs,
    nextEligibleAtMs: intervalMs > 0 ? lastDisplayedAtMs + intervalMs : nowMs,
    lastDismissedAtMs: nowMs,
    frequencyType: frequency,
    intervalMs,
    updatedAtMs: nowMs,
  });

  writeCachedImpression(actor.actorKey, record);
  broadcastImpressionChange(actor.actorKey, record, 'dismissed');

  if (actor.isAuthenticated && /^[a-zA-Z0-9_-]{1,128}$/.test(advert.id)) {
    try {
      await setDoc(
        doc(db, 'users', actor.uid, 'advert_impressions', advert.id),
        record,
        { merge: true }
      );
    } catch (err) {
      console.warn('Could not persist advert dismissal to Firestore:', err);
    }
  }

  return record;
}
