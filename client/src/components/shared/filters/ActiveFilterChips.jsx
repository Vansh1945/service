import React from 'react';
import { X } from 'lucide-react';

/**
 * Displays active filter chips with individual clear buttons.
 */
const ActiveFilterChips = ({ chips = [], onRemove, className = '' }) => {
  if (!chips || chips.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {chips.map((chip) => (
        <span
          key={chip.key}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary border border-primary/20"
        >
          <span className="text-neutral-500 font-normal">{chip.label}:</span>
          <span className="font-semibold">{chip.displayValue ?? chip.value}</span>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(chip.key)}
              aria-label={`Remove ${chip.label} filter`}
              className="p-0.5 rounded-full hover:bg-primary/20 transition-colors"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </span>
      ))}
    </div>
  );
};

export default ActiveFilterChips;
