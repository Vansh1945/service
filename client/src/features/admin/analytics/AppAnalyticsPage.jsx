import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, Users, Smartphone, Download, Bell, ShieldAlert,
  RefreshCw, Clock, CheckCircle2, ArrowUpRight, ArrowDownRight,
  ExternalLink, Layers, Wifi
} from 'lucide-react';
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend
} from 'recharts';
import {
  PageContainer,
  PageHeader,
  Tabs,
  DataTable,
  TablePagination,
  SearchBar,
  FilterDropdown,
  DateRangeFilter,
  ClearFiltersButton,
} from '../../../components/shared';
import StatCard from '../../../components/ui/StatCard';
import StatusBadge from '../../../components/ui/StatusBadge';
import EmptyState from '../../../components/ui/EmptyState';
import { toast } from '../../../components/ui/Toast';
import { useSocket } from '../../../socket/SocketContext';
import { formatDate, formatDateTime } from '../../../utils/format';
import * as AppAnalyticsService from '../../../services/AppAnalyticsService';

const CHART_COLORS = {
  customer: '#0D9488',
  provider: '#F97316',
  web: '#3B82F6',
  primary: '#0D9488',
  accent: '#F97316',
  info: '#3B82F6',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
};

const TABS = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users & Devices', icon: Users },
  { id: 'engagement', label: 'Engagement', icon: Clock },
  { id: 'updates', label: 'Updates', icon: Smartphone },
  { id: 'health', label: 'Notifications & Health', icon: Bell },
];

const APP_OPTIONS = [
  { value: 'all', label: 'All Applications' },
  { value: 'customer', label: 'Customer App' },
  { value: 'provider', label: 'Provider App' },
  { value: 'web', label: 'Website / Web Portal' },
];

const PLATFORM_OPTIONS = [
  { value: 'all', label: 'All Platforms' },
  { value: 'android_apk', label: 'Android APK' },
  { value: 'pwa', label: 'PWA (Standalone)' },
  { value: 'website', label: 'Website' },
];

const PRESET_OPTIONS = [
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: '7d', label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: 'custom', label: 'Custom Range' },
];

const ACTIVITY_STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'online', label: 'Currently Online' },
  { value: 'active', label: 'Active (7d)' },
  { value: 'inactive', label: 'Inactive (8-30d)' },
  { value: 'dormant', label: 'Dormant (>30d)' },
  { value: 'never_logged_in', label: 'Never Logged In' },
];

const ROLE_OPTIONS = [
  { value: '', label: 'All Roles' },
  { value: 'customer', label: 'Customer' },
  { value: 'provider', label: 'Provider' },
  { value: 'admin', label: 'Admin' },
];

const formatDuration = (sec = 0) => {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m < 60) return `${m}m ${rem}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
};

const DeltaBadge = ({ pct }) => {
  if (pct === null || pct === undefined) return null;
  const positive = pct >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${positive ? 'text-success' : 'text-danger'}`}>
      {positive ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
      {Math.abs(pct)}% vs prev
    </span>
  );
};

const STATUS_BADGE_MAP = {
  online: 'bg-success-light text-success border-success/20',
  regular: 'bg-primary/10 text-primary border-primary/20',
  active: 'bg-info-light text-info border-info/20',
  inactive: 'bg-warning-light text-warning border-warning/20',
  dormant: 'bg-danger-light text-danger border-danger/20',
  never_logged_in: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  up_to_date: 'bg-success-light text-success border-success/20',
  update_available: 'bg-warning-light text-warning border-warning/20',
  unknown: 'bg-neutral-100 text-neutral-500 border-neutral-200',
};

const AppAnalyticsPage = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  // Shared filters
  const [appTarget, setAppTarget] = useState('all');
  const [platform, setPlatform] = useState('all');
  const [preset, setPreset] = useState('7d');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [versionFilter, setVersionFilter] = useState('');

  // Users & Devices table state
  const [search, setSearch] = useState('');
  const [userRole, setUserRole] = useState('');
  const [activityStatus, setActivityStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(15);
  const [sortBy, setSortBy] = useState('lastSeenAt');
  const [sortOrder, setSortOrder] = useState('desc');

  // Data slices
  const [overview, setOverview] = useState(null);
  const [usersData, setUsersData] = useState({ rows: [], pagination: { page: 1, limit: 15, total: 0, totalPages: 1 } });
  const [engagement, setEngagement] = useState(null);
  const [updatesData, setUpdatesData] = useState(null);
  const [healthData, setHealthData] = useState(null);

  const buildFilterParams = useCallback(() => ({
    appTarget,
    platform,
    preset,
    ...(preset === 'custom' && startDate ? { startDate } : {}),
    ...(preset === 'custom' && endDate ? { endDate } : {}),
    ...(versionFilter.trim() ? { version: versionFilter.trim() } : {}),
  }), [appTarget, platform, preset, startDate, endDate, versionFilter]);

  const fetchActiveTabData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const baseParams = buildFilterParams();
      if (activeTab === 'overview') {
        const res = await AppAnalyticsService.getAdminOverview(baseParams);
        if (res.data?.success) setOverview(res.data.data);
      } else if (activeTab === 'users') {
        const res = await AppAnalyticsService.getAdminUsersAndDevices({
          ...baseParams,
          page,
          limit,
          search: search.trim(),
          userRole,
          activityStatus,
          sortBy,
          sortOrder,
        });
        if (res.data?.success) setUsersData(res.data.data);
      } else if (activeTab === 'engagement') {
        const res = await AppAnalyticsService.getAdminEngagement(baseParams);
        if (res.data?.success) setEngagement(res.data.data);
      } else if (activeTab === 'updates') {
        const res = await AppAnalyticsService.getAdminUpdates(baseParams);
        if (res.data?.success) setUpdatesData(res.data.data);
      } else if (activeTab === 'health') {
        const res = await AppAnalyticsService.getAdminNotificationsAndHealth(baseParams);
        if (res.data?.success) setHealthData(res.data.data);
      }
    } catch (err) {
      if (!silent) {
        toast.error(err?.response?.data?.message || 'Failed to load analytics data.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [activeTab, buildFilterParams, page, limit, search, userRole, activityStatus, sortBy, sortOrder]);

  useEffect(() => {
    fetchActiveTabData(false);
  }, [fetchActiveTabData]);

  // Real-time Socket.IO updates + reconnect resync (preserving filters & pagination)
  const { subscribeEvent, onSyncRequired } = useSocket() || {};
  useEffect(() => {
    if (!subscribeEvent) return;
    const handleRealtime = () => fetchActiveTabData(true);
    const unsubEvent = subscribeEvent('analytics.updated', handleRealtime);
    const unsubSync = onSyncRequired ? onSyncRequired(handleRealtime) : () => {};
    return () => {
      unsubEvent?.();
      unsubSync?.();
    };
  }, [subscribeEvent, onSyncRequired, fetchActiveTabData]);

  // Controlled fallback refresh every 60s
  useEffect(() => {
    const id = setInterval(() => fetchActiveTabData(true), 60000);
    return () => clearInterval(id);
  }, [fetchActiveTabData]);

  const handleResetFilters = () => {
    setAppTarget('all');
    setPlatform('all');
    setPreset('7d');
    setStartDate('');
    setEndDate('');
    setVersionFilter('');
    setSearch('');
    setUserRole('');
    setActivityStatus('all');
    setPage(1);
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const res = await AppAnalyticsService.exportAdminAnalyticsCsv(buildFilterParams());
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `app-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success('Analytics CSV exported.');
    } catch {
      toast.error('Failed to export CSV.');
    } finally {
      setExporting(false);
    }
  };

  const summary = overview?.summary || {};

  const deviceColumns = [
    {
      key: 'userName',
      label: 'User / Account',
      render: (row) => (
        <div>
          <div className="font-semibold text-neutral-900 text-xs">{row.userName}</div>
          <div className="text-[11px] text-text-muted font-mono">
            {row.userId ? `UID: ${row.userId.slice(-8)}` : `Install: ${row.installationId.slice(0, 10)}...`}
          </div>
        </div>
      ),
    },
    {
      key: 'appTarget',
      label: 'App & Platform',
      render: (row) => (
        <div className="space-y-0.5">
          <span className="inline-block px-2 py-0.5 rounded-md text-[11px] font-semibold bg-neutral-100 text-neutral-800 capitalize">
            {row.appTarget}
          </span>
          <div className="text-[11px] text-text-muted">{row.platform} • {row.userRole}</div>
        </div>
      ),
    },
    {
      key: 'activityStatus',
      label: 'Activity Status',
      render: (row) => (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE_MAP[row.activityStatus] || STATUS_BADGE_MAP.unknown}`}>
          {row.isOnline && <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />}
          {row.activityStatus.replace(/_/g, ' ')}
        </span>
      ),
    },
    {
      key: 'apkVersionCode',
      label: 'Versions',
      render: (row) => (
        <div className="text-xs">
          <div>APK: <span className="font-semibold">{row.apkVersionName || '—'}</span> {row.apkVersionCode ? `(${row.apkVersionCode})` : ''}</div>
          <div className="text-[11px] text-text-muted">OTA: v{row.otaBundleVersion || '—'} • {row.osVersion}</div>
        </div>
      ),
    },
    {
      key: 'updateStatus',
      label: 'Update & Push',
      render: (row) => (
        <div className="space-y-1">
          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_BADGE_MAP[row.updateStatus] || STATUS_BADGE_MAP.unknown}`}>
            {row.updateStatus.replace(/_/g, ' ')}
          </span>
          <div className="text-[11px] text-text-muted">Push: {row.notificationPermission} • Devices: {row.associatedInstallations}</div>
        </div>
      ),
    },
    {
      key: 'lastSeenAt',
      label: 'Timestamps',
      render: (row) => (
        <div className="text-[11px] text-neutral-600">
          <div>Active: {row.lastSeenAt ? formatDateTime(row.lastSeenAt) : '—'}</div>
          <div>Installed: {row.firstSeenAt ? formatDate(row.firstSeenAt) : '—'}</div>
        </div>
      ),
    },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="App Analytics & User Activity"
        subtitle="Monitor Customer & Provider Android apps, Website/PWA installations, engagement, version adoption, notifications & stability."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/branding"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <Layers className="w-3.5 h-3.5" />
              App & Release Management
              <ExternalLink className="w-3 h-3" />
            </Link>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-border bg-surface text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {exporting ? 'Exporting...' : 'Export CSV'}
            </button>
            <button
              type="button"
              onClick={() => fetchActiveTabData(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Global Reusable Filters */}
      <div className="rounded-xl border border-border bg-surface p-4 mb-6 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <FilterDropdown label="Application" value={appTarget} onChange={(v) => { setAppTarget(v); setPage(1); }} options={APP_OPTIONS} />
          <FilterDropdown label="Platform" value={platform} onChange={(v) => { setPlatform(v); setPage(1); }} options={PLATFORM_OPTIONS} />
          <FilterDropdown label="Date Range" value={preset} onChange={(v) => { setPreset(v); setPage(1); }} options={PRESET_OPTIONS} />
          <input
            type="text"
            value={versionFilter}
            onChange={(e) => { setVersionFilter(e.target.value); setPage(1); }}
            placeholder="Version code / name"
            className="px-3 py-2 rounded-lg border border-border bg-background text-xs text-neutral-800 w-40 focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          <ClearFiltersButton onClick={handleResetFilters} />
        </div>
        {preset === 'custom' && (
          <DateRangeFilter
            startDate={startDate}
            endDate={endDate}
            onStartDateChange={(v) => { setStartDate(v); setPage(1); }}
            onEndDateChange={(v) => { setEndDate(v); setPage(1); }}
          />
        )}
      </div>

      <Tabs tabs={TABS} activeTab={activeTab} onChange={setActiveTab} className="mb-6" />

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title="Currently Online (Live, 120s)" value={summary.currentlyOnlineUsers ?? 0} icon={Wifi} iconBg="bg-success-light" iconColor="text-success" subtext="Real-time presence (ignores date filter)" />
            <StatCard title="Total Detected Installations" value={summary.totalInstallations ?? 0} icon={Smartphone} iconBg="bg-primary/10" iconColor="text-primary" subtext={`Customer: ${summary.customerInstallations ?? 0} • Provider: ${summary.providerInstallations ?? 0}`} />
            <StatCard title="New Installs (Selected Period)" value={summary.newInstallationsRange ?? 0} icon={ArrowUpRight} iconBg="bg-info-light" iconColor="text-info" subtext={<DeltaBadge pct={summary.newInstallationsChangePct} />} />
            <StatCard title="APK Download Requests" value={summary.totalApkDownloadRequests ?? 0} icon={Download} iconBg="bg-accent/10" iconColor="text-accent" subtext={summary.externalReleaseDownloads !== null && summary.externalReleaseDownloads !== undefined ? `GitHub Releases: ${summary.externalReleaseDownloads}` : <DeltaBadge pct={summary.apkDownloadRequestsChangePct} />} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard title="DAU (24h)" value={summary.dau ?? 0} />
            <StatCard title="WAU (7d)" value={summary.wau ?? 0} />
            <StatCard title="MAU (30d)" value={summary.mau ?? 0} />
            <StatCard title="Regular (3+d/7d)" value={summary.regularUsers ?? 0} />
            <StatCard title="Inactive (8-30d)" value={summary.inactiveUsers ?? 0} />
            <StatCard title="Dormant (>30d)" value={summary.dormantUsers ?? 0} />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard title="Unique App Users" value={summary.uniqueRegisteredUsers ?? 0} />
            <StatCard title="Anonymous Installs" value={summary.unauthenticatedInstallations ?? 0} />
            <StatCard title="Total Sessions" value={summary.totalSessions ?? 0} subtext={<DeltaBadge pct={summary.totalSessionsChangePct} />} />
            <StatCard title="Avg Session" value={formatDuration(summary.avgSessionDurationSec)} />
            <StatCard title="Latest APK Adoption" value={summary.latestApkAdoptionPct !== null && summary.latestApkAdoptionPct !== undefined ? `${summary.latestApkAdoptionPct}%` : 'N/A'} />
            <StatCard title="Push Permission" value={summary.notificationPermissionEnabledPct !== null && summary.notificationPermissionEnabledPct !== undefined ? `${summary.notificationPermissionEnabledPct}%` : 'N/A'} />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 rounded-xl border border-border bg-surface p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-4">Installation Trend (Customer vs Provider vs Web)</h3>
              {(overview?.charts?.installationTrend || []).length === 0 ? (
                <EmptyState title="No installation trend data yet" description="Installations will appear here as apps launch." />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={overview.charts.installationTrend}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                      <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Area type="monotone" dataKey="customer" name="Customer" stroke={CHART_COLORS.customer} fill={CHART_COLORS.customer} fillOpacity={0.18} />
                      <Area type="monotone" dataKey="provider" name="Provider" stroke={CHART_COLORS.provider} fill={CHART_COLORS.provider} fillOpacity={0.18} />
                      <Area type="monotone" dataKey="web" name="Web/PWA" stroke={CHART_COLORS.web} fill={CHART_COLORS.web} fillOpacity={0.12} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-4">Platform Distribution</h3>
              {(overview?.charts?.platformDistribution || []).length === 0 ? (
                <EmptyState title="No platform data yet" />
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={overview.charts.platformDistribution} dataKey="count" nameKey="platform" cx="50%" cy="50%" outerRadius={78} label>
                        {overview.charts.platformDistribution.map((entry, idx) => (
                          <Cell key={entry.platform} fill={[CHART_COLORS.customer, CHART_COLORS.provider, CHART_COLORS.web][idx % 3]} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {overview?.meta?.dataLimitationNote && (
            <div className="rounded-xl border border-info/20 bg-info-light/40 px-4 py-3 text-xs text-neutral-700">
              <strong>Data Note:</strong> {overview.meta.dataLimitationNote}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: USERS & DEVICES */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4">
            <div className="flex-1 min-w-[220px]">
              <SearchBar
                value={search}
                onChange={(val) => { setSearch(val); setPage(1); }}
                placeholder="Search by user name, email, installation ID, or version..."
              />
            </div>
            <FilterDropdown label="Role" value={userRole} onChange={(v) => { setUserRole(v); setPage(1); }} options={ROLE_OPTIONS} />
            <FilterDropdown label="Activity" value={activityStatus} onChange={(v) => { setActivityStatus(v); setPage(1); }} options={ACTIVITY_STATUS_OPTIONS} />
            <FilterDropdown
              label="Sort"
              value={`${sortBy}:${sortOrder}`}
              onChange={(v) => {
                const [f, o] = v.split(':');
                setSortBy(f);
                setSortOrder(o);
              }}
              options={[
                { value: 'lastSeenAt:desc', label: 'Last Active (Newest)' },
                { value: 'firstSeenAt:desc', label: 'Installed (Newest)' },
                { value: 'apkVersionCode:desc', label: 'APK Version (Highest)' },
              ]}
            />
          </div>

          <DataTable
            columns={deviceColumns}
            data={usersData.rows || []}
            loading={loading}
            emptyTitle="No installations found"
            emptyDescription="Adjust filters or wait for apps to register."
          />

          <TablePagination
            currentPage={usersData.pagination?.page || 1}
            totalPages={usersData.pagination?.totalPages || 1}
            totalItems={usersData.pagination?.total || 0}
            pageSize={limit}
            onPageChange={setPage}
            onPageSizeChange={(s) => { setLimit(s); setPage(1); }}
          />
        </div>
      )}

      {/* TAB 3: ENGAGEMENT */}
      {activeTab === 'engagement' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard title="Total Sessions" value={engagement?.totalSessions ?? 0} />
            <StatCard title="Unique Active Users" value={engagement?.uniqueActiveUsers ?? 0} />
            <StatCard title="Avg Session Duration" value={formatDuration(engagement?.avgSessionDurationSec)} />
            <StatCard title="Sessions / Active User" value={engagement?.avgSessionsPerActiveUser ?? 0} />
            <StatCard title="Returning Users (2+)" value={engagement?.returningUsers ?? 0} />
            <StatCard title="DAU / MAU Ratio" value={engagement?.dauMauRatio !== null && engagement?.dauMauRatio !== undefined ? `${engagement.dauMauRatio}%` : 'N/A'} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {['d1', 'd7', 'd30'].map((k) => {
              const r = engagement?.retention?.[k];
              return (
                <div key={k} className="rounded-xl border border-border bg-surface p-5">
                  <div className="text-xs font-semibold uppercase text-text-muted">{k.toUpperCase()} Cohort Retention</div>
                  {!r || r.insufficientData ? (
                    <div className="mt-2 text-sm font-medium text-neutral-500">Insufficient cohort data (cohort not yet {k.slice(1)}d old)</div>
                  ) : (
                    <div className="mt-2">
                      <div className="text-2xl font-bold text-neutral-900">{r.rate}%</div>
                      <div className="text-xs text-text-muted">{r.retained} retained of {r.eligible} eligible users</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-bold text-neutral-900 mb-4">Top Visited Screens (Aggregate)</h3>
            {(engagement?.topScreens || []).length === 0 ? (
              <EmptyState title="No screen usage recorded yet" />
            ) : (
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={engagement.topScreens} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="screen" width={160} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="visits" fill={CHART_COLORS.primary} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: UPDATES */}
      {activeTab === 'updates' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              title="Customer Latest Release"
              value={`v${updatesData?.releases?.customer?.latestApkVersionName || '1.0.0'} (Build ${updatesData?.releases?.customer?.latestApkVersionCode || 1})`}
              subtext={`OTA Bundle v${updatesData?.releases?.customer?.latestOtaVersion || 1}`}
            />
            <StatCard
              title="Provider Latest Release"
              value={`v${updatesData?.releases?.provider?.latestApkVersionName || '1.0.0'} (Build ${updatesData?.releases?.provider?.latestApkVersionCode || 1})`}
              subtext={`OTA Bundle v${updatesData?.releases?.provider?.latestOtaVersion || 1}`}
            />
            <StatCard
              title="Eligible Android Installs"
              value={updatesData?.summary?.eligibleInstallations ?? 0}
              subtext={`Up-to-date: ${updatesData?.summary?.latestApkUsers ?? 0} • Older: ${updatesData?.summary?.olderApkUsers ?? 0}`}
            />
            <StatCard
              title="APK Adoption Rate"
              value={updatesData?.summary?.apkAdoptionPct !== null && updatesData?.summary?.apkAdoptionPct !== undefined ? `${updatesData.summary.apkAdoptionPct}%` : 'N/A'}
            />
          </div>

          <div className="rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-bold text-neutral-900 mb-4">APK & OTA Update Funnel</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {[
                ['Detected', 'update_detected'],
                ['Banner Shown', 'update_banner_displayed'],
                ['Update Clicked', 'update_now_clicked'],
                ['Postponed', 'update_postponed'],
                ['Native Confirmed', 'native_update_confirmed'],
                ['OTA Activated', 'ota_activation_completed'],
              ].map(([label, key]) => (
                <div key={key} className="rounded-lg border border-border p-3 bg-neutral-50">
                  <div className="text-[11px] text-text-muted">{label}</div>
                  <div className="text-lg font-bold text-neutral-900 mt-1">{updatesData?.funnel?.[key] ?? 0}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-border bg-surface p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-3">APK Version Distribution</h3>
              {(updatesData?.apkDistribution || []).length === 0 ? (
                <EmptyState title="No APK version data yet" />
              ) : (
                <div className="space-y-2">
                  {updatesData.apkDistribution.map((d, i) => (
                    <div key={i} className="flex items-center justify-between text-xs border-b border-border/60 pb-2">
                      <span className="font-semibold capitalize">{d.target} • v{d.versionName} (Build {d.versionCode})</span>
                      <span className="font-bold text-primary">{d.count} installs</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-3">OTA Bundle Distribution</h3>
              {(updatesData?.otaDistribution || []).length === 0 ? (
                <EmptyState title="No OTA bundle data yet" />
              ) : (
                <div className="space-y-2">
                  {updatesData.otaDistribution.map((d, i) => (
                    <div key={i} className="flex items-center justify-between text-xs border-b border-border/60 pb-2">
                      <span className="font-semibold capitalize">{d.target} • OTA v{d.bundleVersion}</span>
                      <span className="font-bold text-accent">{d.count} installs</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: NOTIFICATIONS & HEALTH */}
      {activeTab === 'health' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <StatCard title="Notifications Created" value={healthData?.notifications?.totalCreated ?? 0} />
            <StatCard title="FCM Accepted" value={healthData?.notifications?.fcmAccepted ?? 0} />
            <StatCard title="FCM Rejected" value={healthData?.notifications?.fcmRejected ?? 0} />
            <StatCard title="Confirmed Delivered" value={healthData?.notifications?.confirmedDelivered ?? 0} />
            <StatCard title="Opened / Clicked" value={healthData?.notifications?.openedCount ?? 0} />
            <StatCard title="Marked Read" value={healthData?.notifications?.readCount ?? 0} />
          </div>

          <div className="rounded-xl border border-info/20 bg-info-light/40 px-4 py-3 text-xs text-neutral-700">
            <strong>Delivery Transparency:</strong> FCM acceptance indicates Firebase queued the push, not confirmed device delivery. Notifications without a client receipt acknowledgement ({healthData?.notifications?.unknownDeliveryCount ?? 0}) remain classified as Unknown delivery.
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-border bg-surface p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-3">Notifications by Category</h3>
              {(healthData?.notifications?.byCategory || []).length === 0 ? (
                <EmptyState title="No notifications in selected period" />
              ) : (
                <div className="space-y-2">
                  {healthData.notifications.byCategory.map((c) => (
                    <div key={c.category} className="flex items-center justify-between text-xs border-b border-border/60 pb-2">
                      <span className="font-semibold capitalize">{c.category}</span>
                      <span className="text-text-muted">Total: <b>{c.total}</b> • Opened: <b>{c.opened}</b> • Read: <b>{c.read}</b></span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-border bg-surface p-5">
              <h3 className="text-sm font-bold text-neutral-900 mb-3 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-danger" />
                Application Stability & Error Signals
              </h3>
              <div className="grid grid-cols-2 gap-3 mb-4">
                {[
                  ['App Errors', 'app_error'],
                  ['API Failures', 'api_failure'],
                  ['Auth Failures', 'auth_failure'],
                  ['FCM Reg Failures', 'fcm_registration_failure'],
                  ['OTA Activation Fails', 'ota_activation_failed'],
                  ['OTA Rollbacks', 'ota_rollback_completed'],
                ].map(([label, key]) => (
                  <div key={key} className="rounded-lg border border-border p-3 bg-neutral-50">
                    <div className="text-[11px] text-text-muted">{label}</div>
                    <div className="text-base font-bold text-neutral-900">{healthData?.health?.counts?.[key] ?? 0}</div>
                  </div>
                ))}
              </div>
              {(healthData?.health?.recentErrors || []).length > 0 && (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {healthData.health.recentErrors.map((err, i) => (
                    <div key={i} className="text-[11px] p-2 rounded bg-danger-light/30 border border-danger/20">
                      <span className="font-semibold text-danger">{err.eventType}</span> ({err.appTarget}) — {formatDateTime(err.createdAt)}
                      {err.metadata?.reason && <div className="text-neutral-600 truncate">{err.metadata.reason}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </PageContainer>
  );
};

export default AppAnalyticsPage;
