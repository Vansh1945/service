import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Palette, PackageCheck, AlertTriangle, History, Save, RotateCcw,
  UploadCloud, Trash2, RefreshCw, Building2, ExternalLink, Share2,
  ChevronDown, ChevronUp, Sparkles
} from 'lucide-react';
import { toast } from '../../../components/ui/Toast';
import { useConfirm } from '../../../context/ConfirmContext';
import * as SystemService from '../../../services/SystemService';
import ThemeTab from './components/app-management/ThemeTab';
import AppReleasesTab from './components/app-management/AppReleasesTab';
import MaintenanceFeaturesTab from './components/app-management/MaintenanceFeaturesTab';
import AuditHistoryTab from './components/app-management/AuditHistoryTab';
import SeoSharingTab from './components/app-management/SeoSharingTab';

const TABS = [
  { id: 'branding', label: 'Branding', icon: Building2, desc: 'Two master assets (Company Logo & App Icon), app display names, and optional advanced overrides' },
  { id: 'appearance', label: 'Appearance', icon: Palette, desc: 'Global Light & Dark theme tokens and optional per-panel color overrides' },
  { id: 'seo', label: 'Sharing & SEO', icon: Share2, desc: 'Automatic Open Graph link previews and optional SEO title/description overrides' },
  { id: 'releases', label: 'App Releases', icon: PackageCheck, desc: 'Customer & Provider Android APKs, OTA live updates, and native build prep' },
  { id: 'maintenance', label: 'Maintenance', icon: AlertTriangle, desc: 'Independent scheduled & immediate maintenance per target channel' },
  { id: 'history', label: 'History', icon: History, desc: 'Configuration audit trail by domain and safe version rollback' },
];

const AssetCard = ({ label, subtext, value, onUpload, onRemove, uploading }) => (
  <div className="p-4 border border-border bg-surface-muted rounded-2xl flex flex-col items-center justify-between text-center min-h-[170px] relative">
    <div>
      <div className="text-xs font-bold text-neutral-900">{label}</div>
      {subtext && <div className="text-[11px] text-text-muted mt-0.5">{subtext}</div>}
    </div>
    {value ? (
      <div className="w-full space-y-2.5 mt-3">
        <div className="h-20 w-full bg-surface rounded-xl border border-border flex items-center justify-center p-2">
          <img src={value} alt={label} className="max-h-full max-w-full object-contain rounded" />
        </div>
        <div className="flex items-center justify-center gap-3">
          <label className="cursor-pointer text-[11px] font-semibold text-primary hover:underline">
            Replace
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/x-icon"
              onChange={onUpload}
              disabled={uploading}
              className="hidden"
            />
          </label>
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-danger hover:underline"
          >
            <Trash2 className="w-3 h-3" /> Remove
          </button>
        </div>
      </div>
    ) : (
      <label className="mt-3 cursor-pointer w-full flex-1 flex flex-col items-center justify-center p-4 border-2 border-dashed border-border hover:border-primary rounded-xl transition-colors">
        <UploadCloud className="w-7 h-7 text-text-muted mb-1.5" />
        <span className="text-xs font-semibold text-primary">Upload PNG / JPG / WebP</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,image/x-icon"
          onChange={onUpload}
          disabled={uploading}
          className="hidden"
        />
      </label>
    )}
    {uploading && (
      <div className="absolute inset-0 bg-surface/90 rounded-2xl flex items-center justify-center gap-1.5 text-xs font-semibold text-primary">
        <RefreshCw className="w-4 h-4 animate-spin" /> Processing...
      </div>
    )}
  </div>
);

const OverrideBadge = ({ isOverridden }) => (
  <span
    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
      isOverridden ? 'bg-primary/10 text-primary' : 'bg-neutral-100 text-text-muted'
    }`}
  >
    {isOverridden ? 'Customized' : 'Inherited'}
  </span>
);

const Branding = () => {
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState('branding');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [config, setConfig] = useState(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [appOverrideTarget, setAppOverrideTarget] = useState('customer');
  const [showAdvancedOverrides, setShowAdvancedOverrides] = useState(false);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      const res = await SystemService.getAdminRemoteConfig();
      if (res.data?.success && res.data?.data) {
        setConfig(res.data.data);
        setHasUnsavedChanges(false);
      }
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to load App Management config', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const markDirty = (updater) => {
    setHasUnsavedChanges(true);
    setConfig((prev) => (typeof updater === 'function' ? updater(prev) : updater));
  };

  const handleTabSwitch = async (nextTab) => {
    if (nextTab === activeTab) return;
    if (hasUnsavedChanges) {
      const ok = await confirm({
        title: 'Discard unsaved changes?',
        message: 'You have unpublished changes in the current tab. Switch tabs anyway?',
        confirmText: 'Switch Tab',
      });
      if (!ok) return;
      await loadConfig();
    }
    setActiveTab(nextTab);
  };

  const handleAssetUpload = async (target, assetKey, event, onUploaded) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const key = `${target}.${assetKey}`;
    try {
      setUploadingKey(key);
      const fd = new FormData();
      fd.append('asset', file);
      fd.append('target', target);
      fd.append('assetKey', assetKey);
      const res = await SystemService.uploadRemoteConfigAsset(fd);
      if (res.data?.success && res.data?.data?.url) {
        setHasUnsavedChanges(true);
        onUploaded(res.data.data);
        toast('Asset verified and uploaded. Click Save & Publish to apply live.', 'success');
      }
    } catch (err) {
      toast(err.response?.data?.message || 'Image upload failed', 'error');
    } finally {
      setUploadingKey(null);
      event.target.value = '';
    }
  };

  const savePayload = async (payload, summary) => {
    try {
      setSaving(true);
      const res = await SystemService.updateRemoteConfig({ ...payload, publish: true, summary });
      if (res.data?.success) {
        toast(res.data.message || 'Published live!', 'success');
        setHasUnsavedChanges(false);
        await loadConfig();
      }
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to save configuration', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResetSection = async (section, target = 'all') => {
    const ok = await confirm({
      title: `Reset ${target === 'all' ? section : `${target} ${section}`} to defaults?`,
      message: 'This will restore default settings and publish the reset live.',
      confirmText: 'Reset & Publish',
    });
    if (!ok) return;
    try {
      setSaving(true);
      const res = await SystemService.resetRemoteConfig({ section, target });
      toast(res.data?.message || 'Reset complete', 'success');
      setHasUnsavedChanges(false);
      await loadConfig();
    } catch (err) {
      toast(err.response?.data?.message || 'Reset failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRollback = async (version, domains = 'all') => {
    try {
      setSaving(true);
      const res = await SystemService.rollbackRemoteConfig(version, domains);
      toast(res.data?.message || `Rolled back to v${version}`, 'success');
      setHasUnsavedChanges(false);
      await loadConfig();
    } catch (err) {
      toast(err.response?.data?.message || 'Rollback failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="p-6 flex items-center justify-center min-h-[300px]">
        <RefreshCw className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  const updateTargetBranding = (target, field, val) => {
    const key = `${target}Branding`;
    markDirty((prev) => ({
      ...prev,
      [key]: { ...(prev[key] || {}), [field]: val },
    }));
  };

  const activeTabMeta = TABS.find((t) => t.id === activeTab);
  const overrideKey = `${appOverrideTarget}Branding`;
  const overrideData = config[overrideKey] || {};

  return (
    <div className="p-4 sm:p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-neutral-900 font-poppins">App Management &amp; Branding</h1>
          <p className="text-xs text-text-muted mt-1">
            Canonical configuration (v{config.configVersion || 1}) • Last updated by {config.updatedBy || 'System'}
          </p>
        </div>
        <Link
          to="/admin/settings"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-neutral-800 hover:bg-surface-muted"
        >
          <ExternalLink className="w-3.5 h-3.5 text-primary" /> Edit Company &amp; Legal in System Config
        </Link>
      </div>

      {/* 6 Consolidated Tabs */}
      <div className="space-y-2 border-b border-border pb-3">
        <div className="flex flex-wrap gap-1.5">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => handleTabSwitch(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-surface border border-border text-text-secondary hover:bg-surface-muted hover:text-neutral-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        {activeTabMeta?.desc && (
          <p className="text-xs text-text-muted">{activeTabMeta.desc}</p>
        )}
      </div>

      {/* Tab Content */}
      <div className="rounded-2xl border border-border bg-surface p-5 sm:p-6 shadow-sm">
        {activeTab === 'branding' && (
          <div className="space-y-8">
            {/* Read-Only Canonical Company Summary */}
            <div className="rounded-2xl border border-border bg-surface-muted p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-text-muted uppercase">Canonical Company Identity (System Configuration)</div>
                <div className="text-sm font-bold text-neutral-900">{config.companyName}</div>
                <div className="text-xs text-text-secondary">
                  {config.tagline || 'No tagline'} • {config.phone || 'No phone'} • {config.email || 'No email'}
                </div>
              </div>
              <Link
                to="/admin/settings"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold text-primary hover:bg-neutral-50 shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Edit in System Configuration
              </Link>
            </div>

            {/* Two Master Branding Assets */}
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">Master Brand Assets (Two-Asset Workflow)</h3>
                  <p className="text-xs text-text-muted mt-0.5">
                    Upload once — automatically reused across Website, Admin, Customer, Provider, Loading, Maintenance, and Social Cards.
                  </p>
                </div>
                {hasUnsavedChanges && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-warning-light text-warning">Unsaved Changes</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <AssetCard
                  label="1. Master Company Logo"
                  subtext="Used in Headers, Footers, Login/Register, Loading, Maintenance & Previews"
                  value={config.logo}
                  uploading={uploadingKey === 'general.logo'}
                  onUpload={(e) =>
                    handleAssetUpload('general', 'logo', e, (data) => markDirty({ ...config, logo: data.url }))
                  }
                  onRemove={() => markDirty({ ...config, logo: '' })}
                />
                <AssetCard
                  label="2. Master App Icon"
                  subtext="Auto-derives Browser Favicon, PWA 192/512 Icons & Android Launcher Prep"
                  value={config.appIcon || config.favicon}
                  uploading={uploadingKey === 'general.appIcon'}
                  onUpload={(e) =>
                    handleAssetUpload('general', 'appIcon', e, (data) =>
                      markDirty({
                        ...config,
                        appIcon: data.url,
                        favicon: data.derivedIcons?.favicon || data.url,
                        derivedIcons: data.derivedIcons || config.derivedIcons || {},
                      })
                    )
                  }
                  onRemove={() => markDirty({ ...config, appIcon: '', favicon: '', derivedIcons: {} })}
                />
              </div>

              {config.derivedIcons?.favicon && (
                <div className="rounded-xl border border-border bg-surface-muted p-3 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
                  <span className="inline-flex items-center gap-1 font-semibold text-primary">
                    <Sparkles className="w-3.5 h-3.5" /> Auto-Derived Assets Ready:
                  </span>
                  <span>Favicon (64px)</span>
                  <span>• PWA Icon (192px &amp; 512px)</span>
                  <span>• Monochrome Notification Icon (96px)</span>
                </div>
              )}
            </div>

            {/* Application Display Names */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-neutral-900 border-b border-border pb-2">Application Display Names</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Website Display Name</label>
                  <input
                    type="text"
                    value={config.webBranding?.appName || ''}
                    placeholder={config.companyName}
                    onChange={(e) => updateTargetBranding('web', 'appName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Customer App Display Name</label>
                  <input
                    type="text"
                    value={config.customerBranding?.appName || ''}
                    placeholder={config.companyName}
                    onChange={(e) => updateTargetBranding('customer', 'appName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">Provider App Display Name</label>
                  <input
                    type="text"
                    value={config.providerBranding?.appName || ''}
                    placeholder={config.companyName}
                    onChange={(e) => updateTargetBranding('provider', 'appName', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Collapsed Optional Advanced Branding Overrides */}
            <div className="rounded-2xl border border-border overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedOverrides((p) => !p)}
                className="w-full px-4 py-3 bg-surface-muted flex items-center justify-between text-left"
              >
                <div>
                  <div className="text-sm font-bold text-neutral-900">Advanced Branding Overrides (Optional)</div>
                  <div className="text-[11px] text-text-muted">Only customize if a specific app needs a different logo or dark-mode logo</div>
                </div>
                {showAdvancedOverrides ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
              </button>

              {showAdvancedOverrides && (
                <div className="p-4 space-y-4 border-t border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl border border-border bg-surface-muted p-1">
                      {[
                        { id: 'web', label: 'Website' },
                        { id: 'customer', label: 'Customer App' },
                        { id: 'provider', label: 'Provider App' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setAppOverrideTarget(t.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                            appOverrideTarget === t.id ? 'bg-primary text-primary-foreground' : 'text-text-secondary'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleResetSection('branding', appOverrideTarget)}
                      disabled={saving}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border text-xs font-semibold text-neutral-700 hover:bg-surface-muted"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset {appOverrideTarget} to Global Default
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-neutral-700">Target-Specific Logo</span>
                        <OverrideBadge isOverridden={Boolean(overrideData.logo)} />
                      </div>
                      <AssetCard
                        label={`${appOverrideTarget.toUpperCase()} Custom Logo`}
                        subtext="Leave empty to use Master Company Logo"
                        value={overrideData.logo}
                        uploading={uploadingKey === `${appOverrideTarget}.logo`}
                        onUpload={(e) =>
                          handleAssetUpload(appOverrideTarget, 'logo', e, (data) =>
                            updateTargetBranding(appOverrideTarget, 'logo', data.url)
                          )
                        }
                        onRemove={() => updateTargetBranding(appOverrideTarget, 'logo', '')}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-neutral-700">Dark-Mode Logo Override</span>
                        <OverrideBadge isOverridden={Boolean(overrideData.darkLogo)} />
                      </div>
                      <AssetCard
                        label={`${appOverrideTarget.toUpperCase()} Dark Mode Logo`}
                        subtext="Leave empty to use default logo"
                        value={overrideData.darkLogo}
                        uploading={uploadingKey === `${appOverrideTarget}.darkLogo`}
                        onUpload={(e) =>
                          handleAssetUpload(appOverrideTarget, 'darkLogo', e, (data) =>
                            updateTargetBranding(appOverrideTarget, 'darkLogo', data.url)
                          )
                        }
                        onRemove={() => updateTargetBranding(appOverrideTarget, 'darkLogo', '')}
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  savePayload(
                    {
                      target: 'all',
                      scope: 'branding',
                      general: {
                        logo: config.logo,
                        appIcon: config.appIcon,
                        favicon: config.favicon,
                        derivedIcons: config.derivedIcons,
                      },
                      webBranding: config.webBranding,
                      customerBranding: config.customerBranding,
                      providerBranding: config.providerBranding,
                    },
                    'Updated master branding assets and display names'
                  )
                }
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Publishing...' : 'Save & Publish Branding'}
              </button>
            </div>
          </div>
        )}

        {activeTab === 'appearance' && (
          <ThemeTab
            themeSettings={config.themeSettings}
            onChange={(next) => markDirty({ ...config, themeSettings: next })}
            onSave={() => savePayload({ target: 'all', scope: 'theme', themeSettings: config.themeSettings }, 'Published appearance theme colors')}
            onReset={() => handleResetSection('theme', 'all')}
            saving={saving}
            hasUnsavedChanges={hasUnsavedChanges}
          />
        )}

        {activeTab === 'seo' && (
          <SeoSharingTab
            seoSettings={config.seoSettings}
            companyName={config.companyName}
            configVersion={config.configVersion || 1}
            onChange={(next) => markDirty({ ...config, seoSettings: next })}
            onSave={() => savePayload({ target: 'all', scope: 'seo', seoSettings: config.seoSettings }, 'Updated Social Sharing & SEO')}
            saving={saving}
          />
        )}

        {activeTab === 'releases' && (
          <AppReleasesTab
            appReleases={config.appReleases}
            otaUpdates={config.otaUpdates}
            nativeBrandingPrep={config.nativeBrandingPrep}
            onChangeNativePrep={(next) => markDirty({ ...config, nativeBrandingPrep: next })}
            onSaveNativePrep={() => savePayload({ target: 'all', scope: 'native', nativeBrandingPrep: config.nativeBrandingPrep }, 'Saved native build prep')}
            saving={saving}
            onReload={loadConfig}
          />
        )}

        {activeTab === 'maintenance' && (
          <MaintenanceFeaturesTab
            maintenanceMode={config.maintenanceMode}
            onChangeMaintenance={(next) => markDirty({ ...config, maintenanceMode: next })}
            onSave={() =>
              savePayload(
                {
                  target: 'all',
                  scope: 'maintenance',
                  maintenanceMode: config.maintenanceMode,
                },
                'Updated independent maintenance settings'
              )
            }
            saving={saving}
            hasUnsavedChanges={hasUnsavedChanges}
          />
        )}

        {activeTab === 'history' && (
          <AuditHistoryTab
            auditLogs={config.configAuditLogs || []}
            snapshots={config.configSnapshots || []}
            currentConfig={config}
            onRollback={handleRollback}
            saving={saving}
          />
        )}
      </div>
    </div>
  );
};

export default Branding;
