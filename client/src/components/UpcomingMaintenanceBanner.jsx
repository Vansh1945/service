import React, { useMemo, useState } from 'react';
import { Clock, X } from 'lucide-react';

const formatIst = (dt) => {
  if (!dt) return '';
  try {
    return new Date(dt).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short',
    }) + ' IST';
  } catch {
    return '';
  }
};

/**
 * Dismissible informational banner shown BEFORE scheduled maintenance begins.
 * Never blocks normal app usage.
 */
const UpcomingMaintenanceBanner = ({ schedules = [], target = 'web' }) => {
  const [dismissedId, setDismissedId] = useState(null);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return (Array.isArray(schedules) ? schedules : [])
      .filter(
        (s) =>
          s.status === 'scheduled' &&
          Array.isArray(s.targets) &&
          s.targets.includes(target) &&
          new Date(s.scheduledStart).getTime() > now
      )
      .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime())[0];
  }, [schedules, target]);

  if (!upcoming || dismissedId === upcoming.scheduleId) return null;

  return (
    <div className="w-full bg-warning-light/90 border-b border-warning/30 text-neutral-900 px-4 py-2.5 text-xs flex items-center justify-between gap-3 z-40">
      <div className="flex items-center gap-2.5 min-w-0">
        <Clock className="w-4 h-4 text-warning shrink-0" />
        <p className="truncate">
          <strong>Scheduled Maintenance:</strong> {formatIst(upcoming.scheduledStart)}
          {upcoming.expectedEnd ? ` – ${formatIst(upcoming.expectedEnd)}` : ''}.{' '}
          <span className="text-neutral-700">{upcoming.message}</span>
        </p>
      </div>
      <button
        type="button"
        onClick={() => setDismissedId(upcoming.scheduleId)}
        aria-label="Dismiss maintenance notice"
        className="p-1 rounded-lg hover:bg-black/5 shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

export default UpcomingMaintenanceBanner;
