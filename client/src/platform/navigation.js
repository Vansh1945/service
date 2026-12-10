import { Browser } from '@capacitor/browser';
import { isNativePlatform } from '../config/appTarget';

const SAFE_EXTERNAL_SCHEMES = ['https:', 'http:', 'tel:', 'mailto:', 'upi:', 'geo:'];
const SYSTEM_INTENT_SCHEMES = ['tel:', 'mailto:', 'upi:', 'geo:'];

/**
 * Safely open a URL or internal route across Web and Capacitor Android.
 * - Internal routes stay inside React Router (never open Chrome).
 * - Unsafe schemes (javascript:, data:, vbscript:, file:) are blocked.
 * - Genuine external HTTP(S) URLs open via @capacitor/browser on native.
 */
export const openSafeUrl = async (rawUrl, navigate = null) => {
  if (!rawUrl || typeof rawUrl !== 'string') return;
  const trimmed = rawUrl.trim();

  // Internal relative route
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    if (typeof navigate === 'function') {
      navigate(trimmed);
    }
    return;
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return;
  }

  if (!SAFE_EXTERNAL_SCHEMES.includes(parsed.protocol)) {
    return;
  }

  // System intent schemes (phone, email, UPI, geo)
  if (SYSTEM_INTENT_SCHEMES.includes(parsed.protocol)) {
    window.location.href = trimmed;
    return;
  }

  // Same-origin internal URL -> keep in React Router
  if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
    const internalPath = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (typeof navigate === 'function') {
      navigate(internalPath);
    }
    return;
  }

  if (isNativePlatform()) {
    await Browser.open({ url: trimmed });
  } else {
    window.open(trimmed, '_blank', 'noopener,noreferrer');
  }
};
