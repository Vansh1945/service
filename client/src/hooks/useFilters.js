import { useState, useCallback, useMemo } from 'react';

/**
 * Manages multi-field filter state with individual clear, full reset, and active filter count.
 */
export const useFilters = (initialFilters = {}, { onFilterChange } = {}) => {
  const [filters, setFilters] = useState(initialFilters);

  const setFilter = useCallback(
    (key, value) => {
      setFilters((prev) => {
        const next = { ...prev, [key]: value };
        if (onFilterChange) onFilterChange(next);
        return next;
      });
    },
    [onFilterChange]
  );

  const clearFilter = useCallback(
    (key) => {
      setFilters((prev) => {
        const defaultVal = Object.prototype.hasOwnProperty.call(initialFilters, key)
          ? initialFilters[key]
          : '';
        const next = { ...prev, [key]: defaultVal };
        if (onFilterChange) onFilterChange(next);
        return next;
      });
    },
    [initialFilters, onFilterChange]
  );

  const resetFilters = useCallback(() => {
    setFilters(initialFilters);
    if (onFilterChange) onFilterChange(initialFilters);
  }, [initialFilters, onFilterChange]);

  const activeFilterCount = useMemo(() => {
    return Object.entries(filters).filter(([key, val]) => {
      const initialVal = initialFilters[key];
      if (val === undefined || val === null || val === '' || val === 'all') return false;
      return val !== initialVal;
    }).length;
  }, [filters, initialFilters]);

  return {
    filters,
    setFilters,
    setFilter,
    clearFilter,
    resetFilters,
    activeFilterCount,
    hasActiveFilters: activeFilterCount > 0,
  };
};

export default useFilters;
