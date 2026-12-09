import React from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * Compact dropdown filter for toolbars and filter panels.
 */
const FilterDropdown = ({
  label,
  value = '',
  onChange,
  options = [],
  placeholder = 'All',
  disabled = false,
  className = '',
  id,
}) => {
  return (
    <div className={`flex flex-col min-w-0 sm:min-w-[130px] ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className="block text-[10px] font-bold text-neutral-500 uppercase tracking-wider mb-1"
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange && onChange(e.target.value)}
          disabled={disabled}
          className="w-full h-9 appearance-none pl-3 pr-8 bg-surface border border-neutral-200 rounded-lg text-xs font-semibold text-secondary focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((opt, idx) => {
            const val = typeof opt === 'object' ? opt.value : opt;
            const optLabel = typeof opt === 'object' ? opt.label : opt;
            return (
              <option key={val ?? idx} value={val}>
                {optLabel}
              </option>
            );
          })}
        </select>
        <ChevronDown className="absolute right-2.5 w-3.5 h-3.5 text-neutral-400 pointer-events-none" />
      </div>
    </div>
  );
};

export default FilterDropdown;
