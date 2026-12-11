import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { 
  initializeFirestore, 
  persistentLocalCache, 
  persistentMultipleTabManager,
  memoryLocalCache
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfigJson from '../../firebase-applet-config.json';

const cleanEnvVal = (val: unknown): string =>
  String(val || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();

export const firebaseConfig = {
  apiKey: cleanEnvVal(import.meta.env.VITE_FIREBASE_API_KEY) || firebaseConfigJson.apiKey,
  authDomain: cleanEnvVal(import.meta.env.VITE_FIREBASE_AUTH_DOMAIN) || firebaseConfigJson.authDomain,
  projectId: cleanEnvVal(import.meta.env.VITE_FIREBASE_PROJECT_ID) || firebaseConfigJson.projectId,
  storageBucket: (cleanEnvVal(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET) || firebaseConfigJson.storageBucket || '')
    .replace(/^gs:\/\//i, '')
    .replace(/\/+$/, ''),
  messagingSenderId: cleanEnvVal(import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID) || firebaseConfigJson.messagingSenderId,
  appId: cleanEnvVal(import.meta.env.VITE_FIREBASE_APP_ID) || firebaseConfigJson.appId
};

const envDbId = import.meta.env.VITE_FIREBASE_DATABASE_ID;
export const databaseId =
  envDbId && !String(envDbId).endsWith('-default-rtdb')
    ? envDbId
    : firebaseConfigJson.firestoreDatabaseId;

// Initialize Firebase
const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore with persistent offline cache & robust long-polling settings
let firestoreDb;
try {
  firestoreDb = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  }, databaseId);
} catch (err) {
  try {
    firestoreDb = initializeFirestore(app, {
      experimentalAutoDetectLongPolling: true,
      localCache: persistentLocalCache(),
    }, databaseId);
  } catch (fallbackErr) {
    try {
      firestoreDb = initializeFirestore(app, {
        experimentalAutoDetectLongPolling: true,
        localCache: memoryLocalCache(),
      }, databaseId);
    } catch (finalErr) {
      firestoreDb = initializeFirestore(app, {}, databaseId);
    }
  }
}

export const db = firestoreDb;

export const auth = getAuth(app);
const normalizedStorageBucket = cleanEnvVal(firebaseConfig.storageBucket)
  .replace(/^gs:\/\//i, '')
  .replace(/\/+$/, '');
export const configuredStorageBucket = normalizedStorageBucket;
export const storage = normalizedStorageBucket
  ? getStorage(app, `gs://${normalizedStorageBucket}`)
  : getStorage(app);
storage.maxUploadRetryTime = 15000;
storage.maxOperationRetryTime = 15000;
export const googleProvider = new GoogleAuthProvider();

function fromFirestoreRestValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue;
  if ('arrayValue' in val) {
    const values = val.arrayValue?.values;
    return Array.isArray(values) ? values.map(fromFirestoreRestValue) : [];
  }
  if ('mapValue' in val) {
    return fromFirestoreRestFields(val.mapValue?.fields);
  }
  return undefined;
}

export function fromFirestoreRestFields(fields: Record<string, any> | undefined): Record<string, any> {
  if (!fields || typeof fields !== 'object') return {};
  const result: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) {
    result[k] = fromFirestoreRestValue(v);
  }
  return result;
}

function toFirestoreRestValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreRestValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = toFirestoreRestValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

/**
 * Stateless HTTP lookup for resolving phone number candidates to user email addresses.
 * Immune to Firestore WebChannel / LongPolling stream stalls.
 */
export async function queryEmailsByPhonesRest(phoneCandidates: string[], timeoutMs = 4500): Promise<string[]> {
  if (!phoneCandidates.length || !firebaseConfig.projectId) return [];
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(databaseId)}/documents:runQuery${firebaseConfig.apiKey ? `?key=${encodeURIComponent(firebaseConfig.apiKey)}` : ''}`;

  const chunks: string[][] = [];
  for (let i = 0; i < phoneCandidates.length; i += 10) {
    chunks.push(phoneCandidates.slice(i, i + 10));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const responses = await Promise.all(
      chunks.map(async (chunk) => {
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              structuredQuery: {
                from: [{ collectionId: 'users' }],
                where: {
                  fieldFilter: {
                    field: { fieldPath: 'phone' },
                    op: 'IN',
                    value: {
                      arrayValue: {
                        values: chunk.map((p) => ({ stringValue: p }))
                      }
                    }
                  }
                }
              }
            })
          });
          if (!res.ok) return [];
          const data = await res.json();
          return Array.isArray(data) ? data : [];
        } catch {
          return [];
        }
      })
    );

    const matchedDocs: Array<{ email: string; email_verified: boolean; created_at: string }> = [];
    for (const rows of responses) {
      for (const row of rows) {
        const fields = row?.document?.fields;
        if (fields) {
          const parsed = fromFirestoreRestFields(fields);
          const email = String(parsed.email || '').trim().toLowerCase();
          if (email) {
            matchedDocs.push({
              email,
              email_verified: parsed.email_verified === true,
              created_at: String(parsed.created_at || '')
            });
          }
        }
      }
    }

    matchedDocs.sort((a, b) => {
      const aVer = a.email_verified ? 1 : 0;
      const bVer = b.email_verified ? 1 : 0;
      if (aVer !== bVer) return bVer - aVer;
      const aTime = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bTime = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bTime - aTime;
    });

    return Array.from(new Set(matchedDocs.map((d) => d.email)));
  } finally {
    clearTimeout(timer);
  }
}

export type RestUserDocStatus =
  | { status: 'found'; data: Record<string, any> }
  | { status: 'not_found' }
  | { status: 'error' };

/**
 * Stateless HTTP read of a user profile document that distinguishes missing (404)
 * from transient network/auth errors so callers never overwrite existing accounts.
 */
export async function fetchUserDocStatusRest(
  uid: string,
  idToken?: string,
  timeoutMs = 4500
): Promise<RestUserDocStatus> {
  if (!uid || !firebaseConfig.projectId) return { status: 'error' };
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users/${encodeURIComponent(uid)}${firebaseConfig.apiKey ? `?key=${encodeURIComponent(firebaseConfig.apiKey)}` : ''}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    const res = await fetch(url, { headers, signal: controller.signal });
    if (res.status === 404) return { status: 'not_found' };
    if (!res.ok) return { status: 'error' };
    const data = await res.json();
    if (!data?.fields) return { status: 'not_found' };
    return { status: 'found', data: fromFirestoreRestFields(data.fields) };
  } catch {
    return { status: 'error' };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stateless HTTP read of a user profile document from Firestore REST API.
 */
export async function fetchUserDocRest(uid: string, idToken?: string, timeoutMs = 3500): Promise<Record<string, any> | null> {
  const result = await fetchUserDocStatusRest(uid, idToken, timeoutMs);
  return result.status === 'found' ? result.data : null;
}

/**
 * Stateless HTTP read of settings/adverts for fast cold-cache carousel hydration.
 */
export async function fetchPublishedAdvertsRest(idToken?: string, timeoutMs = 3500): Promise<any[] | null> {
  if (!firebaseConfig.projectId) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/settings/adverts${firebaseConfig.apiKey ? `?key=${encodeURIComponent(firebaseConfig.apiKey)}` : ''}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (idToken) headers['Authorization'] = `Bearer ${idToken}`;
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.fields) return null;
    const parsed = fromFirestoreRestFields(data.fields);
    return Array.isArray(parsed.adverts) ? parsed.adverts : [];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stateless HTTP upsert of a user profile document to Firestore REST API.
 * Creates via POST if absent, and falls back to field-masked PATCH when the document already exists (409).
 */
export async function upsertUserDocRest(uid: string, profileData: Record<string, any>, idToken?: string, timeoutMs = 6000): Promise<boolean> {
  if (!uid || !firebaseConfig.projectId) return false;
  const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users`;
  const createUrl = `${baseDocUrl}?documentId=${encodeURIComponent(uid)}${firebaseConfig.apiKey ? `&key=${encodeURIComponent(firebaseConfig.apiKey)}` : ''}`;

  const fields: Record<string, any> = {};
  const fieldPaths: string[] = [];
  for (const [k, v] of Object.entries(profileData)) {
    if (v !== undefined) {
      fields[k] = toFirestoreRestValue(v);
      fieldPaths.push(k);
    }
  }
  if (fieldPaths.length === 0) return true;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (idToken) headers['Authorization'] = `Bearer ${idToken}`;

    const res = await fetch(createUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({ fields })
    });

    if (res.ok) return true;

    if (res.status === 409) {
      const params = new URLSearchParams();
      if (firebaseConfig.apiKey) params.set('key', firebaseConfig.apiKey);
      for (const fp of fieldPaths) {
        params.append('updateMask.fieldPaths', fp);
      }
      const patchUrl = `${baseDocUrl}/${encodeURIComponent(uid)}?${params.toString()}`;
      const patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers,
        signal: controller.signal,
        body: JSON.stringify({ fields })
      });
      return patchRes.ok;
    }

    return false;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Stateless HTTP paginated list of all user documents for Cipher Control Panel synchronization.
 */
export async function fetchAllUsersRest(idToken?: string, timeoutMs = 8000): Promise<Array<Record<string, any>> | null> {
  if (!firebaseConfig.projectId) return null;
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/users`;
  const headers: Record<string, string> = {};
  if (idToken) headers['Authorization'] = `Bearer ${idToken}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const allUsers: Array<Record<string, any>> = [];
    let pageToken: string | undefined;

    for (let page = 0; page < 20; page++) {
      const params = new URLSearchParams({ pageSize: '200' });
      if (firebaseConfig.apiKey) params.set('key', firebaseConfig.apiKey);
      if (pageToken) params.set('pageToken', pageToken);

      const res = await fetch(`${baseUrl}?${params.toString()}`, { headers, signal: controller.signal });
      if (!res.ok) return page === 0 ? null : allUsers;
      const data = await res.json();
      if (Array.isArray(data.documents)) {
        for (const docItem of data.documents) {
          const parts = String(docItem.name || '').split('/');
          const id = parts[parts.length - 1];
          const parsed = fromFirestoreRestFields(docItem.fields);
          allUsers.push({ id, uid: parsed.uid || id, ...parsed });
        }
      }
      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }

    return allUsers;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default app;
