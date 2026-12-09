import React from 'react';

/**
 * Compact date range filter for toolbars.
 */
const DateRangeFilter = ({
  startDate = '',
  endDate = '',
  onStartDateChange,
  onEndDateChange,
  startLabel = 'From Date',
  endLabel = 'To Date',
  className = '',
}) => {
  return (
    <div className={`flex flex-wrap sm:flex-nowrap items-center gap-2 ${className}`}>
      <div className="flex flex-col min-w-[130px]">
        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">
          {startLabel}
        </label>
        <input
          type="date"
          value={startDate}
          max={endDate || undefined}
          onChange={(e) => onStartDateChange && onStartDateChange(e.target.value)}
          className="h-9 px-2.5 bg-surface border border-neutral-200 rounded-lg text-xs font-semibold text-secondary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
        />
      </div>
      <div className="flex flex-col min-w-[130px]">
        <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">
          {endLabel}
        </label>
        <input
          type="date"
          value={endDate}
          min={startDate || undefined}
          onChange={(e) => onEndDateChange && onEndDateChange(e.target.value)}
          className="h-9 px-2.5 bg-surface border border-neutral-200 rounded-lg text-xs font-semibold text-secondary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
        />
      </div>
    </div>
  );
};

export default DateRangeFilter;
