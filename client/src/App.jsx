import React, { useEffect, useState, useRef, Suspense, lazy } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { FiRefreshCw } from "react-icons/fi";
import "./index.css";
import { useAuth } from "./context/auth";
import AppInstall from "./components/AppInstall";
import { FALLBACK_ASSETS } from "./config/constants";
import { trackPageView } from "../firebase";
import { isWebTarget, isCustomerTarget, isProviderTarget, isAdminTarget, isAndroidBuild, isNativePlatform, APP_TARGET } from "./config/appTarget";
import { useNativeAppLifecycle } from "./platform/lifecycle";

// Components
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import AppUpdatePrompt from "./components/AppUpdatePrompt";
import MaintenanceScreen from "./components/MaintenanceScreen";
import UpcomingMaintenanceBanner from "./components/UpcomingMaintenanceBanner";
import ServerUnavailableScreen from "./components/ServerUnavailableScreen";
import { SocketProvider, useSocket } from "./socket/SocketContext";
import { resolveBrandingForTarget } from "./utils/remoteConfigCache";
import { initOtaLifecycleListeners, checkAndProcessOtaUpdate } from "./services/otaUpdateService";
import {
  syncInstallation,
  sendHeartbeat,
  trackAnalyticsEvent,
  detectAnalyticsPlatform,
  getSessionId,
} from "./services/appAnalyticsTracker";

const EmptyTargetRoute = () => null;
const appBuildTarget = import.meta.env.VITE_APP_TARGET || 'web';
const appBuildPlatform = import.meta.env.VITE_APP_PLATFORM || 'web';
const isPublicMarketingIncluded = (appBuildTarget === 'web' && appBuildPlatform !== 'android');
const isCustomerWebIncluded = ((appBuildTarget === 'web' || appBuildTarget === 'customer') && appBuildPlatform !== 'android');

// Public Pages (Optimized: Lazy loaded with retry, tree-shaken per build target)
const Home = isCustomerWebIncluded
  ? lazyWithRetry(() => import("./features/shared/static/Home"))
  : EmptyTargetRoute;
const AboutPage = isPublicMarketingIncluded
  ? lazyWithRetry(() => import("./features/shared/static/About"))
  : EmptyTargetRoute;
const ServicesPage = isCustomerWebIncluded
  ? lazyWithRetry(() => import("./features/shared/static/Service"))
  : EmptyTargetRoute;
const CareersPage = isPublicMarketingIncluded
  ? lazyWithRetry(() => import("./features/shared/static/Careers"))
  : EmptyTargetRoute;
const ContactPage = isPublicMarketingIncluded
  ? lazyWithRetry(() => import("./features/shared/static/Contact"))
  : EmptyTargetRoute;
const LoginPage = lazyWithRetry(() => import("./features/shared/auth/Login"));
const ForgotPassword = lazyWithRetry(() => import("./features/shared/auth/ForgetPassword"));
const CustomerRegistration = (appBuildTarget === 'web' || appBuildTarget === 'customer')
  ? lazyWithRetry(() => import("./features/customer/profile/Customer-Register"))
  : EmptyTargetRoute;
const ProviderRegistration = (appBuildTarget === 'web' || appBuildTarget === 'provider')
  ? lazyWithRetry(() => import("./features/provider/profile/Provider-Register"))
  : EmptyTargetRoute;
const Unauthorized = lazyWithRetry(() => import("./features/shared/auth/Unauthorized"));
const TermsAndConditions = lazyWithRetry(() => import("./features/shared/static/TermsAndConditions"));
const PrivacyPolicy = lazyWithRetry(() => import("./features/shared/static/PrivacyPolicy"));
const NotFound = isPublicMarketingIncluded
  ? lazyWithRetry(() => import("./features/shared/static/NotFound"))
  : EmptyTargetRoute;
const DownloadAppPage = isPublicMarketingIncluded
  ? lazyWithRetry(() => import("./features/shared/static/DownloadApp"))
  : EmptyTargetRoute;

import LoadingSpinner from "./components/ui/Loader";
import { TopProgressBar } from "./components/ui/Processing";
import RefundPolicy from "./features/shared/static/RefundPolicy";

// Lazy-load wrapper: auto-reloads page once on chunk load failure on web (stale deployment)
function lazyWithRetry(importFn, key = 'chunk_reload') {
  return lazy(async () => {
    try {
      const module = await importFn();
      // Clear reload flag ONLY after successful lazy module resolution
      sessionStorage.removeItem(key);
      return module;
    } catch (error) {
      if (!isNativePlatform()) {
        const hasReloaded = sessionStorage.getItem(key);
        if (!hasReloaded) {
          sessionStorage.setItem(key, 'true');
          window.location.reload();
          return new Promise(() => { }); // Never resolves — page is reloading
        }
        sessionStorage.removeItem(key);
      }
      throw error; // If reload didn't fix it, throw original error
    }
  });
}

const AdminRoutes = (appBuildTarget === 'web' || appBuildTarget === 'admin')
  ? lazyWithRetry(() => import("./routes/AdminRoutes"))
  : EmptyTargetRoute;
const CustomerRoutes = (appBuildTarget === 'web' || appBuildTarget === 'customer')
  ? lazyWithRetry(() => import("./routes/CustomerRoutes"))
  : EmptyTargetRoute;
const ProviderRoutes = (appBuildTarget === 'web' || appBuildTarget === 'provider')
  ? lazyWithRetry(() => import("./routes/ProviderRoutes"))
  : EmptyTargetRoute;


import {
  getCachedTimeFormat,
} from "./utils/systemSettingsCache";

const DATE_TIME_FORMAT_OVERRIDE_KEY = "__rajelectricalTimeFormatOverrideInstalled";

const withConfiguredTimeFormat = (options) => {
  if (options === null) return options;

  return {
    ...(options || {}),
    hour12: getCachedTimeFormat() === "12h",
  };
};

const installDateTimeFormatOverrides = () => {
  if (Date.prototype[DATE_TIME_FORMAT_OVERRIDE_KEY]) return;

  const nativeToLocaleString = Date.prototype.toLocaleString;
  const nativeToLocaleTimeString = Date.prototype.toLocaleTimeString;

  Object.defineProperty(Date.prototype, DATE_TIME_FORMAT_OVERRIDE_KEY, {
    value: true,
    configurable: false,
    enumerable: false,
  });

  Date.prototype.toLocaleString = function (locales, options) {
    return nativeToLocaleString.call(this, locales, withConfiguredTimeFormat(options));
  };

  Date.prototype.toLocaleTimeString = function (locales, options) {
    return nativeToLocaleTimeString.call(this, locales, withConfiguredTimeFormat(options));
  };
};

installDateTimeFormatOverrides();

const updateFavicon = (favicon) => {
  if (!favicon) return;

  const links = document.querySelectorAll("link[rel*='icon']");
  if (links.length > 0) {
    links.forEach(link => {
      link.removeAttribute("type");
      link.href = favicon;
    });
    return;
  }

  const newFavicon = document.createElement("link");
  newFavicon.rel = "icon";
  newFavicon.href = favicon;
  document.head.appendChild(newFavicon);
};

const applyDocumentSettings = (settings, isDashboard = false) => {
  // Only overwrite document title and SEO meta on dashboard routes, letting public page Helmets control SEO titles
  if (isDashboard && settings.companyName) {
    document.title = settings.companyName;

    const ogTitle = document.querySelector("meta[property='og:title']");
    if (ogTitle) ogTitle.setAttribute("content", settings.companyName);

    const twitterTitle = document.querySelector("meta[name='twitter:title']");
    if (twitterTitle) twitterTitle.setAttribute("content", settings.companyName);
  }

  if (settings.shortName) {
    const appleTitle = document.querySelector("meta[name='apple-mobile-web-app-title']");
    if (appleTitle) {
      appleTitle.setAttribute("content", settings.shortName);
    } else {
      const meta = document.createElement("meta");
      meta.name = "apple-mobile-web-app-title";
      meta.content = settings.shortName;
      document.head.appendChild(meta);
    }
  }

  if (isDashboard && settings.description) {
    const metaDesc = document.querySelector("meta[name='description']");
    if (metaDesc) metaDesc.setAttribute("content", settings.description);

    const ogDesc = document.querySelector("meta[property='og:description']");
    if (ogDesc) ogDesc.setAttribute("content", settings.description);
  }

  if (settings.favicon) {
    updateFavicon(settings.favicon);
  }

  if (settings.icon) {
    const appleIcon = document.querySelector("link[rel='apple-touch-icon']");
    if (appleIcon) {
      appleIcon.setAttribute("href", settings.icon);
    } else {
      const link = document.createElement("link");
      link.rel = "apple-touch-icon";
      link.href = settings.icon;
      document.head.appendChild(link);
    }
  }

  if (settings.splashScreen) {
    const appleSplash = document.querySelector("link[rel='apple-touch-startup-image']");
    if (appleSplash) {
      appleSplash.setAttribute("href", settings.splashScreen);
    } else {
      const link = document.createElement("link");
      link.rel = "apple-touch-startup-image";
      link.href = settings.splashScreen;
      document.head.appendChild(link);
    }
  }

  if (settings.manifestUrl) {
    let manifestLink = document.querySelector("link[rel='manifest']");
    if (manifestLink) {
      manifestLink.setAttribute("href", settings.manifestUrl);
    } else {
      manifestLink = document.createElement("link");
      manifestLink.rel = "manifest";
      manifestLink.href = settings.manifestUrl;
      document.head.appendChild(manifestLink);
    }
  }
};
const generateManifestUrl = (role, data) => {
  const apiBase = import.meta.env.VITE_BACKEND_URL || (window.location.origin + "/api");
  const version = data?.appVersion || data?.updatedAt || Date.now();
  return `${apiBase}/system-setting/settings/branding/${role}/manifest?v=${version}&origin=${encodeURIComponent(window.location.origin)}`;
};

/**
 * Subscribes to singleton Socket.IO config/branding/release events and reconnect/resume syncs
 * to apply remote configuration updates in-place without reloading or interrupting active flows.
 */
const RemoteConfigRealtimeSync = ({ refreshRemoteConfig }) => {
  const { subscribeEvent, onSyncRequired } = useSocket() || {};

  useEffect(() => {
    if (!subscribeEvent) return;
    const handleEvent = (payload) => {
      const eventTarget = payload?.target || 'all';
      if (eventTarget === 'all' || eventTarget === APP_TARGET) {
        refreshRemoteConfig?.(APP_TARGET);
      }
    };

    const unsubConfig = subscribeEvent('config.updated', handleEvent);
    const unsubBranding = subscribeEvent('branding.updated', handleEvent);
    const unsubRelease = subscribeEvent('release.published', (payload) => {
      handleEvent(payload);
      const eventTarget = payload?.target || 'all';
      if (eventTarget === 'all' || eventTarget === APP_TARGET) {
        window.dispatchEvent(new CustomEvent('appUpdateReceived', { detail: payload }));
      }
    });
    const unsubOta = subscribeEvent('ota.published', (payload) => {
      const eventTarget = payload?.target || 'all';
      if (eventTarget === 'all' || eventTarget === APP_TARGET) {
        checkAndProcessOtaUpdate('socket');
      }
    });
    const unsubSync = onSyncRequired ? onSyncRequired(() => refreshRemoteConfig?.(APP_TARGET)) : () => {};

    return () => {
      unsubConfig?.();
      unsubBranding?.();
      unsubRelease?.();
      unsubOta?.();
      unsubSync?.();
    };
  }, [subscribeEvent, onSyncRequired, refreshRemoteConfig]);

  useEffect(() => {
    return initOtaLifecycleListeners();
  }, []);

  // Lightweight foreground-only installation & session presence tracking (non-blocking)
  useEffect(() => {
    syncInstallation();
    sendHeartbeat('start', window.location.pathname);

    const platform = detectAnalyticsPlatform();
    if (!isNativePlatform()) {
      const evType = platform === 'pwa' ? 'pwa_launch' : 'website_visit';
      trackAnalyticsEvent(evType, { idempotencyKey: `${evType}_${getSessionId()}` });
    }

    let timerId = null;
    const startHeartbeat = () => {
      if (timerId) clearInterval(timerId);
      timerId = setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          sendHeartbeat('heartbeat', window.location.pathname);
        }
      }, 60000);
    };
    const stopHeartbeat = () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    };

    if (document.visibilityState === 'visible') startHeartbeat();

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat('heartbeat', window.location.pathname);
        startHeartbeat();
      } else {
        stopHeartbeat();
      }
    };
    const onPageHide = () => {
      stopHeartbeat();
      sendHeartbeat('end', window.location.pathname);
    };

    document.addEventListener('visibilitychange', onVisChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      stopHeartbeat();
      document.removeEventListener('visibilitychange', onVisChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  return null;
};

const App = () => {
  const loc = useLocation();
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);
  const [updateNotes, setUpdateNotes] = useState('');
  const [serverOutage, setServerOutage] = useState(null);
  const reloadTimerRef = useRef(null);

  // Scroll to top and track SPA page view on pathname/search change
  useEffect(() => {
    if (!loc.hash) {
      window.scrollTo(0, 0);
    }
    trackPageView(loc.pathname + loc.search);
  }, [loc.pathname, loc.search, loc.hash]);

  const triggerCacheClearAndPrompt = async (data) => {
    console.log('[PWA Update] Triggering asset clear and upgrade flow...');

    // 1. Invalidate caches
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
        console.log('[PWA Update] Browser caches cleared successfully.');
      } catch (err) {
        console.error('[PWA Update] Cache clear error:', err);
      }
    }

    // 2. Clear role branding local storage
    const roles = ['customer', 'provider', 'admin'];
    roles.forEach(r => localStorage.removeItem(`branding_${r}`));

    // 3. Clear service worker version markers
    if ('serviceWorker' in navigator) {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update();
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
        }
      } catch (swErr) {
        console.error('[PWA Update] SW registration update failed:', swErr);
      }
    }

    // 4. Force refresh prompt or soft update
    const isHardUpdate = data?.forceRefresh === 'true' || data?.forceRefresh === true || data?.forceRefresh === 'force';
    if (isHardUpdate) {
      setUpdateNotes(data?.body || data?.releaseNotes || 'New update installed. Reload now.');
      setShowUpdatePrompt(true);
    } else {
      reloadTimerRef.current = setTimeout(() => {
        window.location.reload();
      }, 1000);
    }
  };

  useEffect(() => {
    const handleUpdateReceived = (e) => {
      triggerCacheClearAndPrompt(e.detail);
    };
    window.addEventListener('appUpdateReceived', handleUpdateReceived);
    return () => window.removeEventListener('appUpdateReceived', handleUpdateReceived);
  }, []);

  // Cleanup reload timer on unmount to prevent memory leaks
  useEffect(() => {
    const timer = reloadTimerRef.current;
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  const {
    isDeepLink,
    setIsDeepLink,
    isAuthenticated,
    role: userRole,
    isAdmin,
    setIntendedRoute,
    resetDeepLink,
    refreshUser,
    user,
    systemSettings: globalSettings,
    remoteConfig,
    refreshRemoteConfig,
    activeBranding
  } = useAuth();

  useNativeAppLifecycle({
    isAuthenticated,
    userRole,
    refreshUser,
    setIsDeepLink,
    setIntendedRoute,
  });

  const [showSplash, setShowSplash] = useState(() => {
    const isStandalone = typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone);
    return !!(isStandalone && !sessionStorage.getItem('splash_shown'));
  });
  const [splashFade, setSplashFade] = useState(false);

  // Check if current route is a protected/dashboard route (Optimized: memoized)
  const isDashboardRoute = React.useMemo(() =>
    /^\/(admin|customer|provider)/.test(loc.pathname),
    [loc.pathname]
  );

  useEffect(() => {
    if (globalSettings?.timeFormat) {
      document.documentElement.dataset.timeFormat = globalSettings.timeFormat;
    }
  }, [globalSettings?.timeFormat]);

  // Session-based Splash Screen check (PWA only, 2-3 seconds duration)
  useEffect(() => {
    if (showSplash) {
      const fadeTimeout = setTimeout(() => {
        setSplashFade(true);
      }, 2500);
      const removeTimeout = setTimeout(() => {
        setShowSplash(false);
        sessionStorage.setItem('splash_shown', 'true');
      }, 3000);
      return () => {
        clearTimeout(fadeTimeout);
        clearTimeout(removeTimeout);
      };
    }
  }, [showSplash]);

  // Fetch dynamic branding settings and apply dynamically based on current route context
  useEffect(() => {
    if (isNativePlatform()) {
      const resolvedFavicon = activeBranding?.favicon || activeBranding?.icon || activeBranding?.logo || globalSettings?.logo || FALLBACK_ASSETS.FAVICON;
      applyDocumentSettings({
        companyName: activeBranding?.appName || globalSettings?.companyName || (isProviderTarget ? 'Raj Electrical Partner' : 'Raj Electrical Services'),
        shortName: activeBranding?.shortName || globalSettings?.companyName || 'Raj Service',
        favicon: resolvedFavicon,
        description: activeBranding?.description || globalSettings?.tagline || '',
        icon: activeBranding?.icon || activeBranding?.logo || globalSettings?.logo || FALLBACK_ASSETS.APP_ICON,
      }, isDashboardRoute);
      return;
    }

    // Detect standalone display mode and persist install role if missing (Web/PWA only)
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    if (isStandalone && !localStorage.getItem("installRole")) {
      const detectedRole = loc.pathname.startsWith("/provider") ? "provider" : "customer";
      localStorage.setItem("installRole", detectedRole);
      localStorage.setItem("installMode", "standalone");
    }

    let currentRole = null;
    if (loc.pathname.startsWith("/admin")) {
      currentRole = "admin";
    } else if (loc.pathname.startsWith("/provider")) {
      currentRole = "provider";
    } else if (loc.pathname.startsWith("/customer")) {
      currentRole = "customer";
    } else if (isAuthenticated && userRole) {
      currentRole = userRole;
    } else {
      currentRole = localStorage.getItem("installRole");
      if (!currentRole || !["customer", "provider", "admin"].includes(currentRole)) {
        currentRole = "customer";
      }
    }

    const manifestUrl = generateManifestUrl(currentRole, activeBranding);
    // Favicon sequence: globalSettings.favicon -> activeBranding.favicon -> activeBranding.icon -> activeBranding.logo -> globalSettings.logo -> fallback -> favicon.ico
    const resolvedFavicon = globalSettings?.favicon || activeBranding?.favicon || activeBranding?.icon || activeBranding?.logo || globalSettings?.logo || FALLBACK_ASSETS.FAVICON;

    const settings = {
      companyName: activeBranding?.browserTitle || activeBranding?.appName || globalSettings?.companyName || "Raj Electrical Service",
      shortName: activeBranding?.shortName || globalSettings?.companyName || "Raj Service",
      favicon: resolvedFavicon,
      description: activeBranding?.description || globalSettings?.tagline || "",
      manifestUrl: manifestUrl,
      icon: activeBranding?.icon || activeBranding?.logo || globalSettings?.logo || FALLBACK_ASSETS.APP_ICON,
      splashScreen: globalSettings?.customerBranding?.splashScreen || activeBranding?.splashScreen || null
    };

    applyDocumentSettings(settings, isDashboardRoute);
  }, [globalSettings, activeBranding, loc.pathname, isAuthenticated, userRole, isDashboardRoute]);

  // PWA version update check (Web/PWA only — never reload native Capacitor WebView or interrupt payments/forms)
  useEffect(() => {
    if (isNativePlatform() || isAndroidBuild || isAdminTarget) return;
    let timer;
    let currentRole = null;
    if (loc.pathname.startsWith("/admin")) {
      currentRole = "admin";
    } else if (loc.pathname.startsWith("/provider")) {
      currentRole = "provider";
    } else if (loc.pathname.startsWith("/customer")) {
      currentRole = "customer";
    } else if (isAuthenticated && userRole) {
      currentRole = userRole;
    } else {
      currentRole = localStorage.getItem("installRole");
      if (!currentRole || !["customer", "provider", "admin"].includes(currentRole)) {
        currentRole = "customer";
      }
    }

    const serverVersion = activeBranding?.appVersion;
    if (serverVersion && activeBranding?.role === currentRole) {
      const localVersionKey = `app_version_${currentRole}`;
      const localVersion = parseInt(localStorage.getItem(localVersionKey) || '1', 10);

      if (serverVersion > localVersion) {
        console.log(`[PWA Update] Server version ${serverVersion} is newer than local version ${localVersion}. Upgrading...`);
        localStorage.setItem(localVersionKey, serverVersion.toString());

        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.getRegistrations().then((registrations) => {
            for (const registration of registrations) {
              registration.update().catch(err => console.error('SW update failed:', err));
              if (registration.waiting) {
                registration.waiting.postMessage({ type: 'SKIP_WAITING' });
              } else if (registration.active) {
                registration.active.postMessage({ type: 'SKIP_WAITING' });
              }
            }
          });
        }

        const lowerPath = loc.pathname.toLowerCase();
        const isCriticalFlow =
          lowerPath.includes('payment') ||
          lowerPath.includes('checkout') ||
          lowerPath.includes('book') ||
          Boolean(document.querySelector('.razorpay-container, iframe[src*="razorpay"], [role="dialog"], [aria-modal="true"]'));

        if (isCriticalFlow) {
          setUpdateNotes('A new update is ready. Click Reload Now when you finish.');
          setShowUpdatePrompt(true);
        } else {
          timer = setTimeout(() => {
            window.location.reload();
          }, 800);
          reloadTimerRef.current = timer;
        }
      }
    }
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, [activeBranding, loc.pathname, isAuthenticated, userRole]);

  const navigate_fn = useNavigate();

  // 🔄 AUTO-REDIRECT: If logged-in, don't show Home/Login page
  useEffect(() => {
    // Only redirect if they land on public "/" route
    if (isAuthenticated && loc.pathname === "/") {
      if (userRole === 'admin' || user?.isAdmin) {
        navigate_fn('/admin/dashboard', { replace: true });
      } else if (userRole === 'provider') {
        navigate_fn('/provider/dashboard', { replace: true });
      } else {
        navigate_fn('/customer/services', { replace: true });
      }
    }
  }, [isAuthenticated, userRole, user, loc.pathname, navigate_fn]);

  // Handle shared referral links (/ref/:code)
  useEffect(() => {
    if (loc.pathname.startsWith("/ref/")) {
      const code = loc.pathname.split("/ref/")[1]?.split("?")[0];
      if (code) {
        sessionStorage.setItem("referralCode", code);
        if (code.startsWith("PROV-")) {
          navigate_fn(`/register-provider?ref=${code}`, { replace: true });
        } else {
          navigate_fn(`/register?ref=${code}`, { replace: true });
        }
      }
    }
  }, [loc.pathname, navigate_fn]);

  // 🔔 Handle Cold Start Deep Linking & PWA Update Redirects
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const route = params.get('route');
    const role = params.get('role');
    const entityId = params.get('entityId');
    const updateType = params.get('updateType');
    const forceRefresh = params.get('forceRefresh');

    if (updateType === 'app_update' || updateType === 'branding_update' || forceRefresh === 'true') {
      // Clear URL params to avoid loops
      const newUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', newUrl);
      console.log('[PWA Cold Start] Branding or app update detected. Initializing clear...');
      triggerCacheClearAndPrompt({
        forceRefresh: forceRefresh || 'true',
        body: params.get('body') || params.get('releaseNotes') || 'New update installed. Reload now.'
      });
      return;
    }

    const installTarget = params.get('install');
    if (installTarget && ['customer', 'provider'].includes(installTarget)) {
      // Clear URL params to avoid loops
      const newUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', newUrl);

      localStorage.setItem("installMode", "standalone");
      localStorage.setItem("installRole", installTarget);

      // Dispatch trigger PWA install event after a brief delay to let page mount
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('triggerPwaInstall', {
          detail: { role: installTarget }
        }));
      }, 800);
      return;
    }

    if (route) {
      setIsDeepLink(true);

      const newUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', newUrl);

      const targetRouteWithEntity = route + (entityId ? (route.includes('?') ? '&' : '?') + 'entityId=' + entityId : '');

      if (!isAuthenticated) {
        setIntendedRoute(targetRouteWithEntity);
        navigate_fn('/login');
        return;
      }

      if (role && role !== userRole && !(role === 'admin' && isAdmin)) {
        if (userRole === 'admin' || isAdmin) navigate_fn('/admin/dashboard');
        else if (userRole === 'provider') navigate_fn('/provider/dashboard');
        else navigate_fn('/customer/services');
        return;
      }

      navigate_fn(targetRouteWithEntity, { state: { fromNotification: true } });
    }
  }, [isAuthenticated, userRole, isAdmin, navigate_fn, setIsDeepLink, setIntendedRoute]);

  // 🔄 Reset deep link state on manual navigation
  useEffect(() => {
    if (!loc.state?.fromNotification) {
      resetDeepLink?.();
    }
  }, [loc.pathname, loc.state, resetDeepLink]);

  const maintenanceTarget = isCustomerTarget
    ? 'customer'
    : isProviderTarget
      ? 'provider'
      : loc.pathname.startsWith('/customer')
        ? 'customerWeb'
        : loc.pathname.startsWith('/provider')
          ? 'providerWeb'
          : 'web';

  const isTargetMaintActive = (() => {
    const m = remoteConfig?.maintenanceMode?.[maintenanceTarget];
    if (!m || !m.enabled) return false;
    const nowMs = Date.now();
    if (m.scheduledStart) {
      const s = new Date(m.scheduledStart).getTime();
      if (!Number.isNaN(s) && nowMs < s) return false;
    }
    if (m.autoExpire !== false && m.expectedEnd) {
      const e = new Date(m.expectedEnd).getTime();
      if (!Number.isNaN(e) && nowMs >= e) return false;
    }
    return true;
  })();

  const isMaintenanceBlocked = Boolean(
    isTargetMaintActive &&
    !isAdmin &&
    userRole !== 'admin' &&
    !loc.pathname.startsWith('/admin') &&
    loc.pathname !== '/login' &&
    !loc.pathname.toLowerCase().includes('payment') &&
    !loc.pathname.toLowerCase().includes('checkout')
  );

  const resolvedBrand = resolveBrandingForTarget(remoteConfig, APP_TARGET);

  useEffect(() => {
    const onOutage = (e) => {
      setServerOutage({ isOffline: Boolean(e?.detail?.isOffline) });
    };
    const onRecovered = () => setServerOutage(null);
    const onMaint = () => {
      setServerOutage(null);
      refreshRemoteConfig?.(APP_TARGET);
    };
    const onOffline = () => setServerOutage({ isOffline: true });
    const onOnline = () => {
      refreshRemoteConfig?.(APP_TARGET);
    };

    window.addEventListener('raj:server-outage', onOutage);
    window.addEventListener('raj:server-recovered', onRecovered);
    window.addEventListener('raj:maintenance-active', onMaint);
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('raj:server-outage', onOutage);
      window.removeEventListener('raj:server-recovered', onRecovered);
      window.removeEventListener('raj:maintenance-active', onMaint);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, [refreshRemoteConfig]);

  return (
    <Suspense fallback={<LoadingSpinner />}>
      <TopProgressBar />

      {/* 🌟 Dynamic In-App Splash Screen Overlay */}
      {showSplash && (
        <div
          className={`fixed inset-0 z-[100000] flex flex-col items-center justify-center bg-white transition-all duration-500 ease-in-out ${splashFade ? 'opacity-0 pointer-events-none' : 'opacity-100'
            }`}
        >
          {(globalSettings?.customerBranding?.splashScreen || activeBranding?.splashScreen) ? (
            <img
              src={globalSettings?.customerBranding?.splashScreen || activeBranding?.splashScreen}
              alt="Loading Application..."
              className="w-full h-full object-cover animate-fade-in"
            />
          ) : (
            <div className="flex flex-col items-center justify-center space-y-4 animate-fade-in">
              <h1 className="text-2xl md:text-3xl font-extrabold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent font-inter tracking-tight">
                {globalSettings?.companyName || "Raj Electrical Service"}
              </h1>
              <div className="w-12 h-1 bg-gradient-to-r from-primary to-accent rounded-full animate-pulse" />
            </div>
          )}
        </div>
      )}

      {/* Hide Navbar on deep link, admin-only build, native apps, or maintenance screen */}
      {(!isMaintenanceBlocked && !isDashboardRoute && !(isDeepLink && isAuthenticated) && !isAdminTarget && !isAndroidBuild && !isNativePlatform() && isWebTarget) && <Navbar />}

      <SocketProvider>
        <RemoteConfigRealtimeSync refreshRemoteConfig={refreshRemoteConfig} />
        <AppUpdatePrompt />
        {isMaintenanceBlocked ? (
          <MaintenanceScreen
            target={maintenanceTarget}
            maintenance={remoteConfig?.maintenanceMode}
            globalMessage={remoteConfig?.maintenanceMode?.globalMessage}
            supportContact={remoteConfig?.maintenanceMode?.supportContact}
            brandName={resolvedBrand.appName}
            logo={resolvedBrand.headerLogo}
            onRetry={() => refreshRemoteConfig?.(APP_TARGET)}
          />
        ) : serverOutage && !loc.pathname.startsWith('/admin') ? (
          <ServerUnavailableScreen
            isOffline={serverOutage.isOffline}
            brandName={resolvedBrand.appName}
            logo={resolvedBrand.headerLogo}
            supportContact={remoteConfig?.maintenanceMode?.supportContact}
            onRetry={() => refreshRemoteConfig?.(APP_TARGET)}
          />
        ) : (
        <>
          <UpcomingMaintenanceBanner
            schedules={remoteConfig?.maintenanceSchedules}
            target={maintenanceTarget}
          />
          <Routes>
          {/* Public routes (Website shows Home/About/Contact; Role apps & Native apps open directly to Login) */}
          <Route path="/" element={(isProviderTarget || isCustomerTarget || isAdminTarget || isNativePlatform()) ? <LoginPage /> : <Home />} />
          {isWebTarget && !isAndroidBuild && !isNativePlatform() && (
            <>
              <Route path="/about" element={<AboutPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/careers" element={<CareersPage />} />
              <Route path="/contact" element={<ContactPage />} />
            </>
          )}
          {(isWebTarget || isCustomerTarget) && (
            <Route path="/register" element={<CustomerRegistration />} />
          )}
          {(isWebTarget || isProviderTarget) && (
            <Route path="/register-provider" element={<ProviderRegistration />} />
          )}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/unauthorized" element={<Unauthorized />} />
          <Route path="/terms-and-conditions" element={<TermsAndConditions />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          {isWebTarget && (
            <>
              <Route path="/download-app" element={<DownloadAppPage />} />
              <Route path="/apps" element={<DownloadAppPage />} />
              <Route path="/download/apps" element={<DownloadAppPage />} />
              <Route path="/download/customer" element={<DownloadAppPage defaultApp="customer" />} />
              <Route path="/download/provider" element={<DownloadAppPage defaultApp="provider" />} />
            </>
          )}

          {/* Protected admin routes (Web & Admin builds only) */}
          {(isWebTarget || isAdminTarget) && <Route path="admin/*" element={<AdminRoutes />} />}

          {/* Protected customer routes */}
          {(isWebTarget || isCustomerTarget) && (
            <Route path="customer/*" element={<CustomerRoutes />} />
          )}

          {/* Protected provider routes */}
          {(isWebTarget || isProviderTarget) && (
            <Route path="provider/*" element={<ProviderRoutes />} />
          )}

          {/* 404 Not Found Route - role/native apps redirect cleanly to role root instead of website 404 */}
          <Route
            path="*"
            element={(isCustomerTarget || isProviderTarget || isAdminTarget || isNativePlatform()) ? <Navigate to="/" replace /> : <NotFound />}
          />
        </Routes>
        </>
        )}
      </SocketProvider>

      {/* Show Footer for public web routes only (hidden in native Customer/Provider & Admin apps) */}
      {(!isMaintenanceBlocked && isWebTarget && !isAndroidBuild && !isNativePlatform() && (!isDashboardRoute || loc.pathname === '/customer/services')) && <Footer />}

      {/* 🔔 Premium Hard Update Reload Prompt Banner Dialog */}
      {showUpdatePrompt && (
        <div className="fixed top-4 left-1/2 transform -translate-x-1/2 z-[9999] w-[92%] max-w-md bg-slate-900 border border-slate-800 text-white rounded-2xl shadow-2xl p-4 flex items-center justify-between gap-4 animate-in slide-in-from-top-6 duration-300">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/10 flex items-center justify-center flex-shrink-0 text-teal-400">
              <FiRefreshCw className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <span className="text-xs font-black uppercase tracking-wider text-teal-400">PWA System Update</span>
              <p className="text-[10.5px] text-slate-300 leading-tight font-medium">
                {updateNotes || "New update installed. Reload now."}
              </p>
            </div>
          </div>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs rounded-xl shadow-md transition-all flex-shrink-0 whitespace-nowrap active:scale-95"
          >
            Reload Now
          </button>
        </div>
      )}
      {!isAdminTarget && !isAndroidBuild && !isNativePlatform() && <AppInstall />}
    </Suspense>
  );
};

export default App;
