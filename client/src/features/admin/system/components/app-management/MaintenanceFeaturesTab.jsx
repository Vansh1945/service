import React, { useMemo, useState } from 'react';
import { AlertTriangle, Bell, Calendar, Clock, CheckSquare, Edit3, PowerOff, XCircle } from 'lucide-react';
import { toast } from '../../../../../components/ui/Toast';
import { useConfirm } from '../../../../../context/ConfirmContext';
import * as SystemService from '../../../../../services/SystemService';

const TARGETS = [
  { id: 'web', label: 'Public Website & PWA' },
  { id: 'customerWeb', label: 'Customer Web Panel' },
  { id: 'providerWeb', label: 'Provider Web Panel' },
  { id: 'customer', label: 'Customer Android App' },
  { id: 'provider', label: 'Provider Android App' },
];

const formatIst = (dt) => {
  if (!dt) return '—';
  try {
    return (
      new Date(dt).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      }) + ' IST'
    );
  } catch {
    return '—';
  }
};

const toIstInputVal = (utcDt) => {
  if (!utcDt) return '';
  try {
    const d = new Date(utcDt);
    // Shift UTC to IST (+05:30) for datetime-local input
    const ist = new Date(d.getTime() + 330 * 60 * 1000);
    return ist.toISOString().slice(0, 16);
  } catch {
    return '';
  }
};

const istInputToUtcIso = (istStr) => {
  if (!istStr) return null;
  // Interpret YYYY-MM-DDTHH:mm as Asia/Kolkata (+05:30)
  const dt = new Date(`${istStr}:00+05:30`);
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString();
};

const getTargetStatus = (targetId, maintenanceMode = {}, schedules = []) => {
  const m = maintenanceMode?.[targetId] || {};
  const now = Date.now();
  const active = (schedules || []).find((s) => s.status === 'active' && (s.targets || []).includes(targetId));
  if (active || (m.enabled && (!m.scheduledStart || now >= new Date(m.scheduledStart).getTime()) && (!m.expectedEnd || now < new Date(m.expectedEnd).getTime()))) {
    return { label: 'Under Maintenance', cls: 'bg-danger-light text-danger' };
  }
  const scheduled = (schedules || []).find((s) => s.status === 'scheduled' && (s.targets || []).includes(targetId));
  if (scheduled) {
    return { label: 'Scheduled Maintenance', cls: 'bg-warning-light text-warning' };
  }
  const recentCompleted = (schedules || []).find(
    (s) => s.status === 'completed' && (s.targets || []).includes(targetId) && s.actualEnd && now - new Date(s.actualEnd).getTime() < 24 * 60 * 60 * 1000
  );
  if (recentCompleted) {
    return { label: 'Maintenance Completed', cls: 'bg-info-light text-info' };
  }
  return { label: 'Operational', cls: 'bg-success-light text-success' };
};

const MaintenanceFeaturesTab = ({ maintenanceMode = {}, maintenanceSchedules = [], onReload }) => {
  const confirm = useConfirm();
  const [submitting, setSubmitting] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [selectedTargets, setSelectedTargets] = useState(['customer', 'provider']);
  const [mode, setMode] = useState('scheduled'); // 'immediate' | 'scheduled'
  const [startIst, setStartIst] = useState('');
  const [endIst, setEndIst] = useState('');
  const [message, setMessage] = useState('We are performing scheduled maintenance to improve your experience.');
  const [sendNotifications, setSendNotifications] = useState(true);

  const allSelected = selectedTargets.length === TARGETS.length;

  const toggleTarget = (id) => {
    setSelectedTargets((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    setSelectedTargets(allSelected ? [] : TARGETS.map((t) => t.id));
  };

  const resetForm = () => {
    setEditingId(null);
    setSelectedTargets(['customer', 'provider']);
    setMode('scheduled');
    setStartIst('');
    setEndIst('');
    setMessage('We are performing scheduled maintenance to improve your experience.');
    setSendNotifications(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (selectedTargets.length === 0) {
      toast('Select at least one application.', 'error');
      return;
    }

    const scheduledStart = mode === 'immediate' ? new Date().toISOString() : istInputToUtcIso(startIst);
    const expectedEnd = endIst ? istInputToUtcIso(endIst) : null;

    if (mode === 'scheduled' && (!scheduledStart || !expectedEnd)) {
      toast('Please select both Start and Expected End date/time (IST).', 'error');
      return;
    }
    if (expectedEnd && new Date(expectedEnd).getTime() <= new Date(scheduledStart).getTime()) {
      toast('Expected end time must be after the start time.', 'error');
      return;
    }

    const targetNames = selectedTargets.map((id) => TARGETS.find((t) => t.id === id)?.label || id).join(', ');
    const ok = await confirm({
      title: editingId ? 'Update Maintenance Schedule?' : mode === 'immediate' ? 'Start Maintenance Now?' : 'Schedule Maintenance?',
      message: `Applications: ${targetNames}\nStart: ${mode === 'immediate' ? 'Immediately' : formatIst(scheduledStart)}\nExpected End: ${expectedEnd ? formatIst(expectedEnd) : 'Manual end'}\nNotifications: ${sendNotifications ? 'Automatic (Push & In-App)' : 'Disabled'}`,
      confirmText: editingId ? 'Save Changes' : mode === 'immediate' ? 'Start Now' : 'Schedule',
    });
    if (!ok) return;

    try {
      setSubmitting(true);
      if (editingId) {
        await SystemService.updateMaintenanceSchedule(editingId, {
          targets: selectedTargets,
          scheduledStart,
          expectedEnd,
          message,
        });
        toast('Maintenance schedule updated.', 'success');
      } else {
        await SystemService.createMaintenanceSchedule({
          targets: selectedTargets,
          mode,
          scheduledStart,
          expectedEnd,
          message,
          sendNotifications,
        });
        toast(mode === 'immediate' ? 'Maintenance started.' : 'Maintenance scheduled.', 'success');
      }
      resetForm();
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to save maintenance schedule', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (s) => {
    setEditingId(s.scheduleId);
    setSelectedTargets(s.targets || []);
    setMode(s.status === 'active' ? 'immediate' : 'scheduled');
    setStartIst(toIstInputVal(s.scheduledStart));
    setEndIst(toIstInputVal(s.expectedEnd));
    setMessage(s.message || '');
    setSendNotifications(s.sendNotifications !== false);
  };

  const handleCancel = async (s) => {
    const ok = await confirm({
      title: 'Cancel Scheduled Maintenance?',
      message: 'Affected users will be notified that maintenance has been cancelled.',
      confirmText: 'Cancel Maintenance',
    });
    if (!ok) return;
    try {
      await SystemService.cancelMaintenanceSchedule(s.scheduleId);
      toast('Scheduled maintenance cancelled.', 'success');
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to cancel maintenance', 'error');
    }
  };

  const handleCompleteEarly = async (s) => {
    const ok = await confirm({
      title: 'End Maintenance Early?',
      message: 'This will immediately restore access and notify users that services are back online.',
      confirmText: 'End & Restore',
    });
    if (!ok) return;
    try {
      await SystemService.completeMaintenanceSchedule(s.scheduleId);
      toast('Maintenance ended and services restored.', 'success');
      await onReload?.();
    } catch (err) {
      toast(err.response?.data?.message || 'Failed to end maintenance', 'error');
    }
  };

  const activeOrUpcoming = useMemo(
    () => (maintenanceSchedules || []).filter((s) => ['active', 'scheduled'].includes(s.status)),
    [maintenanceSchedules]
  );

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-border">
        <h3 className="text-base font-bold text-neutral-900 font-poppins flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-warning" /> Maintenance Management
        </h3>
        <p className="text-xs text-text-muted mt-1">
          Schedule or start maintenance per application (Asia/Kolkata IST). Admin access, payment webhooks, and reconciliation remain operational.
        </p>
      </div>

      {/* Live Status Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {TARGETS.map(({ id, label }) => {
          const st = getTargetStatus(id, maintenanceMode, maintenanceSchedules);
          return (
            <div key={id} className="rounded-xl border border-border bg-surface-muted/50 px-4 py-3 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-neutral-900">{label}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${st.cls}`}>{st.label}</span>
            </div>
          );
        })}
      </div>

      {/* Active & Upcoming Schedules */}
      {activeOrUpcoming.length > 0 && (
        <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-text-muted">Active &amp; Scheduled Maintenance</h4>
          <div className="space-y-2.5">
            {activeOrUpcoming.map((s) => (
              <div key={s.scheduleId} className="rounded-xl border border-border bg-surface-muted/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      s.status === 'active' ? 'bg-danger-light text-danger' : 'bg-warning-light text-warning'
                    }`}>
                      {s.status === 'active' ? 'Under Maintenance' : 'Scheduled'}
                    </span>
                    <span className="font-bold text-neutral-900">
                      {(s.targets || []).map((t) => TARGETS.find((x) => x.id === t)?.label || t).join(', ')}
                    </span>
                  </div>
                  <div className="text-text-muted">
                    Start: <strong>{formatIst(s.scheduledStart)}</strong> • Expected End: <strong>{s.expectedEnd ? formatIst(s.expectedEnd) : 'Manual'}</strong>
                  </div>
                  {s.notificationSummary?.lastEvent && (
                    <div className="text-[11px] text-text-muted">
                      Notifications ({s.notificationSummary.lastEvent}): {s.notificationSummary.sentCount} sent, {s.notificationSummary.failedCount} failed
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" onClick={() => handleStartEdit(s)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-border bg-surface text-xs font-semibold hover:bg-surface-muted">
                    <Edit3 className="w-3.5 h-3.5 text-primary" /> {s.status === 'active' ? 'Extend' : 'Edit'}
                  </button>
                  {s.status === 'scheduled' ? (
                    <button type="button" onClick={() => handleCancel(s)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-danger-light text-danger text-xs font-semibold">
                      <XCircle className="w-3.5 h-3.5" /> Cancel
                    </button>
                  ) : (
                    <button type="button" onClick={() => handleCompleteEarly(s)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-success-light text-success text-xs font-semibold">
                      <PowerOff className="w-3.5 h-3.5" /> End Early
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Schedule / Start Maintenance Form */}
      <form onSubmit={handleSubmit} className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-bold text-neutral-900">
            {editingId ? 'Edit / Extend Maintenance' : 'Create Maintenance Window'}
          </h4>
          {editingId && (
            <button type="button" onClick={resetForm} className="text-xs font-semibold text-text-muted hover:underline">
              Cancel Edit
            </button>
          )}
        </div>

        {/* Target Multi-Select */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-neutral-700">Affected Applications *</label>
            <button type="button" onClick={toggleSelectAll} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
              <CheckSquare className="w-3.5 h-3.5" /> {allSelected ? 'Deselect All' : 'Select All Applications'}
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {TARGETS.map((t) => {
              const checked = selectedTargets.includes(t.id);
              return (
                <label key={t.id} className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs cursor-pointer ${
                  checked ? 'border-primary bg-primary/5 font-semibold' : 'border-border bg-surface-muted/40'
                }`}>
                  <input type="checkbox" checked={checked} onChange={() => toggleTarget(t.id)} />
                  <span>{t.label}</span>
                </label>
              );
            })}
          </div>
        </div>

        {/* Mode Toggle */}
        {!editingId && (
          <div className="grid grid-cols-2 gap-3">
            {[
              { id: 'immediate', label: 'Start Immediately', desc: 'Activate maintenance right away', icon: AlertTriangle },
              { id: 'scheduled', label: 'Schedule Maintenance', desc: 'Set future start & end time (IST)', icon: Calendar },
            ].map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setMode(opt.id)}
                  className={`p-3 rounded-xl border text-left flex items-start gap-2.5 ${
                    mode === opt.id ? 'border-primary bg-primary/5' : 'border-border bg-surface-muted/40'
                  }`}
                >
                  <Icon className={`w-4 h-4 mt-0.5 ${mode === opt.id ? 'text-primary' : 'text-text-muted'}`} />
                  <div>
                    <div className="text-xs font-bold text-neutral-900">{opt.label}</div>
                    <div className="text-[11px] text-text-muted">{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Date/Time Inputs (IST) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {mode === 'scheduled' && (
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-primary" /> Start Date &amp; Time (IST) *
              </label>
              <input
                type="datetime-local"
                value={startIst}
                onChange={(e) => setStartIst(e.target.value)}
                required
                className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-success" /> Expected End Date &amp; Time (IST){mode === 'scheduled' ? ' *' : ' (Optional)'}
            </label>
            <input
              type="datetime-local"
              value={endIst}
              onChange={(e) => setEndIst(e.target.value)}
              required={mode === 'scheduled'}
              className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-700 mb-1">Maintenance Message</label>
          <textarea
            rows="2"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Message shown to affected users..."
            className="w-full px-3 py-2 rounded-xl border border-border bg-surface text-xs"
          />
        </div>

        {!editingId && (
          <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-800 cursor-pointer">
            <input
              type="checkbox"
              checked={sendNotifications}
              onChange={(e) => setSendNotifications(e.target.checked)}
            />
            <Bell className="w-3.5 h-3.5 text-primary" />
            Send Automatic Notifications (Advance notice, 1-hour reminder, start, and services restored)
          </label>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold hover:bg-primary-hover disabled:opacity-50"
          >
            {submitting ? 'Saving...' : editingId ? 'Update Schedule' : mode === 'immediate' ? 'Start Maintenance' : 'Schedule Maintenance'}
          </button>
        </div>
      </form>
    </div>
  );
};

export default MaintenanceFeaturesTab;
