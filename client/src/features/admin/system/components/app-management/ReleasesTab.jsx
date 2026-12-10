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

const ReleasesTab = ({ appReleases = {}, onReload }) => {
  const confirm = useConfirm();
  const abortRef = useRef(null);

  const [target, setTarget] = useState('customer');
  const [mode, setMode] = useState('upload'); // 'upload' | 'register'
  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [inspectError, setInspectError] = useState('');
  const [detectedMeta, setDetectedMeta] = useState(null);
  const [apkFile, setApkFile] = useState(null);

  const [form, setForm] = useState({
    versionName: '',
    versionCode: '',
    minSupportedVersionCode: '1',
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

  const resetForm = () => {
    setApkFile(null);
    setDetectedMeta(null);
    setInspectError('');
    setUploadProgress(0);
    setForm({
      versionName: '',
      versionCode: '',
      minSupportedVersionCode: String(targetRelease.minSupportedVersionCode || 1),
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
    setApkFile(null);
    setDetectedMeta(null);
    setInspectError('');
    setUploadProgress(0);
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
          versionName: meta.versionName || prev.versionName,
          versionCode: meta.versionCode ? String(meta.versionCode) : prev.versionCode,
        }));
      }
      toast('Signed APK verified and metadata detected.', 'success');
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
      toast('Version Name and Version Code are required.', 'error');
      return;
    }

    if (publishNow) {
      const ok = await confirm({
        title: `Publish ${target.toUpperCase()} Release v${vName} (Build ${vCode})?`,
        message:
          form.releaseType === 'mandatory'
            ? 'This is a MANDATORY update. Users below the minimum supported versionCode will be required to update.'
            : 'This verified release will immediately go live on the public Download App page and update checks.',
        confirmText: 'Confirm & Publish',
      });
      if (!ok) return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      setSubmitting(true);
      setUploadProgress(0);

      if (mode === 'upload') {
        const fd = new FormData();
        fd.append('apk', apkFile);
        fd.append('target', target);
        fd.append('versionName', vName);
        fd.append('versionCode', String(vCode));
        fd.append('minSupportedVersionCode', form.minSupportedVersionCode || '1');
        fd.append('releaseType', form.releaseType);
        fd.append('releaseNotes', form.releaseNotes);
        fd.append('playStoreUrl', form.playStoreUrl);
        fd.append('publishNow', String(publishNow));

        const res = await SystemService.uploadApkRelease(fd, {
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
          minSupportedVersionCode: Number(form.minSupportedVersionCode) || 1,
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
        toast(err.response?.data?.message || 'Failed to save release', 'error');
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
          ? `Publish v${item.versionName} (Build ${item.versionCode})?`
          : isUnpublish
            ? `Unpublish v${item.versionName}?`
            : `Archive v${item.versionName}?`,
      message:
        status === 'published'
          ? 'This verified release will be exposed on the public Download App page and update checks.'
          : isUnpublish
            ? 'Unpublishing will remove this release from the public Download App page (or revert to the previous published release if available).'
            : 'Archived releases are hidden from new downloads.',
      confirmText: status === 'published' ? 'Publish Release' : isUnpublish ? 'Unpublish' : 'Archive',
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

  return (
    <div className="space-y-6">
      {/* Target selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h3 className="text-base font-bold text-text-main font-poppins flex items-center gap-2">
            <PackageCheck className="w-5 h-5 text-primary" /> Android App Versions &amp; APK Releases
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Independent release channels for Customer (<code className="text-[11px]">com.rajelectrical.customer</code>) and Provider (<code className="text-[11px]">com.rajelectrical.provider</code>).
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

      {/* Live Published Summary */}
      <div className="rounded-2xl border border-border bg-surface-muted/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 flex-1">
            <div>
              <span className="text-[11px] font-semibold text-text-muted uppercase">Published Version</span>
              <p className="text-sm font-bold text-text-main mt-0.5">
                {hasPublished ? `v${targetRelease.latestVersionName} (Build ${targetRelease.latestVersionCode})` : 'Not Published'}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-text-muted uppercase">APK Size</span>
              <p className="text-sm font-bold text-text-main mt-0.5">
                {hasPublished ? formatBytes(targetRelease.apkSize) : '—'}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-text-muted uppercase">Update Policy</span>
              <p className="text-sm font-bold capitalize text-text-main mt-0.5">
                {hasPublished ? targetRelease.updateType || 'optional' : '—'}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-text-muted uppercase">Min Supported Build</span>
              <p className="text-sm font-bold text-text-main mt-0.5">
                Build {targetRelease.minSupportedVersionCode || 1}
              </p>
            </div>
          </div>

          {hasPublished && (
            <div className="flex items-center gap-2">
              <a
                href={resolvePublicDownloadUrl(target)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-xs font-semibold hover:bg-primary/20"
              >
                <Download className="w-3.5 h-3.5" /> Download APK
              </a>
              {publishedHistoryItem && (
                <button
                  type="button"
                  onClick={() => handleStatusChange(publishedHistoryItem.releaseId, 'archived', publishedHistoryItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-main hover:bg-surface-muted"
                >
                  <Archive className="w-3.5 h-3.5" /> Unpublish
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Upload / Register Form */}
      <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-text-main">
            Release New {target === 'customer' ? 'Customer' : 'Provider'} APK
          </h4>
          <div className="inline-flex rounded-lg border border-border bg-surface-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`px-3 py-1 rounded-md font-semibold flex items-center gap-1 ${
                mode === 'upload' ? 'bg-surface shadow-sm text-primary' : 'text-text-muted'
              }`}
            >
              <UploadCloud className="w-3.5 h-3.5" /> Upload Signed APK
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`px-3 py-1 rounded-md font-semibold flex items-center gap-1 ${
                mode === 'register' ? 'bg-surface shadow-sm text-primary' : 'text-text-muted'
              }`}
            >
              <LinkIcon className="w-3.5 h-3.5" /> External HTTPS URL
            </button>
          </div>
        </div>

        {mode === 'upload' ? (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1.5">
                Select Signed Release APK (.apk) *
              </label>
              <input
                type="file"
                accept=".apk,application/vnd.android.package-archive"
                disabled={inspecting || submitting}
                onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
                className="w-full px-3 py-2.5 rounded-xl border border-border bg-surface-muted text-xs text-text-main"
              />
              <p className="text-[11px] text-text-muted mt-1">
                Package ID, version name, version code, SDK versions, file size, SHA-256 checksum, and signing certificate are detected automatically on the server.
              </p>
            </div>

            {(inspecting || submitting) && (
              <div className="p-3 rounded-xl border border-border bg-surface-muted/40 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-semibold text-primary">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {inspecting ? 'Inspecting & verifying APK signature...' : 'Uploading verified APK to storage...'}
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
                  <button
                    type="button"
                    onClick={() => handleFileSelect(apkFile)}
                    className="mt-1 underline font-semibold"
                  >
                    Retry verification
                  </button>
                </div>
              </div>
            )}

            {detectedMeta && (
              <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" /> Verified Signed Release APK
                  </span>
                  <span className="text-[11px] font-mono text-text-muted">{detectedMeta.appId}</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <span className="text-text-muted block text-[11px]">App Label</span>
                    <span className="font-semibold text-text-main">{detectedMeta.appLabel || '—'}</span>
                  </div>
                  <div>
                    <span className="text-text-muted block text-[11px]">Version</span>
                    <span className="font-semibold text-text-main">
                      {detectedMeta.versionName ? `v${detectedMeta.versionName} (Build ${detectedMeta.versionCode})` : 'Enter manually below'}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block text-[11px]">SDK (Min / Target)</span>
                    <span className="font-semibold text-text-main">
                      API {detectedMeta.minSdkVersion || 24} / {detectedMeta.targetSdkVersion || 35}
                    </span>
                  </div>
                  <div>
                    <span className="text-text-muted block text-[11px]">APK Size</span>
                    <span className="font-semibold text-text-main">{formatBytes(detectedMeta.apkSize)}</span>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-text-muted space-y-0.5 pt-1 border-t border-border/60">
                  <div className="truncate" title={detectedMeta.sha256}>SHA-256: {detectedMeta.sha256}</div>
                  {detectedMeta.signingCertFingerprint && (
                    <div className="truncate" title={detectedMeta.signingCertFingerprint}>
                      Signing Cert: {detectedMeta.signingCertFingerprint}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Show manual version fields only if server tools couldn't auto-detect them */}
            {detectedMeta && (!detectedMeta.versionName || !detectedMeta.versionCode) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-text-main mb-1">Version Name *</label>
                  <input
                    type="text"
                    placeholder="e.g. 1.0.1"
                    value={form.versionName}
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
                    value={form.versionCode}
                    onChange={(e) => setForm({ ...form, versionCode: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
                  />
                </div>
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
                value={form.versionName}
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
                value={form.versionCode}
                onChange={(e) => setForm({ ...form, versionCode: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1">HTTPS APK Download URL *</label>
              <input
                type="url"
                placeholder="https://..."
                value={form.apkUrl}
                onChange={(e) => setForm({ ...form, apkUrl: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1">SHA-256 Checksum (64 hex chars) *</label>
              <input
                type="text"
                placeholder="64-character SHA-256 hex digest"
                value={form.sha256}
                onChange={(e) => setForm({ ...form, sha256: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1">APK Size (bytes)</label>
              <input
                type="number"
                min="0"
                value={form.apkSize}
                onChange={(e) => setForm({ ...form, apkSize: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-text-main mb-1">Signing Cert Fingerprint</label>
              <input
                type="text"
                value={form.signingCertFingerprint}
                onChange={(e) => setForm({ ...form, signingCertFingerprint: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs font-mono"
              />
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-text-main mb-1">Update Policy</label>
            <select
              value={form.releaseType}
              onChange={(e) => setForm({ ...form, releaseType: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            >
              <option value="optional">Optional Update</option>
              <option value="mandatory">Mandatory Update</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-main mb-1">Min Supported Build</label>
            <input
              type="number"
              min="1"
              value={form.minSupportedVersionCode}
              onChange={(e) => setForm({ ...form, minSupportedVersionCode: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-text-main mb-1">Play Store URL (Optional)</label>
            <input
              type="url"
              placeholder="https://play.google.com/store/apps/details?id=..."
              value={form.playStoreUrl}
              onChange={(e) => setForm({ ...form, playStoreUrl: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-text-main mb-1">Release Notes</label>
          <textarea
            rows="2"
            placeholder="Describe bug fixes and improvements..."
            value={form.releaseNotes}
            onChange={(e) => setForm({ ...form, releaseNotes: e.target.value })}
            className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={submitting || inspecting}
            onClick={() => handleUploadOrRegister(false)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-surface text-xs font-bold text-text-main hover:bg-surface-muted disabled:opacity-50"
          >
            Save Draft
          </button>
          <button
            type="button"
            disabled={submitting || inspecting}
            onClick={() => handleUploadOrRegister(true)}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
          >
            <ShieldCheck className="w-4 h-4" />
            {submitting ? 'Publishing...' : 'Publish Release'}
          </button>
        </div>
      </div>

      {/* Release History */}
      <div className="rounded-2xl border border-border bg-surface overflow-hidden">
        <div className="px-5 py-3 border-b border-border bg-surface-muted flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted">{target} Release History</h4>
          <span className="text-xs text-text-muted">{history.length} release(s)</span>
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-muted">No releases uploaded or registered yet for {target}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted text-text-muted border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Version</th>
                  <th className="px-4 py-2.5 font-semibold">Size</th>
                  <th className="px-4 py-2.5 font-semibold">Type</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">SHA-256</th>
                  <th className="px-4 py-2.5 font-semibold">Date</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((item) => (
                  <tr key={item.releaseId} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-3 font-semibold text-text-main">
                      v{item.versionName} <span className="text-text-muted font-normal">(Build {item.versionCode})</span>
                    </td>
                    <td className="px-4 py-3 text-text-muted">{formatBytes(item.apkSize)}</td>
                    <td className="px-4 py-3 capitalize">{item.releaseType}</td>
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
                    <td className="px-4 py-3 font-mono text-[11px] text-text-muted max-w-[140px] truncate" title={item.sha256}>
                      {item.sha256 || '—'}
                    </td>
                    <td className="px-4 py-3 text-text-muted">
                      {item.releaseDate ? new Date(item.releaseDate).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {item.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.releaseId, 'published', item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-semibold hover:bg-primary/20"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Publish
                        </button>
                      )}
                      {item.status === 'published' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(item.releaseId, 'archived', item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-100 text-neutral-700 font-semibold hover:bg-neutral-200"
                        >
                          <Archive className="w-3.5 h-3.5" /> Unpublish
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default ReleasesTab;
