import React, { useState, useRef, useEffect, useId } from 'react';
import { ChevronDown, Check, Search, X } from 'lucide-react';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Single-select dropdown with built-in search filtering and clear button.
 */
const SearchableSelect = ({
  label,
  name,
  value,
  onChange,
  options = [],
  placeholder = 'Select an option...',
  searchPlaceholder = 'Search...',
  required = false,
  disabled = false,
  clearable = true,
  error,
  helperText,
  className = '',
  id,
}) => {
  const autoId = useId();
  const fieldId = id || name || autoId;
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const normalizedOptions = options.map((opt) =>
    typeof opt === 'object' ? opt : { value: opt, label: String(opt) }
  );

  const selectedOption = normalizedOptions.find((opt) => opt.value === value);
  const filteredOptions = normalizedOptions.filter((opt) =>
    opt.label.toLowerCase().includes(search.toLowerCase())
  );

  const handleSelect = (optVal) => {
    if (onChange) onChange(optVal);
    setIsOpen(false);
    setSearch('');
  };

  return (
    <FormFieldWrapper
      label={label}
      htmlFor={fieldId}
      required={required}
      error={error}
      helperText={helperText}
      className={className}
    >
      <div className="relative" ref={containerRef}>
        <button
          id={fieldId}
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen((o) => !o)}
          aria-expanded={isOpen}
          className={`w-full h-10 px-3 bg-surface border border-neutral-200 rounded-lg text-sm text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:cursor-not-allowed transition-colors ${
            error ? 'border-danger' : ''
          }`}
        >
          <span className={`truncate ${selectedOption ? 'text-secondary' : 'text-neutral-400'}`}>
            {selectedOption ? selectedOption.label : placeholder}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {clearable && value && !disabled && (
              <X
                className="w-3.5 h-3.5 text-neutral-400 hover:text-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  if (onChange) onChange('');
                }}
              />
            )}
            <ChevronDown className="w-4 h-4 text-neutral-400" />
          </div>
        </button>

        {isOpen && (
          <div className="absolute z-40 mt-1.5 w-full bg-surface border border-neutral-200 rounded-xl shadow-lg p-1.5 max-h-60 overflow-hidden flex flex-col">
            <div className="relative mb-1.5">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
                autoFocus
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-primary"
              />
            </div>
            <div className="overflow-y-auto space-y-0.5">
              {filteredOptions.length === 0 ? (
                <p className="text-xs text-neutral-400 text-center py-3">No matching options</p>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = opt.value === value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => handleSelect(opt.value)}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-lg transition-colors ${
                        isSelected
                          ? 'bg-primary/10 text-primary font-semibold'
                          : 'text-secondary hover:bg-neutral-50'
                      }`}
                    >
                      <span className="truncate">{opt.label}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </FormFieldWrapper>
  );
};

export default SearchableSelect;
