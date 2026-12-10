import React, { useState, useEffect } from 'react';
import { FiX, FiSmartphone, FiPlusSquare } from 'react-icons/fi';
import { useAuth } from '../context/auth';
import { toast } from './ui/Toast';
import { isNativePlatform } from '../config/appTarget';

const isStandaloneInstalled = () => {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    Boolean(window.navigator.standalone) ||
    document.referrer.includes('android-app://')
  );
};

const IosInstructions = ({ activeBranding, selectedRole, onClose }) => (
  <div className="p-6 md:p-8 space-y-6 animate-fade-in">
    <div className="space-y-2 text-center">
      <div className="w-16 h-16 mx-auto bg-amber-500/10 rounded-2xl flex items-center justify-center text-amber-500 mb-4">
        {activeBranding?.icon || activeBranding?.logo ? (
          <img src={activeBranding.icon || activeBranding.logo} alt="Selected App" className="w-10 h-10 object-cover rounded-lg" />
        ) : (
          <FiSmartphone className="w-8 h-8" />
        )}
      </div>
      <h2 className="text-xl font-bold font-poppins text-text-main">
        Install {activeBranding?.shortName || (selectedRole === 'provider' ? 'Provider Web App' : 'Customer Web App')}
      </h2>
      <p className="text-xs text-text-muted leading-relaxed">
        On iOS Safari, tap Share and add the app to your Home Screen.
      </p>
    </div>

    <div className="bg-surface-muted border border-border rounded-2xl p-4 space-y-3 font-poppins">
      {[
        'Tap the Share button at the bottom of Safari (box with an upward arrow).',
        'Scroll down and tap Add to Home Screen.',
        `Confirm by tapping Add in the top-right corner to launch ${activeBranding?.shortName || 'the Web App'}.`,
      ].map((step, idx) => (
        <div key={idx} className="flex items-start gap-3 text-xs text-text-secondary">
          <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold flex-shrink-0">
            {idx + 1}
          </span>
          <p className="mt-0.5">{step}</p>
        </div>
      ))}
    </div>

    <div className="flex justify-end pt-2">
      <button
        type="button"
        onClick={onClose}
        className="px-6 py-2.5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-xl font-bold text-xs shadow-md transition-all active:scale-95"
      >
        Got It
      </button>
    </div>
  </div>
);

const BrowserInstallInstructions = ({ activeBranding, selectedRole, onClose }) => (
  <div className="p-6 md:p-8 space-y-6 animate-fade-in">
    <div className="space-y-2 text-center">
      <div className="w-16 h-16 mx-auto bg-primary/10 rounded-2xl flex items-center justify-center text-primary mb-4">
        {activeBranding?.icon || activeBranding?.logo ? (
          <img src={activeBranding.icon || activeBranding.logo} alt="Selected App" className="w-10 h-10 object-cover rounded-lg" />
        ) : (
          <FiSmartphone className="w-8 h-8" />
        )}
      </div>
      <h2 className="text-xl font-bold font-poppins text-text-main">
        Install {activeBranding?.appName || (selectedRole === 'provider' ? 'Provider Web App' : 'Customer Web App')}
      </h2>
      <p className="text-xs text-text-muted leading-relaxed">
        Automatic prompt is not currently available in this browser. Install directly from your browser menu:
      </p>
    </div>

    <div className="bg-surface-muted border border-border rounded-2xl p-4 space-y-3 font-poppins">
      <div className="flex items-start gap-3 text-xs text-text-secondary">
        <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold flex-shrink-0">1</span>
        <p className="mt-0.5">
          Open your browser menu (<strong className="text-text-main">⋮</strong> or address bar install icon).
        </p>
      </div>
      <div className="flex items-start gap-3 text-xs text-text-secondary">
        <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold flex-shrink-0">2</span>
        <p className="mt-0.5 flex items-center gap-1.5">
          Select <strong className="text-text-main">Install App</strong> or <strong className="text-text-main">Add to Home Screen</strong> <FiPlusSquare className="inline" />.
        </p>
      </div>
      <div className="flex items-start gap-3 text-xs text-text-secondary">
        <span className="w-5 h-5 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold flex-shrink-0">3</span>
        <p className="mt-0.5">Confirm to launch it as a standalone app.</p>
      </div>
    </div>

    <div className="flex justify-end pt-2">
      <button
        type="button"
        onClick={onClose}
        className="px-6 py-2.5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-xl font-bold text-xs shadow-md transition-all active:scale-95"
      >
        Close
      </button>
    </div>
  </div>
);

const applyRoleManifest = (role, branding) => {
  const apiBase = (import.meta.env.VITE_BACKEND_URL || `${window.location.origin}/api`).replace(/\/+$/, '');
  const manifestUrl = `${apiBase}/system-setting/settings/branding/${role}/manifest?v=${Date.now()}&origin=${encodeURIComponent(window.location.origin)}`;

  let manifestLink = document.querySelector("link[rel='manifest']");
  if (manifestLink) {
    manifestLink.setAttribute('href', manifestUrl);
  } else {
    manifestLink = document.createElement('link');
    manifestLink.rel = 'manifest';
    manifestLink.href = manifestUrl;
    document.head.appendChild(manifestLink);
  }

  localStorage.setItem('installMode', 'standalone');
  localStorage.setItem('installRole', role);

  if (branding) {
    const appleTitle = document.querySelector("meta[name='apple-mobile-web-app-title']");
    if (appleTitle) {
      appleTitle.setAttribute('content', branding.shortName || (role === 'provider' ? 'Provider App' : 'Customer App'));
    }
    const iconUrl = branding.icon || branding.logo || '/icon-192.png';
    const appleIcon = document.querySelector("link[rel='apple-touch-icon']");
    if (appleIcon) appleIcon.setAttribute('href', iconUrl);
  }
};

/**
 * Direct Role-Targeted PWA Installer (No "Choose App to Install" modal).
 * Responds only to `triggerPwaInstall` events carrying `{ detail: { role: 'customer' | 'provider' } }`.
 */
const AppInstall = () => {
  const { systemSettings, remoteConfig, fetchSystemAndBranding } = useAuth();
  const [deferredPrompt, setDeferredPrompt] = useState(
    typeof window !== 'undefined' ? window.deferredInstallPrompt || null : null
  );
  const [instructionMode, setInstructionMode] = useState(null); // null | 'ios' | 'browser'
  const [selectedRole, setSelectedRole] = useState(null);

  const customerBranding = remoteConfig?.customerBranding || systemSettings?.customerBranding || null;
  const providerBranding = remoteConfig?.providerBranding || systemSettings?.providerBranding || null;

  useEffect(() => {
    if (isNativePlatform()) return;
    const handleBIP = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      window.deferredInstallPrompt = e;
    };
    window.addEventListener('beforeinstallprompt', handleBIP);
    return () => window.removeEventListener('beforeinstallprompt', handleBIP);
  }, []);

  useEffect(() => {
    if (isNativePlatform()) return;

    const handleTrigger = async (e) => {
      const targetRole = e?.detail?.role;
      if (!targetRole || !['customer', 'provider'].includes(targetRole)) {
        return;
      }

      if (isStandaloneInstalled()) {
        toast('Web App is already installed on this device.', 'info');
        return;
      }

      const branding = targetRole === 'provider' ? providerBranding : customerBranding;
      applyRoleManifest(targetRole, branding);
      if (fetchSystemAndBranding) {
        fetchSystemAndBranding(targetRole);
      }

      const activePrompt = deferredPrompt || window.deferredInstallPrompt;
      if (activePrompt) {
        try {
          await activePrompt.prompt();
          const { outcome } = await activePrompt.userChoice;
          if (outcome === 'accepted') {
            setDeferredPrompt(null);
            window.deferredInstallPrompt = null;
            toast(`${branding?.shortName || 'Web App'} installation started.`, 'success');
          } else {
            toast('Installation dismissed.', 'info');
          }
          return;
        } catch (err) {
          console.error('[PWA Install] Native prompt error:', err);
        }
      }

      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
      setSelectedRole(targetRole);
      setInstructionMode(isIos ? 'ios' : 'browser');
    };

    window.addEventListener('triggerPwaInstall', handleTrigger);
    return () => window.removeEventListener('triggerPwaInstall', handleTrigger);
  }, [customerBranding, providerBranding, deferredPrompt, fetchSystemAndBranding]);

  if (isNativePlatform() || !instructionMode || !selectedRole) return null;

  const activeBranding = selectedRole === 'provider' ? providerBranding : customerBranding;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="w-full max-w-md bg-surface border border-border rounded-3xl shadow-2xl overflow-hidden relative">
        <button
          type="button"
          onClick={() => setInstructionMode(null)}
          className="absolute top-4 right-4 z-50 p-2 bg-surface-muted hover:bg-neutral-200 text-text-muted rounded-full transition-all"
          aria-label="Close installation instructions"
        >
          <FiX className="w-4 h-4" />
        </button>

        {instructionMode === 'ios' ? (
          <IosInstructions
            activeBranding={activeBranding}
            selectedRole={selectedRole}
            onClose={() => setInstructionMode(null)}
          />
        ) : (
          <BrowserInstallInstructions
            activeBranding={activeBranding}
            selectedRole={selectedRole}
            onClose={() => setInstructionMode(null)}
          />
        )}
      </div>
    </div>
  );
};

export default AppInstall;
