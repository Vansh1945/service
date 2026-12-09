/**
 * Centralized deep-link sanitizer and role-based route resolver.
 * Prevents open redirects and cross-role unauthorized navigation.
 */
export const ROLE_FALLBACK_ROUTES = {
  admin: '/admin/dashboard',
  provider: '/provider/dashboard',
  customer: '/customer/services',
};

const ROLE_ALLOWED_PREFIXES = {
  admin: ['/admin', '/login'],
  provider: ['/provider', '/login'],
  customer: ['/customer', '/services', '/login'],
};

/**
 * Resolve and validate an internal deep-link path for the current user role.
 * Rejects protocol-relative URLs (//evil.com), external origins, and javascript:/data: schemes.
 */
export const resolveSafeDeepLink = (rawTarget, userRole = 'customer') => {
  const fallback = ROLE_FALLBACK_ROUTES[userRole] || '/';
  if (!rawTarget || typeof rawTarget !== 'string') return fallback;

  let path = rawTarget.trim();

  // Strip same-origin prefix if full URL was provided; reject any external origin
  if (/^https?:\/\//i.test(path)) {
    try {
      const parsed = new URL(path);
      if (typeof window !== 'undefined' && parsed.origin !== window.location.origin) {
        return fallback;
      }
      path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return fallback;
    }
  }

  // Block protocol-relative, backslash, or script schemes
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    return fallback;
  }
  if (/^(javascript|data|vbscript):/i.test(path)) {
    return fallback;
  }

  // Enforce role-prefix authorization if role is known
  const allowedPrefixes = ROLE_ALLOWED_PREFIXES[userRole];
  if (allowedPrefixes && !allowedPrefixes.some((prefix) => path.startsWith(prefix))) {
    return fallback;
  }

  return path;
};

export default resolveSafeDeepLink;
