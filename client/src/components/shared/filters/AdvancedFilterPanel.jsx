import React from 'react';
import FilterBar from './FilterBar';

/**
 * Collapsible advanced filter panel rendered below the main search toolbar.
 */
const AdvancedFilterPanel = ({
  isOpen = false,
  fields = [],
  filters = {},
  onChange,
  children,
  className = '',
}) => {
  if (!isOpen) return null;

  return (
    <div
      className={`pt-3.5 mt-3.5 border-t border-neutral-100 animate-fade-in ${className}`}
    >
      {fields.length > 0 && (
        <FilterBar fields={fields} filters={filters} onChange={onChange} />
      )}
      {children}
    </div>
  );
};

export default AdvancedFilterPanel;
