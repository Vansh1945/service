import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cpu, PackageCheck, Zap } from 'lucide-react';
import ReleasesTab from './ReleasesTab';
import OtaUpdatesTab from './OtaUpdatesTab';
import NativePrepTab from './NativePrepTab';

/**
 * Consolidated App Releases Tab:
 * 1. Native APK Releases (Versions, signed APK upload/registration, history)
 * 2. Frontend Live Updates (OTA bundles & rollback)
 * 3. Collapsible Advanced Native Branding (Requires a new signed APK)
 */
const AppReleasesTab = ({
  appReleases,
  otaUpdates,
  nativeBrandingPrep,
  onChangeNativePrep,
  onSaveNativePrep,
  saving,
  onReload,
}) => {
  const [showAdvancedNative, setShowAdvancedNative] = useState(false);

  return (
    <div className="space-y-8">
      <div className="rounded-2xl border border-border bg-surface-muted/50 p-5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary mb-4">
          <PackageCheck className="w-4 h-4" /> Native APK Releases
        </div>
        <ReleasesTab appReleases={appReleases} onReload={onReload} />
      </div>

      <div className="rounded-2xl border border-border bg-surface-muted/50 p-5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary mb-4">
          <Zap className="w-4 h-4" /> Frontend Live Updates (OTA)
        </div>
        <OtaUpdatesTab otaUpdates={otaUpdates} onReload={onReload} />
      </div>

      <div className="rounded-2xl border border-border bg-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAdvancedNative((prev) => !prev)}
          className="w-full px-5 py-4 flex items-center justify-between text-left bg-surface-muted hover:bg-neutral-100/60 transition-colors"
        >
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-warning" />
            <div>
              <div className="text-sm font-bold text-neutral-900">Advanced Native Branding (Requires a New Signed APK)</div>
              <div className="text-[11px] text-text-muted">Launcher icon, installed app label, splash assets, and notification icon</div>
            </div>
          </div>
          {showAdvancedNative ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
        </button>

        {showAdvancedNative && (
          <div className="p-5 border-t border-border">
            <NativePrepTab
              nativeBrandingPrep={nativeBrandingPrep}
              onChange={onChangeNativePrep}
              onSave={onSaveNativePrep}
              saving={saving}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default AppReleasesTab;
