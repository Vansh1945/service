import { isCustomerTarget, isProviderTarget } from '../config/appTarget';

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

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'rajelectricalservices.vercel.app',
  'www.rajelectricalservices.com',
  'rajelectricalservices.com',
]);

/**
 * Normalize conceptual Android App Link paths (/app/customer/..., /app/provider/...)
 * into existing React Router routes without breaking existing web routes.
 */
export const mapAppLinkPath = (rawPath) => {
  if (!rawPath || typeof rawPath !== 'string') return '/';
  const [pathnamePart, searchPart = ''] = rawPath.split('?');
  const search = searchPart ? `?${searchPart}` : '';

  if (pathnamePart.startsWith('/app/customer/booking/')) {
    const id = pathnamePart.replace('/app/customer/booking/', '').split('/')[0];
    return id ? `/customer/booking-confirm/${id}${search}` : '/customer/bookings';
  }
  if (pathnamePart.startsWith('/app/customer/payment/')) {
    const id = pathnamePart.replace('/app/customer/payment/', '').split('/')[0];
    return id ? `/customer/booking-confirm/${id}${search}` : '/customer/bookings';
  }
  if (pathnamePart.startsWith('/app/customer/')) {
    return `/customer/${pathnamePart.replace('/app/customer/', '')}${search}`;
  }
  if (pathnamePart.startsWith('/app/provider/booking/')) {
    return `/provider/booking-requests${search}`;
  }
  if (pathnamePart.startsWith('/app/provider/earnings')) {
    return `/provider/earnings${search}`;
  }
  if (pathnamePart.startsWith('/app/provider/')) {
    return `/provider/${pathnamePart.replace('/app/provider/', '')}${search}`;
  }

  return rawPath;
};

/**
 * Resolve and validate an internal deep-link path for the current user role and app target.
 * Rejects protocol-relative URLs (//evil.com), untrusted external origins, and javascript:/data: schemes.
 */
export const resolveSafeDeepLink = (rawTarget, userRole = 'customer') => {
  const fallback = ROLE_FALLBACK_ROUTES[userRole] || '/';
  if (!rawTarget || typeof rawTarget !== 'string') return fallback;

  let path = rawTarget.trim();

  // Handle custom app scheme or verified HTTPS App Link URLs
  if (/^(https?|com\.rajelectrical\.(customer|provider)):\/\//i.test(path)) {
    try {
      const parsed = new URL(path);
      const isSameOrigin = typeof window !== 'undefined' && parsed.origin === window.location.origin;
      const isTrustedAppHost = ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname);
      const isCustomScheme = parsed.protocol.startsWith('com.rajelectrical.');
      if (!isSameOrigin && !isTrustedAppHost && !isCustomScheme) {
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

  path = mapAppLinkPath(path);

  // Enforce app-target boundary
  if (isCustomerTarget && (path.startsWith('/provider') || path.startsWith('/admin'))) {
    return '/customer/services';
  }
  if (isProviderTarget && (path.startsWith('/customer') || path.startsWith('/admin'))) {
    return '/provider/dashboard';
  }

  // Enforce role-prefix authorization if role is known
  const allowedPrefixes = ROLE_ALLOWED_PREFIXES[userRole];
  if (allowedPrefixes && !allowedPrefixes.some((prefix) => path.startsWith(prefix))) {
    return fallback;
  }

  return path;
};

export default resolveSafeDeepLink;
