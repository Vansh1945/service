import { useState, useCallback } from 'react';

/**
 * Manages table column sorting state (`sortBy`, `sortOrder`).
 */
export const useSorting = (initialSortBy = '', initialSortOrder = 'asc') => {
  const [sortBy, setSortBy] = useState(initialSortBy);
  const [sortOrder, setSortOrder] = useState(initialSortOrder);

  const onSort = useCallback((field) => {
    if (!field) return;
    setSortBy((prevField) => {
      if (prevField === field) {
        setSortOrder((prevOrder) => (prevOrder === 'asc' ? 'desc' : 'asc'));
        return prevField;
      }
      setSortOrder('asc');
      return field;
    });
  }, []);

  const resetSorting = useCallback(() => {
    setSortBy(initialSortBy);
    setSortOrder(initialSortOrder);
  }, [initialSortBy, initialSortOrder]);

  return {
    sortBy,
    sortOrder,
    setSortBy,
    setSortOrder,
    onSort,
    resetSorting,
  };
};

export default useSorting;
