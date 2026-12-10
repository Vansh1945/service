import React, { useMemo, useState } from 'react';
import {
  History,
  RotateCcw,
  Search,
  Eye,
  X,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  ArrowRight,
  Check,
} from 'lucide-react';
import { useAuth } from '../../../../../context/auth';

const CATEGORIES = ['All', 'Branding', 'Appearance', 'Sharing & SEO', 'App Releases', 'Maintenance'];

const TARGET_OPTIONS = [
  { value: 'All', label: 'All Applications' },
  { value: 'all', label: 'All Apps (Global)' },
  { value: 'web', label: 'Website & PWA' },
  { value: 'customer', label: 'Customer App' },
  { value: 'provider', label: 'Provider App' },
];

const TARGET_LABELS = {
  all: 'All Apps',
  web: 'Website & PWA',
  customer: 'Customer App',
  provider: 'Provider App',
};

const DATE_OPTIONS = [
  { value: 'All', label: 'All Time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
];

const SETTING_DESCRIPTIONS = {
  masterAssets: 'Master Brand Assets (Logo, App Icon & Favicon)',
  webBranding: 'Website & PWA Branding',
  customerBranding: 'Customer App Branding',
  providerBranding: 'Provider App Branding',
  themeSettings: 'Theme & Appearance Colors',
  'themeSettings.reset': 'Reset Theme Colors to Default',
  nativeBrandingPrep: 'Native Android Branding Preparation',
  maintenanceMode: 'Independent App Maintenance Settings',
  featureFlags: 'Business Feature Availability',
  seoSettings: 'Social Sharing & SEO Settings',
  socialLinks: 'Social Media Links',
  announcement: 'Announcement Banner',
  policies: 'Legal Policies',
  'config.rollback': 'Restored Configuration from Snapshot',
};

const ROLLBACK_DOMAINS = [
  { id: 'Branding', label: 'Branding', desc: 'Logos, App Icons & App Display Names' },
  { id: 'Appearance', label: 'Appearance', desc: 'Light & Dark Theme Colors' },
  { id: 'Sharing & SEO', label: 'Sharing & SEO', desc: 'Default SEO Title, Description & Preview Images' },
  { id: 'Maintenance', label: 'Maintenance', desc: 'Independent Maintenance Schedules & Messages' },
];

const DOMAIN_KEY_MAP = {
  Branding: ['logo', 'appIcon', 'favicon', 'derivedIcons', 'webBranding', 'customerBranding', 'providerBranding'],
  Appearance: ['themeSettings'],
  'Sharing & SEO': ['seoSettings'],
  Maintenance: ['maintenanceMode'],
};

const PAGE_SIZE = 10;
const HEX_COLOR_RE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const IMAGE_URL_RE = /\.(png|jpe?g|webp|gif|ico)(\?|$)|res\.cloudinary\.com|\/uploads\//i;
const SENSITIVE_KEY_RE = /password|secret|token|privatekey|apikey|keystore/i;

const humanizeKey = (key = '') =>
  String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

const formatDescription = (log) => {
  if (log?.description) return log.description;
  const raw = String(log?.changedSetting || '');
  if (!raw) return 'Configuration updated';
  return raw
    .split(',')
    .map((part) => SETTING_DESCRIPTIONS[part.trim()] || humanizeKey(part.trim()))
    .join(', ');
};

const inferCategory = (log) => {
  if (log?.domain && log.domain !== 'General') return log.domain;
  const raw = String(log?.changedSetting || '');
  if (raw.includes('theme')) return 'Appearance';
  if (raw.includes('seo')) return 'Sharing & SEO';
  if (raw.includes('maintenance')) return 'Maintenance';
  if (raw.includes('apk') || raw.includes('ota') || raw.includes('native')) return 'App Releases';
  return 'Branding';
};

const isHexColor = (val) => typeof val === 'string' && HEX_COLOR_RE.test(val.trim());
const isImageUrl = (val) =>
  typeof val === 'string' &&
  (val.startsWith('http://') || val.startsWith('https://') || val.startsWith('/')) &&
  IMAGE_URL_RE.test(val);

const ValuePreview = ({ value }) => {
  if (value === null || value === undefined || value === '') {
    return <span className="text-xs italic text-text-muted">Not set</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span
        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
          value ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-surface-muted text-text-muted'
        }`}
      >
        {value ? 'Enabled' : 'Disabled'}
      </span>
    );
  }
  if (isHexColor(value)) {
    const hex = value.trim();
    return (
      <div className="inline-flex items-center gap-2 px-2 py-1 rounded-lg border border-border bg-surface">
        <span
          className="w-5 h-5 rounded border border-border shrink-0"
          style={{ backgroundColor: hex }}
          title={hex}
        />
        <span className="text-xs font-mono font-semibold text-text-main">{hex}</span>
      </div>
    );
  }
  if (isImageUrl(value)) {
    return (
      <div className="flex items-center gap-2.5">
        <div className="w-11 h-11 rounded-lg border border-border bg-surface flex items-center justify-center overflow-hidden shrink-0">
          <img
            src={value}
            alt="Asset preview"
            className="w-full h-full object-contain"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </div>
        <a
          href={value}
          target="_blank"
          rel="noopener noreferrer"
          className="text-[11px] text-primary hover:underline break-all line-clamp-2"
        >
          {value}
        </a>
      </div>
    );
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value).filter(([k]) => !SENSITIVE_KEY_RE.test(k));
    if (entries.length === 0) {
      return <span className="text-xs italic text-text-muted">No public details</span>;
    }
    return (
      <div className="space-y-1 text-xs">
        {entries.slice(0, 6).map(([k, v]) => (
          <div key={k} className="flex items-start gap-1.5">
            <span className="font-medium text-text-muted shrink-0">{humanizeKey(k)}:</span>
            <span className="text-text-main break-all">
              {typeof v === 'object' ? JSON.stringify(v) : String(v)}
            </span>
          </div>
        ))}
        {entries.length > 6 && (
          <span className="text-[11px] text-text-muted">+{entries.length - 6} more fields</span>
        )}
      </div>
    );
  }
  return <span className="text-xs text-text-main break-words">{String(value)}</span>;
};

const computeSnapshotDiffs = (snapshotObj = {}, currentConfig = {}, selectedDomains = []) => {
  const diffs = [];
  if (!snapshotObj || typeof snapshotObj !== 'object') return diffs;

  const inspectDomain = (domainId) => {
    const keys = DOMAIN_KEY_MAP[domainId] || [];
    for (const key of keys) {
      if (SENSITIVE_KEY_RE.test(key)) continue;
      const snapVal = snapshotObj[key];
      const currVal = currentConfig[key];
      if (snapVal === undefined) continue;

      if (snapVal && typeof snapVal === 'object' && !Array.isArray(snapVal)) {
        const subKeys = Array.from(
          new Set([...Object.keys(snapVal), ...(currVal && typeof currVal === 'object' ? Object.keys(currVal) : [])])
        );
        for (const sub of subKeys) {
          if (SENSITIVE_KEY_RE.test(sub) || sub === '_id' || sub === 'updatedAt') continue;
          const sSub = snapVal[sub];
          const cSub = currVal?.[sub];
          if (JSON.stringify(sSub ?? '') !== JSON.stringify(cSub ?? '')) {
            diffs.push({
              domain: domainId,
              label: `${humanizeKey(key)} - ${humanizeKey(sub)}`,
              currentValue: cSub,
              restoredValue: sSub,
            });
          }
        }
      } else if (JSON.stringify(snapVal ?? '') !== JSON.stringify(currVal ?? '')) {
        diffs.push({
          domain: domainId,
          label: humanizeKey(key),
          currentValue: currVal,
          restoredValue: snapVal,
        });
      }
    }
  };

  selectedDomains.forEach(inspectDomain);
  return diffs;
};

const AuditHistoryTab = ({ auditLogs = [], snapshots = [], currentConfig = {}, onRollback, saving }) => {
  const { systemSettings } = useAuth();
  const timezone = systemSettings?.timezone || 'Asia/Kolkata';

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [targetFilter, setTargetFilter] = useState('All');
  const [dateFilter, setDateFilter] = useState('All');
  const [page, setPage] = useState(1);

  const [selectedLog, setSelectedLog] = useState(null);
  const [rollbackSnap, setRollbackSnap] = useState(null);
  const [selectedDomains, setSelectedDomains] = useState(ROLLBACK_DOMAINS.map((d) => d.id));

  const formatDateTime = (ts) => {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString(undefined, {
        timeZone: timezone,
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return new Date(ts).toLocaleString();
    }
  };

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    return auditLogs.filter((log) => {
      const cat = inferCategory(log);
      if (categoryFilter !== 'All' && cat !== categoryFilter) return false;

      const tgt = log.target || 'all';
      if (targetFilter !== 'All' && tgt !== targetFilter) return false;

      if (dateFilter !== 'All' && log.timestamp) {
        const ts = new Date(log.timestamp).getTime();
        if (dateFilter === 'today' && ts < startOfToday.getTime()) return false;
        if (dateFilter === '7d' && ts < now - 7 * 86400000) return false;
        if (dateFilter === '30d' && ts < now - 30 * 86400000) return false;
      }

      if (q) {
        const desc = formatDescription(log).toLowerCase();
        const admin = `${log.adminName || ''} ${log.adminEmail || ''}`.toLowerCase();
        const ver = `v${log.configVersion ?? ''}`.toLowerCase();
        const changeLabels = Array.isArray(log.changes)
          ? log.changes.map((c) => `${c.label || ''} ${c.settingKey || ''}`).join(' ').toLowerCase()
          : '';
        if (!desc.includes(q) && !admin.includes(q) && !ver.includes(q) && !changeLabels.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [auditLogs, search, categoryFilter, targetFilter, dateFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = filteredLogs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const snapshotDiffs = useMemo(() => {
    if (!rollbackSnap) return [];
    return computeSnapshotDiffs(rollbackSnap.snapshot, currentConfig, selectedDomains);
  }, [rollbackSnap, currentConfig, selectedDomains]);

  const openRollbackModal = (snap) => {
    setRollbackSnap(snap);
    setSelectedDomains(ROLLBACK_DOMAINS.map((d) => d.id));
  };

  const toggleDomain = (domainId) => {
    setSelectedDomains((prev) =>
      prev.includes(domainId) ? prev.filter((d) => d !== domainId) : [...prev, domainId]
    );
  };

  const handleConfirmRollback = async () => {
    if (!rollbackSnap || selectedDomains.length === 0) return;
    const payload =
      selectedDomains.length === ROLLBACK_DOMAINS.length ? 'all' : selectedDomains;
    await onRollback?.(rollbackSnap.configVersion, payload);
    setRollbackSnap(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-text-main font-poppins flex items-center gap-2">
            <History className="w-5 h-5 text-primary" /> Configuration History &amp; Rollback
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Review configuration changes, inspect visual previews, and safely restore individual settings. Secrets and financial records are never modified.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full bg-surface-muted text-text-muted border border-border self-start sm:self-auto">
          <ShieldCheck className="w-3.5 h-3.5 text-primary" /> Timezone: {timezone}
        </span>
      </div>

      {/* Filters Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search description, admin, or v..."
            className="w-full pl-8 pr-3 py-2 rounded-xl border border-border bg-surface text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-border bg-surface text-xs font-medium text-text-main"
        >
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              Category: {c}
            </option>
          ))}
        </select>

        <select
          value={targetFilter}
          onChange={(e) => {
            setTargetFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-border bg-surface text-xs font-medium text-text-main"
        >
          {TARGET_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>
              App: {t.label}
            </option>
          ))}
        </select>

        <select
          value={dateFilter}
          onChange={(e) => {
            setDateFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-xl border border-border bg-surface text-xs font-medium text-text-main"
        >
          {DATE_OPTIONS.map((d) => (
            <option key={d.value} value={d.value}>
              Date: {d.label}
            </option>
          ))}
        </select>
      </div>

      {/* Audit Log Table */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-surface-muted flex items-center justify-between">
          <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Configuration Change Log ({filteredLogs.length})
          </h4>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border text-[11px] uppercase tracking-wider text-text-muted bg-surface-muted/40">
                <th className="py-2.5 px-3 font-semibold">Version</th>
                <th className="py-2.5 px-3 font-semibold">Category</th>
                <th className="py-2.5 px-3 font-semibold">Change Description</th>
                <th className="py-2.5 px-3 font-semibold">Affected App</th>
                <th className="py-2.5 px-3 font-semibold">Updated By</th>
                <th className="py-2.5 px-3 font-semibold">Date &amp; Time</th>
                <th className="py-2.5 px-3 font-semibold text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-xs">
              {paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-text-muted">
                    No configuration changes match your filters.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log, idx) => {
                  const category = inferCategory(log);
                  const targetLabel = TARGET_LABELS[log.target || 'all'] || log.target;
                  const changeCount = Array.isArray(log.changes) ? log.changes.length : 0;
                  return (
                    <tr key={`${log.configVersion}-${idx}`} className="hover:bg-surface-muted/30 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-bold text-primary whitespace-nowrap">
                        v{log.configVersion ?? '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-muted text-text-main border border-border">
                          {category}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-text-main max-w-xs">
                        <div className="font-medium leading-snug">{formatDescription(log)}</div>
                        {changeCount > 0 && (
                          <span className="text-[11px] text-text-muted">
                            {changeCount} {changeCount === 1 ? 'setting' : 'settings'} modified
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-text-muted">{targetLabel}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span className="font-medium text-text-main">
                          {log.adminName || log.adminEmail || 'System Admin'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-text-muted">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedLog(log)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface hover:bg-surface-muted text-[11px] font-semibold text-text-main transition-colors"
                        >
                          <Eye className="w-3.5 h-3.5 text-primary" /> View Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="px-4 py-2.5 border-t border-border bg-surface-muted/30 flex items-center justify-between text-xs text-text-muted">
            <span>
              Page {safePage} of {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-surface disabled:opacity-40"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Available Rollback Snapshots */}
      <div className="rounded-xl border border-border bg-surface overflow-hidden">
        <div className="px-4 py-3 border-b border-border bg-surface-muted flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted">
              Available Rollback Snapshots ({snapshots.length})
            </h4>
            <p className="text-[11px] text-text-muted mt-0.5">
              Restore an entire snapshot or choose a specific domain without affecting unrelated settings.
            </p>
          </div>
        </div>
        {snapshots.length === 0 ? (
          <p className="p-4 text-xs text-text-muted">
            No snapshots saved yet. Snapshots are created automatically before configuration updates.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {snapshots.map((snap, i) => (
              <div
                key={`${snap.configVersion}-${i}`}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold font-mono px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                      v{snap.configVersion}
                    </span>
                    <span className="text-xs font-semibold text-text-main">
                      {snap.description || 'Saved configuration snapshot'}
                    </span>
                  </div>
                  <p className="text-[11px] text-text-muted mt-1">
                    Saved {formatDateTime(snap.createdAt)} by {snap.createdBy || 'Admin'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => openRollbackModal(snap)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-surface hover:bg-surface-muted text-xs font-semibold text-text-main disabled:opacity-50 self-start sm:self-auto"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-primary" /> Restore Snapshot
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* View Details Dialog */}
      {selectedLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface-muted/40">
              <div>
                <h4 className="text-sm font-bold text-text-main flex items-center gap-2">
                  Change Details — <span className="font-mono text-primary">v{selectedLog.configVersion}</span>
                </h4>
                <p className="text-xs text-text-muted mt-0.5">{formatDescription(selectedLog)}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1.5 rounded-lg hover:bg-surface-muted text-text-muted"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-xl bg-surface-muted/40 border border-border text-xs">
                <div>
                  <span className="text-text-muted block text-[11px]">Administrator</span>
                  <span className="font-semibold text-text-main">
                    {selectedLog.adminName || selectedLog.adminEmail || 'System Admin'}
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Affected App</span>
                  <span className="font-semibold text-text-main">
                    {TARGET_LABELS[selectedLog.target || 'all'] || selectedLog.target}
                  </span>
                </div>
                <div>
                  <span className="text-text-muted block text-[11px]">Timestamp</span>
                  <span className="font-semibold text-text-main">
                    {formatDateTime(selectedLog.timestamp)}
                  </span>
                </div>
              </div>

              <div className="space-y-3">
                <h5 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                  Affected Settings
                </h5>

                {Array.isArray(selectedLog.changes) && selectedLog.changes.length > 0 ? (
                  selectedLog.changes.map((item, idx) => (
                    <div
                      key={`${item.settingKey}-${idx}`}
                      className="p-3.5 rounded-xl border border-border bg-surface-muted/20 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-text-main">{item.label || humanizeKey(item.settingKey)}</span>
                        {item.domain && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-text-muted border border-border">
                            {item.domain}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="p-2.5 rounded-lg bg-surface border border-border">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block mb-1.5">
                            Previous Value
                          </span>
                          <ValuePreview value={item.previousValue} />
                        </div>
                        <div className="p-2.5 rounded-lg bg-surface border border-primary/30">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-primary block mb-1.5">
                            New Value
                          </span>
                          <ValuePreview value={item.newValue} />
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-3.5 rounded-xl border border-border bg-surface-muted/20 space-y-2.5">
                    <span className="text-xs font-bold text-text-main block">
                      {formatDescription(selectedLog)}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-lg bg-surface border border-border">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted block mb-1.5">
                          Previous Value
                        </span>
                        <ValuePreview value={selectedLog.previousValue} />
                      </div>
                      <div className="p-2.5 rounded-lg bg-surface border border-primary/30">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-primary block mb-1.5">
                          New Value
                        </span>
                        <ValuePreview value={selectedLog.newValue} />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 border-t border-border flex justify-end bg-surface-muted/30">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:opacity-90"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Domain-Scoped Rollback Confirmation Dialog */}
      {rollbackSnap && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-border bg-surface shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-surface-muted/40">
              <div>
                <h4 className="text-sm font-bold text-text-main flex items-center gap-2">
                  <RotateCcw className="w-4 h-4 text-primary" /> Restore Snapshot v{rollbackSnap.configVersion}
                </h4>
                <p className="text-xs text-text-muted mt-0.5">
                  Choose which configuration areas to restore. A new version and audit log entry will be created.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRollbackSnap(null)}
                className="p-1.5 rounded-lg hover:bg-surface-muted text-text-muted"
                aria-label="Close rollback confirmation"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-text-muted">
                    1. Select Areas to Restore
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedDomains(ROLLBACK_DOMAINS.map((d) => d.id))}
                    className="text-[11px] font-semibold text-primary hover:underline"
                  >
                    Select All Safe Areas
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ROLLBACK_DOMAINS.map((dom) => {
                    const checked = selectedDomains.includes(dom.id);
                    return (
                      <button
                        key={dom.id}
                        type="button"
                        onClick={() => toggleDomain(dom.id)}
                        className={`text-left p-3 rounded-xl border transition-colors flex items-start gap-2.5 ${
                          checked
                            ? 'border-primary bg-primary/5'
                            : 'border-border bg-surface hover:bg-surface-muted/40'
                        }`}
                      >
                        <span
                          className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            checked ? 'bg-primary border-primary text-white' : 'border-border bg-surface'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                        <div>
                          <span className="text-xs font-bold text-text-main block">{dom.label}</span>
                          <span className="text-[11px] text-text-muted">{dom.desc}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-text-muted block mb-2">
                  2. Exact Settings That Will Change ({snapshotDiffs.length})
                </span>
                {selectedDomains.length === 0 ? (
                  <p className="text-xs text-amber-600 p-3 rounded-xl border border-amber-500/30 bg-amber-500/10">
                    Select at least one configuration area above to preview changes.
                  </p>
                ) : snapshotDiffs.length === 0 ? (
                  <p className="text-xs text-text-muted p-3 rounded-xl border border-border bg-surface-muted/30">
                    Selected areas already match snapshot v{rollbackSnap.configVersion}.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {snapshotDiffs.map((d, i) => (
                      <div
                        key={`${d.label}-${i}`}
                        className="p-2.5 rounded-xl border border-border bg-surface-muted/20 text-xs"
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-semibold text-text-main">{d.label}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-text-muted border border-border">
                            {d.domain}
                          </span>
                        </div>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-[11px]">
                          <div className="flex-1 p-1.5 rounded bg-surface border border-border">
                            <span className="text-text-muted block text-[10px]">Current</span>
                            <ValuePreview value={d.currentValue} />
                          </div>
                          <ArrowRight className="w-3.5 h-3.5 text-text-muted hidden sm:block shrink-0" />
                          <div className="flex-1 p-1.5 rounded bg-surface border border-primary/30">
                            <span className="text-primary block text-[10px]">Restored</span>
                            <ValuePreview value={d.restoredValue} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-3 rounded-xl border border-border bg-surface-muted/40 flex items-start gap-2.5 text-[11px] text-text-muted">
                <AlertTriangle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>
                  Safe Isolation: Feature flags, wallet &amp; commission rules, security settings, bookings, payments, and APK binaries are never altered by this rollback.
                </span>
              </div>
            </div>

            <div className="px-5 py-3 border-t border-border flex items-center justify-end gap-2 bg-surface-muted/30">
              <button
                type="button"
                onClick={() => setRollbackSnap(null)}
                className="px-3.5 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold text-text-main hover:bg-surface-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || selectedDomains.length === 0}
                onClick={handleConfirmRollback}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {saving ? 'Restoring...' : `Confirm Restore v${rollbackSnap.configVersion}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AuditHistoryTab;
