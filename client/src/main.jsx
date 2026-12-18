import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Sentry from "@sentry/react";
import App from "./App";
import { AuthProvider } from "../src/context/auth";
import { NotificationProvider } from "../src/context/NotificationContext";
import { HelmetProvider } from "react-helmet-async";
import { initWebVitals } from "../firebase";
import "./index.css";

// Initialize Sentry for React Frontend Error Monitoring
if (import.meta.env.VITE_SENTRY_DSN) {
  Sentry.init({
    dsn: import.meta.env.VITE_SENTRY_DSN,
    integrations: [
      Sentry.browserTracingIntegration(),
      Sentry.replayIntegration({ maskAllText: false, blockAllMedia: false }),
    ],
    tracesSampleRate: 0.2,
    replaysSessionSampleRate: 0.05,
    replaysOnErrorSampleRate: 1.0,
    environment: import.meta.env.MODE || 'production',
  });
}

// Initialize Real User Performance Web Vitals tracking
initWebVitals();

// Capture PWA beforeinstallprompt globally as early as possible
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.deferredInstallPrompt = e;
});

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30 * 1000, // 30 seconds stale time
      gcTime: 5 * 60 * 1000, // 5 minutes cache/garbage collection time
    },
  },
});

import { ConfirmProvider } from "./context/ConfirmContext";
import { AppErrorBoundary } from "./components/ui/Error";

const root = ReactDOM.createRoot(document.getElementById("root"));

root.render(
  <React.StrictMode>
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <NotificationProvider>
              <ConfirmProvider>
                <HelmetProvider>
                  <App />
                </HelmetProvider>
              </ConfirmProvider>
            </NotificationProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  </React.StrictMode>
);
import { isAndroidBuild, isAdminTarget, isNativePlatform } from "./config/appTarget";

// Service worker registration is injected automatically by VitePWA (Workbox) for Web & PWA builds only.
// Unregister any legacy /sw.js?v= registrations in native Android or Admin-only builds.
if ((isNativePlatform() || isAndroidBuild || isAdminTarget) && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((r) => r.unregister().catch(() => {}));
  }).catch(() => {});
}
