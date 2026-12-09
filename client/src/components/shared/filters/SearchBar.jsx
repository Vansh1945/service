import React, { useState, useEffect, useRef } from 'react';
import { Search, X, Loader2 } from 'lucide-react';
import useDebounce from '../../../hooks/useDebounce';

/**
 * Reusable debounced search input with instant clear and loading indicator.
 */
const SearchBar = ({
  value = '',
  onChange,
  onDebouncedChange,
  onClear,
  placeholder = 'Search...',
  delay = 350,
  loading = false,
  disabled = false,
  autoFocus = false,
  className = '',
  ariaLabel = 'Search',
  ...props
}) => {
  const [localValue, setLocalValue] = useState(value);
  const debouncedValue = useDebounce(localValue, delay);
  const isFirstRender = useRef(true);

  useEffect(() => {
    setLocalValue(value ?? '');
  }, [value]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (onDebouncedChange) {
      onDebouncedChange(debouncedValue);
    }
  }, [debouncedValue, onDebouncedChange]);

  const handleChange = (e) => {
    const next = e.target.value;
    setLocalValue(next);
    if (onChange) onChange(e);
  };

  const handleClear = () => {
    setLocalValue('');
    if (onClear) {
      onClear();
    } else if (onChange) {
      onChange({ target: { value: '' } });
    }
    if (onDebouncedChange) {
      onDebouncedChange('');
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape' && localValue) {
      e.preventDefault();
      handleClear();
    }
  };

  return (
    <div className={`relative flex items-center w-full ${className}`}>
      <Search className="absolute left-3 w-4 h-4 text-neutral-400 pointer-events-none" />
      <input
        type="text"
        value={localValue}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        className="w-full h-10 pl-9 pr-8 bg-surface border border-neutral-200 rounded-lg text-base sm:text-sm text-neutral-800 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:cursor-not-allowed transition-colors"
        {...props}
      />
      <div className="absolute right-2.5 flex items-center">
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 text-primary animate-spin" />
        ) : localValue ? (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="p-0.5 rounded-md text-neutral-400 hover:text-secondary hover:bg-neutral-100 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
};

export default SearchBar;
