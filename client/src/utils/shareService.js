import { Share } from '@capacitor/share';
import { isNativePlatform } from '../config/appTarget';

const DEFAULT_PUBLIC_ORIGIN = 'https://rajelectricalservices.vercel.app';

/**
 * Always produces a clean canonical HTTPS URL for sharing (never localhost or raw API URLs).
 */
export const buildCanonicalShareUrl = (pathOrUrl = '/', configuredSiteUrl = '') => {
  const baseOrigin =
    configuredSiteUrl && configuredSiteUrl.startsWith('https://')
      ? configuredSiteUrl.replace(/\/+$/, '')
      : typeof window !== 'undefined' &&
          window.location.origin.startsWith('https://') &&
          !window.location.hostname.includes('localhost')
        ? window.location.origin
        : DEFAULT_PUBLIC_ORIGIN;

  if (!pathOrUrl) return `${baseOrigin}/`;
  if (pathOrUrl.startsWith('https://') && !pathOrUrl.includes('localhost')) {
    return pathOrUrl;
  }
  const cleanPath = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${baseOrigin}${cleanPath}`;
};

export const triggerNativeOrWebShare = async ({ title, text, url }) => {
  if (isNativePlatform()) {
    await Share.share({
      title,
      text,
      url,
      dialogTitle: title || 'Share',
    });
    return 'native';
  }
  if (typeof navigator !== 'undefined' && navigator.share) {
    await navigator.share({ title, text, url });
    return 'web';
  }
  return 'fallback';
};

export const getPlatformShareHref = (channel, { url, text }) => {
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text ? `${text} ${url}` : url);
  switch (channel) {
    case 'whatsapp':
      return `https://wa.me/?text=${encodedText}`;
    case 'telegram':
      return `https://t.me/share/url?url=${encodedUrl}&text=${encodeURIComponent(text || '')}`;
    case 'facebook':
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    default:
      return url;
  }
};
