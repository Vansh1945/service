import React from 'react';
import { Smartphone, AlertCircle, Save } from 'lucide-react';

const NativePrepTab = ({ nativeBrandingPrep = {}, onChange, onSave, saving }) => {
  const updateField = (appTarget, field, val) => {
    onChange({
      ...nativeBrandingPrep,
      [appTarget]: {
        ...(nativeBrandingPrep?.[appTarget] || {}),
        [field]: val,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-warning/30 bg-warning-light/40 p-4 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
        <div className="text-xs text-neutral-800 space-y-1">
          <p className="font-bold">Native Android Branding Requires a New APK Build</p>
          <p className="text-text-secondary leading-relaxed">
            Android launcher icons, installed app labels, native splash screen resources, notification icons, and Application IDs are compiled into the signed APK at build time and cannot be changed remotely.
            Use this section to prepare desired native assets for the next Gradle release build without altering existing Application IDs or signing keys.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {['customer', 'provider'].map((appTarget) => {
          const data = nativeBrandingPrep?.[appTarget] || {};
          const appId = appTarget === 'customer' ? 'com.rajelectrical.customer' : 'com.rajelectrical.provider';
          return (
            <div key={appTarget} className="rounded-2xl border border-border bg-surface p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-border pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-primary" />
                  <h4 className="text-sm font-bold capitalize text-neutral-900">{appTarget} Native Assets</h4>
                </div>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-surface-muted border border-border text-text-muted">
                  {appId}
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Installed Launcher App Label</label>
                <input
                  type="text"
                  value={data.appLabel || ''}
                  onChange={(e) => updateField(appTarget, 'appLabel', e.target.value)}
                  placeholder={appTarget === 'customer' ? 'Raj Electrical Services' : 'Raj Electrical Partner'}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Launcher Icon Asset URL (1024x1024 PNG)</label>
                <input
                  type="url"
                  value={data.launcherIconUrl || ''}
                  onChange={(e) => updateField(appTarget, 'launcherIconUrl', e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Native Notification Icon URL (Monochrome PNG)</label>
                <input
                  type="url"
                  value={data.notificationIconUrl || ''}
                  onChange={(e) => updateField(appTarget, 'notificationIconUrl', e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Splash Logo URL</label>
                  <input
                    type="url"
                    value={data.splashLogoUrl || ''}
                    onChange={(e) => updateField(appTarget, 'splashLogoUrl', e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Splash Background</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={data.splashBackgroundColor || '#0D9488'}
                      onChange={(e) => updateField(appTarget, 'splashBackgroundColor', e.target.value)}
                      className="w-9 h-9 rounded-lg border border-border"
                    />
                    <input
                      type="text"
                      value={data.splashBackgroundColor || '#0D9488'}
                      onChange={(e) => updateField(appTarget, 'splashBackgroundColor', e.target.value)}
                      className="flex-1 px-2.5 py-2 rounded-xl border border-border text-xs font-mono"
                    />
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-warning font-medium">
                Requires new APK build via <code className="bg-neutral-100 px-1 rounded">npm run android:{appTarget}:release</code>
              </p>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Native Build Prep'}
        </button>
      </div>
    </div>
  );
};

export default NativePrepTab;
