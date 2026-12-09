import { useState, useCallback, useRef } from 'react';
import useDebounce from './useDebounce';

/**
 * Manages debounced search input with immediate clear and AbortController support
 * to prevent stale search responses.
 */
export const useSearch = (initialQuery = '', delay = 400) => {
  const [query, setQuery] = useState(initialQuery);
  const debouncedQuery = useDebounce(query, delay);
  const abortControllerRef = useRef(null);

  const handleChange = useCallback((valueOrEvent) => {
    const nextVal =
      typeof valueOrEvent === 'string'
        ? valueOrEvent
        : valueOrEvent?.target?.value ?? '';
    setQuery(nextVal);
  }, []);

  const clearSearch = useCallback(() => {
    setQuery('');
  }, []);

  const getAbortSignal = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    abortControllerRef.current = new AbortController();
    return abortControllerRef.current.signal;
  }, []);

  return {
    query,
    setQuery,
    debouncedQuery,
    handleChange,
    clearSearch,
    getAbortSignal,
  };
};

export default useSearch;
