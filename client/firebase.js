import { initializeApp } from "firebase/app";
import { getMessaging, isSupported as isMessagingSupported } from "firebase/messaging";
import { getAuth, browserLocalPersistence, setPersistence } from "firebase/auth";
import { getAnalytics, logEvent, isSupported as isAnalyticsSupported } from "firebase/analytics";
import { getPerformance, trace as firebaseTrace } from "firebase/performance";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { Capacitor } from "@capacitor/core";

const resolveAuthDomain = () => {
    const envAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN;
    if (typeof window === "undefined" || Capacitor.isNativePlatform()) {
        return envAuthDomain;
    }
    const host = window.location.hostname;
    // Use same-origin /__/auth/* proxy on production web (Vercel) to avoid third-party storage partitioning
    if (host && host !== "localhost" && host !== "127.0.0.1") {
        return window.location.host;
    }
    return envAuthDomain;
};

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: resolveAuthDomain(),
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

// Initialize Firebase — single instance
const app = initializeApp(firebaseConfig);

// Messaging instance — only initialize in supported browser environments (never in native Capacitor WebView)
let messaging = null;
if (
    typeof window !== "undefined" &&
    !Capacitor.isNativePlatform() &&
    "Notification" in window &&
    "serviceWorker" in navigator &&
    "PushManager" in window
) {
    try {
        messaging = getMessaging(app);
    } catch (err) {
        console.warn("[Firebase Messaging] Init skipped:", err?.message);
    }
}

export const getMessagingInstance = async () => {
    if (messaging) return messaging;
    if (typeof window === "undefined" || Capacitor.isNativePlatform()) return null;
    try {
        const supported = await isMessagingSupported();
        if (supported) {
            messaging = getMessaging(app);
            return messaging;
        }
    } catch { }
    return null;
};

// Auth instance with explicit local persistence
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(() => { });

// Initialize Firebase Analytics & Performance Monitoring safely (Spark free plan)
let analytics = null;
let perf = null;
if (typeof window !== "undefined" && firebaseConfig.measurementId) {
    isAnalyticsSupported().then((supported) => {
        if (supported) {
            analytics = getAnalytics(app);
            console.log("[Firebase Analytics] Initialized successfully.");
        }
    }).catch(err => {
        console.warn("[Firebase Analytics] Analytics initialization warning:", err.message);
    });
}
if (typeof window !== "undefined" && !Capacitor.isNativePlatform()) {
    try {
        perf = getPerformance(app);
    } catch {}
    const recaptchaSiteKey = import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY;
    if (recaptchaSiteKey) {
        try {
            initializeAppCheck(app, {
                provider: new ReCaptchaV3Provider(recaptchaSiteKey),
                isTokenAutoRefreshEnabled: true
            });
        } catch {}
    }
}

export const startPerfTrace = (traceName) => {
    try {
        if (!perf || !traceName) return null;
        const t = firebaseTrace(perf, traceName);
        t.start();
        return t;
    } catch {
        return null;
    }
};

/**
 * Unified Single-Page Application (SPA) Page View Tracker
 * Sends page_view event to Google Analytics 4 (gtag) and Firebase Analytics
 */
export const trackPageView = (path, title = "") => {
    try {
        const fullPath = path || (window.location.pathname + window.location.search);
        const pageTitle = title || document.title;

        // 1. GA4 gtag config update
        const gaId = import.meta.env.VITE_GA_ID;
        if (typeof window !== "undefined" && typeof window.gtag === "function") {
            if (gaId && gaId !== "%VITE_GA_ID%") {
                window.gtag("config", gaId, {
                    page_path: fullPath,
                    page_title: pageTitle
                });
            }
            window.gtag("event", "page_view", {
                page_path: fullPath,
                page_title: pageTitle
            });
        }

        // 2. Firebase Analytics logEvent
        if (analytics) {
            logEvent(analytics, "page_view", {
                page_path: fullPath,
                page_title: pageTitle
            });
        }
    } catch (err) {
        console.warn("[Analytics] trackPageView error:", err.message);
    }
};

/**
 * Unified External Business Event Tracker
 * Handles GA4, Firebase Analytics, and external event logging
 */
export const trackEvent = (eventName, eventParams = {}) => {
    try {
        if (!eventName) return;

        // 1. GA4 Event Tracking
        if (typeof window !== "undefined" && typeof window.gtag === "function") {
            window.gtag("event", eventName, eventParams);
        }

        // 2. Firebase Analytics Event Tracking
        if (analytics) {
            logEvent(analytics, eventName, eventParams);
        }
    } catch (err) {
        console.warn(`[Analytics] trackEvent (${eventName}) error:`, err.message);
    }
};

/**
 * Core Web Vitals RUM (Real User Monitoring) Tracker
 * Measures LCP, INP, CLS, FCP, TTFB and reports to GA4 + Firebase + Sentry
 */
export const initWebVitals = () => {
    if (typeof window === "undefined") return;

    import("web-vitals").then(({ onLCP, onINP, onCLS, onFCP, onTTFB }) => {
        const sendMetric = (metric) => {
            try {
                if (!metric || !metric.name) return;
                const params = {
                    event_category: "Web Vitals",
                    value: Math.round(metric.name === "CLS" ? (metric.value || 0) * 1000 : (metric.value || 0)),
                    metric_id: metric.id,
                    metric_value: metric.value,
                    metric_rating: metric.rating
                };

                trackEvent(metric.name, params);
            } catch (err) {
                // Ignore web vitals metric tracking failures
            }
        };

        const safeListen = (vitalFn) => {
            try {
                if (typeof vitalFn === "function") {
                    vitalFn(sendMetric);
                }
            } catch (err) {
                console.warn("[Web Vitals] Error initializing metric listener:", err?.message || err);
            }
        };

        safeListen(onLCP);
        safeListen(onINP);
        safeListen(onCLS);
        safeListen(onFCP);
        safeListen(onTTFB);
    }).catch(err => {
        console.warn("[Web Vitals] Failed to load web-vitals module:", err.message);
    });
};

export { app, messaging, auth, analytics };

