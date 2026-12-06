/**
 * Shared profile-photo resolver & fallback utilities.
 * Supports canonical `photoURL` plus legacy/alternate avatar field keys
 * and Firebase Auth `user.photoURL`, ensuring instant real-time sync
 * across navbar, bottom nav, modals, and profile screens.
 */

const INVALID_STRINGS = new Set(['', 'null', 'undefined', 'none', 'n/a', 'false']);

function sanitizePhotoCandidate(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (INVALID_STRINGS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

export interface ProfilePhotoSource {
  photoURL?: unknown;
  photoUrl?: unknown;
  avatar?: unknown;
  avatar_url?: unknown;
  avatarUrl?: unknown;
  profile_picture?: unknown;
  profilePicture?: unknown;
  profileImage?: unknown;
  photoDataUrl?: unknown;
  username?: unknown;
  name?: unknown;
  email?: unknown;
  uid?: unknown;
}

/**
 * Resolves the user's real profile image URL/dataURL from Firestore profile
 * records and/or Firebase Auth user metadata. Returns `null` when no custom
 * or provider photo exists.
 */
export function resolveUserProfilePhoto(
  profile?: ProfilePhotoSource | null,
  user?: { photoURL?: unknown; uid?: unknown; email?: unknown; displayName?: unknown } | null
): string | null {
  const candidates: unknown[] = [
    profile?.photoURL,
    profile?.photoUrl,
    profile?.avatar,
    profile?.avatar_url,
    profile?.avatarUrl,
    profile?.profile_picture,
    profile?.profilePicture,
    profile?.profileImage,
    profile?.photoDataUrl,
    user?.photoURL,
  ];

  for (const candidate of candidates) {
    const clean = sanitizePhotoCandidate(candidate);
    if (clean) return clean;
  }

  return null;
}

/**
 * Returns the deterministic default DiceBear avatar URL when no user photo exists
 * or when an external photo URL fails to load.
 */
export function getDefaultUserAvatar(
  profile?: ProfilePhotoSource | null,
  user?: { username?: unknown; displayName?: unknown; email?: unknown; uid?: unknown } | null
): string {
  const seedRaw =
    sanitizePhotoCandidate(profile?.username) ||
    sanitizePhotoCandidate(profile?.name) ||
    sanitizePhotoCandidate(user?.displayName) ||
    sanitizePhotoCandidate(
      typeof profile?.email === 'string' ? profile.email.split('@')[0] : null
    ) ||
    sanitizePhotoCandidate(
      typeof user?.email === 'string' ? user.email.split('@')[0] : null
    ) ||
    sanitizePhotoCandidate(profile?.uid) ||
    sanitizePhotoCandidate(user?.uid) ||
    'nexus';

  return `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(seedRaw)}`;
}
