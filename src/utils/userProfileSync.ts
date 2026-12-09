import { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { COUNTRIES } from '../constants/countries';
import { db, fetchUserDocStatusRest, upsertUserDocRest } from '../lib/firebase';
import { broadcastActivity } from '../lib/activity_logger';
import { normalizePhoneNumber } from './phone';
import { resolveUserProfilePhoto } from './profilePhoto';
import {
  buildUserIdMigrationPatch,
  collectUserLegacyIds,
  generateCanonicalPublicId,
  isCanonicalPublicId,
} from './userId';

export interface ConfirmedCountryInfo {
  countryName: string;
  countryCode: string;
  countryFlag: string;
}

const CIPHER_EMAILS = [
  'support@tavariwave.network',
  'contact.cga.usa@gmail.com',
  'tavariwavenetwork@gmail.com',
  'unusualactivitiesteam@gmail.com',
];
const CIPHER_UID = '3yV3rfcUzob5v9ltfVcMw0PL6tQ2';

function isCipherUserAccount(u: FirebaseUser): boolean {
  if (u.uid === CIPHER_UID) return true;
  if (u.email && CIPHER_EMAILS.includes(u.email.toLowerCase())) return true;
  return false;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/**
 * Matches a country name or ISO code against the canonical COUNTRIES table.
 */
export function resolveCanonicalCountry(
  countryNameInput?: string | null,
  countryCodeInput?: string | null,
  countryFlagInput?: string | null
): ConfirmedCountryInfo | null {
  const rawName = String(countryNameInput || '').trim();
  const rawCode = String(countryCodeInput || '').trim().toUpperCase();
  const rawFlag = String(countryFlagInput || '').trim();

  if (rawCode) {
    const byCode = COUNTRIES.find((c) => c.code.toUpperCase() === rawCode);
    if (byCode) {
      return {
        countryName: byCode.name,
        countryCode: byCode.code,
        countryFlag: byCode.flag,
      };
    }
  }

  if (rawName) {
    const lower = rawName.toLowerCase();
    const byName = COUNTRIES.find((c) => c.name.toLowerCase() === lower);
    if (byName) {
      return {
        countryName: byName.name,
        countryCode: byName.code,
        countryFlag: byName.flag,
      };
    }
    if (rawName.length === 2) {
      const byIso = COUNTRIES.find((c) => c.code.toUpperCase() === rawName.toUpperCase());
      if (byIso) {
        return {
          countryName: byIso.name,
          countryCode: byIso.code,
          countryFlag: byIso.flag,
        };
      }
    }
    return {
      countryName: rawName,
      countryCode: rawCode || '',
      countryFlag: rawFlag || '',
    };
  }

  return null;
}

/**
 * Reads the user's confirmed signup country from cga_signup_country (or legacy selected_country).
 */
export function readConfirmedSignupCountry(): ConfirmedCountryInfo | null {
  if (typeof window === 'undefined') return null;
  const keys = ['cga_signup_country', 'selected_country'];

  for (const key of keys) {
    for (const storage of [localStorage, sessionStorage]) {
      try {
        const raw = storage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        const resolved = resolveCanonicalCountry(
          parsed?.countryName || parsed?.country || parsed?.name,
          parsed?.countryCode || parsed?.country_code || parsed?.code,
          parsed?.countryFlag || parsed?.country_flag || parsed?.flag
        );
        if (resolved) return resolved;
      } catch {
        // Ignore malformed storage entry
      }
    }
  }
  return null;
}

/**
 * Writes phone -> email mapping consistently across both cache keys used across the app.
 */
export function cachePhoneEmailPair(normalizedPhone: string, cleanEmail: string) {
  if (!normalizedPhone || !cleanEmail || typeof window === 'undefined') return;
  const emailLower = cleanEmail.trim().toLowerCase();
  for (const key of ['cga_phone_email_cache', 'cga_phone_email_cache_v1']) {
    try {
      const raw = localStorage.getItem(key);
      const map = raw ? JSON.parse(raw) : {};
      map[normalizedPhone] = emailLower;
      localStorage.setItem(key, JSON.stringify(map));
    } catch {
      // Ignore quota errors
    }
  }
}

/**
 * Looks up a cached phone number for an email across both phone-email cache keys.
 */
export function lookupCachedPhoneForEmail(email: string): string {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || typeof window === 'undefined') return '';
  for (const key of ['cga_phone_email_cache', 'cga_phone_email_cache_v1']) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Record<string, string>;
      const matches = Object.entries(parsed)
        .filter(([, em]) => String(em || '').trim().toLowerCase() === cleanEmail)
        .map(([ph]) => ph);
      const found = matches.find((p) => p.startsWith('+')) || matches[0];
      if (found) return found;
    } catch {
      // Ignore parse errors
    }
  }
  return '';
}

function generateReferralCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

async function isCanonicalPublicIdTaken(candidateUpper: string, excludeUid?: string): Promise<boolean> {
  const cleanUpper = candidateUpper.trim().toUpperCase();
  const cleanLower = cleanUpper.toLowerCase();
  if (!cleanUpper) return true;

  try {
    const usersRef = collection(db, 'users');
    const checks = await Promise.all([
      withTimeout(getDocs(query(usersRef, where('public_id', '==', cleanUpper), limit(2))), 2500, 'ID check timeout').catch(() => null),
      withTimeout(getDocs(query(usersRef, where('public_id_lower', '==', cleanLower), limit(2))), 2500, 'ID lower check timeout').catch(() => null),
      withTimeout(getDocs(query(usersRef, where('legacy_public_ids', 'array-contains', cleanUpper), limit(2))), 2500, 'Legacy ID check timeout').catch(() => null),
    ]);

    for (const snap of checks) {
      if (!snap || snap.empty) continue;
      if (snap.docs.some((d) => !excludeUid || d.id !== excludeUid)) {
        return true;
      }
    }
  } catch {
    // Allow generated high-entropy ID if uniqueness check fails offline
  }
  return false;
}

export async function generateUniqueCanonicalPublicId(excludeUid?: string): Promise<string> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = generateCanonicalPublicId();
    const taken = await isCanonicalPublicIdTaken(candidate, excludeUid);
    if (!taken) return candidate;
  }
  return generateCanonicalPublicId();
}

export async function ensureCanonicalPublicIdForProfile(
  firebaseUser: FirebaseUser,
  profileData: Record<string, any> | null | undefined
): Promise<Record<string, any> | null> {
  const uid = firebaseUser?.uid;
  if (!uid || !profileData) return null;

  const existingRaw = String(profileData.public_id ?? '').trim().toUpperCase();
  let freshId: string | undefined;
  if (!isCanonicalPublicId(existingRaw)) {
    freshId = await generateUniqueCanonicalPublicId(uid);
  }

  const patch = buildUserIdMigrationPatch(profileData, () => freshId || generateCanonicalPublicId());
  if (!patch) return null;

  const userDocRef = doc(db, 'users', uid);
  const idToken = await firebaseUser.getIdToken().catch(() => undefined);
  try {
    await withTimeout(updateDoc(userDocRef, patch), 5000, 'Canonical ID update timeout');
  } catch {
    await upsertUserDocRest(uid, patch, idToken, 5000);
  }
  return patch;
}

export interface EnsureProfileOptions {
  pendingData?: any;
  selectedCountry?: {
    countryName?: string;
    countryCode?: string;
    countryFlag?: string;
    name?: string;
    code?: string;
    flag?: string;
  } | null;
  fullName?: string;
  username?: string;
  email?: string;
  phone?: string;
  referralCode?: string;
  broadcastSignup?: boolean;
}

export interface EnsureProfileResult {
  status: 'exists' | 'created' | 'deferred';
  profile?: Record<string, any>;
}

const syncInFlightByUid = new Map<string, Promise<EnsureProfileResult>>();

/**
 * Shared, idempotent Firestore user profile creator & verifier.
 * Guarantees:
 * - Never overwrites existing balances, plans, or investments.
 * - Uses both Firestore Client SDK and REST fallback so slow/international connections never silently abort.
 * - Preserves selected non-Nigeria countries faithfully without silently resetting to Nigeria.
 * - Syncs email_verified status whenever Firebase Auth emailVerified is true.
 */
export async function ensureUserProfileInFirestore(
  firebaseUser: FirebaseUser,
  options: EnsureProfileOptions = {}
): Promise<EnsureProfileResult> {
  const uid = firebaseUser?.uid;
  if (!uid) return { status: 'deferred' };

  const existingPromise = syncInFlightByUid.get(uid);
  if (existingPromise) {
    return existingPromise;
  }

  const task = (async (): Promise<EnsureProfileResult> => {
    try {
      const userDocRef = doc(db, 'users', uid);
      const idToken = await firebaseUser.getIdToken().catch(() => undefined);

      // Step 1: Authoritatively check whether users/{uid} already exists (SDK + REST fallback)
      let docExists = false;
      let existingData: Record<string, any> | null = null;
      let readConfirmedMissing = false;

      try {
        const snap = await withTimeout(getDoc(userDocRef), 6000, 'SDK profile read timeout');
        if (snap.exists()) {
          docExists = true;
          existingData = snap.data();
        } else {
          readConfirmedMissing = true;
        }
      } catch (sdkReadErr) {
        console.warn('[UserProfileSync] SDK read fallback to REST:', sdkReadErr);
        const restStatus = await fetchUserDocStatusRest(uid, idToken, 5000);
        if (restStatus.status === 'found') {
          docExists = true;
          existingData = restStatus.data;
        } else if (restStatus.status === 'not_found') {
          readConfirmedMissing = true;
        }
      }

      // If SDK returned not-found on fresh session, double check REST if uncertain? No, SDK getDoc hits server unless offline.
      if (!docExists && !readConfirmedMissing) {
        // Both SDK and REST failed to confirm whether the doc exists -> NEVER risk overwriting an existing account!
        return { status: 'deferred' };
      }

      // Step 2: Load any pending signup payload + country context
      let pendingData = options.pendingData;
      if (!pendingData && typeof window !== 'undefined') {
        try {
          const cachedStr = localStorage.getItem(`pending_signup_${uid}`);
          if (cachedStr) pendingData = JSON.parse(cachedStr);
        } catch {}
      }

      const resolvedCountry =
        resolveCanonicalCountry(
          pendingData?.country || pendingData?.countryName,
          pendingData?.country_code || pendingData?.countryCode,
          pendingData?.country_flag || pendingData?.countryFlag
        ) ||
        resolveCanonicalCountry(
          options.selectedCountry?.countryName || options.selectedCountry?.name,
          options.selectedCountry?.countryCode || options.selectedCountry?.code,
          options.selectedCountry?.countryFlag || options.selectedCountry?.flag
        ) ||
        readConfirmedSignupCountry();

      const isCipher = isCipherUserAccount(firebaseUser);
      const isGoogle = Boolean(firebaseUser.providerData?.some((p) => p.providerId === 'google.com'));
      const isPhoneAuth = Boolean(
        !isGoogle &&
          firebaseUser.phoneNumber &&
          firebaseUser.providerData?.some((p) => p.providerId === 'phone')
      );
      const authProvider = isGoogle ? 'google' : isPhoneAuth ? 'phone' : 'password';

      // Step 3: If document ALREADY exists, safely sync verification & any missing country metadata ONLY
      if (docExists && existingData) {
        const safeUpdates: Record<string, any> = {};
        if ((firebaseUser.emailVerified || isCipher) && existingData.email_verified !== true) {
          safeUpdates.email_verified = true;
        }
        const existingCountry = String(
          existingData.country ||
            existingData.countryName ||
            existingData.country_code ||
            existingData.countryCode ||
            ''
        ).trim();
        if (!existingCountry && resolvedCountry) {
          safeUpdates.country = resolvedCountry.countryName;
          safeUpdates.countryName = resolvedCountry.countryName;
          safeUpdates.country_code = resolvedCountry.countryCode;
          safeUpdates.countryCode = resolvedCountry.countryCode;
          safeUpdates.country_flag = resolvedCountry.countryFlag;
          safeUpdates.countryFlag = resolvedCountry.countryFlag;
        }
        if (!existingData.auth_provider) {
          safeUpdates.auth_provider = authProvider;
        }
        const existingUsernameLower = String(existingData.username || '').trim().toLowerCase();
        if (existingUsernameLower && existingData.username_lower !== existingUsernameLower) {
          safeUpdates.username_lower = existingUsernameLower;
        }
        const existingPhoto = resolveUserProfilePhoto(existingData, null);
        if (
          !existingPhoto &&
          existingData.photo_removed !== true &&
          firebaseUser.photoURL &&
          firebaseUser.photoURL.trim()
        ) {
          safeUpdates.photoURL = firebaseUser.photoURL.trim();
        }

        const existingPublicUpper = String(existingData.public_id ?? '').trim().toUpperCase();
        let nextGeneratedId: string | undefined;
        if (!isCanonicalPublicId(existingPublicUpper)) {
          nextGeneratedId = await generateUniqueCanonicalPublicId(uid);
        }
        const idPatch = buildUserIdMigrationPatch(
          existingData,
          () => nextGeneratedId || generateCanonicalPublicId()
        );
        if (idPatch) {
          Object.assign(safeUpdates, idPatch);
        }

        if (Object.keys(safeUpdates).length > 0) {
          safeUpdates.updated_at = new Date().toISOString();
          try {
            await withTimeout(updateDoc(userDocRef, safeUpdates), 5000, 'Profile sync update timeout');
          } catch {
            await upsertUserDocRest(uid, safeUpdates, idToken, 5000);
          }
        }

        if (existingUsernameLower) {
          const unameRef = doc(db, 'usernames', existingUsernameLower);
          getDoc(unameRef)
            .then((uSnap) => {
              if (!uSnap.exists()) {
                return setDoc(unameRef, {
                  uid,
                  username: existingUsernameLower,
                  createdAt: new Date().toISOString(),
                });
              }
            })
            .catch(() => {});
        }

        if (typeof window !== 'undefined') {
          try {
            localStorage.removeItem(`pending_signup_${uid}`);
          } catch {}
        }

        return { status: 'exists', profile: { ...existingData, ...safeUpdates } };
      }

      // Step 4: Document confirmed NOT to exist in Firestore -> Check historical ledger to preserve legacy accounts
      let hasHistoricalRecords = false;
      let existingInvsSum = 0;
      let earliestHistoricalDate: string | null = null;
      try {
        const [txSnap, invSnap] = await Promise.all([
          withTimeout(
            getDocs(query(collection(db, 'transactions'), where('user_id', '==', uid), limit(10))),
            4000,
            'History tx check timeout'
          ).catch(() => null),
          withTimeout(
            getDocs(query(collection(db, 'investments'), where('user_id', '==', uid))),
            4000,
            'History inv check timeout'
          ).catch(() => null),
        ]);

        if ((txSnap && !txSnap.empty) || (invSnap && !invSnap.empty)) {
          hasHistoricalRecords = true;
          if (invSnap) {
            existingInvsSum = invSnap.docs.reduce((sum, d) => sum + (Number(d.data().amount) || 0), 0);
          }
          txSnap?.docs.forEach((d) => {
            const c = d.data().created_at;
            if (c && (!earliestHistoricalDate || new Date(c).getTime() < new Date(earliestHistoricalDate).getTime())) {
              earliestHistoricalDate = c;
            }
          });
        }
      } catch (histErr) {
        console.warn('[UserProfileSync] Historical records audit note:', histErr);
      }

      // Step 5: Resolve Referral Code
      let referrerId: string | null = null;
      let referrerCodeValue: string | null = null;
      const rawRefCode = String(pendingData?.referralCode || options.referralCode || '')
        .trim()
        .toUpperCase();
      if (rawRefCode) {
        try {
          const snap = await withTimeout(
            getDocs(query(collection(db, 'users'), where('referral_code', '==', rawRefCode), limit(1))),
            4000,
            'Referral lookup timeout'
          );
          if (!snap.empty) {
            referrerId = snap.docs[0].id;
            referrerCodeValue = rawRefCode;
          }
        } catch (refErr) {
          console.warn('[UserProfileSync] Referral lookup note:', refErr);
        }
      }

      // Step 6: Build Complete Profile Document
      const resolvedEmail = String(pendingData?.email || options.email || firebaseUser.email || '')
        .trim()
        .toLowerCase();

      const countryName = resolvedCountry?.countryName || '';
      const countryCode = resolvedCountry?.countryCode || '';
      const countryFlag = resolvedCountry?.countryFlag || '';

      const rawPhoneInput = String(
        pendingData?.phone ||
          options.phone ||
          firebaseUser.phoneNumber ||
          (resolvedEmail ? lookupCachedPhoneForEmail(resolvedEmail) : '') ||
          ''
      ).trim();

      const resolvedPhone = rawPhoneInput
        ? countryCode
          ? normalizePhoneNumber(rawPhoneInput, countryCode)
          : rawPhoneInput.startsWith('+')
            ? rawPhoneInput
            : rawPhoneInput
        : '';

      if (resolvedPhone && resolvedEmail) {
        cachePhoneEmailPair(resolvedPhone, resolvedEmail);
      }

      const emailPrefix = resolvedEmail ? resolvedEmail.split('@')[0] : '';
      const resolvedName = isCipher
        ? 'Cipher'
        : String(
            pendingData?.fullName ||
              options.fullName?.trim() ||
              firebaseUser.displayName ||
              emailPrefix ||
              'CGA Partner'
          ).trim();

      const baseUsername = isCipher
        ? 'cipher_root'
        : String(
            pendingData?.username ||
              options.username?.trim().toLowerCase() ||
              emailPrefix.toLowerCase().replace(/[^a-z0-9_]/g, '') ||
              `user_${uid.substring(0, 6).toLowerCase()}`
          )
            .trim()
            .toLowerCase();

      let resolvedUsername = baseUsername;
      if (!isCipher && resolvedUsername) {
        try {
          const idxSnap = await withTimeout(
            getDoc(doc(db, 'usernames', resolvedUsername)),
            3000,
            'Username index check timeout'
          );
          if (idxSnap.exists() && String(idxSnap.data()?.uid || '') !== uid) {
            resolvedUsername = `${baseUsername}_${uid.substring(0, 4).toLowerCase()}`;
          }
        } catch {}
      }

      const userRefCode = isCipher ? 'CIPHER' : pendingData?.userRefCode || generateReferralCode();
      const pendingPublicUpper = String(pendingData?.public_id || '').trim().toUpperCase();
      const publicId = isCanonicalPublicId(pendingPublicUpper)
        ? pendingPublicUpper
        : await generateUniqueCanonicalPublicId(uid);
      const preservedLegacyIds = collectUserLegacyIds({
        public_id: pendingData?.public_id && !isCanonicalPublicId(pendingPublicUpper) ? pendingData.public_id : undefined,
        legacy_public_ids: pendingData?.legacy_public_ids,
      }).filter((id) => id !== publicId);
      const authCreationIso = firebaseUser.metadata?.creationTime
        ? new Date(firebaseUser.metadata.creationTime).toISOString()
        : null;
      const nowIso = earliestHistoricalDate || pendingData?.timestamp || authCreationIso || new Date().toISOString();

      const hasPhoneForGoogle = Boolean(resolvedPhone && resolvedPhone.length >= 5);
      const hasCountryForGoogle = Boolean(countryName || countryCode);
      const isGoogleComplete = hasPhoneForGoogle && hasCountryForGoogle;

      const calculatedTotalInvested = hasHistoricalRecords
        ? Math.max(existingInvsSum, 0)
        : isGoogle
          ? isGoogleComplete
            ? 10
            : 0
          : 10;

      const isVerifiedFlag = Boolean(firebaseUser.emailVerified || isGoogle || isPhoneAuth || isCipher);
      const isBonusCredited = hasHistoricalRecords
        ? true
        : isGoogle
          ? isGoogleComplete
          : true;

      const newUserProfile: Record<string, any> = {
        uid,
        name: resolvedName,
        username: resolvedUsername,
        username_lower: resolvedUsername,
        email: resolvedEmail,
        phone: resolvedPhone,
        ...(firebaseUser.photoURL && firebaseUser.photoURL.trim()
          ? { photoURL: firebaseUser.photoURL.trim() }
          : {}),
        country: countryName,
        countryName,
        country_code: countryCode,
        countryCode,
        country_flag: countryFlag,
        countryFlag,
        public_id: publicId,
        public_id_lower: publicId.toLowerCase(),
        legacy_public_ids: preservedLegacyIds,
        ...(preservedLegacyIds.length > 0 ? { legacy_public_id: preservedLegacyIds[0] } : {}),
        referral_code: userRefCode,
        referral_link:
          typeof window !== 'undefined' ? `${window.location.origin}/signup?ref=${userRefCode}` : `/signup?ref=${userRefCode}`,
        referred_by: referrerId,
        referrer_uid: referrerId,
        referrer_code: referrerCodeValue,
        referrals_count: 0,
        active_referrals: 0,
        referral_earnings: 0,
        role: isCipher ? 'cipher' : 'user',
        auth_provider: authProvider,
        is_google_user: isGoogle,
        funding_balance: 0,
        available_balance: 0,
        total_earnings: 0,
        total_invested: calculatedTotalInvested,
        email_verified: isVerifiedFlag,
        profile_completed: isGoogle ? isGoogleComplete : true,
        bonus_credited: isBonusCredited,
        signup_bonus_credited: isBonusCredited,
        suspended: false,
        banned: false,
        roi_disabled: false,
        withdrawals_frozen: false,
        transfers_frozen: false,
        created_at: nowIso,
        roi_cycle_start: nowIso,
        last_rebook: nowIso,
        ...(!hasHistoricalRecords
          ? {
              withdraw_methods: {
                chatbot_onboarding_pending: true,
                chatbot_welcome_seen: false,
              },
            }
          : {}),
      };

      // Step 7: Persist to Firestore reliably (SDK + REST fallback + retry)
      let persisted = false;
      try {
        await withTimeout(setDoc(userDocRef, newUserProfile, { merge: true }), 6000, 'Profile write timeout');
        persisted = true;
      } catch (sdkWriteErr) {
        console.warn('[UserProfileSync] SDK write slow/failed, trying REST API:', sdkWriteErr);
        const freshToken = await firebaseUser.getIdToken(true).catch(() => idToken);
        persisted = await upsertUserDocRest(uid, newUserProfile, freshToken, 7000);
        if (!persisted) {
          // One quick retry via SDK after token refresh
          try {
            await withTimeout(setDoc(userDocRef, newUserProfile, { merge: true }), 6000, 'Profile retry timeout');
            persisted = true;
          } catch (retryErr) {
            console.error('[UserProfileSync] Both SDK and REST profile writes failed:', retryErr);
          }
        }
      }

      if (!persisted) {
        return { status: 'deferred' };
      }

      if (resolvedUsername) {
        const unameRef = doc(db, 'usernames', resolvedUsername);
        getDoc(unameRef)
          .then((uSnap) => {
            if (!uSnap.exists()) {
              return setDoc(unameRef, {
                uid,
                username: resolvedUsername,
                createdAt: nowIso,
              });
            }
          })
          .catch(() => {});
      }

      if (options.broadcastSignup) {
        void broadcastActivity(
          newUserProfile.name || 'New Partner',
          'Registered',
          undefined,
          true,
          countryFlag || '👤'
        );
      }

      if (isBonusCredited && !hasHistoricalRecords) {
        const txId = `signup-bonus-${uid}`;
        const bonusTxRef = doc(db, 'transactions', txId);
        const existingBonusSnap = await getDoc(bonusTxRef).catch(() => null);
        if (!existingBonusSnap?.exists()) {
          withTimeout(
            setDoc(bonusTxRef, {
              user_id: uid,
              type: 'signup_bonus',
              amount: 10,
              created_at: nowIso,
              status: 'approved',
              description: 'Congratulations, you have just received a $10 signup bonus into your assets balance.',
            }),
            5000,
            'Signup bonus write timeout'
          ).catch(() => {});
        }
      }

      if (referrerId && !hasHistoricalRecords) {
        updateDoc(doc(db, 'users', referrerId), {
          referrals_count: increment(1),
        }).catch((e) => {
          console.warn('[UserProfileSync] Failed to increment referrals_count:', e);
        });
      }

      if (typeof window !== 'undefined') {
        try {
          localStorage.removeItem(`pending_signup_${uid}`);
        } catch {}
      }

      return { status: 'created', profile: newUserProfile };
    } finally {
      syncInFlightByUid.delete(uid);
    }
  })();

  syncInFlightByUid.set(uid, task);
  return task;
}
