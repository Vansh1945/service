import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import {
  Smartphone,
  Download,
  CheckCircle2,
  Copy,
  Check,
  Share2,
  ExternalLink,
  Clock,
  Globe,
  MessageCircle,
  Mail,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { ANDROID_RELEASES } from '../../../config/appReleases';
import { useAuth } from '../../../context/auth';
import { toast } from '../../../components/ui/Toast';
import { isNativePlatform } from '../../../config/appTarget';
import * as SystemService from '../../../services/SystemService';

const INSTALLATION_STEPS = [
  'Tap "Download APK" above to save the signed Android package (.apk) to your device.',
  'Open your browser downloads or Files app and tap the downloaded .apk file.',
  'If prompted by Android, enable "Allow from this source" for your browser or file manager.',
  'Tap Install and wait for Android to verify the package signature and complete installation.',
  'Open the app from your home screen and sign in with your existing account.',
];

const formatApkSize = (bytesOrStr) => {
  if (!bytesOrStr) return '';
  if (typeof bytesOrStr === 'string' && !/^\d+$/.test(bytesOrStr.trim())) return bytesOrStr;
  const bytes = Number(bytesOrStr);
  if (!bytes || Number.isNaN(bytes)) return '';
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const resolveApiDownloadUrl = (target) => {
  const apiBase = (import.meta.env.VITE_BACKEND_URL || `${window.location.origin}/api`).replace(/\/+$/, '');
  return `${apiBase}/system-setting/releases/download/${target}`;
};

const AppReleaseCard = ({ app, isHighlighted, loading, fetchError, showPwaButton }) => {
  const [showInstructions, setShowInstructions] = useState(false);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [copiedChecksum, setCopiedChecksum] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const isCustomer = app.id === 'customer';
  const isPublished = Boolean(app.hasPublishedRelease && app.downloadUrl);
  const hasPlayStore = Boolean(app.playStoreUrl && app.playStoreUrl.trim());

  const shareUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://rajelectricalservices.vercel.app';
    return `${origin}/download/${app.id}`;
  }, [app.id]);

  const handleCopyChecksum = async () => {
    if (!app.sha256) return;
    try {
      await navigator.clipboard.writeText(app.sha256);
      setCopiedChecksum(true);
      toast('SHA-256 checksum copied', 'success');
      setTimeout(() => setCopiedChecksum(false), 2000);
    } catch {
      toast('Could not copy checksum', 'error');
    }
  };

  const handleShare = async (channel) => {
    const text = `Get ${app.name} (${app.subtitle}): ${shareUrl}`;
    if (channel === 'whatsapp') {
      window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
      return;
    }
    if (channel === 'email') {
      window.location.href = `mailto:?subject=${encodeURIComponent(`Download ${app.name}`)}&body=${encodeURIComponent(text)}`;
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: app.name, text: app.description, url: shareUrl });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast('App link copied to clipboard', 'success');
    } catch {
      toast('Failed to copy link', 'error');
    }
  };

  const handleDownloadApk = () => {
    if (!isPublished) return;
    setDownloading(true);
    try {
      const link = document.createElement('a');
      link.href = app.downloadUrl;
      link.download = app.apkFileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      toast('Could not start APK download. Please try again.', 'error');
    } finally {
      setTimeout(() => setDownloading(false), 1200);
    }
  };

  const handleInstallPwa = () => {
    window.dispatchEvent(new CustomEvent('triggerPwaInstall', { detail: { role: app.id } }));
  };

  return (
    <div
      className={`rounded-2xl border bg-surface p-6 md:p-8 shadow-sm transition-all flex flex-col justify-between ${
        isHighlighted
          ? isCustomer
            ? 'border-primary ring-2 ring-primary/20'
            : 'border-accent ring-2 ring-accent/20'
          : 'border-border'
      }`}
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <div
              className={`w-16 h-16 rounded-2xl p-2 flex items-center justify-center border ${
                isCustomer ? 'bg-primary/10 border-primary/20' : 'bg-accent/10 border-accent/20'
              }`}
            >
              <img
                src={app.icon}
                alt={`${app.name} Icon`}
                className="w-12 h-12 rounded-xl object-contain"
              />
            </div>
            <div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold mb-1 ${
                  isCustomer ? 'bg-primary/10 text-primary' : 'bg-accent/10 text-accent'
                }`}
              >
                {app.roleLabel}
              </span>
              <h2 className="text-xl font-bold text-text-main font-poppins">{app.name}</h2>
              <p className="text-xs font-medium text-text-muted">{app.subtitle}</p>
            </div>
          </div>
        </div>

        <p className="text-sm text-text-secondary leading-relaxed">{app.description}</p>

        {/* Release Status & Metadata */}
        {loading ? (
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted border border-border p-4 animate-pulse">
            <div className="h-9 rounded bg-surface" />
            <div className="h-9 rounded bg-surface" />
            <div className="h-9 rounded bg-surface" />
            <div className="h-9 rounded bg-surface" />
          </div>
        ) : fetchError ? (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Release information is temporarily unavailable. You can still install the Web App below.</span>
          </div>
        ) : isPublished ? (
          <div className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted border border-border p-4 text-xs">
            <div>
              <span className="text-text-muted block">Latest Version</span>
              <span className="font-semibold text-text-main">
                v{app.version} (Build {app.versionCode})
              </span>
            </div>
            <div>
              <span className="text-text-muted block">Release Date</span>
              <span className="font-semibold text-text-main">{app.releaseDate || '—'}</span>
            </div>
            <div>
              <span className="text-text-muted block">Minimum Android</span>
              <span className="font-semibold text-text-main">{app.minAndroid}</span>
            </div>
            <div>
              <span className="text-text-muted block">APK Size</span>
              <span className="font-semibold text-text-main">{app.apkSize}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-surface-muted p-4 text-xs text-text-secondary flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-primary shrink-0" />
            <span>Android APK download coming soon. You can install the instant Web App below.</span>
          </div>
        )}

        {/* Release Notes (shown when published and available) */}
        {isPublished && app.releaseNotes.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-text-muted">What&apos;s New</h3>
            <ul className="space-y-1.5">
              {app.releaseNotes.map((note, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs text-text-secondary">
                  <CheckCircle2 className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isCustomer ? 'text-primary' : 'text-accent'}`} />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Collapsible Technical Details (Package ID + Checksum) */}
        {isPublished && (
          <div>
            <button
              type="button"
              onClick={() => setShowTechDetails((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-text-muted hover:text-text-main"
            >
              <span>Technical Details &amp; Checksum</span>
              {showTechDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            {showTechDetails && (
              <div className="mt-2 rounded-xl border border-border bg-surface-muted p-3 space-y-2 text-[11px]">
                <div className="flex items-center justify-between">
                  <span className="text-text-muted">Package ID:</span>
                  <span className="font-mono font-semibold text-text-main">{app.appId}</span>
                </div>
                {app.sha256 && (
                  <div className="space-y-1 pt-1 border-t border-border/60">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold uppercase text-text-muted">SHA-256 Checksum</span>
                      <button
                        type="button"
                        onClick={handleCopyChecksum}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        {copiedChecksum ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        {copiedChecksum ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <p className="font-mono text-text-secondary break-all">{app.sha256}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="mt-6 pt-5 border-t border-border space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          {isPublished ? (
            <button
              type="button"
              onClick={handleDownloadApk}
              disabled={downloading}
              className={`flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm text-white shadow-sm transition-all active:scale-[0.99] disabled:opacity-70 ${
                isCustomer ? 'bg-primary hover:bg-primary-hover' : 'bg-accent hover:bg-accent-dark'
              }`}
            >
              <Download className="w-4 h-4" />
              {downloading ? 'Starting Download...' : 'Download APK'}
            </button>
          ) : (
            <button
              type="button"
              disabled
              className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl font-bold text-sm bg-surface-muted text-text-muted border border-border cursor-not-allowed"
            >
              <Clock className="w-4 h-4" />
              {fetchError ? 'Download Unavailable' : 'App Download Coming Soon'}
            </button>
          )}

          {showPwaButton && (
            <button
              type="button"
              onClick={handleInstallPwa}
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-xs border border-border bg-surface hover:bg-surface-muted text-text-main transition-colors"
            >
              <Globe className="w-4 h-4 text-primary" />
              Install Web App
            </button>
          )}

          {hasPlayStore && (
            <a
              href={app.playStoreUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl font-semibold text-xs border border-border bg-surface hover:bg-surface-muted text-text-main transition-colors"
            >
              <ExternalLink className="w-4 h-4" />
              Google Play
            </a>
          )}
        </div>

        {/* Share Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="text-xs font-medium text-text-muted">Share app:</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleShare('whatsapp')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-surface-muted text-text-secondary"
              aria-label={`Share ${app.name} on WhatsApp`}
            >
              <MessageCircle className="w-3.5 h-3.5 text-success" />
              WhatsApp
            </button>
            <button
              type="button"
              onClick={() => handleShare('email')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-surface-muted text-text-secondary"
              aria-label={`Share ${app.name} via Email`}
            >
              <Mail className="w-3.5 h-3.5 text-info" />
              Email
            </button>
            <button
              type="button"
              onClick={() => handleShare('copy')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-border hover:bg-surface-muted text-text-secondary"
              aria-label={`Copy ${app.name} link`}
            >
              <Share2 className="w-3.5 h-3.5 text-primary" />
              Share App
            </button>
          </div>
        </div>

        {/* Collapsible Installation Instructions */}
        {isPublished && (
          <div className="pt-1">
            <button
              type="button"
              onClick={() => setShowInstructions((prev) => !prev)}
              className="w-full flex items-center justify-between text-xs font-semibold text-primary hover:underline py-1"
            >
              <span>Android APK Installation Instructions</span>
              {showInstructions ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showInstructions && (
              <ol className="mt-2 space-y-2 rounded-xl bg-surface-muted border border-border p-4 text-xs text-text-secondary list-decimal list-inside">
                {INSTALLATION_STEPS.map((step, i) => (
                  <li key={i} className="leading-relaxed">{step}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

const DownloadApp = ({ defaultApp = null }) => {
  const [searchParams] = useSearchParams();
  const highlightedApp = defaultApp || searchParams.get('app');
  const { systemSettings = {}, remoteConfig, refreshRemoteConfig } = useAuth();
  const [liveConfig, setLiveConfig] = useState(remoteConfig || null);
  const [loading, setLoading] = useState(!remoteConfig);
  const [fetchError, setFetchError] = useState(false);

  const loadLatestReleases = useCallback(async () => {
    try {
      setFetchError(false);
      if (!liveConfig) setLoading(true);
      const res = await SystemService.getPublicRemoteConfig('web');
      if (res.data?.success && res.data?.data) {
        setLiveConfig(res.data.data);
      }
      refreshRemoteConfig?.();
    } catch {
      if (!liveConfig) setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [liveConfig, refreshRemoteConfig]);

  useEffect(() => {
    loadLatestReleases();
  }, []);

  useEffect(() => {
    if (remoteConfig) setLiveConfig(remoteConfig);
  }, [remoteConfig]);

  const activeConfig = liveConfig || remoteConfig;
  const companyName = activeConfig?.companyName || systemSettings?.companyName || 'Raj Electrical Services';
  const showPwaButton = !isNativePlatform();

  const mergeRelease = (target) => {
    const base = ANDROID_RELEASES[target];
    const live = activeConfig?.appReleases?.[target];
    const branding = activeConfig?.[`${target}Branding`];
    const masterIcon = activeConfig?.derivedIcons?.icon512 || activeConfig?.appIcon || activeConfig?.logo;

    const hasPublished = Boolean(live?.hasPublishedRelease || (live?.apkUrl && live.apkUrl.trim()));
    const liveNotes = live?.releaseNotes
      ? live.releaseNotes.split('\n').map((l) => l.trim()).filter(Boolean)
      : [];

    return {
      ...base,
      name: branding?.appName || (target === 'customer' ? companyName : `${companyName} Partner`),
      icon: branding?.icon || branding?.logo || masterIcon || base.icon,
      hasPublishedRelease: hasPublished,
      version: live?.latestVersionName || '',
      versionCode: Number(live?.latestVersionCode || 0),
      releaseDate: live?.releaseDate ? new Date(live.releaseDate).toLocaleDateString() : '',
      minAndroid: live?.minSdkVersion ? `Android API ${live.minSdkVersion}+` : base.minAndroid,
      downloadUrl: hasPublished ? resolveApiDownloadUrl(target) : '',
      apkFileName: `raj-${target}-v${live?.latestVersionName || '1.0.0'}.apk`,
      apkSize: formatApkSize(live?.apkSize),
      sha256: live?.sha256 || '',
      playStoreUrl: live?.playStoreUrl || '',
      releaseNotes: liveNotes.length > 0 ? liveNotes : hasPublished ? base.releaseNotes : [],
    };
  };

  const customerRelease = useMemo(() => mergeRelease('customer'), [activeConfig, companyName]);
  const providerRelease = useMemo(() => mergeRelease('provider'), [activeConfig, companyName]);

  return (
    <div className="min-h-screen bg-background pt-24 pb-16 px-4 sm:px-6 lg:px-8">
      <Helmet>
        <title>Download Apps | {companyName}</title>
        <meta
          name="description"
          content={`Download the official ${companyName} Customer App and Provider App for Android or install the Web App.`}
        />
      </Helmet>

      <div className="max-w-6xl mx-auto space-y-10">
        {/* Hero */}
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-bold">
            <Smartphone className="w-4 h-4" />
            Official Applications
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-text-main font-poppins tracking-tight">
            Get {companyName}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary leading-relaxed">
            Choose the dedicated application for your role. Both Android apps can be installed side-by-side with isolated accounts and notifications.
          </p>
          {fetchError && (
            <button
              type="button"
              onClick={loadLatestReleases}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-primary hover:bg-surface-muted"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry Fetching Releases
            </button>
          )}
        </div>

        {/* Two Application Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8">
          <AppReleaseCard
            app={customerRelease}
            isHighlighted={highlightedApp === 'customer'}
            loading={loading}
            fetchError={fetchError}
            showPwaButton={showPwaButton}
          />
          <AppReleaseCard
            app={providerRelease}
            isHighlighted={highlightedApp === 'provider'}
            loading={loading}
            fetchError={fetchError}
            showPwaButton={showPwaButton}
          />
        </div>
      </div>
    </div>
  );
};

export default DownloadApp;
