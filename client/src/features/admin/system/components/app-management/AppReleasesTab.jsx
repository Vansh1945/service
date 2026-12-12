import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Info, Zap } from 'lucide-react';
import ReleasesTab from './ReleasesTab';
import OtaUpdatesTab from './OtaUpdatesTab';

const isOtaConfigured = Boolean((import.meta.env.VITE_OTA_PUBLIC_KEY || '').trim());

/**
 * Simplified App Management Tab:
 * 1. Customer & Provider APK Management (Upload, Verification, Publication, Sharing, Previous Versions)
 * 2. One short informational note on native APK branding
 * 3. Collapsed Advanced Live Updates (OTA) — shown only when OTA signing key is configured
 */
const AppReleasesTab = ({
  appReleases,
  otaUpdates,
  customerBranding,
  providerBranding,
  companyName,
  masterIcon,
  onReload,
}) => {
  const [showAdvancedOta, setShowAdvancedOta] = useState(false);

  return (
    <div className="space-y-6">
      <ReleasesTab
        appReleases={appReleases}
        customerBranding={customerBranding}
        providerBranding={providerBranding}
        companyName={companyName}
        masterIcon={masterIcon}
        onReload={onReload}
      />

      <div className="rounded-xl border border-border bg-surface-muted/60 px-4 py-3 flex items-start gap-2.5 text-xs text-text-secondary">
        <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <span>
          Native Android launcher names, launcher icons, notification icons, and splash screens are generated automatically from your <strong>Branding</strong> tab during APK builds (<code className="bg-surface px-1 rounded">npm run android:release:all</code>) and require publishing a new signed APK.
        </span>
      </div>

      {isOtaConfigured && (
        <div className="rounded-2xl border border-border bg-surface overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvancedOta((prev) => !prev)}
            className="w-full px-5 py-4 flex items-center justify-between text-left bg-surface-muted hover:bg-neutral-100/60 transition-colors"
          >
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-primary" />
              <div>
                <div className="text-sm font-bold text-neutral-900">Advanced Live Updates (OTA)</div>
                <div className="text-[11px] text-text-muted">Signed frontend bundles for compatible native APKs</div>
              </div>
            </div>
            {showAdvancedOta ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
          </button>

          {showAdvancedOta && (
            <div className="p-5 border-t border-border">
              <OtaUpdatesTab otaUpdates={otaUpdates} onReload={onReload} />
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default AppReleasesTab;
