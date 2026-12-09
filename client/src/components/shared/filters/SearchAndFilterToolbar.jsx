import React, { useState, useMemo } from 'react';
import { SlidersHorizontal, ChevronUp } from 'lucide-react';
import SearchBar from './SearchBar';
import FilterBar from './FilterBar';
import AdvancedFilterPanel from './AdvancedFilterPanel';
import ActiveFilterChips from './ActiveFilterChips';
import ClearFiltersButton from './ClearFiltersButton';

/**
 * Unified Search + Filter + Active Chips + Actions toolbar for Admin pages.
 */
const SearchAndFilterToolbar = ({
  searchValue = '',
  onSearchChange,
  onSearchDebounced,
  onSearchClear,
  searchPlaceholder = 'Search...',
  searchLoading = false,
  filters = {},
  onFilterChange,
  onClearAll,
  primaryFilters = [],
  advancedFilters = [],
  actions,
  showActiveChips = true,
  className = '',
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const allFields = useMemo(
    () => [...primaryFilters, ...advancedFilters],
    [primaryFilters, advancedFilters]
  );

  const activeChips = useMemo(() => {
    if (!showActiveChips) return [];
    return allFields
      .filter((f) => {
        const val = filters[f.key];
        return val !== undefined && val !== null && val !== '' && val !== 'all';
      })
      .map((f) => {
        const rawVal = filters[f.key];
        let displayValue = rawVal;
        if (f.options) {
          const match = f.options.find((opt) =>
            typeof opt === 'object' ? opt.value === rawVal : opt === rawVal
          );
          if (match) displayValue = typeof match === 'object' ? match.label : match;
        }
        return { key: f.key, label: f.label || f.key, value: rawVal, displayValue };
      });
  }, [allFields, filters, showActiveChips]);

  const hasAnyActive = Boolean(searchValue) || activeChips.length > 0;
  const inlineClearInFilterBar = primaryFilters.length > 0 && Boolean(onClearAll) && advancedFilters.length === 0 && !actions;

  return (
    <div
      className={`bg-surface border border-neutral-200/80 rounded-xl p-4 mb-5 shadow-sm ${className}`}
    >
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-end gap-3 flex-1 min-w-0">
          {(onSearchChange || onSearchDebounced) && (
            <div className="w-full sm:w-72 lg:w-80 shrink-0">
              <SearchBar
                value={searchValue}
                onChange={onSearchChange}
                onDebouncedChange={onSearchDebounced}
                onClear={onSearchClear}
                placeholder={searchPlaceholder}
                loading={searchLoading}
              />
            </div>
          )}

          {primaryFilters.length > 0 && (
            <FilterBar
              fields={primaryFilters}
              filters={filters}
              onChange={onFilterChange}
            >
              {inlineClearInFilterBar && (
                <ClearFiltersButton
                  onClick={onClearAll}
                  disabled={!hasAnyActive}
                  className="w-full sm:w-auto justify-center"
                />
              )}
            </FilterBar>
          )}
        </div>

        {(advancedFilters.length > 0 || (onClearAll && !inlineClearInFilterBar) || actions) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {advancedFilters.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                  showAdvanced
                    ? 'bg-primary/10 text-primary border-primary/30'
                    : 'bg-surface text-secondary border-neutral-200 hover:bg-neutral-50'
                }`}
              >
                {showAdvanced ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                )}
                <span>{showAdvanced ? 'Less Filters' : 'More Filters'}</span>
              </button>
            )}

            {onClearAll && !inlineClearInFilterBar && (
              <ClearFiltersButton onClick={onClearAll} disabled={!hasAnyActive} />
            )}

            {actions}
          </div>
        )}
      </div>

      <AdvancedFilterPanel
        isOpen={showAdvanced}
        fields={advancedFilters}
        filters={filters}
        onChange={onFilterChange}
      />

      {activeChips.length > 0 && (
        <div className="mt-3 pt-3 border-t border-neutral-100">
          <ActiveFilterChips
            chips={activeChips}
            onRemove={(key) => onFilterChange && onFilterChange(key, '')}
          />
        </div>
      )}
    </div>
  );
};

export default SearchAndFilterToolbar;
