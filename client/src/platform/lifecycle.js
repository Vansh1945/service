import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { Network } from '@capacitor/network';
import { isNativePlatform } from '../config/appTarget';
import { resolveSafeDeepLink } from '../utils/deepLink';
import { toast } from '../components/ui/Toast';

const ROOT_EXIT_PATHS = new Set([
  '/',
  '/login',
  '/customer/services',
  '/provider/dashboard',
]);

/**
 * Sync Android StatusBar style with the active light/dark theme.
 */
export const syncNativeStatusBar = async () => {
  if (!isNativePlatform()) return;
  try {
    const isDark =
      document.documentElement.classList.contains('dark') ||
      document.documentElement.dataset.theme === 'dark';
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({ color: isDark ? '#0f172a' : '#ffffff' });
  } catch {
    // StatusBar may not be available on all webviews
  }
};

/**
 * Centralized Capacitor Android lifecycle, hardware back-button, deep-link,
 * and network recovery hook. Mounted once at App root.
 */
export const useNativeAppLifecycle = ({
  isAuthenticated,
  userRole,
  refreshUser,
  setIsDeepLink,
  setIntendedRoute,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const lastBackPressRef = useRef(0);
  const locationRef = useRef(location.pathname);

  useEffect(() => {
    locationRef.current = location.pathname;
  }, [location.pathname]);

  useEffect(() => {
    if (!isNativePlatform()) return;

    syncNativeStatusBar();

    // Observe dark mode class/attribute changes on <html>
    const observer = new MutationObserver(() => {
      syncNativeStatusBar();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });

    // 1. Hardware & gesture back button
    const backListenerPromise = CapApp.addListener('backButton', ({ canGoBack }) => {
      // Close any open modal/dialog first
      const openDialog = document.querySelector('[role="dialog"], [aria-modal="true"]');
      if (openDialog) {
        const closeBtn = openDialog.querySelector('[data-close-modal], button[aria-label="Close"]');
        if (closeBtn) {
          closeBtn.click();
          return;
        }
        window.dispatchEvent(new CustomEvent('capacitor:close-overlay'));
        return;
      }

      const currentPath = locationRef.current;
      if (!ROOT_EXIT_PATHS.has(currentPath) && (canGoBack || window.history.length > 1)) {
        navigate(-1);
        return;
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        toast('Press back again to exit', 'info');
      }
    });

    // 2. Native App Links / Deep Links (cold & warm start)
    const handleIncomingUrl = async (rawUrl) => {
      if (!rawUrl) return;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.host === 'auth-callback' || parsed.pathname === '/auth-callback') {
          try {
            const { Browser } = await import('@capacitor/browser');
            await Browser.close();
          } catch {}
          const firebaseToken = parsed.searchParams.get('firebaseToken');
          const authError = parsed.searchParams.get('authError');
          window.dispatchEvent(
            new CustomEvent('raj:native-google-token', {
              detail: { firebaseToken, authError },
            })
          );
          return;
        }
      } catch {}

      const targetPath = resolveSafeDeepLink(rawUrl, userRole || 'customer');
      setIsDeepLink?.(true);
      if (!isAuthenticated) {
        setIntendedRoute?.(targetPath);
        navigate('/login');
        return;
      }
      navigate(targetPath, { state: { fromNotification: true } });
    };

    CapApp.getLaunchUrl().then((launch) => {
      if (launch?.url) {
        handleIncomingUrl(launch.url);
      }
    }).catch(() => {});

    const urlListenerPromise = CapApp.addListener('appUrlOpen', (event) => {
      handleIncomingUrl(event?.url);
    });

    // 3. Foreground / Resume session check
    const stateListenerPromise = CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive && isAuthenticated && typeof refreshUser === 'function') {
        refreshUser();
      }
    });

    // 4. Native network reconnection event
    const networkListenerPromise = Network.addListener('networkStatusChange', (status) => {
      if (status.connected) {
        window.dispatchEvent(new Event('online'));
      } else {
        window.dispatchEvent(new Event('offline'));
      }
    });

    return () => {
      observer.disconnect();
      backListenerPromise.then((h) => h.remove()).catch(() => {});
      urlListenerPromise.then((h) => h.remove()).catch(() => {});
      stateListenerPromise.then((h) => h.remove()).catch(() => {});
      networkListenerPromise.then((h) => h.remove()).catch(() => {});
    };
  }, [isAuthenticated, userRole, navigate, refreshUser, setIsDeepLink, setIntendedRoute]);
};
