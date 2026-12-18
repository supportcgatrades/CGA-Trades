export const RESTRICTED_GUEST_PATH_PREFIXES = [
  '/profile',
  '/invest',
  '/fund',
  '/dashboard',
  '/retirement',
  '/loans',
  '/rewards',
  '/daily-points',
  '/spin',
  '/spin-guidelines',
  '/token',
  '/mining',
  '/ai-marketplace',
  '/settings',
  '/notifications',
  '/referrals',
  '/multiplier-upgrade',
  '/activity-calendar',
  '/markets/portfolio',
  '/markets/orders',
  '/markets/watchlist',
] as const;

export function isRestrictedGuestPath(path: string | null | undefined): boolean {
  if (!path) return false;
  const rawPath = path.split(/[?#]/)[0].trim();
  if (!rawPath) return false;
  const normalized = rawPath.length > 1 ? rawPath.replace(/\/+$/, '') : rawPath;

  return RESTRICTED_GUEST_PATH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function extractReferralFromSearch(search: string | null | undefined): string {
  if (!search) return '';
  try {
    const params = new URLSearchParams(search);
    const ref = params.get('ref') || params.get('invite') || params.get('referral') || '';
    return ref.trim().toUpperCase();
  } catch {
    return '';
  }
}

export function getSavedReferralCode(search?: string): string {
  const fromUrl = extractReferralFromSearch(search);
  if (fromUrl) return fromUrl;
  try {
    return (sessionStorage.getItem('cga_pending_referral') || '').trim().toUpperCase();
  } catch {
    return '';
  }
}

export function persistReferralFromSearch(search: string | null | undefined): string {
  const ref = extractReferralFromSearch(search);
  if (ref) {
    try {
      sessionStorage.setItem('cga_pending_referral', ref);
    } catch {}
  }
  return ref;
}
