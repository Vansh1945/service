import React from 'react';
import FilterDropdown from './FilterDropdown';
import DateRangeFilter from './DateRangeFilter';

/**
 * Renders a configurable list of filter controls (select, date, dateRange, text/number).
 */
const FilterBar = ({ fields = [], filters = {}, onChange, className = '', children }) => {
  if (!fields || fields.length === 0) return null;

  return (
    <div className={`grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-3 ${className}`}>
      {fields.map((field) => {
        if (field.type === 'dateRange') {
          return (
            <DateRangeFilter
              key={field.key}
              startDate={filters[field.startKey || 'startDate'] || ''}
              endDate={filters[field.endKey || 'endDate'] || ''}
              onStartDateChange={(val) => onChange(field.startKey || 'startDate', val)}
              onEndDateChange={(val) => onChange(field.endKey || 'endDate', val)}
              startLabel={field.startLabel || 'From Date'}
              endLabel={field.endLabel || 'To Date'}
            />
          );
        }

        if (field.type === 'select') {
          return (
            <FilterDropdown
              key={field.key}
              label={field.label}
              value={filters[field.key] ?? ''}
              onChange={(val) => onChange(field.key, val)}
              options={field.options || []}
              placeholder={field.placeholder ?? ''}
            />
          );
        }

        return (
          <div key={field.key} className="flex flex-col min-w-[130px]">
            {field.label && (
              <label className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1">
                {field.label}
              </label>
            )}
            <input
              type={field.type || 'text'}
              value={filters[field.key] ?? ''}
              onChange={(e) => onChange(field.key, e.target.value)}
              placeholder={field.placeholder || ''}
              className="h-9 px-2.5 bg-surface border border-neutral-200 rounded-lg text-xs font-semibold text-secondary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-colors"
            />
          </div>
        );
      })}
      {children}
    </div>
  );
};

export default FilterBar;
