import React from 'react';

/**
 * Header toolbar displayed above a DataTable (title, count badge, bulk selection info, and action buttons).
 */
const TableToolbar = ({
  title,
  subtitle,
  totalCount,
  selectedCount = 0,
  bulkActions,
  actions,
  className = '',
}) => {
  if (!title && !subtitle && !actions && selectedCount === 0) return null;

  return (
    <div
      className={`px-5 py-3.5 border-b border-neutral-100 bg-surface flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        {title && (
          <h3 className="text-sm font-bold text-secondary truncate">{title}</h3>
        )}
        {totalCount !== undefined && totalCount !== null && (
          <span className="px-2 py-0.5 text-xs font-semibold rounded-full bg-neutral-100 text-neutral-600">
            {totalCount}
          </span>
        )}
        {subtitle && (
          <span className="text-xs text-neutral-500 hidden md:inline">{subtitle}</span>
        )}
        {selectedCount > 0 && (
          <div className="flex items-center gap-2 pl-2 border-l border-neutral-200">
            <span className="text-xs font-semibold text-primary">
              {selectedCount} selected
            </span>
            {bulkActions}
          </div>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 flex-wrap shrink-0">{actions}</div>
      )}
    </div>
  );
};

export default TableToolbar;
