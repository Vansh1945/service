import React from 'react';
import { RotateCcw } from 'lucide-react';

/**
 * Standardized reset/clear all filters button.
 */
const ClearFiltersButton = ({
  onClick,
  disabled = false,
  label = 'Clear Filters',
  className = '',
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold text-neutral-600 hover:text-danger hover:bg-danger/5 border border-neutral-200 hover:border-danger/30 disabled:opacity-40 disabled:pointer-events-none transition-colors ${className}`}
    >
      <RotateCcw className="w-3.5 h-3.5" />
      <span>{label}</span>
    </button>
  );
};

export default ClearFiltersButton;
