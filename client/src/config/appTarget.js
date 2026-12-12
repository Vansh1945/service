import { Capacitor } from '@capacitor/core';

export const VALID_APP_TARGETS = ['web', 'customer', 'provider'];

const rawTarget = (import.meta.env.VITE_APP_TARGET || 'web').trim().toLowerCase();

if (!VALID_APP_TARGETS.includes(rawTarget)) {
  throw new Error(
    `Invalid VITE_APP_TARGET="${rawTarget}". Expected one of: ${VALID_APP_TARGETS.join(', ')}`
  );
}

/**
 * Build-time application target: 'web' | 'customer' | 'provider'.
 * NOTE: This is strictly a UI/packaging boundary, never a security boundary.
 * All authorization is enforced on the backend.
 */
export const APP_TARGET = rawTarget;

export const isWebTarget = APP_TARGET === 'web';
export const isCustomerTarget = APP_TARGET === 'customer';
export const isProviderTarget = APP_TARGET === 'provider';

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
  return false;
};

/**
 * Check if a frontend route path is exposed in the current application target.
 */
export const isPathAllowedInAppTarget = (pathname = '/') => {
  if (isWebTarget) return true;

  const cleanPath = pathname.split('?')[0].split('#')[0];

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
