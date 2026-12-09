import React from 'react';
import { ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';

/**
 * Clickable, accessible sortable table column header.
 */
const SortableTableHeader = ({
  label,
  sortKey,
  currentSortBy,
  currentSortOrder = 'asc',
  onSort,
  align = 'left',
  className = '',
}) => {
  const isActive = currentSortBy === sortKey;

  const alignClass =
    align === 'right'
      ? 'justify-end text-right'
      : align === 'center'
      ? 'justify-center text-center'
      : 'justify-start text-left';

  if (!onSort || !sortKey) {
    return (
      <span className={`inline-flex items-center gap-1 ${alignClass} ${className}`}>
        {label}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={`inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-neutral-500 hover:text-secondary transition-colors focus:outline-none ${alignClass} ${className}`}
    >
      <span>{label}</span>
      {isActive ? (
        currentSortOrder === 'asc' ? (
          <ArrowUp className="w-3.5 h-3.5 text-primary" />
        ) : (
          <ArrowDown className="w-3.5 h-3.5 text-primary" />
        )
      ) : (
        <ArrowUpDown className="w-3 h-3 text-neutral-300" />
      )}
    </button>
  );
};

export default SortableTableHeader;
