import React, { useState, useRef, useEffect, useId } from 'react';
import { ChevronDown, Check, X } from 'lucide-react';
import FormFieldWrapper from './FormFieldWrapper';

/**
 * Multi-select dropdown field with chip display and search filtering.
 */
const MultiSelectField = ({
  label,
  name,
  value = [],
  onChange,
  options = [],
  placeholder = 'Select options...',
  required = false,
  disabled = false,
  error,
  helperText,
  searchable = true,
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

  const selectedSet = new Set(Array.isArray(value) ? value : []);
  const normalizedOptions = options.map((opt) =>
    typeof opt === 'object' ? opt : { value: opt, label: String(opt) }
  );

  const filteredOptions = normalizedOptions.filter((opt) =>
    opt.label.toLowerCase().includes(search.toLowerCase())
  );

  const toggleOption = (optVal) => {
    if (disabled) return;
    const next = selectedSet.has(optVal)
      ? value.filter((v) => v !== optVal)
      : [...(Array.isArray(value) ? value : []), optVal];
    if (onChange) onChange(next);
  };

  const removeOption = (e, optVal) => {
    e.stopPropagation();
    if (disabled) return;
    if (onChange) onChange(value.filter((v) => v !== optVal));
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
          className={`w-full min-h-10 px-3 py-1.5 bg-surface border border-neutral-200 rounded-lg text-sm text-left flex items-center justify-between gap-2 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:bg-neutral-50 disabled:cursor-not-allowed transition-colors ${
            error ? 'border-danger' : ''
          }`}
        >
          <div className="flex flex-wrap gap-1.5 flex-1 min-w-0">
            {selectedSet.size === 0 ? (
              <span className="text-neutral-400">{placeholder}</span>
            ) : (
              normalizedOptions
                .filter((opt) => selectedSet.has(opt.value))
                .map((opt) => (
                  <span
                    key={opt.value}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-primary/10 text-primary"
                  >
                    {opt.label}
                    <X
                      className="w-3 h-3 cursor-pointer hover:text-primary/80"
                      onClick={(e) => removeOption(e, opt.value)}
                    />
                  </span>
                ))
            )}
          </div>
          <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" />
        </button>

        {isOpen && (
          <div className="absolute z-40 mt-1.5 w-full bg-surface border border-neutral-200 rounded-xl shadow-lg p-1.5 max-h-60 overflow-hidden flex flex-col">
            {searchable && (
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter options..."
                className="w-full px-2.5 py-1.5 mb-1.5 text-xs border border-neutral-200 rounded-lg focus:outline-none focus:border-primary"
              />
            )}
            <div className="overflow-y-auto space-y-0.5">
              {filteredOptions.length === 0 ? (
                <p className="text-xs text-neutral-400 text-center py-3">No options found</p>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = selectedSet.has(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleOption(opt.value)}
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

export default MultiSelectField;
