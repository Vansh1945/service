import React, { useState } from 'react';
import { Zap, UploadCloud, RotateCcw, AlertTriangle, CheckCircle2, Activity } from 'lucide-react';
import { toast } from '../../../../../components/ui/Toast';
import { useConfirm } from '../../../../../context/ConfirmContext';
import * as SystemService from '../../../../../services/SystemService';

const OtaUpdatesTab = ({ otaUpdates = {}, onReload }) => {
  const confirm = useConfirm();
  const [target, setTarget] = useState('customer');
  const [bundleFile, setBundleFile] = useState(null);
  const [minNativeVersionCode, setMinNativeVersionCode] = useState('1');
  const [releaseNotes, setReleaseNotes] = useState('');
  const [sendNotification, setSendNotification] = useState(true);
  const [publishing, setPublishing] = useState(false);

  const channel = otaUpdates?.[target] || {};
  const stats = channel.adoptionStats || { downloads: 0, activations: 0, failures: 0 };
  const history = Array.isArray(channel.history) ? channel.history : [];
  const failedReports = Array.isArray(channel.failedReports) ? channel.failedReports : [];

  const handlePublish = async (e) => {
    e.preventDefault();
    if (!bundleFile) {
      toast('Select an OTA .zip bundle first.', 'error');
      return;
    }

    const ok = await confirm({
      title: `Publish ${target.toUpperCase()} Live OTA Update?`,
      message: `Installed ${target} Android apps with native Build >= ${minNativeVersionCode} will download and apply this frontend update automatically without a new APK.`,
      confirmText: 'Sign & Publish OTA',
    });
    if (!ok) return;

    try {
      setPublishing(true);
      const fd = new FormData();
      fd.append('bundle', bundleFile);
      fd.append('target', target);
      fd.append('minNativeVersionCode', minNativeVersionCode);
      fd.append('releaseNotes', releaseNotes);
      fd.append('sendNotification', String(sendNotification));

      const res = await SystemService.publishOtaBundle(fd);
      toast(res.data?.message || 'OTA bundle published!', 'success');
      setBundleFile(null);
      setReleaseNotes('');
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'OTA publish failed', 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (toVersion) => {
    const ok = await confirm({
      title: `Rollback ${target.toUpperCase()} OTA to v${toVersion}?`,
      message: 'This will re-sign and publish the selected prior bundle so devices safely roll back on next sync.',
      confirmText: `Rollback to v${toVersion}`,
    });
    if (!ok) return;

    try {
      setPublishing(true);
      const res = await SystemService.rollbackOtaBundle(target, toVersion);
      toast(res.data?.message || 'Rollback published!', 'success');
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'OTA rollback failed', 'error');
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
        <div>
          <h3 className="text-base font-bold text-neutral-900 font-poppins flex items-center gap-2">
            <Zap className="w-5 h-5 text-primary" /> OTA Live Frontend Updates (No APK Rebuild)
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Push signed React/Vite frontend updates directly to installed Customer &amp; Provider Android apps. Native code/icon/permission changes still require a new APK.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-surface-muted p-1">
          {['customer', 'provider'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTarget(t)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold capitalize transition-colors ${
                target === t ? 'bg-primary text-primary-foreground shadow-sm' : 'text-text-secondary hover:text-neutral-900'
              }`}
            >
              {t} Channel
            </button>
          ))}
        </div>
      </div>

      {/* Live Channel Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <span className="text-[11px] font-semibold text-text-muted uppercase">Live Bundle</span>
          <p className="text-sm font-bold text-neutral-900 mt-0.5">v{channel.latestBundleVersion || 1}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <span className="text-[11px] font-semibold text-text-muted uppercase">Min Native Build</span>
          <p className="text-sm font-bold text-neutral-900 mt-0.5">Build {channel.minNativeVersionCode || 1}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <span className="text-[11px] font-semibold text-text-muted uppercase">Status</span>
          <p className="text-sm font-bold capitalize text-primary mt-0.5">{channel.status || 'idle'}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <span className="text-[11px] font-semibold text-text-muted uppercase">Downloads / Active</span>
          <p className="text-sm font-bold text-success mt-0.5">{stats.downloads || 0} / {stats.activations || 0}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface-muted p-3.5">
          <span className="text-[11px] font-semibold text-text-muted uppercase">Auto-Rollbacks</span>
          <p className="text-sm font-bold text-danger mt-0.5">{stats.failures || 0}</p>
        </div>
      </div>

      {/* Manual Upload Form */}
      <form onSubmit={handlePublish} className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <h4 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
          <UploadCloud className="w-4 h-4 text-primary" /> Upload &amp; Sign {target.toUpperCase()} OTA Bundle (.zip)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">OTA Bundle (.zip) *</label>
            <input
              type="file"
              accept=".zip,application/zip"
              onChange={(e) => setBundleFile(e.target.files?.[0] || null)}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface-muted text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">Compatible Min Native versionCode</label>
            <input
              type="number"
              min="1"
              value={minNativeVersionCode}
              onChange={(e) => setMinNativeVersionCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">Release Notes</label>
            <input
              type="text"
              placeholder="e.g. UI improvements & bug fixes"
              value={releaseNotes}
              onChange={(e) => setReleaseNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            />
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={sendNotification}
              onChange={(e) => setSendNotification(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            Send automatic push notification to {target} devices
          </label>
          <button
            type="submit"
            disabled={publishing}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {publishing ? 'Signing & Publishing...' : `Publish ${target.toUpperCase()} OTA Update`}
          </button>
        </div>
      </form>

      {/* Update History */}
      <div className="rounded-2xl border border-border bg-surface overflow-hidden">
        <div className="px-5 py-3 border-b border-border bg-surface-muted flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-primary" /> {target} OTA Update History
          </h4>
          <span className="text-xs text-text-muted">{history.length} bundle(s)</span>
        </div>
        {history.length === 0 ? (
          <p className="p-6 text-center text-xs text-text-muted">No OTA bundles published yet for {target}.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-muted text-text-muted border-b border-border">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Bundle</th>
                  <th className="px-4 py-2.5 font-semibold">Min Native</th>
                  <th className="px-4 py-2.5 font-semibold">Status</th>
                  <th className="px-4 py-2.5 font-semibold">Notes</th>
                  <th className="px-4 py-2.5 font-semibold">Published</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Rollback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((h) => (
                  <tr key={h.bundleVersion} className="hover:bg-surface-muted/50">
                    <td className="px-4 py-3 font-mono font-bold text-neutral-900">v{h.bundleVersion}</td>
                    <td className="px-4 py-3">Build {h.minNativeVersionCode}</td>
                    <td className="px-4 py-3 capitalize font-semibold">{h.status}</td>
                    <td className="px-4 py-3 text-text-secondary max-w-[220px] truncate">{h.releaseNotes || '—'}</td>
                    <td className="px-4 py-3 text-text-muted">
                      {h.publishedAt ? new Date(h.publishedAt).toLocaleString() : '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {h.status !== 'published' && (
                        <button
                          type="button"
                          disabled={publishing}
                          onClick={() => handleRollback(h.bundleVersion)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border hover:border-primary text-xs font-semibold"
                        >
                          <RotateCcw className="w-3 h-3" /> Rollback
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

      {/* Failed Update Reports */}
      {failedReports.length > 0 && (
        <div className="rounded-2xl border border-danger/30 bg-danger-light/20 p-4 space-y-2">
          <h4 className="text-xs font-bold text-danger flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" /> Failed Update / Auto-Rollback Reports
          </h4>
          <ul className="space-y-1 text-xs text-neutral-800">
            {failedReports.slice(0, 10).map((r, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <span>v{r.bundleVersion} (Native Build {r.nativeVersionCode}): {r.reason}</span>
                <span className="text-[11px] text-text-muted">{r.timestamp ? new Date(r.timestamp).toLocaleString() : ''}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default OtaUpdatesTab;
