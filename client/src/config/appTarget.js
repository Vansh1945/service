import { Capacitor } from '@capacitor/core';

export const VALID_APP_TARGETS = ['web', 'customer', 'provider', 'admin'];
export const VALID_APP_PLATFORMS = ['web', 'android'];

const rawTarget = (import.meta.env.VITE_APP_TARGET || 'web').trim().toLowerCase();
const rawPlatform = (import.meta.env.VITE_APP_PLATFORM || (Capacitor.isNativePlatform() ? 'android' : 'web')).trim().toLowerCase();

if (!VALID_APP_TARGETS.includes(rawTarget)) {
  throw new Error(
    `Invalid VITE_APP_TARGET="${rawTarget}". Expected one of: ${VALID_APP_TARGETS.join(', ')}`
  );
}

/**
 * Build-time application target: 'web' | 'customer' | 'provider' | 'admin'.
 * NOTE: This is strictly a UI/packaging boundary, never a security boundary.
 * All authorization is enforced on the backend.
 */
export const APP_TARGET = rawTarget;
export const APP_PLATFORM = VALID_APP_PLATFORMS.includes(rawPlatform) ? rawPlatform : 'web';

export const isWebTarget = APP_TARGET === 'web';
export const isCustomerTarget = APP_TARGET === 'customer';
export const isProviderTarget = APP_TARGET === 'provider';
export const isAdminTarget = APP_TARGET === 'admin';
export const isAndroidBuild = APP_PLATFORM === 'android';

/**
 * True when running inside a native Capacitor Android/iOS container.
 */
export const isNativePlatform = () => Capacitor.isNativePlatform();
export const getPlatform = () => Capacitor.getPlatform(); // 'android' | 'ios' | 'web'

export const APP_IDENTITY = {
  customer: {
    appId: 'com.rajelectrical.customer',
    appName: 'Raj Electrical Services',
    shortName: 'Raj Services',
    role: 'customer',
    defaultAuthRoute: '/customer/services',
    loginRoute: '/login',
    registerRoute: '/register',
  },
  provider: {
    appId: 'com.rajelectrical.provider',
    appName: 'Raj Electrical Partner',
    shortName: 'Raj Partner',
    role: 'provider',
    defaultAuthRoute: '/provider/dashboard',
    loginRoute: '/login',
    registerRoute: '/register-provider',
  },
  admin: {
    appId: 'admin',
    appName: 'Raj Electrical Admin',
    shortName: 'Raj Admin',
    role: 'admin',
    defaultAuthRoute: '/admin/dashboard',
    loginRoute: '/login',
    registerRoute: '/login',
  },
  web: {
    appId: 'web',
    appName: 'Raj Electrical Services',
    shortName: 'Raj Services',
    role: null,
    defaultAuthRoute: '/',
    loginRoute: '/login',
    registerRoute: '/register',
  },
}[APP_TARGET];

/**
 * Check if a given user role is permitted to use the current application target.
 */
export const isRoleAllowedInAppTarget = (userRole) => {
  if (isWebTarget) return true;
  if (!userRole) return false;
  if (isCustomerTarget) return userRole === 'customer';
  if (isProviderTarget) return userRole === 'provider';
  if (isAdminTarget) return userRole === 'admin';
  return false;
};

/**
 * Check if a frontend route path is exposed in the current application target.
 */
export const isPathAllowedInAppTarget = (pathname = '/') => {
  if (isWebTarget) return true;

  const cleanPath = pathname.split('?')[0].split('#')[0];

  if (isAdminTarget) {
    return (
      cleanPath === '/' ||
      cleanPath.startsWith('/admin') ||
      cleanPath === '/login' ||
      cleanPath === '/forgot-password' ||
      cleanPath === '/unauthorized' ||
      cleanPath === '/terms-and-conditions' ||
      cleanPath === '/privacy-policy' ||
      cleanPath === '/refund-policy'
    );
  }

  // Admin and public marketing website routes are web-only
  if (
    cleanPath.startsWith('/admin') ||
    cleanPath === '/about' ||
    cleanPath === '/careers' ||
    cleanPath === '/contact' ||
    cleanPath === '/download-app' ||
    cleanPath === '/apps' ||
    cleanPath.startsWith('/download')
  ) {
    return false;
  }

  if (isCustomerTarget) {
    if (cleanPath.startsWith('/provider') || cleanPath.startsWith('/register-provider')) {
      return false;
    }
    return true;
  }

  if (isProviderTarget) {
    if (
      cleanPath.startsWith('/customer') ||
      cleanPath === '/register' ||
      cleanPath === '/services'
    ) {
      return false;
    }
    return true;
  }

  return true;
};
