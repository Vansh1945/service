import React, { useRef, useState } from 'react';
import {
  PackageCheck,
  UploadCloud,
  Link as LinkIcon,
  CheckCircle2,
  Archive,
  ShieldCheck,
  Download,
  XCircle,
  Loader2,
  AlertTriangle,
  Share2,
  Copy,
  ChevronDown,
  ChevronUp,
  Eye,
  X,
} from 'lucide-react';
import { toast } from '../../../../../components/ui/Toast';
import { useConfirm } from '../../../../../context/ConfirmContext';
import * as SystemService from '../../../../../services/SystemService';

const formatBytes = (bytes) => {
  const num = Number(bytes);
  if (!num || Number.isNaN(num)) return '—';
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
};

const resolvePublicDownloadUrl = (target) => {
  const apiBase = (import.meta.env.VITE_BACKEND_URL || `${window.location.origin}/api`).replace(/\/+$/, '');
  return `${apiBase}/system-setting/releases/download/${target}`;
};

const resolveShareUrl = (target) => `${window.location.origin}/download/${target}`;

const getReleaseAvailability = (targetRelease, hasPublished) => {
  if (!hasPublished) {
    return { label: 'Not Published', cls: 'bg-neutral-100 text-neutral-600', ready: false };
  }
  if (targetRelease.verified === false) {
    return { label: 'Verification Failed', cls: 'bg-danger-light text-danger', ready: false };
  }
  if (targetRelease.storageAvailable === false) {
    const err = String(targetRelease.storageError || '').toLowerCase();
    if (err.includes('not configured') || err.includes('unavailable')) {
      return { label: 'Storage Unavailable', cls: 'bg-danger-light text-danger', ready: false };
    }
    return { label: 'File Missing', cls: 'bg-danger-light text-danger', ready: false };
  }
  return { label: 'Ready to Download', cls: 'bg-success-light text-success', ready: true };
};

const ReleasesTab = ({
  appReleases = {},
  customerBranding = {},
  providerBranding = {},
  companyName = 'Raj Electrical Services',
  masterIcon = '',
  onReload,
}) => {
  const confirm = useConfirm();
  const abortRef = useRef(null);

  const [target, setTarget] = useState('customer');
  const [mode, setMode] = useState('upload'); // 'upload' | 'register'
  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifyingStorage, setVerifyingStorage] = useState(false);
  const [repairReleaseId, setRepairReleaseId] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [inspectError, setInspectError] = useState('');
  const [detectedMeta, setDetectedMeta] = useState(null);
  const [apkFile, setApkFile] = useState(null);

  const [showTechDetails, setShowTechDetails] = useState(false);
  const [showAdvancedUpload, setShowAdvancedUpload] = useState(false);
  const [showPreviousVersions, setShowPreviousVersions] = useState(false);
  const [detailItem, setDetailItem] = useState(null);

  const [form, setForm] = useState({
    versionName: '',
    versionCode: '',
    minSupportedVersionCode: '',
    releaseType: 'optional',
    releaseNotes: '',
    apkUrl: '',
    playStoreUrl: '',
    apkSize: '',
    sha256: '',
    signingCertFingerprint: '',
  });

  const targetRelease = appReleases?.[target] || {};
  const history = Array.isArray(targetRelease.history) ? targetRelease.history : [];
  const hasPublished = Boolean(targetRelease.apkUrl && targetRelease.latestVersionCode);
  const publishedHistoryItem = history.find((h) => h.status === 'published');
  const availability = getReleaseAvailability(targetRelease, hasPublished);

  const activeBranding = target === 'customer' ? customerBranding : providerBranding;
  const appDisplayName =
    activeBranding?.appName || (target === 'customer' ? companyName : `${companyName} Partner`);
  const appDisplayIcon = activeBranding?.icon || masterIcon || '/icon-192.png';

  const resetForm = () => {
    setApkFile(null);
    setDetectedMeta(null);
    setInspectError('');
    setRepairReleaseId('');
    setUploadProgress(0);
    setForm({
      versionName: '',
      versionCode: '',
      minSupportedVersionCode: '',
      releaseType: 'optional',
      releaseNotes: '',
      apkUrl: '',
      playStoreUrl: '',
      apkSize: '',
      sha256: '',
      signingCertFingerprint: '',
    });
  };

  const handleTargetSwitch = (nextTarget) => {
    setTarget(nextTarget);
    resetForm();
  };

  const handleCancelActive = () => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setInspecting(false);
    setSubmitting(false);
    setUploadProgress(0);
  };

  const handleFileSelect = async (file) => {
    setApkFile(file || null);
    setDetectedMeta(null);
    setInspectError('');
    if (!file) return;

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setInspecting(true);
      setUploadProgress(0);
      const fd = new FormData();
      fd.append('apk', file);
      fd.append('target', target);

      const res = await SystemService.inspectApkRelease(fd, {
        signal: controller.signal,
        onUploadProgress: (evt) => {
          if (evt.total) {
            setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
          }
        },
      });
      const meta = res.data?.data;
      setDetectedMeta(meta || null);
      if (meta) {
        setForm((prev) => ({
          ...prev,
          versionName: meta.versionName || prev.versionName || '',
          versionCode: meta.versionCode ? String(meta.versionCode) : prev.versionCode || '',
        }));
      }
      toast('Signed APK verified successfully.', 'success');
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
        setInspectError('APK inspection cancelled.');
      } else {
        const msg = err.response?.data?.message || 'APK verification failed.';
        setInspectError(msg);
        toast(msg, 'error');
      }
    } finally {
      setInspecting(false);
      setUploadProgress(0);
      abortRef.current = null;
    }
  };

  const computeMinSupported = (vCode) => {
    if (form.minSupportedVersionCode && Number(form.minSupportedVersionCode) >= 1) {
      return String(Number(form.minSupportedVersionCode));
    }
    if (form.releaseType === 'mandatory') {
      return String(Number(vCode) || 1);
    }
    return String(targetRelease.minSupportedVersionCode || 1);
  };

  const handleUploadOrRegister = async (publishNow) => {
    const vName = detectedMeta?.versionName || form.versionName;
    const vCode = detectedMeta?.versionCode || form.versionCode;

    if (mode === 'upload' && !apkFile) {
      toast('Please select a signed .apk file.', 'error');
      return;
    }
    if (mode === 'upload' && inspectError) {
      toast('Please select a valid verified APK before continuing.', 'error');
      return;
    }
    if (!vName || !vCode) {
      toast('Version Name and Version Code could not be detected.', 'error');
      return;
    }

    if (publishNow) {
      const ok = await confirm({
        title: `Publish ${appDisplayName} v${vName}?`,
        message:
          form.releaseType === 'mandatory'
            ? 'This is a REQUIRED update. Existing users below this version will be required to update.'
            : 'This verified APK will immediately go live for public downloads.',
        confirmText: 'Publish App',
      });
      if (!ok) return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setSubmitting(true);
      setUploadProgress(0);
      const minSupported = computeMinSupported(vCode);

      if (mode === 'upload') {
        const fd = new FormData();
        fd.append('apk', apkFile);
        fd.append('target', target);
        fd.append('versionName', vName);
        fd.append('versionCode', String(vCode));
        fd.append('minSupportedVersionCode', minSupported);
        fd.append('releaseType', form.releaseType);
        fd.append('releaseNotes', form.releaseNotes);
        fd.append('playStoreUrl', form.playStoreUrl);
        fd.append('publishNow', String(publishNow));
        if (repairReleaseId) {
          fd.append('repairReleaseId', repairReleaseId);
        }

        const res = await SystemService.uploadApkRelease(fd, {
          timeout: 300000,
          signal: controller.signal,
          onUploadProgress: (evt) => {
            if (evt.total) {
              setUploadProgress(Math.round((evt.loaded * 100) / evt.total));
            }
          },
        });
        toast(res.data?.message || 'APK uploaded', 'success');
      } else {
        const res = await SystemService.registerApkRelease({
          target,
          appId: target === 'customer' ? 'com.rajelectrical.customer' : 'com.rajelectrical.provider',
          ...form,
          versionCode: Number(form.versionCode),
          minSupportedVersionCode: Number(minSupported),
          apkSize: Number(form.apkSize) || 0,
          publishNow,
        });
        toast(res.data?.message || 'Release registered', 'success');
      }

      resetForm();
      await onReload?.();
    } catch (err) {
      if (err.name === 'CanceledError' || err.code === 'ERR_CANCELED') {
        toast('Upload cancelled.', 'info');
      } else {
        toast(err.response?.data?.message || err.message || 'Failed to save release', 'error');
      }
    } finally {
      setSubmitting(false);
      setUploadProgress(0);
      abortRef.current = null;
    }
  };

  const handleStatusChange = async (releaseId, status, item) => {
    const isUnpublish = status !== 'published' && item.status === 'published';
    const ok = await confirm({
      title:
        status === 'published'
          ? `Publish v${item.versionName}?`
          : isUnpublish
            ? `Unpublish v${item.versionName}?`
            : `Archive v${item.versionName}?`,
      message:
        status === 'published'
          ? 'This verified release will be available on the public Download page.'
          : 'Unpublishing removes this release from public downloads.',
      confirmText: status === 'published' ? 'Publish App' : isUnpublish ? 'Unpublish' : 'Archive',
    });
    if (!ok) return;

    try {
      const res = await SystemService.updateReleaseStatus(target, releaseId, { status });
      toast(res.data?.message || 'Release status updated', 'success');
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'Status update failed', 'error');
    }
  };

  const handleVerifyStorage = async () => {
    try {
      setVerifyingStorage(true);
      const res = await SystemService.verifyReleaseStorage(target);
      const d = res.data?.data;
      if (d?.activeAvailable) {
        toast(`Verified: ${appDisplayName} APK is ready to download.`, 'success');
      } else {
        toast(`Storage check: ${d?.activeReason || 'APK file missing from storage.'}`, 'warning');
      }
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to verify APK storage', 'error');
    } finally {
      setVerifyingStorage(false);
    }
  };

  const handleStartRepair = (item) => {
    setMode('upload');
    setRepairReleaseId(item.releaseId);
    setForm((prev) => ({
      ...prev,
      versionName: item.versionName || '',
      versionCode: String(item.versionCode || ''),
      minSupportedVersionCode: String(item.minSupportedVersionCode || 1),
      releaseType: item.releaseType || 'optional',
      releaseNotes: item.releaseNotes || '',
      playStoreUrl: item.playStoreUrl || '',
    }));
    toast(`Select the signed ${target} APK (v${item.versionName}) below to repair storage.`, 'info');
  };

  const handleCopyShareLink = async () => {
    const url = resolveShareUrl(target);
    try {
      await navigator.clipboard.writeText(url);
      toast('Download page link copied!', 'success');
    } catch {
      toast('Failed to copy link', 'error');
    }
  };

  const handleShareApp = async () => {
    const url = resolveShareUrl(target);
    if (navigator.share) {
      try {
        await navigator.share({ title: appDisplayName, text: `Download ${appDisplayName}`, url });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopyShareLink();
  };

  return (
    <div className="space-y-6">
      {/* Target selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h3 className="text-base font-bold text-text-main font-poppins flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-primary" /> App Management
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Manage, verify, and publish independent Customer and Provider Android apps.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-surface-muted p-1">
          {['customer', 'provider'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => handleTargetSwitch(t)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                target === t ? 'bg-primary text-primary-foreground shadow-sm' : 'text-text-secondary hover:text-text-main'
              }`}
            >
              {t} App
            </button>
          ))}
        </div>
      </div>

      {/* Current Published Release Card */}
      <div className="rounded-2xl border border-border bg-surface-muted/40 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img
              src={appDisplayIcon}
              alt={appDisplayName}
              className="w-12 h-12 rounded-xl border border-border bg-surface object-contain p-1 shrink-0"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-sm font-bold text-text-main">{appDisplayName}</h4>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${availability.cls}`}>
                  {availability.label}
                </span>
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                {hasPublished
                  ? `v${targetRelease.latestVersionName} • ${formatBytes(targetRelease.apkSize)} • Published ${
                      targetRelease.releaseDate ? new Date(targetRelease.releaseDate).toLocaleDateString() : '—'
                    }`
                  : 'No published APK release yet'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {availability.ready ? (
              <a
                href={targetRelease.apkUrl?.startsWith('https://') ? targetRelease.apkUrl : resolvePublicDownloadUrl(target)}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
              >
                <Download className="w-3.5 h-3.5" /> Download APK
              </a>
            ) : hasPublished && publishedHistoryItem ? (
              <button
                type="button"
                onClick={() => handleStartRepair(publishedHistoryItem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-warning-light text-warning text-xs font-semibold hover:opacity-90"
              >
                <UploadCloud className="w-3.5 h-3.5" /> Re-upload APK
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleShareApp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-main hover:bg-surface-muted"
            >
              <Share2 className="w-3.5 h-3.5 text-primary" /> Share App
            </button>
            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-main hover:bg-surface-muted"
            >
              <Copy className="w-3.5 h-3.5" /> Copy Link
            </button>
            <button
              type="button"
              onClick={handleVerifyStorage}
              disabled={verifyingStorage}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-main hover:bg-surface-muted disabled:opacity-50"
            >
              {verifyingStorage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5 text-primary" />}
              Verify
            </button>
            {hasPublished && publishedHistoryItem && (
              <button
                type="button"
                onClick={() => handleStatusChange(publishedHistoryItem.releaseId, 'archived', publishedHistoryItem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-muted hover:bg-surface-muted"
              >
                <Archive className="w-3.5 h-3.5" /> Unpublish
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Upload & Publish Form */}
      <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-text-main">
            {repairReleaseId
              ? `Repair Missing ${target === 'customer' ? 'Customer' : 'Provider'} APK`
              : `Publish New ${target === 'customer' ? 'Customer' : 'Provider'} APK`}
          </h4>
          {repairReleaseId && (
            <button type="button" onClick={resetForm} className="text-xs font-semibold text-text-muted hover:underline">
              Cancel Repair
            </button>
          )}
        </div>

        {mode === 'upload' ? (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1.5">
                Choose Signed Release APK (.apk) *
              </label>
              <input
                type="file"
                accept=".apk,application/vnd.android.package-archive"
                disabled={inspecting || submitting}
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="w-full px-3 py-2.5 rounded-xl border border-border bg-surface-muted text-xs text-text-main"
              />
              <p className="text-[11px] text-text-muted mt-1">
                Version, package ID, file size, and cryptographic signature are verified automatically.
              </p>
            </div>

            {(inspecting || submitting) && (
              <div className="p-3 rounded-xl border border-border bg-surface-muted/40 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-primary">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {inspecting ? 'Verifying APK signature...' : 'Uploading verified APK to persistent storage...'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold">{uploadProgress}%</span>
                    <button
                      type="button"
                      onClick={handleCancelActive}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                  </div>
                </div>
                <div className="w-full h-1.5 rounded-full bg-surface overflow-hidden">
                  <div className="h-full bg-primary transition-all" style={{ width: `${uploadProgress}%` }} />
                </div>
              </div>
            )}

            {inspectError && (
              <div className="p-3 rounded-xl border border-red-500/30 bg-red-500/10 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">{inspectError}</p>
                  <button type="button" onClick={() => handleFileSelect(apkFile)} className="mt-1 underline font-semibold">
                    Retry verification
                  </button>
                </div>
              </div>
            )}

            {detectedMeta && (
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Verified: v{detectedMeta.versionName || '—'} • {formatBytes(detectedMeta.apkSize)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowTechDetails((p) => !p)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                  >
                    {showTechDetails ? 'Hide Technical Details' : 'View Technical Details'}
                    {showTechDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                </div>

                {showTechDetails && (
                  <div className="pt-2 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-text-muted">
                    <div>Package ID: <span className="font-mono text-text-main">{detectedMeta.appId}</span></div>
                    <div>Version Code: <span className="font-mono text-text-main">{detectedMeta.versionCode || '—'}</span></div>
                    <div>Min / Target SDK: <span className="text-text-main">API {detectedMeta.minSdkVersion || 24} / {detectedMeta.targetSdkVersion || 35}</span></div>
                    <div className="truncate" title={detectedMeta.sha256}>SHA-256: <span className="font-mono text-text-main">{detectedMeta.sha256}</span></div>
                    {detectedMeta.signingCertFingerprint && (
                      <div className="sm:col-span-2 truncate" title={detectedMeta.signingCertFingerprint}>
                        Signing Cert: <span className="font-mono text-text-main">{detectedMeta.signingCertFingerprint}</span>
                      </div>
                    )}
                  </div>
                )}

                {(!detectedMeta.versionName || !detectedMeta.versionCode) && (
                  <div className="pt-2 border-t border-border/60 space-y-2">
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      Server could not auto-read Version Name / Version Code from this APK. Enter them manually to continue:
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-text-main mb-1">Version Name *</label>
                        <input
                          type="text"
                          placeholder="e.g. 1.0.4"
                          value={form.versionName ?? ''}
                          onChange={(e) => setForm({ ...form, versionName: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg border border-border bg-surface text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-text-main mb-1">Version Code *</label>
                        <input
                          type="number"
                          min="1"
                          placeholder="e.g. 5"
                          value={form.versionCode ?? ''}
                          onChange={(e) => setForm({ ...form, versionCode: e.target.value })}
                          className="w-full px-3 py-1.5 rounded-lg border border-border bg-surface text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1">Version Name *</label>
              <input
                type="text"
                placeholder="e.g. 1.0.1"
                value={form.versionName ?? ''}
                onChange={(e) => setForm({ ...form, versionName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1">Version Code *</label>
              <input
                type="number"
                min="1"
                placeholder="e.g. 2"
                value={form.versionCode ?? ''}
                onChange={(e) => setForm({ ...form, versionCode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-text-main mb-1">HTTPS APK Download URL *</label>
              <input
                type="url"
                placeholder="https://..."
                value={form.apkUrl ?? ''}
                onChange={(e) => setForm({ ...form, apkUrl: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-text-main mb-1">SHA-256 Checksum (64 hex chars) *</label>
              <input
                type="text"
                placeholder="64-character SHA-256 hex digest"
                value={form.sha256 ?? ''}
                onChange={(e) => setForm({ ...form, sha256: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs font-mono"
              />
            </div>
          </div>
        )}

        {/* Update Policy & Release Notes */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-text-main mb-1.5">Update Policy</label>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'optional', label: 'Optional Update', desc: 'Users can update later' },
                { id: 'mandatory', label: 'Required Update', desc: 'Users must update' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setForm({ ...form, releaseType: opt.id })}
                  className={`p-2.5 rounded-xl border text-left transition-colors ${
                    form.releaseType === opt.id
                      ? 'border-primary bg-primary/5'
                      : 'border-border bg-surface-muted/40 hover:bg-surface-muted'
                  }`}
                >
                  <div className="text-xs font-bold text-text-main">{opt.label}</div>
                  <div className="text-[10px] text-text-muted">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-text-main mb-1.5">Release Notes (Optional)</label>
            <textarea
              rows="2"
              placeholder="What's new in this version..."
              value={form.releaseNotes ?? ''}
              onChange={(e) => setForm({ ...form, releaseNotes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            />
          </div>
        </div>

        {/* Collapsed Advanced Options */}
        <div className="border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setShowAdvancedUpload((p) => !p)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-text-muted hover:text-text-main"
          >
            {showAdvancedUpload ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            Advanced Options (External URL &amp; Min Build Override)
          </button>

          {showAdvancedUpload && (
            <div className="mt-3 p-3.5 rounded-xl border border-border bg-surface-muted/40 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-text-main mb-1">Source Mode</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMode('upload')}
                    className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                      mode === 'upload' ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface'
                    }`}
                  >
                    Upload APK
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold border ${
                      mode === 'register' ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-surface'
                    }`}
                  >
                    <LinkIcon className="w-3 h-3 inline mr-1" />HTTPS URL
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-text-main mb-1">Min Supported Build (Auto)</label>
                <input
                  type="number"
                  min="1"
                  placeholder="Auto"
                  value={form.minSupportedVersionCode ?? ''}
                  onChange={(e) => setForm({ ...form, minSupportedVersionCode: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-border bg-surface text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-text-main mb-1">Google Play URL (Optional)</label>
                <input
                  type="url"
                  placeholder="https://play.google.com/..."
                  value={form.playStoreUrl ?? ''}
                  onChange={(e) => setForm({ ...form, playStoreUrl: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-border bg-surface text-xs"
                />
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting || inspecting}
            onClick={() => handleUploadOrRegister(false)}
            className="px-4 py-2 rounded-xl border border-border bg-surface text-xs font-bold text-text-main hover:bg-surface-muted disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={submitting || inspecting || (mode === 'upload' && !detectedMeta)}
            onClick={() => handleUploadOrRegister(true)}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? 'Publishing...' : 'Publish App'}
          </button>
        </div>
      </div>

      {/* Collapsed Previous App Versions */}
      <div className="rounded-2xl border border-border bg-surface overflow-hidden">
        <button
          type="button"
          onClick={() => setShowPreviousVersions((p) => !p)}
          className="w-full px-5 py-3.5 bg-surface-muted flex items-center justify-between text-left"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Previous App Versions ({history.length})
            </div>
          </div>
          {showPreviousVersions ? <ChevronUp className="w-4 h-4 text-text-muted" /> : <ChevronDown className="w-4 h-4 text-text-muted" />}
        </button>

        {showPreviousVersions && (
          history.length === 0 ? (
            <p className="p-6 text-center text-xs text-text-muted">No versions uploaded yet for {target}.</p>
          ) : (
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-muted/50 text-text-muted border-b border-border">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Version</th>
                    <th className="px-4 py-2.5 font-semibold">Release Date</th>
                    <th className="px-4 py-2.5 font-semibold">File Size</th>
                    <th className="px-4 py-2.5 font-semibold">Status</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.map((item) => (
                    <tr key={item.releaseId} className="hover:bg-surface-muted/50">
                      <td className="px-4 py-3 font-semibold text-text-main">v{item.versionName}</td>
                      <td className="px-4 py-3 text-text-muted">
                        {item.releaseDate ? new Date(item.releaseDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="px-4 py-3 text-text-muted">{formatBytes(item.apkSize)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${
                            item.status === 'published'
                              ? 'bg-success-light text-success'
                              : item.status === 'archived'
                                ? 'bg-neutral-100 text-neutral-500'
                                : 'bg-warning-light text-warning'
                          }`}
                        >
                          {item.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setDetailItem(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface hover:bg-surface-muted text-[11px] font-semibold"
                        >
                          <Eye className="w-3.5 h-3.5 text-primary" /> View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Release Technical Details Modal */}
      {detailItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
            style={{ backgroundColor: 'var(--color-surface, #ffffff)' }}
          >
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface-muted/40">
              <h4 className="text-sm font-bold text-text-main">
                {appDisplayName} — v{detailItem.versionName} (Build {detailItem.versionCode})
              </h4>
              <button type="button" onClick={() => setDetailItem(null)} className="p-1.5 rounded-lg hover:bg-surface-muted text-text-muted">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div><span className="text-text-muted block">Package ID</span><span className="font-mono font-semibold">{detailItem.appId}</span></div>
                <div><span className="text-text-muted block">File Size</span><span className="font-semibold">{formatBytes(detailItem.apkSize)}</span></div>
                <div><span className="text-text-muted block">Update Policy</span><span className="capitalize font-semibold">{detailItem.releaseType === 'mandatory' ? 'Required Update' : 'Optional Update'}</span></div>
                <div><span className="text-text-muted block">Storage</span><span className="font-semibold">{detailItem.storageAvailable === false ? 'Missing' : (detailItem.storageProvider || 'Ready')}</span></div>
              </div>
              <div>
                <span className="text-text-muted block">SHA-256 Checksum</span>
                <span className="font-mono text-[11px] break-all">{detailItem.sha256 || '—'}</span>
              </div>
              {detailItem.signingCertFingerprint && (
                <div>
                  <span className="text-text-muted block">Signing Certificate</span>
                  <span className="font-mono text-[11px] break-all">{detailItem.signingCertFingerprint}</span>
                </div>
              )}
              {detailItem.releaseNotes && (
                <div>
                  <span className="text-text-muted block">Release Notes</span>
                  <p className="text-text-main mt-0.5 whitespace-pre-wrap">{detailItem.releaseNotes}</p>
                </div>
              )}
            </div>
            <div className="px-5 py-3 border-t border-border flex items-center justify-between bg-surface-muted/30">
              <div className="flex gap-2">
                {detailItem.storageAvailable === false && (
                  <button
                    type="button"
                    onClick={() => {
                      const item = detailItem;
                      setDetailItem(null);
                      handleStartRepair(item);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-warning-light text-warning text-xs font-semibold"
                  >
                    Re-upload APK
                  </button>
                )}
                {detailItem.status !== 'published' && detailItem.storageAvailable !== false && (
                  <button
                    type="button"
                    onClick={() => {
                      const item = detailItem;
                      setDetailItem(null);
                      handleStatusChange(item.releaseId, 'published', item);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold"
                  >
                    Publish
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setDetailItem(null)}
                className="px-4 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReleasesTab;
