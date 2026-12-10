import React from 'react';
import { AlertTriangle, Save, Clock } from 'lucide-react';
import { useConfirm } from '../../../../../context/ConfirmContext';

const TARGETS = [
  { id: 'web', label: 'Public Website & PWA' },
  { id: 'customerWeb', label: 'Customer Web Panel' },
  { id: 'providerWeb', label: 'Provider Web Panel' },
  { id: 'customer', label: 'Customer Android App' },
  { id: 'provider', label: 'Provider Android App' },
];

const getEffectiveStatus = (m = {}) => {
  if (!m.enabled) return { label: 'Operational', cls: 'bg-success-light text-success' };
  const now = Date.now();
  if (m.scheduledStart && now < new Date(m.scheduledStart).getTime()) {
    return { label: 'Scheduled', cls: 'bg-info-light text-info' };
  }
  if (m.autoExpire !== false && m.expectedEnd && now >= new Date(m.expectedEnd).getTime()) {
    return { label: 'Expired (Operational)', cls: 'bg-neutral-100 text-neutral-600' };
  }
  return { label: 'Maintenance Active', cls: 'bg-danger-light text-danger' };
};

const MaintenanceFeaturesTab = ({
  maintenanceMode = {},
  onChangeMaintenance,
  onSave,
  saving,
  hasUnsavedChanges,
}) => {
  const confirm = useConfirm();

  const handleToggleMaintenance = async (target, nextVal) => {
    if (nextVal) {
      const ok = await confirm({
        title: `Enable Maintenance Mode for ${target}?`,
        message: `Users on ${target} will see the maintenance screen. Admin access, payment webhooks, and unaffected channels remain operational.`,
        confirmText: 'Enable Maintenance',
      });
      if (!ok) return;
    }
    onChangeMaintenance({
      ...maintenanceMode,
      [target]: {
        ...(maintenanceMode?.[target] || {}),
        enabled: nextVal,
      },
    });
  };

  const updateTargetField = (target, field, val) => {
    onChangeMaintenance({
      ...maintenanceMode,
      [target]: {
        ...(maintenanceMode?.[target] || {}),
        [field]: val,
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border">
        <div>
          <h3 className="text-base font-bold text-neutral-900 font-poppins flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-warning" /> Independent Maintenance Management
          </h3>
          <p className="text-xs text-text-muted mt-1">
            Automatically reuses your canonical Company Name, Company Logo, Support Contacts, and Theme Colors. Admin access and payment webhooks remain active.
          </p>
        </div>
        {hasUnsavedChanges && (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-warning-light text-warning">
            Unsaved Changes
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {TARGETS.map(({ id, label }) => {
          const m = maintenanceMode?.[id] || {};
          const status = getEffectiveStatus(m);
          return (
            <div key={id} className={`rounded-2xl border p-4 space-y-3 ${m.enabled ? 'border-danger/30 bg-danger-light/10' : 'border-border bg-surface-muted'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-neutral-900">{label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${status.cls}`}>
                    {status.label}
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(m.enabled)}
                  onChange={(e) => handleToggleMaintenance(id, e.target.checked)}
                  className="w-4 h-4 rounded text-primary"
                />
              </div>

              <input
                type="text"
                value={m.title || ''}
                onChange={(e) => updateTargetField(id, 'title', e.target.value)}
                placeholder="Maintenance Title (e.g. Scheduled Upgrade)"
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs font-semibold"
              />

              <textarea
                rows="2"
                value={m.message || ''}
                onChange={(e) => updateTargetField(id, 'message', e.target.value)}
                placeholder="Maintenance message shown to users..."
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-semibold text-text-muted mb-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Start Time (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={m.scheduledStart ? String(m.scheduledStart).slice(0, 16) : ''}
                    onChange={(e) => updateTargetField(id, 'scheduledStart', e.target.value || null)}
                    className="w-full px-2 py-1.5 rounded-lg border border-border bg-surface text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-text-muted mb-1 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Expected End (Optional)
                  </label>
                  <input
                    type="datetime-local"
                    value={m.expectedEnd ? String(m.expectedEnd).slice(0, 16) : ''}
                    onChange={(e) => updateTargetField(id, 'expectedEnd', e.target.value || null)}
                    className="w-full px-2 py-1.5 rounded-lg border border-border bg-surface text-[11px]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-[11px] font-medium text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={m.autoExpire !== false}
                  onChange={(e) => updateTargetField(id, 'autoExpire', e.target.checked)}
                />
                Auto-expire maintenance when Expected End time passes
              </label>
            </div>
          );
        })}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Publishing...' : 'Save & Publish Maintenance Settings'}
        </button>
      </div>
    </div>
  );
};

export default MaintenanceFeaturesTab;
